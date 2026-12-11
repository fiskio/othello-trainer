import { describe, expect, it } from 'vitest';
import { BLACK, WHITE, initialPosition, play } from '../core/board.ts';
import { parseSquare, toEngineBoard } from '../core/notation.ts';
import { repertoireLine } from './openingLines.ts';
import type { OpeningPosition } from './session.ts';

// A tiny tree: after f5, White's d6 (rank 1); Black's c3 (rank 2); then White chooses d3 or c4, both played.
const afterF5 = play(initialPosition(), parseSquare('f5'));
const afterD6 = play(afterF5, parseSquare('d6'));
const afterC3 = play(afterD6, parseSquare('c3'));
const entry = (board: string, rank: number, values: Record<string, number>, choices: Record<string, number>, repertoire: string | null): OpeningPosition =>
  ({ board, rank, seen: 100, values, choices, repertoire });
const tree: OpeningPosition[] = [
  entry(toEngineBoard(afterF5), 1, { d6: 0, f6: 0, f4: -6 }, { d6: 3, f6: 1 }, 'd6'),
  entry(toEngineBoard(afterD6), 2, { c3: 0, c5: -1, e3: -1 }, { c3: 9, c5: 1 }, 'c3'),
  entry(toEngineBoard(afterC3), 3, { d3: 0, c4: -2 }, { d3: 1, c4: 1 }, 'd3'),
];
const rnd = (x: number) => () => x;

describe('opening lines', () => {
  it('plays your repertoire and draws their moves as strong players chose them', () => {
    // As Black: White's d6 (rnd 0 picks the first choice), your c3, White's move, and then the line ends on your last move.
    const black = repertoireLine(tree, 300, BLACK, rnd(0))!;
    expect(black.color).toBe('black');
    expect(black.start).toBe(toEngineBoard(afterF5));
    expect(black.steps.map((s) => [s.you, s.move])).toEqual([[false, 'd6'], [true, 'c3']]);
    expect(black.steps[0]!.share).toBe(0.75);
    expect(black.steps[1]!.values).toEqual({ c3: 0, c5: -1, e3: -1 });
    // As White: your d6, then f6 never comes (rnd picks c3 for Black), then your d3.
    const white = repertoireLine(tree, 300, WHITE, rnd(0))!;
    expect(white.steps.map((s) => [s.you, s.move])).toEqual([[true, 'd6'], [false, 'c3'], [true, 'd3']]);
  });

  it('ends where your repertoire does at your stage, and needs one move of yours', () => {
    expect(repertoireLine(tree, 2, WHITE, rnd(0))!.steps.map((s) => s.move)).toEqual(['d6']); // d3's position is rank 3
    expect(repertoireLine(tree, 1, BLACK, rnd(0))).toBeNull(); // c3's position is rank 2
    // A draw near the end of the choices picks the rarer move: White's f6 leaves the tree, so the line has no move of yours.
    expect(repertoireLine(tree, 300, BLACK, rnd(0.99))).toBeNull();
  });
});
