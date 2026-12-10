// What is the edge drill's knowledge worth in play? On held-out middlegame positions (2022–2025), the S2 rules bot
// (scripts/lessons/bots.ts) is compared with the same bot that also follows every drill question that applies: when
// its choice is the drill's worse option and the better one can be played, it plays the better one. Same method as
// study 9 (docs/plans/09-curriculum-review.md). Usage: npx tsx scripts/lessons/drillvalue.ts
import { count, legalMoves } from '../../src/core/board.ts';
import { EDGE_DRILL_KEY } from '../../src/core/edge-drill-key.ts';
import { EDGES, edgeString } from '../../src/core/edges.ts';
import { openness } from '../../src/core/features.ts';
import { wofFromLoss } from '../../src/core/judgment.ts';
import { fromEngineBoard, squareName } from '../../src/core/notation.ts';
import { s2 } from './bots.ts';
import { load } from './drillpick.ts';

const values = load(/^(test|rated)-.+\.jsonl$/, true);
const by = new Map<string, typeof EDGE_DRILL_KEY.questions>();
for (const q of EDGE_DRILL_KEY.questions) by.set(q.before, [...(by.get(q.before) ?? []), q]);
let n = 0, lossS2 = 0, lossDrill = 0, changed = 0, gainWhenChanged = 0;
for (const [b, v] of values) {
  const pos = fromEngineBoard(b);
  const e = count(pos.cells).empty;
  if (e < 15 || e > 44) continue;
  const legal = legalMoves(pos);
  if (legal.length < 2 || !legal.every((m) => v[squareName(m)] !== undefined)) continue;
  const top = Math.max(...legal.map((m) => v[squareName(m)]!));
  const loss = (ms: number[]) => ms.reduce((a, m) => a + top - v[squareName(m)]!, 0) / ms.length;
  let pick = s2(pos);
  const before = pick;
  for (const edge of EDGES) for (const line of [edge.line, [...edge.line].reverse()]) {
    for (const q of by.get(edgeString(pos.cells, line, pos.toMove)) ?? []) {
      // The moves each choice stands for: an edge square, or the quietest moves off this edge.
      const off = legal.filter((m) => !(line as readonly number[]).includes(m));
      const quiet = off.length ? off.filter((m) => openness(pos, m) === Math.min(...off.map((x) => openness(pos, x)))) : [];
      const movesOf = (c: number | null) => (c === null ? quiet : legal.includes(line[c]!) ? [line[c]!] : []);
      const better = movesOf(q.choices[q.better]!), worse = movesOf(q.choices[1 - q.better]!);
      if (!better.length || !worse.length) continue;
      if (pick.some((m) => worse.includes(m))) pick = better;
    }
  }
  n++; lossS2 += loss(before); lossDrill += loss(pick);
  if (pick !== before) { changed++; gainWhenChanged += loss(before) - loss(pick); }
}
console.log(`${n} held-out middlegame positions.`);
console.log(`S2 rules: ${(lossS2 / n).toFixed(2)} discs lost a move (about WOF ${wofFromLoss(lossS2 / n)})`);
console.log(`S2 rules + the edge drill: ${(lossDrill / n).toFixed(2)} (about WOF ${wofFromLoss(lossDrill / n)})`);
console.log(`the drill changes the move in ${Math.round((100 * changed) / n)}% of positions, gaining ${(gainWhenChanged / Math.max(1, changed)).toFixed(2)} discs each time`);
