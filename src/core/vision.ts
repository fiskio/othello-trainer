import { BLACK, EMPTY, legalMovesFor, opponent, type Player, type Position } from './board.ts';
import { squareName } from './notation.ts';

/**
 * Board vision, explained (docs/plans/13-coach-review.md): why a square is or isn't a move, what an answer to "click
 * every legal move" missed, and the pattern across your last answers. Beginners miss moves that flip only along a
 * diagonal, and give the other side's moves, far more than chance would; naming the pattern is what a coach does.
 */

/** A "click every legal move" question: the unit's practice, its reviews, the placement check. */
export const findsEveryMove = (p: { input?: string; targets?: unknown; task?: string }) =>
  p.input === 'set' && p.targets === 'empty' && (p.task === 'all-legal' || p.task === 'legal-moves');

export type Direction = 'row' | 'column' | 'diagonal';
/** One line a move flips along: the discs it flips, and the mover's disc that closes the line. */
export interface FlipLine { dir: Direction; flips: number[]; anchor: number }

const DIRS: ReadonlyArray<readonly [number, number]> = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const on = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;

/** The lines `player` would flip along by playing `sq`: none if it isn't a move for them. */
export function flipLines(cells: Uint8Array, player: Player, sq: number): FlipLine[] {
  if (cells[sq] !== EMPTY) return [];
  const opp = opponent(player);
  const out: FlipLine[] = [];
  for (const [dr, dc] of DIRS) {
    const flips: number[] = [];
    let r = (sq >> 3) + dr, c = (sq & 7) + dc;
    while (on(r, c) && cells[r * 8 + c] === opp) { flips.push(r * 8 + c); r += dr; c += dc; }
    if (flips.length && on(r, c) && cells[r * 8 + c] === player) {
      out.push({ dir: dr === 0 ? 'row' : dc === 0 ? 'column' : 'diagonal', flips, anchor: r * 8 + c });
    }
  }
  return out;
}

/** A move that flips only along diagonals: the kind beginners miss. */
export function diagonalOnly(cells: Uint8Array, player: Player, sq: number): boolean {
  const lines = flipLines(cells, player, sq);
  return lines.length > 0 && lines.every((l) => l.dir === 'diagonal');
}

/** The share of the side to move's legal moves that flip only along diagonals (0 with no moves). */
export function diagonalShare(pos: Position): number {
  const legal = legalMovesFor(pos.cells, pos.toMove);
  return legal.length ? legal.filter((s) => diagonalOnly(pos.cells, pos.toMove, s)).length / legal.length : 0;
}

export const sideName = (p: Player) => (p === BLACK ? 'Black' : 'White');
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const along = (l: FlipLine) => `${list(l.flips.map(squareName))} along the ${l.dir} to ${squareName(l.anchor)}`;

export type SquareStatus = 'move' | 'theirs' | 'nothing';
export interface SquareWhy {
  sq: number;
  /** A move for the side to move; the other side's move only; or neither. */
  status: SquareStatus;
  /** What it flips: for the side to move, or for the other side when it's only theirs. */
  lines: FlipLine[];
  text: string;
}

/** Why an empty square is a move for the side to move, or why it isn't. */
export function squareWhy(pos: Position, sq: number): SquareWhy {
  const me = pos.toMove;
  const them = opponent(me);
  const mine = flipLines(pos.cells, me, sq);
  const name = squareName(sq);
  if (mine.length) return { sq, status: 'move', lines: mine, text: `${name} is a move: it flips ${mine.map(along).join(', and ')}.` };
  const theirs = flipLines(pos.cells, them, sq);
  if (theirs.length) {
    const flipped = theirs.flatMap((l) => l.flips).map(squareName);
    return { sq, status: 'theirs', lines: theirs, text: `${name} is ${sideName(them)}’s move, not ${sideName(me)}’s: it would flip ${list(flipped)} for ${sideName(them)}. ${sideName(me)} is to play.` };
  }
  const r = sq >> 3, c = sq & 7;
  const nextToThem = DIRS.some(([dr, dc]) => on(r + dr, c + dc) && pos.cells[(r + dr) * 8 + c + dc] === them);
  return {
    sq, status: 'nothing', lines: [],
    text: nextToThem
      ? `${name} flips nothing: no line of ${sideName(them)} discs from it ends in a ${sideName(me)} disc.`
      : `${name} isn’t next to any ${sideName(them)} disc, so it can’t flip one.`,
  };
}

