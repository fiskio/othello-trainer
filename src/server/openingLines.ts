import { BLACK, initialPosition, legalMoves, play, type Player } from '../core/board.ts';
import { parseSquare, toEngineBoard } from '../core/notation.ts';
import type { OpeningPosition } from './session.ts';

/**
 * Opening lines (docs/plans/12-coach-review.md, finding 3): your repertoire played from the start, as one line, the
 * way a game goes. On your moves the repertoire's move is the answer; theirs are what players rated 2100+ chose
 * there, drawn as often as they chose them. A line ends where your repertoire does (at your stage's size) or where
 * strong players' choices run out. Single positions stay in the openings block for the opening level; lines are
 * for memory, so they aren't measured.
 */

export interface LineStep {
  /** The position before the move. */
  board: string;
  you: boolean;
  /** Your repertoire move, or the move they play. */
  move: string;
  /** Yours: every legal move's value, to say how another move compares. */
  values?: Record<string, number>;
  /** Theirs: the share of strong players who chose it here (0–1). */
  share?: number;
}

export interface OpeningLine {
  color: 'black' | 'white';
  /** The position the line starts from: after Black's f5. */
  start: string;
  steps: LineStep[];
}

/** All four first moves are the same by symmetry; WTHOR stores games from f5, and so does the app. */
export const FIRST_MOVE = 'f5';
/** The openings data covers the first 8 moves each. */
const PLIES = 16;

/** One line for `color` through the repertoire of the `size` commonest positions; null if it has none of your moves. */
export function repertoireLine(openings: OpeningPosition[], size: number, color: Player, rnd: () => number): OpeningLine | null {
  const byBoard = new Map(openings.map((p) => [p.board, p]));
  let p = play(initialPosition(), parseSquare(FIRST_MOVE));
  const start = toEngineBoard(p);
  const steps: LineStep[] = [];
  for (let ply = 1; ply < PLIES && legalMoves(p).length; ply++) {
    const board = toEngineBoard(p);
    const e = byBoard.get(board);
    if (!e) break;
    if (p.toMove === color) {
      if (e.rank > size || !e.repertoire) break;
      steps.push({ board, you: true, move: e.repertoire, values: e.values });
      p = play(p, parseSquare(e.repertoire));
    } else {
      const choices = Object.entries(e.choices).filter(([m]) => e.values[m] !== undefined);
      const total = choices.reduce((t, [, n]) => t + n, 0);
      if (!total) break;
      let r = rnd() * total;
      const [move, n] = choices.find(([, k]) => (r -= k) < 0) ?? choices.at(-1)!;
      steps.push({ board, you: false, move, share: Math.round((100 * n) / total) / 100 });
      p = play(p, parseSquare(move));
    }
  }
  // End on your last move: their reply after it would only be shown, not answered.
  while (steps.length && !steps.at(-1)!.you) steps.pop();
  return steps.length ? { color: color === BLACK ? 'black' : 'white', start, steps } : null;
}
