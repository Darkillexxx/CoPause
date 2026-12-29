import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { LANGS, RTL } from '../extension/i18n.js';
import { meet, openBrowser, setLanguage, share, sleep, startRelay, startSite } from './harness.mjs';

let site, relay, a, b;

before(async () => {
  site = await startSite();
  relay = await startRelay();
  a = await openBrowser([relay.url]);
  b = await openBrowser([relay.url]);
});

after(async () => {
  await Promise.all([a?.close(), b?.close()]);
  relay?.close();
  site?.close();
});

// Finds text that is cut off, sticks out of the popup or of its button
const broken = (page) => page.evaluate(() => {
  const bad = [];
  if (document.documentElement.scrollWidth > 360) bad.push(`popup is ${document.documentElement.scrollWidth}px wide`);
  for (const el of document.querySelectorAll('button, label, h1, h2, p, #state, #theme, .or span')) {
    if (!el.offsetWidth || el.closest('.sr')) continue;
    const r = el.getBoundingClientRect();
    if (el.scrollWidth > el.clientWidth + 1 || r.left < -1 || r.right > 361) bad.push(el.id || el.textContent.trim());
  }
  return bad;
});

async function everyLanguage(page, name) {
  for (const lang of Object.keys(LANGS)) {
    await setLanguage(page, lang);
    assert.deepEqual(await broken(page), [], `${name}, ${lang}`);
    assert.equal(await page.evaluate(() => document.documentElement.dir), RTL.includes(lang) ? 'rtl' : 'ltr');
    const height = await page.evaluate(() => document.body.scrollHeight);
    assert.ok(height <= 585, `${name}, ${lang}: ${height}px. The browser shows at most 600, and other systems have wider fonts`);
  }
  await setLanguage(page, 'en');
}

test('start screen in every language', () => everyLanguage(a.popup, 'start'));

test('the language menu fits without scrolling and works from the keyboard', async () => {
  const { popup } = a;
  await popup.focus('#lang');
  await popup.keyboard.press('Enter');
  const fits = await popup.evaluate(() => {
    const menu = document.getElementById('langs');
    const box = menu.getBoundingClientRect();
    return menu.scrollHeight <= menu.clientHeight && box.top >= 0 && box.left >= 0 && box.right <= 360
      && [...menu.children].every((el) => el.scrollWidth <= el.clientWidth);
  });
  assert.ok(fits);
  const focused = () => popup.evaluate(() => document.activeElement.closest('#langs') && document.activeElement.textContent.trim());
  assert.equal(await focused(), 'English');
  await popup.keyboard.press('ArrowDown');
  await popup.keyboard.press('ArrowRight');
  assert.equal(await focused(), Object.values(LANGS)[11]);
  await popup.keyboard.press('d');
  assert.equal(await focused(), 'Deutsch');
  await popup.keyboard.press('Enter');
  assert.equal(await popup.evaluate(() => document.documentElement.lang), 'de');
  await popup.keyboard.press('Enter');
  await popup.keyboard.press('Escape');
  assert.equal(await popup.isVisible('#langs'), false);
  assert.equal(await popup.evaluate(() => document.activeElement.id), 'lang');
  await setLanguage(popup, 'en');
});

test('a wrong code is explained in every language', async () => {
  await a.popup.fill('#code', 'abc');
  await a.popup.press('#code', 'Enter');
  assert.equal(await a.popup.textContent('#code-error span'), 'The code must have 12 letters and digits');
  assert.equal(await a.popup.getAttribute('#code', 'aria-invalid'), 'true');
  await everyLanguage(a.popup, 'wrong code');
  await a.popup.locator('#code').pressSequentially('d');
  assert.equal(await a.popup.isVisible('#code-error'), false);
});

test('the code field accepts any way of writing the code', async () => {
  await a.popup.fill('#code', '');
  await a.popup.locator('#code').pressSequentially('ABCD efgh2345');
  assert.equal(await a.popup.inputValue('#code'), 'abcd-efgh-2345');
  await a.popup.fill('#code', '');
});

test('no connection: first patience, then advice', async () => {
  relay.drop(true);
  await a.popup.click('#create .main');
  await a.popup.waitForSelector('#stage.connecting');
  await a.popup.waitForSelector('#stage.offline', { timeout: 16000 });
  await everyLanguage(a.popup, 'offline');
  relay.up();
  await a.popup.waitForSelector('#stage.waiting', { timeout: 30000 });
  await everyLanguage(a.popup, 'waiting');
  await a.popup.click('#leave');
});

test('a room with a shared tab in every language', async () => {
  await meet(a, b, ['Maximilian-Alexander Voss', '']);
  assert.match(await a.popup.textContent('#people'), /Friend/);
  await share(a, b, `${site.url}/`);
  await a.popup.waitForSelector('#shared:visible');
  await everyLanguage(a.popup, 'room');
});

test('copying confirms and returns to normal', async () => {
  await a.context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await a.popup.bringToFront();
  await a.popup.click('#copy');
  await a.popup.waitForSelector('#copy.done:has-text("Copied")');
  assert.equal(await a.popup.evaluate(() => navigator.clipboard.readText()), await a.popup.textContent('#mycode'));
  await a.popup.waitForSelector('#copy:not(.done):has-text("Copy")');
});

test('language and theme are remembered', async () => {
  await setLanguage(a.popup, 'uk');
  await a.popup.click('#theme label:nth-of-type(3)');
  await a.popup.reload();
  await a.popup.waitForSelector('body.ready');
  assert.equal(await a.popup.textContent('#lang span'), 'Українська');
  assert.equal(await a.popup.evaluate(() => document.documentElement.dataset.theme), 'dark');
});

test('text has enough contrast in both themes', async () => {
  for (const theme of [2, 3]) {
    await a.popup.click(`#theme label:nth-of-type(${theme})`);
    await sleep(250);
    const low = await a.popup.evaluate(() => {
      const rgb = (c) => c.match(/[\d.]+/g).map(Number);
      const lum = (c) => c.slice(0, 3).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
        .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const under = (el) => { for (; el; el = el.parentElement) { const c = rgb(getComputedStyle(el).backgroundColor); if (c[3] !== 0) return c; } };
      return [...document.querySelectorAll('h1, h2, p, button, label, output, select, small, #state, #people span')]
        .filter((el) => el.offsetWidth && el.textContent.trim())
        .map((el) => { const [x, y] = [lum(rgb(getComputedStyle(el).color)), lum(under(el))].sort((p, q) => q - p); return [el.id || el.textContent.trim(), (x + 0.05) / (y + 0.05)]; })
        .filter(([, ratio]) => ratio < 4.5);
    });
    assert.deepEqual(low, []);
  }
  assert.deepEqual([...a.errors, ...b.errors], []);
});
