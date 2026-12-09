// Where the units' checklist goes wrong, what is the engine's move doing? Compares the best move with the
// checklist's pick on self-play positions where the pick loses at least 4 discs, and tries checklist
// variants that also look at the opponent's reply. Usage: npx tsx scripts/lessons/gaps.ts [positions=500] [level=16]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { count, legalMoves, legalMovesFor, opponent, play, type Position } from '../../src/core/board.ts';
import { openness, regions } from '../../src/core/features.ts';
import { isEdge, replies } from '../../src/core/ideas.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS } from '../../src/core/tactics.ts';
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
const prefer = (ms: number[], test: (m: number) => boolean) => (ms.some(test) ? ms.filter(test) : ms);
const lowest = (ms: number[], f: (m: number) => number) => {
  const lo = Math.min(...ms.map(f));
  return ms.filter((m) => f(m) === lo);
};

/** The opponent's position after `m` (they move next, or we do again if they must pass). */
const after = (p: Position, m: number) => play(p, m);
/** The quietest reply the opponent has after `m` (99 if none). */
const theirQuietest = (p: Position, m: number) => {
  const q = after(p, m);
  if (q.toMove === p.toMove) return 99; // they must pass
  const rs = legalMoves(q);
  return rs.length ? Math.min(...rs.map((r) => openness(q, r))) : 99;
};
/** Our quietest move after their best-for-them quiet reply... kept simple: their quiet replies (openness ≤ 1). */
const theirQuietReplies = (p: Position, m: number) => {
  const q = after(p, m);
  if (q.toMove === p.toMove) return 0;
  return legalMoves(q).filter((r) => openness(q, r) <= 1).length;
};

/** The units' checklist up to (not including) the final measure. */
const filtered = (p: Position) => {
  let ms = legalMoves(p);
  ms = prefer(ms, (m) => CORNERS.includes(m));
  ms = prefer(ms, (m) => !nextToEmptyCorner(p, m, X_CORNER));
  ms = prefer(ms, (m) => !givesCorner(p, m));
  ms = prefer(ms, (m) => !nextToEmptyCorner(p, m, C_CORNER));
  if (count(p.cells).empty <= 12) {
    const odd = new Set(regions(p.cells).filter((r) => r.length % 2 === 1).flat());
    ms = prefer(ms, (m) => odd.has(m));
  }
  return ms;
};
const FINAL: Record<string, (p: Position, ms: number[]) => number[]> = {
  'checklist (openness, then replies)': (p, ms) => lowest(lowest(ms, (m) => openness(p, m)), (m) => replies(p, m)),
  'openness minus their quietest reply': (p, ms) => lowest(ms, (m) => openness(p, m) - Math.min(theirQuietest(p, m), 8)),
  'openness, then their quietest reply (highest)': (p, ms) => lowest(lowest(ms, (m) => openness(p, m)), (m) => -theirQuietest(p, m)),
  'openness ≤ min+1, then their quietest reply': (p, ms) => {
    const lo = Math.min(...ms.map((m) => openness(p, m)));
    return lowest(ms.filter((m) => openness(p, m) <= lo + 1), (m) => -Math.min(theirQuietest(p, m), 8) * 10 + openness(p, m));
  },
  'openness, then fewest quiet replies for them': (p, ms) => lowest(lowest(ms, (m) => openness(p, m)), (m) => theirQuietReplies(p, m)),
  'openness + replies/2': (p, ms) => lowest(ms, (m) => 2 * openness(p, m) + replies(p, m)),
};

const pool = data.positions.map(fromEngineBoard).filter((p) => discs(p) >= 10 && discs(p) <= 58 && legalMoves(p).length >= 3);
const sample: Position[] = [];
while (sample.length < Number(N)) sample.push(pool[Math.floor(rnd() * pool.length)]!);
const phaseOf = (p: Position) => (discs(p) <= 26 ? 'opening' : discs(p) <= 50 ? 'midgame' : 'endgame');
const PHASES = ['opening', 'midgame', 'endgame'];

type T = { n: number; loss: number; good: number };
const res: Record<string, Record<string, T>> = {};
// Features of the engine's best move where the checklist loses ≥4 (and, for contrast, of the checklist's pick).
const feats: Record<string, { best: number; pick: number }> = {};
let gaps = 0;
const feat = (k: string, b: boolean, c: boolean) => {
  const f = (feats[k] ??= { best: 0, pick: 0 });
  if (b) f.best++;
  if (c) f.pick++;
};

