import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { agree, meet, openBrowser, share, sleep, startRelay, startSite, state } from './harness.mjs';

let site, relay, a, b, x, y, code;

before(async () => {
  site = await startSite();
  relay = await startRelay();
  a = await openBrowser([relay.url], { autoplay: true });
  b = await openBrowser([relay.url], { autoplay: true });
  code = await meet(a, b);
  [x, y] = await share(a, b, `${site.url}/`);
});

after(async () => {
  await Promise.all([a?.close(), b?.close()]);
  relay?.close();
  site?.close();
});

const click = (page) => page.locator('video').click({ position: { x: 300, y: 120 } });
// Chrome's own controls skip one click after the previous one was undone at once, so later steps press the player directly
const toggle = (page) => page.locator('video').evaluate((v) => (v.paused ? v.play() : v.pause()));
const status = (browser) => browser.ask('status');
const until = async (check, what, timeout = 5000) => {
  for (const end = Date.now() + timeout; Date.now() < end; await sleep(80)) if (await check()) return;
  assert.fail(what);
};
const mode = async (browser, on) => {
  await browser.ask('only', { on });
  await until(async () => (await status(a)).only === on && (await status(b)).only === on, `only=${on} did not reach everyone`);
};

test('the person who creates the room is the host', async () => {
  await until(async () => (await status(b)).peers[0]?.host, 'the guest does not know the host');
  assert.equal((await status(a)).host, true);
  assert.equal((await status(b)).host, false);
  assert.equal(await a.popup.locator('#people li.you i svg').count(), 1);
  assert.equal(await b.popup.locator('#people li.you i svg').count(), 0);
  assert.equal(await b.popup.locator('#people li:not(.you) i svg').count(), 1);
});

test('at first everyone controls the video', async () => {
  await click(y);
  await agree(x, y, (s) => !s.paused);
  assert.equal(await b.popup.isVisible('#only-row'), false);
});

test('when only the host is in control, a guest cannot change anything', async () => {
  await mode(a, true);
  await click(y);
  await sleep(1200);
  await agree(x, y, (s) => !s.paused);
  await y.locator('video').evaluate((v) => { v.currentTime = 80; });
  await sleep(1200);
  await agree(x, y, (s) => s.time < 60);
  await y.locator('video').evaluate((v) => { v.playbackRate = 2; });
  await agree(x, y, (s) => s.rate === 1);
  await y.locator('a').evaluate((el) => el.click());
  await sleep(1500);
  assert.equal(x.url(), `${site.url}/`, 'a link opened by a guest moved the host');
  await y.goBack();
  await sleep(1500);
});

test('the guest is told so in the popup and cannot share a tab', async () => {
  await b.popup.waitForFunction(() => document.getElementById('stage-text').textContent === 'Only the host controls the video');
  for (const id of ['#share', '#only-row', '#follow']) assert.equal(await b.popup.isVisible(id), false, id);
  const tabId = await b.tabId(y.url());
  assert.deepEqual(await b.ask('share', { tabId }), { ok: false, error: 'onlyHost' });
  await b.ask('only', { on: false });
  assert.equal((await status(a)).only, true, 'a guest switched the mode off');
});

test('the host still controls everyone', async () => {
  await toggle(x);
  await agree(x, y, (s) => s.paused);
  await x.locator('video').evaluate((v) => { v.currentTime = 50; });
  await agree(x, y, (s) => s.time >= 50);
  await toggle(x);
  await agree(x, y, (s) => !s.paused);
});

test('someone who joins later learns the mode', async () => {
  const c = await openBrowser([relay.url], { autoplay: true });
  try {
    const opened = c.context.waitForEvent('page');
    await c.popup.fill('#code', code);
    await c.popup.click('#join button');
    const z = await opened;
    await agree(x, z, (s) => !s.paused, { timeout: 10000 });
    assert.deepEqual([(await status(c)).only, (await status(c)).host], [true, false]);
    await click(z);
    await sleep(1200);
    await agree(x, z, (s) => !s.paused);
    await c.ask('leave');
  } finally {
    await c.close();
  }
});

test('the host hands the room over by clicking a friend', async () => {
  await a.popup.bringToFront();
  await a.popup.click('#people button');
  assert.equal(await a.popup.textContent('#person span'), 'Make Sam the host');
  await a.popup.click('#person button');
  await until(async () => (await status(b)).host && !(await status(a)).host, 'the role did not move');
  await x.bringToFront();
  await toggle(x); // now a guest
  await sleep(1200);
  await agree(x, y, (s) => !s.paused);
  await toggle(y);
  await agree(x, y, (s) => s.paused);
});

test('with the mode off again, everyone is in control', async () => {
  await mode(b, false);
  await toggle(x);
  await agree(x, y, (s) => !s.paused);
});

test('when the host leaves, the next person takes over', async () => {
  await mode(b, true);
  await b.ask('leave');
  await until(async () => (await status(a)).host, 'nobody took over');
  await toggle(x);
  await sleep(500);
  assert.equal((await state(x)).paused, true);
  assert.deepEqual([...a.errors, ...b.errors], []);
});
