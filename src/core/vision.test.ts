import { describe, expect, it } from 'vitest';
import { legalMoves } from './board.ts';
import { fromEngineBoard, parseSquare } from './notation.ts';
import { answerNote, diagonalOnly, diagonalShare, flipLines, squareWhy, tallyVision, visionFocus } from './vision.ts';

// Black to move. White's moves include c1, e1, d2 and f2; a7 is Black's only along the b6-c5 diagonal.
const BLACK_TO_MOVE = fromEngineBoard('----------X-X---OOOXX----OOXXX----OOX----OOOO--------O---------- X');
// White to move: c8 flips d7, e6, f5 along the diagonal to g4.
const WHITE_TO_MOVE = fromEngineBoard('---------------------------OX-O---OOXX----XXXXX----XXO---------- O');
const sqs = (s: string) => s.split(' ').map(parseSquare);

describe('flip lines', () => {
  it('finds each line a move flips, with the disc that closes it', () => {
    const lines = flipLines(WHITE_TO_MOVE.cells, WHITE_TO_MOVE.toMove, parseSquare('c8'));
    expect(lines).toEqual([{ dir: 'diagonal', flips: sqs('d7 e6 f5'), anchor: parseSquare('g4') }]);
    expect(diagonalOnly(WHITE_TO_MOVE.cells, WHITE_TO_MOVE.toMove, parseSquare('c8'))).toBe(true);
  });

  it('agrees with the rules on every square', () => {
    for (const pos of [BLACK_TO_MOVE, WHITE_TO_MOVE]) {
      const legal = legalMoves(pos);
      for (let sq = 0; sq < 64; sq++) expect(flipLines(pos.cells, pos.toMove, sq).length > 0).toBe(legal.includes(sq));
    }
  });

  it('measures the share of diagonal-only moves', () => {
    const share = diagonalShare(WHITE_TO_MOVE);
    expect(share).toBeGreaterThan(0);
    expect(share).toBeLessThan(1);
  });
});

describe('why a square is or isn’t a move', () => {
  it('names the line a move flips', () => {
    expect(squareWhy(WHITE_TO_MOVE, parseSquare('c8')).text).toBe('c8 is a move: it flips d7, e6 and f5 along the diagonal to g4.');
  });

  it('says when it is the other side’s move', () => {
    const w = squareWhy(BLACK_TO_MOVE, parseSquare('c1'));
    expect(w.status).toBe('theirs');
    expect(w.text).toBe('c1 is White’s move, not Black’s: it would flip c2 for White. Black is to play.');
  });

  it('says when a square flips nothing, and why', () => {
    expect(squareWhy(BLACK_TO_MOVE, parseSquare('h8')).text).toBe('h8 isn’t next to any White disc, so it can’t flip one.');
    const empty = [...BLACK_TO_MOVE.cells.keys()].find((sq) => BLACK_TO_MOVE.cells[sq] === 0 && squareWhy(BLACK_TO_MOVE, sq).status === 'nothing' && /flips nothing/.test(squareWhy(BLACK_TO_MOVE, sq).text));
    expect(empty).toBeDefined();
  });
});

describe('the pattern in an answer', () => {
  it('names the other side’s moves and diagonal misses', () => {
    // A real first try: four of White's moves given, and a7 missed.
    const picked = sqs('c1 f2 e1 d2 b2 b5 a4 e7 d7 b7 c7');
    expect(answerNote(BLACK_TO_MOVE, picked)).toEqual([
      'c1, f2, e1 and d2 are White’s moves, not Black’s: check whose turn it is before you look.',
      'The move you missed flips only along a diagonal.',
    ]);
  });

  it('says nothing about a right answer', () => {
    expect(answerNote(BLACK_TO_MOVE, legalMoves(BLACK_TO_MOVE))).toEqual([]);
  });
});

describe('the focus across answers', () => {
  it('finds diagonals and the turn when the answers show them', () => {
    const answers = [
      { pos: BLACK_TO_MOVE, picked: sqs('c1 f2 e1 d2 b2 b5 a4 e7 d7 b7 c7') },
      { pos: WHITE_TO_MOVE, picked: sqs('f4 c7 d8 f8 h5 g5 g7') },
    ];
    const t = tallyVision(answers);
    expect(t.theirs).toBe(4);
    expect(t.wrong).toBe(4);
    expect(t.lines.found).toBe(t.lines.of);
    // Not yet enough diagonal moves seen for that pattern: only the turn.
    const f = visionFocus(t);
    expect(f.map((x) => x.kind)).toContain('turn');
  });

  it('lifts once diagonals are found as often as rows and columns', () => {
    const perfect = Array.from({ length: 5 }, () => ({ pos: WHITE_TO_MOVE, picked: legalMoves(WHITE_TO_MOVE) }));
    expect(visionFocus(tallyVision(perfect))).toEqual([]);
    const missing = Array.from({ length: 5 }, () => ({ pos: WHITE_TO_MOVE, picked: legalMoves(WHITE_TO_MOVE).filter((s) => !diagonalOnly(WHITE_TO_MOVE.cells, WHITE_TO_MOVE.toMove, s)) }));
    const f = visionFocus(tallyVision(missing));
    expect(f.map((x) => x.kind)).toEqual(['diagonals']);
    expect(f[0]!.text).toMatch(/^In your last 5 answers you found \d+ of \d+ moves that flip along a row or column, but 0 of \d+/);
  });
});
