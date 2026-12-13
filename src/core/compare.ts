import { BLACK, count, flipsFor, isGameOver, legalMoves, pass, play, type Position } from './board.ts';
import { cornersGiven } from './coach.ts';
import { isPerfectlyQuiet } from './concepts.ts';
import { openness, regions } from './features.ts';
import { edgeTakeovers, freeMoves, stonerMoves } from './ideas.ts';
import { squareName } from './notation.ts';
import { CORNERS } from './tactics.ts';

/**
 * Your move against the best one, side by side, as a coach compares them: what each leaves the opponent, their best
 * reply, what you have after it, how loud each is, and late on the region each plays into. Every fact is counted
 * from the board, so it can't be wrong about it; which facts matter is left to the reader (and to `headline`).
 */

/** From this many empty squares down, regions and parity are shown. */
export const REGIONS_FROM = 14;

export interface MoveFacts {
  move: string;
  /** Their moves after it, and how many of those open no new corner for you. */
  theirs: { moves: number; safe: number };
  /** Their best reply: a square, 'pass', or null when the move ends the game. */
  reply: string | null;
  /** Your moves after their reply, and how many open no new corner for them; null when the game is over. */
  yours: { moves: number; safe: number } | null;
  /** Empty squares next to the discs it flips (openness): lower is quieter. */
  opens: number;
  flips: number;
  takesCorner: boolean;
  /** Corners it opens for them. */
  gives: string[];
  /** Late in the game: the size of the region it plays into. */
  region: number | null;
  /** A free move: they can't play there, and it opens nothing for them (src/core/ideas.ts, the free-move lens). */
  free: boolean;
  /** It flips their discs along an edge, giving no corner (the edge-takeover lens). */
  takesEdge: boolean;
  /** An X-square attack that forces a corner within 3 (the Stoner lens). */
  xAttack: boolean;
  /** Their best reply is perfectly quiet: it flips one disc and gives you no new move. */
  replyQuiet: boolean;
}

export interface Comparison {
  /** The side to move (BLACK or WHITE). */
  side: number;
  chosen: MoveFacts;
  best: MoveFacts;
}

/** The side to move's moves, and those that open no new corner for the other side. */
function options(pos: Position): { moves: number; safe: number } {
  const ms = legalMoves(pos);
  return { moves: ms.length, safe: ms.filter((m) => cornersGiven(pos, m).length === 0).length };
}

/** The facts of `move`, given their best reply (`reply`: a square, 'pass' when they must pass, null at the game's end). */
export function moveFacts(pos: Position, move: number, reply: number | 'pass' | null): MoveFacts {
  const after = play(pos, move);
  const late = count(pos.cells).empty <= REGIONS_FROM;
  const theyPass = !isGameOver(after) && !legalMoves(after).length;
  // Your turn again: after their reply, or straight away when they must pass. Null at the game's end (or no reply known).
  const then = isGameOver(after) ? null : theyPass ? pass(after) : reply === null || reply === 'pass' ? null : play(after, reply);
  return {
    move: squareName(move),
    theirs: options(after),
    reply: theyPass ? 'pass' : reply === null || reply === 'pass' ? null : squareName(reply),
    // A position where you must pass counts as no moves.
    yours: then === null || isGameOver(then) ? null : options(then),
    opens: openness(pos, move),
    flips: flipsFor(pos.cells, pos.toMove, move).length,
    takesCorner: CORNERS.includes(move),
    gives: cornersGiven(pos, move).map(squareName),
    region: late ? regions(pos.cells).find((r) => r.includes(move))?.length ?? null : null,
    free: freeMoves(pos, [move]).length > 0,
    takesEdge: edgeTakeovers(pos, [move]).length > 0,
    xAttack: stonerMoves(pos, [move]).length > 0,
    replyQuiet: typeof reply === 'number' && !theyPass && !isGameOver(after) && isPerfectlyQuiet(after, reply),
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const safeMoves = (n: number) => (n === 0 ? 'no safe move' : plural(n, 'safe move'));

/**
 * The difference that most favours the best move, in a sentence, skipping what the reasons above it already said
 * (`said`: the explainer's units). Null when nothing simple favours it and something was already said.
 */
export function headline(c: Comparison, said: Set<string> = new Set()): string | null {
  const other = c.side === BLACK ? 'White' : 'Black';
  const { chosen: x, best: y } = c;
  const line = (f: MoveFacts) => (f.reply === 'pass' ? `${f.move} (${other} passes)` : f.reply ? `${f.move} ${f.reply}` : f.move);
  // Running out of moves: what you have after their best reply. Nothing the explainer says covers it.
  if (x.yours && y.yours && x.yours.moves === 0 && y.yours.moves > 0) {
    return `After ${line(x)}, you have to pass; after ${line(y)}, you still have ${plural(y.yours.moves, 'move')}.`;
  }
  if (x.yours && y.yours && y.yours.safe - x.yours.safe >= 2) {
    return `After ${line(x)}, you have ${safeMoves(x.yours.safe)}; after ${line(y)}, ${y.yours.safe}.`;
  }
  if (y.free && !x.free) {
    return `${y.move} is a free move: ${other} can’t play there, and it opens nothing for them.`;
  }
  if (y.xAttack && !x.xAttack) {
    return `${y.move} is an X-square attack: whatever ${other} replies, you get a corner within three moves.`;
  }
  if (y.takesEdge && !x.takesEdge) {
    return `${y.move} takes over the edge: it flips ${other}’s discs along it without opening a corner.`;
  }
  if (!said.has('mobility') && x.theirs.safe - y.theirs.safe >= 2) {
    return `${x.move} leaves ${other} ${safeMoves(x.theirs.safe)}; ${y.move} leaves ${y.theirs.safe}.`;
  }
  if (!said.has('quiet') && x.opens - y.opens >= 2) {
    return `${x.move} opens ${plural(x.opens, 'empty square')} next to the discs it flips; ${y.move} opens ${y.opens}.`;
  }
  if (!said.has('regions') && x.region !== null && y.region !== null && y.region % 2 === 1 && x.region % 2 === 0) {
    return `${y.move} plays into a region of ${y.region} (odd), ${x.move} into one of ${x.region} (even).`;
  }
  // Brian Rose's second kind of defensive move: play where your opponent wants to play. On 400 real mistakes the best
  // move was their best reply to the mistake 19% of the time, against 10% the other way round.
  if (x.reply === y.move) {
    return `${y.move} is where ${other} wanted to play: it’s their best reply to your ${x.move}. Playing there first takes it from them.`;
  }
  // Ted Landau: avoid giving your opponent a perfectly quiet move. Weaker (13% against 9%), so it comes last.
  if (x.replyQuiet && !y.replyQuiet && x.reply) {
    return `${x.move} gives ${other} a perfectly quiet reply at ${x.reply}: it flips one disc and gives you no new move. Their best reply to ${y.move} isn’t one.`;
  }
  return said.size ? null : `On these counts ${x.move} looks as good as ${y.move}: the difference shows further ahead.`;
}
