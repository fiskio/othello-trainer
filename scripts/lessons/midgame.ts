// What could a person learn that gets their middlegame from rules level (about 5 discs lost a move) to the
// 2100+ level (about 1.5)? Each candidate skill is a bot, measured on the middlegame positions (after move 8
// each, before the last 14 empties) of the WTHOR sample. Uses the engine values cached by humans.ts.
// Usage: npx tsx scripts/lessons/midgame.ts [every nth position=2]   (ENGINE=1 adds engine levels 1 and 3)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { EMPTY, count, initialPosition, isLegal, legalMoves, legalMovesFor, opponent, pass, play, type Player, type Position } from '../../src/core/board.ts';
import { frontierDiscs, openness, stableDiscs } from '../../src/core/features.ts';
import { givesNewCorner, isEdge } from '../../src/core/ideas.ts';
import { parseSquare, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';
import { s2 } from './bots.ts';
import { BANDS, D, label, loadGames } from './wthor.ts';

const [STEP = '2'] = process.argv.slice(2);
const cache: Record<string, Record<string, number>> = JSON.parse(readFileSync(path.join(D, 'analysis-cache.json'), 'utf8'));
const { games } = loadGames(50, ['2022', '2023', '2024', '2025']);

// Middlegame positions, with the game's index so training and testing use different games.
type Pt = { p: Position; v: Record<string, number>; band: number; game: number; human: number };
const pts: Pt[] = [];
let k = 0;
for (const [gi, g] of games.entries()) {
  let p = initialPosition();
  let ply = 0;
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const v = cache[toEngineBoard(p)];
    if (v && legalMoves(p).length > 1 && ply >= 16 && count(p.cells).empty > 14 && k++ % Number(STEP) === 0) pts.push({ p, v, band: g.band, game: gi, human: m });
    p = play(p, m); ply++;
  }
}
const lossOf = (t: Pt, m: number) => Math.max(...Object.values(t.v)) - (t.v[squareName(m)] ?? Math.max(...Object.values(t.v)));

// Features of a position for one player: what a person could count.
const X_C: Record<number, number> = { 9: 0, 14: 7, 49: 56, 54: 63 };
const C_C: Record<number, number> = { 1: 0, 8: 0, 6: 7, 15: 7, 48: 56, 57: 56, 55: 63, 62: 63 };
const FEATURES = ['mobility', 'corners', 'X-squares (corner empty)', 'C-squares (corner empty)', 'frontier discs', 'stable discs', 'edge discs', 'discs'];
function feats(cells: Uint8Array, me: Player): number[] {
  const op = opponent(me);
  const own = (pl: Player, f: (s: number) => boolean) => { let n = 0; for (let s = 0; s < 64; s++) if (cells[s] === pl && f(s)) n++; return n; };
  const diff = (f: (s: number) => boolean) => own(me, f) - own(op, f);
  const stable = stableDiscs(cells);
  return [
    legalMovesFor(cells, me).length - legalMovesFor(cells, op).length,
    diff((s) => CORNERS.includes(s)),
    diff((s) => s in X_C && cells[X_C[s]!] === EMPTY),
    diff((s) => s in C_C && cells[C_C[s]!] === EMPTY),
    frontierDiscs(cells, me).length - frontierDiscs(cells, op).length,
    diff((s) => stable.has(s)),
    diff((s) => isEdge(s) && !CORNERS.includes(s)),
    diff(() => true),
  ];
}
const dot = (w: number[], x: number[]) => w.reduce((s, wi, i) => s + wi * x[i]!, 0);

/** An evaluation of a position for the side to move, which has just been moved into by the other side. */
type Eval = (p: Position) => number;
const evMobility: Eval = (p) => legalMovesFor(p.cells, p.toMove).length - legalMovesFor(p.cells, opponent(p.toMove)).length;
// Weights a teacher might give: mobility, a corner is worth 10 moves, an X-square costs 5, a C-square 1, a frontier disc ½.
const TAUGHT = [1, 10, -5, -1, -0.5, 0, 0, 0];
const evTaught: Eval = (p) => dot(TAUGHT, feats(p.cells, p.toMove));
const fromWeights = (w: number[]): Eval => (p) => -dot(w, feats(p.cells, opponent(p.toMove)));

