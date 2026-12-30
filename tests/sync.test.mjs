import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { agree, embedded, meet, openBrowser, share, sleep, startRelay, startSite, state, stopWorker } from './harness.mjs';

let site, relay, a, b, code;

before(async () => {
  site = await startSite();
  relay = await startRelay();
  // The second address never answers: one dead server must not matter
  const relays = [relay.url, 'ws://localhost:9'];
  a = await openBrowser(relays);
  b = await openBrowser(relays, { autoplay: true });
  code = await meet(a, b);
});

after(async () => {
  await Promise.all([a?.close(), b?.close()]);
  relay?.close();
  site?.close();
});

const closePages = async () => {
  for (const c of [a, b]) for (const p of c.context.pages()) if (p !== c.popup) await p.close();
  await sleep(300);
};
const set = (target, key, value) => (target.state ? target.set(key, value)
  : target.locator('video').evaluate((v, [k, x]) => { v[k] = x; }, [key, value]));
// Seeks the way a person does: right after a key. Seeks a site makes by itself while its player starts are undone
const go = async (target, time) => {
  await target.keyboard?.press('Shift');
  await set(target, 'currentTime', time);
};
const click = (target) => (target.state ? target.click() : target.locator('video').click({ position: { x: 300, y: 120 } }));

test('both people see each other', async () => {
  assert.match(code, /^\w{4}-\w{4}-\w{4}$/);
  assert.match(await a.popup.textContent('#people'), /Max.*Sam/);
  assert.match(await b.popup.textContent('#people'), /Sam.*Max/);
});

test('play, pause, seek and speed go both ways', async () => {
  const [x, y] = await share(a, b, `${site.url}/`);
  await click(x);
  await agree(x, y, (s) => !s.paused);
  await click(y);
  await agree(x, y, (s) => s.paused);
  await click(x);
  await agree(x, y, (s) => !s.paused);
  await go(x, 60);
  await agree(x, y, (s) => s.time >= 60);
  await go(y, 20);
  await agree(x, y, (s) => s.time >= 20 && s.time < 30);
  await set(x, 'playbackRate', 1.5);
  await agree(x, y, (s) => s.rate === 1.5);
  await set(y, 'playbackRate', 1);
  await agree(x, y, (s) => s.rate === 1);
});

test('a notice does not catch clicks meant for the player', async () => {
  const [x, y] = [a, b].map((c) => c.context.pages().find((p) => p.url() === `${site.url}/`));
  if ((await state(y)).paused) { await click(x); await agree(x, y, (s) => !s.paused); }
  await click(x);
  await agree(x, y, (s) => s.paused);
  await y.locator('video').click({ position: { x: 320, y: 36 } }); // right on the notice
  await agree(x, y, (s) => !s.paused);
});

test('players stay together while nobody touches them', async () => {
  const [x, y] = [a, b].map((c) => c.context.pages().find((p) => p.url() === `${site.url}/`));
  const sent = relay.wire.length;
  await sleep(12000);
  await agree(x, y, (s) => !s.paused);
  assert.ok(relay.wire.length - sent < 20, 'too many messages while idle');
});

test('quick clicks from both sides settle on one state', async () => {
  const [x, y] = [a, b].map((c) => c.context.pages().find((p) => p.url() === `${site.url}/`));
  for (let i = 0; i < 7; i++) { await click(i % 2 ? x : y); await sleep(110); }
  await sleep(1500);
  await agree(x, y, () => true);
});

test('a reload does not disturb the other person', async () => {
  const [x, y] = [a, b].map((c) => c.context.pages().find((p) => p.url() === `${site.url}/`));
  if ((await state(y)).paused) { await click(y); await agree(x, y, (s) => !s.paused); }
  const { time } = await state(y);
  await x.reload();
  await sleep(5000);
  const later = await state(y);
  assert.ok(!later.paused && later.time > time + 3, 'the friend was interrupted');
  await x.locator('video').evaluate((v) => v.play()); // the browser may hold the sound until the user does something
  await agree(x, y, (s) => !s.paused);
});

test('links open for the friend, unless that is turned off', async () => {
  const [x, y] = [a, b].map((c) => c.context.pages().find((p) => p.url() === `${site.url}/`));
  await y.locator('a').evaluate((el) => el.click());
  await x.waitForURL('**/second');
  await sleep(2500);
  await a.ask('follow', { on: false });
  await x.goto(`${site.url}/app`);
  await sleep(1500);
  assert.match(y.url(), /second$/);
  await a.ask('follow', { on: true });
  await closePages();
});

for (const [name, path] of [['in an iframe from another site', '/embed'], ['in shadow DOM', '/shadow'], ['under a strict CSP', '/strict']]) {
  test(`a player ${name}`, async () => {
    let [x, y] = await share(a, b, `${site.url}${path}`);
    if (path === '/embed') [x, y] = [embedded(a, x), embedded(b, y)];
    await click(x);
    await agree(x, y, (s) => !s.paused);
    if (path === '/embed') await sleep(4000); // right after loading, seeks made by scripts are undone on purpose
    await go(y, 40);
    await agree(x, y, (s) => s.time >= 40);
    await set(x, 'playbackRate', 1.25);
    await agree(x, y, (s) => s.rate === 1.25);
    await click(y);
    await agree(x, y, (s) => s.paused);
    await closePages();
  });
}

