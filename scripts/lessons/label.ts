// Training positions for the learnability study: middlegame positions (after move 8 each, before the last
// 14 empties) from WTHOR games of the given years, every legal move scored by the engine.
// Writes one JSON line per position: {"g": game number, "b": engine board, "v": {move: value}}.
// Usage: SHARD=0/4 [FROM=0] npx tsx scripts/lessons/label.ts <games> <years, e.g. 2015,2016> <level=10> > out.jsonl
// FROM skips the first games of the shuffled list (to extend an earlier run with new games).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { count, initialPosition, isLegal, legalMoves, pass, play } from '../../src/core/board.ts';
import { toEngineBoard } from '../../src/core/notation.ts';
import { Engine } from '../../src/server/engine.ts';
import { D } from './wthor.ts';

const [GAMES = '1200', YEARS = '2015,2016,2017,2018,2019,2020,2021', LEVEL = '10'] = process.argv.slice(2);
const [SI, SN] = (process.env.SHARD ?? '0/1').split('/').map(Number) as [number, number];
const all: number[][] = [];
for (const y of YEARS.split(',')) {
  const f = readFileSync(path.join(D, `WTH_${y}.wtb`));
  for (let i = 0; i < f.readUInt32LE(4); i++)
    all.push([...f.subarray(16 + 68 * i + 8, 16 + 68 * i + 68)].filter((x) => x > 0).map((x) => (Math.floor(x / 10) - 1) * 8 + (x % 10) - 1));
}
let seed = 23;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j]!, all[i]!]; }
const FROM = Number(process.env.FROM ?? 0);
const games = all.slice(FROM, FROM + Number(GAMES)).map((moves, i) => ({ moves, g: FROM + i })).filter((_, i) => i % SN === SI);

const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: Number(process.env.THREADS ?? 2) });
const t0 = Date.now();
for (const [gi, { moves, g }] of games.entries()) {
  let p = initialPosition();
  let ply = 0;
  for (const m of moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    if (ply >= 16 && count(p.cells).empty > 14 && legalMoves(p).length > 1) {
      const a = await engine.analyze(toEngineBoard(p), Number(LEVEL));
      console.log(JSON.stringify({ g, b: toEngineBoard(p), v: Object.fromEntries(a.moves.map((x) => [x.move, x.value])) }));
    }
    p = play(p, m); ply++;
  }
  if (gi % 50 === 49) console.error(`${gi + 1}/${games.length} games, ${Math.round((Date.now() - t0) / 1000)} s`);
}
engine.stop();
process.exit(0);