/** The pattern in one answer to "click every legal move", in a sentence or two (none when it was right). */
export function answerNote(pos: Position, picked: number[]): string[] {
  const me = pos.toMove;
  const them = opponent(me);
  const legal = legalMovesFor(pos.cells, me);
  const missed = legal.filter((s) => !picked.includes(s));
  const wrong = picked.filter((s) => !legal.includes(s));
  const theirMoves = legalMovesFor(pos.cells, them);
  const theirs = wrong.filter((s) => theirMoves.includes(s));
  const out: string[] = [];
  if (theirs.length) {
    out.push(`${list(theirs.map(squareName))} ${theirs.length === 1 ? 'is' : 'are'} ${sideName(them)}’s move${theirs.length === 1 ? '' : 's'}, not ${sideName(me)}’s: check whose turn it is before you look.`);
  }
  const diag = missed.filter((s) => diagonalOnly(pos.cells, me, s));
  if (missed.length && diag.length === missed.length) {
    out.push(missed.length === 1 ? 'The move you missed flips only along a diagonal.' : `All ${missed.length} moves you missed flip only along diagonals.`);
  } else if (diag.length >= 2) {
    out.push(`${diag.length} of the ${missed.length} moves you missed flip only along diagonals.`);
  }
  return out;
}

/** Your last answers to "click every legal move", counted by the kind of move. */
export interface VisionTally {
  answers: number;
  /** Moves that flip along a row or column (perhaps a diagonal too): found, of all. */
  lines: { found: number; of: number };
  /** Moves that flip only along diagonals. */
  diagonals: { found: number; of: number };
  /** Squares given that weren't moves, and of those, the other side's moves. */
  wrong: number;
  theirs: number;
}

export function tallyVision(answers: { pos: Position; picked: number[] }[]): VisionTally {
  const t: VisionTally = { answers: answers.length, lines: { found: 0, of: 0 }, diagonals: { found: 0, of: 0 }, wrong: 0, theirs: 0 };
  for (const { pos, picked } of answers) {
    const me = pos.toMove;
    const legal = legalMovesFor(pos.cells, me);
    for (const s of legal) {
      const k = diagonalOnly(pos.cells, me, s) ? t.diagonals : t.lines;
      k.of++;
      if (picked.includes(s)) k.found++;
    }
    const theirMoves = legalMovesFor(pos.cells, opponent(me));
    for (const s of picked) {
      if (legal.includes(s)) continue;
      t.wrong++;
      if (theirMoves.includes(s)) t.theirs++;
    }
  }
  return t;
}

/** What to work on in board vision, as a coach would name it. */
export interface VisionFocus { kind: 'diagonals' | 'turn'; text: string }

/** Answers the focus is read from: recent enough that it lifts once the gap closes. */
export const VISION_WINDOW = 10;
const DIAGONALS_MIN = 6; // diagonal moves seen before the pattern counts
const DIAGONALS_GAP = 0.15; // found that much less often than row and column moves
const DIAGONALS_OK = 0.9; // and below this

export function visionFocus(t: VisionTally): VisionFocus[] {
  const out: VisionFocus[] = [];
  const rate = (k: { found: number; of: number }) => (k.of ? k.found / k.of : 1);
  if (t.theirs >= 2 && t.theirs * 2 >= t.wrong) {
    out.push({ kind: 'turn', text: `${t.theirs} of the squares you gave in your last ${t.answers} answers were the other side’s moves. Before you look, check whose turn it is.` });
  }
  if (t.diagonals.of >= DIAGONALS_MIN && rate(t.diagonals) < DIAGONALS_OK && rate(t.lines) - rate(t.diagonals) >= DIAGONALS_GAP) {
    out.push({ kind: 'diagonals', text: `In your last ${t.answers} answers you found ${t.lines.found} of ${t.lines.of} moves that flip along a row or column, but ${t.diagonals.found} of ${t.diagonals.of} that flip only along diagonals. From each empty square, look along its diagonals too.` });
  }
  return out;
}
