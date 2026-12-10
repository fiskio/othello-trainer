// The coach bot's temperatures on the WOF scale: coachcal.ts's losses per phase, turned into ratings with the curves
// fitted by scale.ts on all rated games labelled so far. Usage: npx tsx scripts/lessons/coachwof.ts coachcal.json
import { readFileSync } from 'node:fs';
import { fitCurve, playerGames } from './scale.ts';

const cal = JSON.parse(readFileSync(process.argv[2]!, 'utf8')) as { temps: number[]; phases: { n: number; loss: number[] }[] };
const pgs = playerGames();
const curves = [0, 1, 2].map((ph) => fitCurve(pgs, ph));
const all = fitCurve(pgs, 3);
const N = cal.phases.reduce((a, p) => a + p.n, 0);
console.log(`Coach bot (softmax over level-8 values), scored at level 16 on ${N} positions of rated games:`);
console.log('temperature'.padEnd(13) + ['opening', 'middlegame', 'last 14', 'all moves'].map((s) => s.padStart(16)).join(''));
cal.temps.forEach((t, k) => {
  const cells = cal.phases.map((p, ph) => `${p.loss[k]!.toFixed(2)} (${Math.round(curves[ph]!.inv(p.loss[k]!) / 10) * 10})`);
  const allLoss = cal.phases.reduce((a, p) => a + p.n * p.loss[k]!, 0) / N;
  console.log(String(t).padEnd(13) + [...cells, `${allLoss.toFixed(2)} (${Math.round(all.inv(allLoss) / 10) * 10})`].map((s) => s.padStart(16)).join(''));
});
