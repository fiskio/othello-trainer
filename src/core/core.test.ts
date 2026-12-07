import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BLACK, WHITE, count, initialPosition, legalMoves, perft, play } from './board.ts';
import { formatTranscript, fromEngineBoard, parseSquare, parseTranscript, squareName, toEngineBoard } from './notation.ts';
import { OpeningBook } from './openings.ts';
import { cornerForcingMoves } from './tactics.ts';
import { isPerfectlyQuiet, moveConcepts } from './concepts.ts';

describe('rules', () => {
  // Reference counts from `egaroucid -perft <depth> 1`.
  const PERFT = [1, 4, 12, 56, 244, 1396, 8200, 55092];
  for (const [depth, expected] of PERFT.entries()) {
    it(`perft ${depth} = ${expected}`, () => {
      expect(perft(initialPosition(), depth)).toBe(expected);
    });
  }

  it('black has four opening moves', () => {
    expect(legalMoves(initialPosition()).map(squareName).sort()).toEqual(['c4', 'd3', 'e6', 'f5']);
  });

  it('flips in two directions at once (Rose, diagram 1-7)', () => {
    const game = parseTranscript('f5f6e6');
    const before = game.positions.at(-1)!;
    const after = play(before, parseSquare('f4'));
    expect(after.cells[parseSquare('f5')]).toBe(WHITE);
    expect(after.cells[parseSquare('e4')]).toBe(WHITE);
    expect(count(after.cells)).toEqual({ black: 3, white: 5, empty: 56 });
  });
});

describe('notation', () => {
  it('round-trips square names', () => {
    for (let sq = 0; sq < 64; sq++) expect(parseSquare(squareName(sq))).toBe(sq);
    expect(squareName(0)).toBe('a1');
    expect(squareName(63)).toBe('h8');
  });

  it('replays a transcript to the same board the engine reports', () => {
    const game = parseTranscript('f5d6c3d3c4f4f6f3e6e7d7c6');
    expect(toEngineBoard(game.positions.at(-1)!)).toBe(
      '------------------XO-O----XXOO-----OOX----OXXX-----XO----------- X',
    );
    expect(formatTranscript(game)).toBe('f5d6c3d3c4f4f6f3e6e7d7c6');
  });

  it('accepts uppercase, spaces and move numbers', () => {
    expect(formatTranscript(parseTranscript('1. F5 2. D6 3. C3'))).toBe('f5d6c3');
  });

  it('rejects illegal moves', () => {
    expect(() => parseTranscript('f5f5')).toThrow(/illegal/);
  });

  it('parses engine boards', () => {
    const pos = fromEngineBoard(toEngineBoard(initialPosition()));
    expect(pos.toMove).toBe(BLACK);
    expect(Array.from(pos.cells)).toEqual(Array.from(initialPosition().cells));
  });
});

describe('openings', () => {
  const book = new OpeningBook(readFileSync(new URL('../../data/openings-en.txt', import.meta.url), 'utf8'));

  it('loads the named openings', () => {
    expect(book.size).toBeGreaterThan(60);
  });

  it('names the Tiger in any orientation', () => {
    expect(book.nameOf(parseTranscript('f5d6c3d3c4').positions.at(-1)!.cells)).toBe('Tiger');
    // The same opening started from c4 instead of f5 (rotated board).
    expect(book.nameOf(parseTranscript('c4e3f6e6f5').positions.at(-1)!.cells)).toBe('Tiger');
  });

  it('keeps the last name once the game leaves the book', () => {
    const game = parseTranscript('f5d6c3d3c4f4f6f3e6e7d7c6');
    expect(book.nameAlong(game.positions, game.positions.length - 1)).toBeDefined();
  });
});

describe('take-a-corner search', () => {
  it('finds an immediate corner capture', () => {
    // b1 black, c1 white: White can take a1.
    const pos = fromEngineBoard(`-XO-----${'-'.repeat(56)} O`);
    expect(cornerForcingMoves(pos, { inMoves: 1 }).map(squareName)).toEqual(['a1']);
  });

  it('respects a required corner', () => {
    const p = fromEngineBoard(`-XO-----${'-'.repeat(56)} O`);
    expect(cornerForcingMoves(p, { inMoves: 1, corners: [63] })).toEqual([]);
  });

  it('finds no forced corner from the opening position', () => {
    expect(cornerForcingMoves(initialPosition(), { inMoves: 2 })).toEqual([]);
  });
});

describe('concepts', () => {
  it('no opening move is perfectly quiet (each gives White a new move)', () => {
    const start = initialPosition();
    expect(legalMoves(start).filter((m) => isPerfectlyQuiet(start, m))).toEqual([]);
  });

  it('tags corner, X-square, C-square and edge moves', () => {
    const pos = fromEngineBoard(`-XO-----${'-'.repeat(56)} O`);
    expect(moveConcepts(pos, parseSquare('a1'))).toContain('corners');
    // Square-type tags come from the square alone, legal or not.
    const x = fromEngineBoard(`${'-'.repeat(18)}OX${'-'.repeat(44)} X`);
    expect(moveConcepts(x, parseSquare('b2'))).toContain('x-square');
    expect(moveConcepts(x, parseSquare('b1'))).toEqual(expect.arrayContaining(['c-square', 'edges']));
  });
});
