// Can a position test measure strength? A one-number model of move choice: a player picks move m with probability
// ∝ exp(β · value(m)), values from the engine. Fitted per WOF band and phase on WTHOR games (humans.ts's sample,
// cached values), it is checked on held-out games: are its probabilities calibrated, does β rise with rating, does
// a β fitted on one game track the player's rating better than discs lost per move, and how many positions does a
// test need. Usage: npx tsx scripts/lessons/choice.ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { count, initialPosition, isLegal, legalMoves, pass, play } from '../../src/core/board.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import { BANDS, D, label, loadGames } from './wthor.ts';

const cache: Record<string, Record<string, number>> = JSON.parse(readFileSync(path.join(D, 'analysis-cache.json'), 'utf8'));
const { games } = loadGames(50, ['2022', '2023', '2024', '2025']);
const PH = ['opening (first 8 moves)', 'middlegame', 'last 14 empties'];
// TF: how a move's loss enters the choice model. lin: −loss; sqrt: −√loss; log: −4·ln(1 + loss/4) (big mistakes
// count less than in proportion, which lets one β cover careful moves and blunders).
const TF = process.env.TF ?? 'lin';
const tf = (v: number) => (TF === 'sqrt' ? -Math.sqrt(-v) : TF === 'log' ? -4 * Math.log(1 - v / 4) : v);
const untf = (u: number) => (TF === 'sqrt' ? -(u * u) : TF === 'log' ? -4 * (Math.exp(-u / 4) - 1) : u);

// One observation: the values of the legal moves (relative to the best, so ≤ 0) and which one was played.
type Obs = { empties: number; raw: number[]; vals: number[]; chosen: number; band: number; rating: number; game: number; side: number; ph: number };
const obs: Obs[] = [];
for (const [gi, g] of games.entries()) {
  let p = initialPosition();
  let ply = 0;
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const v = cache[toEngineBoard(p)];
    const legal = legalMoves(p);
    if (v && legal.length > 1) {
      const raw = legal.map((x) => v[squareName(x)] ?? -64), top = Math.max(...raw);
      const e = count(p.cells).empty;
      obs.push({ empties: e, raw: raw.map((x) => x - top), vals: raw.map((x) => tf(x - top)), chosen: legal.indexOf(m), band: g.band, rating: g.ratings[p.toMove === 1 ? 0 : 1], game: gi, side: p.toMove, ph: ply < 16 ? 0 : e <= 14 ? 2 : 1 });
    }
    p = play(p, m); ply++;
  }
}

const probs = (vals: number[], b: number) => { const w = vals.map((x) => Math.exp(b * x)); const s = w.reduce((a, c) => a + c, 0); return w.map((x) => x / s); };
/** Log-likelihood and its first two derivatives in β. */
function ll(os: Obs[], b: number) {
  let l = 0, d1 = 0, d2 = 0;
  for (const o of os) {
    const p = probs(o.vals, b);
    const mean = p.reduce((a, pi, i) => a + pi * o.vals[i]!, 0), sq = p.reduce((a, pi, i) => a + pi * o.vals[i]! ** 2, 0);
    l += b * o.vals[o.chosen]! - Math.log(o.vals.reduce((a, x) => a + Math.exp(b * x), 0));
    d1 += o.vals[o.chosen]! - mean;
    d2 -= sq - mean * mean; // minus the variance: the Fisher information is its negative
  }
  return { l, d1, d2 };
}
/** Maximum-likelihood β (Newton, kept in [0.001, 20]) and its standard error. */
function fitBeta(os: Obs[]): { b: number; se: number } {
  let b = 0.3;
  for (let i = 0; i < 60; i++) { const { d1, d2 } = ll(os, b); if (d2 === 0) break; b = Math.min(20, Math.max(0.001, b - d1 / d2)); }
  const { d2 } = ll(os, b);
  return { b, se: 1 / Math.sqrt(Math.max(1e-9, -d2)) };
}
const expLoss = (o: Obs, b: number) => -probs(o.vals, b).reduce((a, pi, i) => a + pi * untf(o.vals[i]!), 0);
const lossOf = (o: Obs) => -untf(o.vals[o.chosen]!);
const countEmpty = (o: Obs) => o.empties;
const mean = (xs: number[]) => xs.reduce((a, c) => a + c, 0) / xs.length;
const fit = obs.filter((o) => o.game % 2 === 0), held = obs.filter((o) => o.game % 2 === 1);

