// What a learner at each stage would play: the set of moves each bot picks from (ties stay in the set).
import { legalMoves, type Position } from '../../src/core/board.ts';
import { openness, regions } from '../../src/core/features.ts';
import { checklist, flipCount, givesNewCorner, riskyX } from '../../src/core/ideas.ts';
import { CORNERS } from '../../src/core/tactics.ts';

const most = (ms: number[], f: (m: number) => number) => { const b = Math.max(...ms.map(f)); return ms.filter((m) => f(m) === b); };
const least = (ms: number[], f: (m: number) => number) => most(ms, (m) => -f(m));

/** S2: the checklist, with parity breaking ties late (the regions unit). */
export function s2(p: Position): number[] {
  const c = checklist(p);
  if (!c.late || c.corners.length) return c.moves;
  const odd = new Set(regions(p.cells).filter((r) => r.length % 2 === 1).flat());
  return c.moves.some((m) => odd.has(m)) ? c.moves.filter((m) => odd.has(m)) : c.moves;
}

export const PICKS: Record<string, (p: Position) => number[]> = {
  random: (p) => legalMoves(p),
  // The untrained beginner: flips as many as possible.
  greedy: (p) => most(legalMoves(p), (m) => flipCount(p, m)),
  // After a first lesson: takes corners, keeps off X-squares and corner give-aways, otherwise greedy.
  'corners+greedy': (p) => {
    const legal = legalMoves(p);
    const corners = legal.filter((m) => CORNERS.includes(m));
    if (corners.length) return corners;
    const safe = legal.filter((m) => !givesNewCorner(p, m) && !riskyX(p, m));
    return most(safe.length ? safe : legal, (m) => flipCount(p, m));
  },
  // Quiet moves alone, nothing about corners.
  'quiet only': (p) => least(legalMoves(p), (m) => openness(p, m)),
  'S1 checklist': (p) => checklist(p).moves,
  'S2 (+parity)': s2,
};
