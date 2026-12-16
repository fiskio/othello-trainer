// Plays a whole coached game in headless Chrome, making random moves, and reports what the coach did.
// Usage: npm run build && node scripts/smoke-coach.mjs
// SESSION=1 plays it inside the daily session instead (a game day): warm-up, reviews, the game, the summary.
// PHONE=1 plays it on the Pixel's screen (scripts/phone.mjs) and checks that every screen fits and every control is
// big enough to tap.
// It starts its own server on port 8796 with a throwaway progress database in which the S1 units up
// to mobility are mastered and evaporation is being practised, so the coach has units to test.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { PIXEL, fitLog } from './phone.mjs';

const scratch = mkdtempSync(path.join(tmpdir(), 'smoke-coach-'));
const db = path.join(scratch, 'progress.db');
const evaporation = JSON.parse(readFileSync('data/practice/items.json', 'utf8')).items.filter((i) => i.unit === 'evaporation').slice(0, 4).map((i) => i.id);
spawnSync('npx', ['tsx', '--disable-warning=ExperimentalWarning', '-e', `
  import { openProgress } from './src/server/progressNode.ts';
  const p = openProgress(${JSON.stringify(db)});
  for (const u of ['flips', 'passing', 'legal-moves', 'corners', 'x-squares', 'threat-check', 'mobility']) { p.markMastered(u); p.completeLesson(u); }
  p.completeLesson('evaporation');
  for (const id of ${JSON.stringify(evaporation)}) p.recordAttempt({ itemId: id, correct: true, ms: 5000, answer: '' });
  p.close();`], { stdio: 'inherit' });

