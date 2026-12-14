import { describe, expect, it } from 'vitest';
import { openProgress } from '../../server/progressNode.ts';
import { summarize } from './import.ts';

describe('summarize', () => {
  it('is empty for a new record', () => {
    expect(summarize(openProgress(':memory:'))).toEqual({ exercises: 0, games: 0, days: 0, first: null, last: null });
  });

  it('counts exercises, games and days as the Progress page does', () => {
    const p = openProgress(':memory:');
    p.recordAttempt({ itemId: 'a', correct: true, ms: 4000, answer: 'c4' }, new Date('2026-12-10T09:00:00Z'));
    p.recordJudgment({ board: 'b1', move: 'd3', loss: 2, ms: 9000 }, new Date('2026-12-10T09:05:00Z'));
    p.recordDrill('legal-moves', 5, 6, 30000, new Date('2026-12-12T09:00:00Z')); // a drill counts its questions
    p.recordGame({ id: 'g1', color: 'black', strength: 2, moves: 'f5d6', mine: 40, theirs: 24 }, new Date('2026-12-13T20:00:00Z'));
    expect(summarize(p)).toEqual({ exercises: 8, games: 1, days: 3, first: '2026-12-10', last: '2026-12-13' });
  });
});
