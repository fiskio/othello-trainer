// Checks V6's sync end to end on this Mac (docs/plans/14-slices.md): the Worker with its sync store runs locally
// (`wrangler dev`, a fresh local D1, Access's dev login from wrangler.jsonc), and two browser profiles are two devices.
//   1. A trains a few items and syncs; the header says "Synced".
//   2. B opens with an empty record: it brings A's record over by itself, and shows the same exercises.
//   3. B trains; A syncs and has B's answers too.
// Usage: npm run build:device && node scripts/smoke-sync.mjs
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const PORT = 8788;
const URL = `http://localhost:${PORT}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = mkdtempSync(path.join(tmpdir(), 'smoke-sync-'));
const env = { ...process.env, WRANGLER_HIDE_BANNER: 'true', CI: 'true' };

const migrated = spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'othello-trainer', '--local', '--persist-to', state], { env, encoding: 'utf8' });
if (migrated.status !== 0) throw new Error(`migrations: ${migrated.stderr || migrated.stdout}`);
const worker = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--persist-to', state], { env, stdio: 'ignore', detached: true });
const stop = () => {
  try { process.kill(-worker.pid, 'SIGTERM'); } catch { /* gone */ }
  rmSync(state, { recursive: true, force: true });
};
process.on('exit', stop);
for (let i = 0; i < 120 && !(await fetch(`${URL}sync/hello`).then((r) => r.ok, () => false)); i++) await sleep(250);

const results = [];
const check = (ok, what) => { results.push(ok); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };
const errors = [];

async function openDevice(name) {
  const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, defaultViewport: { width: 1200, height: 900 } });
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(URL);
  return { name, browser, page };
}
const text = (d) => d.page.evaluate(() => document.body.innerText);
const button = async (d, label) => (await d.page.$$(`xpath/.//button[normalize-space()="${label}"]`))[0];
const waitFor = async (what, test, seconds = 60) => {
  for (let i = 0; i < seconds * 4; i++) {
    if (await test().catch(() => false)) return true;
    await sleep(250);
  }
  console.log(`  (gave up waiting for ${what})`);
  return false;
};
const status = (d) => d.page.evaluate(() => document.querySelector('.sync-status')?.textContent ?? '');
/** Syncs now, as coming back to the app does, and waits for "Synced". */
async function syncDevice(d) {
  await d.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await sleep(300);
  return waitFor(`${d.name} to sync`, async () => /^Synced/.test(await status(d)), 60);
}
/** Answers `n` session items (right or wrong). */
async function train(d, n) {
  let answered = 0;
  const enabled = async (label) => { const b = await button(d, label); return b && !(await b.evaluate((x) => x.disabled)) ? b : null; };
  for (let i = 0; i < n * 8 && answered < n; i++) {
    await sleep(300);
    const go = (await enabled('Continue')) ?? (await enabled('Finish lesson')) ?? (await enabled('Next'));
    if (go) { await go.click(); answered++; continue; }
    let pressed = false;
    for (const label of ['Show me', 'Show me on this board', 'Now you count', 'I can’t count it', 'Pass']) {
      const b = await enabled(label);
      if (b) { await b.click(); pressed = true; break; }
    }
    if (pressed) continue;
    if (await button(d, 'Check')) {
      await (await d.page.$('.board .hit'))?.click();
      await (await button(d, 'Check')).click();
      continue;
    }
    const choice = await d.page.$('.choices button');
    if (choice) { await choice.click(); continue; }
    await (await d.page.$('.board .hit'))?.click();
  }
  return answered;
}
/** The Progress page's exercise count. */
async function exercises(d) {
  await (await d.page.$('header nav button:nth-child(3)')).click();
  await waitFor('the Progress page', async () => (await text(d)).includes('exercises'), 30);
  const n = await d.page.evaluate(() => {
    const tile = [...document.querySelectorAll('.tile')].find((t) => t.textContent.includes('exercises'));
    return Number(tile?.querySelector('.tile-value')?.textContent.replace(/\D/g, '') ?? NaN);
  });
  await (await d.page.$('header nav button:nth-child(1)')).click();
  await sleep(500);
  // Leaving for another tab paused the session: carry on.
  await (await button(d, 'Resume'))?.click();
  await sleep(300);
  return n;
}

// 1. A: a first device, so nothing to bring; start fresh, train, sync.
const a = await openDevice('A');
await waitFor('A’s first run', async () => !!(await button(a, 'Start fresh')), 120);
await (await button(a, 'Start fresh')).click();
await waitFor('A’s welcome', async () => !!((await button(a, 'Start from the beginning')) ?? (await button(a, 'Start'))), 30);
await (await button(a, 'Start from the beginning'))?.click();
await waitFor('A’s session', async () => !!(await button(a, 'Start')), 30);
await (await button(a, 'Start')).click();
const trainedA = await train(a, 6);
const syncedA = await syncDevice(a);
const countA = await exercises(a);
check(syncedA && countA > 0, `A trained ${trainedA} items, synced (${await status(a)}): ${countA} exercises`);

// 2. B: a new device of the same learner brings A's record over by itself.
const b = await openDevice('B');
// Over a local network the "Bringing your record" screen can pass too quickly to see: what matters is that B never
// offers "Start fresh", and opens with A's record.
let offeredFresh = false;
const opened = await waitFor('B to open on the session', async () => {
  if (await button(b, 'Start fresh')) offeredFresh = true;
  return !!(await b.page.$('header nav'));
}, 180);
const countB = await exercises(b);
check(opened && !offeredFresh && countB === countA, `B brought A's record over by itself (${countB} exercises, A has ${countA})`);

// 3. B trains; A syncs and sees B's answers.
await waitFor('B’s session', async () => !!((await button(b, 'Start')) ?? (await button(b, 'Continue today’s session')) ?? (await b.page.$('.board'))), 30);
await (await button(b, 'Start'))?.click();
const trainedB = await train(b, 4);
const syncedB = await syncDevice(b);
const countB2 = await exercises(b);
await syncDevice(a);
const countA2 = await exercises(a);
check(syncedB && countB2 > countB && countA2 === countB2, `B trained ${trainedB} more (${countB2} exercises); after A synced, A has ${countA2}`);

// The store: one learner, each row once.
const q = spawnSync('npx', ['wrangler', 'd1', 'execute', 'othello-trainer', '--local', '--persist-to', state, '--json', '--command',
  'select (select count(*) from learners) as learners, (select count(*) from rows) as rows, (select count(distinct hash) from rows) as distinct_rows'], { env, encoding: 'utf8' });
const stored = JSON.parse(q.stdout)[0]?.results?.[0] ?? {};
check(stored.learners === 1 && stored.rows === stored.distinct_rows, `the store: ${stored.learners} learner, ${stored.rows} rows, each once`);

console.log(errors.length ? `page errors: ${errors.join(' | ')}` : 'no page errors');
await a.browser.close();
await b.browser.close();
stop();
process.exit(results.every(Boolean) && !errors.length ? 0 : 1);
