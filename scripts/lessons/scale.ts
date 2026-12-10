// The WOF scale, refitted on every rated player of the labelled games (rated.ts), not 5 same-band samples. For
// each phase: discs lost per move against WOF rating, as a smooth curve; how much it drifts with the game's year
// (ratings are a 2026 snapshot); and whether a player's own moves predict their rating (a learner's case).
// Usage: npx tsx scripts/lessons/scale.ts   (OUT=file.json writes the fitted curves)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { count, initialPosition, isLegal, legalMoves, pass, play } from '../../src/core/board.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import { ratedOrder } from './rated.ts';
import { D } from './wthor.ts';

const PHASES = ['opening (first 8 moves each)', 'middlegame', 'last 14 empties', 'all moves'] as const;
export const PHASE_KEYS = ['opening', 'middlegame', 'endgame', 'all'] as const;
const inPhase = (m: Mv, ph: number) => ph === 3 || m.ph === ph;
type Mv = { loss: number; ph: number; best: number }; // best: the position's value for the mover, in discs
export type PlayerGame = { player: string; rating: number; year: number; game: string; moves: Mv[] };

export function playerGames(): PlayerGame[] {
  const values = new Map<string, Record<string, Record<string, number>>>();
  for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
    for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); values.set(r.key, r.v); }
  const out: PlayerGame[] = [];
  for (const g of ratedOrder()) {
    const v = values.get(g.key);
    if (!v) continue;
    const sides: PlayerGame[] = [0, 1].map((s) => ({ player: g.players[s]!, rating: g.ratings[s] ?? NaN, year: Number(g.year), game: g.key, moves: [] }));
    let p = initialPosition(), ply = 0;
    for (const m of g.moves) {
      if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
      const vals = v[toEngineBoard(p)];
      if (vals && legalMoves(p).length > 1 && vals[squareName(m)] !== undefined) {
        const e = count(p.cells).empty;
        const best = Math.max(...Object.values(vals));
        sides[p.toMove === 1 ? 0 : 1]!.moves.push({ loss: best - vals[squareName(m)]!, ph: ply < 16 ? 0 : e <= 14 ? 2 : 1, best });
      }
      p = play(p, m); ply++;
    }
    for (const s of sides) if (!Number.isNaN(s.rating) && s.moves.length) out.push(s);
  }
  return out;
}

/** Weighted least squares of y on [1, x, x²]. */
function quadFit(xs: number[], ys: number[], ws: number[]): [number, number, number] {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
  xs.forEach((x, i) => { const f = [1, x, x * x]; for (let r = 0; r < 3; r++) { b[r]! += ws[i]! * f[r]! * ys[i]!; for (let c = 0; c < 3; c++) A[r]![c]! += ws[i]! * f[r]! * f[c]!; } });
  // Gaussian elimination.
  for (let i = 0; i < 3; i++) { for (let j = i + 1; j < 3; j++) { const k = A[j]![i]! / A[i]![i]!; for (let c = i; c < 3; c++) A[j]![c]! -= k * A[i]![c]!; b[j]! -= k * b[i]!; } }
  const z = [0, 0, 0];
  for (let i = 2; i >= 0; i--) { let s = b[i]!; for (let c = i + 1; c < 3; c++) s -= A[i]![c]! * z[c]!; z[i] = s / A[i]![i]!; }
  return z as [number, number, number];
}
/**
 * Discs lost per move as a function of rating: exp of a quadratic in x = (rating − 1700)/1000. Fitted as a
 * log-link GLM on each player-game's total loss with its move count as exposure (IRLS), so the curve is of mean
 * loss, not of a geometric mean that per-game logs would give.
 */
