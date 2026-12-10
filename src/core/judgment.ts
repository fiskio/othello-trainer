/**
 * Middlegame judgment ("guess the move"), measured on the WOF scale.
 *
 * Positions are middlegame positions from tournament games (WTHOR 2022–2025), every legal move valued by the
 * engine (scripts/practice/judgment.ts). A learner's first try on each is scored by discs lost against the best
 * move: the measure on which players of each WOF band were profiled in those same games
 * (docs/plans/09-curriculum-review.md, study 1). Positions are served at random, as games serve them: what humans
 * find hard isn't what a smooth bot finds hard (study 8), so a ramp of easy positions would bias the scale.
 */
export interface JudgmentPosition {
  board: string; // engine format
  values: Record<string, number>; // every legal move: final disc difference for the side to move
}

/** Discs lost per middlegame move by players of each WOF band, and the bands' mean ratings (study 1). */
export const MIDGAME_SCALE: readonly (readonly [loss: number, wof: number])[] = [[6.17, 961], [4.26, 1393], [3.18, 1669], [2.24, 1960], [1.49, 2293]];
const WOF_FLOOR = 500;
const WOF_CEILING = 2700;

/** The WOF rating whose players lose `loss` discs per middlegame move: linear between bands, extended past the ends. */
export function wofFromLoss(loss: number): number {
  const s = MIDGAME_SCALE;
  let i = s.findIndex(([l], k) => k < s.length - 1 && loss >= s[k + 1]![0]);
  if (i < 0) i = s.length - 2; // better than the best band
  const [l0, w0] = s[i]!, [l1, w1] = s[i + 1]!;
  const w = w0 + ((loss - l0) * (w1 - w0)) / (l1 - l0);
  return Math.round(Math.min(WOF_CEILING, Math.max(WOF_FLOOR, w)) / 10) * 10;
}

/** Discs lost by playing `move` rather than the best move. */
export function lossOf(values: Record<string, number>, move: string): number | null {
  const v = values[move];
  if (v === undefined) return null;
  return Math.max(...Object.values(values)) - v;
}

/** A level estimate needs at least this many positions; below it the range is wider than two bands. */
export const MIN_JUDGED = 30;

export interface Estimate {
  n: number;
  loss: number; // mean discs lost per move
  wof: number;
  low: number; // 90% range
  high: number;
}

/**
 * Mean loss and its WOF equivalent, with a 90% range from the spread of the losses (a normal approximation for
 * the mean). Only the positions' sampling is in the range: the scale itself rests on 50 games per band.
 */
export function estimate(losses: number[]): Estimate | null {
  const n = losses.length;
  if (n < MIN_JUDGED) return null;
  const mean = losses.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(losses.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const half = (1.645 * sd) / Math.sqrt(n);
  return { n, loss: Math.round(mean * 100) / 100, wof: wofFromLoss(mean), low: wofFromLoss(mean + half), high: wofFromLoss(Math.max(0, mean - half)) };
}

/** Positions in the recent estimate: about three weeks at a session's eight. */
export const RECENT_JUDGED = 150;