for (const p of sample) {
  const empty = count(p.cells).empty;
  const a = await engine.analyze(toEngineBoard(p), empty <= 14 ? 60 : Number(LEVEL));
  const v = new Map(a.moves.map((m) => [m.move, m.value]));
  const top = Math.max(...v.values());
  const loss = (m: number) => top - v.get(squareName(m))!;
  const ms = filtered(p);
  const picks: Record<string, number[]> = {};
  for (const [k, f] of Object.entries(FINAL)) {
    picks[k] = f(p, ms);
    const t = ((res[k] ??= {})[phaseOf(p)] ??= { n: 0, loss: 0, good: 0 });
    t.n++;
    t.loss += picks[k]!.reduce((s, m) => s + loss(m), 0) / picks[k]!.length;
    t.good += picks[k]!.filter((m) => loss(m) <= 2).length / picks[k]!.length;
  }
  const base = picks['checklist (openness, then replies)']!;
  const c = base[0]!;
  if (phaseOf(p) !== 'midgame' || loss(c) < 4) continue;
  gaps++;
  const b = [...v].sort((x, y) => y[1] - x[1]).map(([m]) => legalMoves(p).find((x) => squareName(x) === m)!)[0]!;
  // What would the opponent play if it were their turn now? Does our move take that square away?
  const oppPos: Position = { cells: p.cells, toMove: opponent(p.toMove) };
  let denies = { b: false, c: false };
  if (legalMoves(oppPos).length) {
    const o = await engine.analyze(toEngineBoard(oppPos), Number(LEVEL));
    const sq = legalMoves(oppPos).find((x) => squareName(x) === o.moves[0]!.move)!;
    const takes = (m: number) => m === sq || !legalMovesFor(play(p, m).cells, opponent(p.toMove)).includes(sq);
    denies = { b: takes(b), c: takes(c) };
  }
  const plainEdge = (m: number) => isEdge(m) && !CORNERS.includes(m) && !(m in C_CORNER);
  feat('is an edge move (not corner or C)', plainEdge(b), plainEdge(c));
  feat('is a corner', CORNERS.includes(b), CORNERS.includes(c));
  feat('is an X- or C-square next to an empty corner', nextToEmptyCorner(p, b, X_CORNER) || nextToEmptyCorner(p, b, C_CORNER), nextToEmptyCorner(p, c, X_CORNER) || nextToEmptyCorner(p, c, C_CORNER));
  feat('gives a corner', givesCorner(p, b), givesCorner(p, c));
  feat('has the lowest openness on the board', openness(p, b) === Math.min(...legalMoves(p).map((m) => openness(p, m))), true);
  feat('leaves them no reply with openness ≤1', theirQuietReplies(p, b) === 0, theirQuietReplies(p, c) === 0);
  feat('leaves them fewer replies than the other', replies(p, b) < replies(p, c), replies(p, c) < replies(p, b));
  feat('takes away their best square', denies.b, denies.c);
  feat('their quietest reply is louder than after the other', theirQuietest(p, b) > theirQuietest(p, c), theirQuietest(p, c) > theirQuietest(p, b));
}
engine.stop();

const cell = (t?: T) => (t ? `${(t.loss / t.n).toFixed(1).padStart(5)} ${String(Math.round((100 * t.good) / t.n)).padStart(3)}%` : '      -    ');
console.log(`\n${sample.length} positions (level ${LEVEL}, exact ≤14 empty): average loss, and how often within 2 of best.`);
console.log(`${''.padEnd(48)}${PHASES.map((ph) => ph.padEnd(14)).join('')}all`);
for (const k of Object.keys(FINAL)) {
  const all = PHASES.map((ph) => res[k]![ph]).filter(Boolean) as T[];
  const sum = all.reduce((s, t) => ({ n: s.n + t.n, loss: s.loss + t.loss, good: s.good + t.good }), { n: 0, loss: 0, good: 0 });
  console.log(`${k.padEnd(48)}${PHASES.map((ph) => cell(res[k]![ph]).padEnd(14)).join('')}${cell(sum)}`);
}
console.log(`\nMidgame positions where the checklist's pick loses ≥4: ${gaps}. How often each holds for the engine's best move, and for the checklist's pick:`);
for (const [k, f] of Object.entries(feats)) console.log(`  ${k.padEnd(52)} best ${String(Math.round((100 * f.best) / gaps)).padStart(3)}%   pick ${String(Math.round((100 * f.pick) / gaps)).padStart(3)}%`);
process.exit(0);
