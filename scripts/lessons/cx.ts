// When is a C-square or X-square move good? Measures features of every C/X move next to an empty corner
// on self-play positions against the engine's verdict (good ≤1 from best, bad ≥6 worse).
// Usage: npx tsx scripts/lessons/cx.ts [positions=800] [level=16]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { count, legalMoves, legalMovesFor, opponent, play, type Position } from '../../src/core/board.ts';
import { openness } from '../../src/core/features.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS, cornerForcingMoves } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';

const [N = '800', LEVEL = '16'] = process.argv.slice(2);
const data = JSON.parse(readFileSync(path.resolve(process.env.POSITIONS ?? 'data/practice/positions.json'), 'utf8')) as { positions: string[] };
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
let seed = 23;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const discs = (p: Position) => 64 - count(p.cells).empty;
const X_CORNER: Record<number, number> = { 9: 0, 14: 7, 49: 56, 54: 63 };
const C_CORNER: Record<number, number> = { 1: 0, 8: 0, 6: 7, 15: 7, 48: 56, 57: 56, 55: 63, 62: 63 };

/** Walks along the edge from a C-square away from its corner: the squares in order. */
function edgeFrom(c: number, corner: number): number[] {
  const step = c - corner; // ±1 along a row, ±8 along a column
  const out: number[] = [];
  for (let s = c; s >= 0 && s < 64; s += step) {
    out.push(s);
    // Stop at the far corner.
    if (Math.abs(step) === 1 && (s & 7) % 7 === 0 && s !== c) break;
    if (Math.abs(step) === 8 && (s >> 3) % 7 === 0 && s !== c) break;
  }
  return out;
}

type Row = { kind: 'C' | 'X' | 'corner'; loss: number; f: Record<string, boolean> };
const rows: Row[] = [];
const waits = { n: 0, still: 0 };
const pool = data.positions.map(fromEngineBoard).filter((p) => discs(p) >= 12 && discs(p) <= 58
  && legalMoves(p).some((m) => CORNERS.includes(m) || (m in C_CORNER && p.cells[C_CORNER[m]!] === 0) || (m in X_CORNER && p.cells[X_CORNER[m]!] === 0)));
const sample: Position[] = [];
while (sample.length < Number(N)) sample.push(pool[Math.floor(rnd() * pool.length)]!);

