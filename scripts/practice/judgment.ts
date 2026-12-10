// The guess-the-move pool: middlegame positions (after move 8 each, before the last 14 empties) from WTHOR
// tournament games of 2022–2025, every legal move valued by the engine at level 16. They come from the studies'
// files in data/wthor/ (see README): test-*.jsonl from scripts/lessons/label.ts, and the positions of the rated
// sample games in analysis-cache.json from scripts/lessons/humans.ts. Shuffled once, so the app serves them in
// file order. Usage: npx tsx scripts/practice/judgment.ts
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { count, legalMoves } from '../../src/core/board.ts';
import type { JudgmentPosition } from '../../src/core/judgment.ts';
import { fromEngineBoard, squareName } from '../../src/core/notation.ts';

const D = path.resolve('data/wthor');
const OUT = path.resolve('data/practice/judgment.json');

const found = new Map<string, Record<string, number>>();
for (const f of readdirSync(D).filter((f) => /^test-.+\.jsonl$/.test(f))) {
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line) as { b: string; v: Record<string, number> };
    found.set(r.b, r.v);
  }
}
const cacheFile = path.join(D, 'analysis-cache.json');
if (existsSync(cacheFile)) for (const [b, v] of Object.entries(JSON.parse(readFileSync(cacheFile, 'utf8')) as Record<string, Record<string, number>>)) found.set(b, v);

// The middlegame, with a real choice, and a value for every legal move.
const positions: JudgmentPosition[] = [];
for (const [board, values] of found) {
  const pos = fromEngineBoard(board);
  const empties = count(pos.cells).empty;
  const legal = legalMoves(pos).map(squareName);
  if (empties < 15 || empties > 44 || legal.length < 2 || !legal.every((m) => values[m] !== undefined)) continue;
  positions.push({ board, values: Object.fromEntries(legal.map((m) => [m, values[m]!])) });
}
positions.sort((a, b) => a.board.localeCompare(b.board)); // a stable order before the seeded shuffle
let seed = 31;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
for (let i = positions.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [positions[i], positions[j]] = [positions[j]!, positions[i]!]; }

writeFileSync(OUT, JSON.stringify({ source: 'WTHOR 2022–2025, engine level 16', positions }));
console.log(`${positions.length} positions from ${found.size} boards → ${path.relative(process.cwd(), OUT)}`);