test('a pause pressed while the video is still loading after a friend\'s seek is not lost', async () => {
  const [x, y] = await share(a, b, `${site.url}/slow`);
  await click(x);
  await agree(x, y, (s) => !s.paused, { timeout: 10000 });
  const pressed = x.locator('video').evaluate((v) => new Promise((done) => {
    v.addEventListener('seeking', () => setTimeout(() => { done(v.seeking); v.pause(); }, 50), { once: true });
  }));
  await go(y, 75);
  assert.equal(await pressed, true, 'the video loaded too fast for this test');
  await agree(x, y, (s) => s.paused && s.time > 74, { timeout: 12000 });
  await sleep(6000); // longer than the time between position updates
  await agree(x, y, (s) => s.paused);
  await closePages();
});

test('a page that changes its address without loading', async () => {
  const [x, y] = await share(a, b, `${site.url}/app`);
  await x.click('button');
  await y.waitForURL('**/app?episode=2');
  await closePages();
});

test('a live stream: play and pause only', async () => {
  const [x, y] = await share(a, b, `${site.url}/live`);
  const paused = async (value) => {
    for (let i = 0; i < 50; i++) {
      if ((await state(x)).paused === value && (await state(y)).paused === value) return;
      await sleep(100);
    }
    assert.fail(`expected paused=${value}`);
  };
  await click(x);
  await paused(false);
  await click(y);
  await paused(true);
  await closePages();
});

test('the connection comes back by itself', async () => {
  const [x, y] = await share(a, b, `${site.url}/`);
  relay.drop(true);
  await a.popup.waitForSelector('#stage.connecting');
  relay.up();
  await a.popup.waitForSelector('#stage.sync', { timeout: 15000 });
  await b.popup.waitForSelector('#stage.sync', { timeout: 15000 });
  await click(x);
  await agree(x, y, (s) => !s.paused);
  await closePages();
});

test('the session survives when Chrome stops the background script', async () => {
  const [x, y] = await share(a, b, `${site.url}/`);
  await a.worker.evaluate(() => { globalThis.sameRun = true; });
  await stopWorker(a);
  await sleep(500);
  await click(x); // wakes the script again
  await agree(x, y, (s) => !s.paused, { timeout: 12000 });
  const same = await a.worker.evaluate(() => globalThis.sameRun).catch(() => undefined);
  assert.notEqual(same, true, 'the script was never stopped');
  await click(y);
  await agree(x, y, (s) => s.paused);
  await a.popup.waitForSelector('#stage.sync');
  assert.equal(await a.popup.textContent('#mycode'), code);
  await closePages();
});

test('a third person joins in the middle and controls the video too', async () => {
  const [x, y] = await share(a, b, `${site.url}/`);
  await click(x);
  await agree(x, y, (s) => !s.paused);
  const c = await openBrowser([relay.url], { autoplay: true });
  try {
    const opened = c.context.waitForEvent('page');
    await c.popup.fill('#name', 'Olga');
    await c.popup.fill('#code', code);
    await c.popup.click('#join button');
    const z = await opened;
    await z.waitForLoadState();
    await agree(x, z, (s) => !s.paused, { timeout: 10000 });
    await click(z);
    await agree(x, z, (s) => s.paused);
    await agree(y, z, (s) => s.paused);
    assert.equal(await a.popup.locator('#people li').count(), 3);
    await c.ask('leave');
    await a.popup.waitForFunction(() => document.querySelectorAll('#people li').length === 2);
  } finally {
    await c.close();
  }
  await closePages();
});

test('the server sees only encrypted data', () => {
  assert.ok(relay.wire.length > 20);
  for (const packet of relay.wire) assert.doesNotMatch(packet.toString('latin1'), /localhost|Max|Sam|paused/);
});

test('addresses other than web pages are refused', async () => {
  const tabId = await a.worker.evaluate(async () => (await chrome.tabs.create({ url: 'chrome://version', active: false })).id);
  assert.deepEqual(await a.ask('share', { tabId }), { ok: false, error: 'errSite' });
  await closePages();
});

test('sharing the same page again reopens it for a friend who closed it', async () => {
  const [, y] = await share(a, b, `${site.url}/empty`);
  await y.close();
  const [, again] = await share(a, b, `${site.url}/empty`);
  assert.equal(again.url(), `${site.url}/empty`);
  await closePages();
});

test('leaving stops the sync and is visible to the friend', async () => {
  const [x, y] = await share(a, b, `${site.url}/`);
  await b.popup.click('#leave');
  await a.popup.waitForSelector('#stage.waiting');
  await click(x);
  await sleep(1000);
  assert.equal((await state(y)).paused, true);
  assert.deepEqual([...a.errors, ...b.errors], []);
});
