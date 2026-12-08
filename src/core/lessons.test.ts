import { describe, expect, it } from 'vitest';
import { legalMoves } from './board.ts';
import { UNITS } from './curriculum.ts';
import { LESSONS } from './lessons.ts';
import { squareName } from './notation.ts';
import { answerFor } from './practice.ts';

describe('lessons', () => {
  it('one per unit, in order', () => {
    expect(LESSONS.map((l) => l.id)).toEqual(UNITS.map((u) => u.id));
  });

  for (const lesson of LESSONS) {
    it(`${lesson.id}: every exercise has a board and a non-empty answer`, () => {
      for (const step of lesson.steps) {
        if (!step.try) continue;
        expect(step.board).toBeDefined();
        const legal = legalMoves(step.board!).map(squareName);
        const a = answerFor(step.board!, step.try);
        expect(a.squares.length > 0 || a.pass).toBe(true);
        if ('move' in step.try) expect(legal).toContain(step.try.move);
        // Answers given by playing a move must be legal moves.
        if (a.targets === 'legal' && !a.all) for (const sq of a.squares) expect(legal).toContain(squareName(sq));
      }
    });
  }

  it('compute the answers the explanations describe', () => {
    const answer = (id: string, n: number) => {
      const step = LESSONS.find((l) => l.id === id)!.steps[n]!;
      return answerFor(step.board!, step.try!).squares.map(squareName).sort();
    };
    expect(answer('flips', 2)).toEqual(['c4', 'd5', 'e5']);
    expect(answer('corners', 0)).toEqual(['a1']);
    expect(answer('x-squares', 0)).not.toContain('g2');
    expect(answer('x-squares', 0)).not.toContain('b7');
    expect(answer('mobility', 0)).toEqual(['f4']);
    expect(answer('pqm', 0)).toEqual(['f3']);
    expect(answer('wipeouts', 0)).toEqual(['c4', 'e4']); // the moves that let White wipe Black out
    expect(answer('opening-f5', 0)).toEqual(['d6', 'f6']);
  });
});
