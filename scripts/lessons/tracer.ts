// Spikes B3–B5 of docs/plans/11-shaping.md, on every middlegame and endgame position of the labelled rated games
// (rated.ts): can the explainer trace a player's mistakes to ideas (B3), what is each checkable idea of the books worth
// to players of each band (B4), and how many positions does each idea decide (B5)?
// Usage: npx tsx scripts/lessons/tracer.ts   (READING=n also revalues n mistakes per band at engine levels 1 and 3)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { EMPTY, count, initialPosition, isLegal, legalMoves, pass, play, type Position } from '../../src/core/board.ts';
import { C_CORNER, wipeoutReply } from '../../src/core/coach.ts';
import { isPerfectlyQuiet } from '../../src/core/concepts.ts';
import { edgeChange } from '../../src/core/edges.ts';
import { compareMoves } from '../../src/core/explain.ts';
import { openness } from '../../src/core/features.ts';
import { checklist, fewest, flipCount, givesNewCorner, oddRegionMoves, regionMoves, replies, riskyX } from '../../src/core/ideas.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS, cornerForcingMoves } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';
import { ratedOrder } from './rated.ts';
import { D } from './wthor.ts';

const MISTAKE = 2; // a mistake loses more than this: the app calls anything within 2 discs "close"
const BANDS = [[0, 1200], [1200, 1500], [1500, 1800], [1800, 2100], [2100, 9999]] as const;
const bandName = (i: number) => `${BANDS[i]![0]}–${BANDS[i]![1] === 9999 ? '' : BANDS[i]![1] - 1}`;
type Phase = 'mid' | 'end';

/** A checkable idea: the moves a player who follows it may play (null or every legal move: no opinion here). */
type Idea = { id: string; level: string; text: string; phase: Phase | 'both'; allowed: (p: Position, legal: number[]) => number[] | null };
const some = (xs: number[]) => (xs.length ? xs : null);
const IDEAS: Idea[] = [
  { id: 'take-corner', level: 'L1', text: 'Take an available corner', phase: 'both', allowed: (p, l) => some(l.filter((m) => CORNERS.includes(m))) },
  { id: 'no-corner-gift', level: 'L1', text: 'Don\'t give the opponent a new corner', phase: 'both', allowed: (p, l) => some(l.filter((m) => !givesNewCorner(p, m))) },
  { id: 'no-x', level: 'L1', text: 'No X-square next to an empty corner', phase: 'both', allowed: (p, l) => some(l.filter((m) => !riskyX(p, m))) },
  { id: 'no-c', level: 'L1', text: 'No C-square next to an empty corner', phase: 'both', allowed: (p, l) => some(l.filter((m) => !(m in C_CORNER && p.cells[C_CORNER[m]!] === EMPTY))) },
  { id: 'corner-in-2', level: 'L1', text: 'Play a move that forces a corner within 2 moves', phase: 'both', allowed: (p) => some(cornerForcingMoves(p, { inMoves: 2 })) },
  { id: 'wipeout-safe', level: 'L2', text: 'Don\'t allow a wipeout', phase: 'both', allowed: (p, l) => some(l.filter((m) => wipeoutReply(p, m) === undefined)) },
  { id: 'quiet', level: 'L2', text: 'Play the quietest move (lowest openness)', phase: 'both', allowed: (p, l) => fewest(l, (m) => openness(p, m)) },
  { id: 'quiet-1', level: 'L2', text: 'Play within 1 of the quietest', phase: 'both', allowed: (p, l) => { const q = Math.min(...l.map((m) => openness(p, m))); return l.filter((m) => openness(p, m) <= q + 1); } },
  { id: 'mobility', level: 'L2', text: 'Leave the opponent the fewest moves', phase: 'both', allowed: (p, l) => fewest(l, (m) => replies(p, m)) },
  { id: 'pqm', level: 'L2', text: 'Play a perfectly quiet move when there is one', phase: 'both', allowed: (p, l) => some(l.filter((m) => isPerfectlyQuiet(p, m))) },
  { id: 'fewest-flips', level: 'L2', text: 'Flip the fewest discs (evaporation as a rule)', phase: 'both', allowed: (p, l) => fewest(l, (m) => flipCount(p, m)) },
  { id: 'checklist', level: 'S1', text: 'The S1 checklist (no corner gifts or risky X, then quietest; fewest replies late)', phase: 'both', allowed: (p) => checklist(p).moves },
  { id: 'edge-safe', level: 'L4', text: 'No edge move whose structure is typically worth 4+ discs less', phase: 'both', allowed: (p, l) => some(l.filter((m) => { const c = edgeChange(p, m); return !c || c.change === null || c.change > -4; })) },
  { id: 'wedge', level: 'L4', text: 'Wedge into the opponent\'s edge when you can', phase: 'both', allowed: (p, l) => some(l.filter((m) => edgeChange(p, m)?.wedge === true)) },
  { id: 'parity', level: 'L7', text: 'Late: play into an odd region', phase: 'end', allowed: (p) => some(oddRegionMoves(p)) },
  { id: 'regions', level: 'L7', text: 'Late: fewest replies, parity breaking ties', phase: 'end', allowed: (p) => regionMoves(p) },
];
// The explainer's units (compareMoves), and the idea each one stands for.
const UNIT_IDEA: Record<string, string> = {
  wipeouts: 'wipeout-safe', corners: 'take-corner', 'x-squares': 'no-x', 'c-squares': 'no-c', 'threat-check': 'no-corner-gift',
  regions: 'parity', pqm: 'pqm', mobility: 'mobility', quiet: 'quiet-1', edges: 'edge-safe',
};

