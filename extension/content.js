(() => {
  if (globalThis.__copause) return globalThis.__copause.start();

  // Netflix breaks when currentTime is set directly, so there we only sync play, pause and speed
  const NO_SEEK = /(^|\.)netflix\.com$/.test(location.hostname);
  const EVENTS = ['play', 'pause', 'seeking', 'seeked', 'ratechange', 'loadedmetadata', 'emptied'];

  const INPUTS = ['pointerdown', 'pointerup', 'keydown'];

  let on = false;
  let video = null;
  let synced = false;   // whether the current video already got the shared state
  let sync = null;      // { paused, time, rate, at }: what the video should be like
  let selfSeek = null;  // a seek made by this script
  let graceUntil = 0;   // right after loading, sites touch the player themselves
  let graceEnd = 0;     // a slow start makes that time longer, but not beyond this
  let wish = false;     // the user pressed play before this player heard what the others are watching
  let rough = false;    // the first position came from a player that was loading, so the next one is matched closely
  let lastFix = -9;
  let pending = 0;
  let pendingSeek = false;
  let lastInput = -9;
  let handSeek = false; // the seek came right after a click or a key, so it is the user's and not the site's
  let held = false;     // a change waits for the seek to finish before it can be compared and sent
  let timer = 0;
  let n = 0;
  let unlock = false;   // the "click to watch" hint is visible
  let ui = {};          // interface text in the chosen language

  const now = () => performance.now() / 1000;
  const gesture = () => !!navigator.userActivation?.isActive;
  const live = (v) => !Number.isFinite(v.duration);
  const ad = () => !!document.querySelector('.html5-video-player.ad-showing');
  // A short clip where the others watch something much longer. The background script has the same rule
  const isAd = (dur, shared) => dur < 120 && shared > dur * 3;

  async function tell(m) {
    try {
      const r = await chrome.runtime.sendMessage({ to: 'bg', ...m });
      if (r && !r.active) stop();
    } catch {
      stop(); // the extension was updated or turned off
    }
  }

  function score(v) {
    if (v.readyState < 1 || (v.muted && v.loop)) return 0;
    const r = v.getBoundingClientRect();
    const area = r.width * r.height;
    if (area < 20000) return 0;
    return area * (live(v) || v.duration > 60 ? 4 : 1);
  }

  function allVideos() {
    const found = [...document.querySelectorAll('video')];
    // The slow search inside shadow DOM: often at first, rarely on pages that turn out to have no video
    if (found.length || n % (n < 60 ? 3 : 15)) return found;
    const walk = (root) => {
      for (const el of root.querySelectorAll('*')) {
        const sr = el.shadowRoot;
        if (sr) { found.push(...sr.querySelectorAll('video')); walk(sr); }
      }
    };
    walk(document);
    return found;
  }

  function scan() {
    let best = null, top = 0;
    for (const v of allVideos()) {
      const s = score(v);
      if (s > top) { top = s; best = v; }
    }
    // Do not drop the current video because its size is zero for a moment
    if (!best && video?.isConnected && video.readyState >= 1) { best = video; top = 1; }
    const fresh = best !== video;
    if (fresh) {
      if (video) for (const e of EVENTS) video.removeEventListener(e, onEvent);
      video = best;
      synced = held = wish = false;
      sync = null;
      if (video) for (const e of EVENTS) video.addEventListener(e, onEvent);
    }
    return { top, fresh };
  }

  const state = () => ({
    paused: video.paused,
    time: video.currentTime,
    rate: video.playbackRate,
    dur: live(video) ? null : video.duration,
    stalled: !video.paused && video.readyState < 3
  });

  // While the browser blocks playback until a click, this pause is not real and must not be sent
  const canReport = () => !!video && synced && !ad() && !video.ended && !pending && !unlock && video.paused === sync.paused;

  function loop() {
    n++;
    if (unlock) place();
    const { top, fresh } = scan();
    if (video && !synced) wish ||= !video.paused && gesture();
    if (synced && now() < graceUntil && video.readyState < 3) graceUntil = Math.min(now() + 4, graceEnd);
    if (fresh || !synced || n % 5 === 0) {
      tell({ t: 'video', score: top, fresh: !!video && !synced && !ad(), wish, dur: video && !live(video) ? video.duration : null });
    }
    if (n % 5 === 0 && canReport()) tell({ t: 'beat', st: state() });
  }

  function onEvent(e) {
    if (!on) return;
    if (e.type === 'loadedmetadata' || e.type === 'emptied') {
      synced = held = false;
      sync = null;
      return;
    }
    if (e.type === 'seeking') {
      if (now() - lastInput < 0.6) handSeek = true;
      return;
    }
    if (e.type === 'seeked') {
      // Our own seek is not news, but the user may have pressed something while it was loading
      if (selfSeek != null && Math.abs(video.currentTime - selfSeek) < 1) selfSeek = null;
      else pendingSeek = true;
    }
    clearTimeout(pending);
    pending = setTimeout(check, 80);
  }

  function onInput() { lastInput = now(); }

  const expected = () => (sync.paused ? sync.time : sync.time + (now() - sync.at) * sync.rate);

  // Something changed in the player: was it the user or this script?
  function check() {
    pending = 0;
    const seek = pendingSeek;
    if (!on || !video || video.ended || ad() || video.readyState < 1) { pendingSeek = held = false; return; }
    held = video.seeking;
    if (held) return; // seeked will call this again
    pendingSeek = false;
    const skipped = handSeek;
    handSeek = false;
    const byHand = gesture();
    if (!synced) return; // where the others are comes first: this player may be at the very beginning

    if (unlock && sync && !video.paused) { // pressed play in the player instead of the hint: catch up
      hideUnlock();
      return apply({ ...sync, time: expected(), age: 0 }, true);
    }

    let why = null;
    if (!sync || video.paused !== sync.paused) why = video.paused ? 'pause' : 'play';
    else if (seek && !live(video) && Math.abs(video.currentTime - expected()) > 1) why = 'seek';
    else if (video.playbackRate !== sync.rate) why = 'rate';
    if (!why) return;

    const starting = now() < graceUntil;
    if (starting && (!byHand || (why === 'seek' && !skipped))) return apply({ ...sync, time: expected(), age: 0 }, true);
    const st = state();
    // The user pressed play or pause, but where a player that has just started stands is not their choice
    if (starting && why !== 'seek' && canSeek(sync) && Math.abs(st.time - expected()) > 1.5) st.time = seekTo(expected());
    sync = { paused: st.paused, time: st.time, rate: st.rate, dur: st.dur ?? undefined, at: now() };
    hideUnlock();
    tell({ t: 'act', st, why, gesture: byHand, score: score(video) });
  }

  // Different lengths mean another version of the video, so seeking would be wrong
  const canSeek = (st) => !NO_SEEK && !live(video) && st.dur !== null && (st.dur === undefined || Math.abs(st.dur - video.duration) < 5);

  function seekTo(time) {
    lastFix = now();
    selfSeek = Math.min(time, video.duration);
    video.currentTime = selfSeek;
    return selfSeek;
  }

  async function apply(st, force) {
    if (!video || ad() || video.readyState < 1) return;
    if (!live(video) && isAd(video.duration, st.dur)) return;
    const first = !synced;
    const press = first && wish && st.paused && !video.paused; // pressed play while the others are paused
    if (first) {
      graceUntil = now() + 4;
      graceEnd = now() + 20;
    }
    synced = true;
    wish = false;
    const target = st.paused ? st.time : st.time + st.age * st.rate;
    if (press) st = { ...st, paused: false };
    sync = { paused: st.paused, time: target, rate: st.rate, dur: st.dur, at: now() };

    if (video.playbackRate !== st.rate) video.playbackRate = st.rate;
    if (canSeek(st) && (first || !st.stalled)) {
      const drift = Math.abs(video.currentTime - target);
      const strict = force || first || rough || st.paused;
      const buffering = !video.paused && video.readyState < 3;
      if (drift > (strict ? 0.35 : 1.5) && (strict || (!buffering && now() - lastFix > 8))) seekTo(target);
      rough = !!st.stalled;
    }
    if (press) return tell({ t: 'act', st: { ...state(), time: target }, why: 'play', gesture: true, score: score(video) });
    if (st.paused && !video.paused) video.pause();
    if (st.paused) hideUnlock();
    if (!st.paused && video.paused && !video.ended) {
      try {
        await video.play();
        hideUnlock();
      } catch (e) {
        if (e.name === 'NotAllowedError') showUnlock();
      }
    }
  }

  // ---------- notices over the video ----------

  const ICONS = {
    pause: 'M5.5 3.5v9M10.5 3.5v9',
    play: 'M5 3.2v9.6L12.5 8Z',
    seek: 'M8 4.5V8l2.25 1.5M8 2.25a5.75 5.75 0 1 1 0 11.5 5.75 5.75 0 0 1 0-11.5Z',
    rate: 'M2.75 11.5a5.75 5.75 0 1 1 10.5 0M8 9.5l2.5-3',
    joined: 'M8 3.5v9M3.5 8h9',
    left: 'M3.5 8h9',
    nowHost: 'M3 5.5 5.5 8 8 3.5 10.5 8 13 5.5l-1 6.5H4Z',
    onlyHost: 'M4.25 7.25h7.5v5.5h-7.5ZM5.75 7.25V5.5a2.25 2.25 0 0 1 4.5 0v1.75',
    everyone: 'M4.25 7.25h7.5v5.5h-7.5ZM5.75 7.25V5.5a2.25 2.25 0 0 1 4.3-.9'
  };
  const CSS = `
    .notice { all: initial; pointer-events: none; box-sizing: border-box; display: flex; align-items: center; gap: 9px; max-width: min(420px, 86vw);
      padding: 8px 14px 8px 8px; border-radius: 10px; background: #171b1af2; color: #f3f6f4; cursor: default;
      font: 400 14px/20px system-ui, "Segoe UI", sans-serif; box-shadow: 0 0 0 1px #ffffff24, 0 8px 24px #00000059; }
    .notice[dir=rtl] { padding: 8px 8px 8px 14px; }
    .icon { display: grid; place-items: center; flex: none; width: 26px; height: 26px; border-radius: 6px; background: #f0b84f; color: #171b1a; }
    svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
    .solid svg { fill: currentColor; }
    .text { min-width: 0; overflow-wrap: anywhere; }
    b { font-weight: 650; }
    .ask { pointer-events: auto; padding: 12px 20px 12px 12px; background: #15714c; color: #fff; cursor: pointer; font-weight: 600; font-size: 15px; }
    .ask[dir=rtl] { padding: 12px 12px 12px 20px; }
    .ask .icon { background: #fff; color: #15714c; width: 32px; height: 32px; }
    .ask:hover { background: #0f5a3c; }
    .ask:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }`;

  let host = null, box = null, hideTimer = 0;

  function build() {
    if (host?.isConnected) return;
    host = document.createElement('div');
    host.popover = 'manual'; // the top layer also covers fullscreen video
    host.style.cssText = 'position:fixed;inset:auto;margin:0;padding:0;border:0;background:none;overflow:visible;z-index:2147483647;display:none';
    const root = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet(); // unlike a <style> tag, not subject to the page's CSP
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];
    box = document.createElement('button');
    box.addEventListener('click', () => {
      if (!unlock) return;
      hideUnlock();
      if (sync) apply({ ...sync, time: expected(), age: 0 }, true);
    });
    root.append(box);
    document.documentElement.append(host);
  }

  function icon(why) {
    const ns = 'http://www.w3.org/2000/svg';
    const wrap = document.createElement('span');
    const svg = document.createElementNS(ns, 'svg');
    const path = document.createElementNS(ns, 'path');
    wrap.className = why === 'play' ? 'icon solid' : 'icon';
    svg.setAttribute('viewBox', '0 0 16 16');
    path.setAttribute('d', ICONS[why]);
    svg.append(path);
    wrap.append(svg);
    return wrap;
  }

  // Shows "Max paused", or, with ask, the button that starts the video
  function notice({ why, who, what, ask }) {
    build();
    const words = document.createElement('span');
    words.className = 'text';
    if (who) {
      const name = document.createElement('b');
      name.textContent = who;
      words.append(name, ' ');
    }
    words.append(what);
    box.replaceChildren(icon(why), words);
    box.className = ask ? 'notice ask' : 'notice';
    box.dir = ui.rtl ? 'rtl' : 'ltr';
    box.tabIndex = ask ? 0 : -1;
    host.style.pointerEvents = ask ? 'auto' : 'none';
    try { host.hidePopover(); } catch { /* not shown yet */ }
    host.style.display = 'block';
    try { host.showPopover(); } catch { /* stays a regular layer */ }
    place();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      box.animate([{ opacity: 0, transform: ask ? 'scale(.96)' : 'translateY(-6px)' }, {}], { duration: 160, easing: 'ease-out' });
    }
    clearTimeout(hideTimer);
    if (!ask) hideTimer = setTimeout(hideNotice, 2400);
  }

  // Notices sit at the top of the video, the start button in its middle
  function place() {
    if (!host || host.style.display === 'none') return;
    const v = video?.getBoundingClientRect();
    const seen = v && v.width > 0 && v.bottom > 60 && v.top < innerHeight - 60;
    const area = seen ? v : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    const left = Math.max(area.left, 0), right = Math.min(area.right, innerWidth);
    const top = Math.max(area.top, 0), bottom = Math.min(area.bottom, innerHeight);
    const w = host.offsetWidth, h = host.offsetHeight;
    host.style.left = `${Math.max(8, Math.min((left + right - w) / 2, innerWidth - w - 8))}px`;
    host.style.top = `${unlock ? Math.max(8, (top + bottom - h) / 2) : top + 16}px`;
  }

  function hideNotice() {
    if (!host) return;
    try { host.hidePopover(); } catch { /* already hidden */ }
    host.style.display = 'none';
  }

  function showUnlock() {
    if (unlock) return;
    unlock = true;
    notice({ why: 'play', what: ui.unlock, ask: true });
  }

  function hideUnlock() {
    if (!unlock) return;
    unlock = false;
    hideNotice();
  }

  function onMessage(m) {
    if (m.to !== 'content' || !on) return;
    if (m.t === 'stop') return stop();
    if (m.ui) ui = m.ui;
    if (m.t === 'note') {
      if (!unlock) notice({ why: m.why, who: m.who, what: ui.what });
      return;
    }
    if (m.t === 'report') { tell(canReport() ? { t: 'beat', st: state() } : { t: 'busy' }); return; }
    if (m.t === 'begin') {
      if (!video || synced) return;
      synced = true;
      wish = false;
      sync = { paused: video.paused, time: video.currentTime, rate: video.playbackRate, at: now() };
      if (m.lead) tell({ t: 'act', st: state(), why: video.paused ? 'pause' : 'play', gesture: true, score: score(video) });
      else tell({ t: 'beat', st: state() });
      return;
    }
    if (m.t === 'apply') {
      if ((pending || held) && !m.act) return; // the user just pressed something, that matters more
      apply(m.st, m.act || m.first);
      if (m.act && !unlock && ui.what) notice({ why: m.why, who: m.who, what: ui.what });
    }
  }

  function start() {
    if (on) return;
    on = true;
    video = null;
    synced = false;
    chrome.runtime.onMessage.addListener(onMessage);
    for (const e of INPUTS) window.addEventListener(e, onInput, { capture: true, passive: true });
    timer = setInterval(loop, 1000);
    loop();
  }

  function stop() {
    if (!on) return;
    on = false;
    clearInterval(timer);
    if (video) for (const e of EVENTS) video.removeEventListener(e, onEvent);
    for (const e of INPUTS) window.removeEventListener(e, onInput, { capture: true });
    video = null;
    host?.remove();
    host = null;
    unlock = false;
    try { chrome.runtime.onMessage.removeListener(onMessage); } catch { /* the extension is unloaded */ }
  }

  globalThis.__copause = { start };
  start();
})();
