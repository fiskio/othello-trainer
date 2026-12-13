/** The B1 spike's positions: tournament midgames from the guess-the-move pool, and endgames reached from it. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { legalMoves, play } from '../../src/core/board.ts';
import { fromEngineBoard, toEngineBoard } from '../../src/core/notation.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

export interface BenchTask { name: string; level: number; boards: string[] }

export function benchTasks(): BenchTask[] {
  const pool = (JSON.parse(readFileSync(path.join(ROOT, 'data/practice/judgment.json'), 'utf8')).positions as { board: string }[])
    .map((p) => p.board);
  const empties = (b: string) => (b.slice(0, 64).match(/-/g) ?? []).length;
  const spread = (bs: string[], n: number) => Array.from({ length: n }, (_, i) => bs[Math.floor((i * bs.length) / n)]!);
  // Each level gets its own positions, so none starts with another level's search in the engine's cache. They're
  // interleaved across the pool, so every level sees the same mix.
  const mid = spread(pool.filter((b) => empties(b) >= 24), 48);
  const part = (k: number) => mid.filter((_, i) => i % 4 === k);
  // Positions with n + 1 empties, one move played (the first legal one), so the side to move varies.
  const endgame = (n: number, count: number) => spread(pool.filter((b) => empties(b) === n + 1), count * 3)
    .map((b) => { const p = fromEngineBoard(b); const m = legalMoves(p); return m.length ? toEngineBoard(play(p, m[0]!)) : null; })
    .filter((b): b is string => !!b && legalMoves(fromEngineBoard(b)).length > 0)
    .slice(0, count);
  return [
    { name: 'mid L8', level: 8, boards: part(0) },
    { name: 'mid L12', level: 12, boards: part(1) },
    { name: 'mid L16', level: 16, boards: part(2) },
    { name: 'mid L18', level: 18, boards: part(3).filter((_, i) => i % 2 === 0) },
    { name: 'mid L21', level: 21, boards: part(3).filter((_, i) => i % 4 === 1) },
    { name: 'exact 14', level: 60, boards: endgame(14, 8) },
    { name: 'exact 18', level: 60, boards: endgame(18, 4) },
    { name: 'exact 22', level: 60, boards: endgame(22, 2) },
  ];
}
