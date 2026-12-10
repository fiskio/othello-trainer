// Is the guess-the-move pool as hard as the positions each band of players meets in its own games? A learner is
// scored on the pool and read on a curve fitted on players' own positions (scale.ts). Difficulty is measured with
// fixed policies: a random legal move, and the S2 rules bot (bots.ts). Usage: npx tsx scripts/lessons/difficulty.ts
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { count, initialPosition, isLegal, legalMoves, pass, play, type Position } from '../../src/core/board.ts';
import { lossAt, wofFromLoss } from '../../src/core/judgment.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import { s2 } from './bots.ts';
import { ratedOrder } from './rated.ts';
import { D } from './wthor.ts';

const pool = new Set((JSON.parse(readFileSync('data/practice/judgment.json', 'utf8')) as { positions: { board: string }[] }).positions.map((p) => p.board));
const values = new Map<string, Record<string, Record<string, number>>>();
for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); values.set(r.key, r.v); }
const BANDS = [[0, 1200], [1200, 1500], [1500, 1800], [1800, 2100], [2100, 9999]] as const;
const band = (r: number | null) => (r === null ? -1 : BANDS.findIndex(([a, b]) => r >= a && r < b));
type Acc = { n: number; rand: number; bot: number; human: number; legal: number };
const acc = () => ({ n: 0, rand: 0, bot: 0, human: 0, legal: 0 });
const own: Acc[] = BANDS.map(acc), inPool: Acc = acc(), poolByBand: Acc[] = [...BANDS.map(acc), acc()];
const add = (a: Acc, p: Position, v: Record<string, number>, m: number) => {
  const legal = legalMoves(p), best = Math.max(...legal.map((x) => v[squareName(x)]!));
  const lossOf = (x: number) => best - v[squareName(x)]!;
  const pick = s2(p);
  a.n++; a.legal += legal.length;
  a.rand += legal.reduce((s, x) => s + lossOf(x), 0) / legal.length;
  a.bot += pick.reduce((s, x) => s + lossOf(x), 0) / pick.length;
  a.human += lossOf(m);
};
const seenPool = new Set<string>();
for (const g of ratedOrder()) {
  const v = values.get(g.key);
  if (!v) continue;
  let p = initialPosition(), ply = 0;
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const b = toEngineBoard(p), vals = v[b], e = count(p.cells).empty;
    if (vals && ply >= 16 && e > 14 && legalMoves(p).length > 1 && legalMoves(p).every((x) => vals[squareName(x)] !== undefined)) {
      const r = g.ratings[p.toMove === 1 ? 0 : 1]!, k = band(r);
      if (k >= 0) add(own[k]!, p, vals, m);
      if (pool.has(b) && !seenPool.has(b)) { seenPool.add(b); add(inPool, p, vals, m); add(poolByBand[k >= 0 ? k : BANDS.length]!, p, vals, m); }
    }
    p = play(p, m); ply++;
  }
}
const f = (a: Acc) => `${String(a.n).padStart(6)}  ${(a.legal / a.n).toFixed(1).padStart(5)}  ${(a.rand / a.n).toFixed(2).padStart(6)}  ${(a.bot / a.n).toFixed(2).padStart(6)}  ${(a.human / a.n).toFixed(2).padStart(6)}`;
console.log(`Middlegame positions: count, legal moves, loss of a random move, of the S2 rules bot, of the player who met it`);
BANDS.forEach(([a, b], i) => console.log(`  own positions, players ${a}–${b === 9999 ? '' : b - 1}`.padEnd(42) + f(own[i]!)));
console.log(`  the pool (${seenPool.size} of ${pool.size} placed in rated games)`.padEnd(42) + f(inPool));
BANDS.forEach(([a, b], i) => console.log(`    pool positions whose mover is ${a}–${b === 9999 ? '' : b - 1}`.padEnd(42) + f(poolByBand[i]!)));
console.log(`    pool positions with an unrated mover`.padEnd(42) + f(poolByBand[BANDS.length]!));
// If a player's loss scales with a position's difficulty (the bot's loss), what would a learner at each band's
// level read on the pool? Rating of lossAt(R) × pool difficulty / own difficulty, against R.
console.log('\nA learner at each level, read on the pool (loss scaled by the S2 bot\'s difficulty):');
for (const [i, R] of [1100, 1350, 1650, 1950, 2250].entries()) {
  const ratio = inPool.bot / inPool.n / (own[i]!.bot / own[i]!.n);
  console.log(`  ${R}: pool ${(100 * (ratio - 1)).toFixed(0)}% ${ratio < 1 ? 'easier' : 'harder'} than their own positions; read as ${wofFromLoss(lossAt(R) * ratio)}`);
}
