// Where the discs go, by phase and rating band, on every rated player of the labelled games (rated.ts); and how
// much of the opening a repertoire covers: if a player knew the best move in the N commonest opening positions
// (first 8 moves each) and played the rest as they do, what would they lose per opening move?
// Usage: npx tsx scripts/lessons/phases.ts
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { initialPosition, isLegal, legalMoves, pass, play, count } from '../../src/core/board.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import { ratedOrder } from './rated.ts';
import { D } from './wthor.ts';

const BANDS = [[0, 1200], [1200, 1500], [1500, 1800], [1800, 2100], [2100, 9999]] as const;
const bandOf = (r: number) => BANDS.findIndex(([a, b]) => r >= a && r < b);
const values = new Map<string, Record<string, Record<string, number>>>();
for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); values.set(r.key, r.v); }

type Op = { board: string; band: number; loss: number; half: number };
const ops: Op[] = [];
const perGame = BANDS.map(() => ({ games: 0, ph: [0, 0, 0], moves: [0, 0, 0] }));
for (const g of ratedOrder()) {
  const v = values.get(g.key);
  if (!v) continue;
  const acc = [0, 1].map(() => ({ ph: [0, 0, 0], moves: [0, 0, 0] }));
  let p = initialPosition(), ply = 0;
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const b = toEngineBoard(p), vals = v[b], side = p.toMove === 1 ? 0 : 1, r = g.ratings[side];
    if (vals && legalMoves(p).length > 1 && vals[squareName(m)] !== undefined) {
      const loss = Math.max(...Object.values(vals)) - vals[squareName(m)]!, e = count(p.cells).empty, ph = ply < 16 ? 0 : e <= 14 ? 2 : 1;
      acc[side]!.ph[ph]! += loss; acc[side]!.moves[ph]!++;
      if (ph === 0 && r !== null) ops.push({ board: b, band: bandOf(r), loss, half: [...g.key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 1) % 2 });
    }
    p = play(p, m); ply++;
  }
  [0, 1].forEach((s) => { const r = g.ratings[s]; if (r === null || r === undefined) return; const t = perGame[bandOf(r)]!; t.games++; for (let i = 0; i < 3; i++) { t.ph[i]! += acc[s]!.ph[i]!; t.moves[i]! += acc[s]!.moves[i]!; } });
}
const label = (b: number) => (b === 0 ? '<1200' : b === 4 ? '2100+' : `${BANDS[b]![0]}–${BANDS[b]![1] - 1}`);
console.log(`${perGame.reduce((a, t) => a + t.games, 0)} rated player-games.`);
console.log('Discs lost per game, per player:'.padEnd(34) + BANDS.map((_, b) => label(b).padStart(11)).join(''));
['Opening (first 8 moves each)', 'Middlegame', 'Last 14 empties'].forEach((name, i) => console.log(name.padEnd(34) + perGame.map((t) => (t.ph[i]! / t.games).toFixed(1).padStart(11)).join('')));
console.log('Player-games'.padEnd(34) + perGame.map((t) => String(t.games).padStart(11)).join(''));
console.log('\nShare of each step between neighbouring bands (opening / middlegame / endgame):');
for (let b = 0; b < 4; b++) {
  const d = [0, 1, 2].map((i) => perGame[b]!.ph[i]! / perGame[b]!.games - perGame[b + 1]!.ph[i]! / perGame[b + 1]!.games), s = d.reduce((a, x) => a + x, 0);
  console.log(`  ${label(b)} → ${label(b + 1)}: ${s.toFixed(1)} discs a game; ${d.map((x) => `${Math.round((100 * x) / s)}%`).join(' / ')}`);
}

// Opening coverage, out of sample: positions ranked by how often they occur in one half of the games, scored on the
// other half (both ways).
const label2 = (n: number) => `  N = ${n}`;
console.log(`\nOpening: ${ops.length} rated player-moves (first 8 moves each; only positions with a choice).`);
console.log('Known best move in the N commonest positions:'.padEnd(48) + 'covers'.padStart(8) + BANDS.map((_, b) => label(b).padStart(11)).join(''));
for (const N of [0, 10, 30, 100, 300, 1000, 3000]) {
  let covered = 0;
  const lost = BANDS.map(() => 0), moves = BANDS.map(() => 0);
  for (const h of [0, 1]) {
    const freq = new Map<string, number>();
    for (const o of ops) if (o.half !== h) freq.set(o.board, (freq.get(o.board) ?? 0) + 1);
    const known = new Set([...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, N).map(([b]) => b));
    for (const o of ops) if (o.half === h) { if (known.has(o.board)) covered++; else lost[o.band]! += o.loss; moves[o.band]!++; }
  }
  console.log(label2(N).padEnd(48) + `${Math.round((100 * covered) / ops.length)}%`.padStart(8) + lost.map((x, b) => (x / moves[b]!).toFixed(2).padStart(11)).join(''));
}
