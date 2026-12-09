// Which simple counts point to good moves? Compares the move each measure picks with the engine's values
// on self-play positions, and checks what marks an edge move as dangerous.
// Usage: npx tsx scripts/lessons/measures.ts [positions=300] [level=16]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { count, legalMoves, legalMovesFor, opponent, play, type Position } from '../../src/core/board.ts';
import { flipLines, newFrontier, openness } from '../../src/core/features.ts';
import { flipCount, replies } from '../../src/core/ideas.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS, cornerForcingMoves } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';

const [N = '300', LEVEL = '16'] = process.argv.slice(2);
const data = JSON.parse(readFileSync(path.resolve('data/practice/positions.json'), 'utf8')) as { positions: string[] };
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const discs = (p: Position) => 64 - count(p.cells).empty;
const X_SQUARES = [9, 14, 49, 54];
const C_SQUARES = [1, 8, 6, 15, 48, 57, 55, 62];
const isEdge = (sq: number) => (sq >> 3) % 7 === 0 || (sq & 7) % 7 === 0;
const edgeOf = (sq: number) => [(sq >> 3) === 0 && 'top', (sq >> 3) === 7 && 'bottom', (sq & 7) === 0 && 'left', (sq & 7) === 7 && 'right'].filter(Boolean) as string[];
const givesCorner = (p: Position, m: number) => legalMovesFor(play(p, m).cells, opponent(p.toMove)).some((r) => CORNERS.includes(r));

const pool = data.positions.map(fromEngineBoard).filter((p) => discs(p) >= 14 && discs(p) <= 44 && legalMoves(p).length >= 4);
const sample: Position[] = [];
while (sample.length < Number(N)) sample.push(pool[Math.floor(rnd() * pool.length)]!);

const MEASURES: Record<string, (p: Position, m: number) => number> = {
  openness, 'new frontier': newFrontier, flips: flipCount, replies,
};
type Tally = { n: number; loss: number; good: number };
const quiet: Record<string, Record<string, Tally>> = {};
const tally = (phase: string, k: string, loss: number) => {
  const t = ((quiet[phase] ??= {})[k] ??= { n: 0, loss: 0, good: 0 });
  t.n++;
  t.loss += loss;
  if (loss <= 2) t.good++;
};
type Edge = { loss: number; now: boolean; in2: boolean; sameEdge: boolean; c: boolean; wedge: boolean; edgeOnly: boolean; quietest: boolean; fewestReplies: boolean; loudish: boolean; flips: number };
const edges: Edge[] = [];

const t0 = Date.now();
for (const [i, p] of sample.entries()) {
  const a = await engine.analyze(toEngineBoard(p), Number(LEVEL));
  const v = new Map(a.moves.map((m) => [m.move, m.value]));
  const best = Math.max(...v.values());
  const loss = (m: number) => best - v.get(squareName(m))!;
  const legal = legalMoves(p);
  // Quiet measures, among the moves earlier units allow: no X-square, no corner handed over, no corner to take.
  if (!legal.some((m) => CORNERS.includes(m))) {
    const safe = legal.filter((m) => !X_SQUARES.includes(m) && !givesCorner(p, m));
    if (safe.length >= 3) {
      const phase = discs(p) <= 26 ? 'early (14-26 discs)' : 'middle (27-44 discs)';
      for (const [k, f] of Object.entries(MEASURES)) {
        const lo = Math.min(...safe.map((m) => f(p, m)));
        const picks = safe.filter((m) => f(p, m) === lo);
        // Average over the moves the measure can't tell apart: a learner picks one of them.
        tally(phase, k, picks.reduce((s, m) => s + loss(m), 0) / picks.length);
      }
      tally(phase, 'any safe move', safe.reduce((s, m) => s + loss(m), 0) / safe.length);
      tally(phase, 'engine best', 0);
    }
  }
  // Edge moves (not corners): what goes with a costly one?
  for (const m of legal.filter((m) => isEdge(m) && !CORNERS.includes(m))) {
    const after = play(p, m);
    const opp = legalMovesFor(after.cells, opponent(p.toMove));
    const line = edgeOf(m);
    const along = (sq: number) => line.some((e) => edgeOf(sq).includes(e));
    // A wedge: they can play on this edge between two of our discs, where it can't be flipped back along the edge.
    const step = line.includes('top') || line.includes('bottom') ? 1 : 8;
    const ours = (sq: number) => sq >= 0 && sq < 64 && after.cells[sq] === p.toMove;
    const wedge = opp.some((r) => !CORNERS.includes(r) && along(r) && ours(r - step) && ours(r + step) && along(r - step) && along(r + step));
    const flips = flipCount(p, m);
    const others = legal.filter((x) => x !== m);
    const flipped = legalMoves(p).length && flipLines(p.cells, p.toMove, m).flatMap((l) => l.flipped);
    edges.push({
      loss: loss(m), c: C_SQUARES.includes(m), now: opp.some((r) => CORNERS.includes(r)),
      in2: cornerForcingMoves(after, { inMoves: 2 }).length > 0,
      sameEdge: opp.some((r) => !CORNERS.includes(r) && along(r)),
      wedge, flips, edgeOnly: (flipped as number[]).every(along),
      quietest: others.every((x) => openness(p, m) <= openness(p, x)),
      fewestReplies: others.every((x) => replies(p, m) <= replies(p, x)),
      loudish: openness(p, m) >= 3,
    });
  }
  if (i % 50 === 49) console.error(`${i + 1} positions, ${Math.round((Date.now() - t0) / 1000)} s`);
}
engine.stop();

