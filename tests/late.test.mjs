// One person has been watching for a while, the other one opens the page only now.
// Whatever the new player does while it starts, it must join the film and never pull it back.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { agree, meet, openBrowser, sleep, startRelay, startSite, state } from './harness.mjs';

let site, relay, a, b;

before(async () => {
  site = await startSite();
  relay = await startRelay();
  a = await openBrowser([relay.url]);
  b = await openBrowser([relay.url], { autoplay: true });
  await meet(a, b);
});

after(async () => {
  await Promise.all([a?.close(), b?.close()]);
  relay?.close();
  site?.close();
});

const film = (page) => page.waitForFunction(() => document.querySelector('video')?.duration > 60, null, { timeout: 15000 });

// The first person is a minute into the film when the tab is shared
async function watchThenShare(first, second, path, { paused = false } = {}) {
  for (const c of [a, b]) for (const p of c.context.pages()) if (p !== c.popup) await p.close();
  const page = await first.context.newPage();
  await page.goto(site.url + path);
  if (await page.locator('#stage').count()) await page.click('#stage');
  await film(page);
  await sleep(1200);
  await page.locator('video').evaluate(async (v, stop) => { await v.play(); v.currentTime = 60; if (stop) v.pause(); }, paused);
  const opened = second.context.waitForEvent('page');
  const shared = Date.now();
  await first.ask('share', { tabId: await first.tabId(page.url()) });
  const other = await opened;
  await other.waitForURL(page.url());
  await other.waitForLoadState();
  return [page, other, shared];
}

// The film never went back for the one who was watching
function watchdog(page) {
  let low = Infinity, on = true;
  const done = (async () => {
    while (on) { low = Math.min(low, (await state(page)).time); await sleep(100); }
    return low;
  })();
  done.catch(() => {}); // a failed test closes the page first
  return () => { on = false; return done; };
}

const directions = [['the friend', () => [a, b]], ['the host', () => [b, a]]];

for (const [who, pair] of directions) {
  for (const [name, path] of [['a player that loads on click', '/lazy'], ['a site that rewinds the film at the start', '/restart'], ['an ad before the film', '/ads']]) {
    test(`${who} opens the page later: ${name}`, async () => {
      const [first, second] = pair();
      const [x, y] = await watchThenShare(first, second, path);
      const lowest = watchdog(x);
      await y.click('#stage');
      await film(y);
      await agree(x, y, (s) => !s.paused && s.time > 59, { timeout: 12000 });
      await sleep(5500); // past the time in which the site itself may touch the player
      await agree(x, y, (s) => !s.paused && s.time > 63, { timeout: 3000 });
      const low = await lowest();
      assert.ok(low > 59, `the film went back to ${low.toFixed(1)}`);
    });
  }
}

test('pressing play on a new page starts a paused film where the friend stopped', async () => {
  const [x, y] = await watchThenShare(a, b, '/lazy', { paused: true });
  await sleep(1500);
  await y.click('#stage');
  await agree(x, y, (s) => !s.paused && s.time > 59, { timeout: 8000 });
});

test('an ad in the middle of the film does not disturb the friend', async () => {
  const [x, y] = await watchThenShare(a, b, '/ads');
  await y.click('#stage');
  await film(y);
  await agree(x, y, (s) => !s.paused && s.time > 59, { timeout: 12000 });
  const lowest = watchdog(y);
  await x.locator('video').evaluate((v) => {
    const at = v.currentTime;
    v.src = '/ad.webm';
    v.play();
    v.addEventListener('timeupdate', function check() {
      if (v.currentTime < 3) return;
      v.removeEventListener('timeupdate', check);
      v.src = '/film.webm';
      v.currentTime = at;
      v.play();
    });
  });
  await sleep(2000);
  assert.equal((await state(y)).paused, false);
  await film(x);
  await agree(x, y, (s) => !s.paused && s.time > 60, { timeout: 8000 });
  assert.ok(await lowest() > 59);
});

test('whoever presses play first starts a film nobody has opened yet', async () => {
  for (const c of [a, b]) for (const p of c.context.pages()) if (p !== c.popup) await p.close();
  const x = await a.context.newPage();
  await x.goto(`${site.url}/lazy`);
  const opened = b.context.waitForEvent('page');
  await a.ask('share', { tabId: await a.tabId(x.url()) });
  const y = await opened;
  await y.waitForURL(x.url());
  await y.waitForLoadState();
  await y.click('#stage');
  await film(y);
  await sleep(5000);
  await x.click('#stage');
  await film(x);
  await agree(x, y, (s) => !s.paused && s.time > 4, { timeout: 8000 });
});

test('someone who has just joined can skip right away', async () => {
  const [x, y] = await watchThenShare(a, b, '/skip', { paused: true });
  await sleep(1500);
  await y.click('button');
  await agree(x, y, (s) => s.time > 79, { timeout: 3000 });
});
