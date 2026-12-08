// Clicks through a whole training session in headless Chrome and reports what happened.
// Usage: npm run build && node scripts/smoke-train.mjs [url]
// Without a URL it starts its own server on port 8799 with a throwaway progress database, so your
// real progress (data/private/progress.db) is never touched.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

let server = null;
let scratch = null;
let URL = process.argv[2];
if (!URL) {
  URL = 'http://127.0.0.1:8799/';
  // A server already on the port (left by a crashed run) would quietly serve an old database.
  if (await fetch(`${URL}api/health`).then((r) => r.ok, () => false)) {
    console.error('Port 8799 is already in use: stop the server on it first.');
    process.exit(1);
  }
  scratch = mkdtempSync(path.join(tmpdir(), 'smoke-train-'));
  // Its own process group, so stopping it also stops tsx, node and the engines under npx.
  server = spawn('npx', ['tsx', '--disable-warning=ExperimentalWarning', 'src/server/main.ts'], {
    env: { ...process.env, PORT: '8799', PROGRESS_DB: path.join(scratch, 'progress.db') },
    stdio: 'ignore', detached: true,
  });
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${URL}api/health`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 250));
  }
}
const stop = () => {
  try {
    if (server) process.kill(-server.pid, 'SIGTERM');
  } catch {
    // already gone
  }
  server = null;
  if (scratch) rmSync(scratch, { recursive: true, force: true });
  scratch = null;
};
process.on('exit', stop); // also after a crash
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  defaultViewport: { width: 1320, height: 1000 },
});
const page = await browser.newPage();
browser.on('disconnected', () => console.log('browser disconnected'));
page.on('close', () => console.log('page closed'));
page.on('error', (e) => console.log(`page crashed: ${e.message}`));
// ENDGAME_FAIL=1: the engine fails on every endgame solve, which should skip those items, not count them.
if (process.env.ENDGAME_FAIL) {
  await page.setRequestInterception(true);
  page.on('request', (r) => (r.url().endsWith('/api/analyze') && (r.postData() ?? '').includes('"channel":"endgame"')
    ? r.respond({ status: 500, contentType: 'application/json', body: '{"error":"engine down (smoke test)"}' })
    : r.continue()));
}
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL, { waitUntil: 'networkidle0' });

const text = () => page.evaluate(() => document.body.innerText);
const button = async (label) => (await page.$$(`xpath/.//button[normalize-space()="${label}"]`))[0];
const header = () => page.evaluate(() => document.querySelector('.block-header')?.innerText.replace(/\s+/g, ' ') ?? '');

const mode = await page.evaluate(() => document.querySelector('.segmented .active')?.textContent);
console.log('opens in:', mode);

const enabled = async (label) => {
  const b = await button(label);
  return b && !(await b.evaluate((el) => el.disabled)) ? b : null;
};
const clickFirstHit = async () => {
  const hits = await page.$$('.board .hit');
  if (hits[0]) await hits[0].click(); // one square, right or wrong
};
const shots = (process.env.SHOT ?? path.join(tmpdir(), 'smoke-train')).replace(/\.png$/, '');

/** One step of answering whatever item is showing (right or wrong). Returns false if nothing to do. */
let whyShot = false;
async function answerStep() {
  if ((await page.$('.why')) && !whyShot) {
    whyShot = true;
    await page.screenshot({ path: `${shots}-why.png` });
  }
  const go = (await enabled('Continue')) ?? (await enabled('Finish lesson')) ?? (await button('Next'));
  if (go) return go.click();
  if (await button('Show me')) return (await button('Show me')).click();
  if (await button('Check')) {
    await clickFirstHit();
    return (await button('Check')).click();
  }
  if (await page.$('.choices button')) return (await page.$('.choices button')).click();
  if ((await page.$$('.board .hit')).length) return clickFirstHit();
  if (await button('Pass')) return (await button('Pass')).click();
}

// A first visit offers the quick check (SKIP_PLACEMENT=1 starts from the beginning instead).
if ((await text()).includes('Take the quick check')) {
  if (process.env.SKIP_PLACEMENT) {
    await (await button('Start from the beginning')).click();
  } else {
    await (await button('Take the quick check')).click();
    for (let i = 0; i < 80 && !(await text()).includes('Quick check done'); i++) {
      await sleep(250);
      await answerStep();
    }
    await sleep(300);
    const t = await text();
    console.log(t.slice(t.indexOf('Quick check done'), t.indexOf('Start today')).trim());
    await (await button('Start today’s session')).click();
  }
  await sleep(800);
}
console.log((await text()).split('\n').filter((l) => /Today|min ·|Working on|New unit/.test(l)).join('\n'));
await (await button('Start')).click();
const seen = new Set();
const units = new Set();
let shot = 0;
for (let step = 0; step < 120; step++) {
  await sleep(250);
  if ((await text()).includes('Done for today')) break;
  const h = await header();
  seen.add(h.split(' ')[0]);
  if (h.includes('·')) units.add(h.slice(h.indexOf('·') + 2).replace(/\s+\d+ \/ \d+.*$/, ''));
  const lesson = await page.$('.lesson-text');
  if (lesson && shot === 0) { await page.screenshot({ path: `${shots}-lesson.png` }); shot++; }
  if (lesson && (await page.$('.note-box')) && shot === 1) { await page.screenshot({ path: `${shots}-answered.png` }); shot++; }
  await answerStep();
  // Endgames wait for the exact solve before showing Next.
  for (let i = 0; i < 40 && !(await button('Next')) && !(await enabled('Continue')) && !(await enabled('Finish lesson')) && !(await button('Show me')); i++) await sleep(250);
}
const final = await text();
console.log('blocks seen:', [...seen].join(', '));
console.log('units seen:', [...units].join(', '));
await sleep(500);
const summary = await text();
console.log(summary.slice(summary.indexOf('Done for today')));
await page.screenshot({ path: `${shots}-summary.png` });
console.log(errors.length ? `page errors: ${errors.join(' | ')}` : 'no page errors');
await browser.close();
stop();
process.exit(final.includes('Done for today') && errors.length === 0 ? 0 : 1);
