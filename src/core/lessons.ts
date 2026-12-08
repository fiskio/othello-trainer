import { BLACK, EMPTY, WHITE, type Position } from './board.ts';
import type { Rule } from './practice.ts';

/**
 * One short lesson per curriculum unit (ids match UNITS in curriculum.ts), written for this app from
 * the ideas in docs/othello-knowledge.md. Positions were built or generated here, not taken from the
 * books. "Try it" steps name a rule, and the answer is computed from the position; every judgment
 * claim was checked with the engine (level 21, or exact).
 */
export interface LessonStep {
  text: string[]; // paragraphs
  board?: Position;
  try?: Rule & { prompt: string; explain: string };
}

export interface Lesson {
  id: string;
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
          'One move can flip in several directions at once, and every disc caught in a line must flip: you don’t get to choose. Discs flipped by a move never set off further flips.',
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
        text: ['Try it.'],
        board: rows(`
          ..XXO...
          ..XX....
          OOOXOO..
          OOOOOO..
          O.XXXX..
          ..X.X...
          ........
          ........`, 'black'),
        try: { rule: 'gives-corner', prompt: 'Black to move: click every move that would let White take a corner next turn.', explain: 'Only a2: after it, the black disc on a2 sits between the empty a1 and the white disc on a3, so White plays a1. Black’s other eight moves are safe for now.' },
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
        board: rows(`
          ........
          ...XOX..
          ..OXOX..
          ...XO...
          ...XOXX.
          ....OOO.
          ...OOO..
          ....O...`, 'black'),
        try: { rule: 'fewest-replies', prompt: 'Black to move: which move leaves White the fewest replies?', explain: 'f4 leaves White 10 moves; every other move leaves at least 13. It flips two interior discs and makes no new wall. The engine agrees: it’s the best move here.' },
      },
    ],
  },
  {
    id: 'evaporation',
    steps: [
      {
        text: [
          'Beginners try to have more discs. Early in the game that’s backwards: few discs mean few targets for your opponent, so they have few moves and you have many. Ted Landau calls keeping your disc count low “evaporation”.',
          'It goes further: in Othello, having to move is often a burden. In one of Brian Rose’s examples, just making it the other side’s turn in the same position changes the evaluation by about 10 discs.',
          'Don’t overdo it, though. With very few discs you risk being wiped out, which is a later unit. Disc count only matters at the end.',
        ],
      },
      {
        text: ['Try it.'],
        board: rows(`
          ........
          ........
          ...XO...
          ...XX...
          ..OXXO..
          ...XXX..
          ...OX...
          ........`, 'white'),
        try: { rule: 'moves', moves: ['f7'], prompt: 'White to move: find a good move.', explain: 'f7 flips two discs (f6 and e7). The greedy d2 takes four, all down the d-file, and the engine rates it more than 10 discs worse.' },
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
        text: ['Try it.'],
        board: rows(`
          ........
          .OXXXX..
          XXOOOOO.
          .XXOOOO.
          .XXXO.X.
          .XXOOO..
          ..OOOO..
          ..O.O...`, 'black'),
        try: { rule: 'corner-in', n: 2, prompt: 'Black to move: force a corner within 2 moves. First move?', explain: 'f5, a move in the middle of the board. After it, every one of White’s 15 replies leaves Black a corner, almost always a1. Reading means checking each reply, not only the obvious one.' },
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
  // ---------------- S2 ----------------
  {
    id: 'stability',
    steps: [
      {
        text: [
          'Discs that can never be flipped are called stable. Only stable discs are sure to count at the end.',
          'A disc is stable when it can’t be flipped along any of its four lines (across, down, and both diagonals). Along each line, it needs a full line, the board’s edge, or a stable disc of its own colour next to it. That’s why stability grows out from corners: a corner is stable, so an unbroken row of your discs along the edge from your corner is stable too.',
        ],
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
        text: ['Try it.'],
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
    id: 'quiet',
    steps: [
      {
        text: [
          'A quiet move changes the board as little as possible: it makes few new frontier discs, usually by flipping few discs and mostly interior ones. A loud move flips many frontier discs and hands the opponent new moves.',
          'Brian Rose points out that moves flipping only along a diagonal are often quiet: a good first place to look.',
        ],
      },
      {
        text: ['Try it.'],
        board: rows(`
          ........
          ........
          ..O.O...
          ..XOXX..
          ..XOXO..
          ..XXX.O.
          ...X....
          ........`, 'white'),
        try: { rule: 'quietest', prompt: 'White to move: find the quietest move (the fewest new frontier discs).', explain: 'f6 makes one new frontier disc; the loudest moves make four. The engine rates f6 close to its first choice.' },
      },
    ],
  },
  {
    id: 'pqm',
    steps: [
      {
        text: [
          'The ideal quiet move is the perfectly quiet move: it flips exactly one disc and gives the opponent no move they didn’t already have. When one exists, it’s usually a strong choice.',
        ],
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
        text: ['Try it.'],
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
    id: 'wipeouts',
    steps: [
      {
        text: [
          'Having few discs is a means, not the goal. With only a disc or two you can be wiped out, which ends the game at once (64–0 in a tournament).',
          'When you’re very low on discs, prefer a move that gets a disc onto an edge, where it can only be flipped along that edge, or a move that flips in more than one direction.',
        ],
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
          'Many opening moves do one of three things: take a perfectly quiet move, set one up for yourself, or take away your opponent’s. Never create one for your opponent.',
        ],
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
          'Parity is a guide, not a law: running your opponent out of moves still comes first, and corners still matter.',
        ],
      },
      {
        text: ['Try it.'],
        board: rows(`
          ..XXO...
          .XXXOO.X
          OXOOXOXX
          OOXXXXOX
          OXOXXOOX
          OOXOXOXX
          O.OXOOOX
          ..OOOOOX`, 'black'),
        try: { rule: 'moves', moves: ['b8'], prompt: 'Black to move: find the best move.', explain: 'The regions: a1 b1 a2 (3 squares, but Black can’t move there yet), f1 g1 h1 g2 (4) and b7 a8 b8 (3). The best move, b8, goes into an odd region and wins by 4 with perfect play; moves into the even region lose. b7 is in the same odd region but loses by 4: parity is a guide, so still check.' },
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
    ],
  },
  // ---------------- S3 ----------------
  {
    id: 'c-squares',
    steps: [
      {
        text: [
          'The C-squares are the edge squares next to a corner: b1, g1, a2, h2, a7, h7, b8, g8. Unlike X-squares, they are often fine. It depends on the rest of that edge.',
          'A C-square is dangerous when it stands alone, or when the opponent can get a disc beyond it on the same edge: then a move into the corner closes the line. It is usually safe when your own discs fill the edge next to it, because there is nothing to attack. An edge with six of your discs from b to g (a “balanced edge”) is one of the strongest edges you can have, C-squares included.',
          'In the practice, the engine decides whether each C-square move is good or bad. Before answering, look along that edge: who owns the discs there, and could the opponent reach the corner?',
        ],
      },
    ],
  },
];