// 1. β per band and phase, fitted on even games; predicted vs actual loss on odd games.
console.log('1. β per band and phase (fitted on even-numbered games); held-out discs lost per move, predicted / actual.');
console.log(`${''.padEnd(26)}${BANDS.map((_, b) => label(b).padStart(22)).join('')}`);
const beta: number[][] = PH.map(() => []);
for (const [ph, name] of PH.entries()) {
  const cells = BANDS.map((_, b) => {
    const f = fitBeta(fit.filter((o) => o.band === b && o.ph === ph));
    beta[ph]![b] = f.b;
    const h = held.filter((o) => o.band === b && o.ph === ph);
    return `β ${f.b.toFixed(2)}±${f.se.toFixed(2)} ${mean(h.map((o) => expLoss(o, f.b))).toFixed(2)}/${mean(h.map(lossOf)).toFixed(2)}`.padStart(22);
  });
  console.log(name.padEnd(26) + cells.join(''));
}

{
  let L = 0;
  for (const o of held) L += Math.log(probs(o.vals, beta[o.ph]![o.band]!)[o.chosen]!);
  console.log(`\nHeld-out log-likelihood per move (${TF}): ${(L / held.length).toFixed(4)}`);
}
// 2. Calibration on held-out games: the model's probability for the move actually played, binned.
console.log('\n2. Calibration (held-out games, each band\'s own β): predicted chance of playing the best move vs how often it was.');
{
  const bins = Array.from({ length: 5 }, () => ({ n: 0, p: 0, hit: 0 }));
  for (const o of held) {
    const p = probs(o.vals, beta[o.ph]![o.band]!);
    const best = o.vals.indexOf(0), pb = p[best]!;
    const bin = bins[Math.min(4, Math.floor(pb * 5))]!;
    bin.n++; bin.p += pb; bin.hit += o.chosen === best || o.vals[o.chosen] === 0 ? 1 : 0;
  }
  for (const [i, b] of bins.entries()) if (b.n) console.log(`  predicted ${(i * 20).toString().padStart(2)}–${(i + 1) * 20}%: ${b.n} positions, predicted ${(100 * b.p / b.n).toFixed(0)}%, played ${(100 * b.hit / b.n).toFixed(0)}%`);
}

// 3. One game per player: does β (all phases, scaled to the middlegame) or loss per move track the rating?
// Each phase has its own β scale, so a player's game is scored by the middlegame-equivalent: we fit one factor k
// with β_phase = k · β_phase(reference band 1800–2099).
console.log('\n3. One game at a time: correlation with the player\'s WOF rating (all 250 games, both players).');
{
  const ref = 3;
  const per: { rating: number; k: number; loss: number; n: number }[] = [];
  for (const gi of new Set(obs.map((o) => o.game)))
    for (const side of [1, 2]) {
      const os = obs.filter((o) => o.game === gi && o.side === side);
      if (os.length < 15) continue;
      // Rescale each observation so one parameter covers all phases: value × β_ref(phase).
      const scaled = os.map((o) => ({ ...o, vals: o.vals.map((x) => x * beta[o.ph]![ref]!) }));
      per.push({ rating: os[0]!.rating, k: fitBeta(scaled).b, loss: mean(os.map(lossOf)), n: os.length });
    }
  const corr = (xs: number[], ys: number[]) => { const mx = mean(xs), my = mean(ys); const c = xs.reduce((a, x, i) => a + (x - mx) * (ys[i]! - my), 0); return c / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0)); };
  const rank = (xs: number[]) => { const o = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]); const r = new Array(xs.length); o.forEach(([, i], k) => (r[i] = k)); return r as number[]; };
  const R = per.map((x) => x.rating);
  console.log(`  ${per.length} player-games of 15+ moves (mean ${Math.round(mean(per.map((x) => x.n)))} moves).`);
  console.log(`  rating vs β (log):          Pearson ${corr(R, per.map((x) => Math.log(x.k))).toFixed(2)}, Spearman ${corr(rank(R), rank(per.map((x) => x.k))).toFixed(2)}`);
  console.log(`  rating vs discs lost/move:  Pearson ${corr(R, per.map((x) => -x.loss)).toFixed(2)}, Spearman ${corr(rank(R), rank(per.map((x) => -x.loss))).toFixed(2)}`);
  // Rating from log β by least squares, and its error for one game.
  const X = per.map((x) => Math.log(x.k)), mx = mean(X), my = mean(R);
  const slope = X.reduce((a, x, i) => a + (x - mx) * (R[i]! - my), 0) / X.reduce((a, x) => a + (x - mx) ** 2, 0);
  const resid = Math.sqrt(mean(X.map((x, i) => (R[i]! - (my + slope * (x - mx))) ** 2)));
  console.log(`  rating ≈ ${Math.round(my)} + ${Math.round(slope)} · (log k − ${mx.toFixed(2)}); one game predicts a rating to ±${Math.round(resid)} (RMS; that includes rating noise and good and bad days).`);
}

