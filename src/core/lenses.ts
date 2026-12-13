import type { Position } from './board.ts';
import { isPerfectlyQuiet } from './concepts.ts';
import { openness } from './features.ts';
import { edgeTakeovers, fewest, freeMoves, givesNewCorner, oddRegionMoves, regionMoves, replies, stonerMoves } from './ideas.ts';
import { CORNERS, cornerForcingMoves } from './tactics.ts';

/**
 * Lenses (docs/plans/11-shaping.md, B4 and B5): the books' ideas, taught as recognising the positions where they
 * decide the move, never as rules. As rules every idea costs discs from 1500 up; as recognition these are worth up
 * to a disc a move (docs/plans/11-spike-b4-ideas.md). Listed in the books' order; they open most valuable at your
 * level first (src/server/lenses.ts, `lensOrder`), each when the one before is mastered
 * and the Foundations unit it builds on is mastered (`after`), so the first open while the Foundations are learned.
 */
export interface LensDef {
  id: string;
  level: string; // the skill-tree level (docs/othello-knowledge.md)
  title: string;
  /** Where its positions come from: the middlegame, the last 14 empties, or both. */
  phase: 'mid' | 'end' | 'both';
  /** The Foundations units it builds on, mastered before it opens; without, all of the Foundations. */
  after?: string[];
  /** Fuller lessons shown when it opens, before its own paragraph and positions (ids in src/core/lessons.ts). */
  reading?: string[];
  /** The moves a player who follows the idea may play; null when it has no opinion here. */
  allowed: (p: Position, legal: number[]) => number[] | null;
  lesson: string;
}

const some = (xs: number[]) => (xs.length ? xs : null);

export const LENSES: LensDef[] = [
  {
    id: 'take-corner', level: 'L1', title: 'Take the corner, or let it wait', phase: 'both', after: ['corners'], reading: ['stability'],
    allowed: (_p, l) => some(l.filter((m) => CORNERS.includes(m))),
    lesson: 'A disc in a corner can never be flipped, but an available corner is the best move less than half the time: it usually won’t run away, and taking it can open the board for them. In these positions, decide whether the corner is the move now or can wait.',
  },
  {
    id: 'no-corner-gift', level: 'L1', title: 'What does your move give?', phase: 'both', after: ['threat-check'], reading: ['c-squares'],
    allowed: (p, l) => some(l.filter((m) => !givesNewCorner(p, m))),
    lesson: 'A move that lets them take a corner they couldn’t before usually loses. Not always: late in the game a corner can be worth giving for the last move or a region. Tell the two apart.',
  },
  {
    id: 'corner-in-2', level: 'L1', title: 'A corner in two', phase: 'both', after: ['corner-in-2'], reading: ['corner-in-3'],
    allowed: (p) => some(cornerForcingMoves(p, { inMoves: 2 })),
    lesson: 'A move that forces a corner within two moves, whatever they reply, is often winning. But forcing a corner can cost more than the corner is worth. Read the line, then judge the result.',
  },
  {
    id: 'mobility', level: 'L2', title: 'Leave them the fewest moves', phase: 'both', after: ['mobility'], reading: ['wipeouts', 'defence'],
    allowed: (p, l) => fewest(l, (m) => replies(p, m)),
    lesson: 'Taking away their options is the strongest single idea below about 1500: in tournament games it decides thousands of positions. In the middlegame it also misleads in about four times as many, where the fewest-replies move hands over something worse. Learn which is which.',
  },
  {
    id: 'quiet', level: 'L2', title: 'The quietest move', phase: 'both', after: ['quiet'], reading: ['frontier', 'poison'],
    allowed: (p, l) => fewest(l, (m) => openness(p, m)),
    lesson: 'The quietest move opens the fewest empty squares next to the discs it flips. It decides many positions, and misleads in about five times as many in the middlegame. Notice what makes the quiet move right here, and what makes it wrong there.',
  },
  {
    id: 'pqm', level: 'L2', title: 'Perfectly quiet moves', phase: 'both', after: ['quiet'], reading: ['pqm'],
    allowed: (p, l) => some(l.filter((m) => isPerfectlyQuiet(p, m))),
    lesson: 'A perfectly quiet move flips one disc and gives them no new move. When one exists it is often right, but it can still be wrong: what else changes on the board decides.',
  },
  {
    id: 'free-move', level: 'L4', title: 'Free moves: take one, or keep it', phase: 'both', reading: ['tempo'],
    allowed: (p, l) => some(freeMoves(p, l)),
    lesson: 'A free move is a square they can’t play themselves, where your move opens nothing new for them and gives no corner. The books call free moves money in the bank. In tournament games a free move decides thousands of positions, and misleads in about five times as many in the middlegame, where something else matters more. Learn which is which.',
  },
  {
    id: 'edge-takeover', level: 'L4', title: 'Take over the edge, or leave it', phase: 'both', reading: ['edges'],
    allowed: (p, l) => some(edgeTakeovers(p, l)),
    lesson: 'An edge move that flips their discs along the edge takes that edge over, without opening a corner. It decides many tournament positions, and misleads in about two and a half times as many in the middlegame: the edge can become a target, or the flips open the board. Judge each one.',
  },
  {
    id: 'regions', level: 'L7', title: 'Late: fewest replies, then parity', phase: 'end', reading: ['regions'],
    allowed: (p) => regionMoves(p),
    lesson: 'With 14 or fewer empty squares: leave them the fewest replies, and among those, play into an odd region so you get its last move. This decides more endgame positions than any other simple idea, and still misleads in many.',
  },
  {
    id: 'parity', level: 'L7', title: 'Late: play into an odd region', phase: 'end',
    allowed: (p) => some(oddRegionMoves(p)),
    lesson: 'In the endgame, you want the last move in each region: move into the odd ones, and leave the even ones to them. It’s a guide, not a law: running them out of moves comes first.',
  },
  {
    id: 'stoner', level: 'L8', title: 'X-square attacks: the Stoner trap', phase: 'both',
    allowed: (p, l) => some(stonerMoves(p, l)),
    lesson: 'An X-square next to an empty corner that, whatever they reply, gets you a corner within three of your moves. In the classic Stoner trap the X-square is safe because you hold the diagonal, and an attack along the edge does the rest. Where it decides, middlegame players rated 1500–1799 find it only half the time, and even 2100+ players miss it one time in four. It misleads about twelve times as often as it decides: most X-squares that force a corner cost more than they win. Read the line before you play it.',
  },
];

