import { LANGS, RTL, t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const pretty = (c) => c.match(/.{4}/g).join('-');
let lang = 'en';
let last = null;  // latest answer from the background script
let error = null;

async function run(cmd, args = {}) {
  const r = await chrome.runtime.sendMessage({ to: 'bg', cmd, ...args });
  error = r.ok ? null : r.error;
  if (r.ok) last = r;
  draw();
}

function translate() {
  document.documentElement.lang = lang;
  document.documentElement.dir = RTL.includes(lang) ? 'rtl' : 'ltr';
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(lang, el.dataset.t);
  for (const el of document.querySelectorAll('[data-ph]')) el.placeholder = t(lang, el.dataset.ph);
  draw();
}

function draw() {
  $('error').hidden = !error;
  $('error').textContent = error ? t(lang, error) : '';
  const r = last;
  if (!r) return;
  $('out').hidden = !!r.code;
  $('in').hidden = !r.code;
  $('state').textContent = !r.code ? '' : t(lang, r.online ? 'online' : 'connecting');
  if (!r.code) return;
  $('mycode').textContent = pretty(r.code);
  const names = r.peers.map((n) => n || t(lang, 'friend')).join(', ');
  $('people').textContent = names ? t(lang, 'people', { names }) : t(lang, 'alone');
  $('show').hidden = !r.url;
  $('show').textContent = t(lang, r.tabId == null ? 'reopen' : 'show');
  $('follow').checked = r.follow;
}

$('create').addEventListener('click', () => run('enter', { name: $('name').value }));
$('join').addEventListener('submit', (e) => {
  e.preventDefault();
  run('enter', { name: $('name').value, code: $('code').value });
});
$('copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('mycode').textContent);
  $('copy').textContent = t(lang, 'copied');
  setTimeout(() => { $('copy').textContent = t(lang, 'copy'); }, 1500);
});
$('share').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await run('share', { tabId: tab.id });
});
$('show').addEventListener('click', () => run('show'));
$('follow').addEventListener('change', (e) => run('follow', { on: e.target.checked }));
$('leave').addEventListener('click', () => run('leave'));
$('lang').addEventListener('change', async (e) => {
  lang = e.target.value;
  translate();
  await chrome.storage.local.set({ lang });
});
chrome.runtime.onMessage.addListener((m) => { if (m.to === 'popup') run('status'); });

const saved = await chrome.storage.local.get(['name', 'lang']);
if (saved.name) $('name').value = saved.name;
if (LANGS[saved.lang]) lang = saved.lang;
for (const [code, title] of Object.entries(LANGS)) $('lang').add(new Option(title, code));
$('lang').value = lang;
translate();
await run('status');
