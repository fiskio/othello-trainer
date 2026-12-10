import { describe, expect, it } from 'vitest';
import { MIDGAME_SCALE, MIN_JUDGED, estimate, lossOf, wofFromLoss } from './judgment.ts';

describe('judgment scale', () => {
  it('maps each band’s middlegame loss to its rating, and interpolates between bands', () => {
    for (const [loss, wof] of MIDGAME_SCALE) expect(wofFromLoss(loss)).toBe(Math.round(wof / 10) * 10);
    expect(wofFromLoss((4.26 + 3.18) / 2)).toBe(1530); // halfway between 1393 and 1669
  });

  it('extends past the ends and stays within the rating range', () => {
    expect(wofFromLoss(7)).toBeLessThan(960);
    expect(wofFromLoss(1)).toBeGreaterThan(2300);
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
    expect(many.high - many.low).toBeLessThan((few.high - few.low) / 2);
  });
});
