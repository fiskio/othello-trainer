// How good are level-16 values as an answer key? Re-values a random sample of guess-the-move positions at a deeper
// level and compares: does level 16's best move hold up, how much does a move's loss change, and does the "good
// move" verdict (loss ≤ 2) agree? Usage: npx tsx scripts/lessons/depth.ts [positions=40] [level=21]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Engine } from '../../src/server/engine.ts';

const [N = '40', LEVEL = '21'] = process.argv.slice(2);
const { positions } = JSON.parse(readFileSync('data/practice/judgment.json', 'utf8')) as { positions: { board: string; values: Record<string, number> }[] };
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: Number(process.env.THREADS ?? 2) });
// Every 400th position from the end of the pool: the app serves from the start, so these are years away.
const sample = positions.slice(-Number(N) * 400).filter((_, i) => i % 400 === 0).slice(0, Number(N));
let sameBest = 0, regret = 0, moves = 0, absDiff = 0, verdict = 0, lossDiff = 0;
for (const [i, p] of sample.entries()) {
  const a = await engine.analyze(p.board, Number(LEVEL));
  const deep = Object.fromEntries(a.moves.map((m) => [m.move, m.value]));
  const top16 = Math.max(...Object.values(p.values)), topD = Math.max(...Object.values(deep));
  const best16 = Object.keys(p.values).filter((m) => p.values[m] === top16);
  if (best16.some((m) => deep[m] === topD)) sameBest++;
  regret += Math.min(...best16.map((m) => topD - (deep[m] ?? topD)));
  for (const m of Object.keys(p.values)) {
    if (deep[m] === undefined) continue;
    const l16 = top16 - p.values[m]!, lD = topD - deep[m]!;
    moves++; absDiff += Math.abs(l16 - lD); lossDiff += l16 - lD; if ((l16 <= 2) === (lD <= 2)) verdict++;
  }
  console.error(`${i + 1}/${sample.length}`);
}
engine.stop();
console.log(`${sample.length} positions at level ${LEVEL}: level 16's best move is best at level ${LEVEL} in ${Math.round((100 * sameBest) / sample.length)}%; when not, it loses ${(regret / Math.max(1, sample.length - sameBest)).toFixed(1)} discs on average (${(regret / sample.length).toFixed(2)} per position)`);
console.log(`every legal move: loss differs by ${(absDiff / moves).toFixed(2)} discs on average (level 16 minus deeper: ${(lossDiff / moves).toFixed(2)}); the "good move" verdict (loss ≤ 2) agrees for ${Math.round((100 * verdict) / moves)}% of ${moves} moves`);
process.exit(0);
