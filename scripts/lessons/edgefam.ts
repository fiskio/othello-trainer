// Edge-move families: can the edge judgment that study 6 found worth ~900 points be taught as knowledge of
// families? A family is an edge move described by the edge's pattern seen from the mover (empty / mine / theirs on
// its 8 squares, mirror images merged) and the square played, optionally with more context. For each family, the
// training positions (data/wthor/train-*.jsonl, 2015–2021, every move valued at level 10) give how often it comes
// up and how much it loses. A bot that plays the rules (S2) but knows the K most common families' verdicts
// ("usually good", "usually bad") is then scored on the middlegame positions of the rated 2022–2025 sample
// (values at level 16), next to the rules and a perfect-edge oracle.
// Usage: npx tsx scripts/lessons/edgefam.ts
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { EMPTY, count, initialPosition, isLegal, legalMoves, legalMovesFor, opponent, pass, play, type Position } from '../../src/core/board.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS } from '../../src/core/tactics.ts';
import { openness } from '../../src/core/features.ts';
import { s2 } from './bots.ts';
import { edgeChange } from '../../src/core/edges.ts';
import { D, loadGames } from './wthor.ts';

type Pt = { p: Position; v: Record<string, number>; best: number; human?: number; edges?: { m: number; key: string }[] };
const lossOf = (t: Pt, m: number) => t.best - (t.v[squareName(m)] ?? t.best);

// The four edges, corner to corner, with the X-square next to each end.
const EDGES = [
  { line: [0, 1, 2, 3, 4, 5, 6, 7], x: [9, 14] },
  { line: [56, 57, 58, 59, 60, 61, 62, 63], x: [49, 54] },
  { line: [0, 8, 16, 24, 32, 40, 48, 56], x: [9, 49] },
  { line: [7, 15, 23, 31, 39, 47, 55, 63], x: [14, 54] },
];
const sideEdge = (m: number) => !CORNERS.includes(m) && EDGES.some((e) => e.line.includes(m));
const edgeOf = (m: number) => EDGES.find((e) => e.line.includes(m))!;

type Kind = 'edge' | 'edge+X' | 'edge+reply' | 'edge+quiet' | 'edge+fewest';
/** The family of an edge move: the pattern with the move as '*', mirror images merged. */
function family(p: Position, m: number, kind: Kind): string {
  const me = p.toMove;
  const ch = (sq: number) => (sq === m ? '*' : p.cells[sq] === EMPTY ? '-' : p.cells[sq] === me ? 'o' : 'x');
  const e = edgeOf(m);
  let a = e.line.map(ch).join(''), b = [...a].reverse().join('');
  if (kind === 'edge+X') { a += `|${ch(e.x[0]!)}${ch(e.x[1]!)}`; b += `|${ch(e.x[1]!)}${ch(e.x[0]!)}`; }
  let key = a < b ? a : b;
  if (kind === 'edge+quiet') {
    // Compared with the other moves: is it about as quiet as the quietest (the S1 checklist's measure)?
    const lo = Math.min(...legalMoves(p).map((r) => openness(p, r)));
    key += openness(p, m) <= lo + 1 ? '|quiet' : '|loud';
  }
  if (kind === 'edge+fewest') {
    // Does it leave them as few replies as any move (within one)?
    const replies = (r: number) => legalMovesFor(play(p, r).cells, opponent(me)).length;
    const lo = Math.min(...legalMoves(p).map(replies));
    key += replies(m) <= lo + 1 ? '|fewest replies' : '|more replies';
  }
  if (kind === 'edge+reply') {
    const after = play(p, m);
    key += legalMovesFor(after.cells, opponent(me)).some((r) => e.line.includes(r)) ? '|they can answer' : '|no answer';
  }
  return key;
}

