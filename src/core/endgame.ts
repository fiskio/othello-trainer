import { BLACK, count, finalScore, flipsFor, isGameOver, legalMoves, pass, play, type Player, type Position } from './board.ts';
import { squareName } from './notation.ts';

/**
 * Counting endgames (docs/plans/13-coach-review.md, finding 6): an exact solver for the few empty squares a beginner
 * counts, the score after each move of a line, the lesson for each depth of the endgame ladder, and the worked
 * example it steps through.
 */

/** The final disc difference for the side to move with perfect play from both sides; empty squares go to the winner. */
export function exactValue(pos: Position, alpha = -64, beta = 64): number {
  const moves = legalMoves(pos);
  if (!moves.length) {
    const passed = pass(pos);
    if (!legalMoves(passed).length) return diffFor(pos, pos.toMove);
    return -exactValue(passed, -beta, -alpha);
  }
  let best = -65;
  for (const m of moves) {
    const v = -exactValue(play(pos, m), -beta, -alpha);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/** The final difference for `player` on a finished board. */
function diffFor(pos: Position, player: Player): number {
  const f = finalScore(pos.cells);
  return player === BLACK ? f.black - f.white : f.white - f.black;
}

/** Each legal move's exact value for the side to move, by square name. */
export function exactValues(pos: Position): Record<string, number> {
  return Object.fromEntries(legalMoves(pos).map((m) => [squareName(m), -exactValue(play(pos, m))]));
}

/** The rest of the game with perfect play from both sides (null: a pass); a tie goes to the first square. */
export function perfectLine(pos: Position): (number | null)[] {
  const out: (number | null)[] = [];
  let p = pos;
  while (!isGameOver(p)) {
    const ms = legalMoves(p);
    if (!ms.length) { out.push(null); p = pass(p); continue; }
    let best = ms[0]!, bv = -65;
    for (const m of ms) {
      const v = -exactValue(play(p, m));
      if (v > bv) { bv = v; best = m; }
    }
    out.push(best);
    p = play(p, best);
  }
  return out;
}

/** One move of a counted line: who played where (null: a pass), how many it flipped, and the score after it. */
export interface CountStep { player: Player; sq: number | null; flips: number; black: number; white: number; after: Position }

/** The score after each move of `moves`, played from `pos`. */
export function countSteps(pos: Position, moves: (number | null)[]): CountStep[] {
  const out: CountStep[] = [];
  let p = pos;
  for (const m of moves) {
    const player = p.toMove;
    const flips = m === null ? 0 : flipsFor(p.cells, player, m).length;
    p = m === null ? pass(p) : play(p, m);
    const c = count(p.cells);
    out.push({ player, sq: m, flips, black: c.black, white: c.white, after: p });
  }
  return out;
}

export const sideName = (p: Player) => (p === BLACK ? 'Black' : 'White');
const otherSide = (p: Player) => (p === BLACK ? 'White' : 'Black');
/** "Black 35, White 27". */
export const scoreText = (black: number, white: number) => `Black ${black}, White ${white}`;
/** A final score from `player`'s side: "35–29". */
export const finalFor = (pos: Position, player: Player) => {
  const f = finalScore(pos.cells);
  return player === BLACK ? `${f.black}–${f.white}` : `${f.white}–${f.black}`;
};
/** Discs `player` finishes with after `first` and perfect play from both sides. */
export const finishWith = (pos: Position, first: number) => 32 + -exactValue(play(pos, first)) / 2;

/** A counted step in words, short: "White g8 flips 2: Black 42, White 21." */
export function stepText(s: CountStep): string {
  if (s.sq === null) return `${sideName(s.player)} can’t play: a pass. ${otherSide(s.player)} moves again.`;
  return `${sideName(s.player)} ${squareName(s.sq)} flips ${s.flips}: ${scoreText(s.black, s.white)}.`;
}

/** The first move of a counted line, in full: "Black b1 places 1 disc and flips 3: 15 + 1 + 3 = 19. White loses the 3: …" */
export function firstStepText(s: CountStep, mineBefore: number): string {
  if (s.sq === null) return stepText(s);
  const mine = s.player === BLACK ? s.black : s.white;
  return `${sideName(s.player)} ${squareName(s.sq)} places 1 disc and flips ${s.flips}: ${mineBefore} + 1 + ${s.flips} = ${mine}. ${otherSide(s.player)} loses the ${s.flips}: ${scoreText(s.black, s.white)}.`;
}

/** The line's last words: the board is full, or nobody can move and the empty squares go to the winner. */
export function endText(end: Position, player: Player): string {
  const { empty } = count(end.cells);
  const f = finalFor(end, player);
  if (!empty) return `The board is full: ${sideName(player)} finishes ${f}.`;
  return `Nobody can play the last ${empty === 1 ? 'square' : `${empty} squares`}, so the game ends and ${empty === 1 ? 'it goes' : 'they go'} to the winner: ${sideName(player)} finishes ${f}.`;
}

/** One entry of the worked example: the text, and the board to show with it. */
export interface WalkEntry { text: string; board: Position; lastMove: number | null; kind: 'try' | 'move' | 'choice' | 'end' | 'verdict' }

/** "a, b or c". */
const orList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs.at(-1)}`);

/**
 * The worked example for a counting lesson, one entry at a time. Up to 3 empty squares, each move is counted to the
 * end against their best reply, with the replies they could choose from where they have a choice. From 4, the
 * shortcut: the best move counted in full, then each other move ruled out by one reply that leaves you less.
 */
export function walkthrough(pos: Position): WalkEntry[] {
  const me = pos.toMove;
  const out: WalkEntry[] = [];
  const firsts = legalMoves(pos);
  const now = count(pos.cells);
  const mineNow = me === BLACK ? now.black : now.white;
  const finals = firsts.map((m) => finishWith(pos, m));
  const top = Math.max(...finals);
  const bestFirst = firsts[finals.indexOf(top)]!;
  const shortcut = now.empty >= 4 && firsts.length > 1;

  /** The line after `first` counted to the end, as entries; `lead` opens it. */
  const countLine = (first: number, lead: string) => {
    const after = play(pos, first);
    const steps = countSteps(pos, [first, ...perfectLine(after)]);
    out.push({ kind: 'try', board: pos, lastMove: null, text: lead });
    steps.forEach((s, k) => {
      if (k === 0) {
        out.push({ kind: 'move', board: s.after, lastMove: s.sq, text: firstStepText(s, mineNow) });
        // Their choice, where they have one: what each reply leaves you, and the one they pick.
        const replies = legalMoves(after);
        if (replies.length >= 2) {
          const left = replies.map((r) => `${squareName(r)} (${sideName(me)} ends with ${32 + exactValue(play(after, r)) / 2})`);
          out.push({ kind: 'choice', board: s.after, lastMove: s.sq,
            text: `${otherSide(me)} can reply ${orList(left)}. Assume the reply that leaves you fewest: ${squareName(steps[1]!.sq!)}.` });
        }
      } else {
        out.push({ kind: 'move', board: s.after, lastMove: s.sq ?? out.at(-1)!.lastMove, text: stepText(s) });
      }
    });
    const end = steps.at(-1)!.after;
    out.push({ kind: 'end', board: end, lastMove: steps.at(-1)!.sq ?? out.at(-1)!.lastMove, text: endText(end, me) });
  };

  if (!shortcut) {
    firsts.forEach((first, i) => countLine(first, firsts.length === 1
      ? `${sideName(me)} has one move, ${squareName(first)}, and ${mineNow} discs now.`
      : `Try ${squareName(first)}${i === 0 ? `. ${sideName(me)} has ${mineNow} discs now` : ''}.`));
    if (firsts.length > 1) {
      const list = firsts.map((m, i) => `${squareName(m)} ${finals[i]}–${64 - finals[i]!}`).join(', ');
      // Brian Rose's two-square rule: a move that leaves them no move while you still have one gets you both squares.
      const swindle = now.empty === 2 ? firsts.find((m, i) => {
        const a = play(pos, m);
        return finals[i] === top && !legalMoves(a).length && legalMoves(pass(a)).length > 0;
      }) : undefined;
      const rule = swindle === undefined ? ''
        : ` The two-square rule finds it without counting: after ${squareName(swindle)}, ${otherSide(me)} can’t play the other square, so ${sideName(me)} gets both.`;
      out.push({ kind: 'verdict', board: pos, lastMove: null, text: `${list}: ${squareName(swindle ?? bestFirst)} is the move. That’s the whole method: count each move to the end against their best reply, then play the best.${rule}` });
    }
    return out;
  }

  countLine(bestFirst, `Start with the move that looks best, ${squareName(bestFirst)}, and count it to the end. ${sideName(me)} has ${mineNow} discs now.`);
  for (const m of firsts) {
    if (m === bestFirst) continue;
    const after = play(pos, m);
    const reply = perfectLine(after)[0] ?? null;
    const mine = finishWith(pos, m);
    out.push({ kind: 'try', board: pos, lastMove: null, text: `Now ${squareName(m)}: you only need one reply that leaves you fewer than ${top}.` });
    if (reply === null) {
      out.push({ kind: 'choice', board: after, lastMove: m, text: `After ${squareName(m)}, ${otherSide(me)} has to pass, and ${sideName(me)} ends with ${mine} at best: ${mine < top ? `fewer than ${top}, so ${squareName(m)} is out` : `as good as ${squareName(bestFirst)}`}.` });
    } else {
      out.push({ kind: 'choice', board: play(after, reply), lastMove: reply,
        text: `${otherSide(me)} replies ${squareName(reply)}, and from there ${sideName(me)} ends with ${mine} at best: ${mine < top ? `fewer than ${top}. One reply like that is enough: ${squareName(m)} is out` : `as good as ${squareName(bestFirst)}`}.` });
    }
  }
  out.push({ kind: 'verdict', board: pos, lastMove: null, text: `${squareName(bestFirst)} is the move: ${top}–${64 - top}. You counted one line to the end and one reply for each other move.` });
  return out;
}

/** The lesson for a depth of the endgame ladder (docs/othello-knowledge.md L7, Rose ch. 13). */
export interface CountingLesson { depth: number; title: string; text: string[]; tip: string }

export const COUNTING_LESSONS: CountingLesson[] = [
  {
    depth: 1, title: 'Counting: the last square',
    text: [
      'Every endgame ends in a count, and every count is built from one small step. A move adds discs to one side and takes them from the other: the player who moves gains the disc they place and every disc they flip, and the other player loses the discs that were flipped.',
      'So you never need to count the whole board. Start from the score under the board and follow only the discs that change. With one empty square left: playing it gives you 1 plus its flips, and your opponent has the rest of the 64.',
      'If you can’t play the last square you pass, and your opponent may take it. If nobody can, the game ends there and the empty square goes to the winner.',
    ],
    tip: 'Start from your discs under the board. Add 1 for the disc you place and 1 for each disc you flip. Your opponent has the rest of the 64.',
  },
  {
    depth: 2, title: 'Counting: two squares, two orders',
    text: [
      'With two empty squares there are two orders: you take one and your opponent the other, or the other way round. Count both and play the better one.',
      'Follow your own discs. Your move adds 1 plus its flips. Their move takes away the discs it flips back. At the end your opponent has the rest of the 64.',
      'Two things change a count. A disc you flip can be flipped straight back by their reply. And if one of you can’t play the last square, there’s a pass: the other player may get both squares.',
      'That gives a rule that never fails with two squares left: if one of your moves leaves your opponent unable to play the other square while you still can, play it. They pass and you get both. (Brian Rose’s rule. In tournament endgames it applies about one time in three, and it was right every time.)',
    ],
    tip: 'First look for a move that leaves them unable to play the other square: if there is one, play it. Otherwise, for each move: add 1 plus its flips, then take away what their reply flips back.',
  },
  {
    depth: 3, title: 'Counting: three squares and their best reply',
    text: [
      'Now your opponent has a choice too. For each of your moves, count each of their replies to the end and assume they pick the one that leaves you fewest discs. That worst case is what your move is worth.',
      'Then play the move whose worst case is best. A move that looks big but lets them reply well is worth less than a small one with no good reply.',
      'Three is an odd number: if nobody passes, you play the first and the last square. Watch for moves that make someone pass, because they change who gets the last square.',
      'The two-square rule becomes a habit here, not a rule: a move that makes your opponent pass is the best about four times in five with three or four squares left. Look at it first, then count it like the others.',
    ],
    tip: 'For each of your moves, find the reply that leaves you fewest discs and count that line to the end. Play the move whose worst line is best.',
  },
  {
    depth: 4, title: 'Counting: four squares, fewer lines',
    text: [
      'Four squares make more lines than you want to count. Two habits cut them down.',
      'Start with the move you think is best and count it against their best reply. Then for each other move you only need one reply that leaves you worse than that: once you’ve found it, stop, the move is out.',
      'Look at the empty squares in groups that touch (regions). A region of one or three squares is odd: whoever plays into it first usually gets its last square too. Count the moves into odd regions first.',
    ],
    tip: 'Count your likeliest move first, against their best reply. For each other move, one reply that leaves you worse is enough to rule it out.',
  },
  {
    depth: 5, title: 'Counting: longer lines in one step',
    text: [
      'From five squares on the lines get long. Count them in one step: picture the board at the end of the line and count only the discs that ended up changed. A disc flipped and flipped back counts for nothing.',
      'Keep using the habits from before: their best reply only, your likeliest move first, odd regions first, and one refutation is enough to drop a move.',
    ],
    tip: 'Picture the board at the end of the line and count only the discs that changed. Their best reply only; one refutation drops a move.',
  },
];

/** The lesson that covers `depth`: the deepest one at or below it. */
export const countingLesson = (depth: number): CountingLesson => [...COUNTING_LESSONS].reverse().find((l) => l.depth <= depth) ?? COUNTING_LESSONS[0]!;

/**
 * A good worked example among positions at `depth`: the side to move can play, nobody passes before the end where
 * that would confuse a first lesson, and, with a choice, one move is best by at least 2 discs and it isn't simply
 * the one that flips most (the lesson is counting, not flipping). Falls back to looser picks.
 */
export function pickExample(boards: Position[], depth: number): Position | null {
  const fits = boards.filter((p) => count(p.cells).empty === depth && legalMoves(p).length > 0);
  const score = (p: Position) => {
    const ms = legalMoves(p);
    if (depth === 1) return flipsFor(p.cells, p.toMove, ms[0]!).length >= 2 && isGameOver(play(p, ms[0]!)) ? 2 : 0;
    if (ms.length < 2 || ms.length > 3) return 0;
    const vals = ms.map((m) => -exactValue(play(p, m)));
    const top = Math.max(...vals);
    if (vals.filter((v) => v === top).length > 1 || [...vals].sort((a, b) => b - a)[1]! > top - 4) return 0; // best by 2 discs or more
    const flips = ms.map((m) => flipsFor(p.cells, p.toMove, m).length);
    const best = ms[vals.indexOf(top)]!;
    const passes = ms.some((m) => perfectLine(play(p, m)).includes(null));
    const notBiggest = flips[ms.indexOf(best)]! < Math.max(...flips);
    // At 3 empties, a reply choice to show.
    const choice = depth < 3 || ms.some((m) => legalMoves(play(p, m)).length >= 2);
    return 1 + (passes ? 0 : 1) + (notBiggest ? 1 : 0) + (choice ? 1 : 0);
  };
  let best: Position | null = null, bs = 0;
  for (const p of fits) {
    const s = score(p);
    if (s > bs) { bs = s; best = p; }
    if (bs >= (depth === 1 ? 2 : 4)) break;
  }
  return best;
}

/**
 * Positions with one empty square, from those with two: after each first move, the side to move has the last square
 * (and can play it). Their values come from the exact solver.
 */
export function oneEmptyFrom(twoEmpty: Position[]): Position[] {
  const out: Position[] = [];
  for (const p of twoEmpty) {
    for (const m of legalMoves(p)) {
      let q = play(p, m);
      if (!legalMoves(q).length) q = pass(q);
      if (legalMoves(q).length) out.push(q);
    }
  }
  return out;
}
