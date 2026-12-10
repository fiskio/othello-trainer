// Endgame positions (docs/plans/11-shaping.md, B6): the last 14 empties of the labelled rated games
// (scripts/lessons/rated.ts), every legal move valued exactly. With them, the discs players of each band lose a move
// at each number of empties, so a learner's endgame level can be read at the ladder's depth rather than on a curve
// fitted to the natural mix of depths. Positions used by guess the move, trials or lenses are left out.
// Usage: npx tsx scripts/practice/endgames.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { count, initialPosition, isLegal, legalMoves, pass, play } from '../../src/core/board.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import type { EndgamePosition } from '../../src/server/session.ts';
import { ratedOrder } from '../lessons/rated.ts';
import { D } from '../lessons/wthor.ts';

const OUT = path.resolve('data/practice/endgames.json');
const PER_DEPTH = 1000; // positions kept per number of empties
const BANDS = [[0, 1200], [1200, 1500], [1500, 1800], [1800, 2100], [2100, 9999]] as const;
const read = (file: string) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const excluded = new Set<string>([
  ...((read('data/practice/judgment.json')?.positions ?? []) as { board: string }[]).map((x) => x.board),
  ...((read('data/practice/trials.json')?.trials ?? []) as { board: string }[]).map((x) => x.board),
  ...((read('data/practice/lenses.json')?.lenses ?? []) as { positions: { board: string }[] }[]).flatMap((l) => l.positions.map((x) => x.board)),
]);
const values = new Map<string, Record<string, Record<string, number>>>();
for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); values.set(r.key, r.v); }

const loss = Array.from({ length: 15 }, () => BANDS.map(() => ({ sum: 0, n: 0 })));
const ratings = BANDS.map(() => ({ sum: 0, n: 0 }));
const byDepth = new Map<number, EndgamePosition[]>();
const seen = new Set<string>();
for (const g of ratedOrder()) {
  const v = values.get(g.key);
  if (!v) continue;
  let p = initialPosition();
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const board = toEngineBoard(p), vals = v[board], legal = legalMoves(p), e = count(p.cells).empty;
    if (vals && e <= 14 && legal.length > 1 && legal.every((x) => vals[squareName(x)] !== undefined)) {
      const top = Math.max(...legal.map((x) => vals[squareName(x)]!));
      const r = g.ratings[p.toMove === 1 ? 0 : 1];
      const b = r === null ? -1 : BANDS.findIndex(([lo, hi]) => r >= lo && r < hi);
      if (b >= 0) { loss[e]![b]!.sum += top - vals[squareName(m)]!; loss[e]![b]!.n++; ratings[b]!.sum += r!; ratings[b]!.n++; }
      const at = byDepth.get(e) ?? [];
      if (!excluded.has(board) && !seen.has(board) && at.length < PER_DEPTH) {
        seen.add(board);
        at.push({ board, values: Object.fromEntries(legal.map((x) => [squareName(x), vals[squareName(x)]!])), empties: e });
        byDepth.set(e, at);
      }
    }
    p = play(p, m);
  }
}
let seed = 29;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const positions = [...byDepth.values()].flat();
for (let i = positions.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [positions[i], positions[j]] = [positions[j]!, positions[i]!]; }
const bandLoss = loss.map((bs) => bs.map((x) => (x.n ? Math.round((100 * x.sum) / x.n) / 100 : null)));
const bandN = loss.map((bs) => bs.map((x) => x.n));
const bandRatings = ratings.map((x) => Math.round(x.sum / Math.max(1, x.n)));
writeFileSync(OUT, JSON.stringify({ source: 'WTHOR 2022–2025 rated games, exact values', bands: BANDS, bandRatings, bandLoss, bandN, positions }));
console.log(`${positions.length} positions → ${path.relative(process.cwd(), OUT)}; mean band ratings ${bandRatings.join('/')}`);
for (let e = 1; e <= 14; e++) console.log(`  ${String(e).padStart(2)} empties: ${byDepth.get(e)?.length ?? 0} positions; discs lost a move by band ${bandLoss[e]!.map((x) => x ?? '-').join(' / ')} (n ${bandN[e]!.join('/')})`);