// 4. Test length: standard error of β, in rating points, for a test of N positions, random or most informative.
console.log('\n4. Positions needed: rating precision (±1 standard error) of a test of N middlegame positions.');
{
  const mids = held.filter((o) => o.ph === 1);
  const bands = [1, 3]; // test-takers at 1200–1499 and 1800–2099
  // Rating per unit of log β, from the bands' fitted middlegame β and mean ratings.
  const meanR = BANDS.map((_, b) => mean(obs.filter((o) => o.band === b).map((o) => o.rating)));
  const logb = BANDS.map((_, b) => Math.log(beta[1]![b]!));
  const slope = (meanR[4]! - meanR[0]!) / (logb[4]! - logb[0]!);
  const info = (o: Obs, b: number) => { const p = probs(o.vals, b); const m = p.reduce((a, pi, i) => a + pi * o.vals[i]!, 0); return p.reduce((a, pi, i) => a + pi * (o.vals[i]! - m) ** 2, 0); };
  for (const b of bands) {
    const B = beta[1]![b]!;
    const infos = mids.map((o) => info(o, B));
    const avgRandom = mean(infos), top = [...infos].sort((x, y) => y - x), avgBest = mean(top.slice(0, Math.floor(top.length / 5)));
    const line = (avgI: number) => [20, 40, 80, 160].map((n) => { const seLog = 1 / (B * Math.sqrt(n * avgI)); return `${n}: ±${Math.round(slope * seLog)}`; }).join('  ');
    console.log(`  a ${label(b)} player (β ${B.toFixed(2)}), random positions:          ${line(avgRandom)}`);
    console.log(`  a ${label(b)} player, the most informative fifth of positions:  ${line(avgBest)}`);
  }
}

// 5. Are positions from weaker players' games harder? A softmax bot (the coach's rule, temperature T) has the same
// skill everywhere, so its expected loss on each band's positions measures their difficulty.
console.log('\n5. Difficulty of each band\'s positions: expected discs lost per move by a fixed softmax bot (temperature T).');
for (const [ph, name] of PH.entries())
  for (const T of [8, 3, 1]) {
    const cells = BANDS.map((_, b) => {
      const os = obs.filter((o) => o.band === b && o.ph === ph);
      return mean(os.map((o) => { const w = o.raw.map((x) => Math.exp(x / T)), s = w.reduce((a, c) => a + c, 0); return -o.raw.reduce((a, x, i) => a + (w[i]! / s) * x, 0); })).toFixed(2).padStart(8);
    });
    console.log(`  ${name.padEnd(24)} T=${String(T).padEnd(3)}${cells.join('')}`);
  }

