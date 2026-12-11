import { BLACK, finalScore, isGameOver, legalMoves, pass, play, type Player, type Position } from './board.ts';

export const CORNERS = [0, 7, 56, 63]; // a1 h1 a8 h8

export interface CornerGoal {
  /** Moves the side to move may make, the capture included ("Black in 3"). Forced passes don't count. */
  inMoves: number;
  /** Only these corners count (Rose's "Black a8 in 3"); default: any corner. */
  corners?: number[];
  /** Winning the game within the move limit also counts (Rose's "Black or win in 2"). */
  orWin?: boolean;
  /** Only these first moves are tried (the search is the same; it's just cheaper). */
  only?: number[];
}

/**
 * First moves with which the side to move forces a corner capture within `goal.inMoves` of its own
 * moves, against every defence. The opponent may take corners too; that doesn't stop the attacker,
 * as in Rose's take-a-corner puzzles. Empty if no first move forces it.
 */
export function cornerForcingMoves(pos: Position, goal: CornerGoal): number[] {
  const corners = goal.corners ?? CORNERS;
  const attacker: Player = pos.toMove;
  const attackerWins = (p: Position) => {
    const s = finalScore(p.cells);
    return attacker === BLACK ? s.black > s.white : s.white > s.black;
  };

  // Attacker to move with `left` moves remaining.
  function attackerTurn(p: Position, left: number): boolean {
    if (isGameOver(p)) return Boolean(goal.orWin) && attackerWins(p);
    const moves = legalMoves(p);
    if (moves.length === 0) return defenderTurn(pass(p), left);
    if (left === 0) return false;
    return moves.some((m) => corners.includes(m) || defenderTurn(play(p, m), left - 1));
  }

  // Defender to move: every reply must still leave the attacker a forced capture.
  function defenderTurn(p: Position, left: number): boolean {
    if (isGameOver(p)) return Boolean(goal.orWin) && attackerWins(p);
    const replies = legalMoves(p);
    if (replies.length === 0) return attackerTurn(pass(p), left);
    return replies.every((r) => attackerTurn(play(p, r), left));
  }

  if (goal.inMoves < 1) return [];
  return legalMoves(pos).filter((m) => (!goal.only || goal.only.includes(m)) && (corners.includes(m) || defenderTurn(play(pos, m), goal.inMoves - 1)));
}
