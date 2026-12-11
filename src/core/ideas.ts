import { EMPTY, count, flipsFor, legalMoves, legalMovesFor, opponent, play, type Position } from './board.ts';
import { EDGES } from './edges.ts';
import { openness, regions } from './features.ts';
import { CORNERS, cornerForcingMoves } from './tactics.ts';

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

/**
 * Free moves (L4; Landau D29, Rose 5-3…5-6): squares they can't play themselves, where your move opens nothing new for
 * them and gives no corner. The books call them money in the bank. Measured as a lens on rated games: worth 0.15
 * discs a move at 1500–1799 and 0.11 at 1800–2099, 0.10 and 0.07 of it where no perfectly quiet move is among them.
 */
export function freeMoves(pos: Position, legal = legalMoves(pos)): number[] {
  const opp = opponent(pos.toMove);
  const theirs = new Set(legalMovesFor(pos.cells, opp));
  return legal.filter((m) => !theirs.has(m) && !givesNewCorner(pos, m) && legalMovesFor(play(pos, m).cells, opp).every((r) => theirs.has(r)));
}

/**
 * Taking an edge over (L4): a move on an edge (not a corner) that flips some of their discs on that edge, without
 * giving a corner. As a lens worth 0.14 discs a move at 1500–1799 and 0.10 at 1800–2099; the typical edge values
 * pointed at much the same moves (+2 or more: 0.10 and 0.07) but can't be seen at the board.
 */
export function edgeTakeovers(pos: Position, legal = legalMoves(pos)): number[] {
  return legal.filter((m) => {
    const on = EDGES.filter((e) => (e.line as readonly number[]).includes(m));
    return on.length === 1 && !givesNewCorner(pos, m) && flipsFor(pos.cells, pos.toMove, m).some((f) => (on[0]!.line as readonly number[]).includes(f));
  });
}

/**
 * The Stoner trap, as a move choice (L8; Rose 9-25…9-48, Landau #8): an X-square move next to an empty corner that
 * forces you a corner within 3 of your own moves, whatever they reply. As a lens on rated games: worth 0.05 discs a
 * move at 1500–1799 and 0.029 at 1800–2099 (just under the lens bar). Where it decides, middlegame players rated 1500–1799 find it 49% of the time
 * (2100+: 76%). The search doesn't check the diagonal: the corner may come after they take one too.
 */
export function stonerMoves(pos: Position, legal = legalMoves(pos)): number[] {
  const xs = legal.filter((m) => m in X_CORNER && pos.cells[X_CORNER[m]!] === EMPTY);
  return xs.length ? cornerForcingMoves(pos, { inMoves: 3, only: xs }) : [];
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
