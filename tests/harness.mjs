// Two real browsers with the extension, a local message server instead of the public ones,
// and a small site with a film.
import { createReadStream, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Aedes } from 'aedes';
import { chromium } from 'playwright';
import { WebSocketServer, createWebSocketStream } from 'ws';

const EXTENSION = fileURLToPath(new URL('../extension', import.meta.url));
const FILMS = { '/film.webm': 'film.webm', '/ad.webm': 'ad.webm' };
for (const [path, file] of Object.entries(FILMS)) FILMS[path] = fileURLToPath(new URL(`fixtures/${file}`, import.meta.url));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const player = (attrs = 'controls') => `<video src="/film.webm" ${attrs} style="width:640px;display:block"></video>`;
const lazy = (begin) => `<h1>Click to load</h1><div id="stage" style="width:640px;height:360px;background:#222"></div><script>
  document.querySelector('#stage').addEventListener('click', (e) => {
    const v = document.createElement('video');
    v.controls = true;
    v.style.cssText = 'width:640px;height:360px;display:block';
    e.currentTarget.replaceChildren(v);
    ${begin}
  }, { once: true });</script>`;
const PAGES = {
  '/': `<h1>First</h1>${player()}<p><a href="/second">Next</a></p>`,
  '/second': `<h1>Second</h1>${player('controls autoplay')}`,
  '/embed': '<h1>Embedded</h1><iframe src="{other}/frame" allow="autoplay; fullscreen" width="700" height="420"></iframe>',
  '/frame': player(),
  '/shadow': `<h1>Shadow</h1><div id="x"></div><script>x.attachShadow({mode:'open'}).innerHTML='${player()}'</script>`,
  '/strict': `<h1>Strict</h1>${player()}`,
  '/slow': `<h1>Slow</h1>${player().replace('film.webm', 'film.webm?slow')}`,
  '/app': `<h1>App</h1>${player()}<button onclick="history.pushState({},'','/app?episode=2')">Episode 2</button>`,
  '/live': `<h1>Live</h1><video controls style="width:640px;height:360px;display:block"></video><canvas width="640" height="360" hidden></canvas><script>
    const c = document.querySelector('canvas'), v = document.querySelector('video'), x = c.getContext('2d');
    setInterval(() => { x.fillStyle = '#' + Math.random().toString(16).slice(2, 8); x.fillRect(0, 0, 640, 360); }, 50);
    v.srcObject = c.captureStream(20);</script>`,
  // Players that do nothing until a click, as on many film sites
  '/lazy': lazy("v.src = '/film.webm'; v.play();"),
  // The same, and shortly after the start the site moves the film to where it wants to begin
  '/restart': lazy("v.src = '/film.webm'; v.play(); v.addEventListener('playing', () => setTimeout(() => { v.currentTime = 0; }, 700), { once: true });"),
  // An ad in the same player before the film
  '/ads': lazy("v.src = '/ad.webm'; v.play(); v.addEventListener('ended', () => { v.src = '/film.webm'; v.play(); }, { once: true });"),
  '/skip': `<h1>Skip</h1>${player()}<button onclick="document.querySelector('video').currentTime += 20">Skip 20 seconds</button>`,
  '/empty': '<h1>No video here</h1>'
};

export async function startSite(pages = PAGES) {
  const server = createServer((req, res) => {
    const { pathname, search } = new URL(req.url, 'http://x');
    const FILM = FILMS[pathname];
    if (FILM) {
      const size = statSync(FILM).size;
      const [, from, to] = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '') ?? [];
      const start = Number(from ?? 0), end = to ? Number(to) : size - 1;
      res.writeHead(from ? 206 : 200, {
        'content-type': 'video/webm', 'accept-ranges': 'bytes', 'content-length': end - start + 1,
        ...(from && { 'content-range': `bytes ${start}-${end}/${size}` })
      });
      if (search !== '?slow') return createReadStream(FILM, { start, end }).pipe(res);
      return (async () => { // a site where every seek has to wait for the network
        await sleep(from && start > 0 ? 900 : 0);
        for await (const chunk of createReadStream(FILM, { start, end, highWaterMark: 16384 })) {
          if (res.destroyed) return;
          res.write(chunk);
          await sleep(120);
        }
        res.end();
      })();
    }
    if (pathname === '/strict') {
      res.setHeader('content-security-policy', "default-src 'none'; media-src 'self'; style-src 'none'; require-trusted-types-for 'script'");
    }
    const page = pages[pathname];
    res.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page ? `<!doctype html>${page.includes('<title>') ? '' : `<title>${pathname}</title>`}${page.replace('{other}', `http://127.0.0.1:${server.address().port}`)}` : '');
  });
  await new Promise((r) => server.listen(0, r));
  return { url: `http://localhost:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

export async function startRelay() {
  const broker = await Aedes.createBroker();
  const wire = [];
  broker.on('publish', (p) => wire.push(Buffer.from(p.payload)));
  const server = createServer();
  const sockets = new WebSocketServer({ server, handleProtocols: () => 'mqtt' });
  let down = false;
  sockets.on('connection', (ws, req) => {
    ws.on('error', () => {});
    if (down) return ws.terminate();
    const stream = createWebSocketStream(ws);
    stream.on('error', () => {});
    broker.handle(stream, req);
  });
  await new Promise((r) => server.listen(0, r));
  return {
    url: `ws://localhost:${server.address().port}`, wire,
    drop(stayDown = false) { down = stayDown; for (const ws of sockets.clients) ws.terminate(); },
    up() { down = false; },
    close() { this.drop(); broker.close(); server.close(); }
  };
}

