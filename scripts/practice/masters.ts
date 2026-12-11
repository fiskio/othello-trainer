// Master games (PLAN module 8; docs/plans/12-coach-review.md): whole tournament games between two players rated
// 2300+, for guessing the winner's moves one after another, the way Rose recommends studying expert games. From the
// labelled rated games (scripts/lessons/rated.ts), so every move already has the engine's values (level 16, exact
// in the last 16 empties). Strongest pairings first. The guessed moves start at ply 10, after the opening the
// openings block drills; forced moves are played for you.
// Usage: npx tsx scripts/practice/masters.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BLACK, finalScore, initialPosition, isLegal, legalMoves, pass, play } from '../../src/core/board.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import type { MasterGame } from '../../src/server/session.ts';
import { ratedOrder } from '../lessons/rated.ts';
import { D } from '../lessons/wthor.ts';

const OUT = path.resolve('data/practice/masters.json');
const FLOOR = 2300;
const FROM_PLY = 10;

const values = new Map<string, Record<string, Record<string, number>>>();
for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); values.set(r.key, r.v); }

const games: MasterGame[] = [];
for (const g of ratedOrder()) {
  const v = values.get(g.key);
  if (!v || !g.ratings.every((r) => r !== null && r >= FLOOR)) continue;
  // Replay: the transcript, the final score, and the positions where the winner had a choice.
  let p = initialPosition();
  const moves: string[] = [];
  const plies: { color: number; board: string; move: string; legal: number }[] = [];
  let ok = true;
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) { ok = false; break; } }
    plies.push({ color: p.toMove, board: toEngineBoard(p), move: squareName(m), legal: legalMoves(p).length });
    moves.push(squareName(m));
    p = play(p, m);
  }
  if (!ok) continue;
  const score = finalScore(p.cells);
  const side = score.black >= score.white ? BLACK : 2; // the winner; Black in a draw
  const guesses = plies.flatMap((x, ply) => {
    const vals = v[x.board];
    if (ply < FROM_PLY || x.color !== side || x.legal < 2 || !vals || vals[x.move] === undefined) return [];
    return [{ ply, board: x.board, values: vals }];
  });
  if (guesses.length < 10) continue;
  games.push({
    key: g.key, year: g.year, players: g.players, ratings: g.ratings as [number, number],
    moves: moves.join(''), side: side === BLACK ? 'black' : 'white', score: [score.black, score.white], guesses,
  });
}
games.sort((a, b) => b.ratings[0] + b.ratings[1] - (a.ratings[0] + a.ratings[1]));
writeFileSync(OUT, JSON.stringify({ source: `WTHOR 2022–2025, both players rated ${FLOOR}+; values at engine level 16 (exact in the last 16 empties)`, games }));
console.log(`${games.length} master games → ${path.relative(process.cwd(), OUT)}; guesses a game: ${Math.min(...games.map((x) => x.guesses.length))}–${Math.max(...games.map((x) => x.guesses.length))}`);
console.log('first:', games.slice(0, 3).map((x) => `${x.year} ${x.players.join(' – ')} (${x.ratings.join('/')}), ${x.score[0] === x.score[1] ? 'a draw' : `${x.side} wins`} ${x.score.join('–')}`).join('; '));
