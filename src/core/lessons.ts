import { BLACK, EMPTY, WHITE, play, type Position } from './board.ts';
import { parseSquare } from './notation.ts';
import type { Rule } from './practice.ts';

/**
 * One short lesson per curriculum unit (ids match UNITS in curriculum.ts), written for this app from
 * the ideas in docs/othello-knowledge.md. Positions were built or generated here, not taken from the
 * books. "Try it" steps name a rule, and the answer is computed from the position; every judgment
 * claim was checked with the engine (level 21, or exact). Worked examples label moves with a number
 * the test recomputes (replies, openness, region sizes). To find and check positions:
 * scripts/lessons/find.ts and scripts/lessons/facts.ts.
 */
export interface LessonStep {
  text: string[]; // paragraphs
  board?: Position;
  /** Text written on legal moves of the board, e.g. how many replies each leaves. */
  labels?: Record<string, string>;
  /** Squares ringed on the board: good (green), bad (red), look here (amber). */
  rings?: { good?: string[]; bad?: string[]; look?: string[] };
  /** Hide the legal-move dots, for examples about discs rather than moves. */
  hideMoves?: boolean;
  try?: Rule & { prompt: string; explain: string };
}

export interface Lesson {
  id: string;
  /** For a reading outside the units (`READINGS`); a unit's lesson takes the unit's title. */
  title?: string;
  steps: LessonStep[];
}

/** Builds a position from 8 rows of `.`, `X` (black) and `O` (white), top row first. */
export function rows(text: string, toMove: 'black' | 'white'): Position {
  const cells = Uint8Array.from(text.replace(/[^.XO]/g, ''), (c) => (c === 'X' ? BLACK : c === 'O' ? WHITE : EMPTY));
  if (cells.length !== 64) throw new Error(`board needs 64 squares, got ${cells.length}`);
  return { cells, toMove: toMove === 'black' ? BLACK : WHITE };
}

const START = rows(`
  ........
  ........
  ........
  ...OX...
  ...XO...
  ........
  ........
  ........`, 'black');

const AFTER_F5 = rows(`
  ........
  ........
  ........
  ...OX...
  ...XXX..
  ........
  ........
  ........`, 'white');

// Take a corner in two: f8 flips f6 and opens the long diagonal to a1 (shown before and after f8).
const CORNER_IN_2 = rows(`
  .XXXX.O.
  .OOOOO..
  XXOXOXXX
  XXXOXOXX
  XXXXOXXX
  XXXXXOX.
  X.OOOOO.
  ...O....`, 'black');

