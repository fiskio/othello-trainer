// How good is the move a learner picks by checking the units' ideas in order, and what does each check add?
// Runs a checklist (and variants with a step removed, moved or swapped) on self-play positions and
// compares each pick with the engine. Usage: npx tsx scripts/lessons/checklist.ts [positions=400] [level=16]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { count, legalMoves, legalMovesFor, opponent, play, type Position } from '../../src/core/board.ts';
import { isPerfectlyQuiet } from '../../src/core/concepts.ts';
import { openness, regions } from '../../src/core/features.ts';
import { checklist, flipCount, isEdge, replies } from '../../src/core/ideas.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS, cornerForcingMoves } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';

const [N = '500', LEVEL = '16'] = process.argv.slice(2);
const data = JSON.parse(readFileSync(path.resolve(process.env.POSITIONS ?? 'data/practice/positions.json'), 'utf8')) as { positions: string[] };
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const discs = (p: Position) => 64 - count(p.cells).empty;
const X_CORNER: Record<number, number> = { 9: 0, 14: 7, 49: 56, 54: 63 };
const C_CORNER: Record<number, number> = { 1: 0, 8: 0, 6: 7, 15: 7, 48: 56, 57: 56, 55: 63, 62: 63 };
const nextToEmptyCorner = (p: Position, m: number, map: Record<number, number>) => m in map && p.cells[map[m]!] === 0;
const givesCorner = (p: Position, m: number) => {
  const before = new Set(legalMovesFor(p.cells, opponent(p.toMove)));
  return legalMovesFor(play(p, m).cells, opponent(p.toMove)).some((r) => CORNERS.includes(r) && !before.has(r));
};

/** Keep the moves passing `test`, unless none do. */
const prefer = (ms: number[], test: (m: number) => boolean) => (ms.some(test) ? ms.filter(test) : ms);
const lowest = (ms: number[], f: (m: number) => number) => {
  const lo = Math.min(...ms.map(f));
  return ms.filter((m) => f(m) === lo);
};

type Step = (p: Position, ms: number[]) => number[];
const STEPS: Record<string, Step> = {
  corner: (p, ms) => prefer(ms, (m) => CORNERS.includes(m)),
  'corner in 2': (p, ms) => {
    if (ms.some((m) => CORNERS.includes(m))) return ms;
    const f = new Set(cornerForcingMoves(p, { inMoves: 2 }));
    return prefer(ms, (m) => f.has(m));
  },
  'no corner given': (p, ms) => prefer(ms, (m) => !givesCorner(p, m)),
  'no X-square': (p, ms) => prefer(ms, (m) => !nextToEmptyCorner(p, m, X_CORNER)),
  'no C-square': (p, ms) => prefer(ms, (m) => !nextToEmptyCorner(p, m, C_CORNER)),
  // A C-square only when no corner can be forced through it and it is the quietest move on the board.
  'no C-square unless quiet+safe': (p, ms) => {
    const lo = Math.min(...legalMoves(p).map((m) => openness(p, m)));
    const ok = (m: number) => {
      if (!nextToEmptyCorner(p, m, C_CORNER)) return true;
      const q = play(p, m);
      const corner = C_CORNER[m]!;
      if (legalMovesFor(q.cells, opponent(p.toMove)).includes(corner)) return false;
      if (q.toMove !== p.toMove && cornerForcingMoves(q, { inMoves: 2, corners: [corner] }).length) return false;
      return openness(p, m) === lo;
    };
    return prefer(ms, ok);
  },
  // Take a corner only when it is also among the quieter moves (openness at most the lowest + k).
  ...Object.fromEntries([1, 2, 3, 4, 6].map((k) => [k === 2 ? 'corner if quiet' : `corner if within ${k}`, (p: Position, ms: number[]) => {
    const lo = Math.min(...ms.map((m) => openness(p, m)));
    return prefer(ms, (m) => CORNERS.includes(m) && openness(p, m) <= lo + k);
  }])),
  // Openness while the board is open; with 13 or fewer empty squares, their replies instead.
  'quiet, late: replies': (p, ms) => (count(p.cells).empty <= 13
    ? lowest(lowest(ms, (m) => replies(p, m)), (m) => openness(p, m))
    : lowest(lowest(ms, (m) => openness(p, m)), (m) => replies(p, m))),
  'odd region (≤12 empty)': (p, ms) => {
    if (count(p.cells).empty > 12) return ms;
    const odd = new Set(regions(p.cells).filter((r) => r.length % 2 === 1).flat());
    return prefer(ms, (m) => odd.has(m));
  },
  'PQM if any': (p, ms) => prefer(ms, (m) => isPerfectlyQuiet(p, m)),
  'edges wait (if no quieter)': (p, ms) => {
    // An edge move only when it opens fewer squares than every move inside.
    const inside = ms.filter((m) => !isEdge(m));
    if (!inside.length) return ms;
    const lo = Math.min(...inside.map((m) => openness(p, m)));
    return ms.filter((m) => !isEdge(m) || openness(p, m) < lo);
  },
  'as taught': (p) => checklist(p).moves,
  openness: (p, ms) => lowest(ms, (m) => openness(p, m)),
  replies: (p, ms) => lowest(ms, (m) => replies(p, m)),
  flips: (p, ms) => lowest(ms, (m) => flipCount(p, m)),
};

