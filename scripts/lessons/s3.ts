// Which S3 idea adds most to the S1–S2 checklist? Runs the checklist (crosses, quiet corner, openness;
// late, replies with parity) and variants that add one candidate idea, on self-play positions, against the
// engine (level 16, exact with ≤14 empty). Usage: POSITIONS=… npx tsx scripts/lessons/s3.ts [positions=600]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { count, legalMoves, legalMovesFor, opponent, play, type Position } from '../../src/core/board.ts';
import { openness, regions } from '../../src/core/features.ts';
import { CHECKLIST, fewest, givesNewCorner, replies, riskyX } from '../../src/core/ideas.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS, cornerForcingMoves } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';

const [N = '600'] = process.argv.slice(2);
const data = JSON.parse(readFileSync(path.resolve(process.env.POSITIONS ?? 'data/practice/positions.json'), 'utf8')) as { positions: string[] };
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
let seed = 41;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const discs = (p: Position) => 64 - count(p.cells).empty;
const X_CORNER: Record<number, number> = { 9: 0, 14: 7, 49: 56, 54: 63 };

const alreadyMemo = new WeakMap<Position, boolean>();
/** Corners the opponent can take at once, or force within two moves, after `m`. */
function cornerThreat(p: Position, m: number, inTwo: boolean): boolean {
  if (givesNewCorner(p, m)) return true;
  if (!inTwo) return false;
  const after = play(p, m);
  if (after.toMove === p.toMove) return false;
  // Only new threats: if they can already force a corner, no move of ours is to blame for it.
  if (!alreadyMemo.has(p)) alreadyMemo.set(p, cornerForcingMoves({ cells: p.cells, toMove: opponent(p.toMove) }, { inMoves: 2 }).length > 0);
  return !alreadyMemo.get(p) && cornerForcingMoves(after, { inMoves: 2 }).length > 0;
}
/** The opponent's quietest move if it were their turn (99 if none). */
const theirQuietest = (cells: Uint8Array, opp: number) => {
  const pos: Position = { cells, toMove: opp as Position['toMove'] };
  const ms = legalMoves(pos);
  return ms.length ? Math.min(...ms.map((r) => openness(pos, r))) : 99;
};

type Opts = { cross2?: boolean; safeX?: boolean; final?: 'openness' | 'deny' | 'loud-replies' | 'net' };
function pick(p: Position, o: Opts): number[] {
  const legal = legalMoves(p);
  const opp = opponent(p.toMove);
  const crossedX = (m: number) => riskyX(p, m) && (!o.safeX || cornerThreat(p, m, true) || legalMovesFor(play(p, m).cells, opp).includes(X_CORNER[m]!));
  const crossed = legal.filter((m) => cornerThreat(p, m, !!o.cross2) || crossedX(m));
  const rest = crossed.length < legal.length ? legal.filter((m) => !crossed.includes(m)) : legal;
  const lo = Math.min(...rest.map((m) => openness(p, m)));
  const corners = rest.filter((m) => CORNERS.includes(m) && openness(p, m) <= lo + CHECKLIST.cornerAllowance);
  if (corners.length) return corners;
  if (count(p.cells).empty <= CHECKLIST.lateEmpty) {
    const tie = fewest(rest, (m) => replies(p, m));
    const odd = new Set(regions(p.cells).filter((r) => r.length % 2 === 1).flat());
    return tie.some((m) => odd.has(m)) ? tie.filter((m) => odd.has(m)) : tie;
  }
  const near = rest.filter((m) => openness(p, m) <= lo + 1);
  const after = (m: number) => theirQuietest(play(p, m).cells, opp);
  switch (o.final ?? 'openness') {
    case 'openness': return fewest(rest, (m) => openness(p, m));
    // Take away their quietest move: among near-quietest moves, prefer one after which their quietest is louder than now.
    case 'deny': {
      const now = theirQuietest(p.cells, opp);
      const deny = near.filter((m) => after(m) > now);
      return deny.length ? fewest(deny, (m) => openness(p, m)) : fewest(rest, (m) => openness(p, m));
    }
    // Leave them only loud replies: among near-quietest moves, the one whose best reply for them is loudest.
    case 'loud-replies': return fewest(fewest(near, (m) => -Math.min(after(m), 8)), (m) => openness(p, m));
    // Net openness: what my move opens minus how quiet their best reply is.
    case 'net': return fewest(rest, (m) => openness(p, m) - Math.min(after(m), 6));
  }
}

const VARIANTS: Record<string, Opts> = {
  'checklist (S1–S2)': {},
  '+ cross corner threats in 2': { cross2: true },
  '+ safe X-squares allowed': { safeX: true },
  '+ deny their quietest move': { final: 'deny' },
  '+ leave them loud replies': { final: 'loud-replies' },
  '+ net openness': { final: 'net' },
  '+ threats in 2 and deny': { cross2: true, final: 'deny' },
  '+ threats in 2 and loud replies': { cross2: true, final: 'loud-replies' },
};

const pool = data.positions.map(fromEngineBoard).filter((p) => discs(p) >= 12 && discs(p) <= 58 && legalMoves(p).length >= 3);
const sample: Position[] = [];
while (sample.length < Number(N)) sample.push(pool[Math.floor(rnd() * pool.length)]!);
const phaseOf = (p: Position) => (discs(p) <= 26 ? 'opening' : discs(p) <= 50 ? 'midgame' : 'endgame');
const PHASES = ['opening', 'midgame', 'endgame'];

type T = { n: number; loss: number; good: number };
const res: Record<string, Record<string, T>> = {};
const t0 = Date.now();
for (const [i, p] of sample.entries()) {
  const a = await engine.analyze(toEngineBoard(p), count(p.cells).empty <= 14 ? 60 : 16);
  const v = new Map(a.moves.map((m) => [m.move, m.value]));
  const top = Math.max(...v.values());
  const loss = (m: number) => top - v.get(squareName(m))!;
  for (const [k, o] of Object.entries({ ...VARIANTS, 'any legal move': null })) {
    const picks = o ? pick(p, o) : legalMoves(p);
    const t = ((res[k] ??= {})[phaseOf(p)] ??= { n: 0, loss: 0, good: 0 });
    t.n++;
    t.loss += picks.reduce((s, m) => s + loss(m), 0) / picks.length;
    t.good += picks.filter((m) => loss(m) <= 2).length / picks.length;
  }
  if (i % 100 === 99) console.error(`${i + 1} positions, ${Math.round((Date.now() - t0) / 1000)} s`);
}
engine.stop();

const cell = (t?: T) => (t ? `${(t.loss / t.n).toFixed(1).padStart(5)} ${String(Math.round((100 * t.good) / t.n)).padStart(3)}%` : '      -    ');
console.log(`\n${sample.length} positions: average loss, and how often within 2 of best.`);
console.log(`${''.padEnd(36)}${PHASES.map((ph) => `${ph} (${res['any legal move']![ph]?.n ?? 0})`.padEnd(16)).join('')}all`);
for (const k of Object.keys(res)) {
  const all = PHASES.map((ph) => res[k]![ph]).filter(Boolean) as T[];
  const sum = all.reduce((s, t) => ({ n: s.n + t.n, loss: s.loss + t.loss, good: s.good + t.good }), { n: 0, loss: 0, good: 0 });
  console.log(`${k.padEnd(36)}${PHASES.map((ph) => cell(res[k]![ph]).padEnd(16)).join('')}${cell(sum)}`);
}
process.exit(0);
