import { WOF_SCALE } from './wof-scale.ts';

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

export type Phase = keyof typeof WOF_SCALE.phases;
const WOF_FLOOR = 500;
const WOF_CEILING = 2700;
const x = (wof: number) => (wof - 1700) / 1000;

/**
 * Discs lost per move by players rated `wof` in a phase: the curve scripts/lessons/scale.ts fitted on rated
 * tournament games (docs/plans/10-review.md). Past the ratings it was fitted on, it carries on along its slope there.
 */
export function lossAt(wof: number, phase: Phase = 'middlegame'): number {
  const { a, b, c } = WOF_SCALE.phases[phase];
  const x0 = Math.min(x(WOF_SCALE.range.high), Math.max(x(WOF_SCALE.range.low), x(wof)));
  return Math.exp(a + b * x0 + c * x0 * x0 + (b + 2 * c * x0) * (x(wof) - x0));
}

/** The rating whose players lose `loss` a move, unrounded, within the floor and ceiling (the curve falls throughout). */
function ratingFor(loss: number, phase: Phase): number {
  let lo = WOF_FLOOR, hi = WOF_CEILING;
  if (lossAt(lo, phase) <= loss) return lo;
  if (lossAt(hi, phase) >= loss) return hi;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (lossAt(mid, phase) > loss) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
const round10 = (r: number) => Math.round(r / 10) * 10;

/** The WOF rating whose players lose `loss` discs per move in that phase, to the nearest 10. */
export const wofFromLoss = (loss: number, phase: Phase = 'middlegame') => round10(ratingFor(loss, phase));

/** The scale's own uncertainty at a rating (SD, rating points), interpolated from scale.ts's resampling. */
export function scaleSd(wof: number, phase: Phase = 'middlegame'): number {
  const t = WOF_SCALE.phases[phase].scaleSd;
  if (wof <= t[0]![0]) return t[0]![1];
  for (let i = 1; i < t.length; i++) if (wof <= t[i]![0]) return t[i - 1]![1] + ((wof - t[i - 1]![0]) * (t[i]![1] - t[i - 1]![1])) / (t[i]![0] - t[i - 1]![0]);
  return t.at(-1)![1];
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
  low: number; // 90% range for the level: the positions' spread and the scale's own uncertainty
  high: number;
  spread: number | null; // how far players' ratings spread around a level (SD): openings, endgames and the clock count too
  below: number | null; // set when the level is under the scale's floor: loss there hardly separates ratings
}

/**
 * Mean loss and its WOF equivalent, with a 90% range: the positions' spread (a normal approximation for the mean,
 * carried through the curve) and the scale's own uncertainty at that rating. It is a range for the level of play in
 * that phase; players at the same level have ratings `spread` either side of it.
 */
export function estimate(losses: number[], phase: Phase = 'middlegame'): Estimate | null {
  const n = losses.length;
  if (n < MIN_JUDGED) return null;
  const mean = losses.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(losses.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const r = ratingFor(mean, phase);
  const se = Math.abs(ratingFor(Math.max(0, mean - sd / Math.sqrt(n)), phase) - ratingFor(mean + sd / Math.sqrt(n), phase)) / 2;
  const half = 1.645 * Math.sqrt(se ** 2 + scaleSd(r, phase) ** 2);
  return {
    n, loss: Math.round(mean * 100) / 100, wof: round10(r),
    low: round10(Math.max(WOF_FLOOR, r - half)), high: round10(Math.min(WOF_CEILING, r + half)),
    spread: WOF_SCALE.phases[phase].personSd,
    below: r < WOF_SCALE.floor ? WOF_SCALE.floor : null,
  };
}

/** Positions in the recent estimate: about three weeks at a session's eight. */
export const RECENT_JUDGED = 150;