// Accumulators.
type IdeaAcc = { positions: number; applies: number; violated: number; violatedMistakes: number; savedRandom: number; savedBest: number };
const ideaAcc = () => ({ positions: 0, applies: 0, violated: 0, violatedMistakes: 0, savedRandom: 0, savedBest: 0 });
const acc = {
  positions: { mid: BANDS.map(() => 0), end: BANDS.map(() => 0) },
  mistakes: { mid: BANDS.map(() => ({ n: 0, discs: 0, traced: 0, tracedDiscs: 0 })), end: BANDS.map(() => ({ n: 0, discs: 0, traced: 0, tracedDiscs: 0 })) },
  // First-named unit of each mistake ('none' when nothing is named), and every named unit.
  first: { mid: BANDS.map(() => new Map<string, { n: number; discs: number }>()), end: BANDS.map(() => new Map<string, { n: number; discs: number }>()) },
  named: { mid: new Map<string, number>(), end: new Map<string, number>() },
  // B3-Q3: for each named unit, the share of the mistake's loss recovered by following its idea.
  recovered: new Map<string, { n: number; random: number; best: number; full: number }>(),
  ideas: Object.fromEntries(IDEAS.map((i) => [i.id, { mid: BANDS.map(ideaAcc), end: BANDS.map(ideaAcc) }])) as Record<string, Record<Phase, IdeaAcc[]>>,
  deciding: Object.fromEntries(IDEAS.map((i) => [i.id, { mid: new Set<string>(), end: new Set<string>() }])) as Record<string, Record<Phase, Set<string>>>,
  // Decoys: the idea's moves lose more than 2 on average, while some other move is within a disc of best.
  decoys: Object.fromEntries(IDEAS.map((i) => [i.id, { mid: new Set<string>(), end: new Set<string>() }])) as Record<string, Record<Phase, Set<string>>>,
};
type Mistake = { board: string; played: number; best: number; band: number; first: string; player: string; game: string };
// Every position an idea decides, with the player who met it: what getting those right is worth (B4), and whether
// players differ, stably, in how often they get them wrong (B3-Q5).
type Decided = { idea: string; phase: Phase; band: number; player: string; game: string; failed: boolean; gain: number };
const decided: Decided[] = [];
const mistakesMid: Mistake[] = [];

const values = new Map<string, Record<string, Record<string, number>>>();
for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); values.set(r.key, r.v); }