// 6. Scoring rules for a test of N positions. Synthetic test-takers: N positions drawn from the held-out games of
// one band, with the moves those players chose. Each rule's band averages on the fitting games give its scale to
// WOF; the error is the estimate's distance from the band's mean rating, from positions alone.
console.log('\n6. Scoring rules: RMS error in WOF points of a test of N positions (synthetic takers from held-out games).');
{
  type Rule = { name: string; stat: (os: Obs[]) => number };
  const rules: Rule[] = [
    { name: 'discs lost per move', stat: (os) => mean(os.map((o) => -o.raw[o.chosen]!)) },
    { name: 'discs lost, capped at 10', stat: (os) => mean(os.map((o) => Math.min(10, -o.raw[o.chosen]!))) },
    { name: 'log of 1 + loss/4', stat: (os) => mean(os.map((o) => Math.log(1 - o.raw[o.chosen]! / 4))) },
    { name: 'share of moves losing ≤2', stat: (os) => -mean(os.map((o) => (-o.raw[o.chosen]! <= 2 ? 1 : 0))) },
    { name: 'β (choice model)', stat: (os) => -Math.log(fitBeta(os.map((o) => ({ ...o, vals: o.raw }))).b) },
  ];
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const R = BANDS.map((_, b) => mean(fit.filter((o) => o.band === b).map((o) => o.rating)));
  const Rh = BANDS.map((_, b) => mean(held.filter((o) => o.band === b).map((o) => o.rating)));
  // Discrimination from engine values alone: how much more a softmax bot at temperature 5 (about WOF 1550) loses
  // than one at 3 (about 2090). Positions where the two differ most separate players of those strengths.
  const botLoss = (o: Obs, T: number) => { const w = o.raw.map((x) => Math.exp(x / T)), s = w.reduce((a, c) => a + c, 0); return -o.raw.reduce((a, x, i) => a + (w[i]! / s) * x, 0); };
  const disc = (o: Obs) => botLoss(o, 5) - botLoss(o, 3);
  const SEL = Number(process.env.SEL ?? 1); // keep this share of positions, the most discriminating
  const keep = (os: Obs[]) => { if (SEL >= 1) return os; const d = os.map(disc).sort((a, c) => c - a); const cut = d[Math.floor(d.length * SEL)]!; return os.filter((o) => disc(o) > cut); };
  console.log(`  ${SEL < 1 ? `most discriminating ${Math.round(SEL * 100)}% of positions` : 'all positions'}; held-out band ratings ${Rh.map(Math.round).join(', ')} vs fitting ${R.map(Math.round).join(', ')}`);
  for (const [ph, name] of PH.entries()) {
    console.log(`  ${name}`);
    for (const rule of rules) {
      // Scale: points (stat, rating) per band, sorted by stat; linear between them, extended from the end segments.
      const pts = BANDS.map((_, b) => ({ x: rule.stat(keep(fit.filter((o) => o.band === b && o.ph === ph))), y: R[b]! })).sort((a, c) => c.x - a.x);
      const toWof = (x: number) => {
        let i = pts.findIndex((p, k) => k < pts.length - 1 && x >= pts[k + 1]!.x);
        if (i < 0) i = x > pts[0]!.x ? 0 : pts.length - 2;
        const a = pts[i]!, c = pts[i + 1]!;
        return Math.max(500, Math.min(2900, a.y + ((x - a.x) * (c.y - a.y)) / (c.x - a.x)));
      };
      const cells: string[] = [];
      for (const N of [20, 40, 80]) {
        const errs: number[] = [];
        for (const b of [1, 2, 3]) {
          const pool = keep(held.filter((o) => o.band === b && o.ph === ph));
          for (let k = 0; k < 400; k++) errs.push(toWof(rule.stat(Array.from({ length: N }, () => pool[Math.floor(rnd() * pool.length)]!))) - Rh[b]!);
        }
        cells.push(`N=${N}: ±${Math.round(Math.sqrt(mean(errs.map((e) => e * e))))} (bias ${Math.round(mean(errs))})`.padEnd(24));
      }
      console.log(`    ${rule.name.padEnd(28)}${cells.join('')}`);
    }
  }
}

// 7. Bot equating. Each band's middlegame is matched to a softmax bot temperature T_b (equal mean loss on the
// band's own positions). If humans and the bot find the same positions hard, the bot at T_b also matches the band
// on any subset of positions, so a learner can be scored on easy or hard items alike. Subsets by engine values only.
console.log('\n7. Bot equating on subsets of middlegame positions: the band\'s loss / the matched bot\'s expected loss.');
{
  const botLoss = (o: Obs, T: number) => { const w = o.raw.map((x) => Math.exp(x / T)), s = w.reduce((a, c) => a + c, 0); return -o.raw.reduce((a, x, i) => a + (w[i]! / s) * x, 0); };
  const human = (os: Obs[]) => mean(os.map((o) => -o.raw[o.chosen]!));
  const solveT = (os: Obs[], target: number) => { let lo = 0.05, hi = 100; for (let i = 0; i < 60; i++) { const m = Math.sqrt(lo * hi); if (mean(os.map((o) => botLoss(o, m))) > target) hi = m; else lo = m; } return Math.sqrt(lo * hi); };
  const second = (o: Obs) => [...o.raw].sort((a, c) => c - a)[1] ?? -64;
  const subsets: [string, (o: Obs) => boolean][] = [
    ['all', () => true],
    ['few moves (≤7)', (o) => o.raw.length <= 7],
    ['many moves (≥12)', (o) => o.raw.length >= 12],
    ['best stands out (next ≥6 worse)', (o) => second(o) <= -6],
    ['close call (next ≤2 worse)', (o) => second(o) >= -2],
    ['early middlegame (≥36 empties)', (o) => o.vals.length > 0 && countEmpty(o) >= 36],
    ['late middlegame (≤24 empties)', (o) => countEmpty(o) <= 24],
  ];
  const mids = obs.filter((o) => o.ph === 1);
  const T = BANDS.map((_, b) => solveT(mids.filter((o) => o.band === b), human(mids.filter((o) => o.band === b))));
  console.log(`  matched temperatures: ${T.map((t, b) => `${label(b)} ${t.toFixed(2)}`).join(', ')}`);
  for (const [name, f] of subsets) {
    const cells = BANDS.map((_, b) => { const os = mids.filter((o) => o.band === b && f(o)); return `${(human(os) / mean(os.map((o) => botLoss(o, T[b]!)))).toFixed(2)} (${os.length})`.padStart(12); });
    console.log(`  ${name.padEnd(34)}${cells.join('')}`);
  }
}
process.exit(0);
