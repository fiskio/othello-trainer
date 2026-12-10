// Opening positions and the repertoire (docs/plans/11-shaping.md, B7; docs/plans/10-review.md §5). From the first 8
// moves each (16 plies) of rated games:
// - the pool: one random position from each labelled game (scripts/lessons/rated.ts), every legal move valued at
//   level 16, in that order, so first tries are a natural sample for the opening level;
// - for every position: how often it occurs in all rated games of 2022–2025, its rank, and what players rated 2100+
//   chose there;
// - the repertoire move of the 300 commonest: what 2100+ players chose most among moves within 2 discs of best.
// Usage: npx tsx scripts/practice/openings.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { initialPosition, isLegal, legalMoves, pass, play } from '../../src/core/board.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import type { OpeningPosition } from '../../src/server/session.ts';
import { ratedOrder } from '../lessons/rated.ts';
import { D } from '../lessons/wthor.ts';

const OUT = path.resolve('data/practice/openings.json');
const PLIES = 16;
const REPERTOIRE = 300;
const STRONG = 2100;
// The starting position isn't a choice: its four moves are the same by symmetry (WTHOR stores every game from f5).
const START = toEngineBoard(initialPosition());

// Every rated game: how often each opening position occurs, and what strong players chose there.
const freq = new Map<string, number>();
const strong = new Map<string, Map<string, number>>();
const games = ratedOrder();
for (const g of games) {
  let p = initialPosition();
  for (const m of g.moves.slice(0, PLIES)) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    if (legalMoves(p).length > 1 && toEngineBoard(p) !== START) {
      const b = toEngineBoard(p);
      freq.set(b, (freq.get(b) ?? 0) + 1);
      const r = g.ratings[p.toMove === 1 ? 0 : 1];
      if (r !== null && r >= STRONG) {
        const c = strong.get(b) ?? new Map<string, number>();
        c.set(squareName(m), (c.get(squareName(m)) ?? 0) + 1);
        strong.set(b, c);
      }
    }
    p = play(p, m);
  }
}
const ranked = [...freq].sort((a, b) => b[1] - a[1]);
const rank = new Map(ranked.map(([b], i) => [b, i + 1]));

// Values from the labelled games.
const values = new Map<string, Record<string, Record<string, number>>>();
for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); values.set(r.key, r.v); }
const valued = new Map<string, Record<string, number>>();
for (const g of games) {
  const v = values.get(g.key);
  if (!v) continue;
  let p = initialPosition();
  for (const m of g.moves.slice(0, PLIES)) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const b = toEngineBoard(p), vals = v[b];
    if (vals && b !== START && legalMoves(p).length > 1 && legalMoves(p).every((x) => vals[squareName(x)] !== undefined)) valued.set(b, Object.fromEntries(legalMoves(p).map((x) => [squareName(x), vals[squareName(x)]!])));
    p = play(p, m);
  }
}

const entry = (board: string): OpeningPosition => {
  const vals = valued.get(board)!;
  const top = Math.max(...Object.values(vals));
  const choices = Object.fromEntries([...(strong.get(board) ?? new Map())].sort((a, b) => b[1] - a[1]));
  const r = rank.get(board)!;
  const good = Object.entries(choices).filter(([m]) => (vals[m] ?? -99) >= top - 2);
  return { board, values: vals, rank: r, seen: freq.get(board)!, choices, repertoire: r <= REPERTOIRE ? (good[0]?.[0] ?? null) : null };
};

// The pool: one random opening position per labelled game, in game order (a natural sample); then any repertoire
// positions not drawn, commonest first, so all 300 can be practised.
let seed = 37;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pool: OpeningPosition[] = [];
const inPool = new Set<string>();
for (const g of games) {
  if (!values.has(g.key)) continue;
  let p = initialPosition();
  const boards: string[] = [];
  for (const m of g.moves.slice(0, PLIES)) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const b = toEngineBoard(p);
    if (valued.has(b)) boards.push(b);
    p = play(p, m);
  }
  const b = boards[Math.floor(rnd() * boards.length)];
  if (b && !inPool.has(b)) { inPool.add(b); pool.push(entry(b)); }
}
for (const [b] of ranked.slice(0, REPERTOIRE)) if (valued.has(b) && !inPool.has(b)) { inPool.add(b); pool.push(entry(b)); }

writeFileSync(OUT, JSON.stringify({ source: 'WTHOR 2022–2025 rated games; values at engine level 16; choices of players rated 2100+', positions: pool }));
const rep = pool.filter((p) => p.repertoire);
console.log(`${pool.length} opening positions → ${path.relative(process.cwd(), OUT)}; ${rep.length} of the ${REPERTOIRE} commonest have a repertoire move; ${ranked.length} distinct positions in ${games.length} games`);
console.log('commonest:', ranked.slice(0, 5).map(([b, n]) => { const e = pool.find((p) => p.board === b); return `#${rank.get(b)} (${n}×) → ${e?.repertoire ?? '?'}`; }).join(', '));