let games = 0;
for (const g of ratedOrder()) {
  const v = values.get(g.key);
  if (!v) continue;
  games++;
  let p = initialPosition(), ply = 0;
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const board = toEngineBoard(p), vals = v[board], legal = legalMoves(p), e = count(p.cells).empty;
    const r = g.ratings[p.toMove === 1 ? 0 : 1];
    if (vals && r !== null && ply >= 16 && legal.length > 1 && legal.every((x) => vals[squareName(x)] !== undefined)) {
      const phase: Phase = e <= 14 ? 'end' : 'mid';
      const band = BANDS.findIndex(([a, b]) => r >= a && r < b);
      const val = (x: number) => vals[squareName(x)]!;
      const top = Math.max(...legal.map(val));
      const lossOf = (x: number) => top - val(x);
      const best = legal.find((x) => val(x) === top)!;
      const loss = lossOf(m);
      acc.positions[phase][band]!++;
      const allowedBy = new Map<string, number[]>();
      for (const idea of IDEAS) {
        if (idea.phase !== 'both' && idea.phase !== phase) continue;
        const a = acc.ideas[idea.id]![phase][band]!;
        a.positions++;
        const allowed = idea.allowed(p, legal);
        if (!allowed || allowed.length === legal.length) continue;
        allowedBy.set(idea.id, allowed);
        a.applies++;
        const meanAllowed = allowed.reduce((s, x) => s + lossOf(x), 0) / allowed.length;
        const others = legal.filter((x) => !allowed.includes(x));
        if (meanAllowed > MISTAKE && Math.min(...others.map(lossOf)) <= 1) acc.decoys[idea.id]![phase].add(board);
        if (meanAllowed <= 1 && Math.min(...others.map(lossOf)) > MISTAKE) {
          acc.deciding[idea.id]![phase].add(board);
          decided.push({ idea: idea.id, phase, band, player: g.players[p.toMove === 1 ? 0 : 1]!, game: g.key, failed: !allowed.includes(m), gain: Math.max(0, loss - meanAllowed) });
        }
        if (!allowed.includes(m)) {
          a.violated++;
          if (loss > MISTAKE) a.violatedMistakes++;
          a.savedRandom += loss - meanAllowed;
          a.savedBest += loss - Math.min(...allowed.map(lossOf));
        }
      }
      if (loss > MISTAKE) {
        const reasons = compareMoves(p, m, best).map((x) => x.unit!).filter((u) => u in UNIT_IDEA);
        // Edge structure: the explainer's edge note, when the played edge move is typically 4+ discs worse.
        const ce = edgeChange(p, m)?.change, be = edgeChange(p, best)?.change ?? 0;
        if (ce !== undefined && ce !== null && ce - be <= -4) reasons.push('edges');
        const mk = acc.mistakes[phase][band]!;
        mk.n++; mk.discs += loss;
        if (reasons.length) { mk.traced++; mk.tracedDiscs += loss; }
        const first = reasons[0] ?? 'none';
        const f = acc.first[phase][band]!.get(first) ?? { n: 0, discs: 0 };
        f.n++; f.discs += loss; acc.first[phase][band]!.set(first, f);
        for (const u of new Set(reasons)) {
          acc.named[phase].set(u, (acc.named[phase].get(u) ?? 0) + 1);
          const allowed = allowedBy.get(UNIT_IDEA[u]!) ?? IDEAS.find((i) => i.id === UNIT_IDEA[u])!.allowed(p, legal);
          if (!allowed || !allowed.length) continue;
          const rc = acc.recovered.get(u) ?? { n: 0, random: 0, best: 0, full: 0 };
          const meanAllowed = allowed.reduce((s, x) => s + lossOf(x), 0) / allowed.length;
          rc.n++; rc.random += (loss - meanAllowed) / loss; rc.best += (loss - Math.min(...allowed.map(lossOf))) / loss;
          if (meanAllowed <= MISTAKE) rc.full++;
          acc.recovered.set(u, rc);
        }
        if (phase === 'mid') mistakesMid.push({ board, played: m, best, band, first, player: g.players[p.toMove === 1 ? 0 : 1]!, game: g.key });
      }
    }
    p = play(p, m); ply++;
  }
}

