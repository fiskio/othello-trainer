// Can positional judgment be learned from a realistic number of examples? Pattern learners (like the edge and
// corner tables of classic Othello programs) are trained on N engine-labelled middlegame positions, as a learner
// doing guess-the-move with full feedback would see them, and tested on the middlegame of the WTHOR sample.
// Training data: data/wthor/train-*.jsonl (label.ts, years 2015–21, level 10). Test: humans.ts's 2022–25 sample,
// odd-numbered games, level 16 (the same test positions as midgame.ts). Regularisation is chosen on held-out
// training positions, never on the test set.
// Test: every middlegame position of humans.ts's 2022–25 sample (level 16, cached) plus data/wthor/test-*.jsonl
// (label.ts on other 2022–25 games, level 16). Intervals: 90%, resampling test games; comparisons are paired.
// Usage: [MODEL=0,1] [OUT=dir] npx tsx scripts/lessons/learnability.ts [sizes=100,300,1000,3000,10000,30000,100000]
//   then MERGE=dir npx tsx scripts/lessons/learnability.ts   (prints the tables from the processes' results)
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { EMPTY, count, initialPosition, isLegal, legalMoves, legalMovesFor, opponent, pass, play, type Player, type Position } from '../../src/core/board.ts';
import { frontierDiscs, stableDiscs } from '../../src/core/features.ts';
import { isEdge } from '../../src/core/ideas.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS } from '../../src/core/tactics.ts';
import { s2 } from './bots.ts';
import { D, loadGames } from './wthor.ts';

const SIZES = (process.argv[2] ?? '100,300,1000,3000,10000,30000,100000').split(',').map(Number);
let seed = 5;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

type Pt = { p: Position; v: Record<string, number>; g?: string };
const lossOf = (t: Pt, m: number) => { const b = Math.max(...Object.values(t.v)); return b - (t.v[squareName(m)] ?? b); };

// Training and validation positions.
const labelled: Pt[] = (process.env.MERGE ? [] : readdirSync(D).filter((f) => /^train-.+\.jsonl$/.test(f)))
  .flatMap((f) => readFileSync(path.join(D, f), 'utf8').split('\n').filter(Boolean))
  .map((l) => { const x = JSON.parse(l) as { b: string; v: Record<string, number> }; return { p: fromEngineBoard(x.b), v: x.v }; });
for (let i = labelled.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [labelled[i], labelled[j]] = [labelled[j]!, labelled[i]!]; }
const valid = labelled.slice(0, 1000), pool = labelled.slice(1000);

// Test positions: the sample's middlegames (cached), then other 2022–25 games; a position counts once.
const cache: Record<string, Record<string, number>> = JSON.parse(readFileSync(path.join(D, 'analysis-cache.json'), 'utf8'));
const test: Pt[] = [];
for (const [gi, g] of loadGames(50, ['2022', '2023', '2024', '2025']).games.entries()) {
  let p = initialPosition();
  let ply = 0;
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const v = cache[toEngineBoard(p)];
    if (v && legalMoves(p).length > 1 && ply >= 16 && count(p.cells).empty > 14) test.push({ p, v, g: `s${gi}` });
    p = play(p, m); ply++;
  }
}
{
  const seen = new Set(test.map((t) => toEngineBoard(t.p)));
  for (const f of readdirSync(D).filter((f) => /^test-\d+\.jsonl$/.test(f)))
    for (const l of readFileSync(path.join(D, f), 'utf8').split('\n').filter(Boolean)) {
      const x = JSON.parse(l) as { g: number; b: string; v: Record<string, number> };
      if (!seen.has(x.b)) { seen.add(x.b); test.push({ p: fromEngineBoard(x.b), v: x.v, g: `t${x.g}` }); }
    }
}
const testGames = [...new Set(test.map((t) => t.g!))];