export async function openBrowser(relays, { autoplay = false, ...options } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'copause-'));
  const context = await chromium.launchPersistentContext(dir, {
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chromium' }), headless: true, ...options,
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`, '--no-proxy-server',
      ...(autoplay ? ['--autoplay-policy=no-user-gesture-required'] : [])]
  });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  await worker.evaluate((brokers) => chrome.storage.local.set({ brokers }), relays);
  const popupUrl = `chrome-extension://${worker.url().split('/')[2]}/popup.html`;
  const popup = await context.newPage();
  const errors = [];
  popup.on('pageerror', (e) => errors.push(e.message));
  await popup.setViewportSize({ width: 360, height: 600 });
  await popup.goto(popupUrl);
  await popup.waitForSelector('body.ready');
  const ask = (cmd, args) => popup.evaluate((m) => chrome.runtime.sendMessage(m), { to: 'bg', cmd, ...args });
  return {
    context, worker, popup, popupUrl, errors, ask,
    tabId: (url) => worker.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)?.id, url),
    async close() { await context.close(); rmSync(dir, { recursive: true, force: true }); }
  };
}

// Stops the background script the way Chrome does when it needs memory
export async function stopWorker(browser) {
  const session = await browser.context.newCDPSession(browser.popup);
  await session.send('ServiceWorker.enable');
  await session.send('ServiceWorker.stopAllWorkers');
  await session.detach();
}

// Picks a language without opening the menu: the popup may be in a background tab, where clicks wait for animations
export const setLanguage = (popup, lang) => popup.locator(`#langs [lang="${lang}"]`).evaluate((item) => item.click());

export async function meet(a, b, names = ['Max', 'Sam']) {
  await a.popup.fill('#name', names[0]);
  await a.popup.click('#create .main');
  await a.popup.waitForSelector('#room:visible');
  const code = await a.popup.textContent('#mycode');
  await b.popup.fill('#name', names[1]);
  await b.popup.fill('#code', code);
  await b.popup.click('#join button');
  await a.popup.waitForSelector('#stage.ready, #stage.sync');
  await b.popup.waitForSelector('#stage.ready, #stage.sync');
  return code;
}

// Opens a page for A, shares it, returns the pages of both
export async function share(a, b, url) {
  const pageA = await a.context.newPage();
  await pageA.goto(url);
  const tabId = await a.tabId(pageA.url());
  const opened = b.context.pages().find((p) => p.url().startsWith('http')) ?? b.context.waitForEvent('page');
  await a.ask('share', { tabId });
  const pageB = await opened;
  await pageB.waitForURL(pageA.url());
  await pageB.waitForLoadState();
  await sleep(1500);
  return [pageA, pageB];
}

export const state = (target) => (target.state ? target.state()
  : target.locator('video').evaluate((v) => ({ paused: v.paused, time: v.currentTime, rate: v.playbackRate })));

// A player in an iframe. Playwright sometimes loses such frames in tabs opened by the extension,
// so this reads the player through the browser itself and clicks at a point on the page.
export const embedded = (browser, page) => {
  const run = (func, args = []) => browser.worker.evaluate(async ([url, code, values]) => {
    const tab = (await chrome.tabs.query({})).find((t) => t.url === url);
    const actions = {
      state: () => { const v = document.querySelector('video'); return v && { paused: v.paused, time: v.currentTime, rate: v.playbackRate }; },
      set: (key, value) => { const v = document.querySelector('video'); if (v) v[key] = value; },
      corner: () => { const r = document.querySelector('iframe')?.getBoundingClientRect(); return r && { x: r.x, y: r.y }; }
    };
    const frames = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: actions[code], args: values });
    return frames.map((f) => f.result).find(Boolean);
  }, [page.url(), func, args]);
  return {
    state: () => run('state'),
    set: (key, value) => run('set', [key, value]),
    async click() {
      const { x, y } = await run('corner');
      await page.mouse.click(x + 300, y + 120);
    }
  };
};

// Waits until both players agree and meet the condition
export async function agree(x, y, wanted, { within = 0.9, timeout = 6000 } = {}) {
  const end = Date.now() + timeout;
  let seen;
  while (Date.now() < end) {
    const [p, q] = seen = await Promise.all([state(x), state(y)]);
    if (p.paused === q.paused && p.rate === q.rate && Math.abs(p.time - q.time) < within && wanted(p) && wanted(q)) return seen;
    await sleep(60);
  }
  throw new Error(`players disagree: ${JSON.stringify(seen)}`);
}
