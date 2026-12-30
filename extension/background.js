import { Room } from './net.js';
import { RTL, t } from './i18n.js';

// S: everything that must survive a service worker restart (kept in storage.session).
//   rev + leader: number of the latest action and who made it. The higher number wins.
//   host: who runs the room, at first the person who created it. only: whether the host alone controls the video.
//   hv: number of the latest change of those two. Again the higher number wins.
const WHYS = ['play', 'pause', 'seek', 'rate'];
const EMPTY = { code: null, me: null, name: '', tabId: null, url: null, rev: 0, leader: '', follow: true, last: null,
  host: null, only: false, hv: 0 };
let S = { ...EMPTY };
let room = null;
let wasOnline = false;
let offlineSince = 0;
let onlineSince = 0;
let peers = {};      // id -> { name, seen, rtt, knows: understands hosts (1.2.0 and newer) }
let frames = {};     // frameId -> { score, at }
let mainFrame = null;
let localUrl = null; // where the tab really is right now
let guard = 0;       // until then, address changes count as redirects, not as user actions
let opening = null;
let wishAt = 0;      // when the user pressed play in a player that does not know the shared position yet
let lang = 'en';

const save = () => chrome.storage.session.set({ S });
const isWeb = (u) => /^https?:\/\//i.test(u || '');

const ready = (async () => {
  lang = (await chrome.storage.local.get('lang')).lang || 'en';
  const { S: stored } = await chrome.storage.session.get('S');
  if (stored) S = { ...EMPTY, ...stored };
  if (S.code) await connect();
})();

chrome.storage.onChanged.addListener((c) => {
  if (c.lang) lang = c.lang.newValue || 'en';
});

// ---------- room ----------

async function connect() {
  peers = {};
  wasOnline = false;
  offlineSince = Date.now();
  room = new Room((m) => onRemote(m), onStatus);
  await room.join(S.code);
  await chrome.alarms.create('wake', { periodInMinutes: 0.5 });
  await badge();
}

function onStatus() {
  const online = !!room?.online;
  if (online && !wasOnline) {
    onlineSince = Date.now();
    send({ t: 'hello' });
  }
  if (!online && wasOnline) offlineSince = Date.now();
  wasOnline = online;
  badge();
}

async function badge() {
  const n = Object.keys(peers).length;
  const text = !S.code ? '' : !room?.online ? '…' : String(n + 1);
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color: n ? '#15714c' : '#66736d' });
  refreshPopup();
}

function refreshPopup() {
  chrome.runtime.sendMessage({ to: 'popup' }).catch(() => {}); // fails when the popup is closed
}

function send(m) {
  const h = S.host && { id: S.host, only: S.only, v: S.hv };
  return room?.send({ ...m, from: S.me, name: S.name, h });
}

function age(st) {
  return st ? { ...st, age: (Date.now() - st.at) / 1000 } : null;
}

const newer = (m) => m.rev > S.rev || (m.rev === S.rev && m.leader > S.leader);
const stamp = () => ({ rev: S.rev, leader: S.leader, url: S.url });

async function act(extra) {
  S.rev += 1;
  S.leader = S.me;
  Object.assign(S, extra);
  await save();
}