// Features of a position for player `me` (who has just moved): countable ones, and pattern indices.
const X_C: Record<number, number> = { 9: 0, 14: 7, 49: 56, 54: 63 };
const C_C: Record<number, number> = { 1: 0, 8: 0, 6: 7, 15: 7, 48: 56, 57: 56, 55: 63, 62: 63 };
function dense(cells: Uint8Array, me: Player): number[] {
  const op = opponent(me);
  const own = (pl: Player, f: (s: number) => boolean) => { let n = 0; for (let s = 0; s < 64; s++) if (cells[s] === pl && f(s)) n++; return n; };
  const diff = (f: (s: number) => boolean) => own(me, f) - own(op, f);
  const stable = stableDiscs(cells);
  return [
    legalMovesFor(cells, me).length - legalMovesFor(cells, op).length,
    diff((s) => CORNERS.includes(s)), diff((s) => s in X_C && cells[X_C[s]!] === EMPTY), diff((s) => s in C_C && cells[C_C[s]!] === EMPTY),
    frontierDiscs(cells, me).length - frontierDiscs(cells, op).length, diff((s) => stable.has(s)), diff((s) => isEdge(s) && !CORNERS.includes(s)), diff(() => true),
  ];
}
const sq = (r: number, c: number) => r * 8 + c;
// Each edge from one corner to the other; its mirror is the same pattern read backwards.
const EDGES = [[0, 1, 2, 3, 4, 5, 6, 7], [56, 57, 58, 59, 60, 61, 62, 63], [0, 8, 16, 24, 32, 40, 48, 56], [7, 15, 23, 31, 39, 47, 55, 63]];
// Edge plus its two X-squares, in the same order (X next to the first corner, X next to the last).
const EDGE_X = [[...EDGES[0]!, 9, 14], [...EDGES[1]!, 49, 54], [...EDGES[2]!, 9, 49], [...EDGES[3]!, 14, 54]];
// The 3×3 block at each corner, read from the corner; transposed, it's the same pattern.
const CORNER3 = [[0, 0, 1, 1], [0, 7, 1, -1], [7, 0, -1, 1], [7, 7, -1, -1]].map(([r, c, dr, dc]) => {
  const a: number[] = [], t: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { a.push(sq(r! + dr! * i, c! + dc! * j)); t.push(sq(r! + dr! * j, c! + dc! * i)); }
  return [a, t];
});
const code = (cells: Uint8Array, me: Player, sqs: number[]) => sqs.reduce((n, s) => n * 3 + (cells[s] === EMPTY ? 0 : cells[s] === me ? 1 : 2), 0);
const edgeIdx = (cells: Uint8Array, me: Player) => EDGES.map((e) => Math.min(code(cells, me, e), code(cells, me, [...e].reverse())));
const edgeXIdx = (cells: Uint8Array, me: Player) => EDGE_X.map((e) => Math.min(code(cells, me, e), code(cells, me, [...e.slice(0, 8)].reverse().concat([e[9]!, e[8]!]))));
const cornerIdx = (cells: Uint8Array, me: Player) => CORNER3.map(([a, t]) => Math.min(code(cells, me, a!), code(cells, me, t!)));

const TABLES = { edge: { size: 3 ** 8, idx: edgeIdx }, edgeX: { size: 3 ** 10, idx: edgeXIdx }, corner: { size: 3 ** 9, idx: cornerIdx } };
type TableName = keyof typeof TABLES;
type Model = { name: string; tables: { size: number; idx: (c: Uint8Array, me: Player) => number[] }[]; names?: TableName[] };
const MODELS: Model[] = ([
  ['countable features only', []],
  ['+ edge shapes', ['edge']],
  ['+ edge shapes + corner blocks', ['edge', 'corner']],
  ['+ edge-with-X shapes + corner blocks', ['edgeX', 'corner']],
] as [string, TableName[]][]).map(([name, names]) => ({ name, names, tables: names.map((n) => TABLES[n]) }));

// A row: one move in one position, featurized after the move from the mover's side.
type Row = { d: number[]; ix: number[][]; y: number };
type Full = { d: number[]; ix: Record<TableName, number[]>; y: number; val: number };
const fullRows = (t: Pt): Full[] => legalMoves(t.p).map((m) => {
  const after = play(t.p, m).cells, me = t.p.toMove;
  return { d: dense(after, me), ix: { edge: edgeIdx(after, me), edgeX: edgeXIdx(after, me), corner: cornerIdx(after, me) }, y: -Math.min(lossOf(t, m), 20), val: Math.max(-40, Math.min(40, t.v[squareName(m)] ?? 0)) };
});
// OBJ=abs fits the engine's value of each position (so the judgment can be used while reading); the default
// fits which move is better within a position, the feedback guess-the-move gives.
const ABS = process.env.OBJ === 'abs';
const forModel = (rows: Full[], model: Model): Row[] => rows.map((r) => ({ d: r.d, ix: model.names!.map((n) => r.ix[n]), y: ABS ? r.val : r.y }));

