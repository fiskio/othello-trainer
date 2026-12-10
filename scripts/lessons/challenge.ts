// Challenges to the review's assumptions (docs/plans/10-review.md, "Challenged"), on the rated games of rated.ts:
// 1. Does "discs lost" saturate in lopsided positions, flattening the scale at the low end? Refit on balanced
//    positions only, and with loss measured in expected score instead of discs.
// 2. Do WOF ratings mean the same in every country? Each country's players against the curve.
// 3. How many guess-the-move positions have a clear answer to learn from?
// Usage: npx tsx scripts/lessons/challenge.ts
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { count, initialPosition, isLegal, legalMoves, pass, play } from '../../src/core/board.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import { ratedOrder } from './rated.ts';
import { fitCurve, type PlayerGame } from './scale.ts';
import { D, ratingList } from './wthor.ts';

const values = new Map<string, Record<string, Record<string, number>>>();
for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); values.set(r.key, r.v); }
// Expected score from a final disc difference: a logistic, 8 discs ≈ 73%.
const score = (v: number) => 1 / (1 + Math.exp(-v / 8));
type Variant = 'all' | 'balanced' | 'score';
const pgs: Record<Variant, PlayerGame[]> = { all: [], balanced: [], score: [] };
for (const g of ratedOrder()) {
  const v = values.get(g.key);
  if (!v) continue;
  const sides = (['all', 'balanced', 'score'] as Variant[]).map(() => [0, 1].map((s) => ({ player: g.players[s]!, rating: g.ratings[s] ?? NaN, year: Number(g.year), game: g.key, moves: [] as { loss: number; ph: number; best: number }[] })));
  let p = initialPosition(), ply = 0;
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const vals = v[toEngineBoard(p)];
    const e = count(p.cells).empty;
    if (vals && legalMoves(p).length > 1 && vals[squareName(m)] !== undefined && ply >= 16 && e > 14) {
      const best = Math.max(...Object.values(vals)), mine = vals[squareName(m)]!, s = p.toMove === 1 ? 0 : 1;
      sides[0]![s]!.moves.push({ loss: best - mine, ph: 1, best });
      if (Math.abs(best) <= 12) sides[1]![s]!.moves.push({ loss: best - mine, ph: 1, best });
      sides[2]![s]!.moves.push({ loss: 100 * (score(best) - score(mine)), ph: 1, best });
    }
    p = play(p, m); ply++;
  }
  (['all', 'balanced', 'score'] as Variant[]).forEach((k, i) => { for (const s of sides[i]!) if (!Number.isNaN(s.rating) && s.moves.length) pgs[k].push(s); });
}

// 1. How well each version separates ratings at the low end, and for individual players.
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const rms = (xs: number[]) => Math.sqrt(mean(xs.map((x) => x * x)));
console.log('1. Middlegame loss by rating, three ways (bins: mean loss, player-games):');
for (const k of ['all', 'balanced', 'score'] as Variant[]) {
  const bins = new Map<number, { n: number; l: number }>();
  for (const g of pgs[k]) { const b = Math.min(2400, Math.max(800, Math.round(g.rating / 200) * 200)); const x = bins.get(b) ?? { n: 0, l: 0 }; x.n += g.moves.length; x.l += g.moves.reduce((a, m) => a + m.loss, 0); bins.set(b, x); }
  const f = fitCurve(pgs[k], 1);
  // Separation: how many standard errors of a 150-move mean one 200-point step at the low end is worth.
  const sdMove = Math.sqrt(mean(pgs[k].flatMap((g) => g.moves.map((m) => m.loss ** 2))) - mean(pgs[k].flatMap((g) => g.moves.map((m) => m.loss))) ** 2);
  const sep = (r: number) => ((f.loss(r) - f.loss(r + 200)) / (sdMove / Math.sqrt(150))).toFixed(1);
  console.log(`  ${k.padEnd(9)} ${[...bins.entries()].sort((a, b) => a[0] - b[0]).map(([b, x]) => `${b}: ${(x.l / x.n).toFixed(2)}`).join('  ')}`);
  console.log(`  ${''.padEnd(9)} a 200-point step is worth, in SEs of a 150-move mean: from 900 ${sep(900)}, 1100 ${sep(1100)}, 1500 ${sep(1500)}, 1900 ${sep(1900)}; moves kept ${pgs[k].reduce((a, g) => a + g.moves.length, 0)}`);
  // Individuals, split-half by player.
  const byPlayer = new Map<string, PlayerGame[]>();
  for (const g of pgs[k]) byPlayer.set(g.player, [...(byPlayer.get(g.player) ?? []), g]);
  const half = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 3) % 2;
  const errs: { r: number; e: number }[] = [];
  for (const h of [0, 1]) {
    const fh = fitCurve(pgs[k].filter((g) => half(g.player) !== h), 1);
    for (const [name, gs] of byPlayer) { if (half(name) !== h) continue; const ms = gs.flatMap((g) => g.moves.map((m) => m.loss)); if (ms.length >= 120) errs.push({ r: gs[0]!.rating, e: fh.inv(mean(ms)) - gs[0]!.rating }); }
  }
  const lo = errs.filter((x) => x.r < 1300), hi = errs.filter((x) => x.r >= 1300);
  console.log(`  ${''.padEnd(9)} players with 120+ moves: under 1300 (${lo.length}) mean error ${Math.round(mean(lo.map((x) => x.e)))}, RMS ${Math.round(rms(lo.map((x) => x.e)))}; 1300+ (${hi.length}) mean error ${Math.round(mean(hi.map((x) => x.e)))}, RMS ${Math.round(rms(hi.map((x) => x.e)))}`);
}