const BASE = ['corner', 'no corner given', 'no X-square', 'no C-square', 'odd region (≤12 empty)', 'openness', 'replies'];
const without = (s: string) => BASE.filter((x) => x !== s);
const VARIANTS: Record<string, string[]> = {
  'checklist': BASE,
  ...Object.fromEntries(BASE.slice(0, 6).map((s) => [`  without ${s}`, without(s)])),
  '  replies before openness': ['corner', 'no corner given', 'no X-square', 'no C-square', 'odd region (≤12 empty)', 'replies', 'openness'],
  '  flips instead of openness': ['corner', 'no corner given', 'no X-square', 'no C-square', 'odd region (≤12 empty)', 'flips', 'replies'],
  '  + corner in 2 after corner': ['corner', 'corner in 2', ...BASE.slice(1)],
  '  + PQM before openness': [...BASE.slice(0, 5), 'PQM if any', 'openness', 'replies'],
  '  + edges wait before openness': [...BASE.slice(0, 5), 'edges wait (if no quieter)', 'openness', 'replies'],
  '  parity last (after openness)': ['corner', 'no corner given', 'no X-square', 'no C-square', 'openness', 'odd region (≤12 empty)', 'replies'],
  '  safe C-squares allowed': ['corner', 'no corner given', 'no X-square', 'no C-square unless quiet+safe', 'odd region (≤12 empty)', 'openness', 'replies'],
  '  corner only if quiet': ['corner if quiet', 'no corner given', 'no X-square', 'no C-square', 'odd region (≤12 empty)', 'openness', 'replies'],
  '  no corner given before corner': ['no corner given', 'corner', 'no X-square', 'no C-square', 'odd region (≤12 empty)', 'openness', 'replies'],
  'S1 checklist (corner, give, X, openness)': ['corner', 'no corner given', 'no X-square', 'openness', 'replies'],
  'S1 v2 (give, X, quiet corner, openness/late replies)': ['no corner given', 'no X-square', 'corner if quiet', 'quiet, late: replies'],
  '  v2 with corner within 1': ['no corner given', 'no X-square', 'corner if within 1', 'quiet, late: replies'],
  '  v2 with corner within 3': ['no corner given', 'no X-square', 'corner if within 3', 'quiet, late: replies'],
  '  v2 with corner within 4': ['no corner given', 'no X-square', 'corner if within 4', 'quiet, late: replies'],
  '  v2 with corner within 6': ['no corner given', 'no X-square', 'corner if within 6', 'quiet, late: replies'],
  '  v2 with corner always': ['no corner given', 'no X-square', 'corner', 'quiet, late: replies'],
  '  v2 without late replies': ['no corner given', 'no X-square', 'corner if quiet', 'openness', 'replies'],
  '  v2 + no C-square': ['no corner given', 'no X-square', 'no C-square', 'corner if quiet', 'quiet, late: replies'],
  '  v2 + odd region': ['no corner given', 'no X-square', 'corner if quiet', 'odd region (≤12 empty)', 'quiet, late: replies'],
  'AS TAUGHT (unit checklist, no tie-breaks)': ['as taught'],
  'openness alone': ['openness'],
  'replies alone': ['replies'],
  'flips alone': ['flips'],
};

