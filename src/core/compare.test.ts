import { describe, expect, it } from 'vitest';
import { BLACK, legalMoves, play } from './board.ts';
import { cornersGiven } from './coach.ts';
import { isPerfectlyQuiet } from './concepts.ts';
import { headline, moveFacts, type Comparison, type MoveFacts } from './compare.ts';
import { rows } from './lessons.ts';
import { parseSquare as sq } from './notation.ts';
import { TEST_BOARDS } from './test-boards.ts';

const facts = (over: Partial<MoveFacts>): MoveFacts => ({
  move: 'c1', theirs: { moves: 6, safe: 6 }, reply: 'a6', yours: { moves: 6, safe: 6 }, opens: 2, flips: 2,
  takesCorner: false, gives: [], region: null, free: false, takesEdge: false, xAttack: false, replyQuiet: false, ...over,
});
const vs = (chosen: Partial<MoveFacts>, best: Partial<MoveFacts>): Comparison => ({ side: BLACK, chosen: facts(chosen), best: facts({ move: 'd1', reply: 'e1', ...best }) });

describe('your move against the best, side by side', () => {
  it('counts their moves, the safe ones, and yours after their reply', () => {
    const pos = TEST_BOARDS['x-squares']!; // White to move: g2 hands Black h1
    const g2 = sq('g2');
    const after = play(pos, g2);
    const reply = legalMoves(after)[0]!;
    const f = moveFacts(pos, g2, reply);
    expect(f.gives).toEqual(['h1']);
    expect(f.theirs.moves).toBe(legalMoves(after).length);
    expect(f.theirs.safe).toBe(legalMoves(after).filter((m) => cornersGiven(after, m).length === 0).length);
    const then = play(after, reply);
    expect(f.yours).toEqual({ moves: legalMoves(then).length, safe: legalMoves(then).filter((m) => cornersGiven(then, m).length === 0).length });
    expect(f.region).toBeNull(); // regions only late in the game
    // Whether their reply is perfectly quiet, for each of their moves here.
    for (const r of legalMoves(after)) expect(moveFacts(pos, g2, r).replyQuiet).toBe(isPerfectlyQuiet(after, r));
    expect(moveFacts(pos, g2, 'pass').replyQuiet).toBe(false);
  });

  it('a corner taken, and the region it plays into late on', () => {
    const pos = rows(`
      .OOOOOOX
      OOOOOOOX
      OOOOOOOX
      OOOOXOOX
      OOOOOOOX
      OOOOOOOX
      OOOOOOO.
      ........`, 'black');
    const h7 = moveFacts(pos, sq('h7'), null);
    expect(h7.region).toBe(9); // h7 and the bottom row
    expect(moveFacts(pos, sq('a1'), null)).toMatchObject({ takesCorner: true, region: 1 });
  });

  it('when they must pass, your moves are counted straight away', () => {
    // After a1 takes b1, White's only disc is h4, walled in by Black: White must pass, and Black has h3.
    const pos = rows(`
      .OX.....
      ........
      ........
      XXXXXXXO
      .......X
      .......X
      .......X
      .......X`, 'black');
    expect(moveFacts(pos, sq('a1'), null)).toMatchObject({ theirs: { moves: 0, safe: 0 }, reply: 'pass', yours: { moves: 1, safe: 1 } });
  });

  it('leads with what you have left after their best reply', () => {
    expect(headline(vs({ reply: 'h4', yours: { moves: 0, safe: 0 } }, { reply: 'h4', yours: { moves: 1, safe: 1 } })))
      .toBe('After c1 h4, you have to pass; after d1 h4, you still have 1 move.');
    expect(headline(vs({ yours: { moves: 4, safe: 0 } }, { yours: { moves: 7, safe: 5 } })))
      .toBe('After c1 a6, you have no safe move; after d1 e1, 5.');
    expect(headline(vs({ reply: 'pass', yours: { moves: 3, safe: 1 } }, { yours: { moves: 7, safe: 4 } })))
      .toBe('After c1 (White passes), you have 1 safe move; after d1 e1, 4.');
  });

  it('then their safe moves, then loudness, then parity, skipping what the reasons said', () => {
    const c = vs({ theirs: { moves: 9, safe: 8 }, opens: 5, region: 2 }, { theirs: { moves: 5, safe: 4 }, opens: 1, region: 3 });
    expect(headline(c)).toBe('c1 leaves White 8 safe moves; d1 leaves 4.');
    expect(headline(c, new Set(['mobility']))).toBe('c1 opens 5 empty squares next to the discs it flips; d1 opens 1.');
    expect(headline(c, new Set(['mobility', 'quiet']))).toBe('d1 plays into a region of 3 (odd), c1 into one of 2 (even).');
    expect(headline(c, new Set(['mobility', 'quiet', 'regions']))).toBeNull();
  });

  it('names a free move when the best move is one and yours isn’t', () => {
    expect(headline(vs({ theirs: { moves: 9, safe: 8 } }, { free: true, theirs: { moves: 5, safe: 4 } })))
      .toBe('d1 is a free move: White can’t play there, and it opens nothing for them.');
  });

  it('then an X-square attack, then an edge takeover, when the best move is one and yours isn’t', () => {
    expect(headline(vs({ takesEdge: true }, { xAttack: true, takesEdge: true })))
      .toBe('d1 is an X-square attack: whatever White replies, you get a corner within three moves.');
    expect(headline(vs({ takesCorner: true }, { takesEdge: true })))
      .toBe('d1 takes over the edge: it flips White’s discs along it without opening a corner.');
    expect(headline(vs({ takesEdge: true }, { takesEdge: true }))).toBe('On these counts c1 looks as good as d1: the difference shows further ahead.');
  });

  it('then, from the books: the square they wanted, then a perfectly quiet reply you gave them', () => {
    // Rose: play where your opponent wants to play.
    expect(headline(vs({ reply: 'd1' }, {})))
      .toBe('d1 is where White wanted to play: it’s their best reply to your c1. Playing there first takes it from them.');
    // Landau: don't give them a perfectly quiet move (only when theirs to the best move isn't one).
    expect(headline(vs({ reply: 'b2', replyQuiet: true }, {})))
      .toBe('c1 gives White a perfectly quiet reply at b2: it flips one disc and gives you no new move. Their best reply to d1 isn’t one.');
    expect(headline(vs({ reply: 'b2', replyQuiet: true }, { replyQuiet: true }))).toBe('On these counts c1 looks as good as d1: the difference shows further ahead.');
    // Below the counts: a difference in safe moves still leads.
    expect(headline(vs({ reply: 'd1', theirs: { moves: 9, safe: 8 } }, { theirs: { moves: 5, safe: 4 } }))).toBe('c1 leaves White 8 safe moves; d1 leaves 4.');
  });

  it('says so when nothing simple favours the best move', () => {
    expect(headline(vs({}, {}))).toBe('On these counts c1 looks as good as d1: the difference shows further ahead.');
  });
});
