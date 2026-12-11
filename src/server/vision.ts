import { fromEngineBoard, parseSquare } from '../core/notation.ts';
import { VISION_WINDOW, diagonalShare, findsEveryMove, tallyVision, visionFocus, type VisionFocus } from '../core/vision.ts';
import type { Progress } from './progress.ts';
import type { Bank } from './session.ts';

/**
 * Your last answers to "click every legal move", newest first: first tries at those questions (kept with every
 * answer) and at warm-up drills (kept in their own table).
 */
export function visionAnswers(bank: Bank, progress: Progress, n = VISION_WINDOW): { at: string; board: string; picked: string[] }[] {
  const byId = new Map(bank.puzzles.map((p) => [p.id, p]));
  const asked = progress.recentAttempts(200).flatMap((a) => {
    const p = byId.get(a.itemId);
    return p && findsEveryMove(p) ? [{ at: a.at, board: p.board, picked: a.answer.split(' ').filter((s) => /^[a-h][1-8]$/.test(s)) }] : [];
  });
  return [...asked, ...progress.visionAnswers(n)].sort((a, b) => b.at.localeCompare(a.at)).slice(0, n);
}

/** What to work on in board vision now, if anything: it lifts once your last answers no longer show it. */
export function boardVisionFocus(bank: Bank, progress: Progress): VisionFocus[] {
  const answers = visionAnswers(bank, progress).map((a) => ({ pos: fromEngineBoard(a.board), picked: a.picked.map(parseSquare) }));
  return visionFocus(tallyVision(answers));
}

/**
 * With diagonals to work on, the positions richest in moves that flip only along them: the half of `boards` with the
 * highest share of those (all of them when there are few).
 */
export function diagonalRich<T>(items: T[], board: (x: T) => string, min: number): T[] {
  if (items.length <= min) return items;
  const share = new Map(items.map((x) => [x, diagonalShare(fromEngineBoard(board(x)))]));
  const sorted = [...share.values()].sort((a, b) => b - a);
  const cut = sorted[Math.max(min, Math.ceil(items.length / 2)) - 1]!;
  return items.filter((x) => share.get(x)! >= cut);
}