console.log(`\n${sample.length} positions, engine level ${LEVEL}. Loss = discs worse than the best move.\n`);
console.log('Quiet measures: the move with the lowest count, among safe moves (no X-square, no corner given)');
for (const [phase, ks] of Object.entries(quiet)) {
  console.log(`  ${phase}`);
  for (const [k, t] of Object.entries(ks)) console.log(`    ${k.padEnd(14)} avg loss ${(t.loss / t.n).toFixed(1).padStart(5)}   within 2 of best ${Math.round((100 * t.good) / t.n)}%   (${t.n})`);
}
const rate = (xs: Edge[], f: (e: Edge) => boolean) => `${Math.round((100 * xs.filter(f).length) / Math.max(1, xs.length))}%`.padStart(4);
for (const [label, set] of [['A/B edge squares', edges.filter((e) => !e.c)], ['C-squares', edges.filter((e) => e.c)]] as const) {
  console.log(`\nEdge moves on ${label}: ${set.length}`);
  const good = set.filter((e) => e.loss <= 1), bad = set.filter((e) => e.loss >= 6);
  console.log(`  good (≤1 from best): ${good.length}   bad (≥6 worse): ${bad.length}`);
  for (const [k, f] of [['gives a corner now', (e: Edge) => e.now], ['lets them force a corner in 2', (e: Edge) => e.in2],
    ['either of those', (e: Edge) => e.now || e.in2], ['they can reply on that edge', (e: Edge) => e.sameEdge],
    ['gives them a wedge', (e: Edge) => e.wedge], ['flips only along the edge', (e: Edge) => e.edgeOnly],
    ['flips 3 or more', (e: Edge) => e.flips >= 3], ['openness 3 or more', (e: Edge) => e.loudish],
    ['quietest move (openness)', (e: Edge) => e.quietest], ['fewest replies', (e: Edge) => e.fewestReplies]] as const) {
    const flagged = set.filter(f);
    console.log(`  ${k.padEnd(30)} bad ${rate(bad, f)}  good ${rate(good, f)}   when flagged: bad ${rate(flagged, (e) => e.loss >= 6)}, avg loss ${(flagged.reduce((s, e) => s + e.loss, 0) / Math.max(1, flagged.length)).toFixed(1)}`);
  }
  const plain = set.filter((e) => !e.now && !e.in2);
  console.log(`  neither: ${plain.length}, bad ${rate(plain, (e) => e.loss >= 6)}, avg loss ${(plain.reduce((s, e) => s + e.loss, 0) / Math.max(1, plain.length)).toFixed(1)}`);
}
process.exit(0);