// 2. Countries: each country's players against the curve (all phases' middlegame), in rating points.
const listed = ratingList();
const f = fitCurve(pgs.all, 1);
const slope = (Math.log(f.loss(1650)) - Math.log(f.loss(1750))) / 100;
const by = new Map<string, { obs: number; exp: number; players: Set<string>; pg: PlayerGame[] }>();
for (const g of pgs.all) {
  const c = listed(g.player)?.country ?? '?';
  const x = by.get(c) ?? { obs: 0, exp: 0, players: new Set(), pg: [] };
  for (const m of g.moves) { x.obs += m.loss; x.exp += f.loss(g.rating); }
  x.players.add(g.player); x.pg.push(g); by.set(c, x);
}
let seed = 9;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
console.log('\n2. Countries with 15+ rated players, and Britain: middlegame against the curve, in rating points (positive: they play below their rating)');
for (const [c, x] of [...by.entries()].filter(([c, x]) => x.players.size >= 15 || c === 'GBR').sort((a, b) => b[1].players.size - a[1].players.size)) {
  // Resample players for an interval.
  const ps = [...x.players];
  const boot = Array.from({ length: 200 }, () => { let o = 0, e = 0; for (let i = 0; i < ps.length; i++) { const p = ps[Math.floor(rnd() * ps.length)]!; for (const g of x.pg) if (g.player === p) for (const m of g.moves) { o += m.loss; e += f.loss(g.rating); } } return Math.log(o / e) / slope; }).sort((a, b) => a - b);
  console.log(`  ${c}: ${ps.length} players, ${x.pg.length} player-games: ${Math.round(Math.log(x.obs / x.exp) / slope)} [${Math.round(boot[10]!)}, ${Math.round(boot[189]!)}]${c === 'GBR' ? ` (${ps.map((p) => `${p} ${listed(p)?.rating}`).join(', ')})` : ''}`);
}

// 3. The guess-the-move pool: how clear is the answer?
const { positions } = JSON.parse(readFileSync('data/practice/judgment.json', 'utf8')) as { positions: { values: Record<string, number> }[] };
const gaps = positions.map((p) => { const vs = Object.values(p.values).sort((a, b) => b - a); return { gap: vs[0]! - vs[1]!, near: vs.filter((x) => vs[0]! - x <= 2).length / vs.length, n: vs.length }; });
const share = (f: (g: (typeof gaps)[number]) => boolean) => `${Math.round((100 * gaps.filter(f).length) / gaps.length)}%`;
console.log(`\n3. Pool of ${positions.length}: best move clear by 3+ discs in ${share((g) => g.gap >= 3)}; second best within 1 disc in ${share((g) => g.gap <= 1)}; half or more of the moves within 2 discs of best in ${share((g) => g.near >= 0.5)}`);
