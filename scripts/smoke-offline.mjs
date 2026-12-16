// Checks the installed app (docs/plans/14-slices.md, V5) in headless Chrome, against a server of its own that it can
// stop, change or put behind a pretend login:
//   1. the first visit downloads every file, with its progress, before the trainer opens;
//   2. with the server stopped, the trainer opens and trains: a few session items and two coached moves;
//   3. a new version (index.html changed) downloads only what changed, the page offers it, and Reload shows it;
//   4. a lapsed login (every request sent to a login page) asks you to sign in again, and training carries on.
// Usage: npm run build:device && node scripts/smoke-offline.mjs [dir, default dist-device]   (PHONE=1: the Pixel's screen)
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { tmpdir } from 'node:os';
import { PIXEL, fitLog } from './phone.mjs';

const DIR = path.resolve(process.argv[2] ?? 'dist-device');
const PORT = 8795;
const URL = `http://localhost:${PORT}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', png: 'image/png', webmanifest: 'application/manifest+json' };

// --- The server: the build's files behind a pretend Cloudflare Access (a request without its cookie is sent to a login
// page; /login sets it), with overlays (a new version), or every request sent to the login page (a lapsed login).
let overlay = new Map();
let lapsed = false;
let slow = true; // the first visit: each file takes a while, as over a phone's signal, so the progress shows
const requests = [];
const server = http.createServer(async (req, res) => {
  if (slow) await sleep(400);
  const p = decodeURIComponent(new globalThis.URL(req.url, URL).pathname).slice(1) || 'index.html';
  requests.push(p);
  if (p === 'login') {
    res.writeHead(302, { 'set-cookie': 'CF_Authorization=ok; Path=/; HttpOnly; Secure; SameSite=None', location: '/' });
    return res.end();
  }
  if (lapsed || !/(^|; )CF_Authorization=ok/.test(req.headers.cookie ?? '')) {
    if (!lapsed) console.log(`  (asked for ${p} without the login's cookie)`);
    res.writeHead(302, { location: 'https://login.example.invalid/' });
    return res.end();
  }
  let body = overlay.get(p);
  let file = p;
  if (!body) {
    try {
      body = readFileSync(path.join(DIR, p));
    } catch {
      file = 'index.html'; // the host's single-page fallback
      body = overlay.get(file) ?? readFileSync(path.join(DIR, file));
    }
  }
  res.writeHead(200, { 'content-type': TYPES[file.slice(file.lastIndexOf('.') + 1)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(body);
});
const up = () => new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const down = () => new Promise((r) => { server.close(() => r()); server.closeAllConnections(); });

const results = [];
const check = (ok, what) => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };

await up();
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, defaultViewport: { width: 1200, height: 900 } });
const page = await browser.newPage();
if (process.env.PHONE) await page.emulate(PIXEL);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const shots = path.join(tmpdir(), `smoke-offline${process.env.PHONE ? '-phone' : ''}`);
const fit = fitLog();
const look = async (name) => {
  await page.screenshot({ path: `${shots}-${name}.png` });
  if (process.env.PHONE) await fit.check(page, name);
};
const text = () => page.evaluate(() => document.body.innerText);
const button = async (label) => (await page.$$(`xpath/.//button[normalize-space()="${label}"]`))[0];
const waitFor = async (what, test, seconds = 60) => {
  for (let i = 0; i < seconds * 4; i++) {
    if (await test().catch(() => false)) return true;
    await sleep(250);
  }
  console.log(`  (gave up waiting for ${what})`);
  return false;
};
const manifest = JSON.parse(readFileSync(path.join(DIR, 'files.json'), 'utf8'));
const total = manifest.files.reduce((s, f) => s + f.size, 0);

// 1. The first visit, after the login.
const t0 = Date.now();
await page.goto(`${URL}login`);
const sawDownload = await waitFor('the download screen', async () => (await text()).includes('Getting the trainer ready'), 10);
await waitFor('some progress', async () => /[1-9]\d* MB of/.test(await text()), 10);
await look('download');
const samples = new Set();
const opened = await waitFor('the trainer to open', async () => {
  const t = await text();
  const m = t.match(/(\d+) MB of (\d+) MB/);
  if (m) samples.add(m[1]);
  return t.includes('Your training record');
}, 180);
slow = false;
if (!opened) console.log(`  the page shows: ${(await text().catch((e) => e.message)).replace(/\s+/g, ' ').slice(0, 300)}`);
check(sawDownload && opened, `first visit: downloaded ${(total / 1048576).toFixed(0)} MB in ${((Date.now() - t0) / 1000).toFixed(0)} s, progress shown at ${[...samples].join(', ')} MB, then the trainer opened`);
const cached = await page.evaluate(async () => {
  const names = await caches.keys();
  const c = await caches.open(names.find((n) => n.startsWith('othello-trainer-')));
  return { names, n: (await c.keys()).length, controlled: !!navigator.serviceWorker.controller };
});
// Every file, and the list itself (the engine reads it to find its parts).
check(cached.controlled && cached.n === manifest.files.length + 1, `offline files: ${cached.n - 1} of ${manifest.files.length} kept, and the list (${cached.names.join(', ')}); the page is controlled: ${cached.controlled}`);

