// Two-choice trials (docs/plans/11-shaping.md, B12): from the labelled rated games of scripts/lessons/rated.ts, every
// middlegame move by a rated player that lost more than 2 discs, paired with the best move. The app serves the ones
// made by players at the learner's level or the band above: the decisions people like them get wrong. Positions in
// the guess-the-move pool are left out, so its first tries stay first tries. Shuffled once; the app serves in order.
// Usage: npx tsx scripts/practice/trials.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { count, initialPosition, isLegal, legalMoves, pass, play } from '../../src/core/board.ts';
import { recommended } from '../../src/core/explain.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import type { Trial } from '../../src/server/session.ts';
import { ratedOrder } from '../lessons/rated.ts';
import { D } from '../lessons/wthor.ts';

const OUT = path.resolve('data/practice/trials.json');
const MISTAKE = 2;
const pool = new Set((JSON.parse(readFileSync('data/practice/judgment.json', 'utf8')) as { positions: { board: string }[] }).positions.map((p) => p.board));
const values = new Map<string, Record<string, Record<string, number>>>();
for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); values.set(r.key, r.v); }

const trials: Trial[] = [];
const seen = new Set<string>();
for (const g of ratedOrder()) {
  const v = values.get(g.key);
  if (!v) continue;
  let p = initialPosition();
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const board = toEngineBoard(p), vals = v[board], legal = legalMoves(p), e = count(p.cells).empty;
    const rating = g.ratings[p.toMove === 1 ? 0 : 1];
    if (vals && rating !== null && e >= 15 && e <= 44 && legal.length > 1 && !pool.has(board) && !seen.has(board) && legal.every((x) => vals[squareName(x)] !== undefined)) {
      const top = Math.max(...legal.map((x) => vals[squareName(x)]!));
      const mine = vals[squareName(m)]!;
      if (top - mine > MISTAKE) {
        const best = recommended(legal.filter((x) => vals[squareName(x)] === top), new Map(legal.map((x) => [x, vals[squareName(x)]!])));
        trials.push({ board, best: squareName(best), mistake: squareName(m), values: [top, mine], rating });
        seen.add(board);
      }
    }
    p = play(p, m);
  }
}
let seed = 17;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
for (let i = trials.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [trials[i], trials[j]] = [trials[j]!, trials[i]!]; }
writeFileSync(OUT, JSON.stringify({ source: 'WTHOR 2022–2025 rated games, engine level 16', trials }));
const bands = [[0, 1200], [1200, 1500], [1500, 1800], [1800, 2100], [2100, 9999]];
console.log(`${trials.length} trials → ${path.relative(process.cwd(), OUT)}; by the mover's band: ` + bands.map(([a, b]) => `${a}–${b === 9999 ? '' : b! - 1} ${trials.filter((t) => t.rating >= a! && t.rating < b!).length}`).join(', '));
