// Does "play into odd regions" pick good endgame moves? Scores parity rules, counting replies, and mixes
// of the two against exact play, on self-play positions with 4–14 empty squares and both odd- and
// even-region moves to choose from. Usage: POSITIONS=… npx tsx scripts/lessons/parity.ts [positions=600]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { count, legalMoves, legalMovesFor, opponent, play, type Position } from '../../src/core/board.ts';
import { openness, regions } from '../../src/core/features.ts';
import { givesNewCorner, replies, riskyX } from '../../src/core/ideas.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';

const [N = '600'] = process.argv.slice(2);
const data = JSON.parse(readFileSync(path.resolve(process.env.POSITIONS ?? 'data/practice/positions.json'), 'utf8')) as { positions: string[] };
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
let seed = 31;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const empties = (p: Position) => count(p.cells).empty;

const prefer = (ms: number[], test: (m: number) => boolean) => (ms.some(test) ? ms.filter(test) : ms);
const lowest = (ms: number[], f: (m: number) => number) => {
  const lo = Math.min(...ms.map(f));
  return ms.filter((m) => f(m) === lo);
};

type Ctx = { p: Position; region: (m: number) => number[]; oppIn: (r: number[]) => boolean };
const odd = (c: Ctx, m: number) => c.region(m).length % 2 === 1;
/** An odd region the opponent can also play into: the region parity is about. */
const sharedOdd = (c: Ctx, m: number) => odd(c, m) && c.oppIn(c.region(m));
const safe = (c: Ctx, ms: number[]) => prefer(ms, (m) => !givesNewCorner(c.p, m) && !riskyX(c.p, m));
const corner = (ms: number[]) => prefer(ms, (m) => CORNERS.includes(m));

const RULES: Record<string, (c: Ctx, ms: number[]) => number[]> = {
  'odd region': (c, ms) => prefer(ms, (m) => odd(c, m)),
  'even region (the opposite)': (c, ms) => prefer(ms, (m) => !odd(c, m)),
  'odd region they can also reach': (c, ms) => prefer(ms, (m) => sharedOdd(c, m)),
  'fewest replies': (c, ms) => lowest(ms, (m) => replies(c.p, m)),
  'fewest replies, then odd': (c, ms) => prefer(lowest(ms, (m) => replies(c.p, m)), (m) => odd(c, m)),
  'odd, then fewest replies': (c, ms) => lowest(prefer(ms, (m) => odd(c, m)), (m) => replies(c.p, m)),
  'shared odd, then fewest replies': (c, ms) => lowest(prefer(ms, (m) => sharedOdd(c, m)), (m) => replies(c.p, m)),
  'quietest': (c, ms) => lowest(ms, (m) => openness(c.p, m)),
  'checklist late (safe, corner, replies)': (c, ms) => lowest(corner(safe(c, ms)), (m) => replies(c.p, m)),
  'safe, corner, replies, then odd': (c, ms) => prefer(lowest(corner(safe(c, ms)), (m) => replies(c.p, m)), (m) => odd(c, m)),
  'safe, corner, odd, then replies': (c, ms) => lowest(prefer(corner(safe(c, ms)), (m) => odd(c, m)), (m) => replies(c.p, m)),
  'safe, corner, shared odd, replies': (c, ms) => lowest(prefer(corner(safe(c, ms)), (m) => sharedOdd(c, m)), (m) => replies(c.p, m)),
  'any legal move': (c, ms) => ms,
};

const pool = data.positions.map(fromEngineBoard).filter((p) => {
  const e = empties(p);
  if (e < 4 || e > 14 || legalMoves(p).length < 2) return false;
  const rs = regions(p.cells);
  const reg = (m: number) => rs.find((r) => r.includes(m))!;
  const l = legalMoves(p);
  return l.some((m) => reg(m).length % 2 === 1) && l.some((m) => reg(m).length % 2 === 0);
});
const sample: Position[] = [];
while (sample.length < Math.min(Number(N), pool.length)) sample.push(pool[Math.floor(rnd() * pool.length)]!);
const bucket = (p: Position) => (empties(p) <= 6 ? '4–6 empty' : empties(p) <= 10 ? '7–10 empty' : '11–14 empty');
const BUCKETS = ['4–6 empty', '7–10 empty', '11–14 empty'];

type T = { n: number; loss: number; good: number };
const res: Record<string, Record<string, T>> = {};
const best = { odd: 0, n: 0 };
const moveStats = { odd: { n: 0, loss: 0, good: 0 }, even: { n: 0, loss: 0, good: 0 } };
for (const p of sample) {
  const a = await engine.analyze(toEngineBoard(p), 60);
  const v = new Map(a.moves.map((m) => [m.move, m.value]));
  const top = Math.max(...v.values());
  const loss = (m: number) => top - v.get(squareName(m))!;
  const rs = regions(p.cells);
  const opp = opponent(p.toMove);
  const oppMoves = new Set(legalMovesFor(p.cells, opp));
  const c: Ctx = { p, region: (m) => rs.find((r) => r.includes(m))!, oppIn: (r) => r.some((s) => oppMoves.has(s)) };
  const legal = legalMoves(p);
  for (const [k, f] of Object.entries(RULES)) {
    const picks = f(c, legal);
    const t = ((res[k] ??= {})[bucket(p)] ??= { n: 0, loss: 0, good: 0 });
    t.n++;
    t.loss += picks.reduce((s, m) => s + loss(m), 0) / picks.length;
    t.good += picks.filter((m) => loss(m) <= 2).length / picks.length;
  }
  best.n++;
  if (legal.filter((m) => loss(m) === 0).some((m) => odd(c, m))) best.odd++;
  for (const m of legal) {
    const s = moveStats[odd(c, m) ? 'odd' : 'even'];
    s.n++;
    s.loss += loss(m);
    if (loss(m) <= 2) s.good++;
  }
}
engine.stop();

const cell = (t?: T) => (t ? `${(t.loss / t.n).toFixed(1).padStart(5)} ${String(Math.round((100 * t.good) / t.n)).padStart(3)}%` : '      -    ');
console.log(`\n${sample.length} positions (exact play), each with moves into both odd and even regions: average loss, and how often within 2 of best.`);
console.log(`${''.padEnd(40)}${BUCKETS.map((b) => `${b} (${res['any legal move']![b]?.n ?? 0})`.padEnd(18)).join('')}all`);
for (const k of Object.keys(RULES)) {
  const all = BUCKETS.map((b) => res[k]![b]).filter(Boolean) as T[];
  const sum = all.reduce((s, t) => ({ n: s.n + t.n, loss: s.loss + t.loss, good: s.good + t.good }), { n: 0, loss: 0, good: 0 });
  console.log(`${k.padEnd(40)}${BUCKETS.map((b) => cell(res[k]![b]).padEnd(18)).join('')}${cell(sum)}`);
}
console.log(`\nA best move is in an odd region in ${best.odd} of ${best.n} positions (${Math.round((100 * best.odd) / best.n)}%).`);
for (const [k, s] of Object.entries(moveStats)) console.log(`Moves into ${k} regions: ${s.n}, average loss ${(s.loss / s.n).toFixed(1)}, within 2 of best ${Math.round((100 * s.good) / s.n)}%.`);
process.exit(0);
