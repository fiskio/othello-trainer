import { describe, expect, it } from 'vitest';
import { legalMoves, legalMovesFor, opponent, play } from './board.ts';
import { edgeTakeovers, freeMoves, givesNewCorner, stonerMoves } from './ideas.ts';
import { cornerForcingMoves } from './tactics.ts';
import { rows } from './lessons.ts';
import { fromEngineBoard, parseSquare as sq } from './notation.ts';
import { TEST_BOARDS } from './test-boards.ts';

// Black to move: b8 flips White's c8–e8 along the bottom edge, and nothing opens for White.
const edge = rows(`
  ........
  ........
  ........
  ...OX...
  ...XO...
  ........
  ........
  ..OOOX..`, 'black');

describe('edge and tempo ideas', () => {
  it('a free move: theirs can’t play it, it opens nothing for them, and gives no corner', () => {
    expect(freeMoves(edge)).toContain(sq('b8'));
    for (const pos of [edge, ...Object.values(TEST_BOARDS)]) {
      const opp = opponent(pos.toMove);
      const theirs = new Set(legalMovesFor(pos.cells, opp));
      for (const m of freeMoves(pos)) {
        expect(theirs.has(m)).toBe(false);
        expect(givesNewCorner(pos, m)).toBe(false);
        expect(legalMovesFor(play(pos, m).cells, opp).every((r) => theirs.has(r))).toBe(true);
      }
    }
  });

  it('taking an edge over: an edge move that flips their discs on that edge, giving no corner', () => {
    expect(edgeTakeovers(edge)).toEqual([sq('b8')]);
    // Moves off the edges never count, and neither do corners.
    for (const pos of Object.values(TEST_BOARDS)) {
      for (const m of edgeTakeovers(pos)) {
        const r = m >> 3, c = m & 7;
        expect((r === 0 || r === 7) !== (c === 0 || c === 7)).toBe(true);
        expect(legalMoves(pos)).toContain(m);
      }
    }
  });

  it('an X-square attack: an X-square next to an empty corner that forces a corner within 3', () => {
    // From the lens pool (a rated game): White's b7 decides it, 8 discs better than any other move.
    const stoner = fromEngineBoard('XOOOOOOOOOOOXXOOOOOOOOOOXOOXOXOOXXOOXXOOXXXXOXOO--XXXOOO-XXXXXOO O');
    expect(stonerMoves(stoner)).toEqual([sq('b7')]);
    const X = new Map([[9, 0], [14, 7], [49, 56], [54, 63]]);
    for (const pos of Object.values(TEST_BOARDS)) {
      const all = new Set(cornerForcingMoves(pos, { inMoves: 3 }));
      for (const m of stonerMoves(pos)) {
        expect(X.has(m) && pos.cells[X.get(m)!] === 0).toBe(true);
        expect(all.has(m)).toBe(true); // the restricted search agrees with the full one
      }
    }
  });
});
