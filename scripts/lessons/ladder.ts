// What is each skill worth in whole games? Bots that play exactly what a learner at each stage knows
// play a round robin (each pairing from the same random openings with colours swapped), and a
// Bradley–Terry fit turns the results into Elo, with the S1 checklist at 0. Engine levels are anchors.
// The book and endgame bots are upper bounds: they play the engine's move, as a perfectly memorized
// repertoire or perfect counting would.
// Usage: npx tsx scripts/lessons/ladder.ts [openings=15] [only=comma,separated,bot,names]
import path from 'node:path';
import { count, finalScore, initialPosition, isGameOver, legalMoves, mustPass, pass, play, type Position } from '../../src/core/board.ts';
import { parseSquare, toEngineBoard } from '../../src/core/notation.ts';
import { Engine } from '../../src/server/engine.ts';
import { PICKS, s2 } from './bots.ts';

const [OPENINGS = '15', ONLY] = process.argv.slice(2);
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const any = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]!;

async function engineMove(p: Position, level: number): Promise<number> {
  const a = await engine.analyze(toEngineBoard(p), level);
  const top = a.moves[0]!.value;
  return parseSquare(any(a.moves.filter((m) => m.value === top)).move);
}
const empty = (p: Position) => count(p.cells).empty;

type Bot = (p: Position, ply: number) => number | Promise<number>;
const BOTS: Record<string, Bot> = {
  ...Object.fromEntries(Object.entries(PICKS).map(([k, f]) => [k, (p: Position) => any(f(p))])),
  'S2 + book 8': (p, ply) => (ply < 16 ? engineMove(p, 18) : any(s2(p))),
  'S2 + end 8': (p) => (empty(p) <= 8 ? engineMove(p, 60) : any(s2(p))),
  'S2 + end 14': (p) => (empty(p) <= 14 ? engineMove(p, 60) : any(s2(p))),
  'S2 + book 8 + end 14': (p, ply) => (ply < 16 ? engineMove(p, 18) : empty(p) <= 14 ? engineMove(p, 60) : any(s2(p))),
  'engine level 1': (p) => engineMove(p, 1),
  'engine level 3': (p) => engineMove(p, 3),
};
const names = ONLY ? ONLY.split(',') : Object.keys(BOTS);

/** Margin for black (empties go to the winner). */
async function game(start: Position, ply0: number, black: Bot, white: Bot): Promise<number> {
  let p = start;
  for (let ply = ply0; !isGameOver(p); ply++) {
    if (mustPass(p)) { p = pass(p); continue; }
    const legal = legalMoves(p);
    const m = legal.length === 1 ? legal[0]! : await (p.toMove === 1 ? black : white)(p, ply);
    p = play(p, m);
  }
  const s = finalScore(p.cells);
  return s.black - s.white;
}

// Openings: 4 random plies, shared by every pairing.
const openings: Position[] = [];
while (openings.length < Number(OPENINGS)) {
  let p = initialPosition();
  for (let i = 0; i < 4; i++) p = play(p, any(legalMoves(p)));
  openings.push(p);
}

type R = { a: string; b: string; margin: number }; // margin for a
const results: R[] = [];
const t0 = Date.now();
for (let i = 0; i < names.length; i++)
  for (let j = i + 1; j < names.length; j++) {
    const [a, b] = [names[i]!, names[j]!];
    for (const o of openings) {
      results.push({ a, b, margin: await game(o, 4, BOTS[a]!, BOTS[b]!) });
      results.push({ a, b, margin: -(await game(o, 4, BOTS[b]!, BOTS[a]!)) });
    }
    console.error(`${a} vs ${b}: done, ${Math.round((Date.now() - t0) / 1000)} s`);
  }
engine.stop();

/** Bradley–Terry by minorization–maximization; draws count half; one virtual draw per pairing keeps it finite. */
function fit(rs: R[]): Record<string, number> {
  const w: Record<string, number> = {}, n: Record<string, Record<string, number>> = {};
  for (const x of names) { w[x] = 0; n[x] = {}; }
  const add = (a: string, b: string, s: number) => { w[a]! += s; w[b]! += 1 - s; n[a]![b] = (n[a]![b] ?? 0) + 1; n[b]![a] = (n[b]![a] ?? 0) + 1; };
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) add(names[i]!, names[j]!, 0.5);
  for (const r of rs) add(r.a, r.b, r.margin > 0 ? 1 : r.margin < 0 ? 0 : 0.5);
  let g: Record<string, number> = Object.fromEntries(names.map((x) => [x, 1]));
  for (let it = 0; it < 2000; it++) {
    const next: Record<string, number> = {};
    for (const x of names) next[x] = w[x]! / Object.entries(n[x]!).reduce((s, [y, k]) => s + k / (g[x]! + g[y]!), 0);
    const ref = next['S1 checklist'] ?? next[names[0]!]!;
    g = Object.fromEntries(names.map((x) => [x, next[x]! / ref]));
  }
  return Object.fromEntries(names.map((x) => [x, 400 * Math.log10(g[x]!)]));
}

const elo = fit(results);
const boots: Record<string, number[]> = Object.fromEntries(names.map((x) => [x, []]));
for (let b = 0; b < 200; b++) {
  const e = fit(results.map(() => results[Math.floor(rnd() * results.length)]!));
  for (const x of names) boots[x]!.push(e[x]!);
}
const q = (xs: number[], f: number) => [...xs].sort((a, b) => a - b)[Math.floor(f * (xs.length - 1))]!;
console.log(`\n${results.length} games, ${openings.length} openings × 2 colours per pairing. Elo relative to the S1 checklist (90% bootstrap interval).`);
for (const x of [...names].sort((a, b) => elo[a]! - elo[b]!)) {
  const mine = results.filter((r) => r.a === x || r.b === x);
  const score = mine.reduce((s, r) => s + ((r.a === x ? r.margin : -r.margin) > 0 ? 1 : (r.margin === 0 ? 0.5 : 0)), 0) / mine.length;
  console.log(`  ${x.padEnd(24)} ${String(Math.round(elo[x]!)).padStart(6)}  [${Math.round(q(boots[x]!, 0.05))}, ${Math.round(q(boots[x]!, 0.95))}]  score ${Math.round(100 * score)}%`);
}
console.log('\nAverage margin, row against column:');
console.log(''.padEnd(24) + names.map((x) => x.slice(0, 9).padStart(10)).join(''));
for (const a of names)
  console.log(a.padEnd(24) + names.map((b) => {
    if (a === b) return '         -';
    const rs = results.filter((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a));
    return (rs.reduce((s, r) => s + (r.a === a ? r.margin : -r.margin), 0) / rs.length).toFixed(1).padStart(10);
  }).join(''));
process.exit(0);