// Training positions: families' statistics.
const train: Pt[] = [];
for (const f of readdirSync(D).filter((f) => /^train-.+\.jsonl$/.test(f)).sort()) {
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line) as { b: string; v: Record<string, number> };
    train.push({ p: fromEngineBoard(r.b), v: r.v, best: Math.max(...Object.values(r.v)) });
  }
}
// Test positions: the rated sample's middlegames, with the move played.
const cache: Record<string, Record<string, number>> = JSON.parse(readFileSync(path.join(D, 'analysis-cache.json'), 'utf8'));
const test: Pt[] = [];
for (const g of loadGames(50, ['2022', '2023', '2024', '2025']).games) {
  let p = initialPosition(), ply = 0;
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const v = cache[toEngineBoard(p)];
    if (v && legalMoves(p).length > 1 && ply >= 16 && count(p.cells).empty > 14) test.push({ p, v, best: Math.max(...Object.values(v)), human: m });
    p = play(p, m); ply++;
  }
}
console.log(`${train.length} training positions, ${test.length} test positions.`);

type Stat = { n: number; loss: number; good: number };
function stats(pts: Pt[], kind: Kind): Map<string, Stat> {
  const out = new Map<string, Stat>();
  for (const t of pts) for (const m of legalMoves(t.p)) {
    if (!sideEdge(m)) continue;
    const k = family(t.p, m, kind), l = lossOf(t, m);
    const s = out.get(k) ?? { n: 0, loss: 0, good: 0 };
    s.n++; s.loss += l; if (l <= 1) s.good++;
    out.set(k, s);
  }
  return out;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const without = (picks: number[], bad: (m: number) => boolean) => { const ok = picks.filter((m) => !bad(m)); return ok.length ? ok : picks; };
const MID = [[6.17, 961], [4.26, 1393], [3.18, 1669], [2.24, 1960], [1.49, 2293]] as const;
const wof = (l: number) => { for (let i = 0; i < MID.length - 1; i++) { const [l0, r0] = MID[i]!, [l1, r1] = MID[i + 1]!; if (l >= l1 || i === MID.length - 2) return Math.round(r0 + ((l0 - l) / (l0 - l1)) * (r1 - r0)); } return 0; };

/** Rules, with the verdicts of the known families: an edge move from a family that loses ≤ g on average is played
 *  (the one with the lowest average); edge moves from families losing ≥ b are avoided when there's another choice. */
function policy(known: Map<string, Stat>, kind: Kind, g: number, b: number) {
  const avg = (k: string) => { const s = known.get(k); return s ? s.loss / s.n : null; };
  return (t: Pt, rules: number[]) => {
    const edges = t.edges!.map((e) => ({ m: e.m, a: avg(e.key) }));
    const good = edges.filter((e) => e.a !== null && e.a <= g);
    if (good.length) return [good.reduce((x, y) => (y.a! < x.a! ? y : x)).m];
    const bad = new Set(edges.filter((e) => e.a !== null && e.a >= b).map((e) => e.m));
    return without(rules, (m) => bad.has(m));
  };
}
const score = (pts: Pt[], rules: number[][], pick: (t: Pt, r: number[]) => number[]) =>
  mean(pts.map((t, i) => { const ms = pick(t, rules[i]!); return mean(ms.map((m) => lossOf(t, m))); }));

const tune = train.slice(0, 20000); // thresholds are chosen on these training positions, never on the test set
const rulesTune = tune.map((t) => s2(t.p)), rulesTest = test.map((t) => s2(t.p));
const perfect = (t: Pt, r: number[]) => {
  const good = legalMoves(t.p).filter((m) => sideEdge(m) && lossOf(t, m) <= 1);
  if (good.length) return [good.reduce((a, m) => (lossOf(t, m) < lossOf(t, a) ? m : a))];
  return without(r, sideEdge);
};
const base = score(test, rulesTest, (_, r) => r), top = score(test, rulesTest, perfect);
console.log(`\nMiddlegame, discs lost per move on the test positions (about WOF):`);
console.log(`  rules (S2)                         ${base.toFixed(2)} (${wof(base)})`);
console.log(`  rules + perfect edge knowledge     ${top.toFixed(2)} (${wof(top)})`);
console.log(`  the players themselves             ${mean(test.map((t) => lossOf(t, t.human!))).toFixed(2)}`);
const humanEdge = test.filter((t) => sideEdge(t.human!));
console.log(`  players' edge moves: ${(100 * humanEdge.length / test.length).toFixed(0)}% of moves, ${(100 * humanEdge.reduce((a, t) => a + lossOf(t, t.human!), 0) / test.reduce((a, t) => a + lossOf(t, t.human!), 0)).toFixed(0)}% of discs lost`);

// Where the oracle's gain comes from: avoiding the edge moves the rules pick that are bad, or finding good ones.
{
  const avoidOnly = score(test, rulesTest, (t, r) => without(r, (m) => sideEdge(m) && lossOf(t, m) > 1));
  const findOnly = score(test, rulesTest, (t, r) => {
    const good = legalMoves(t.p).filter((m) => sideEdge(m) && lossOf(t, m) <= 1);
    return good.length && !r.some((m) => sideEdge(m) && lossOf(t, m) <= 1) ? [good.reduce((a, m) => (lossOf(t, m) < lossOf(t, a) ? m : a))] : r;
  });
  const never = score(test, rulesTest, (_, r) => without(r, sideEdge));
  // The same oracle for the other half of the moves: a control for "edges" being special.
  const inner = (m: number) => !sideEdge(m) && !CORNERS.includes(m);
  const perfectInner = score(test, rulesTest, (t, r) => {
    const good = legalMoves(t.p).filter((m) => inner(m) && lossOf(t, m) <= 1);
    if (good.length) return [good.reduce((a, m) => (lossOf(t, m) < lossOf(t, a) ? m : a))];
    return without(r, inner);
  });
  const share = (f: (m: number) => boolean) => test.filter((t) => legalMoves(t.p).some((m) => f(m) && lossOf(t, m) <= 1)).length / test.length;
  console.log(`  a good move (within 1 disc) is on an edge in ${(100 * share(sideEdge)).toFixed(0)}% of positions, inside in ${(100 * share(inner)).toFixed(0)}%`);
  console.log(`  control: rules + perfect knowledge of non-edge moves  ${perfectInner.toFixed(2)} (${wof(perfectInner)})`);
  const rulesEdge = test.filter((_, i) => rulesTest[i]!.some(sideEdge)).length / test.length;
  console.log(`  the rules pick an edge move in ${(100 * rulesEdge).toFixed(0)}% of positions`);
  console.log(`  rules, never an edge move if there's another choice  ${never.toFixed(2)} (${wof(never)})`);
  console.log(`  oracle: only avoiding the rules' bad edge moves      ${avoidOnly.toFixed(2)} (${wof(avoidOnly)})`);
  console.log(`  oracle: only finding good edge moves the rules miss  ${findOnly.toFixed(2)} (${wof(findOnly)})`);
}

// The edge values the app shows (src/core/edges.ts, fitted on the training positions), checked on the test set.
{
  const dE = (t: Pt, m: number) => edgeChange(t.p, m)?.change ?? null;
  let agree = 0, pairs = 0, known = 0, all = 0;
  for (const t of test) {
    const es = legalMoves(t.p).filter(sideEdge).map((m) => ({ m, d: dE(t, m), l: lossOf(t, m) }));
    all += es.length; known += es.filter((e) => e.d !== null).length;
    const k = es.filter((e) => e.d !== null);
    for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) {
      const a = k[i]!, b = k[j]!;
      if (a.d === b.d || Math.abs(a.l - b.l) < 2) continue;
      pairs++; if ((a.d! > b.d!) === (a.l < b.l)) agree++;
    }
  }
  console.log(`\nEdge values (src/core/edges.ts): known for ${(100 * known / all).toFixed(0)}% of edge moves in the test positions.`);
  console.log(`  of two edge moves at least 2 discs apart, the one with the higher value change is the better in ${(100 * agree / pairs).toFixed(0)}% of ${pairs} pairs (50% by chance)`);
  // Rules with the values: play an edge move whose change is ≥ up (the best such) instead of the rules' pick; drop
  // the rules' edge moves whose change is ≤ down. Thresholds chosen on training positions.
  const pol = (up: number, down: number) => (t: Pt, r: number[]) => {
    const es = legalMoves(t.p).filter(sideEdge).map((m) => ({ m, d: dE(t, m) })).filter((e) => e.d !== null);
    const good = es.filter((e) => e.d! >= up);
    if (good.length) return [good.reduce((a, b) => (b.d! > a.d! ? b : a)).m];
    const bad = new Set(es.filter((e) => e.d! <= down).map((e) => e.m));
    return without(r, (m) => bad.has(m));
  };
  let best = { up: 0, down: 0, l: Infinity };
  const tuneSmall = tune.slice(0, 8000), rulesSmall = rulesTune.slice(0, 8000);
  for (const up of [1, 2, 3, 4, 6, 99]) for (const down of [-99, -6, -4, -2, 0]) {
    const l = score(tuneSmall, rulesSmall, pol(up, down));
    if (l < best.l) best = { up, down, l };
  }
  const l = score(test, rulesTest, pol(best.up, best.down));
  console.log(`  rules + edge values (play a change ≥ ${best.up}, avoid ≤ ${best.down}): ${l.toFixed(2)} (${wof(l)})`);
}

