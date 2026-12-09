import { describe, expect, it } from 'vitest';
import { BLACK, WHITE, initialPosition } from './board.ts';
import { frontierDiscs, newFrontier, openness, poisonDiscs, regions, stableDiscs } from './features.ts';
import { rows } from './lessons.ts';
import { parseSquare, squareName } from './notation.ts';
import { answerFor } from './practice.ts';

const names = (sqs: Iterable<number>) => [...sqs].map(squareName).sort();

describe('features', () => {
  it('finds stable discs growing out of a corner', () => {
    const pos = rows(`
      XXO.....
      XX......
      ........
      ...OX...
      ...XO...
      ........
      ........
      ........`, 'black');
    // a1 (corner), b1 and a2 (edges next to it); b2 is open along the a3–c1 diagonal; c1 has no stable neighbour.
    expect(names(stableDiscs(pos.cells))).toEqual(['a1', 'a2', 'b1']);
    expect(names(answerFor(pos, { rule: 'stable' }).squares)).toEqual(['a1', 'a2', 'b1']);
  });

  it('counts every disc on a full board as stable', () => {
    const full = rows('XO'.repeat(32), 'black');
    expect(stableDiscs(full.cells).size).toBe(64);
  });

  it('finds frontier discs and regions', () => {
    expect(frontierDiscs(initialPosition().cells, BLACK).map(squareName).sort()).toEqual(['d5', 'e4']);
    const nearlyFull = rows('..' + 'X'.repeat(61) + '.', 'white');
    expect(regions(nearlyFull.cells).map(names)).toEqual([['a1', 'b1'], ['h8']]);
    const diagonal = rows('.' + 'X'.repeat(8) + '.' + 'X'.repeat(54), 'white');
    expect(regions(diagonal.cells).map(names)).toEqual([['a1', 'b2']]);
  });

  it('finds the disc that poisons a quiet move', () => {
    // e5 flips d5 and d4 quietly (inside the black ring), but e2 closes the e-file, so e3 flips too, next to empty squares.
    const pos = rows(`
      ........
      ....X...
      ..XXOX..
      ..XOOX..
      ..XO.X..
      ..XXXX..
      ........
      ........`, 'black');
    expect(poisonDiscs(pos, parseSquare('e5')).map(squareName)).toEqual(['e2']);
    expect(newFrontier(pos, parseSquare('e5'))).toBe(1); // only e3 ends up next to an empty square
    expect(openness(pos, parseSquare('e5'))).toBe(2); // d2 and f2, the empty squares next to e3
    expect(pos.toMove).toBe(BLACK);
    expect(WHITE).toBe(2);
  });

  it('counts openness: the empty squares next to the flipped discs, each once', () => {
    const start = rows(`
      ........
      ........
      ........
      ...OX...
      ...XO...
      ........
      ........
      ........`, 'black');
    // Each first move flips one centre disc, which then touches four empty squares (the placed one is no longer empty).
    for (const m of ['f5', 'e6', 'd3', 'c4']) expect(openness(start, parseSquare(m)), m).toBe(4);
  });
});