const pct = (a: number, b: number) => `${Math.round((100 * a) / Math.max(1, b))}%`;
const f2 = (x: number) => (x >= 0 ? ' ' : '') + x.toFixed(2);
console.log(`${games} games. Positions after move 8 each, by band (middlegame / last 14 empties): ` + BANDS.map((_, i) => `${bandName(i)} ${acc.positions.mid[i]}/${acc.positions.end[i]}`).join(', '));

// B3-Q2: coverage.
for (const phase of ['mid', 'end'] as Phase[]) {
  console.log(`\nB3-Q2 ${phase === 'mid' ? 'middlegame' : 'last 14 empties'}: mistakes (loss > ${MISTAKE}) the explainer names an idea for`);
  BANDS.forEach((_, i) => { const m = acc.mistakes[phase][i]!; console.log(`  ${bandName(i).padEnd(10)} ${String(m.n).padStart(5)} mistakes (${pct(m.n, acc.positions[phase][i]!)} of moves), named: ${pct(m.traced, m.n)} of mistakes, ${pct(m.tracedDiscs, m.discs)} of their discs`); });
  const units = new Set(BANDS.flatMap((_, i) => [...acc.first[phase][i]!.keys()]));
  console.log('  first-named idea, share of mistakes by band: ' + [...units].sort().map((u) => `${u} ` + BANDS.map((_, i) => pct(acc.first[phase][i]!.get(u)?.n ?? 0, acc.mistakes[phase][i]!.n)).join('/')).join('; '));
}

// B3-Q3: does following the named idea recover the discs?
console.log('\nB3-Q3: when the explainer names an idea for a mistake, following that idea instead recovers (share of the loss; random / best move it allows; share of mistakes where its moves average within 2 discs):');
for (const [u, rc] of [...acc.recovered].sort((a, b) => b[1].n - a[1].n)) console.log(`  ${u.padEnd(13)} ${String(rc.n).padStart(5)} mistakes: ${pct(rc.random, rc.n)} / ${pct(rc.best, rc.n)}; fixed ${pct(rc.full, rc.n)}`);

// B4-Q2: what following each idea is worth, per band.
for (const phase of ['mid', 'end'] as Phase[]) {
  console.log(`\nB4-Q2 ${phase === 'mid' ? 'middlegame' : 'last 14 empties'}: discs saved a move by following each idea (random move it allows / best move it allows), by band ${BANDS.map((_, i) => bandName(i)).join(', ')}; and how often players go against it, and how often that is a mistake`);
  for (const idea of IDEAS) {
    if (idea.phase !== 'both' && idea.phase !== phase) continue;
    const a = acc.ideas[idea.id]![phase];
    const row = a.map((x) => `${f2(x.savedRandom / x.positions)}/${f2(x.savedBest / x.positions)}`).join('  ');
    const tot = a.reduce((s, x) => ({ violated: s.violated + x.violated, vm: s.vm + x.violatedMistakes, applies: s.applies + x.applies, positions: s.positions + x.positions }), { violated: 0, vm: 0, applies: 0, positions: 0 });
    console.log(`  ${idea.level} ${idea.id.padEnd(15)} ${row}   applies ${pct(tot.applies, tot.positions)}, against it ${pct(tot.violated, tot.applies)} (mistakes ${pct(tot.vm, tot.violated)})`);
  }
}