async function onRemote(m) {
  await ready;
  if (!S.code || m.from === S.me) return;
  const isNew = !peers[m.from];
  const p = (peers[m.from] ||= { rtt: 0.2 });
  p.name = String(m.name || '').slice(0, 24);
  p.seen = Date.now();
  p.knows ||= 'h' in m;
  if (isNew && m.t !== 'bye') badge();

  if (m.t === 'bye') {
    if (!isNew) toMain({ t: 'note', why: 'left', who: p.name || t(lang, 'friend') });
    delete peers[m.from];
    await badge();
    if (m.from === S.host) await adoptHost();
    return adoptLeader();
  }
  await learnHost(m.h);
  if (m.t === 'hello') {
    if (isNew) toMain({ t: 'note', why: 'joined', who: p.name || t(lang, 'friend') });
    await send({ t: 'beat', ...stamp(), st: age(S.last) });
    return;
  }
  if (m.t === 'ping') return send({ t: 'pong', to: m.from, ts: m.ts });
  if (m.t === 'pong') {
    if (m.to === S.me) p.rtt = Math.min(3, Math.max(0, (Date.now() - m.ts) / 1000));
    return;
  }
  if (m.t === 'want') {
    if (S.leader === S.me && !toMain({ t: 'report' })) await sendLast();
    return;
  }

  // nav, act and beat carry rev/leader/url and, possibly, the video state
  if (!Number.isFinite(m.rev) || !m.url || !isWeb(m.url)) return;
  if (S.only && m.leader !== S.host) {
    // Someone acted before they heard about the mode, or has a version without hosts: put things back
    if (S.host === S.me && newer(m)) {
      S.rev = m.rev;
      await act({});
      await send({ t: 'act', ...stamp(), st: age(S.last) });
    }
    return;
  }
  const fresh = newer(m) || (S.only && S.leader !== S.host);
  if (!fresh && !(m.rev === S.rev && m.leader === S.leader)) return;

  const st = cleanState(m.st);
  if (st) st.at = Date.now() - (st.age + p.rtt / 2) * 1000;

  if (fresh) {
    const changed = m.url !== S.url;
    S.rev = m.rev;
    S.leader = m.leader;
    S.url = m.url;
    if (changed) S.last = null;
    if (st) S.last = st;
    await save();
    // Sharing the same page again opens it for a friend who closed the tab
    if (changed || (m.t === 'nav' && S.tabId == null)) return openShared(m.url);
  } else if (st) {
    S.last = st;
  }
  if (st) toMain({ t: 'apply', st: age(st), act: m.t === 'act', who: p.name || t(lang, 'friend'), why: WHYS.includes(m.why) ? m.why : null });
}

function cleanState(st) {
  if (!st || !Number.isFinite(st.time) || !Number.isFinite(st.rate)) return null;
  return {
    paused: !!st.paused,
    time: Math.max(0, st.time),
    rate: Math.min(4, Math.max(0.25, st.rate)),
    dur: Number.isFinite(st.dur) ? st.dur : null,
    stalled: !!st.stalled,
    age: Number.isFinite(st.age) ? Math.max(0, st.age) : 0
  };
}

// If the leader is gone, the member with the smallest id takes over. When only the host is in control, it is the host.
async function adoptLeader() {
  if (!S.url || S.leader === S.me || peers[S.leader]) return;
  if (S.only ? S.host !== S.me : Object.keys(peers).some((id) => id < S.me)) return;
  await lead();
}

async function lead() {
  await act({});
  if (!S.url) return;
  await send({ t: 'beat', ...stamp(), st: age(S.last) });
  toMain({ t: 'report' });
}

// ---------- host ----------

const locked = () => S.only && S.host !== S.me;
const nameOf = (id) => (id === S.me ? S.name || t(lang, 'you') : peers[id]?.name || t(lang, 'friend'));

async function setHost(id, only) {
  // A room without a known host starts from 0, so the person who created it (1) always wins
  await applyHost({ id, only, v: S.host ? S.hv + 1 : 0 });
  await send({ t: 'host' });
}

async function learnHost(h) {
  if (!h || typeof h.id !== 'string' || !Number.isFinite(h.v)) return;
  if (S.host && (h.v < S.hv || (h.v === S.hv && h.id >= S.host))) return;
  await applyHost({ id: h.id, only: !!h.only, v: h.v });
}

async function applyHost({ id, only, v }) {
  const before = { host: S.host, only: S.only };
  Object.assign(S, { host: id, only, hv: v });
  await save();
  if (before.host && before.host !== id) toMain({ t: 'note', why: 'nowHost', who: nameOf(id) });
  else if (before.host && before.only !== only) toMain({ t: 'note', why: only ? 'onlyHost' : 'everyone' });
  if (only && id === S.me) await lead();
  refreshPopup();
}

// If the host is gone, the member with the smallest id becomes the host
async function adoptHost() {
  if (S.host === S.me || peers[S.host]) return;
  if (Object.entries(peers).some(([id, p]) => p.knows && id < S.me)) return;
  await setHost(S.me, S.only);
}