export const lensById = (id: string) => LENSES.find((l) => l.id === id);

/** "a", "a and b", "a, b and c". */
export const andList = (ms: string[]) => (ms.length <= 2 ? ms.join(' and ') : `${ms.slice(0, -1).join(', ')} and ${ms.at(-1)}`);

/** Up to this many discs from the best, a move is good (the app's "close"). */
const CLOSE = 2;

/**
 * What a lens position showed, once answered: the idea decided it, or it was a decoy. `ok` is the lens judgment the
 * bands' rates measure (on a decoy: not following it); `good` also asks for a good move, since avoiding a decoy with
 * another bad move is no success.
 */
export function lensReveal(title: string, p: { kind: 'decides' | 'decoy'; moves: string[]; values: Record<string, number> }, picked: string): { ok: boolean; good: boolean; text: string } {
  const top = Math.max(...Object.values(p.values));
  const best = Object.entries(p.values).filter(([, v]) => v === top).map(([m]) => m);
  const idea = andList(p.moves), one = p.moves.length === 1;
  const loss = top - (p.values[picked] ?? top);
  if (p.kind === 'decides') {
    const ok = p.moves.includes(picked);
    return { ok, good: ok && loss <= CLOSE, text: `Here “${title}” decides: ${idea} ${one ? 'was' : 'were'} the move${one ? '' : 's'}, and every other move loses more than 2 discs. ${ok ? 'You found it.' : 'You missed it.'}` };
  }
  const ok = !p.moves.includes(picked);
  const lose = Math.round(top - p.moves.reduce((s, m) => s + p.values[m]!, 0) / p.moves.length);
  const verdict = !ok ? 'It caught you.' : loss <= CLOSE ? 'You weren’t fooled.' : `You avoided it, but ${picked} loses ${loss} discs too.`;
  return { ok, good: ok && loss <= CLOSE, text: `A decoy: “${title}” pointed to ${idea} here, and ${one ? 'it loses' : 'they lose'} about ${lose} discs; ${andList(best)} ${best.length === 1 ? 'was' : 'were'} right. ${verdict}` };
}
