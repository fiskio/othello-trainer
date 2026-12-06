// End-to-end check of playing against the engine, driven through the real UI.
// Usage: node scripts/smoke-play.mjs [screenshot-dir]   (needs `npm run dev` running)
import puppeteer from 'puppeteer-core';

const URL = process.env.APP_URL ?? 'http://127.0.0.1:5173/';
const out = process.argv[2] ?? '.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  defaultViewport: { width: 1320, height: 1000 },
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(URL, { waitUntil: 'networkidle0' });

const state = () => page.evaluate(() => ({
  mode: document.querySelector('.segmented .active')?.textContent,
  status: document.querySelector('.mode-card .status')?.textContent ?? document.querySelector('.mode-card p')?.textContent,
  players: [...document.querySelectorAll('.player .name')].map((e) => e.textContent).join(' / '),
  moves: [...document.querySelectorAll('.moves .sq')].map((e) => e.textContent).join(' '),
  evalLabels: document.querySelectorAll('.board .eval').length,
}));
const click = async (text) => (await page.$$(`xpath/.//button[contains(., "${text}")]`))[0].click();
const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); console.log(cond ? 'ok  ' : 'FAIL', msg); };

let s = await state();
console.log('opened:', s);

await click('Play vs engine');
await sleep(400);
s = await state();
console.log('play mode:', s);
check(s.mode === 'Play vs engine', 'switch shows Play vs engine');
check(s.evalLabels === 0, 'evaluations hidden in play mode');
check(/Your move|Engine/.test(s.status), 'status line present');

for (let i = 0; i < 3; i++) {
  const hits = await page.$$('.board .hit');
  await hits[0].click();
  await sleep(2500);
  s = await state();
  console.log(`after my move ${i + 1}:`, s);
}
const n = s.moves.split(' ').filter(Boolean).length;
check(n >= 6 && n % 2 === 0, 'engine answered each of my moves');
check(s.status === 'Your move.', 'back to my move');
await page.screenshot({ path: `${out}/smoke-play-black.png` });

await click('New game as White');
await sleep(2500);
s = await state();
console.log('as White:', s);
check(s.moves.split(' ').filter(Boolean).length === 1, 'engine opened as Black');
check(s.players === 'You / Engine · level 2' || s.players.startsWith('You'), 'White card is You');

await browser.close();
if (failures.length) {
  console.log(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