// 2. No server: the trainer opens and trains.
await down();
await page.reload();
await waitFor('the first run, offline', async () => !!(await button('Start fresh')), 30);
await (await button('Start fresh'))?.click();
await waitFor('the welcome', async () => !!((await button('Start from the beginning')) ?? (await button('Start'))), 30);
await (await button('Start from the beginning'))?.click();
await waitFor('today’s session', async () => !!(await button('Start')), 30);
await (await button('Start'))?.click();
let answered = 0;
const enabled = async (label) => { const b = await button(label); return b && !(await b.evaluate((x) => x.disabled)) ? b : null; };
for (let i = 0; i < 60 && answered < 8; i++) {
  await sleep(300);
  const go = (await enabled('Continue')) ?? (await enabled('Finish lesson')) ?? (await enabled('Next'));
  if (go) { await go.click(); answered++; continue; }
  let pressed = false;
  for (const label of ['Show me', 'Show me on this board', 'Now you count', 'I can’t count it', 'Pass']) {
    const b = await enabled(label);
    if (b) { await b.click(); pressed = true; break; }
  }
  if (pressed) continue;
  if (await button('Check')) {
    await (await page.$('.board .hit'))?.click();
    await (await button('Check')).click();
    continue;
  }
  const choice = await page.$('.choices button');
  if (choice) { await choice.click(); continue; }
  await (await page.$('.board .hit'))?.click();
}
check(answered >= 5, `offline: ${answered} session items answered`);
await (await page.$('header nav button:nth-child(2)')).click();
await waitFor('the coached game', async () => !!(await button('Play Black')), 20);
await (await button('Play Black'))?.click();
const status = () => page.evaluate(() => [...document.querySelectorAll('.mode-card .status')].find((e) => e.getBoundingClientRect().width > 0)?.textContent ?? '');
let moves = 0;
for (let i = 0; i < 120 && moves < 2; i++) {
  await sleep(250);
  if (!(await status()).endsWith('Your move.')) continue;
  const hits = [];
  for (const h of await page.$$('.board .hit')) if (await h.boundingBox()) hits.push(h);
  const h = hits[0];
  if (!h) continue;
  await h.click();
  await sleep(150);
  if ((await page.evaluate(() => [...document.querySelectorAll('.wheel-note')].some((e) => e.getBoundingClientRect().width > 0 && e.textContent.includes('again to play it'))))) await h.click();
  const shown = await button('Show me');
  if (shown) await (await page.$$('xpath/.//div[contains(@class, "coach-card")]//button[starts-with(normalize-space(), "Play ")]'))[0]?.click();
  moves++;
  await waitFor('the bot’s reply', async () => (await status()).endsWith('Your move.'), 30);
}
check(moves >= 2 && (await status()).endsWith('Your move.'), `offline: ${moves} coached moves played, and the bot answered each (the engine runs from the offline files)`);

// 3. A new version: index.html changed. Only it is downloaded; the page offers it; Reload shows it.
const index = Buffer.from(readFileSync(path.join(DIR, 'index.html'), 'utf8').replace('</body>', '<!-- smoke: version 2 --></body>'));
const v2 = 'smoke2version';
const files2 = manifest.files.map((f) => (f.path === 'index.html' ? { ...f, size: index.length, hash: createHash('sha256').update(index).digest('hex').slice(0, 16) } : f));
overlay = new Map([
  ['index.html', index],
  ['files.json', Buffer.from(JSON.stringify({ version: v2, files: files2 }))],
  ['sw.js', Buffer.from(readFileSync(path.join(DIR, 'sw.js'), 'utf8').replace(manifest.version, v2))],
]);
requests.length = 0;
await up();
await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
const offered = await waitFor('"A new version is ready"', async () => (await text()).includes('A new version is ready'), 60);
await look('new-version');
const fetched = [...new Set(requests)].filter((p) => !['sw.js', 'files.json'].includes(p));
check(offered && fetched.every((p) => p === 'index.html'), `new version offered; downloaded besides the list: ${fetched.join(', ') || 'nothing'}`);
await (await button('Reload'))?.click();
const showsV2 = await waitFor('version 2 after Reload', () => page.evaluate(() => document.documentElement.outerHTML.includes('smoke: version 2')), 30);
const after = await page.evaluate(async () => (await caches.keys()).filter((n) => n.startsWith('othello-trainer-')));
check(showsV2 && after.length === 1 && after[0].endsWith(v2), `Reload shows the new version; caches now: ${after.join(', ')}`);

// 4. The login lapses: every request goes to a login page. The bar asks to sign in; the trainer still works.
lapsed = true;
await page.reload();
const asks = await waitFor('"Sign in again"', async () => (await text()).includes('Sign in again to get updates'), 30);
await look('sign-in-again');
const works = await page.evaluate(() => !!document.querySelector('header nav'));
check(asks && works, 'a lapsed login: the bar asks to sign in again, and the trainer still opens');

if (process.env.PHONE) console.log(fit.report());
console.log(errors.length ? `page errors: ${errors.join(' | ')}` : 'no page errors');
console.log(`screenshots: ${shots}-*.png`);
await browser.close();
await down();
process.exit(results.every(Boolean) && !errors.length && !fit.count ? 0 : 1);