export function fitCurve(pgs: PlayerGame[], ph: number) {
  const xs: number[] = [], ys: number[] = [], ns: number[] = [];
  for (const g of pgs) { const ms = g.moves.filter((m) => inPhase(m, ph)); if (!ms.length) continue; xs.push((g.rating - 1700) / 1000); ys.push(ms.reduce((a, m) => a + m.loss, 0)); ns.push(ms.length); }
  let beta: [number, number, number] = [Math.log(ys.reduce((a, b) => a + b, 0) / ns.reduce((a, b) => a + b, 0)), 0, 0];
  for (let it = 0; it < 30; it++) {
    const zs: number[] = [], ws: number[] = [];
    xs.forEach((x, i) => { const eta = beta[0] + beta[1] * x + beta[2] * x * x, mu = ns[i]! * Math.exp(eta); zs.push(eta + (ys[i]! - mu) / mu); ws.push(mu); });
    beta = quadFit(xs, zs, ws);
  }
  const [a, b, c] = beta;
  const loss = (r: number) => Math.exp(a + b * ((r - 1700) / 1000) + c * ((r - 1700) / 1000) ** 2);
  /** The rating whose players lose `l` a move (bisection; the curve falls over the ratings it was fitted on). */
  const inv = (l: number) => { let lo = 300, hi = 3000; for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (loss(mid) > l) lo = mid; else hi = mid; } return (lo + hi) / 2; };
  return { a, b, c, loss, inv };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const pgs = playerGames();
  const games = new Set(pgs.map((g) => g.game)).size, players = new Set(pgs.map((g) => g.player));
  const ratings = pgs.map((g) => g.rating).sort((a, b) => a - b);
  console.log(`${games} games, ${pgs.length} rated player-games, ${players.size} players; ratings ${ratings[0]}–${ratings.at(-1)}.`);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const rms = (xs: number[]) => Math.sqrt(mean(xs.map((x) => x * x)));
  const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.floor(p * (xs.length - 1))]!;
  let seed = 5;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const byPlayer = new Map<string, PlayerGame[]>();
  for (const g of pgs) byPlayer.set(g.player, [...(byPlayer.get(g.player) ?? []), g]);
  const names = [...byPlayer.keys()];
  // Resampling players, not games: a player's games aren't independent.
  const boots = Array.from({ length: 200 }, () => Array.from({ length: names.length }, () => byPlayer.get(names[Math.floor(rnd() * names.length)]!)!).flat());
  const AT = [900, 1100, 1300, 1500, 1700, 1900, 2100, 2300, 2500];
  // The ratings the curves are fitted on: 2nd to 98th percentile of player-games; outside, they extrapolate.
  const range = { low: Math.round(q(ratings, 0.02) / 10) * 10, high: Math.round(q(ratings, 0.98) / 10) * 10 };
  const exported: Record<string, unknown> = {};
  for (const [ph, name] of PHASES.entries()) {
    console.log(`\n${name}: discs lost per move`);
    const bins = new Map<number, { n: number; loss: number; games: number }>();
    for (const g of pgs) { const ms = g.moves.filter((m) => inPhase(m, ph)); const k = Math.min(2500, Math.max(800, Math.round(g.rating / 100) * 100)); const b = bins.get(k) ?? { n: 0, loss: 0, games: 0 }; b.n += ms.length; b.loss += ms.reduce((a, m) => a + m.loss, 0); b.games++; bins.set(k, b); }
    console.log('  observed, by 100-point bin (player-games): ' + [...bins.entries()].sort((a, b) => a[0] - b[0]).map(([k, b]) => `${k}: ${(b.loss / b.n).toFixed(2)} (${b.games})`).join(', '));
    const f = fitCurve(pgs, ph);
    const bs = boots.map((s) => fitCurve(s, ph));
    console.log('  fitted, with a 90% band from resampling players: ' + AT.map((r) => `${r}: ${f.loss(r).toFixed(2)} [${q(bs.map((x) => x.loss(r)), 0.05).toFixed(2)}–${q(bs.map((x) => x.loss(r)), 0.95).toFixed(2)}]`).join(', '));
    // The scale's own uncertainty, in rating points: where would each bootstrap curve put a given loss?
    const scaleSd = AT.map((r) => Math.sqrt(mean(bs.map((x) => (x.inv(f.loss(r)) - r) ** 2))));
    console.log(`  the scale's own uncertainty (SD, rating points) at ${AT.join('/')}: ${scaleSd.map(Math.round).join('/')}`);
    exported[PHASE_KEYS[ph]!] = { a: +f.a.toFixed(4), b: +f.b.toFixed(4), c: +f.c.toFixed(4), scaleSd: AT.map((r, i) => [r, Math.round(scaleSd[i]!)]) };
  }

  // Ratings are a 2026 snapshot: a player who improved since an older game is over-rated for it. Each year's loss
  // against the curve, in rating points (positive: that year's players played below their 2026 rating).
  {
    const f = fitCurve(pgs, 1);
    const slope = (Math.log(f.loss(1650)) - Math.log(f.loss(1750))) / 100;
    console.log('\nDrift by year (middlegame), in rating points:');
    for (const y of [...new Set(pgs.map((g) => g.year))].sort()) {
      const gs = pgs.filter((g) => g.year === y);
      let obs = 0, exp = 0;
      for (const g of gs) for (const m of g.moves) if (m.ph === 1) { obs += m.loss; exp += f.loss(g.rating); }
      const rs = boots.slice(0, 100).map((b) => { let o = 0, e = 0; for (const g of b) if (g.year === y) for (const m of g.moves) if (m.ph === 1) { o += m.loss; e += f.loss(g.rating); } return Math.log(o / e) / slope; });
      console.log(`  ${y}: ${gs.length} player-games, ${Math.round(Math.log(obs / exp) / slope)} [${Math.round(q(rs, 0.05))}, ${Math.round(q(rs, 0.95))}]`);
    }
  }

  // A learner's case: how well do a player's own moves predict their rating? Curves are fitted on half the players
  // and tested on the other half, both ways.
  const person: Record<string, number> = {};
  // Below this rating, a phase's loss hardly separates levels (the curve flattens, and players there are estimated
  // far too high): the app shows "below" it rather than a number.
  const FLOOR = 1300;
  for (const ph of [1, 3]) {
    const half = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 3) % 2;
    type Row = { rating: number; n: number; estAll: number; seAll: number; samples: { est: number; se: number }[] };
    const rows: Row[] = [];
    const K = 150; // the same for both, so they compare
    for (const h of [0, 1]) {
      const f = fitCurve(pgs.filter((g) => half(g.player) !== h), ph);
      // Standard error of a mean loss, in rating points (delta method through the curve).
      const se = (m: number, sd: number, n: number) => Math.abs(f.inv(Math.max(0.05, m - sd / Math.sqrt(n))) - f.inv(m + sd / Math.sqrt(n))) / 2;
      for (const [name, gs] of byPlayer) {
        if (half(name) !== h) continue;
        const ms = gs.flatMap((g) => g.moves.filter((m) => inPhase(m, ph)).map((m) => m.loss));
        if (ms.length < K) continue;
        const sdOf = (xs: number[]) => { const m = mean(xs); return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1)); };
        const samples = Array.from({ length: 20 }, () => { const pick = Array.from({ length: K }, () => ms[Math.floor(rnd() * ms.length)]!); return { est: f.inv(mean(pick)), se: se(mean(pick), sdOf(pick), K) }; });
        rows.push({ rating: gs[0]!.rating, n: ms.length, estAll: f.inv(mean(ms)), seAll: se(mean(ms), sdOf(ms), ms.length), samples });
      }
    }
    if (!rows.length) continue;
    // Person-level spread: the error from all of a player's moves, less what their positions' sampling explains.
    // The app gives a number only for estimates at the floor or above, so that is where it's measured: how far
    // ratings spread around an estimate the app would show, whatever the rating.
    const spreadOf = (rs: Row[]) => Math.sqrt(Math.max(0, mean(rs.map((r) => (r.estAll - r.rating) ** 2)) - mean(rs.map((r) => r.seAll ** 2))));
    const working = rows.filter((r) => r.estAll >= FLOOR);
    const spread = spreadOf(working);
    const all = rows.flatMap((r) => r.samples.filter((s) => s.est >= FLOOR).map((s) => ({ ...s, rating: r.rating })));
    const cover = (w: (s: { se: number }) => number) => mean(all.map((s) => (Math.abs(s.est - s.rating) <= 1.645 * w(s) ? 1 : 0)));
    const corr = (() => { const xs = rows.map((r) => r.estAll), ys = rows.map((r) => r.rating), mx = mean(xs), my = mean(ys); return xs.reduce((a, x, i) => a + (x - mx) * (ys[i]! - my), 0) / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0)); })();
    console.log(`\n${PHASES[ph]}: players with ${K}+ moves: ${rows.length} (median ${q(rows.map((r) => r.n), 0.5)} moves)`);
    console.log(`  rating from all their moves: RMS error ${Math.round(rms(rows.map((r) => r.estAll - r.rating)))}; correlation ${corr.toFixed(2)}; person-level spread (SD) ${Math.round(spreadOf(rows))} for all, ${Math.round(spread)} for the ${working.length} estimated at ${FLOOR}+`);
    console.log(`  estimates of ${FLOOR}+ from ${K} random moves (${all.length} of ${rows.length * 20}): RMS error ${Math.round(rms(all.map((s) => s.est - s.rating)))}, 90% within ±${Math.round(q(all.map((s) => Math.abs(s.est - s.rating)), 0.9))}`);
    console.log(`  of those, a 90% range from the positions alone covers the rating ${Math.round(100 * cover((s) => s.se))}%; with the person-level spread added, ${Math.round(100 * cover((s) => Math.sqrt(s.se ** 2 + spread ** 2)))}%`);
    const shown = (r: Row) => Math.max(FLOOR, r.estAll); // "below the floor" read as the floor
    for (const [a, b] of [[0, 1300], [1300, 1600], [1600, 1900], [1900, 2200], [2200, 9999]] as const) {
      const rs = rows.filter((r) => r.rating >= a && r.rating < b);
      if (rs.length) console.log(`  rated ${a}–${b === 9999 ? '' : b - 1}: ${rs.length} players, ${rs.filter((r) => r.estAll < FLOOR).length} shown "below ${FLOOR}"; error (shown − rating) mean ${Math.round(mean(rs.map((r) => shown(r) - r.rating)))}, RMS ${Math.round(rms(rs.map((r) => shown(r) - r.rating)))}`);
    }
    person[PHASE_KEYS[ph]!] = Math.round(spread);
  }

  if (process.env.EXPORT) {
    const about = `Discs lost per move against WOF rating (30 Nov 2026 list), fitted by scripts/lessons/scale.ts on ${games} WTHOR games of 2022–2025 (${pgs.length} rated player-games, ${players.size} players; engine level 16, exact in the last 16 empties): loss = exp(a + b·x + c·x²), x = (rating − 1700)/1000, fitted for ratings ${range.low}–${range.high}. floor: below it, loss hardly separates levels (players there are estimated far too high), so the app shows "below" it. scaleSd: the curve's own uncertainty at a rating, in rating points (SD, from resampling players). personSd: how far ratings spread around what all a player's moves in that phase predict (for estimates at the floor or above).`;
    const phases = Object.fromEntries(Object.entries(exported).map(([k, v]) => [k, { ...(v as object), personSd: person[k] ?? null }]));
    const json = (x: unknown) => JSON.stringify(x).replace(/,"/g, ', "').replace(/":/g, '": ');
    writeFileSync(process.env.EXPORT, `// Generated by scripts/lessons/scale.ts (EXPORT=…): do not edit.\nexport const WOF_SCALE = {\n  about: ${JSON.stringify(about)},\n  range: ${json(range)},\n  floor: ${FLOOR},\n  phases: {\n${Object.entries(phases).map(([k, v]) => `    ${k}: ${json(v)},`).join('\n')}\n  },\n} as const;\n`);
    console.log(`\n→ ${process.env.EXPORT}`);
  }
}