/** Negamax to `depth` plies; with `width`, only the most promising moves (by a 1-ply look) are read at each node. */
function search(p: Position, depth: number, ev: Eval, width = 99): number {
  if (depth === 0) return ev(p);
  let ms = legalMoves(p);
  if (!ms.length) {
    if (!legalMovesFor(p.cells, opponent(p.toMove)).length) { const c = count(p.cells); const me = p.toMove === 1 ? c.black - c.white : c.white - c.black; return 1000 * Math.sign(me); }
    return -search(pass(p), depth - 1, ev, width);
  }
  if (ms.length > width) ms = ms.map((m) => ({ m, s: -ev(play(p, m)) })).sort((a, b) => b.s - a.s).slice(0, width).map((x) => x.m);
  return Math.max(...ms.map((m) => -search(play(p, m), depth - 1, ev, width)));
}
function pickBy(p: Position, depth: number, ev: Eval, width = 99): number[] {
  let ms = legalMoves(p);
  if (ms.length > width) ms = ms.map((m) => ({ m, s: -ev(play(p, m)) })).sort((a, b) => b.s - a.s).slice(0, width).map((x) => x.m);
  const scored = ms.map((m) => ({ m, s: -search(play(p, m), depth - 1, ev, width) }));
  const best = Math.max(...scored.map((x) => x.s));
  return scored.filter((x) => x.s >= best - 1e-9).map((x) => x.m);
}

// Learned judgment: weights for the features, fitted to the engine on the even-numbered games, by least squares
// within each position (which move is better than this position's average). Tested on the odd-numbered games.
function fit(train: Pt[]): number[] {
  const n = FEATURES.length;
  const A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  for (const t of train) {
    const rows = legalMoves(t.p).map((m) => ({ x: feats(play(t.p, m).cells, t.p.toMove), y: -lossOf(t, m) }));
    const mx = FEATURES.map((_, i) => rows.reduce((s, r) => s + r.x[i]!, 0) / rows.length), my = rows.reduce((s, r) => s + r.y, 0) / rows.length;
    for (const r of rows) {
      const x = r.x.map((xi, i) => xi - mx[i]!), y = r.y - my;
      for (let i = 0; i < n; i++) { b[i] += x[i]! * y; for (let j = 0; j < n; j++) A[i]![j] += x[i]! * x[j]!; }
    }
  }
  for (let i = 0; i < n; i++) A[i]![i] += 1e-6;
  // Gaussian elimination.
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    const piv = M.reduce((bi, r, i) => (i >= c && Math.abs(r[c]!) > Math.abs(M[bi]![c]!) ? i : bi), c);
    [M[c], M[piv]] = [M[piv]!, M[c]!];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r]![c]! / M[c]![c]!; for (let j = c; j <= n; j++) M[r]![j] -= f * M[c]![j]!; }
  }
  return M.map((r, i) => r[n]! / r[i]!);
}
const train = pts.filter((t) => t.game % 2 === 0), test = pts.filter((t) => t.game % 2 === 1);
const W = fit(train);
console.log('Learned weights (per unit of each difference, in discs):');
FEATURES.forEach((f, i) => console.log(`  ${f.padEnd(26)} ${W[i]!.toFixed(2)}`));
const evLearned = fromWeights(W);

const sideEdge = (m: number) => isEdge(m) && !CORNERS.includes(m);
const LINES = [[0, 1, 2, 3, 4, 5, 6, 7], [56, 57, 58, 59, 60, 61, 62, 63], [0, 8, 16, 24, 32, 40, 48, 56], [7, 15, 23, 31, 39, 47, 55, 63]];
const lineOf = (m: number) => LINES.find((l) => l.includes(m))!;
const without = (picks: number[], bad: (m: number) => boolean) => { const ok = picks.filter((m) => !bad(m)); return ok.length ? ok : picks; };

/** Perfect edge knowledge (an upper bound): knows which edge moves are good (≤1 from best) and plays the best of
 *  them; otherwise never plays an edge move the bot would have chosen, if it has an alternative. */
const perfectEdges = (bot: (t: Pt) => number[]) => (t: Pt) => {
  const good = legalMoves(t.p).filter((m) => sideEdge(m) && lossOf(t, m) <= 1);
  if (good.length) return [good.reduce((a, m) => (lossOf(t, m) < lossOf(t, a) ? m : a))];
  return without(bot(t), sideEdge);
};
/** Two taught edge rules (from the edge study): close an edge to the opponent when that is about as quiet as
 *  the quietest move; never start an empty edge if there's another choice. */
const edgeRules = (bot: (t: Pt) => number[]) => (t: Pt) => {
  const p = t.p, op = opponent(p.toMove), legal = legalMoves(p);
  const theyCan = (cells: Uint8Array, line: number[]) => legalMovesFor(cells, op).some((r) => line.includes(r));
  const lo = Math.min(...legal.map((m) => openness(p, m)));
  const closers = legal.filter((m) => sideEdge(m) && !givesNewCorner(p, m) && openness(p, m) <= lo + 1 && theyCan(p.cells, lineOf(m)) && !theyCan(play(p, m).cells, lineOf(m)));
  if (closers.length) return closers;
  return without(bot(t), (m) => sideEdge(m) && lineOf(m).every((s) => s === m || p.cells[s] === EMPTY));
};