// B5-Q1: positions each idea decides.
console.log('\nB5-Q1: positions each idea decides (its moves average within 1 disc of best; every other move loses more than 2), middlegame / last 14 empties:');
console.log('  ' + IDEAS.map((i) => `${i.id} ${acc.deciding[i.id]!.mid.size}/${acc.deciding[i.id]!.end.size}`).join(', '));
console.log('B5 decoys: positions where an idea misleads (its moves lose more than 2 on average; another move is within a disc of best), middlegame / last 14 empties:');
console.log('  ' + IDEAS.map((i) => `${i.id} ${acc.decoys[i.id]!.mid.size}/${acc.decoys[i.id]!.end.size}`).join(', '));
console.log(`Two-choice trials: middlegame mistakes by rated players (best move against the move they played): ${mistakesMid.length}`);

// B4: what getting an idea's deciding positions right is worth, per band (discs a move, over all the band's moves).
for (const phase of ['mid', 'end'] as Phase[]) {
  console.log(`\nB4 recognition ${phase === 'mid' ? 'middlegame' : 'last 14 empties'}: discs a move saved by getting right every position the idea decides; and how often players get those wrong, by band ${BANDS.map((_, i) => bandName(i)).join(', ')}`);
  for (const idea of IDEAS) {
    const ds = decided.filter((d) => d.idea === idea.id && d.phase === phase);
    if (!ds.length) continue;
    const row = BANDS.map((_, b) => { const x = ds.filter((d) => d.band === b); return `${(x.reduce((s, d) => s + d.gain, 0) / acc.positions[phase][b]!).toFixed(3)} (${pct(x.filter((d) => d.failed).length, x.length)})`; }).join('  ');
    console.log(`  ${idea.level} ${idea.id.padEnd(15)} ${row}`);
  }
}

// B3-Q5b: do players differ, stably, in how often they get an idea's deciding positions wrong? Split-half correlation
// across players of their failure rate minus their band's, per idea (middlegame and endgame together).
{
  const half = (k: string) => [...k].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 2;
  const corr = (xs: number[], ys: number[]) => { const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length; const c = xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0); return c / Math.sqrt(xs.reduce((s, x) => s + (x - mx) ** 2, 0) * ys.reduce((s, y) => s + (y - my) ** 2, 0)); };
  console.log('\nB3-Q5b: players differ in how often they fail an idea\'s deciding positions? Split-half correlation, across players with 10+ such positions in each half, of their failure rate minus their band\'s:');
  for (const idea of IDEAS) {
    const ds = decided.filter((d) => d.idea === idea.id);
    const bandRate = BANDS.map((_, b) => { const x = ds.filter((d) => d.band === b); return x.filter((d) => d.failed).length / Math.max(1, x.length); });
    const by = new Map<string, Decided[]>();
    for (const d of ds) by.set(d.player, [...(by.get(d.player) ?? []), d]);
    const xs: number[] = [], ys: number[] = [];
    for (const [, x] of by) {
      const h0 = x.filter((d) => half(d.game) === 0), h1 = x.filter((d) => half(d.game) === 1);
      if (h0.length < 10 || h1.length < 10) continue;
      const r = (h: Decided[]) => h.filter((d) => d.failed).length / h.length - bandRate[x[0]!.band]!;
      xs.push(r(h0)); ys.push(r(h1));
    }
    if (xs.length >= 15) console.log(`  ${idea.id.padEnd(15)} ${String(xs.length).padStart(3)} players: r = ${corr(xs, ys).toFixed(2)}`);
  }
}

