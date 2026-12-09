import { EMPTY, count, flipsFor, legalMoves, legalMovesFor, opponent, play, type Position } from './board.ts';
import { openness, regions } from './features.ts';
import { CORNERS } from './tactics.ts';

/**
 * What a unit teaches, as moves: the moves a learner who has taken the unit (and the ones before it)
 * would pick. Practice questions are built so that every one of these is accepted, so a question tests
 * the idea rather than the engine's taste.
 */
const X_SQUARES = [9, 14, 49, 54];
export const isEdge = (sq: number) => (sq >> 3) % 7 === 0 || (sq & 7) % 7 === 0;

export const flipCount = (pos: Position, m: number) => flipsFor(pos.cells, pos.toMove, m).length;
export const replies = (pos: Position, m: number) => legalMovesFor(play(pos, m).cells, opponent(pos.toMove)).length;
const givesCorner = (pos: Position, m: number) => legalMovesFor(play(pos, m).cells, opponent(pos.toMove)).some((r) => CORNERS.includes(r));

const X_CORNER: Record<number, number> = { 9: 0, 14: 7, 49: 56, 54: 63 };
/** Lets the opponent take a corner they couldn't take before. */
export function givesNewCorner(pos: Position, m: number): boolean {
  const opp = opponent(pos.toMove);
  const before = new Set(legalMovesFor(pos.cells, opp));
  return legalMovesFor(play(pos, m).cells, opp).some((r) => CORNERS.includes(r) && !before.has(r));
}
/** An X-square next to an empty corner. */
export const riskyX = (pos: Position, m: number) => m in X_CORNER && pos.cells[X_CORNER[m]!] === EMPTY;

/**
 * The S1 move checklist (unit 'checklist', docs/plans/08-choosing-a-move.md):
 * 1. Cross out moves that give the opponent a corner, and X-squares next to an empty corner.
 * 2. Of the rest, play the quietest (lowest openness). A corner counts as quiet if it opens at most
 *    `cornerAllowance` more than the quietest; a louder corner can usually wait.
 * 3. With `lateEmpty` or fewer empty squares, play the move leaving the fewest replies instead.
 */
export const CHECKLIST = { cornerAllowance: 2, lateEmpty: 13 };
export function checklist(pos: Position) {
  const legal = legalMoves(pos);
  const crossed = legal.filter((m) => givesNewCorner(pos, m) || riskyX(pos, m));
  const rest = crossed.length < legal.length ? legal.filter((m) => !crossed.includes(m)) : legal;
  const quietest = rest.length ? Math.min(...rest.map((m) => openness(pos, m))) : 0;
  const corners = rest.filter((m) => CORNERS.includes(m) && openness(pos, m) <= quietest + CHECKLIST.cornerAllowance);
  const late = count(pos.cells).empty <= CHECKLIST.lateEmpty;
  const moves = corners.length ? corners : fewest(rest, (m) => (late ? replies(pos, m) : openness(pos, m)));
  return { moves, crossed, rest, quietest, corners, late };
}

/** The moves with the lowest `f`. */
export function fewest(moves: number[], f: (m: number) => number): number[] {
  const best = Math.min(...moves.map(f));
  return moves.filter((m) => f(m) === best);
}

/**
 * The regions unit's idea, added to the checklist's third question: the moves leaving the fewest replies,
 * and among those, the ones into an odd region (docs/plans/08-choosing-a-move.md, "Regions").
 */
export function regionMoves(pos: Position): number[] {
  const tie = fewest(legalMoves(pos), (m) => replies(pos, m));
  const odd = new Set(oddRegionMoves(pos));
  return tie.some((m) => odd.has(m)) ? tie.filter((m) => odd.has(m)) : tie;
}

/** The moves into odd regions (empty areas with an odd number of squares), or [] if none. */
export function oddRegionMoves(pos: Position): number[] {
  const odd = new Set(regions(pos.cells).filter((r) => r.length % 2 === 1).flat());
  return legalMoves(pos).filter((m) => odd.has(m));
}

/** The moves the unit's idea points to, or null for units without a single-move idea. */
export function ideaMoves(unit: string, pos: Position): number[] | null {
  const legal = legalMoves(pos);
  if (legal.length === 0) return null;
  switch (unit) {
    case 'corners':
      return legal.filter((m) => CORNERS.includes(m));
    case 'mobility':
      return fewest(legal, (m) => replies(pos, m));
    case 'quiet':
      return fewest(legal, (m) => openness(pos, m));
    case 'edges':
    case 'opening-principles': {
      // Quiet, inside: the lowest openness off the edges and X-squares, without handing over a corner.
      const inner = legal.filter((m) => !isEdge(m) && !X_SQUARES.includes(m) && !givesCorner(pos, m));
      return fewest(inner.length ? inner : legal, (m) => openness(pos, m));
    }
    case 'regions':
      return regionMoves(pos);
    case 'checklist':
      return checklist(pos).moves;
    default:
      return null;
  }
}
