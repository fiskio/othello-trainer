// How precisely do a player's moves give their rating, from which moves? Same players, same number of moves: the
// middlegame against every phase; and from whole games (1, 5, 10). Curves are fitted on the other half of the
// players. Players rated 1300+ (the scale's floor). Usage: npx tsx scripts/lessons/measure.ts
import { fitCurve, playerGames, type PlayerGame } from './scale.ts';

const pgs = playerGames();
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const rms = (xs: number[]) => Math.sqrt(mean(xs.map((x) => x * x)));
const q = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.floor(p * (xs.length - 1))]!;
let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const half = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 3) % 2;
const byPlayer = new Map<string, PlayerGame[]>();
for (const g of pgs) byPlayer.set(g.player, [...(byPlayer.get(g.player) ?? []), g]);
const curves = [0, 1].map((h) => ({ mid: fitCurve(pgs.filter((g) => half(g.player) !== h), 1), all: fitCurve(pgs.filter((g) => half(g.player) !== h), 3) }));
const players = [...byPlayer.entries()].filter(([, gs]) => gs[0]!.rating >= 1300);

// 1. Same players, same number of moves: K middlegame moves against K moves from every phase.
for (const K of [60, 150]) {
  const e = { mid: [] as number[], all: [] as number[] };
  let n = 0;
  for (const [name, gs] of players) {
    const mid = gs.flatMap((g) => g.moves.filter((m) => m.ph === 1).map((m) => m.loss)), all = gs.flatMap((g) => g.moves.map((m) => m.loss));
    if (mid.length < K) continue;
    n++;
    const c = curves[half(name)]!;
    for (let i = 0; i < 20; i++) {
      e.mid.push(c.mid.inv(mean(Array.from({ length: K }, () => mid[Math.floor(rnd() * mid.length)]!))) - gs[0]!.rating);
      e.all.push(c.all.inv(mean(Array.from({ length: K }, () => all[Math.floor(rnd() * all.length)]!))) - gs[0]!.rating);
    }
  }
  console.log(`${n} players rated 1300+ with ${K}+ middlegame moves, ${K} random moves each: RMS error, middlegame ${Math.round(rms(e.mid))}, every phase ${Math.round(rms(e.all))}`);
}
// 1b. Balanced positions only (the result still in doubt: best within ±12 discs), on a curve fitted on them.
{
  const bal = (g: PlayerGame): PlayerGame => ({ ...g, moves: g.moves.filter((m) => Math.abs(m.best) <= 12) });
  const cb = [0, 1].map((h) => fitCurve(pgs.filter((g) => half(g.player) !== h).map(bal), 1));
  for (const K of [60, 150]) {
    const e = { mid: [] as number[], bal: [] as number[] };
    let n = 0;
    for (const [name, gs] of players) {
      const mid = gs.flatMap((g) => g.moves.filter((m) => m.ph === 1).map((m) => m.loss));
      const b = gs.flatMap((g) => g.moves.filter((m) => m.ph === 1 && Math.abs(m.best) <= 12).map((m) => m.loss));
      if (b.length < K) continue;
      n++;
      for (let i = 0; i < 20; i++) {
        e.mid.push(curves[half(name)]!.mid.inv(mean(Array.from({ length: K }, () => mid[Math.floor(rnd() * mid.length)]!))) - gs[0]!.rating);
        e.bal.push(cb[half(name)]!.inv(mean(Array.from({ length: K }, () => b[Math.floor(rnd() * b.length)]!))) - gs[0]!.rating);
      }
    }
    console.log(`${n} players rated 1300+ with ${K}+ balanced middlegame moves, ${K} random moves each: RMS error, any middlegame position ${Math.round(rms(e.mid))}, balanced positions only ${Math.round(rms(e.bal))}`);
  }
  const all = pgs.flatMap((g) => g.moves.filter((m) => m.ph === 1));
  console.log(`  balanced: ${Math.round((100 * all.filter((m) => Math.abs(m.best) <= 12).length) / all.length)}% of middlegame moves`);
}
// 2. Whole games: every move of 1, 5 or 10 random games of a player.
for (const G of [1, 5, 10]) {
  const errs: number[] = [];
  let n = 0;
  for (const [name, gs] of players) {
    if (gs.length < Math.max(G, 3)) continue;
    n++;
    const c = curves[half(name)]!;
    for (let i = 0; i < 20; i++) { const pick = Array.from({ length: G }, () => gs[Math.floor(rnd() * gs.length)]!); errs.push(c.all.inv(mean(pick.flatMap((g) => g.moves.map((m) => m.loss)))) - gs[0]!.rating); }
  }
  console.log(`${n} players rated 1300+ with ${Math.max(G, 3)}+ games: every move of ${G} game${G > 1 ? 's' : ''} (about ${G * 28} moves): RMS error ${Math.round(rms(errs))}, 90% within ±${Math.round(q(errs.map(Math.abs), 0.9))}`);
}
