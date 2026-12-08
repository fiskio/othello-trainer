import { describe, expect, it } from 'vitest';
import { legalMoves, legalMovesFor, opponent, play, type Position } from './board.ts';
import { newFrontier, regions } from './features.ts';
import { flipCount, ideaMoves, replies } from './ideas.ts';
import { UNITS } from './curriculum.ts';
import { LESSONS } from './lessons.ts';
import { parseSquare, squareName } from './notation.ts';
import { answerFor } from './practice.ts';
import { CORNERS } from './tactics.ts';

/** What the numbers on each lesson's example boards mean; the test recomputes every label. */
const LABELS: Record<string, (p: Position, m: number) => string> = {
  mobility: (p, m) => String(replies(p, m)),
  evaporation: (p, m) => String(flipCount(p, m)),
  quiet: (p, m) => String(newFrontier(p, m)),
  'opening-principles': (p, m) => String(newFrontier(p, m)),
  regions: (p, m) => String(regions(p.cells).find((r) => r.includes(m))!.length),
  // The corner the other side can take after this reply (one of them, if several).
  'corner-in-2': (p, m) => {
    const corners = legalMovesFor(play(p, m).cells, opponent(p.toMove)).filter((c) => CORNERS.includes(c)).map(squareName);
    return corners.join('/');
  },
};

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

    it(`${lesson.id}: a try accepts every move the unit’s idea points to`, () => {
      for (const step of lesson.steps) {
        if (!step.try || !step.board) continue;
        const idea = ideaMoves(lesson.id, step.board);
        const a = answerFor(step.board, step.try);
        if (!idea || a.all || a.targets !== 'legal') continue;
        for (const m of idea) expect(a.squares.map(squareName), `${lesson.id}: ${squareName(m)}`).toContain(squareName(m));
      }
    });

    it(`${lesson.id}: labels sit on legal moves and say what they claim, rings on real squares`, () => {
      const shown = (i: number) => lesson.steps.slice(0, i + 1).reverse().find((s) => s.board)?.board;
      lesson.steps.forEach((step, i) => {
        if (step.labels) {
          const board = shown(i)!;
          const legal = legalMoves(board).map(squareName);
          const fact = LABELS[lesson.id];
          expect(fact, `${lesson.id}: say what its labels mean in LABELS`).toBeDefined();
          for (const [sq, text] of Object.entries(step.labels)) {
            expect(legal, `${lesson.id} step ${i}`).toContain(sq);
            const actual = fact!(board, parseSquare(sq));
            if (lesson.id === 'corner-in-2') expect(actual.split('/'), `${lesson.id} step ${i} ${sq}`).toContain(text);
            else expect(actual, `${lesson.id} step ${i} ${sq}`).toBe(text);
          }
          // An example labels every move, so nothing on the board is left unexplained.
          expect(Object.keys(step.labels).sort(), `${lesson.id} step ${i}: label every move`).toEqual([...legal].sort());
        }
        for (const s of [...(step.rings?.good ?? []), ...(step.rings?.bad ?? []), ...(step.rings?.look ?? [])]) expect(s).toMatch(/^[a-h][1-8]$/);
      });
    });
  }

  it('compute the answers the explanations describe', () => {
    const answer = (id: string, n: number) => {
      const step = LESSONS.find((l) => l.id === id)!.steps[n]!;
      return answerFor(step.board!, step.try!).squares.map(squareName).sort();
    };
    expect(answer('flips', 2)).toEqual(['c4', 'd5', 'e5']);
    expect(answer('corners', 0)).toEqual(['a1']);
    expect(answer('x-squares', 2)).not.toContain('g2');
    expect(answer('x-squares', 2)).not.toContain('b7');
    expect(answer('corners', 1)).toEqual(['h8']);
    expect(answer('threat-check', 2)).toEqual(['d1']);
    expect(answer('threat-check', 3)).toEqual(['c1', 'h2']);
    expect(answer('mobility', 2)).toEqual(['c5']);
    expect(answer('mobility', 3)).toEqual(['d6']);
    expect(answer('evaporation', 2)).toEqual(['b5']);
    expect(answer('corner-in-2', 3)).toEqual(['h5']);
    expect(answer('quiet', 2)).toEqual(['c6']);
    expect(answer('quiet', 3)).toEqual(['f6']);
    expect(answer('opening-principles', 2)).toEqual(['d3', 'e3']);
    expect(answer('regions', 2)).toEqual(['d8']);
    expect(answer('counting', 1)).toEqual(['a8']);
    expect(answer('corner-in-3', 1)).toEqual(['a2']);
    expect(answer('pqm', 0)).toEqual(['f3']);
    expect(answer('wipeouts', 0)).toEqual(['c4', 'e4']); // the moves that let White wipe Black out
    expect(answer('opening-f5', 0)).toEqual(['d6', 'f6']);
  });
});