/** Fits by AdaGrad on the within-position squared error, with L2 penalty `l2`. */
function train(groups: Row[][], model: Model, l2: number, epochs = 25) {
  const nd = 8;
  const epochs2 = Math.max(5, Math.min(epochs, Math.round(2e5 / groups.length)));
  const sd = Array.from({ length: nd }, (_, i) => { const xs = groups.flat().map((r) => r.d[i]!); const m = xs.reduce((a, b) => a + b, 0) / xs.length; return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) || 1; });
  const w = new Float64Array(nd), gw = new Float64Array(nd).fill(1e-8);
  const T = model.tables.map((tb) => ({ v: new Float64Array(tb.size), g: new Float64Array(tb.size).fill(1e-8) }));
  const lr = ABS ? 1 : 0.5;
  const bias = { v: 0, g: 1e-8 };
  const pred = (r: Row) => bias.v + r.d.reduce((s, x, i) => s + (w[i]! * x) / sd[i]!, 0) + r.ix.reduce((s, ixs, k) => s + ixs.reduce((a, j) => a + T[k]!.v[j]!, 0), 0);
  const order = groups.map((_, i) => i);
  for (let e = 0; e < epochs2; e++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j]!, order[i]!]; }
    for (const gi of order) {
      const g = groups[gi]!;
      const ps = g.map(pred), mp = ABS ? 0 : ps.reduce((a, b) => a + b, 0) / ps.length, my = ABS ? 0 : g.reduce((a, r) => a + r.y, 0) / g.length;
      const res = g.map((r, i) => ps[i]! - mp - (r.y - my));
      const mr = ABS ? 0 : res.reduce((a, b) => a + b, 0) / res.length; // centering: gradient of each row is (res - mean res)
      g.forEach((r, i) => {
        const gr = res[i]! - mr;
        if (ABS) { bias.g += gr * gr; bias.v -= (lr * gr) / Math.sqrt(bias.g); }
        r.d.forEach((x, k) => { const gk = (gr * x) / sd[k]! + l2 * w[k]!; gw[k] = gw[k]! + gk * gk; w[k] = w[k]! - (lr * gk) / Math.sqrt(gw[k]!); });
        r.ix.forEach((ixs, k) => ixs.forEach((j) => { const t = T[k]!; const gk = gr + l2 * t.v[j]!; t.g[j] = t.g[j]! + gk * gk; t.v[j] = t.v[j]! - (lr * gk) / Math.sqrt(t.g[j]!); }));
      });
    }
  }
  const make = (TT: Float64Array[]) => (cells: Uint8Array, me: Player) => {
    const d = dense(cells, me), ix = model.tables.map((tb) => tb.idx(cells, me));
    return bias.v + d.reduce((s, x, i) => s + (w[i]! * x) / sd[i]!, 0) + ix.reduce((s, ixs, k) => s + ixs.reduce((a, j) => a + TT[k]![j]!, 0), 0);
  };
  // The same judgment knowing only some patterns' values (the rest count as 0), for TOPK.
  const restrict = (keep: Set<number>[]) => make(T.map((t, k) => { const c = new Float64Array(t.v.length); for (const j of keep[k]!) c[j] = t.v[j]!; return c; }));
  return Object.assign(make(T.map((t) => t.v)), { restrict, tables: T.map((t) => t.v), weights: () => [...w].map((x, i) => x / sd[i]!) });
}
type Value = (cells: Uint8Array, me: Player) => number;