async function tick() {
  await ready;
  if (!S.code) return;
  room.ping();
  const old = Object.keys(peers).filter((id) => Date.now() - peers[id].seen > 65000);
  for (const id of old) delete peers[id];
  if (old.length) await badge();
  // Right after connecting we have not heard from everyone yet
  if (room.online && Date.now() - onlineSince > 10000) await adoptHost();
  await adoptLeader();
  await send({ t: 'ping', ts: Date.now() });
  if (S.leader === S.me && S.url) await send({ t: 'beat', ...stamp() });
}
setInterval(tick, 20000);
chrome.alarms.onAlarm.addListener(() => { ready; });

// ---------- shared tab ----------

async function openShared(url) {
  frames = {};
  mainFrame = null;
  localUrl = url;
  guard = Date.now() + 15000;
  // Two navigations in a row must not open two tabs
  while (opening) await opening;
  opening = (async () => {
    let tab = null;
    if (S.tabId != null) tab = await chrome.tabs.update(S.tabId, { url }).catch(() => null);
    if (!tab) {
      tab = await chrome.tabs.create({ url, active: true });
      S.tabId = tab.id;
    }
    await save();
  })();
  try { await opening; } finally { opening = null; }
  refreshPopup();
}

async function shareTab(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (!isWeb(tab.url)) throw new Error('errSite');
  frames = {};
  mainFrame = null;
  localUrl = tab.url;
  guard = 0;
  await act({ tabId, url: tab.url, last: null });
  await send({ t: 'nav', ...stamp() });
  await inject({ tabId, allFrames: true });
  refreshPopup();
}

async function inject(target) {
  await chrome.scripting.executeScript({ target, files: ['content.js'] }).catch(() => {});
}

chrome.webNavigation.onDOMContentLoaded.addListener(async (d) => {
  await ready;
  if (S.code && d.tabId === S.tabId) await inject({ tabId: d.tabId, frameIds: [d.frameId] });
});

chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  await ready;
  if (!S.code || tabId !== S.tabId) return;
  if (info.status === 'complete' && guard > Date.now()) guard = Date.now() + 1500;
  if (!info.url || !isWeb(info.url) || info.url === localUrl) return;
  localUrl = info.url;
  if (guard > Date.now() || !S.follow || locked()) return;
  frames = {};
  mainFrame = null;
  await act({ url: info.url, last: null });
  await send({ t: 'nav', ...stamp() });
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await ready;
  if (tabId !== S.tabId) return;
  S.tabId = null;
  frames = {};
  mainFrame = null;
  await save();
});

// ---------- video ----------

