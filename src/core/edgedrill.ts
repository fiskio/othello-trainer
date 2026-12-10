import { EDGE_DRILL_KEY } from './edge-drill-key.ts';
import { edgeValue } from './edges.ts';

/**
 * The edge drill: edge decisions that come up often in tournament games and have a clear answer
 * (docs/plans/10-review.md). Each question is one edge, read from your side ('o' yours, 'x' theirs, '-' empty), and
 * two choices: an edge move or the quietest move elsewhere (S1's quiet moves), or two edge moves on it. The answer
 * is what was better in at least 3 of 4 tournament cases (EDGE_DRILL_KEY, from scripts/lessons/drillpick.ts); the
 * edge values (studies 9–10) explain it. Questions where only "the best move elsewhere" beats the edge move were
 * left out: that is true of almost any move, so it teaches nothing about edges.
 */
export interface EdgeOption {
  square: number | null; // 1–6 along the edge (corner to corner); null: the quietest move off this edge
  after: string;
  value: number; // typical change in your edge's value, in discs (0 when you play elsewhere)
}

export interface EdgeDrillItem {
  id: string;
  before: string;
  options: [EdgeOption, EdgeOption]; // in the order shown
  answer: number; // index into options: the one that was usually better
  record: { n: number; share: number; margin: number }; // tournament cases, how often the answer was better, by how much
}

/** Structures the drill draws on: the commonest edges (study 10: 50–100 carry most of the value). */
export const DRILL_EDGES = 100;

/** Your disc on edge square `i`, with the flips it makes along the edge (none elsewhere: the edge is all we see). */
export function playEdge(edge: string, i: number): string {
  const s = [...edge];
  s[i] = 'o';
  for (const dir of [-1, 1]) {
    let j = i + dir;
    const run: number[] = [];
    while (j >= 0 && j < 8 && s[j] === 'x') { run.push(j); j += dir; }
    if (run.length && j >= 0 && j < 8 && s[j] === 'o') for (const k of run) s[k] = 'o';
  }
  return s.join('');
}

const round = (v: number) => Math.round(v * 10) / 10;
/** Stable bits from a string: which answer is shown first, and whether the edge is shown mirrored. */
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const rev = (s: string) => [...s].reverse().join('');

function option(before: string, square: number | null): EdgeOption {
  if (square === null) return { square, after: before, value: 0 };
  const after = playEdge(before, square);
  return { square, after, value: round(edgeValue(after)! - edgeValue(before)!) };
}

/** Every question, in the drill's order: the commonest decisions first. */
export function edgeDrillItems(): EdgeDrillItem[] {
  return EDGE_DRILL_KEY.questions.map((q) => {
    const id = `edge:${q.before}>${q.choices[0] ?? '-'}|${q.choices[1] ?? '-'}`;
    const h = hash(id);
    // The key keeps one of each mirror pair; half the questions show the other, so both are learned.
    const shown = (o: EdgeOption): EdgeOption => (h & 2 ? { square: o.square === null ? null : 7 - o.square, after: rev(o.after), value: o.value } : o);
    const best = shown(option(q.before, q.choices[q.better]!)), other = shown(option(q.before, q.choices[1 - q.better]!));
    const options: [EdgeOption, EdgeOption] = h & 1 ? [other, best] : [best, other];
    return { id, before: h & 2 ? rev(q.before) : q.before, options, answer: options.indexOf(best), record: { n: q.n, share: q.share, margin: q.margin } };
  });
}

/** Squares along an edge, as a player reads them from the corner: corner, C, A, B, B, A, C, corner. */
export const EDGE_SQUARE_NAMES = ['corner', 'C-square', 'A-square', 'B-square', 'B-square', 'A-square', 'C-square', 'corner'];
