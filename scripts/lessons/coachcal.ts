// Puts the coach bot on the WOF scale. The bot picks a move with probability ∝ exp((value − best)/T), values from
// the engine at level 8 (src/server/coach.ts); here its expected loss is scored with level-16 values on positions of
// rated tournament games (rated.ts), per phase, for a grid of temperatures. scale.ts turns losses into WOF.
// Usage: npx tsx scripts/lessons/coachcal.ts [positions=3000] > coachcal.json
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { count, initialPosition, isLegal, legalMoves, pass, play } from '../../src/core/board.ts';
import { toEngineBoard } from '../../src/core/notation.ts';
import { Engine } from '../../src/server/engine.ts';
import { ratedOrder } from './rated.ts';
import { D } from './wthor.ts';

const [N = '3000'] = process.argv.slice(2);
export const TEMPS = [0.3, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 10];
const values = new Map<string, Record<string, Record<string, number>>>();
for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); values.set(r.key, r.v); }
// Every position with a choice, in game order, phase-tagged; then an even sample.
const all: { b: string; v: Record<string, number>; ph: number }[] = [];
for (const g of ratedOrder()) {
  const v = values.get(g.key);
  if (!v) continue;
  let p = initialPosition(), ply = 0;
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const b = toEngineBoard(p);
    if (v[b] && legalMoves(p).length > 1) all.push({ b, v: v[b]!, ph: ply < 16 ? 0 : count(p.cells).empty <= 14 ? 2 : 1 });
    p = play(p, m); ply++;
  }
}
const step = Math.max(1, Math.floor(all.length / Number(N)));
const sample = all.filter((_, i) => i % step === 0);
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 1 });
const acc = [0, 1, 2].map(() => ({ n: 0, loss: TEMPS.map(() => 0) }));
for (const [i, s] of sample.entries()) {
  const a = await engine.analyze(s.b, 8);
  const v8 = new Map(a.moves.map((m) => [m.move, m.value]));
  const top16 = Math.max(...Object.values(s.v)), best8 = Math.max(...v8.values());
  const moves = Object.keys(s.v);
  acc[s.ph]!.n++;
  TEMPS.forEach((t, k) => {
    const w = moves.map((m) => Math.exp(((v8.get(m) ?? -64) - best8) / t)), z = w.reduce((x, y) => x + y, 0);
    acc[s.ph]!.loss[k]! += moves.reduce((x, m, j) => x + (w[j]! / z) * (top16 - s.v[m]!), 0);
  });
  if (i % 500 === 499) console.error(`${i + 1}/${sample.length}`);
}
engine.stop();
console.log(JSON.stringify({ temps: TEMPS, phases: acc.map((a) => ({ n: a.n, loss: a.loss.map((l) => l / a.n) })) }));
process.exit(0);
