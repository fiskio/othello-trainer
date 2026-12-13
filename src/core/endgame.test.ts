import { describe, expect, it } from 'vitest';
import { count, isGameOver, legalMoves, play } from './board.ts';
import { fromEngineBoard, parseSquare, squareName } from './notation.ts';
import { countSteps, countingLesson, exactValues, finalFor, oneEmptyFrom, perfectLine, pickExample, walkthrough } from './endgame.ts';

// Positions from the endgame drill, with the engine's exact values (data/practice/endgames.json).
// White to move, f8 g8 h8 left: the engine has f8 -18, g8 -12, h8 -14.
const THREE = 'XXXXXXXXOOOXXOXXOOXXOXOXXXXXXXXXXOOXXXXXOOXOXXXXOOOXXXXXXXXXX--- O';
// Black to move, a1 b1 a2 b2 left: b1 14, a2 30, b2 36.
const FOUR = '--OXXOOX--OXXOOXOOXOXXOXOOXXXXOXOOOXXOOXOOXOXXOXOXOXXXXXXXXXXXXX X';
// The counting lesson's board (src/core/lessons.ts): Black to move, a8 wins 33–31 and b8 loses 31–33.
const TWO = 'OXXXXXXXOOOOOOXXOXXOXXXXOXXOOXXXOXOOXOXXOOOXXXXXOOOOOOOO--XXXXXO X';

describe('counting endgames', () => {
  it('solves small endgames exactly, as the engine does', () => {
    expect(exactValues(fromEngineBoard(THREE))).toEqual({ f8: -18, g8: -12, h8: -14 });
    expect(exactValues(fromEngineBoard(FOUR))).toEqual({ b1: 14, a2: 30, b2: 36 });
    expect(exactValues(fromEngineBoard(TWO))).toEqual({ a8: 2, b8: -2 });
  });

  it('counts a line move by move: flips and the score after each', () => {
    const pos = fromEngineBoard(THREE);
    const g8 = parseSquare('g8');
    const steps = countSteps(pos, [g8, ...perfectLine(play(pos, g8))]);
    expect(steps.map((s) => [squareName(s.sq!), s.flips, s.black, s.white])).toEqual([['g8', 8, 37, 25], ['h8', 1, 39, 24], ['f8', 1, 38, 26]]);
    expect(finalFor(steps.at(-1)!.after, pos.toMove)).toBe('26–38');
    const f8 = parseSquare('f8');
    const other = countSteps(pos, [f8, ...perfectLine(play(pos, f8))]);
    expect(other.map((s) => s.flips)).toEqual([6, 2, 1]);
    expect(finalFor(other.at(-1)!.after, pos.toMove)).toBe('23–41');
  });

  it('works an example through: every line up to three squares, the shortcut from four', () => {
    const three = walkthrough(fromEngineBoard(THREE));
    expect(three.filter((e) => e.kind === 'try').map((e) => e.text.slice(0, 7))).toEqual(['Try f8.', 'Try g8.', 'Try h8.']);
    expect(three[1]!.text).toBe('White f8 places 1 disc and flips 6: 16 + 1 + 6 = 23. Black loses the 6: Black 39, White 23.');
    expect(three.at(-1)!.text).toMatch(/^f8 23–41, g8 26–38, h8 25–39: g8 is the move\./);
    // After f8 Black has one reply; after g8, a choice: h8 leaves White fewer than f8 would.
    expect(three.find((e) => e.kind === 'choice')!.text).toBe('Black can reply f8 (White ends with 29) or h8 (White ends with 26). Assume the reply that leaves you fewest: h8.');
    // Every entry's board follows the line: the end entries are finished games.
    expect(three.filter((e) => e.kind === 'end').every((e) => isGameOver(e.board))).toBe(true);

    const four = walkthrough(fromEngineBoard(FOUR));
    expect(four[0]!.text).toMatch(/^Start with the move that looks best, b2/);
    expect(four.filter((e) => e.kind === 'try').map((e) => e.text.slice(0, 6))).toEqual(['Start ', 'Now b1', 'Now a2']);
    expect(four.filter((e) => e.text.includes(' is out'))).toHaveLength(2);
    expect(four.at(-1)!.text).toMatch(/^b2 is the move: 50–14\./);
  });

  it('names the two-square rule when a move leaves them unable to play the other square', () => {
    // A tournament endgame: after h8, White has no move and Black takes g2 as well.
    const pos = fromEngineBoard('XOOOOOOXXOOOOO-XXOXOOOOXXOOXXOOXXOOXXXOXXOXOXOOXXOOOOXOXXXXXXXX- X');
    expect(exactValues(pos)).toEqual({ g2: 18, h8: 24 });
    expect(walkthrough(pos).at(-1)!.text).toBe('g2 41–23, h8 44–20: h8 is the move. That’s the whole method: count each move to the end against their best reply, then play the best. The two-square rule finds it without counting: after h8, White can’t play the other square, so Black gets both.');
    // Without such a move the verdict doesn't mention it.
    expect(walkthrough(fromEngineBoard(TWO)).at(-1)!.text).not.toMatch(/two-square rule/);
  });

  it('finds one-square positions, picks examples, and has a lesson for each depth', () => {
    const ones = oneEmptyFrom([fromEngineBoard(TWO)]);
    expect(ones).toHaveLength(2);
    expect(ones.every((p) => count(p.cells).empty === 1 && legalMoves(p).length === 1)).toBe(true);
    expect(pickExample(ones, 1)).not.toBeNull();
    expect(pickExample([fromEngineBoard(FOUR)], 4)).not.toBeNull(); // b2 best by 3 discs
    expect(pickExample([fromEngineBoard(THREE)], 3)).toBeNull(); // g8 is best by only 1 disc: too close to teach with
    expect([1, 2, 3, 4, 5, 9, 14].map((d) => countingLesson(d).depth)).toEqual([1, 2, 3, 4, 5, 5, 5]);
  });
});
