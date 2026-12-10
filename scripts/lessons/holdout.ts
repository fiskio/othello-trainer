// Does the edge drill fix mistakes players make? In guess-the-move positions, for each of the drill's decisions
// that applies (both choices playable): how often tournament players of each band chose the worse one, against a
// random legal move and the S2 rules bot (bots.ts). Two kinds: the worse choice is an edge square ("don't play
// it"), or it is the quietest move elsewhere ("play the edge move instead"). This is also the base rate a hold-out
// experiment on one learner would have to move. Usage: npx tsx scripts/lessons/holdout.ts
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { initialPosition, isLegal, legalMoves, pass, play, type Position } from '../../src/core/board.ts';
import { EDGE_DRILL_KEY } from '../../src/core/edge-drill-key.ts';
import { EDGES, edgeString } from '../../src/core/edges.ts';
import { openness } from '../../src/core/features.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import { s2 } from './bots.ts';
import { ratedOrder } from './rated.ts';
import { D } from './wthor.ts';

const poolValues = new Map((JSON.parse(readFileSync('data/practice/judgment.json', 'utf8')) as { positions: { board: string; values: Record<string, number> }[] }).positions.map((p) => [p.board, p.values]));
const pool = new Set(poolValues.keys());
const by = new Map<string, typeof EDGE_DRILL_KEY.questions>();
for (const q of EDGE_DRILL_KEY.questions) by.set(q.before, [...(by.get(q.before) ?? []), q]);
type Decision = { kind: 0 | 1; worse: number[]; better: number[] }; // kind 0: the worse choice is an edge square; 1: the quietest move elsewhere
function decisions(p: Position): Decision[] {
  const legal = legalMoves(p), out: Decision[] = [];
  for (const edge of EDGES) for (const line of [edge.line, [...edge.line].reverse()]) {
    for (const q of by.get(edgeString(p.cells, line, p.toMove)) ?? []) {
      const off = legal.filter((m) => !(line as readonly number[]).includes(m));
      const quiet = off.length ? off.filter((m) => openness(p, m) === Math.min(...off.map((x) => openness(p, x)))) : [];
      const movesOf = (c: number | null) => (c === null ? quiet : legal.includes(line[c]!) ? [line[c]!] : []);
      const worse = movesOf(q.choices[1 - q.better]!), better = movesOf(q.choices[q.better]!);
      if (worse.length && better.length) out.push({ kind: q.choices[1 - q.better] === null ? 1 : 0, worse, better });
    }
  }
  return out;
}
const keys = new Set<string>();
for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
  for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) keys.add(JSON.parse(line).key);
const BANDS = [[0, 1200], [1200, 1500], [1500, 1800], [1800, 2100], [2100, 9999]] as const;
const human = [0, 1].map(() => BANDS.map(() => ({ n: 0, bad: 0 })));
// Discs a move each band would save by following the drill: where they played a worse choice, the better one.
const saved = BANDS.map(() => ({ positions: 0, discs: 0, loss: 0, byKind: [0, 0] }));
const random = [0, 1].map(() => ({ n: 0, bad: 0 })), bot = [0, 1].map(() => ({ n: 0, bad: 0 }));
let positions = 0;
const count = [0, 0];
const seen = new Set<string>();
for (const g of ratedOrder()) {
  if (!keys.has(g.key)) continue;
  let p = initialPosition();
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const b = toEngineBoard(p);
    if (pool.has(b) && !seen.has(b)) {
      seen.add(b); positions++;
      const ds = decisions(p), legal = legalMoves(p), pick = s2(p);
      const r = g.ratings[p.toMove === 1 ? 0 : 1];
      const k = r === null ? -1 : BANDS.findIndex(([lo, hi]) => r >= lo && r < hi);
      if (k >= 0) {
        const v = poolValues.get(b)!, val = (x: number) => v[squareName(x)]!;
        const best = Math.max(...Object.values(v));
        let mine = m;
        for (const d of ds) if (d.worse.includes(mine)) {
          const to = d.better.reduce((x, y) => (val(y) > val(x) ? y : x)); // the best of the better choice's moves
          saved[k]!.byKind[d.kind]! += val(to) - val(mine);
          mine = to;
        }
        saved[k]!.positions++; saved[k]!.discs += val(mine) - val(m); saved[k]!.loss += best - val(m);
      }
      for (const d of ds) {
        count[d.kind]!++;
        random[d.kind]!.n++; random[d.kind]!.bad += d.worse.length / legal.length;
        bot[d.kind]!.n++; bot[d.kind]!.bad += pick.filter((x) => d.worse.includes(x)).length / pick.length;
        if (k >= 0) { human[d.kind]![k]!.n++; if (d.worse.includes(m)) human[d.kind]![k]!.bad++; }
      }
    }
    p = play(p, m);
  }
}
console.log('Following every drill answer that applies, discs saved a middlegame move (and the band\'s own loss): ' + BANDS.map(([a, b], i) => `${a}–${b === 9999 ? '' : b - 1} ${(saved[i]!.discs / saved[i]!.positions).toFixed(3)} (of ${(saved[i]!.loss / saved[i]!.positions).toFixed(2)}; edge squares ${(saved[i]!.byKind[0]! / saved[i]!.positions).toFixed(3)}, edge moves ${(saved[i]!.byKind[1]! / saved[i]!.positions).toFixed(3)})`).join(', '));
const pct = (x: { n: number; bad: number }) => `${Math.round((100 * x.bad) / x.n)}%`;
console.log(`${positions} pool positions.`);
for (const kind of [0, 1]) {
  console.log(`\n${kind === 0 ? '"Don\'t play this edge square"' : '"Play the edge move, not your quietest move elsewhere"'}: ${(count[kind]! / positions).toFixed(2)} decisions a position (about ${Math.round((8 * 30 * count[kind]!) / positions)} a month at 8 positions a day)`);
  console.log(`  the worse choice is played by: a random move ${pct(random[kind]!)}, the S2 rules bot ${pct(bot[kind]!)}, players ` + BANDS.map(([a, b], i) => `${a}–${b === 9999 ? '' : b - 1} ${pct(human[kind]![i]!)} of ${human[kind]![i]!.n}`).join(', '));
}