export const LESSONS: Lesson[] = [
  // ---------------- S1 ----------------
  {
    id: 'flips',
    steps: [
      {
        text: [
          'Black moves first. A move puts a disc on an empty square so that one or more of the opponent’s discs end up in a straight line between the new disc and one of your own. Those discs flip to your colour.',
          'Lines run in all eight directions: across, up and down, and diagonally. From the start, Black has exactly four moves (the dots).',
        ],
        board: START,
      },
      {
        text: ['Your turn.'],
        board: START,
        try: { rule: 'any-legal', prompt: 'Play any legal move for Black.', explain: 'Each of the four moves flips one white disc. They are all the same move, just rotated.' },
      },
      {
        text: [
          'One move can flip in several directions at once. Here White plays c5 and flips three black discs, each in its own line: c4 upwards (closed by White’s c3), d4 diagonally (closed by e3) and d5 across (closed by e5).',
        ],
        board: rows(`
          ........
          ........
          ..OOO...
          ..XXXX..
          ...XO...
          ........
          ........
          ........`, 'white'),
        rings: { look: ['c5'], good: ['c4', 'd4', 'd5'] },
        hideMoves: true,
      },
      {
        text: [
          'Every disc caught in a line must flip: you don’t get to choose. Discs flipped by a move never set off further flips.',
        ],
        board: rows(`
          ........
          ........
          ........
          .XO.....
          ...OO...
          ...X.X..
          ........
          ........`, 'black'),
        try: { rule: 'flips', move: 'd4', prompt: 'Black plays d4. Click every disc that flips.', explain: 'c4 flips across (between d4 and b4), d5 flips downwards (between d4 and d6), and e5 flips diagonally (between d4 and f6).' },
      },
    ],
  },
  {
    id: 'passing',
    steps: [
      {
        text: [
          'If you have no legal move, you pass, and your opponent moves again. You can’t pass while you have a legal move, even a bad one.',
          'Passes are rare early on but common at the end, and they matter: if your opponent has to pass, you move twice in a row.',
        ],
      },
      {
        text: [
          'The game ends when neither side can move, usually because the board is full. The side with more discs wins.',
          'In tournaments, empty squares left at the end go to the winner, so a game that ends 30–20 with 14 empty squares is recorded as 44–20. A wipeout (one side has no discs left) counts as 64–0.',
        ],
      },
      {
        text: ['Try it.'],
        board: rows(`
          .OOOOOOO
          .XXXXXOX
          O.XOXOXX
          OXXXOOXX
          OOXOOOXX
          OXOXOXXX
          OOXOXX..
          OOOOOX..`, 'black'),
        try: { rule: 'pass-or-move', prompt: 'Black to move: play a legal move, or pass if there is none.', explain: 'None of the seven empty squares closes a line of white discs for Black, so Black must pass and White moves again.' },
      },
      {
        text: ['Again, but look carefully: you may not pass while you have a move.'],
        board: rows(`
          XXXXXXXO
          OOOOOXXO
          OOXOOOXO
          OOOXOXXO
          OOOOXXXO
          OOOOXXOO
          OOOXXOOO
          X..OXO.X`, 'white'),
        try: { rule: 'pass-or-move', prompt: 'White to move: play a legal move, or pass if there is none.', explain: 'White can’t pass: c8 is a move. It flips four black discs up the long diagonal (d7, e6, f5 and g4), closed by White’s h3. b8 and g8 aren’t moves.' },
      },
    ],
  },
  {
    id: 'legal-moves',
    steps: [
      {
        text: [
          'Seeing every legal move, quickly and without missing any, is the base of everything else: you can’t judge a move you didn’t notice, and you can’t stop a threat you didn’t see.',
          'A method: go round each of your opponent’s discs that touches an empty square. For each such empty square, look along the line from it through the opponent’s disc: if one of your discs closes the line, the square is a legal move.',
        ],
      },
      {
        text: [
          'White to move: the dots are White’s five moves. g7 is the easy one to miss: it flips f6 and e5 along a diagonal, closed by White’s d4.',
          'f5 touches three black discs (e4, e5 and f6) but isn’t a move: every line from it through black discs ends in an empty square.',
        ],
        board: rows(`
          ........
          ........
          ....OX..
          .OOOX...
          ...XX...
          .....X..
          ........
          ........`, 'white'),
        rings: { look: ['g7', 'd4'], bad: ['f5'] },
      },
      {
        text: ['Your turn: a different board.'],
        board: rows(`
          ........
          ........
          ...O....
          ..XOO...
          ..XXOX..
          ...O....
          ........
          ........`, 'white'),
        try: { rule: 'all-legal', prompt: 'White to move: click every legal move.', explain: 'Check each empty square next to a black disc, in all eight directions.' },
      },
    ],
  },
  {
    id: 'corners',
    steps: [
      {
        text: [
          'A disc in a corner can never be flipped: nothing can get on the other side of it. That makes corners the most valuable squares for most of the game.',
          'A corner also helps the discs next to it: along the edges, they can be made permanent too (a later unit).',
        ],
        board: rows(`
          .OOX....
          ..OX....
          ..XXO...
          ...XO...
          ...XXO..
          ....O...
          ........
          ........`, 'black'),
        try: { rule: 'corner', prompt: 'Black can take a corner. Find it.', explain: 'a1 flips b1 and c1 along the top edge. The engine rates it 22 discs better than any other move.' },
      },
      {
        text: ['A corner often beats a move that flips more.'],
        board: rows(`
          X.X.....
          .XXX....
          XOXXXXX.
          .OXXXXXX
          OOXOXXX.
          OOXOXOOO
          O.OXOOO.
          .OOOOOO.`, 'black'),
        try: { rule: 'corner', prompt: 'Black to move: find the best move.', explain: 'h8 flips only two discs (g7 and f6); b7 would flip five. The engine rates h8 12 discs better than any other move, and b7 and h7 would each hand White a corner.' },
      },
      {
        text: [
          'One thing to keep for later: a corner you can take now is usually still there next turn, because your opponent can rarely block your way in. So taking it is seldom urgent, and when it flips a lot, a quieter move can come first. The last unit of this stage shows how to tell. Until then, take corners when you can.',
        ],
      },
    ],
  },
  {
    id: 'x-squares',
    steps: [
      {
        text: [
          'Corners are only taken when someone lets them be taken. The usual way is playing on a square next to an empty corner.',
          'The X-squares (b2, g2, b7, g7) are the most dangerous: a disc there lets the opponent reach the corner along the diagonal. Early in the game, keep off X-squares unless you can see exactly why it’s safe.',
        ],
      },
      {
        text: [
          'White to move, with two X-square moves. To see whether one gives the corner away at once, look along the diagonal from the corner through the X-square, after the move’s flips: if it runs through your discs to one of theirs, they can take the corner.',
          'b2: the diagonal from a1 runs through the new white disc on b2 to the black c3, so Black plays a1 straight away. b7: it flips c6 and d5, so the diagonal from a8 is white all the way to the empty f3. No black disc closes it, so a8 is safe for now. Only for now, though: the engine rates b7 21 discs worse than White’s best move, d7, and b2 24 worse.',
        ],
        board: rows(`
          ........
          ..XO....
          ..XX....
          .OXXOO..
          .XXXX...
          XXXXXX..
          ........
          ........`, 'white'),
        rings: { bad: ['b2', 'b7'], look: ['a1', 'c3', 'a8', 'f3'] },
      },
      {
        text: ['Your turn.'],
        board: rows(`
          ........
          ...O....
          ..OO.X..
          ..XOOOO.
          ...XOO..
          ..XOX...
          ...O.X..
          ........`, 'white'),
        try: { rule: 'safe', prompt: 'White to move: find a move that doesn’t give Black a corner.', explain: 'g2 and b7 are X-squares here, and each would let Black take the corner next to it on the very next move. Every other move is safe for now.' },
      },
    ],
  },
  {
    id: 'threat-check',
    steps: [
      {
        text: [
          'Most beginners’ games are decided by corners given away, not corners won. The cure is a habit: before every move, look at what your opponent can do after it.',
          'The quickest check: after my move, can they take a corner? They can when a line runs from an empty corner, through your discs, to one of theirs. Usually your move put a disc on that line, placed or flipped. X-squares and the edge squares next to a corner are the usual culprits, but a flip anywhere on a diagonal or an edge can open the way.',
        ],
      },
      {
        text: [
          'White to move. Four of White’s six moves (g1, g2, g7, g8) are next to an empty corner, yet none of them lets Black take it right now. The move that does is h3, two squares away from h1.',
          'Look down the h-file: h1 empty, h2 white, h3 empty, h4 black. After h3, two white discs sit between the empty h1 and a black disc, so Black plays h1 and flips both. The engine rates h3 White’s worst move, 21 discs worse than the best. Check what a move gives; don’t judge it by where it is.',
        ],
        board: rows(`
          ...OXX..
          ..O.XX.O
          ...OXXO.
          ..OOOXXX
          ..OOOXXX
          ..OOOX.X
          ..O.OX..
          ........`, 'white'),
        rings: { bad: ['h3'], look: ['h1', 'h4'] },
      },
      {
        text: ['Your turn. Check each move: after it, can White reach a corner?'],
        board: rows(`
          .XX.OOO.
          ..XXOO.O
          ..XXXOOO
          ..XXOXXO
          ..XXXOXO
          ...XXOOO
          ..XXXO.O
          ..OX....`, 'black'),
        try: { rule: 'gives-corner', prompt: 'Black to move: click every move that would let White take a corner next turn.', explain: 'Only d1. It fills the gap on the top edge: b1, c1 and d1 are then black with the white e1 beyond them, so White plays a1. g2 is an X-square, but White can’t take h1 straight away: the diagonal from h1 runs through black discs to an empty c6. It’s still Black’s worst move.' },
      },
      {
        text: ['Harder: seven moves, and a corner can open in more than one way. Check them all.'],
        board: rows(`
          .X.OOOO.
          O.XOOOO.
          OOOXOO..
          OOOOOX..
          OOOOXX..
          ..OXXX..
          ...XX...
          .OOO....`, 'black'),
        try: { rule: 'gives-corner', prompt: 'Black to move: click every move that would let White take a corner next turn.', explain: 'c1 and h2. c1 fills the top edge between b1 and the white d1, so White plays a1. h2 flips g2 (with f2, e2 and d2), and then the diagonal from h1 runs through the black g2 to the white f3, so White plays h1. b2 is an X-square but safe for now: the diagonal behind it is black all the way to the empty g7.' },
      },
    ],
  },
  {
    id: 'mobility',
    steps: [
      {
        text: [
          'Strong players don’t simply grab corners: they make the opponent give them up. If your opponent has only a few legal moves, and all of them are bad, they must play one.',
          'The number of moves you have is your mobility. Taking many discs early usually hurts your mobility and helps your opponent’s, because every disc you own is something they can flip.',
        ],
      },
      {
        text: [
          'Black has five moves here. The number on each is how many moves White would have after it.',
          'd3 leaves White 5 moves; every other move leaves 11 or more. The engine agrees: d3 is the best move, 4 discs ahead of the next. d3 flips three discs, more than f6 or d7: what counts is what your move leaves the opponent, not how much it takes.',
        ],
        board: rows(`
          ........
          .....X..
          ....XX..
          ..OOOX..
          ..XOXX..
          ..XXO...
          ....O...
          ....OOO.`, 'black'),
        labels: { c3: '12', d3: '5', b4: '11', f6: '14', d7: '14' },
        rings: { good: ['d3'] },
      },
      {
        text: ['Your turn. You don’t need exact counts: look for the move that clearly leaves fewer.'],
        board: rows(`
          ........
          ........
          ..XXXO..
          ...OO...
          ...OXX..
          .OOX....
          ..O.....
          ..O.....`, 'black'),
        try: { rule: 'fewest-replies', prompt: 'Black to move: which move leaves White the fewest replies?', explain: 'c5 leaves White 8 moves; g3 leaves 12, b8 13 and a6 15. The engine rates c5 11 discs better than any other move, and b8 would also hand White the a8 corner.' },
      },
      {
        text: ['A fuller board, the same question.'],
        board: rows(`
          .OOOOO..
          X.OOOO..
          XXXOOOO.
          XOXOOO..
          XXOXX...
          ..X.XX..
          ...X....
          ........`, 'black'),
        try: { rule: 'fewest-replies', prompt: 'Black to move: which move leaves White the fewest replies?', explain: 'd6 leaves White 8 moves; the others leave 11 to 13. The engine rates it 6 discs better than the next best.' },
      },
    ],
  },
  {
    id: 'quiet',
    steps: [
      {
        text: [
          'Beginners flip as many discs as they can. Strong players look for quiet moves instead: moves that flip discs already surrounded by others, so they open nothing new for the opponent.',
          'Japanese players measure this with openness (開放度, kaihōdo). After a move, count the empty squares touching the discs it flipped, each square once. The lower the number, the quieter the move. Each of those empty squares is a place your opponent may now be able to play.',
          'It’s a better guide than counting flips. In 300 positions from engine games, the move with the lowest openness was within 2 discs of the best move two to four times as often as the move that flipped the fewest discs.',
        ],
      },
      {
        text: [
          'Black to move. The number on each move is its openness.',
          'd3 flips e4, and every square around e4 is already taken: openness 0. The greedy c5 flips three discs and opens six squares. The engine rates d3 best and c5 15 discs worse.',
        ],
        board: rows(`
          ........
          ........
          ..X.XO..
          ..OOOO..
          ...OXX..
          ...O.X..
          ........
          ........`, 'black'),
        labels: { f2: '5', d3: '0', g3: '5', c5: '6', g5: '2', c7: '5' },
        rings: { good: ['d3'], bad: ['c5'] },
      },
      {
        text: ['Count one yourself.'],
        board: rows(`
          ........
          ........
          ..OOO...
          ..XXXX..
          ...XO...
          ........
          ........
          ........`, 'white'),
        try: { rule: 'open-squares', move: 'd6', prompt: 'White plays d6 (shown faded), which flips d5 and d4. Click every empty square next to those two discs.', explain: 'c5, c6 and e6: openness 3. Around d4 only c5 is empty; d5 adds c6 and e6.' },
      },
      {
        text: ['Now compare every move.'],
        board: rows(`
          ........
          ....XO..
          ....XX..
          ...OXXO.
          ...XXXX.
          .....O..
          ........
          ........`, 'white'),
        try: { rule: 'quietest', prompt: 'White to move: find the quietest move (the lowest openness).', explain: 'e6 flips f5, which then touches just one empty square, g6. The next quietest moves open three. The engine rates e6 best, 2 discs ahead of d1.' },
      },
      {
        text: [
          'Quiet moves usually flip few discs, so a quiet player often has fewer discs in the middlegame. Ted Landau calls this evaporation. It’s a result of quiet play, not the aim: count the open squares, not the flips.',
          'Black to move. f3 flips just one disc, but e3 then touches four empty squares. f4 flips two and opens two. The engine rates f4 7 discs better than f3.',
          'Don’t overdo it, though: with very few discs you risk being wiped out, which is a later unit. And the disc count only matters at the end.',
        ],
        board: rows(`
          ........
          ........
          ...XO...
          ..XOO.X.
          ..OOOX..
          ...OX...
          ........
          ........`, 'black'),
        labels: { e2: '5', f3: '4', f4: '2', b5: '5', c6: '6', d7: '4' },
        rings: { good: ['f4'], bad: ['f3'] },
      },
    ],
  },
  {
    id: 'corner-in-2',
    steps: [
      {
        text: [
          'Sometimes you can’t take a corner yet, but you can force it: make a move after which every reply your opponent has lets you take one.',
          'This is reading: playing moves in your head. Try your move, then go through each of the opponent’s replies, and check that each leaves you a corner. Start with two moves: yours now and yours next.',
        ],
      },
      {
        text: [
          'Black to move, and no corner to take yet. But look at the long diagonal from a1: b2, c3, d4, e5 and f6 are all white.',
          'f8 flips f7 and f6 up the f-file (and e7). Then the diagonal from a1 ends in a black disc, so a1 is a legal move for Black next turn, unless White can stop it.',
        ],
        board: CORNER_IN_2,
        rings: { good: ['f8'], look: ['a1', 'f6'] },
      },
      {
        text: [
          'After f8, White has six replies. Reading means checking every one, and each still leaves Black a1: the corner is forced. The engine rates f8 Black’s best move, 8 discs ahead of the next.',
        ],
        board: play(CORNER_IN_2, parseSquare('f8')),
        labels: { g2: 'a1', h2: 'a1', h6: 'a1', b7: 'a1', h7: 'a1', e8: 'a1' },
        rings: { look: ['a1'] },
      },
      {
        text: ['Your turn.'],
        board: rows(`
          ..OOOOOO
          ..OOXXXX
          .XXXXOXX
          XXXOOXXX
          .XXOXXO.
          ..XOXOOO
          ..OXOO..
          .OOOOOO.`, 'white'),
        try: { rule: 'corner-in', n: 2, prompt: 'White to move: force a corner within 2 moves. First move?', explain: 'h5. It leaves Black five moves, and every one is next to a corner: b1 or b2 lets White into a1, b7 into a8, g7 or h7 into h8. The engine rates h5 26 discs better than anything else.' },
      },
    ],
  },
  {
    id: 'opening-f5',
    steps: [
      {
        text: [
          'Black’s four first moves are the same move rotated, so it doesn’t matter which you pick. What matters is picking the same one every time, so the same positions come back and you learn them. This app uses f5.',
          'After f5, White has three replies: the perpendicular (d6), the diagonal (f6) and the parallel (f4). The first two are both fine. The parallel is clearly weaker: the engine’s opening book rates it about 6 discs worse.',
        ],
        board: AFTER_F5,
        try: { rule: 'moves', moves: ['d6', 'f6'], prompt: 'White to move after f5: play a good reply.', explain: 'd6 (perpendicular) and f6 (diagonal) both keep the game level; f4 (parallel) is the weaker choice.' },
      },
      {
        text: [
          'As White you’ll face all four first moves; the good replies are the same ideas rotated. The practice for this unit covers the first few moves of each line, and they come back in your reviews until you know them.',
        ],
      },
    ],
  },
  {
    id: 'checklist',
    steps: [
      {
        text: [
          'Each unit so far taught one idea, in positions picked so that idea decides. In a game, several apply at once, so you need an order. Ask three questions:',
          '1. Does it give a corner? Cross out every move that lets your opponent take a corner they couldn’t take before, and every X-square next to an empty corner.',
          '2. Which of the rest is quietest? Play the move with the lowest openness. A corner counts as quiet if it opens at most two squares more than the quietest move.',
          '3. Late in the game, with 13 or fewer empty squares, count their replies instead: play the move that leaves your opponent the fewest.',
          'In 600 positions from beginner-level games, these three questions found a move within 2 discs of the engine’s best 55% of the time, and lost about 4 discs a move on average. A random move managed 23%, and lost 11. Most of the gain comes from two habits: keeping off X-squares and playing quietly. They won’t find the best move every time; later units add what they miss.',
        ],
      },
      {
        text: [
          'White to move. The numbers are openness.',
          'b2 opens nothing, but it is an X-square and lets Black take a1: cross it out. Of the rest, d6 is the quietest. The engine rates d6 best and b2 31 discs worse.',
        ],
        board: rows(`
          ..O.....
          ..OOXO..
          .XXXXX..
          XXXOX...
          ..OXX...
          ....X...
          ........
          ........`, 'white'),
        labels: { b2: '0', a3: '2', f4: '4', a5: '3', f5: '4', d6: '1', f6: '3' },
        rings: { good: ['d6'], bad: ['b2'] },
      },
      {
        text: [
          'A corner is worth a lot, but it won’t run away. White can take a1, which opens three squares; a3 flips four discs and opens none. The engine rates a3 best and a1 17 discs worse, and after a3, whatever Black plays, a1 is still there for White.',
          'In beginner-level games, when the engine preferred another move to an available corner, the corner was still there a move later 95% of the time. Take a corner when it is quiet, or when nothing quieter is safe.',
        ],
        board: rows(`
          ....O.X.
          XXXOOO..
          .XXXXOO.
          OOOXOO..
          OOXOOXO.
          OOOO....
          ........
          ........`, 'white'),
        labels: { a1: '3', b1: '4', c1: '2', d1: '3', a3: '0', f6: '3', g6: '3' },
        rings: { good: ['a3'], bad: ['a1'] },
      },
      {
        text: [
          'Black to move, with 12 empty squares, so the numbers are now White’s replies.',
          'b2 and g1 would let White take a1, and b8 would give a8: cross them out. Of the rest, g5 is the quietest, but this late, count replies: f5 leaves White two moves, the others four. The engine rates f5 best, 22 discs ahead of g5.',
        ],
        board: rows(`
          .XXXXX.O
          X.OOXXOO
          XXXXXOOO
          XXOXOOXO
          XXXOO..O
          XXOXO.O.
          .OOOOO..
          ..OXXXXX`, 'black'),
        labels: { g1: '3', b2: '3', f5: '2', g5: '4', f6: '4', b8: '5' },
        rings: { good: ['f5'], bad: ['g5'] },
      },
      {
        text: ['Your turn: all three questions.'],
        board: rows(`
          ........
          ........
          .....O..
          ..XOOO..
          X.XOXO..
          .XXXO...
          ..XXXO..
          ..XXX...`, 'white'),
        try: { rule: 'checklist', prompt: 'White to move: choose a move with the three questions.', explain: 'b7 is an X-square and b8 would give Black a8: cross them out. Of the rest, f6 opens nothing: it flips e5, which is already surrounded. The engine rates f6 best, 12 discs ahead of a6.' },
      },
      {
        text: ['One more.'],
        board: rows(`
          ........
          ........
          ...XXXOO
          ...XXOO.
          ...XOXOO
          ....OOX.
          ....O...
          ........`, 'black'),
        try: { rule: 'checklist', prompt: 'Black to move: choose a move with the three questions.', explain: 'g2 and g7 are X-squares: cross them out. Of the rest, h4 is the quietest: g4 and f4, the discs it flips, touch no empty square. The engine rates h4 best, 5 discs ahead of d6; g2 would be 48 discs worse.' },
      },
    ],
  },
  // ---------------- S2 ----------------
  {
    id: 'stability',
    steps: [
      {
        text: [
          'Discs that can never be flipped are called stable. Only stable discs are sure to count at the end.',
          'A disc is stable when it can’t be flipped along any of its four lines (across, down, and both diagonals). Along each line, it needs a full line, the board’s edge, or a stable disc of its own colour next to it. That’s why stability grows out from corners: a corner is stable, so an unbroken row of your discs along the edge from your corner is stable too.',
        ],
      },
      {
        text: [
          'Black’s corner a1 is stable, and so are a2 to a5: an unbroken black line down the a-file from the corner.',
          'h4 is on an edge too, but it isn’t stable. An edge disc can only be flipped along its edge, and h3 and h5 are both empty: White may still get a disc on one side and play the other.',
        ],
        board: rows(`
          XOO..O..
          XOOOOO..
          XOXOOXX.
          XXXXXXXX
          XXXXXOX.
          .OXXXXO.
          ....X...
          ........`, 'white'),
        rings: { good: ['a1', 'a2', 'a3', 'a4', 'a5'], bad: ['h4'] },
        hideMoves: true,
      },
      {
        text: ['Your turn.'],
        board: rows(`
          O.OOOOO.
          O.OOOO..
          OOOOOOX.
          OOXXOXO.
          .OOXXXOO
          .XXXXX..
          ....OX..
          ........`, 'white'),
        try: { rule: 'stable', prompt: 'Click every white disc that can never be flipped.', explain: 'a1 is a corner, and a2, a3 and a4 continue in an unbroken white line down the a-file from it. The white discs from c1 to g1 aren’t stable: b1 and h1 are empty, so Black may still get round them along the top edge.' },
      },
      {
        text: ['Stable discs aren’t always urgent, though.'],
        board: rows(`
          XO......
          .XO.....
          ..XOO...
          ..XXO...
          ...OXX..
          ....O...
          ........
          ........`, 'black'),
        try: { rule: 'moves', moves: ['c1'], prompt: 'Black owns a1. Which move adds stable discs to it?', explain: 'c1 flips b1 (and c2), so a1, b1 and c1 form an unbroken black line from the corner along the edge: none of them can ever be flipped. But stable discs aren’t always urgent. The engine rates c1 well (about +14) but the quiet d6 about 10 discs better: the edge will still be there later, so first check whether a calmer move is stronger.' },
      },
    ],
  },
  {
    id: 'frontier',
    steps: [
      {
        text: [
          'A frontier disc is one next to an empty square. Your frontier discs are what your opponent plays against: each empty square beside them is a possible move for them.',
          'A connected line of your frontier discs is a wall. A wall gives your opponent many moves and leaves you nothing to flip on that side. Discs in the middle of a solid mass, with no empty neighbours, are interior discs, and they’re harmless.',
          'Counting frontier discs is a quick way to see who is doing better in the middlegame: fewer is usually better.',
        ],
      },
      {
        text: [
          'White’s eight discs: the six ringed red touch at least one empty square, so they’re frontier discs. e3 and e4, ringed green, have every square around them taken: they’re interior.',
        ],
        board: rows(`
          ........
          ...OXX..
          ..OOOOX.
          ..OXOX..
          .OXXXX..
          ........
          ........
          ........`, 'white'),
        rings: { bad: ['d2', 'c3', 'd3', 'f3', 'c4', 'b5'], good: ['e3', 'e4'] },
        hideMoves: true,
      },
      {
        text: ['Your turn: Black’s discs this time.'],
        board: rows(`
          ........
          ..OOX...
          .XXXXX..
          ..XXXX..
          .XXXOO..
          .OOOO...
          ....O...
          ........`, 'black'),
        try: { rule: 'frontier', prompt: 'Click every black frontier disc (a disc next to an empty square).', explain: 'Black has 13 discs. d3, d4, e4 and d5 are interior: every square around them is taken. The other nine touch an empty square.' },
      },
    ],
  },
  {
    id: 'pqm',
    steps: [
      {
        text: [
          'The ideal quiet move is the perfectly quiet move: it flips exactly one disc and gives the opponent no move they didn’t already have. When one exists it’s often a strong choice, but not a rule: as a rule it costs discs from about 1200 up, because something else on the board can matter more. Learn to see when it decides.',
        ],
      },
      {
        text: [
          'White to move. f5 flips one disc (e4), and afterwards Black has no move they didn’t have before: it’s perfectly quiet, and the engine’s best move.',
          'g3 also flips a single disc, but it gives Black three new moves (g4, h4 and g5), and the engine rates it 3 discs worse.',
        ],
        board: rows(`
          ........
          .....X..
          ..OOX...
          .XXXXX..
          .OOOO...
          ........
          ........
          ........`, 'white'),
        rings: { good: ['f5'], bad: ['g3'] },
      },
      {
        text: ['Your turn.'],
        board: rows(`
          ..XO....
          ..XOXX..
          ..XO...O
          OOOXOXO.
          ..XXXO..
          ...X.O..
          ........
          ........`, 'black'),
        try: { rule: 'pqm', prompt: 'Black to move: find the perfectly quiet move.', explain: 'f3 flips a single disc and gives White no square it didn’t already have. Of Black’s twelve moves, it’s the only one like that, and the engine rates it joint best.' },
      },
    ],
  },
  {
    id: 'poison',
    steps: [
      {
        text: [
          'Your own discs can spoil a quiet move. A move flips along every line that one of your discs closes, so a disc of yours in the wrong place can make a quiet move also flip a row of frontier discs. That disc is a poison disc.',
          'Loud moves create poison discs, so one loud move tends to lead to another. When you look for a quiet move and every candidate flips too much, look for the disc that’s causing it.',
        ],
      },
      {
        text: [
          'White’s d6 flips e5, closed by f4, and e5 ends up surrounded: quiet so far. But White’s f6 closes the sixth row too, so d6 also flips e6, which touches the empty squares below it.',
          'f6 is the poison disc: without it, d6 would flip only e5.',
        ],
        board: rows(`
          ........
          ........
          ..X.....
          ...XOO..
          ...XXO..
          ....XO..
          ........
          ........`, 'white'),
        rings: { look: ['d6'], bad: ['f6'] },
        hideMoves: true,
      },
      {
        text: ['Your turn.'],
        board: rows(`
          ........
          ........
          ..O.OX..
          ..XOXX..
          ..XXOX..
          ...O....
          ........
          ........`, 'black'),
        try: { rule: 'poison', move: 'd3', prompt: 'Black’s d3 (shown faded) would be quiet, but one black disc makes it also flip a disc next to empty squares. Click that disc.', explain: 'd3 flips d4 quietly: it ends up surrounded. But f3 closes the third row, so d3 also flips e3, which touches empty squares above it. Without the disc on f3, d3 would be quiet.' },
      },
    ],
  },
  {
    id: 'edges',
    steps: [
      {
        text: [
          'Edges look safe: a disc on an edge can’t be flipped from the outside. But it can still be flipped along the edge until it’s joined to a corner, as with stable discs. And an early edge move usually flips discs towards the middle, opening squares for your opponent.',
          'In 300 positions from engine games, about 6 in 10 of the edge moves on offer (C-squares not counted) were at least 6 discs worse than the best move. So edges can wait: judge an edge move like any other, by its openness, and look for a quiet move inside first.',
        ],
      },
      {
        text: [
          'White to move. The numbers are openness.',
          'c5 opens nothing. The edge moves d8 and e8 open four and two squares, and the engine rates them 6 to 8 discs worse than c5.',
        ],
        board: rows(`
          ........
          ........
          ....O...
          ..XOOOO.
          ...XOOO.
          ..XXXX..
          ....XX..
          .....X..`, 'white'),
        labels: { b4: '5', c5: '0', b7: '5', c7: '2', d7: '2', g7: '1', d8: '4', e8: '2' },
        rings: { good: ['c5'], bad: ['d8', 'e8'] },
      },
      {
        text: [
          'That doesn’t mean never. Black to move: e1 takes an edge, but it flips only d1 and d2, which were already surrounded: openness 0. Every other move opens at least one square, and the engine rates e1 best, 9 discs ahead of the next move.',
        ],
        board: rows(`
          ..XO.X..
          ..XOX...
          O.XOXX..
          OOOOO...
          OOOOO...
          OOOO....
          ...O....
          ........`, 'black'),
        labels: { e1: '0', f5: '1', c7: '2', e6: '3', f6: '3', b7: '4', a7: '2' },
        rings: { good: ['e1'] },
      },
      {
        text: ['Your turn.'],
        board: rows(`
          ........
          ........
          .OOO.XX.
          ..OOOX..
          ...OXO..
          .XXXXO..
          ....X...
          ....X...`, 'white'),
        try: { rule: 'moves', moves: ['g4', 'f7', 'd7'], prompt: 'White to move: find a good move.', explain: 'f7 opens one square and g4 two; the engine rates both best, with d7 2 discs behind. The edge move a6 flips four discs and opens eight squares: 12 discs worse.' },
      },
    ],
  },
  {
    id: 'c-squares',
    steps: [
      {
        text: [
          'The C-squares are the edge squares next to a corner: b1, g1, a2, h2, a7, h7, b8, g8. While that corner is empty, a move there is usually a mistake. In positions from engine games and from beginner-level games, about 6 C-square moves in 7 cost 6 discs or more against the best move, nearly as often as X-squares (9 in 10).',
          'Three questions show why. Can they take the corner at once? About half the time, yes. Can they force it within two moves, as in the take-a-corner unit? About one time in eight. And when neither, can they still play on that edge afterwards? Usually they can, and then the C-square costs 6 discs or more about 5 times in 6.',
        ],
      },
      {
        text: [
          'Black to move. b1 is one of the quietest moves here, opening just one square, but that square is a1: after b1, White takes the corner. The engine rates b1 46 discs worse than c7.',
        ],
        board: rows(`
          ..OX....
          XOOX....
          XOOXX...
          XOXOXXX.
          XXXXOO..
          XXXOOO..
          ........
          ........`, 'black'),
        rings: { good: ['c7'], bad: ['b1'] },
      },
      {
        text: [
          'Black to move. After b1, White can’t take a1, now or within two moves. But b1 gives White a new move on that edge, c1, and the engine rates it 15 discs worse than d6.',
        ],
        board: rows(`
          ...OOOO.
          O.OOOO..
          OOOXOX..
          OXOOOX..
          O.OOOX..
          ..O.XX..
          ...X....
          ........`, 'black'),
        rings: { good: ['d6'], bad: ['b1'] },
      },
      {
        text: [
          'When can a C-square work? When it gives no corner, now or in two moves, and leaves the opponent nothing to play on that edge. Passing all three makes it possible, not automatic: the engine still often prefers another move. Failing any one almost always makes it a mistake.',
          'White to move. Right now Black could take a1: the top edge runs from four white discs to a black one on f1. g1 flips f1 and leaves six white discs from b1 to g1. Black can no longer take a1 and has no move on that edge at all. The engine rates g1 best, 20 discs ahead of the next move. Six discs from b to g like this (a balanced edge) is one of the strongest edges you can have.',
        ],
        board: rows(`
          .OOOOX..
          ..XXXX..
          .OOXXXOX
          OOXOXXOX
          OOOXXXXX
          .OXXXX.X
          ..XX.X..
          ..XX....`, 'white'),
        rings: { good: ['g1'] },
      },
      {
        text: [
          'So read the corner first: after a C-square, can the opponent take it or force it within two moves? Then ask whether it’s a good move at all. Most aren’t: treat one as good only when it passes all three questions, and even then count it against the other moves.',
        ],
      },
    ],
  },
  {
    id: 'wipeouts',
    steps: [
      {
        text: [
          'Having few discs is a means, not the goal. With only a disc or two you can be wiped out, which ends the game at once (64–0 in a tournament).',
          'When you’re very low on discs, prefer a move that gets a disc onto an edge, where it can only be flipped along that edge, or a move that flips in more than one direction.',
        ],
      },
      {
        text: [
          'White has one disc, d4. Four of White’s six moves (d2, d6, b2 and f6) make a line of three white discs with a black disc at its end: Black plays the other end, flips all three, and the game is over.',
          'f2 and g4 also make a line, but both its ends are empty, so no single black move flips every white disc. The engine rates them about 80 discs better than the other four.',
        ],
        board: rows(`
          ........
          ........
          .XXXXX..
          ...OXX..
          ...XXX..
          ........
          ........
          ........`, 'white'),
        rings: { bad: ['d2', 'd6', 'b2', 'f6'], good: ['f2', 'g4'] },
      },
      {
        text: ['Your turn.'],
        board: rows(`
          ........
          ..XO....
          .OOO....
          ........
          ..O..O..
          ........
          ........
          ........`, 'black'),
        try: { rule: 'wiped', prompt: 'Black has one disc. Click every move that would let White wipe you out.', explain: 'c4 and e4 each make a line of three black discs with a white disc at the far end, so White plays at the near end (c1 or b1) and flips all of them: game over. After a4 or e2, no single white move reaches every black disc. a4 is safest in the long run: an edge disc can only be flipped along the edge.' },
      },
    ],
  },
  {
    id: 'opening-principles',
    steps: [
      {
        text: [
          'In the opening, play quietly in the middle and keep your discs together. Leave the edges alone until there’s a reason to go there, and avoid moves that stick out of your group.',
          'Re-flipping the disc your opponent just flipped is often good: it changes little. The central 16 squares (c3 to f6) are a reasonable place to look first, but not a rule.',
          'Many opening moves do one of three things: take a perfectly quiet move, set one up for yourself, or take away your opponent’s. Avoid creating one for your opponent where they had none, unless your move gains something bigger: in tournament mistakes that’s a frequent fault, but not a reliable sign on its own.',
        ],
      },
      {
        text: [
          'Black to move. The numbers are openness, as in the quiet-moves unit.',
          'd3 flips one disc in the middle and opens nothing. The edge moves a3 and a4 are 12 and 9 discs worse: the edges can wait.',
        ],
        board: rows(`
          ........
          ....X...
          ..O.X...
          .OOOX...
          ..XXOX..
          ..X.OO..
          ........
          ........`, 'black'),
        labels: { c2: '5', a3: '4', b3: '2', d3: '0', a4: '5', d7: '3', e7: '4', f7: '6' },
        rings: { good: ['d3'], bad: ['a3', 'a4'] },
      },
      {
        text: ['Your turn.'],
        board: rows(`
          ........
          ........
          ..O.....
          .XXXXO..
          ..OXXX..
          ...O.X..
          ....O...
          ........`, 'white'),
        try: { rule: 'moves', moves: ['e3', 'd3'], prompt: 'White to move: find a good move.', explain: 'e3 or d3. Both flip in the middle (e3 just d4, opening one square; d3 d4 and d5), and the engine rates them best, d3 one disc behind e3. The edge moves a3, a4 and a5 open four to seven squares and are 6 to 15 discs worse.' },
      },
    ],
  },
  {
    id: 'regions',
    steps: [
      {
        text: [
          'Near the end, the empty squares split into separate regions. In each region, playing the last square is an advantage: nothing can answer that move inside the region, and your opponent had to open the region up first.',
          'If both sides keep playing in a region, whoever moves into an odd region (1, 3 or 5 empty squares) first also plays its last square. So when you have a choice, play into odd regions and leave even ones for later. This is parity. White has it by default: there are 60 empty squares and Black moves first, so without passes White makes the last move of the game.',
          'Parity is a guide, not a law. In 600 endgames from beginner-level games, with moves into both kinds of region, a move into an odd region was within 2 discs of perfect play 47% of the time, and one into an even region 28%. Counting replies, the third question of your checklist, did better on its own (57%), and the two together best (60%).',
          'So add parity to that question: late in the game, play the move that leaves your opponent the fewest replies, and when moves tie, the one into an odd region. Corners still come first.',
        ],
      },
      {
        text: [
          'White to move, with nine empty squares in three regions: a5 alone, a7 to c8 (six squares), and f8 with g8. The number on each move is the size of its region.',
          'a5 fills a one-square region: nothing can answer it there. g8 or f8 opens the two-square region, and Black takes the other square, so Black gets the last move there. a5 also leaves Black the fewest replies, 4 against 6, so both questions agree. White is losing either way, but a5 loses by 8, g8 by 18 and f8 by 20.',
        ],
        board: rows(`
          XOOOOOOO
          XOOOXXOX
          XOXOXOXX
          XXXXOXXX
          .OOOXOXX
          XOOOOXXX
          ...OOXXX
          ...OO..X`, 'white'),
        labels: { a5: '1', g8: '2', f8: '2' },
        rings: { good: ['a5'], bad: ['g8', 'f8'] },
      },
      {
        text: ['First, see the regions.'],
        board: rows(`
          X....X..
          X.O..X..
          XXXXXXXO
          XXXOXOXX
          XXOXOOXX
          XOXXXOXX
          XOOOXXXX
          XOOOOOOO`, 'white'),
        try: { rule: 'odd-regions', prompt: 'White to move: click every move into an odd region.', explain: 'b1 to e2 is one region of seven empty squares: b2, d2 and e2 go into it. g1, g2 and h2 go into the four-square region from g1 to h2.' },
      },
      {
        text: ['Your turn: count replies first, and if they tie, look at the regions.'],
        board: rows(`
          XOOOOOOO
          XXXXXXO.
          XXXXXOX.
          OOXXOOOO
          .OOOXOOX
          .OOOXOXX
          ...OXXXX
          ....XOOO`, 'white'),
        try: { rule: 'moves', moves: ['d8'], prompt: 'White to move: find a good move.', explain: 'All three moves leave Black 8 replies, so the regions decide. d8 goes into the nine-square region. h2 or h3 would open the two-square region, and Black would answer with the other square, getting the last move there. With perfect play d8 wins by 2; h2 and h3 lose by 14.' },
      },
      {
        text: ['One more.'],
        board: rows(`
          OOOOOOOO
          XXXXOOO.
          OXOOXOOO
          OOOXOXOX
          OXXXXXXX
          .XOOOOOX
          X.OOOO..
          .XXX.O..`, 'white'),
        try: { rule: 'moves', moves: ['a6'], prompt: 'White to move: find a good move.', explain: 'a6 and h7 both leave Black 6 replies. a6 goes into the three-square region from a6 to a8, h7 into the four-square one. With perfect play a6 loses by 4 and h7 by 20. b7, also into an odd region, leaves Black 7 replies and hands over a8: it loses by 30.' },
      },
    ],
  },
  {
    id: 'counting',
    steps: [
      {
        text: [
          'With a few empty squares left, you can work out the result exactly. Strong players count every endgame they can, and it’s the best training for seeing the board.',
          'With two empty squares, there are only two orders: you take one square and your opponent the other (if they can), or the reverse. Count only the discs that change. Rose calls it plus/minus: start from the current difference and add up what each move changes.',
          'Count in one step: picture the final board and count discs column by column, rather than replaying move by move. Don’t forget passes: if your opponent can’t take the last square, you may get both.',
        ],
      },
      {
        text: ['Try it. Count both orders before you click.'],
        board: rows(`
          OXXXXXXX
          OOOOOOXX
          OXXOXXXX
          OXXOOXXX
          OXOOXOXX
          OOOXXXXX
          OOOOOOOO
          ..XXXXXO`, 'black'),
        try: { rule: 'moves', moves: ['a8'], prompt: 'Black to move, two squares left: which one wins?', explain: 'a8. It flips four discs (b7, c6, d5 and e4); White then takes b8, and the game ends 33–31 to Black. b8 first lets White take the a8 corner, and Black loses 31–33.' },
      },
    ],
  },
  {
    id: 'corner-in-3',
    steps: [
      {
        text: [
          'The same idea, one move deeper: a first move, every reply, a second move, every reply, then the corner. Look for moves that leave your opponent very few replies; those are the lines you can read to the end.',
          'Check every reply, not just the natural one. Often the defence is a move that gives up a different corner or flips the key disc back.',
        ],
      },
      {
        text: ['Try it. Start with moves that leave Black very few replies.'],
        board: rows(`
          XOOOOO..
          .XOOXO.X
          XOXXXOXX
          OOXXXXXX
          XXXXXXXX
          .XXXXXXX
          ..XXXX.X
          ..XXX...`, 'white'),
        try: { rule: 'corner-in', n: 3, prompt: 'White to move: force a corner within 3 moves. First move?', explain: 'a2. It leaves Black only g1 and g2. After g1, White plays b7, and each of Black’s three replies (a6, a7, b8) lets White into a8. After g2, White plays f8 or g8, and every reply lets White into h1. The engine rates a2 24 discs better than any other move.' },
      },
    ],
  },
  // ---------------- S3 ----------------
];