const pool = data.positions.map(fromEngineBoard).filter((p) => discs(p) >= 10 && discs(p) <= 58 && legalMoves(p).length >= 3);
const sample: Position[] = [];
while (sample.length < Number(N)) sample.push(pool[Math.floor(rnd() * pool.length)]!);
const phaseOf = (p: Position) => (discs(p) <= 26 ? 'opening' : discs(p) <= 50 ? 'midgame' : 'endgame');
const PHASES = ['opening', 'midgame', 'endgame'];

type T = { n: number; loss: number; good: number; best: number };
const res: Record<string, Record<string, T>> = {};
const t0 = Date.now();
for (const [i, p] of sample.entries()) {
  const empty = count(p.cells).empty;
  const a = await engine.analyze(toEngineBoard(p), empty <= 14 ? 60 : Number(LEVEL));
  const v = new Map(a.moves.map((m) => [m.move, m.value]));
  const best = Math.max(...v.values());
  const loss = (m: number) => best - v.get(squareName(m))!;
  const legal = legalMoves(p);
  const tally = (k: string, picks: number[]) => {
    const t = ((res[k] ??= {})[phaseOf(p)] ??= { n: 0, loss: 0, good: 0, best: 0 });
    // A learner picks any of the moves the checklist can't tell apart: average over them.
    const l = picks.reduce((s, m) => s + loss(m), 0) / picks.length;
    t.n++;
    t.loss += l;
    t.good += picks.filter((m) => loss(m) <= 2).length / picks.length;
    t.best += picks.filter((m) => loss(m) === 0).length / picks.length;
  };
  for (const [k, steps] of Object.entries(VARIANTS)) tally(k, steps.reduce((ms, s) => STEPS[s]!(p, ms), legal));
  tally('any legal move', legal);
  if (i % 50 === 49) console.error(`${i + 1} positions, ${Math.round((Date.now() - t0) / 1000)} s`);
}
engine.stop();

const cell = (t?: T) => (t ? `${(t.loss / t.n).toFixed(1).padStart(5)} ${String(Math.round((100 * t.good) / t.n)).padStart(3)}%` : '      -    ');
console.log(`\n${sample.length} positions (engine level ${LEVEL}, exact with ≤14 empty). Each cell: average loss in discs, and how often the pick is within 2 of best.`);
console.log(`${''.padEnd(34)}${PHASES.map((ph) => `${ph} (${res['checklist']![ph]?.n ?? 0})`.padEnd(16)).join('')}all`);
for (const k of [...Object.keys(VARIANTS), 'any legal move']) {
  const all = PHASES.map((ph) => res[k]![ph]).filter(Boolean) as T[];
  const sum = all.reduce((s, t) => ({ n: s.n + t.n, loss: s.loss + t.loss, good: s.good + t.good, best: s.best + t.best }), { n: 0, loss: 0, good: 0, best: 0 });
  console.log(`${k.padEnd(34)}${PHASES.map((ph) => cell(res[k]![ph]).padEnd(16)).join('')}${cell(sum)}`);
}
process.exit(0);
