import { EDGE_VALUES } from './edge-values.ts';
import { edgeValue } from './edges.ts';

/**
 * The edge drill: the typical worth of edge structures, learned as vocabulary (docs/plans/09-curriculum-review.md,
 * study 10). Each item is one edge, read from your side ('o' yours, 'x' theirs, '-' empty), and two choices: an
 * edge move against leaving the edge alone, or two edge moves on it. Only such changes have a meaningful value,
 * since the values come from a judgment that compares moves within a position. Edges come from the most common
 * structures in tournament positions, commonest first; the two choices differ by at least MIN_GAP discs.
 */
export interface EdgeOption {
  square: number | null; // 1–6 along the edge (corner to corner); null: leave the edge alone
  after: string;
  value: number; // typical change in your edge value, in discs
}

export interface EdgeDrillItem {
  id: string;
  before: string;
  options: [EdgeOption, EdgeOption]; // in the order shown
  answer: number; // index into options
}

/** Structures the drill covers: the commonest edges (study 10: 50–100 carry most of the value). */
export const DRILL_EDGES = 100;
const MIN_GAP = 2;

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

function item(before: string, a: EdgeOption, b: EdgeOption): EdgeDrillItem {
  const id = `edge:${before}>${a.square ?? '-'}|${b.square ?? '-'}`;
  const h = hash(id);
  // The value table keeps one of each mirror pair; half the items show the other, so both are learned.
  const m = (o: EdgeOption): EdgeOption => (h & 2 ? { square: o.square === null ? null : 7 - o.square, after: rev(o.after), value: o.value } : o);
  const best = m(a.value > b.value ? a : b), other = m(a.value > b.value ? b : a);
  const options: [EdgeOption, EdgeOption] = h & 1 ? [other, best] : [best, other];
  return { id, before: h & 2 ? rev(before) : before, options, answer: options.indexOf(best) };
}

/**
 * Up to two items per edge: the best edge move against leaving the edge alone, when they differ enough; and the
 * best against the closest edge move that is clearly worse.
 */
export function edgeDrillItems(): EdgeDrillItem[] {
  const out: EdgeDrillItem[] = [];
  const edges = [...EDGE_VALUES.patterns].sort((x, y) => y.seen - x.seen).slice(0, DRILL_EDGES);
  for (const { edge: before } of edges) {
    const v0 = edgeValue(before)!;
    const moves: EdgeOption[] = [];
    for (let i = 1; i <= 6; i++) {
      if (before[i] !== '-') continue;
      const after = playEdge(before, i), v = edgeValue(after);
      if (v !== null) moves.push({ square: i, after, value: round(v - v0) });
    }
    if (!moves.length) continue;
    moves.sort((x, y) => y.value - x.value);
    const best = moves[0]!, leave: EdgeOption = { square: null, after: before, value: 0 };
    if (Math.abs(best.value) >= MIN_GAP) out.push(item(before, best, leave));
    const rival = moves.slice(1).filter((m) => best.value - m.value >= MIN_GAP).sort((x, y) => x.value - y.value).pop();
    // The closest clearly worse move (sorting ascending then popping gives the highest value of those).
    if (rival) out.push(item(before, best, rival));
  }
  return out;
}

/** Squares along an edge, as a player reads them from the corner: corner, C, A, B, B, A, C, corner. */
export const EDGE_SQUARE_NAMES = ['corner', 'C-square', 'A-square', 'B-square', 'B-square', 'A-square', 'C-square', 'corner'];