function clock(s) {
  s = Math.floor(s);
  const p = (x) => String(x).padStart(2, '0');
  const min = Math.floor(s / 60);
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(min % 60)}:${p(s % 60)}` : `${min}:${p(s % 60)}`;
}

function toMain(m) {
  if (S.tabId == null || mainFrame == null) return false;
  // The page script has no texts of its own: it gets them in the current language with each message
  const ui = { unlock: t(lang, 'unlock'), rtl: RTL.includes(lang) };
  if (m.why) ui.what = t(lang, m.why, { t: clock(m.st?.time ?? 0), r: m.st?.rate });
  chrome.tabs.sendMessage(S.tabId, { to: 'content', ...m, ui }, { frameId: mainFrame }).catch(() => {});
  return true;
}

// For someone who asks while our own player shows an ad or is loading
async function sendLast() {
  if (S.last) await send({ t: 'beat', ...stamp(), st: age(S.last) });
}

// A short clip where everyone watches something much longer. content.js has the same rule
const isAd = (dur) => dur != null && S.last?.dur != null && dur < 120 && S.last.dur > dur * 3;

function pickMain(frameId, score) {
  const now = Date.now();
  if (score > 0) frames[frameId] = { score, at: now };
  else delete frames[frameId];
  let best = null;
  for (const [id, f] of Object.entries(frames)) {
    if (now - f.at > 90000) delete frames[id];
    else if (!best || f.score > best.score) best = { id: Number(id), score: f.score };
  }
  mainFrame = best ? best.id : null;
}

async function onContent(m, frameId) {
  if (m.t === 'video') {
    pickMain(frameId, m.score);
    if (mainFrame !== frameId || !m.fresh || isAd(m.dur)) return;
    // A new video appeared: give it the known state or ask the leader
    // A different length means a different video (say, the next episode), so the old position is useless
    const same = S.last && (S.last.dur == null || m.dur == null || Math.abs(S.last.dur - m.dur) < 5);
    if (same) toMain({ t: 'apply', st: age(S.last), first: true });
    else if (S.leader === S.me) toMain({ t: 'begin' });
    else {
      // Nobody answers when the others have no video yet: then the one who pressed play starts it for everyone
      if (m.wish) wishAt ||= Date.now();
      if (m.wish && room?.online && !locked() && Date.now() - wishAt > 2500) toMain({ t: 'begin', lead: true });
      else return send({ t: 'want' });
    }
    wishAt = 0;
    return;
  }
  if (m.t === 'act') {
    if (isAd(m.st.dur)) return;
    if (m.gesture) pickMain(frameId, Math.max(m.score, (frames[mainFrame]?.score || 0) + 1));
    if (frameId !== mainFrame) return;
    if (locked()) {
      if (S.last) toMain({ t: 'apply', st: age(S.last), act: true, why: 'onlyHost' });
      return;
    }
    const st = cleanState(m.st);
    await act({ last: { ...st, at: Date.now() } });
    await send({ t: 'act', ...stamp(), st, why: m.why });
    return;
  }
  if (m.t === 'beat' && frameId === mainFrame && S.leader === S.me) {
    const st = cleanState(m.st);
    S.last = { ...st, at: Date.now() };
    await save();
    await send({ t: 'beat', ...stamp(), st });
  }
  if (m.t === 'busy' && frameId === mainFrame && S.leader === S.me) await sendLast();
}

// ---------- popup ----------

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const cleanCode = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function newCode() {
  let s = '';
  while (s.length < 12) {
    const [x] = crypto.getRandomValues(new Uint8Array(1));
    if (x < 248) s += ALPHABET[x % 31];
  }
  return s;
}

const commands = {
  async status() {},
  async enter({ code, name }) {
    const c = code === undefined ? newCode() : cleanCode(code);
    if (c.length !== 12) throw new Error('errCode');
    if (room) await commands.leave();
    S = { ...EMPTY, code: c, me: crypto.randomUUID(), name: String(name || '').trim().slice(0, 24) };
    if (code === undefined) Object.assign(S, { host: S.me, hv: 1 });
    await chrome.storage.local.set({ name: S.name });
    await save();
    await connect();
  },
  async leave() {
    await send({ t: 'bye' });
    const old = room;
    room = null;
    setTimeout(() => old?.close(), 300);
    if (S.tabId != null) chrome.tabs.sendMessage(S.tabId, { to: 'content', t: 'stop' }).catch(() => {});
    S = { ...EMPTY };
    peers = {};
    await chrome.alarms.clear('wake');
    await save();
    await badge();
  },
  async share({ tabId }) {
    if (locked()) throw new Error('onlyHost');
    await shareTab(tabId);
  },
  async only({ on }) { if (S.host === S.me) await setHost(S.me, !!on); },
  async host({ id }) { if (S.host === S.me && peers[id]?.knows) await setHost(id, S.only); },
  async show() {
    if (S.tabId == null) return openShared(S.url);
    const tab = await chrome.tabs.update(S.tabId, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
  },
  async follow({ on }) { S.follow = !!on; await save(); }
};

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.to !== 'bg') return;
  (async () => {
    await ready;
    if (!sender.url?.startsWith(chrome.runtime.getURL(''))) {
      if (S.code && sender.tab?.id === S.tabId) await onContent(m, sender.frameId);
      reply({ active: !!S.code && sender.tab?.id === S.tabId });
      return;
    }
    try {
      await commands[m.cmd](m);
      reply({
        ok: true, code: S.code, name: S.name, url: S.url, tabId: S.tabId, follow: S.follow,
        online: !!room?.online, offlineFor: room?.online ? 0 : Date.now() - offlineSince,
        host: S.host === S.me, only: S.only,
        peers: Object.entries(peers).map(([id, p]) => ({ id, name: p.name, host: id === S.host, knows: !!p.knows }))
      });
    } catch (e) {
      reply({ ok: false, error: e.message });
    }
  })();
  return true;
});