const BOTS: [string, (t: Pt) => number[]][] = [
  ['rules (S2)', (t) => s2(t.p)],
  ['read 1 move, mobility', (t) => pickBy(t.p, 1, evMobility)],
  ['read 2 moves, mobility', (t) => pickBy(t.p, 2, evMobility)],
  ['read 1 move, taught weights', (t) => pickBy(t.p, 1, evTaught)],
  ['read 2 moves, taught weights', (t) => pickBy(t.p, 2, evTaught)],
  ['read 3 moves, taught weights', (t) => pickBy(t.p, 3, evTaught)],
  ['read 2, top 3 each, taught', (t) => pickBy(t.p, 2, evTaught, 3)],
  ['read 3, top 3 each, taught', (t) => pickBy(t.p, 3, evTaught, 3)],
  ['read 4, top 3 each, taught', (t) => pickBy(t.p, 4, evTaught, 3)],
  ['read 1 move, learned weights', (t) => pickBy(t.p, 1, evLearned)],
  ['read 2 moves, learned weights', (t) => pickBy(t.p, 2, evLearned)],
  ['read 3, top 3 each, learned', (t) => pickBy(t.p, 3, evLearned, 3)],
  ['read 4 moves, taught weights', (t) => pickBy(t.p, 4, evTaught)],
  ['rules + edge rules', edgeRules((t) => s2(t.p))],
  ['read 3 taught + edge rules', edgeRules((t) => pickBy(t.p, 3, evTaught))],
  ['rules + perfect edges', perfectEdges((t) => s2(t.p))],
  ['read 2 taught + perfect edges', perfectEdges((t) => pickBy(t.p, 2, evTaught))],
  ['read 3 taught + perfect edges', perfectEdges((t) => pickBy(t.p, 3, evTaught))],
  ['the players themselves', (t) => [t.human]],
];

// Middlegame loss per move by band → WOF, from the players' own middlegame loss (2022–25 sample).
const MID = [[6.17, 961], [4.26, 1393], [3.18, 1669], [2.24, 1960], [1.49, 2293]];
const wof = (l: number) => { for (let i = 0; i < MID.length - 1; i++) { const [l0, r0] = MID[i]!, [l1, r1] = MID[i + 1]!; if (l >= l1! || i === MID.length - 2) return Math.round(r0! + ((l0! - l) / (l0! - l1!)) * (r1! - r0!)); } return 0; };

const results: [string, number[]][] = [];
const run = async (name: string, f: (t: Pt) => number[] | Promise<number[]>) => {
  const t0 = Date.now();
  const sums = BANDS.map(() => ({ n: 0, loss: 0 }));
  for (const t of test) { const ms = await f(t); const s = sums[t.band]!; s.n++; s.loss += ms.reduce((a, m) => a + lossOf(t, m), 0) / ms.length; }
  const all = sums.reduce((a, s) => a + s.loss, 0) / sums.reduce((a, s) => a + s.n, 0);
  results.push([name, [...sums.map((s) => s.loss / s.n), all]]);
  console.error(`${name}: ${all.toFixed(2)} (${Math.round((Date.now() - t0) / 1000)} s)`);
};
// ONLY=0,1,2 runs a subset of the bots (by index), so several processes can share the work.
const ONLY = process.env.ONLY?.split(',').map(Number);
for (const [i, [name, f]] of BOTS.entries()) if (!ONLY || ONLY.includes(i)) await run(name, f);
if (process.env.ENGINE) {
  // Engine levels as references.
  const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 4 });
  for (const level of [1, 3])
    await run(`engine level ${level}`, async (t) => { const a = await engine.analyze(toEngineBoard(t.p), level); return a.moves.filter((x) => x.value === a.bestValue).map((x) => parseSquare(x.move)); });
  engine.stop();
}

console.log(`\nMiddlegame, discs lost per move, on ${test.length} test positions (odd-numbered games; weights fitted on ${train.length} others).`);
console.log(`${''.padEnd(34)}${BANDS.map((_, b) => label(b).padStart(11)).join('')}        all   about WOF`);
for (const [name, xs] of results) console.log(name.padEnd(34) + xs.map((x) => x.toFixed(2).padStart(11)).join('') + String(wof(xs[xs.length - 1]!)).padStart(12));
process.exit(0);