/** The value for `mover`, who has just moved into `p`, reading `depth` more plies (negamax; passes are free). */
function val(p: Position, mover: Player, depth: number, value: Value): number {
  if (depth === 0) return value(p.cells, mover);
  const ms = legalMoves(p);
  if (!ms.length) {
    if (!legalMovesFor(p.cells, opponent(p.toMove)).length) { const c = count(p.cells); return mover === 1 ? c.black - c.white : c.white - c.black; }
    return val(pass(p), mover, depth, value);
  }
  const side = p.toMove;
  const best = Math.max(...ms.map((r) => val(play(p, r), side, depth - 1, value)));
  return side === mover ? best : -best;
}
/** Discs lost per move, per position, playing the move the judgment likes best after reading `depth` plies. */
function score(pts: Pt[], value: Value, depth: number): number[] {
  const out: number[] = [];
  for (const t of pts) {
    const s = legalMoves(t.p).map((m) => ({ m, s: val(play(t.p, m), t.p.toMove, depth - 1, value) }));
    const best = Math.max(...s.map((x) => x.s)), picks = s.filter((x) => x.s >= best - 1e-9);
    out.push(picks.reduce((a, x) => a + lossOf(t, x.m), 0) / picks.length);
  }
  return out;
}
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

const MID = [[6.17, 961], [4.26, 1393], [3.18, 1669], [2.24, 1960], [1.49, 2293]];
const wof = (l: number) => { for (let i = 0; i < MID.length - 1; i++) { const [l0, r0] = MID[i]!, [l1, r1] = MID[i + 1]!; if (l >= l1! || i === MID.length - 2) return Math.round(r0! + ((l0! - l) / (l0! - l1!)) * (r1! - r0!)); } return 0; };