/**
 * Readings outside the units, shown with the lens they belong to (src/core/lenses.ts, `reading`). In our own words;
 * the ideas are credited to the books they come from, and every claim about a position was checked with the engine.
 */
export const READINGS: Lesson[] = [
  {
    id: 'defence', title: 'Playing defence',
    steps: [
      {
        text: [
          'Every question so far was about your own move: what it gives, how many replies it leaves, how much it opens. Strong players ask one more before they play: where does my opponent want to go next?',
          'Brian Rose, a former world champion, describes three kinds of defensive move. Flip the disc their move needs, so they can’t play there any more. Play there yourself. Or make their move worse, so that it would now flip discs next to empty squares.',
          'The second is the easiest to see and the one to check first. In 400 mistakes by rated tournament players, the best move was the very square the opponent would have answered with about one time in five. The other two are real but hard to judge by eye: there, let the counts decide.',
        ],
      },
      {
        text: [
          'Black to move. d7 and c3 are both quiet: each opens one empty square. But after d7, White’s best reply is c3. Black plays c3 first, and the engine rates it 7 discs better than d7.',
        ],
        board: rows(`
          .....X..
          ...XXO..
          .O.XOOOX
          .OOOXXOO
          .XOOXOOO
          ..XXOO.X
          ..X.XO..
          ........`, 'black'),
        rings: { good: ['c3'], bad: ['d7'] },
      },
      {
        text: ['Your turn.'],
        board: rows(`
          ...X....
          ..XXO...
          .XXOOX..
          XXXXOO..
          .OXOOO..
          .XXXOO..
          ..XOX...
          ..O..X..`, 'black'),
        try: { rule: 'moves', moves: ['d8'], prompt: 'Black to move. g3 looks natural. Where would White answer it? Play there first.', explain: 'd8. After g3, White’s best reply is d8. Taken first, it’s Black’s best move: 3 discs ahead of e8 and 9 ahead of g3.' },
      },
    ],
  },
  {
    id: 'tempo', title: 'Tempo and free moves',
    steps: [
      {
        text: [
          'Late in the middlegame the board splits into areas, and the safe moves in each run out one by one. A player with no safe move left has to give something away, often a corner.',
          'A spare move changes who that is. If you can play one more move in an area than your opponent can, they have to move first somewhere else. Players call that gaining a tempo.',
          'The purest spare move is a free move: a square your opponent can’t play, where your move opens nothing for them. Ted Landau’s advice is to keep free moves until you need them. Taking one too early spends your spare move for nothing.',
        ],
      },
      {
        text: [
          'Black to move. a8 is a free move, and a corner: White can’t play there, and taking it opens nothing. But it isn’t going anywhere. Black plays h3 first, and after White’s best reply, h4, a8 is still Black’s. The engine rates h3 14 discs better than taking a8 now.',
        ],
        board: rows(`
          OOOOOOO.
          XXXXXO..
          XXOXOXX.
          OOXOOXO.
          OOOOOOOO
          XOOOXXO.
          .OOXXX..
          .OO.XXX.`, 'black'),
        rings: { good: ['h3'], bad: ['a8'] },
      },
      {
        text: ['Your turn.'],
        board: rows(`
          .XXXXXX.
          ..XXXX.O
          OOXXOOOO
          OOXOOOOO
          .XXXOOOO
          ..XXOXOO
          ..XOOXX.
          .XXXXXX.`, 'white'),
        try: { rule: 'moves', moves: ['a5'], prompt: 'White to move. h8 is a free corner: Black can’t take it. Find a better move first.', explain: 'a5. h8 stays White’s: Black can’t play there, and after a5 and Black’s best reply, g2, it’s still there. Taking it now is 34 discs worse than a5.' },
      },
    ],
  },
];

/** A unit's lesson or a reading, by id. */
export const lessonById = (id: string): Lesson | undefined => LESSONS.find((l) => l.id === id) ?? READINGS.find((l) => l.id === id);
