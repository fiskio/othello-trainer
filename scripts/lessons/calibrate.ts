// Puts the curriculum's bots, the coach bot's five strengths and engine levels on the WOF scale. On the
// positions of WTHOR games (the same sample as humans.ts, whose cached engine values it reuses), it compares
// each one's discs lost per move with the players of each rating band, on that band's own positions.
// Run humans.ts first. Usage: npx tsx scripts/lessons/calibrate.ts [games per band=50] [years] [every nth position=2]
// To use more cores, run shards in parallel and merge them:
//   SHARD=0/3 BANDS=0,1,2,3 THREADS=1 OUT=s0.json npx tsx … (one per shard), then MERGE=s0.json,s1.json,… npx tsx …
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { count, initialPosition, isLegal, legalMoves, pass, play, type Position } from '../../src/core/board.ts';
import { parseSquare, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { Engine } from '../../src/server/engine.ts';
import { PICKS } from './bots.ts';
import { BANDS, D, label, loadGames } from './wthor.ts';

const [PER = '50', YEARS = '2022,2023,2024,2025', STEP = '2'] = process.argv.slice(2);
const CACHE = path.join(D, 'analysis-cache.json');
if (!existsSync(CACHE)) throw new Error('run humans.ts first');
// humans.ts may be rewriting the cache: retry a read that catches it half-written.
const cache: Record<string, Record<string, number>> = (() => {
  for (let i = 0; ; i++) try { return JSON.parse(readFileSync(CACHE, 'utf8')); } catch (e) { if (i > 50) throw e; }
})();
const [SHARD_I, SHARD_N] = (process.env.SHARD ?? '0/1').split('/').map(Number) as [number, number];
const ONLY_BANDS = process.env.BANDS?.split(',').map(Number);
const { games } = loadGames(Number(PER), YEARS.split(','));
const TEMPS = [8, 5, 3, 1.5, 0.5]; // the coach bot's strengths 1–5 (src/server/coach.ts)
const LEVELS = [1, 3, 6, 10];
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: Number(process.env.THREADS ?? 8) });

const ROWS = ['the players themselves', ...Object.keys(PICKS), ...TEMPS.map((t, i) => `coach bot strength ${i + 1} (t ${t})`), ...LEVELS.map((l) => `engine level ${l}`)];
const PH = ['all', 'opening', 'midgame', 'last 14'];
type Acc = Record<string, { n: number; loss: number }[]>[];
const acc: Acc = BANDS.map(() => Object.fromEntries(ROWS.map((r) => [r, PH.map(() => ({ n: 0, loss: 0 }))])));
if (process.env.MERGE)
  for (const f of process.env.MERGE.split(',')) {
    const part: Acc = JSON.parse(readFileSync(f, 'utf8'));
    part.forEach((band, b) => { for (const r of ROWS) band[r]!.forEach((a, i) => { acc[b]![r]![i]!.n += a.n; acc[b]![r]![i]!.loss += a.loss; }); });
  }
const t0 = Date.now();
let k = 0;
for (const [gi, g] of games.entries()) {
  if (process.env.MERGE || gi % SHARD_N !== SHARD_I || (ONLY_BANDS && !ONLY_BANDS.includes(g.band))) continue;
  let p: Position = initialPosition();
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const legal = legalMoves(p);
    const v = cache[toEngineBoard(p)];
    if (legal.length > 1 && v && k++ % Number(STEP) === 0) {
      const best = Math.max(...Object.values(v));
      const loss = (x: number) => best - (v[squareName(x)] ?? best);
      const e = count(p.cells).empty;
      const ph = e <= 14 ? 3 : 64 - e <= 26 ? 1 : 2;
      const put = (row: string, l: number) => { for (const i of [0, ph]) { const a = acc[g.band]![row]![i]!; a.n++; a.loss += l; } };
      put('the players themselves', loss(m));
      for (const [name, pick] of Object.entries(PICKS)) { const ms = pick(p); put(name, ms.reduce((s, x) => s + loss(x), 0) / ms.length); }
      TEMPS.forEach((t, i) => {
        const w = legal.map((x) => Math.exp(-loss(x) / t));
        put(ROWS[1 + Object.keys(PICKS).length + i]!, legal.reduce((s, x, j) => s + w[j]! * loss(x), 0) / w.reduce((a, b) => a + b, 0));
      });
      for (const l of LEVELS) {
        const a = await engine.analyze(toEngineBoard(p), l);
        const top = a.moves.filter((x) => x.value === a.bestValue).map((x) => parseSquare(x.move));
        put(`engine level ${l}`, top.reduce((s, x) => s + loss(x), 0) / top.length);
      }
    }
    p = play(p, m);
  }
  if (gi % 25 === 24) console.error(`${gi + 1} games, ${Math.round((Date.now() - t0) / 1000)} s`);
}
engine.stop();
if (process.env.OUT) { writeFileSync(process.env.OUT, JSON.stringify(acc)); process.exit(0); }

const W = 13;
console.log(`Discs lost per move on the positions of each band's games (every ${STEP}${STEP === '1' ? '' : 'nd'} position).`);
for (const [i, ph] of PH.entries()) {
  console.log(`\n${ph === 'all' ? 'All moves' : ph}${''.padEnd(36 - (ph === 'all' ? 9 : ph.length))}${BANDS.map((_, b) => label(b).padStart(W)).join('')}`);
  for (const r of ROWS)
    console.log(r.padEnd(36) + BANDS.map((_, b) => { const a = acc[b]![r]![i]!; return (a.n ? (a.loss / a.n).toFixed(2) : '-').padStart(W); }).join(''));
}
console.log('\nPositions per band: ' + BANDS.map((_, b) => `${label(b)} ${acc[b]!['the players themselves']![0]!.n}`).join(', '));
process.exit(0);