const URL = 'http://127.0.0.1:8796/';
// A server already on the port (left by a crashed run) would quietly serve an old database.
if (await fetch(`${URL}api/health`).then((r) => r.ok, () => false)) {
  console.error('Port 8796 is already in use: stop the server on it first.');
  process.exit(1);
}
// Its own process group, so stopping it also stops tsx, node and the engines under npx.
const server = spawn('npx', ['tsx', '--disable-warning=ExperimentalWarning', 'src/server/main.ts'], {
  env: { ...process.env, PORT: '8796', PROGRESS_DB: db }, stdio: 'ignore', detached: true,
});
for (let i = 0; i < 60 && !(await fetch(`${URL}api/health`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
let stopped = false;
const stop = () => {
  if (stopped) return;
  stopped = true;
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {
    // already gone
  }
  rmSync(scratch, { recursive: true, force: true });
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
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const SESSION = !!process.env.SESSION;
await page.goto(`${URL}?mode=${SESSION ? 'train' : 'coach'}`, { waitUntil: 'networkidle0' });
const shots = (process.env.SHOT ?? path.join(tmpdir(), SESSION ? 'smoke-coach-session' : 'smoke-coach')).replace(/\.png$/, '') + (PHONE ? '-phone' : '');
const phoneCheck = (where) => (PHONE ? fit.check(page, where) : null);
const button = async (label) => (await page.$$(`xpath/.//button[normalize-space()="${label}"]`))[0];
const text = () => page.evaluate(() => document.body.innerText);

if (SESSION) {
  // A game day: the blocks before the game, answered with whatever is clickable.
  const intro = await text();
  console.log(intro.split('\n').filter((l) => /min ·|game day/.test(l)).join('\n'));
  if (!intro.includes('game day')) errors.push('not a game day');
  await (await button('Start')).click();
  for (let i = 0; i < 150 && !(await text()).includes('Today’s coached game'); i++) {
    await sleep(250);
    await phoneCheck('session before the game');
    const next = (await button('Next')) ?? (await button('Continue'));
    if (next) { await next.click(); continue; }
    if (await button('Check')) {
      await (await page.$('.board .hit'))?.click();
      await (await button('Check')).click();
      continue;
    }
    const choice = await page.$('.choices button');
    if (choice) { await choice.click(); continue; }
    await (await page.$('.board .hit'))?.click();
  }
}
/** "Play e3 anyway" / "Play e3" on the coach's card (not the "Play vs engine" tab). */
const playOnCard = async () => (await page.$$('xpath/.//div[contains(@class, "coach-card")]//button[starts-with(normalize-space(), "Play ")]'))[0];
const status = () => page.evaluate(() => document.querySelector('.mode-card .status')?.textContent ?? '');
/** Plays a square. With a training wheel on, the first click shows what the move gives and a second plays it. */
const playSquare = async (hit) => {
  if (!hit) return;
  await hit.click();
  await sleep(100);
  if ((await page.evaluate(() => document.querySelector('.wheel-note')?.textContent ?? '')).includes('again to play it')) await hit.click();
};

console.log((await page.evaluate(() => document.body.innerText)).split('\n').find((l) => l.startsWith('Testing')) ?? 'no units listed');
await page.screenshot({ path: `${shots}-start.png` });
await phoneCheck('before the game');
await (await button('Play Black')).click();

let misses = 0;
let shot = 0;
const t0 = Date.now();
while (Date.now() - t0 < 480000) { // a game with random moves; slower on a busy machine
  await sleep(250);
  const s = await status();
  if (/^(You won|You lost|Draw)/.test(s)) break;
  await phoneCheck('the game');
  if (SESSION && shot === 0 && (await page.$('.board-column .board'))) { await page.screenshot({ path: `${shots}-playing.png` }); shot = -1; }
  const showMe = await button('Show me');
  if (showMe) {
    misses++;
    if (shot++ === 0) await page.screenshot({ path: `${shots}-hint.png` });
    // Alternate: try another move, ask to be shown, or play it anyway.
    await phoneCheck('the coach stops a move');
    if (misses % 3 === 1) {
      const hits = await page.$$('.board .hit');
      await playSquare(hits[Math.floor(Math.random() * hits.length)]);
    } else if (misses % 3 === 2) {
      await showMe.click();
      await sleep(200);
      if (shot === 1) await page.screenshot({ path: `${shots}-shown.png` });
      await phoneCheck('the coach shows the answer');
      const hits = await page.$$('.board .hit');
      await hits[0]?.click();
    } else {
      await (await playOnCard())?.click();
    }
    continue;
  }
  const keep = await playOnCard();
  if (keep) {
    await keep.click(); // a second miss: the answer is showing
    continue;
  }
  if (s === 'Your move.' || s.endsWith('Your move.')) {
    const hits = await page.$$('.board .hit');
    await playSquare(hits[Math.floor(Math.random() * hits.length)]);
  }
}
// The review: wait for it, then open the first mistake.
for (let i = 0; i < 120 && (await page.evaluate(() => document.body.innerText.includes('Looking over your game'))); i++) await sleep(250);
const head = await page.$('.mistake-head');
if (head) {
  await head.click();
  await sleep(300);
}
await page.screenshot({ path: `${shots}-end.png`, fullPage: PHONE });
await phoneCheck('the review');
const review = await page.evaluate(() => document.querySelector('.mode-card.review')?.innerText ?? '');
console.log(review);
const end = await page.evaluate(() => document.querySelector('aside')?.innerText ?? '');
console.log(`status: ${await status()}`);
console.log(end.split('\n').filter((l) => /spotted|steps|stays|set up/.test(l)).join('\n'));
const state = await fetch(`${URL}api/coach/state`).then((r) => r.json());
const plan = await fetch(`${URL}api/train/session`).then((r) => r.json());
console.log(`games this week: ${state.gamesThisWeek}; strength ${state.strength}; review cards from the game: ${plan.review.filter((p) => p.id.startsWith('game:')).length}`);
if (!review.includes('Move ') && !review.includes('No move of yours')) errors.push('no game review shown');
if (SESSION) {
  for (let i = 0; i < 40 && !(await button('Continue')); i++) await sleep(250);
  await (await button('Continue')).click();
  for (let i = 0; i < 40 && !(await text()).includes('Done for today'); i++) await sleep(250);
  await sleep(500);
  const summary = await text();
  console.log(summary.slice(summary.indexOf('Done for today'), summary.indexOf('Your path')).trim());
  if (!/Coached game\s+You (won|lost|drew)/.test(summary)) errors.push('no game row in the summary');
  await page.screenshot({ path: `${shots}-summary.png`, fullPage: PHONE });
  await phoneCheck('done');
}
if (PHONE) console.log(fit.report());
console.log(errors.length ? `page errors:\n${errors.join('\n')}` : 'no page errors');
console.log(`screenshots: ${shots}-start.png, -hint.png, -shown.png, -end.png`);
await browser.close();
stop();
process.exit(errors.length || fit.count ? 1 : 0);