type Result = { name: string; n: number; depth: number; losses: number[] };
const results: Result[] = [];
const OUT = process.env.OUT ?? path.join(D, 'learnability');
if (!process.env.MERGE) {
  console.error(`${pool.length} training positions available, ${valid.length} for validation, ${test.length} test positions from ${testGames.length} games.`);
  // How many edge shapes does a player meet? Coverage of edge occurrences in the training positions.
  const freq = new Map<number, number>();
  for (const t of pool) for (const i of edgeIdx(t.p.cells, t.p.toMove)) freq.set(i, (freq.get(i) ?? 0) + 1);
  const fs = [...freq.values()].sort((a, b) => b - a), tot = fs.reduce((a, b) => a + b, 0);
  const need = (q: number) => { let c = 0; for (let i = 0; i < fs.length; i++) { c += fs[i]!; if (c >= q * tot) return i + 1; } return fs.length; };
  results.push({ name: `edge shapes: ${fs.length} distinct in ${pool.length} positions; 50% / 80% / 90% / 95% of edges covered by the ${[0.5, 0.8, 0.9, 0.95].map(need).join(' / ')} most common`, n: 0, depth: 0, losses: [] });

  const maxN = Math.min(pool.length, Math.max(...SIZES));
  const t0 = Date.now();
  const featured = pool.slice(0, maxN).map(fullRows);
  console.error(`features for ${maxN} positions: ${Math.round((Date.now() - t0) / 1000)} s`);
  // MODEL=0,2 runs some of the models (by index), so several processes can share the work.
  const ONLY = process.env.MODEL?.split(',').map(Number);
  for (const [mi, model] of MODELS.entries()) {
    if (ONLY && !ONLY.includes(mi)) continue;
    let last: Value | null = null;
    const sizes = [...SIZES.filter((n) => n < pool.length), pool.length].filter((n, i, a) => a.indexOf(n) === i && n <= maxN);
    for (const n of sizes) {
      const groups = featured.slice(0, n).map((rows) => forModel(rows, model));
      let best: { l: number; v: Value } | null = null;
      for (const l2 of [1e-4, 1e-3, 1e-2]) {
        const v = train(groups, model, l2);
        const l = avg(score(valid, v, 1));
        if (!best || l < best.l) best = { l, v };
      }
      const losses = score(test, best!.v, 1);
      results.push({ name: model.name, n, depth: 1, losses });
      last = best!.v;
      // EXPORT=file: the edge table's values for the most common edge patterns (from the mover's side: o mine,
      // x theirs), with how often each occurs. Used by the app's feedback (src/core/edges.ts).
      if (process.env.EXPORT && model.names!.includes('edge') && n === sizes[sizes.length - 1]) {
        const fitted = best!.v as unknown as { tables: Float64Array[]; weights: () => number[] };
        const k = model.names!.indexOf('edge'), table = fitted.tables[k]!;
        const f = new Map<number, number>();
        for (const rows of featured.slice(0, n)) for (const r of rows) for (const j of r.ix.edge) f.set(j, (f.get(j) ?? 0) + 1);
        const decode = (j: number) => { let out = ''; for (let i = 0; i < 8; i++) { out = '-ox'[j % 3]! + out; j = Math.floor(j / 3); } return out; };
        const top = [...f.entries()].sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.EXPORT_N ?? 200));
        // An edge's whole value: its pattern's, plus the countable terms that live on its squares (C-squares with
        // their corner empty, and edge discs). Corners are left out: they belong to two edges, and an edge move
        // never changes them.
        const wts = fitted.weights();
        const whole = (e: string, j: number) => {
          const cs = (c: string) => (e[1] === c && e[0] === '-' ? 1 : 0) + (e[6] === c && e[7] === '-' ? 1 : 0);
          const side = (c: string) => [...e.slice(1, 7)].filter((x) => x === c).length;
          return table[j]! + wts[3]! * (cs('o') - cs('x')) + wts[6]! * (side('o') - side('x'));
        };
        const json = `${JSON.stringify({
          about: `Values of the ${top.length} most common edge patterns (o: the side that just moved, x: the other; mirror images merged, the lower one listed), in discs: what a judgment fitted to the engine on ${n} WTHOR 2015–2021 middlegame positions gives each edge, its C-squares and edge discs included (docs/plans/09-curriculum-review.md, studies 7 and 10). Only differences mean anything: the level of all values together is arbitrary. Rebuild: EXPORT=src/core/edge-values.ts MODEL=1 npx tsx scripts/lessons/learnability.ts 200000`,
          countable: Object.fromEntries(['mobility', 'corners', 'X-squares (corner empty)', 'C-squares (corner empty)', 'frontier discs', 'stable discs', 'edge discs', 'discs'].map((nm, i) => [nm, Math.round(fitted.weights()[i]! * 100) / 100])),
          patterns: top.map(([j, c]) => ({ edge: decode(j), value: Math.round(whole(decode(j), j) * 10) / 10, seen: c })),
        }, null, 0).replace(/\},\{/g, '},\n  {')}`;
        writeFileSync(process.env.EXPORT, process.env.EXPORT.endsWith('.ts')
          ? `// Generated by scripts/lessons/learnability.ts (EXPORT): do not edit by hand.\nexport const EDGE_VALUES: { about: string; countable: Record<string, number>; patterns: { edge: string; value: number; seen: number }[] } = ${json};\n`
          : `${json}\n`);
        console.error(`wrote ${top.length} edge patterns to ${process.env.EXPORT}`);
      }
      // TOPK=25,50,…: the same judgment knowing only the K most common patterns of each kind (in the training
      // positions' after-move boards), so how many a learner must know.
      if (process.env.TOPK && model.tables.length && n === sizes[sizes.length - 1]) {
        const freq = model.names!.map((nm) => { const f = new Map<number, number>(); for (const rows of featured.slice(0, n)) for (const r of rows) for (const j of r.ix[nm]) f.set(j, (f.get(j) ?? 0) + 1); return [...f.entries()].sort((a, b) => b[1] - a[1]).map(([j]) => j); });
        for (const K of process.env.TOPK.split(',').map(Number)) {
          const v = (best!.v as Value & { restrict: (k: Set<number>[]) => Value }).restrict(freq.map((js) => new Set(js.slice(0, K))));
          const l = score(test, v, 1);
          results.push({ name: `${model.name}, knowing the ${K} most common of each`, n, depth: 1, losses: l });
          console.error(`${model.name}, ${n}, top ${K}: ${avg(l).toFixed(2)}`);
        }
      }
      console.error(`${model.name}, ${n}: ${avg(losses).toFixed(2)} (${Math.round((Date.now() - t0) / 1000)} s)`);
    }
    // Pattern values are fitted to rank moves within a position, which leaves their level across positions
    // undefined, so reading a reply with them isn't meaningful. Only the countable-feature model reads.
    if (last && (ABS || !model.tables.length))
      for (const d of (process.env.DEPTHS ?? '2').split(',').map(Number)) {
        results.push({ name: model.name, n: sizes[sizes.length - 1]!, depth: d, losses: score(test, last, d) });
        console.error(`${model.name}, reading ${d}: ${avg(results[results.length - 1]!.losses).toFixed(2)} (${Math.round((Date.now() - t0) / 1000)} s)`);
      }
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(path.join(OUT, `models-${process.env.MODEL ?? 'all'}.json`), JSON.stringify({ games: test.map((t) => t.g), results }));
  process.exit(0);
}

