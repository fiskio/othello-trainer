// WTHOR tournament games (ffothello.org) joined to WOF ratings (worldothello.org), for the studies.
// Files in data/wthor/: WTH_<year>.wtb, WTHOR.JOU, joueurs.txt. Games are kept when both players have a
// rating in the same band, shuffled per band with a fixed seed, so the studies all see the same sample.
import { readFileSync } from 'node:fs';
import path from 'node:path';

export const D = path.resolve('data/wthor');
export const BANDS = [[0, 1200], [1200, 1500], [1500, 1800], [1800, 2100], [2100, 9999]] as const;
export const bandOf = (r: number) => BANDS.findIndex(([lo, hi]) => r >= lo && r < hi);
export const label = (b: number) => (b === 0 ? '<1200' : b === BANDS.length - 1 ? '2100+' : `${BANDS[b]![0]}–${BANDS[b]![1] - 1}`);
export type Game = { moves: number[]; band: number; ratings: [number, number] };

/** The first `per` games of each band, and the generator, for further sampling in the same sequence. */
export function loadGames(per: number, years: string[]) {
  const norm = (s: string) => s.normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
  const jou = readFileSync(path.join(D, 'WTHOR.JOU'));
  const names = Array.from({ length: (jou.length - 16) / 20 }, (_, i) => jou.subarray(16 + 20 * i, 36 + 20 * i).toString('latin1').split('\0')[0]!);
  const rating = new Map<string, number>();
  for (const line of readFileSync(path.join(D, 'joueurs.txt'), 'latin1').split('\n')) {
    const m = /^\s*\d+\s+([^,]+),\s*(.*?)\s+%_<(\d+)>/.exec(line);
    if (m) rating.set(norm(m[1]! + m[2]!), Number(m[3]));
  }
  const pool: Game[][] = BANDS.map(() => []);
  for (const y of years) {
    const f = readFileSync(path.join(D, `WTH_${y}.wtb`));
    const n = f.readUInt32LE(4);
    for (let i = 0; i < n; i++) {
      const r = f.subarray(16 + 68 * i, 84 + 68 * i);
      const rb = rating.get(norm(names[r.readInt16LE(2)] ?? '')), rw = rating.get(norm(names[r.readInt16LE(4)] ?? ''));
      if (!rb || !rw || bandOf(rb) !== bandOf(rw)) continue; // both players in the same band
      const moves = [...r.subarray(8, 68)].filter((x) => x > 0).map((x) => (Math.floor(x / 10) - 1) * 8 + (x % 10) - 1);
      pool[bandOf(rb)]!.push({ moves, band: bandOf(rb), ratings: [rb, rw] });
    }
  }
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  // Fisher–Yates per band, so a larger sample extends a smaller one.
  for (const g of pool) for (let i = g.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [g[i], g[j]] = [g[j]!, g[i]!]; }
  return { games: pool.flatMap((g) => g.slice(0, per)), available: pool.map((g) => g.length), rnd };
}