// B3-Q5: do players differ in which mistakes they make, stably? Middlegame, first-named idea (or none) as the category.
{
  const byPlayer = new Map<string, Mistake[]>();
  for (const m of mistakesMid) byPlayer.set(m.player, [...(byPlayer.get(m.player) ?? []), m]);
  const players = [...byPlayer].filter(([, ms]) => ms.length >= 40);
  const cats = [...new Set(mistakesMid.map((m) => m.first))];
  const bandShare = BANDS.map((_, b) => { const ms = mistakesMid.filter((m) => m.band === b); return new Map(cats.map((c) => [c, (ms.filter((m) => m.first === c).length + 1) / (ms.length + cats.length)])); });
  // Predict each player's mistakes in one half of their games from the other half, against their band's profile.
  const half = (k: string) => [...k].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 2;
  let llBand = 0, llOwn = 0, n = 0;
  const K = 20; // shrinkage: a player's profile counts like K mistakes of their band's
  for (const [, ms] of players) {
    for (const h of [0, 1]) {
      const train = ms.filter((m) => half(m.game) === h), test = ms.filter((m) => half(m.game) !== h);
      if (train.length < 10 || test.length < 10) continue;
      const bs = bandShare[ms[0]!.band]!;
      const own = (c: string) => (train.filter((m) => m.first === c).length + K * bs.get(c)!) / (train.length + K);
      for (const m of test) { llBand += Math.log(bs.get(m.first)!); llOwn += Math.log(own(m.first)); n++; }
    }
  }
  console.log(`\nB3-Q5: ${players.length} players with 40+ middlegame mistakes; predicting the kind of each mistake in half their games:`);
  console.log(`  from their band's profile: ${(-llBand / n).toFixed(3)} nats a mistake; from their own other half (shrunk to the band): ${(-llOwn / n).toFixed(3)} (${n} mistakes)`);
  // Spread of players' shares beyond chance, per category.
  for (const c of cats.filter((c) => mistakesMid.filter((m) => m.first === c).length >= 100)) {
    const rows = players.map(([, ms]) => ({ n: ms.length, k: ms.filter((m) => m.first === c).length, p: bandShare[ms[0]!.band]!.get(c)! }));
    const chi = rows.reduce((s, r) => s + (r.k - r.n * r.p) ** 2 / (r.n * r.p * (1 - r.p)), 0);
    console.log(`  ${c.padEnd(13)} players' shares spread ${(chi / Math.max(1, rows.length - 1)).toFixed(2)}× what chance gives`);
  }
}

// B3-Q4: reading. Middlegame mistakes, revalued by a strong evaluation with no search (level 1) and a 3-ply search.
if (process.env.READING) {
  const N = Number(process.env.READING);
  const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 1 });
  console.log(`\nB3-Q4: middlegame mistakes, up to ${N} a band: does engine level 1 (evaluation, no search) or level 3 see the loss (played move 2+ discs below the best)?`);
  const out: Record<string, unknown>[] = [];
  for (const [b] of BANDS.entries()) {
    const ms = mistakesMid.filter((m) => m.band === b);
    const step = Math.max(1, Math.floor(ms.length / N));
    const sample = ms.filter((_, i) => i % step === 0).slice(0, N);
    const kinds = { judgment: 0, short: 0, deep: 0 };
    const byFirst = new Map<string, { judgment: number; short: number; deep: number }>();
    for (const m of sample) {
      const at = async (level: number) => new Map((await engine.analyze(m.board, level)).moves.map((x) => [x.move, x.value]));
      const v1 = await at(1), v3 = await at(3);
      const gap = (v: Map<string, number>) => (v.get(squareName(m.best)) ?? 0) - (v.get(squareName(m.played)) ?? 0);
      const kind = gap(v1) >= 2 ? 'judgment' : gap(v3) >= 2 ? 'short' : 'deep';
      kinds[kind]++;
      const k = m.first === 'none' ? 'none' : 'named';
      const x = byFirst.get(k) ?? { judgment: 0, short: 0, deep: 0 };
      x[kind]++; byFirst.set(k, x);
    }
    console.log(`  ${bandName(b).padEnd(10)} ${sample.length} mistakes: level 1 sees it ${pct(kinds.judgment, sample.length)}, only level 3 ${pct(kinds.short, sample.length)}, neither ${pct(kinds.deep, sample.length)}` +
      [...byFirst].map(([k, x]) => `; ${k === 'none' ? 'no idea named' : 'idea named'} (${x.judgment + x.short + x.deep}): ${pct(x.judgment, x.judgment + x.short + x.deep)}/${pct(x.short, x.judgment + x.short + x.deep)}/${pct(x.deep, x.judgment + x.short + x.deep)}`).join(''));
    out.push({ band: bandName(b), ...kinds, n: sample.length });
  }
  engine.stop();
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out));
}
