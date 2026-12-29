(() => {
  if (globalThis.__copause) return globalThis.__copause.start();

  // Netflix breaks when currentTime is set directly, so there we only sync play, pause and speed
  const NO_SEEK = /(^|\.)netflix\.com$/.test(location.hostname);
  const EVENTS = ['play', 'pause', 'seeked', 'ratechange', 'loadedmetadata', 'emptied'];

  let on = false;
  let video = null;
  let synced = false;   // whether the current video already got the shared state
  let sync = null;      // { paused, time, rate, at }: what the video should be like
  let selfSeek = null;  // a seek made by this script
  let graceUntil = 0;   // right after loading, sites touch the player themselves
  let lastFix = 0;
  let pending = 0;
  let pendingSeek = false;
  let timer = 0;
  let n = 0;
  let unlock = false;   // the "click to watch" hint is visible
  let text = {};        // interface text in the chosen language

  const now = () => performance.now() / 1000;
  const gesture = () => !!navigator.userActivation?.isActive;
  const live = (v) => !Number.isFinite(v.duration);
  const ad = () => !!document.querySelector('.html5-video-player.ad-showing');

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
    if (found.length || n % 3) return found;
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
      synced = false;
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
    const { top, fresh } = scan();
    if (fresh || !synced || n % 5 === 0) tell({ t: 'video', score: top, fresh: !!video && !synced, dur: video && !live(video) ? video.duration : null });
    if (n % 5 === 0 && canReport()) tell({ t: 'beat', st: state() });
  }

  function onEvent(e) {
    if (!on) return;
    if (e.type === 'loadedmetadata' || e.type === 'emptied') {
      synced = false;
      sync = null;
      return;
    }
    if (e.type === 'seeked') {
      if (selfSeek != null && Math.abs(video.currentTime - selfSeek) < 1) { selfSeek = null; return; }
      pendingSeek = true;
    }
    clearTimeout(pending);
    pending = setTimeout(check, 80);
  }

  const expected = () => (sync.paused ? sync.time : sync.time + (now() - sync.at) * sync.rate);

  // Something changed in the player: was it the user or this script?
  function check() {
    pending = 0;
    const seek = pendingSeek;
    if (!on || !video || video.ended || ad() || video.readyState < 1) { pendingSeek = false; return; }
    if (video.seeking) return; // wait for seeked
    pendingSeek = false;
    const byHand = gesture();
    if (!synced && !byHand) return;

    if (unlock && sync && !video.paused) { // pressed play in the player instead of the hint: catch up
      hideUnlock();
      return apply({ ...sync, time: expected(), age: 0 }, true);
    }

    let why = null;
    if (!sync || video.paused !== sync.paused) why = video.paused ? 'pause' : 'play';
    else if (seek && !live(video) && Math.abs(video.currentTime - expected()) > 1) why = 'seek';
    else if (video.playbackRate !== sync.rate) why = 'rate';
    if (!why) return;

    if (!byHand && now() < graceUntil && sync) return apply({ ...sync, time: expected(), age: 0 }, true);
    const st = state();
    sync = { paused: st.paused, time: st.time, rate: st.rate, at: now() };
    synced = true;
    hideUnlock();
    tell({ t: 'act', st, why, gesture: byHand, score: score(video) });
  }

  async function apply(st, force) {
    if (!video || ad() || video.readyState < 1) return;
    const first = !synced;
    if (first) graceUntil = now() + 4;
    synced = true;
    const target = st.paused ? st.time : st.time + st.age * st.rate;
    sync = { paused: st.paused, time: target, rate: st.rate, at: now() };

    // Different lengths mean an ad or another version, so seeking would be wrong
    const sameLength = st.dur == null || live(video) || Math.abs(st.dur - video.duration) < 5;
    const canSeek = !NO_SEEK && !live(video) && st.dur !== null && sameLength;

    if (video.playbackRate !== st.rate) video.playbackRate = st.rate;
    if (canSeek && !st.stalled) {
      const drift = Math.abs(video.currentTime - target);
      const strict = force || first || st.paused;
      const buffering = !video.paused && video.readyState < 3;
      if (drift > (strict ? 0.35 : 1.5) && (strict || (!buffering && now() - lastFix > 8))) {
        lastFix = now();
        selfSeek = Math.min(target, video.duration);
        video.currentTime = selfSeek;
      }
    }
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

  // ---------- hints over the video ----------

  let host = null, box = null, hideTimer = 0;

  function ui() {
    if (host?.isConnected) return;
    host = document.createElement('div');
    host.popover = 'manual';
    host.style.cssText = 'all:initial;position:fixed;inset:20px auto auto 50%;transform:translateX(-50%);margin:0;padding:0;border:0;background:none;overflow:visible;z-index:2147483647';
    const root = host.attachShadow({ mode: 'closed' });
    box = document.createElement('button');
    box.dir = 'auto';
    box.style.cssText = 'font:600 15px/1.35 system-ui,sans-serif;color:#fff;background:#1b1d24;border:1px solid #ffffff40;border-radius:10px;padding:10px 16px;box-shadow:0 6px 24px #0006;max-width:80vw';
    box.addEventListener('click', () => {
      if (!unlock) return;
      hideUnlock();
      if (sync) apply({ ...sync, time: expected(), age: 0 }, true);
    });
    root.append(box);
    document.documentElement.append(host);
  }

  function toast(message, sticky) {
    ui();
    box.textContent = message;
    box.style.cursor = sticky ? 'pointer' : 'default';
    host.style.pointerEvents = sticky ? 'auto' : 'none';
    try { host.hidePopover(); } catch { /* not shown yet */ }
    host.style.display = 'block';
    try { host.showPopover(); } catch { /* stays a regular layer */ }
    clearTimeout(hideTimer);
    if (!sticky) hideTimer = setTimeout(hideToast, 2200);
  }

  function showUnlock() {
    if (unlock) return;
    unlock = true;
    toast(`▶ ${text.unlock}`, true);
  }

  function hideUnlock() {
    if (!unlock) return;
    unlock = false;
    hideToast();
  }

  function hideToast() {
    if (!host) return;
    try { host.hidePopover(); } catch { /* already hidden */ }
    host.style.display = 'none';
  }

  function onMessage(m) {
    if (m.to !== 'content' || !on) return;
    if (m.t === 'stop') return stop();
    if (m.text) text = m.text;
    if (m.t === 'report') { if (canReport()) tell({ t: 'beat', st: state() }); return; }
    if (m.t === 'begin') {
      if (!video || synced) return;
      synced = true;
      sync = { paused: video.paused, time: video.currentTime, rate: video.playbackRate, at: now() };
      tell({ t: 'beat', st: state() });
      return;
    }
    if (m.t === 'apply') {
      if (pending && !m.act) return; // the user just pressed something, that matters more
      apply(m.st, m.act || m.first);
      if (m.act && !unlock && text.act) toast(`${m.who}: ${text.act}`);
    }
  }

  function start() {
    if (on) return;
    on = true;
    video = null;
    synced = false;
    chrome.runtime.onMessage.addListener(onMessage);
    timer = setInterval(loop, 1000);
    loop();
  }

  function stop() {
    if (!on) return;
    on = false;
    clearInterval(timer);
    if (video) for (const e of EVENTS) video.removeEventListener(e, onEvent);
    video = null;
    host?.remove();
    host = null;
    unlock = false;
    try { chrome.runtime.onMessage.removeListener(onMessage); } catch { /* the extension is unloaded */ }
  }

  globalThis.__copause = { start };
  start();
})();
