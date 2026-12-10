import { describe, expect, it } from 'vitest';
import { WHITE } from './board.ts';
import { edgeChange, edgeComparison, edgeName, edgeString, edgeValue, EDGES } from './edges.ts';
import { fromEngineBoard, parseSquare } from './notation.ts';

// Rows 1–8, then the side to move.
const board = (rows: string[], side: 'X' | 'O') => fromEngineBoard(`${rows.join('')} ${side}`);
const EMPTY_ROW = '--------';

describe('edges', () => {
  it('reads an edge from either side, and treats mirror images as one structure', () => {
    const pos = board(['--XXXXX-', ...Array(7).fill(EMPTY_ROW)], 'X');
    expect(edgeString(pos.cells, EDGES[0].line, pos.toMove)).toBe('--ooooo-');
    expect(edgeString(pos.cells, EDGES[0].line, WHITE)).toBe('--xxxxx-');
    expect(edgeValue('--ooooo-')).toBe(edgeValue('-ooooo--'));
    expect(edgeValue('--ooooo-')).not.toBeNull();
    expect(edgeValue('-o-x-o-x')).toBeNull(); // too rare to have a value
    expect(edgeName('-ooooo--')).toBe('an unbalanced edge');
  });

  it('says what an edge move does to its edge, from the mover’s side', () => {
    // Black's c1–g1 is unbalanced; b1 (flipping b2) balances it.
    const pos = board(['--XXXXX-', '-O------', '-X------', ...Array(5).fill(EMPTY_ROW)], 'X');
    const c = edgeChange(pos, parseSquare('b1'))!;
    expect(c).toMatchObject({ edge: 'top', before: '--ooooo-', after: '-oooooo-', wedge: false });
    expect(c.change).toBeCloseTo(edgeValue('-oooooo-')! - edgeValue('--ooooo-')!, 5);
  });

  it('spots a wedge, and has nothing to say about corners and moves off the edges', () => {
    // e1 goes between White's d1 and f1 (it flips e2).
    const pos = board(['---O-O--', '----O---', '----X---', ...Array(5).fill(EMPTY_ROW)], 'X');
    expect(edgeChange(pos, parseSquare('e1'))).toMatchObject({ before: '---x-x--', after: '---xox--', wedge: true });
    const inner = board([EMPTY_ROW, EMPTY_ROW, EMPTY_ROW, '---OX---', '---XO---', EMPTY_ROW, EMPTY_ROW, EMPTY_ROW], 'X');
    expect(edgeChange(inner, parseSquare('c4'))).toBeNull();
    const corner = board(['-O------', '-X------', ...Array(6).fill(EMPTY_ROW)], 'X');
    expect(edgeChange(corner, parseSquare('a1'))).toBeNull();
  });

  it('compares the chosen and the best move by their edges, for feedback', () => {
    // b1 balances Black's top edge; d3 (flipping d4) is off the edges.
    const pos = board(['--XXXXX-', '-O------', '-X------', '---O----', '---X----', ...Array(3).fill(EMPTY_ROW)], 'X');
    const b1 = parseSquare('b1'), interior = parseSquare('d3');
    // Same move: its edge, no comparison.
    expect(edgeComparison(pos, b1, b1)).toMatchObject({ moves: [{ sq: b1 }], text: null });
    // An edge move against a move off the edges: the edge move's typical value decides the sentence.
    const vs = edgeComparison(pos, b1, interior);
    expect(vs.moves.map((m) => m.sq)).toEqual([b1]);
    expect(vs.text).toMatch(/d3 leaves the edges as they are|elsewhere on the board/);
    expect(edgeComparison(pos, interior, b1).moves.map((m) => m.sq)).toEqual([b1]);
  });
});
