import { describe, expect, it } from 'vitest';
import { MIN_JUDGED, estimate, lossAt, lossOf, scaleSd, wofFromLoss } from './judgment.ts';
import { WOF_SCALE } from './wof-scale.ts';

describe('judgment scale', () => {
  it('falls steadily with rating in every phase, so each loss has one rating', () => {
    for (const phase of ['opening', 'middlegame', 'endgame', 'all'] as const)
      for (let r = 500; r < 2700; r += 50) expect(lossAt(r + 50, phase)).toBeLessThan(lossAt(r, phase));
  });

  it('maps a loss back to the rating that loses it', () => {
    for (const r of [900, 1300, 1700, 2100, 2400]) expect(Math.abs(wofFromLoss(lossAt(r)) - r)).toBeLessThanOrEqual(10);
    expect(wofFromLoss(lossAt(1500, 'endgame'), 'endgame')).toBe(1500);
  });

  it('extends past the fitted ratings and stays within the rating range', () => {
    expect(wofFromLoss(lossAt(WOF_SCALE.range.low) + 0.5)).toBeLessThan(WOF_SCALE.range.low);
    expect(wofFromLoss(lossAt(WOF_SCALE.range.high) - 0.1)).toBeGreaterThan(WOF_SCALE.range.high);
    expect(wofFromLoss(30)).toBe(500);
    expect(wofFromLoss(0)).toBe(2700);
  });

  it('scores a move by the discs it loses against the best', () => {
    const v = { c4: 4, d3: -2, e6: 4 };
    expect(lossOf(v, 'c4')).toBe(0);
    expect(lossOf(v, 'd3')).toBe(6);
    expect(lossOf(v, 'a1')).toBeNull();
  });

  it('estimates a level only from enough positions, with a range that narrows as they add up', () => {
    const losses = (n: number) => Array.from({ length: n }, (_, i) => [0, 2, 4, 8, 3.3][i % 5]!); // mean 3.46
    expect(estimate(losses(MIN_JUDGED - 1))).toBeNull();
    const few = estimate(losses(40))!, many = estimate(losses(400))!;
    expect(few.loss).toBeCloseTo(3.46, 2);
    expect(few.wof).toBe(wofFromLoss(3.46));
    expect(few.low).toBeLessThan(few.wof);
    expect(few.high).toBeGreaterThan(few.wof);
    expect(many.high - many.low).toBeLessThan((few.high - few.low) / 1.5);
    // The scale's own uncertainty stays in the range however many positions there are.
    expect(many.high - many.low).toBeGreaterThanOrEqual(Math.floor(2 * 1.645 * scaleSd(many.wof) / 10) * 10 - 10);
    expect(few.below).toBeNull();
  });

  it('says only "below" the floor, where loss hardly separates ratings', () => {
    const weak = estimate(Array.from({ length: 60 }, (_, i) => [3, 6, 9][i % 3]!))!; // 6 discs a move
    expect(weak.wof).toBeLessThan(WOF_SCALE.floor);
    expect(weak.below).toBe(WOF_SCALE.floor);
  });
});
