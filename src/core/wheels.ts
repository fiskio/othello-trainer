import { legalMovesFor, opponent, play, type Position } from './board.ts';
import { CORNERS } from './tactics.ts';

/**
 * Training wheels for coached games: hover a move to see what it gives the opponent. They build the
 * look-before-you-move habit, and turn off by default once you've mastered the unit that teaches it,
 * so the games can then show whether the habit stuck.
 */
export type Wheel = 'corners' | 'replies';
export const WHEELS: Wheel[] = ['corners', 'replies'];

/** The game checks each overlay gives away: while it shows, those checks don't count towards your record. */
export const WHEEL_UNITS: Record<Wheel, string[]> = {
  corners: ['threat-check', 'x-squares', 'c-squares'], // every corner a move hands over is ringed
  replies: ['mobility', 'pqm'], // the reply squares show how many moves are left, and whether any is new
};

/** The unit whose mastery turns each overlay off by default. */
export const WHEEL_UNTIL: Record<Wheel, string> = { corners: 'threat-check', replies: 'mobility' };

/** Each overlay is on until its unit is mastered in training. */
export function wheelDefaults(mastered: ReadonlySet<string>): Record<Wheel, boolean> {
  return { corners: !mastered.has(WHEEL_UNTIL.corners), replies: !mastered.has(WHEEL_UNTIL.replies) };
}

/** The units whose game checks don't count while these overlays show (unknown names are ignored). */
export function assistedUnits(shown: unknown): string[] {
  if (!Array.isArray(shown)) return [];
  return WHEELS.filter((w) => shown.includes(w)).flatMap((w) => WHEEL_UNITS[w]);
}

/** What a move gives the opponent: their replies after it, and the corners among them. */
export function preview(pos: Position, sq: number): { replies: number[]; corners: number[] } {
  const replies = legalMovesFor(play(pos, sq).cells, opponent(pos.toMove));
  return { replies, corners: replies.filter((r) => CORNERS.includes(r)) };
}