const KINDS = (process.env.KINDS?.split(',') ?? ['edge', 'edge+X', 'edge+reply', 'edge+quiet', 'edge+fewest']) as Kind[];
for (const kind of KINDS) {
  const all = stats(train, kind);
  const ranked = [...all.entries()].sort((x, y) => y[1].n - x[1].n);
  for (const t of [...tune, ...test]) t.edges = legalMoves(t.p).filter(sideEdge).map((m) => ({ m, key: family(t.p, m, kind) }));
  const options = test.reduce((a, t) => a + t.edges!.length, 0);
  const humanKeys = humanEdge.map((t) => family(t.p, t.human!, kind));
  console.log(`\n${kind}: ${all.size} families in training`);
  for (const K of [10, 25, 50, 100, 200, 400, Infinity]) {
    if (K !== Infinity && K >= ranked.length) continue;
    const known = new Map(ranked.slice(0, K));
    // Coverage: share of the edge moves available in the test positions, and of those the players chose.
    const covOpt = test.reduce((a, t) => a + t.edges!.filter((e) => known.has(e.key)).length, 0) / options;
    const covHuman = humanKeys.filter((k) => known.has(k)).length / humanKeys.length;
    let bestGB = { g: 0, b: 0, l: Infinity };
    for (const g of [-1, 0.5, 1, 1.5, 2, 3]) for (const b of [3, 4, 6, 8, 12, 99]) {
      const l = score(tune, rulesTune, policy(known, kind, g, b));
      if (l < bestGB.l) bestGB = { g, b, l };
    }
    const l = score(test, rulesTest, policy(known, kind, bestGB.g, bestGB.b));
    console.log(`  ${(K === Infinity ? 'all' : `top ${K}`).padEnd(9)} covers ${(100 * covOpt).toFixed(0).padStart(3)}% of edge options, ${(100 * covHuman).toFixed(0).padStart(3)}% of players' edge moves; play ≤${bestGB.g}, avoid ≥${bestGB.b}: ${l.toFixed(2)} (${wof(l)})`);
  }
  if (kind === 'edge') {
    console.log('  most common families (pattern from the mover: o mine, x theirs, * the move), average loss, share within 1 disc:');
    for (const [k, s] of ranked.slice(0, 40)) console.log(`    ${k}  n=${String(s.n).padStart(6)}  loss ${(s.loss / s.n).toFixed(1).padStart(5)}  good ${(100 * s.good / s.n).toFixed(0).padStart(3)}%`);
  }
}
process.exit(0);
