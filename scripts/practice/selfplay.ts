// Plays noisy engine games to collect realistic positions for generated practice.
// Usage: npx tsx scripts/practice/selfplay.ts [games=600] [temperature]  → data/practice/positions.json (gitignored)
// With a temperature, every move is sampled at it (8 is the coached bot at strength 1, a beginner's game)
// and the file is data/practice/positions-t<temperature>.json, for the lesson studies.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { initialPosition, isGameOver, legalMoves, mustPass, pass, play } from '../../src/core/board.ts';
import { parseSquare, toEngineBoard } from '../../src/core/notation.ts';
import { Engine } from '../../src/server/engine.ts';

const GAMES = Number(process.argv[2] ?? 600);
const LEVEL = 8;
const TEMP = process.argv[3] === undefined ? null : Number(process.argv[3]);
const OUT = path.resolve(TEMP === null ? 'data/practice/positions.json' : `data/practice/positions-t${TEMP}.json`);

let seed = 20261207;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

/** Picks a move with probability proportional to exp(value / t): mostly good moves, sometimes not. */
function sample(moves: { move: string; value: number }[], t: number): string {
  const best = Math.max(...moves.map((m) => m.value));
  const w = moves.map((m) => Math.exp((m.value - best) / t));
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < moves.length; i++) if ((r -= w[i]!) <= 0) return moves[i]!.move;
  return moves[moves.length - 1]!.move;
}

const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
const positions = new Set<string>();
const passes = new Set<string>();
const finals = new Set<string>();
const started = Date.now();

for (let g = 0; g < GAMES; g++) {
  let pos = initialPosition();
  // A hotter first few moves spread the games over many openings.
  for (let ply = 0; !isGameOver(pos); ply++) {
    if (mustPass(pos)) {
      passes.add(toEngineBoard(pos));
      pos = pass(pos);
      continue;
    }
    positions.add(toEngineBoard(pos));
    const legal = legalMoves(pos);
    const a = legal.length === 1 ? null : await engine.analyze(toEngineBoard(pos), LEVEL);
    const move = a ? sample(a.moves, TEMP ?? (ply < 8 ? 4 : 2)) : null;
    pos = play(pos, move ? parseSquare(move) : legal[0]!);
  }
  finals.add(toEngineBoard(pos));
  if ((g + 1) % 50 === 0) console.log(`${g + 1} games, ${positions.size} positions, ${Math.round((Date.now() - started) / 1000)} s`);
}
engine.stop();

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ games: GAMES, level: LEVEL, positions: [...positions], passes: [...passes], finals: [...finals] }));
console.log(`wrote ${OUT}: ${positions.size} positions, ${passes.size} passes, ${finals.size} finals`);
