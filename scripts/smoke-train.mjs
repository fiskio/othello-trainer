// Clicks through a whole training session in headless Chrome and reports what happened.
// Usage: npm run build && node scripts/smoke-train.mjs [url]
// Without a URL it starts its own server on port 8799 with a throwaway progress database, so your
// real progress (data/private/progress.db) is never touched.
// PHONE=1 walks it on the Pixel's screen (scripts/phone.mjs), checks that every screen fits and every control is big
// enough to tap, and then visits Progress, Analyse and Play.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { PIXEL, fitLog } from './phone.mjs';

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
const PHONE = !!process.env.PHONE;
if (PHONE) await page.emulate(PIXEL);
const fit = fitLog();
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

const mode = await page.evaluate(() => document.querySelector('.segmented .active')?.innerText);
console.log('opens in:', mode);

const enabled = async (label) => {
  const b = await button(label);
  return b && !(await b.evaluate((el) => el.disabled)) ? b : null;
};
const clickFirstHit = async () => {
  const hits = await page.$$('.board .hit');
  if (hits[0]) await hits[0].click(); // one square, right or wrong
};
const shots = (process.env.SHOT ?? path.join(tmpdir(), 'smoke-train')).replace(/\.png$/, '') + (PHONE ? '-phone' : '');
// On the phone: the first screen of each kind, as it shows without scrolling.
const shotOnce = new Set();
async function phoneCheck(where) {
  if (!PHONE) return;
  await fit.check(page, where);
  const kind = where.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
  if (!shotOnce.has(kind)) {
    shotOnce.add(kind);
    await page.screenshot({ path: `${shots}-${kind}.png` });
  }
}

/** A button that moves the item on is showing. */
const ready = async () => {
  for (const label of ['Next', 'Continue', 'Finish lesson', 'Show me', 'Show me on this board', 'Now you count', 'I can’t count it', 'Next move', 'Finish']) {
    if (await enabled(label)) return true;
  }
  return false;
};
/** One step of answering whatever item is showing (right or wrong). Returns false if nothing to do. */
let whyShot = false;
async function answerStep() {
  if ((await page.$('.why')) && !whyShot) {
    whyShot = true;
    await page.screenshot({ path: `${shots}-why.png` });
  }
  const go = (await enabled('Continue')) ?? (await enabled('Finish lesson')) ?? (await button('Next'));
  if (go) return go.click();
  // Counting endgames: the worked example, then the count (not attempted: "I can't count it").
  for (const label of ['Show me on this board', 'Now you count', 'I can’t count it', 'Next move', 'Finish']) {
    const b = await enabled(label);
    if (b) return b.click();
  }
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
      await phoneCheck('quick check');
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
await phoneCheck('today');
await (await button('Start')).click();
const seen = new Set();
const units = new Set();
let shot = 0;
let lastHeader = '';
const offScreen = new Set(); // blocks where an item opened with its board scrolled off the top
for (let step = 0; step < 120; step++) {
  await sleep(250);
  if ((await text()).includes('Done for today')) break;
  const h = await header();
  seen.add(h.split(' ')[0]);
  if (h.includes('·')) units.add(h.slice(h.indexOf('·') + 2).replace(/\s+\d+ \/ \d+.*$/, ''));
  const lesson = await page.$('.lesson-text');
  if (lesson && shot === 0) { await page.screenshot({ path: `${shots}-lesson.png` }); shot++; }
  if (lesson && (await page.$('.note-box')) && shot === 1) { await page.screenshot({ path: `${shots}-answered.png` }); shot++; }
  await phoneCheck(h.split(' ')[0] || 'session');
  // A new item opens with its board on the screen, not scrolled off above it. (The item is the block and its
  // count, "New 3 / 13": the header's clock changes every second.)
  const item = h.match(/^.*?\d+ \/ \d+/)?.[0] ?? h;
  if (PHONE && item !== lastHeader) {
    const top = await page.evaluate(() => document.querySelector('.board')?.getBoundingClientRect().top ?? 0);
    if (top < 0) offScreen.add(h.split(' ')[0]);
  }
  lastHeader = item;
  // On the phone, once mid-session: the Game tab, with the session's board kept behind it, then back (Resume).
  if (PHONE && step === 6 && (await page.$('.board'))) {
    await (await page.$('header nav button:nth-child(2)')).click();
    await sleep(1200);
    await phoneCheck('game tab mid-session');
    await (await page.$('header nav button:nth-child(1)')).click();
    await sleep(500);
    await (await button('Resume'))?.click();
    await sleep(300);
  }
  await answerStep();
  await sleep(150);
  await phoneCheck(`${h.split(' ')[0] || 'session'} answered`);
  // Endgames wait for the exact solve before showing Next.
  for (let i = 0; i < 40 && !(await ready()); i++) await sleep(250);
}
const final = await text();
console.log('blocks seen:', [...seen].join(', '));
console.log('units seen:', [...units].join(', '));
await sleep(500);
const summary = await text();
console.log(summary.slice(summary.indexOf('Done for today')));
await page.screenshot({ path: `${shots}-summary.png`, fullPage: PHONE });
await phoneCheck('done');

// On the phone, the other tabs: Progress (a tap on a chart shows that day), and the analysis board and the engine
// you play, whose levels stop at 12.
const tour = [];
if (PHONE) {
  const tab = async (n) => {
    await (await page.$(`header nav button:nth-child(${n})`)).click();
    await sleep(800);
  };
  await tab(3);
  for (let i = 0; i < 40 && !(await page.$('.pg-chart svg')); i++) await sleep(250);
  await phoneCheck('progress');
  await page.screenshot({ path: `${shots}-progress-full.png`, fullPage: true });
  const chart = await page.$$('.pg-chart svg');
  const tip = () => page.evaluate(() => [...document.querySelectorAll('.pg-chart .graph-tooltip')].map((t) => t.textContent).join(' | '));
  const before = await tip();
  const last = chart.at(-1); // minutes a day: today is the rightmost column
  if (last) {
    await last.scrollIntoView();
    const box = await last.boundingBox();
    await page.touchscreen.tap(box.x + box.width - 12, box.y + box.height / 2);
    await sleep(200);
  }
  const after = await tip();
  tour.push([after !== before && /min ·/.test(after), `a tap on the minutes chart shows the day: ${after.split(' | ').at(-1)}`]);
  await tab(4);
  await phoneCheck('analyse');
  const depths = await page.evaluate(() => [...document.querySelectorAll('.controls select option')].map((o) => o.value).join(','));
  tour.push([depths === '10,12', `analysis levels on the phone: ${depths}`]);
  await tab(5);
  await phoneCheck('play');
  const levels = await page.evaluate(() => [...document.querySelectorAll('select[aria-label="Engine level"] option')].map((o) => Number(o.value)));
  tour.push([Math.max(...levels) === 12, `engine levels on the phone: ${levels.join(',')}`]);
  tour.push([offScreen.size === 0, offScreen.size ? `items opened with the board scrolled off: ${[...offScreen].join(', ')}` : 'every item opened with its board on the screen']);
  for (const [ok, what] of tour) console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  console.log(fit.report());
  console.log(`screenshots: ${shots}-*.png`);
}
console.log(errors.length ? `page errors: ${errors.join(' | ')}` : 'no page errors');
await browser.close();
stop();
process.exit(final.includes('Done for today') && errors.length === 0 && fit.count === 0 && tour.every(([ok]) => ok) ? 0 : 1);
