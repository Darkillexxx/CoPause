import { LANGS, RTL, t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const SITES = { origins: ['http://*/*', 'https://*/*'] };
const NET_TIMEOUT = 10000; // after this long without a server, say what may be wrong
const systemDark = matchMedia('(prefers-color-scheme: dark)');

let lang = 'en';
let theme = 'auto';
let last = null;    // latest answer from the background script
let tab = null;     // the tab the popup was opened on
let shared = null;  // the shared tab, if it is open
let drawn = '';     // what the row of people shows now
let known = null;   // how many people were drawn before, to animate only the new ones
let copied = 0;

const clean = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const pretty = (c) => c.match(/.{1,4}/g)?.join('-') ?? '';

async function run(cmd, args = {}) {
  const r = await chrome.runtime.sendMessage({ to: 'bg', cmd, ...args });
  if (r.ok) last = r;
  shared = last?.tabId == null ? null : await chrome.tabs.get(last.tabId).catch(() => null);
  fail(r.ok ? null : r.error);
  draw();
  return r.ok;
}

// ---------- language and theme ----------

function translate() {
  document.documentElement.lang = lang;
  document.documentElement.dir = RTL.includes(lang) ? 'rtl' : 'ltr';
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(lang, el.dataset.t);
  for (const el of document.querySelectorAll('[data-ph]')) el.placeholder = t(lang, el.dataset.ph);
  $('lang').querySelector('span').textContent = LANGS[lang];
  $('lang').ariaLabel = `${t(lang, 'lang')}: ${LANGS[lang]}`;
  $('langs').ariaLabel = t(lang, 'lang');
  for (const el of $('langs').children) {
    el.ariaSelected = String(el.lang === lang);
    el.autofocus = el.lang === lang; // gets the focus when the menu opens
  }
  for (const el of document.querySelectorAll('[data-tip]')) {
    el.title = t(lang, el.dataset.tip);
    el.firstElementChild.ariaLabel = el.title;
  }
  draw();
}

function paint() {
  const dark = theme === 'dark' || (theme === 'auto' && systemDark.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

// ---------- what is on the screen ----------

function fail(key) {
  const place = !key ? null : last?.code ? 'room-error' : 'code-error';
  for (const id of ['code-error', 'room-error']) {
    $(id).hidden = id !== place;
    $(id).dataset.key = id === place ? key : '';
  }
  const bad = place === 'code-error';
  $('code').ariaInvalid = String(bad);
  $('code').parentElement.classList.toggle('bad', bad);
}

function draw() {
  const r = last;
  if (!r) return;
  for (const id of ['code-error', 'room-error']) {
    if ($(id).dataset.key) $(id).lastElementChild.textContent = t(lang, $(id).dataset.key);
  }
  $('home').hidden = !!r.code;
  $('room').hidden = $('state').hidden = !r.code;
  if (!r.code) { known = null; drawn = ''; return; }

  drawStage(r);
  $('mycode').textContent = pretty(r.code);
  $('copy').classList.toggle('done', !!copied);
  $('copy').querySelector('use').setAttribute('href', copied ? '#i-check' : '#i-copy');
  $('copy').lastElementChild.textContent = t(lang, copied ? 'copied' : 'copy');

  const here = !!shared && shared.id === tab?.id;
  const locked = r.only && !r.host;
  $('share').hidden = here || locked;
  $('shared').hidden = !r.url;
  $('shared').classList.toggle('here', here);
  $('shared-title').textContent = t(lang, here ? 'thisShared' : shared ? 'show' : 'reopen');
  $('shared-text').textContent = shared?.title || (r.url ? new URL(r.url).hostname : '');
  $('follow').checked = r.follow;
  $('follow').parentElement.hidden = locked;
  $('only').checked = r.only;
  $('only-row').hidden = !r.host;
}

function drawStage(r) {
  const state = !r.online ? (r.offlineFor > NET_TIMEOUT ? 'offline' : 'connecting')
    : !r.peers.length ? 'waiting' : r.url ? 'sync' : 'ready';
  const words = {
    offline: ['errNet', 'errNetText'], connecting: ['connecting', 'connectText'], waiting: ['waitTitle', 'waitText'],
    ready: ['readyTitle', r.only && !r.host ? 'readyGuest' : 'readyText'],
    sync: ['syncTitle', r.only ? 'onlyHost' : 'syncText']
  }[state];
  $('stage').className = state;
  $('state').className = r.online ? 'online' : state;
  $('state').textContent = t(lang, r.online ? 'online' : 'connecting');
  say($('stage-title'), t(lang, words[0]));
  say($('stage-text'), t(lang, words[1]));

  drawPeople(r);
}

function drawPeople(r) {
  const others = r.peers.map((p) => ({ ...p, name: p.name || t(lang, 'friend') }));
  const people = [{ name: r.name || t(lang, 'you'), host: r.host, cls: 'you' }, ...others.slice(0, 4)];
  if (!others.length) people.push({ name: '', cls: 'empty' });
  const names = others.map((p) => p.name).join(', ');
  $('people').ariaLabel = names ? t(lang, 'people', { names }) : t(lang, 'waitTitle');

  // Redraw only on a change, so that nothing flickers or loses the focus
  const picture = JSON.stringify([people, r.host, lang]);
  if (picture === drawn) return;
  drawn = picture;
  $('people').replaceChildren(...people.map((p, i) => {
    const li = document.createElement('li');
    const bar = document.createElement('i');
    const label = document.createElement('span');
    li.className = p.cls || '';
    if (!p.cls && known !== null && i > known) li.classList.add('new');
    label.textContent = label.title = p.name;
    label.dir = 'auto';
    if (p.host) {
      const crown = $('person').querySelector('svg').cloneNode(true);
      crown.role = 'img';
      crown.ariaLabel = bar.title = t(lang, 'host');
      bar.append(crown);
    }
    // The host can hand the room over by clicking a friend
    const box = r.host && p.knows ? document.createElement('button') : li;
    box.append(bar, label);
    if (box !== li) {
      box.dataset.id = p.id;
      box.title = t(lang, 'makeHost', { name: p.name });
      box.ariaHasPopup = 'dialog';
      li.append(box);
    }
    return li;
  }));
  known = others.length;
}

// Screen readers repeat a status when its text is set again, so set it only when it changes
function say(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

// ---------- actions ----------

$('create').addEventListener('submit', (e) => {
  e.preventDefault();
  run('enter', { name: $('name').value });
});
$('join').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!await run('enter', { name: $('name').value, code: $('code').value })) $('code').focus();
});
$('code').addEventListener('input', () => {
  const box = $('code');
  if (box.selectionStart === box.value.length) box.value = pretty(clean(box.value).slice(0, 12));
  fail(null);
});
$('copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('mycode').textContent);
  clearTimeout(copied);
  copied = setTimeout(() => { copied = 0; draw(); }, 1800);
  draw();
});
$('share').addEventListener('click', () => run('share', { tabId: tab?.id }));
$('shared').addEventListener('click', () => { if (!$('shared').classList.contains('here')) run('show'); });
$('follow').addEventListener('change', (e) => run('follow', { on: e.target.checked }));
$('only').addEventListener('change', (e) => run('only', { on: e.target.checked }));
$('people').addEventListener('click', (e) => {
  const person = e.target.closest('button');
  if (!person) return;
  const menu = $('person');
  menu.dataset.id = person.dataset.id;
  menu.querySelector('span').textContent = person.title;
  menu.showPopover();
  const at = person.getBoundingClientRect();
  const left = at.left + (at.width - menu.offsetWidth) / 2;
  menu.style.left = `${Math.max(8, Math.min(left, innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${at.bottom + 4}px`;
  menu.firstElementChild.focus();
});
$('person').addEventListener('click', () => {
  $('person').hidePopover();
  run('host', { id: $('person').dataset.id });
});
$('leave').addEventListener('click', () => run('leave'));
$('allow').addEventListener('click', async () => {
  $('access').hidden = await chrome.permissions.request(SITES);
});
$('langs').addEventListener('click', async (e) => {
  const item = e.target.closest('button');
  if (!item) return;
  lang = item.lang;
  $('langs').hidePopover();
  translate();
  await chrome.storage.local.set({ lang });
});
$('langs').addEventListener('keydown', (e) => {
  const items = [...$('langs').children];
  const i = items.indexOf(document.activeElement);
  const side = (document.documentElement.dir === 'rtl' ? -1 : 1) * items.length / 2;
  const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: side, ArrowLeft: -side }[e.key];
  let next = items[{ Home: 0, End: items.length - 1 }[e.key] ?? i + step];
  if (e.key.length === 1 && e.key !== ' ') { // typing a letter jumps to the next name that starts with it
    const starts = (el) => el.textContent.toLowerCase().startsWith(e.key.toLowerCase());
    next = [...items.slice(i + 1), ...items].find(starts);
  }
  if (!next) return;
  e.preventDefault();
  next.focus();
});
$('theme').addEventListener('change', async (e) => {
  theme = e.target.value;
  paint();
  await chrome.storage.local.set({ theme });
});
systemDark.addEventListener('change', paint);
chrome.runtime.onMessage.addListener((m) => { if (m.to === 'popup') run('status'); });
setInterval(() => { if (last?.code && !last.online) run('status'); }, 2000);

// ---------- start ----------

const saved = await chrome.storage.local.get(['name', 'lang', 'theme']);
if (saved.name) $('name').value = saved.name;
if (LANGS[saved.lang]) lang = saved.lang;
if (['light', 'dark'].includes(saved.theme)) theme = saved.theme;
for (const [code, title] of Object.entries(LANGS)) {
  const item = document.createElement('button');
  const name = document.createElement('span');
  item.lang = code;
  item.role = 'option';
  name.textContent = title;
  item.append(name, $('copy').querySelector('svg').cloneNode(true));
  item.querySelector('use').setAttribute('href', '#i-check');
  $('langs').append(item);
}
$('theme').querySelector(`[value=${theme}]`).checked = true;
paint();
translate();
[tab] = await chrome.tabs.query({ active: true, currentWindow: true });
$('access').hidden = await chrome.permissions.contains(SITES);
await run('status');
document.body.classList.add('ready');