// MERGE: the tables, with references computed on the same test positions.
const files = readdirSync(process.env.MERGE).filter((f) => f.startsWith('models-'));
const merged: Result[] = files.flatMap((f) => (JSON.parse(readFileSync(path.join(process.env.MERGE!, f), 'utf8')) as { results: Result[] }).results);
const TAUGHT = [1, 10, -5, -1, -0.5, 0, 0, 0];
const taught: Value = (cells, me) => TAUGHT.reduce((a, w, i) => a + w * dense(cells, me)[i]!, 0);
const refs: Result[] = [
  { name: 'rules (S2)', n: 0, depth: 1, losses: test.map((t) => { const ms = s2(t.p); return ms.reduce((a, m) => a + lossOf(t, m), 0) / ms.length; }) },
  { name: 'book ideas (taught weights)', n: 0, depth: 1, losses: score(test, taught, 1) },
  { name: 'book ideas (taught weights)', n: 0, depth: 2, losses: score(test, taught, 2) },
  ...(process.env.REF3 ? [{ name: 'book ideas (taught weights)', n: 0, depth: 3, losses: score(test, taught, 3) }] : []),
];
const gameIdx = new Map(testGames.map((g, i) => [g, i]));
const byGame = test.map((t) => gameIdx.get(t.g!)!);
const BOOT = Array.from({ length: 400 }, () => { const w = new Float64Array(testGames.length); for (let i = 0; i < testGames.length; i++) w[Math.floor(rnd() * testGames.length)]! += 1; return w; });
/** Mean and 90% interval, resampling games. */
const ci = (xs: number[]) => {
  const means = BOOT.map((w) => { let s = 0, n = 0; xs.forEach((x, i) => { const k = w[byGame[i]!]!; s += k * x; n += k; }); return s / n; }).sort((a, b) => a - b);
  return [avg(xs), means[20]!, means[379]!] as const;
};
const fmt = ([m, lo, hi]: readonly [number, number, number], d = 2) => `${m.toFixed(d)} [${lo.toFixed(d)}, ${hi.toFixed(d)}]`;
console.log(`${test.length} test positions from ${testGames.length} games. Discs lost per move [90% interval]; about WOF from the players' middlegame losses.`);
for (const n of new Set(merged.filter((r) => r.depth === 0).map((r) => r.name))) console.log(n);
console.log('\nReferences:');
for (const r of refs) console.log(`  ${(r.name + (r.depth === 2 ? ', reading their best reply' : r.depth === 3 ? ', reading 3 moves' : ', 1 move')).padEnd(52)} ${fmt(ci(r.losses))}  WOF ${wof(avg(r.losses))}`);
const base = (n: number) => merged.find((r) => r.name === 'countable features only' && r.n === n && r.depth === 1);
for (const name of [...new Set(merged.filter((r) => r.depth > 0).map((r) => r.name))]) {
  console.log(`\n${name}`);
  for (const r of merged.filter((r) => r.name === name).sort((a, b) => a.depth - b.depth || a.n - b.n)) {
    const b = base(r.n);
    const vsBase = b && b !== r && r.depth === 1 ? `   vs counting alone ${fmt(ci(r.losses.map((x, i) => x - b.losses[i]!)))}` : '';
    const vsRules = `   vs rules ${fmt(ci(r.losses.map((x, i) => x - refs[0]!.losses[i]!)))}`;
    console.log(`  ${`${r.n} positions${r.depth === 2 ? ', reading their best reply' : r.depth > 2 ? `, reading ${r.depth} moves` : ''}`.padEnd(40)} ${fmt(ci(r.losses))}  WOF ${String(wof(avg(r.losses))).padStart(4)}${vsRules}${vsBase}`);
  }
}
process.exit(0);