for (const p of sample) {
  const empty = count(p.cells).empty;
  const a = await engine.analyze(toEngineBoard(p), empty <= 14 ? 60 : Number(LEVEL));
  const v = new Map(a.moves.map((m) => [m.move, m.value]));
  const best = Math.max(...v.values());
  const legal = legalMoves(p);
  const minOpen = Math.min(...legal.map((m) => openness(p, m)));
  for (const m of legal) {
    if (CORNERS.includes(m)) {
      const q = play(p, m);
      const opp = opponent(p.toMove);
      const before = new Set(legalMovesFor(p.cells, opp));
      rows.push({ kind: 'corner', loss: best - v.get(squareName(m))!, f: {
        'opening (≤ 26 discs)': discs(p) <= 26,
        'midgame (27–50 discs)': discs(p) > 26 && discs(p) <= 50,
        'endgame (≤ 13 empty)': empty <= 13,
        'quietest move (openness)': openness(p, m) === minOpen,
        'openness ≤ lowest + 2': openness(p, m) <= minOpen + 2,
        'openness ≥ lowest + 4': openness(p, m) >= minOpen + 4,
        'gives them a corner they lacked': legalMovesFor(q.cells, opp).some((r) => CORNERS.includes(r) && !before.has(r)),
        'they can take a corner anyway (before the move)': [...before].some((r) => CORNERS.includes(r)),
        'we must move again (they pass)': q.toMove === p.toMove,
        'another corner is also legal': legal.some((x) => x !== m && CORNERS.includes(x)),
      } });
      // When another move is better, is the corner still ours to take after it and their best reply?
      const top = [...v].sort((x, y) => y[1] - x[1])[0]!;
      const b = legal.find((x) => squareName(x) === top[0])!;
      if (best - v.get(squareName(m))! >= 2 && !CORNERS.includes(b)) {
        const q1 = play(p, b);
        let still = legalMovesFor(q1.cells, p.toMove).includes(m);
        if (q1.toMove !== p.toMove && legalMoves(q1).length) {
          const r = await engine.analyze(toEngineBoard(q1), 10);
          const q2 = play(q1, legalMoves(q1).find((x) => squareName(x) === r.moves[0]!.move)!);
          still = q2.cells[m] === p.toMove || legalMovesFor(q2.cells, p.toMove).includes(m);
        }
        waits.n++;
        if (still) waits.still++;
      }
      continue;
    }
    const isC = m in C_CORNER && p.cells[C_CORNER[m]!] === 0;
    const isX = m in X_CORNER && p.cells[X_CORNER[m]!] === 0;
    if (!isC && !isX) continue;
    const corner = (isC ? C_CORNER : X_CORNER)[m]!;
    const q = play(p, m);
    const opp = opponent(p.toMove);
    const now = legalMovesFor(q.cells, opp).includes(corner);
    const in2 = !now && q.toMove === opp && cornerForcingMoves(q, { inMoves: 2, corners: [corner] }).length > 0;
    const f: Record<string, boolean> = {
      'corner now': now,
      'corner in 2': in2,
      'neither': !now && !in2,
      'quietest move (openness)': openness(p, m) === minOpen,
      'openness ≤ 1': openness(p, m) <= 1,
      'late (≤ 20 empty)': empty <= 20,
    };
    if (isC) {
      const line = edgeFrom(m, corner);
      const after = (s: number) => q.cells[s];
      let run = 0;
      while (run < line.length && after(line[run]!) === p.toMove) run++;
      const end = line[run];
      f['joins own edge discs'] = run >= 2;
      f['edge run reaches the far corner or C'] = run >= line.length - 1;
      f['run ends at an empty square'] = end !== undefined && after(end) === 0;
      f['run ends at an opponent disc'] = end !== undefined && after(end) === opp;
      f['they can then play on that edge'] = legalMovesFor(q.cells, opp).some((r) => line.includes(r) || r === corner);
      f['edge has no empty square after (but the corner)'] = line.every((s) => after(s) !== 0);
    }
    rows.push({ kind: isC ? 'C' : 'X', loss: best - v.get(squareName(m))!, f });
  }
}
engine.stop();

const pct = (n: number, d: number) => `${String(Math.round((100 * n) / Math.max(1, d))).padStart(3)}%`;
console.log(`Corner moves 2+ worse than a non-corner best move: ${waits.n}. After that best move and their best reply, the corner is still ours to take in ${waits.still} (${Math.round((100 * waits.still) / Math.max(1, waits.n))}%).`);
for (const kind of ['corner', 'C', 'X'] as const) {
  const rs = rows.filter((r) => r.kind === kind);
  const good = rs.filter((r) => r.loss <= 1).length, bad = rs.filter((r) => r.loss >= 6).length;
  console.log(`\n${kind === 'corner' ? 'Corner moves' : `${kind}-squares next to an empty corner`}: ${rs.length} moves, good ${pct(good, rs.length)}, bad ${pct(bad, rs.length)}`);
  const keys = [...new Set(rs.flatMap((r) => Object.keys(r.f)))];
  console.log(`  ${'feature'.padEnd(50)} share   good when true   bad when true   good when false`);
  for (const k of keys) {
    const yes = rs.filter((r) => r.f[k]), no = rs.filter((r) => !r.f[k]);
    console.log(`  ${k.padEnd(50)} ${pct(yes.length, rs.length)}   ${pct(yes.filter((r) => r.loss <= 1).length, yes.length)}            ${pct(yes.filter((r) => r.loss >= 6).length, yes.length)}           ${pct(no.filter((r) => r.loss <= 1).length, no.length)}`);
  }
  // Two features together, for C-squares: no corner threat and joining own edge discs.
  if (kind === 'C') {
    for (const [a, b] of [['neither', 'joins own edge discs'], ['neither', 'quietest move (openness)'], ['neither', 'they can then play on that edge'],
      ['joins own edge discs', 'quietest move (openness)'], ['neither', 'edge has no empty square after (but the corner)']]) {
      const both = rs.filter((r) => r.f[a!] && r.f[b!]);
      console.log(`  ${`${a} + ${b}`.padEnd(70)} ${String(both.length).padStart(4)} moves, good ${pct(both.filter((r) => r.loss <= 1).length, both.length)}, bad ${pct(both.filter((r) => r.loss >= 6).length, both.length)}`);
    }
  }
}
process.exit(0);
