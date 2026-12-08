import { flipsFor, legalMoves, legalMovesFor, opponent, play, type Position } from './board.ts';
import { newFrontier, regions } from './features.ts';
import { CORNERS } from './tactics.ts';

/**
 * What a unit teaches, as moves: the moves a learner who has taken the unit (and the ones before it)
 * would pick. Practice questions are built so that every one of these is accepted, so a question tests
 * the idea rather than the engine's taste.
 */
const X_SQUARES = [9, 14, 49, 54];
const isEdge = (sq: number) => (sq >> 3) % 7 === 0 || (sq & 7) % 7 === 0;

export const flipCount = (pos: Position, m: number) => flipsFor(pos.cells, pos.toMove, m).length;
export const replies = (pos: Position, m: number) => legalMovesFor(play(pos, m).cells, opponent(pos.toMove)).length;
const givesCorner = (pos: Position, m: number) => legalMovesFor(play(pos, m).cells, opponent(pos.toMove)).some((r) => CORNERS.includes(r));

/** The moves with the lowest `f`. */
export function fewest(moves: number[], f: (m: number) => number): number[] {
  const best = Math.min(...moves.map(f));
  return moves.filter((m) => f(m) === best);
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
    case 'evaporation': {
      // Fewest discs flipped, among moves the earlier units allow: no X-square, no corner handed over.
      const safe = legal.filter((m) => !X_SQUARES.includes(m) && !givesCorner(pos, m));
      return fewest(safe.length ? safe : legal, (m) => flipCount(pos, m));
    }
    case 'quiet':
      return fewest(legal, (m) => newFrontier(pos, m));
    case 'opening-principles': {
      // Quiet, in the middle: the quietest move off the edges and X-squares.
      const inner = legal.filter((m) => !isEdge(m) && !X_SQUARES.includes(m));
      return fewest(inner.length ? inner : legal, (m) => newFrontier(pos, m));
    }
    case 'regions':
      return oddRegionMoves(pos);
    default:
      return null;
  }
}
