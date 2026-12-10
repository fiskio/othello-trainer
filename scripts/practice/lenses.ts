// Lens positions (docs/plans/11-shaping.md, B4 and B5): for each lens of src/core/lenses.ts, positions from the
// labelled rated games (scripts/lessons/rated.ts) where it decides (its moves average within a disc of best, and
// every other move loses more than 2) and decoys where it misleads (its moves lose more than 2 on average, and
// another move is within a disc). With them, how often players of each band get them right (find its move where it
// decides, avoid it on decoys) and what that recognition is worth a move. Guess-the-move and trial positions are left
// out, so every exercise stays a first try. Usage: npx tsx scripts/practice/lenses.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { count, initialPosition, isLegal, legalMoves, pass, play } from '../../src/core/board.ts';
import { LENSES } from '../../src/core/lenses.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import type { Lens, LensPosition } from '../../src/server/session.ts';
import { ratedOrder } from '../lessons/rated.ts';
import { D } from '../lessons/wthor.ts';

const OUT = path.resolve('data/practice/lenses.json');
const MISTAKE = 2;
const PER_KIND = 600; // positions kept per lens and kind: months of practice
const BANDS = [[0, 1200], [1200, 1500], [1500, 1800], [1800, 2100], [2100, 9999]] as const;
const boardsOf = (file: string, key: string) => {
  try { return new Set((JSON.parse(readFileSync(file, 'utf8'))[key] as { board: string }[]).map((x) => x.board)); } catch { return new Set<string>(); }
};
const excluded = new Set([...boardsOf('data/practice/judgment.json', 'positions'), ...boardsOf('data/practice/trials.json', 'trials')]);
const values = new Map<string, Record<string, Record<string, number>>>();
for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); values.set(r.key, r.v); }

type Acc = { find: number[]; findOf: number[]; reject: number[]; rejectOf: number[]; gain: number[] };
const acc = new Map<string, Acc>(LENSES.map((l) => [l.id, { find: BANDS.map(() => 0), findOf: BANDS.map(() => 0), reject: BANDS.map(() => 0), rejectOf: BANDS.map(() => 0), gain: BANDS.map(() => 0) }]));
const positions = new Map<string, LensPosition[]>(LENSES.map((l) => [l.id, []]));
const seen = new Map<string, Set<string>>(LENSES.map((l) => [l.id, new Set()]));
const bandMoves = BANDS.map(() => 0);
for (const g of ratedOrder()) {
  const v = values.get(g.key);
  if (!v) continue;
  let p = initialPosition(), ply = 0;
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const board = toEngineBoard(p), vals = v[board], legal = legalMoves(p), e = count(p.cells).empty;
    const rating = g.ratings[p.toMove === 1 ? 0 : 1];
    if (vals && ply >= 16 && e <= 44 && legal.length > 1 && legal.every((x) => vals[squareName(x)] !== undefined)) {
      const phase = e <= 14 ? 'end' : 'mid';
      const band = rating === null ? -1 : BANDS.findIndex(([a, b]) => rating >= a && rating < b);
      if (band >= 0) bandMoves[band]!++;
      const val = (x: number) => vals[squareName(x)]!;
      const top = Math.max(...legal.map(val));
      const loss = (x: number) => top - val(x);
      for (const lens of LENSES) {
        if (lens.phase !== 'both' && lens.phase !== phase) continue;
        const allowed = lens.allowed(p, legal);
        if (!allowed || allowed.length === legal.length) continue;
        const others = legal.filter((x) => !allowed.includes(x));
        const mean = allowed.reduce((s, x) => s + loss(x), 0) / allowed.length;
        const kind = mean <= 1 && Math.min(...others.map(loss)) > MISTAKE ? 'decides' : mean > MISTAKE && Math.min(...others.map(loss)) <= 1 ? 'decoy' : null;
        if (!kind) continue;
        const a = acc.get(lens.id)!, followed = allowed.includes(m);
        if (band >= 0) {
          if (kind === 'decides') { a.findOf[band]!++; if (followed) a.find[band]!++; else a.gain[band]! += loss(m) - mean; }
          else { a.rejectOf[band]!++; if (!followed) a.reject[band]!++; }
        }
        const ps = positions.get(lens.id)!, s = seen.get(lens.id)!;
        if (!excluded.has(board) && !s.has(board) && ps.filter((x) => x.kind === kind).length < PER_KIND) {
          s.add(board);
          ps.push({ board, values: Object.fromEntries(legal.map((x) => [squareName(x), val(x)])), kind, moves: allowed.map(squareName) });
        }
      }
    }
    p = play(p, m); ply++;
  }
}
// Mix the kinds and phases in a stable order (the app serves in file order).
let seed = 23;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const lenses: Lens[] = LENSES.map((l) => {
  const a = acc.get(l.id)!, ps = positions.get(l.id)!;
  for (let i = ps.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ps[i], ps[j]] = [ps[j]!, ps[i]!]; }
  const r = (x: number, n: number) => (n ? Math.round((100 * x) / n) / 100 : null);
  return {
    id: l.id,
    find: BANDS.map((_, b) => r(a.find[b]!, a.findOf[b]!)),
    reject: BANDS.map((_, b) => r(a.reject[b]!, a.rejectOf[b]!)),
    worth: BANDS.map((_, b) => Math.round((1000 * a.gain[b]!) / Math.max(1, bandMoves[b]!)) / 1000),
    positions: ps,
  };
});
writeFileSync(OUT, JSON.stringify({ source: 'WTHOR 2022–2025 rated games, engine level 16 (exact in the last 16 empties)', bands: BANDS, lenses }));
for (const l of lenses) {
  console.log(`${l.id.padEnd(15)} ${l.positions.filter((x) => x.kind === 'decides').length} decide, ${l.positions.filter((x) => x.kind === 'decoy').length} decoys; by band: find ${l.find.map((x) => x ?? '-').join('/')}, reject ${l.reject.map((x) => x ?? '-').join('/')}, worth ${l.worth.join('/')}`);
}
console.log(`→ ${path.relative(process.cwd(), OUT)}`);
