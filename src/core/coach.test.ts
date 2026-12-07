import { describe, expect, it } from 'vitest';
import { legalMoves, type Position } from './board.ts';
import { cornersGiven, judge, opportunities, type Values } from './coach.ts';
import { LESSONS } from './lessons.ts';
import { parseSquare, squareName } from './notation.ts';

/** The board of a lesson's "try it" step (these positions and their engine values were checked). */
const lessonBoard = (id: string, nth = 0): Position => LESSONS.find((l) => l.id === id)!.steps.filter((s) => s.try)[nth]!.board!;
const values = (pos: Position, known: Record<string, number>, rest = 0): Values =>
  new Map(legalMoves(pos).map((m) => [m, known[squareName(m)] ?? rest]));
const sq = parseSquare;
const ctx = { ply: 20 };

describe('game checks', () => {
  it('corners: missing a free corner is a miss, taking it a hit', () => {
    const pos = lessonBoard('corners');
    // Level-21 values from the lesson check.
    const v = values(pos, { a1: 33, e2: 11, f2: 0, b3: -6, f4: -7, g6: -7, f3: -13, g5: -13, e7: -24, f7: -25, b2: -25 });
    expect(judge(pos, v, ['corners'], sq('a1'), ctx).verdict).toBe('hit');
    const miss = judge(pos, v, ['corners'], sq('e2'), ctx);
    expect(miss.verdict).toBe('miss');
    expect(miss.opp!.explain(sq('e2'))).toBe('a1 was there to take, and a disc in a corner can never be flipped. The engine rates e2 22 discs worse than a1.');
    expect(miss.opp!.hint(sq('e2'))).not.toContain('a1'); // the hint doesn't give the answer away
  });

  it('only judges units that are active', () => {
    const pos = lessonBoard('corners');
    const v = values(pos, { a1: 33 }, -10);
    expect(judge(pos, v, [], sq('e2'), ctx).verdict).toBe('none');
    expect(opportunities(pos, v, ['mobility'], ctx).every((o) => o.unit === 'mobility')).toBe(true);
  });

  it('a close call is neither a hit nor a miss', () => {
    const pos = lessonBoard('corners');
    // The corner is best, but the other move is only 3 discs worse: the idea doesn't clearly decide.
    const v = values(pos, { a1: 10, e2: 7 }, 7);
    expect(judge(pos, v, ['corners'], sq('e2'), ctx).verdict).toBe('none');
  });

  it('threat check: a move that hands over a corner', () => {
    const pos = lessonBoard('threat-check');
    expect(cornersGiven(pos, sq('a2'))).toEqual([sq('a1')]);
    const v = values(pos, { a2: -15 }, 0);
    const miss = judge(pos, v, ['threat-check'], sq('a2'), ctx);
    expect(miss.verdict).toBe('miss');
    expect(miss.opp!.explain(sq('a2'))).toContain('White can take a1');
    // One giving move out of nine isn't much of a trap: avoiding it doesn't show you saw it.
    const other = legalMoves(pos).find((m) => m !== sq('a2'))!;
    expect(legalMoves(pos).length).toBe(9);
    expect(judge(pos, v, ['threat-check'], other, ctx).verdict).toBe('none');
  });

  it('names the most specific idea when a move breaks several', () => {
    const pos = lessonBoard('x-squares'); // White to move; g2 and b7 give Black the corner next to them
    const v = values(pos, { g2: -20, b7: -20 }, 0);
    const r = judge(pos, v, ['threat-check', 'x-squares'], sq('g2'), ctx);
    expect(r.verdict).toBe('miss');
    expect(r.opp!.unit).toBe('x-squares');
    expect(r.opp!.explain(sq('g2'))).toBe('g2 is an X-square next to the empty h1. After it, Black can take h1 straight away. The engine rates g2 20 discs worse than e2.');
  });

  it('evaporation: the greedy move early on', () => {
    const pos = lessonBoard('evaporation');
    // Level-21 values from the lesson check.
    const v = values(pos, { f7: -2, c3: -5, f8: -7, e8: -7, c2: -10, d2: -13 });
    expect(judge(pos, v, ['evaporation'], sq('d2'), ctx).verdict).toBe('miss');
    // d2 is the greediest move (4 flips, tied with e8), so passing it up counts.
    const hit = judge(pos, v, ['evaporation'], sq('f7'), ctx);
    expect(hit.verdict).toBe('hit');
    expect(hit.opp!.praise(sq('f7'))).toBe('f7 flips 2 discs, not the 4 the greedy d2 would have.');
    expect(hit.opp!.explain(sq('d2'))).toMatch(/^d2 flips 4 discs; f7 flips 2\..*rates d2 11 discs worse than f7\.$/);
    expect(judge(pos, v, ['evaporation'], sq('e8'), ctx).verdict).toBe('none'); // greedy, but not clearly worse
  });

  it('regions: playing into an even region when an odd one wins', () => {
    const pos = lessonBoard('regions');
    // Exact values from the lesson check.
    const v = values(pos, { b8: 4, g2: -2, b7: -4, f1: -4, g1: -10 });
    expect(judge(pos, v, ['regions'], sq('b8'), ctx).verdict).toBe('hit');
    expect(judge(pos, v, ['regions'], sq('g1'), ctx).verdict).toBe('miss');
    expect(judge(pos, v, ['regions'], sq('b7'), ctx).verdict).toBe('none'); // odd region, but not the best move
  });

  it('wipeouts: a move the opponent answers by taking every disc', () => {
    const pos = lessonBoard('wipeouts');
    const opp = opportunities(pos, values(pos, {}), ['wipeouts'], ctx)[0]!;
    expect(opp.good.length).toBeGreaterThan(0);
    expect(opp.bad.length).toBeGreaterThan(0);
    expect(opp.explain(opp.bad[0]!)).toContain('no discs left');
  });

  it('the opening check only looks at the first moves', () => {
    const pos = lessonBoard('opening-f5');
    const v = values(pos, { d6: 0, f6: 0, f4: -6 });
    expect(judge(pos, v, ['opening-f5'], sq('f4'), { ply: 1 }).verdict).toBe('miss');
    expect(judge(pos, v, ['opening-f5'], sq('f4'), { ply: 12 }).verdict).toBe('none');
  });
});
