import { BLACK, EMPTY, count, flipsFor, legalMoves, legalMovesFor, opponent, play, type Position } from './board.ts';
import { isPerfectlyQuiet } from './concepts.ts';
import { openness, regions } from './features.ts';
import { ideaMoves, isEdge } from './ideas.ts';
import { squareName } from './notation.ts';
import { CORNERS, cornerForcingMoves } from './tactics.ts';

/**
 * Game checks: for each curriculum unit that has one, a test of whether a move in a real game uses
 * what the unit teaches. A check applies only when the idea clearly decides the position: some moves
 * follow it and are close to the engine's best, and some break it and are clearly worse.
 * See docs/plans/04-coached-games.md.
 */

/** The engine's value of every legal move for the side to move (final disc difference). */
export type Values = Map<number, number>;

export interface Context {
  ply: number; // plies played before this position
}

export interface Opportunity {
  unit: string;
  good: number[]; // moves that use the idea, all close to best
  bad: number[]; // moves that break it, all clearly worse
  /** After a miss with move m: a nudge that doesn't give the answer away. */
  hint: (m: number) => string;
  /** The answer and why. */
  explain: (m: number) => string;
  /** After a hit with move m. */
  praise: (m: number) => string;
  /**
   * Whether following the idea here shows you saw it. Ideas about what to find always do; ideas about
   * what to avoid only when the trap was tempting (else any move "avoids" it).
   */
  tempting: boolean;
}

interface Check {
  /** A quick test without the engine: could the check apply here? */
  could: (pos: Position, ctx: Context) => boolean;
  check: (pos: Position, v: Values, ctx: Context) => Opportunity | null;
}

const GOOD = 2; // within this many discs of best: following the idea is fine
// This many discs worse: breaking it clearly costs. Checked against level 18 on 400 self-play positions:
// 0.3% of the moves flagged at level 12 were less than 3 discs worse there (docs/plans/04).
const BAD = 6;

/** Each X-square and C-square, with the corner next to it. */
export const X_CORNER: Record<number, number> = { 9: 0, 14: 7, 49: 56, 54: 63 };
export const C_CORNER: Record<number, number> = { 1: 0, 8: 0, 6: 7, 15: 7, 48: 56, 57: 56, 55: 63, 62: 63 };
const isCorner = (sq: number) => CORNERS.includes(sq);
/** An edge square that is neither a corner nor a C-square: the edge unit's moves. */
const plainEdge = (sq: number) => isEdge(sq) && !isCorner(sq) && !(sq in C_CORNER);
const name = squareName;
const names = (sqs: number[]) => sqs.map(squareName).join(' or ');
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const otherName = (p: Position) => (p.toMove === BLACK ? 'White' : 'Black');
const discs = (p: Position) => 64 - count(p.cells).empty;
const mine = (p: Position, cells: Uint8Array) => (p.toMove === BLACK ? count(cells).black : count(cells).white);

const bestOf = (v: Values) => Math.max(...v.values());
const val = (v: Values, m: number) => v.get(m) ?? -Infinity;
const bestAmong = (v: Values, ms: number[]) => ms.reduce((a, b) => (val(v, b) > val(v, a) ? b : a));
/** Your move against the one the coach recommends. */
const rating = (v: Values, m: number, ref: number) =>
  `The engine rates ${name(m)} ${plural(val(v, ref) - val(v, m), 'disc')} worse than ${name(ref)}.`;
const and = (sqs: number[]) => sqs.map(squareName).join(sqs.length === 2 ? ' and ' : ', ');

/** A reply to `m` that would leave the side to move with no discs, if there is one. */
export function wipeoutReply(pos: Position, m: number): number | undefined {
  const opp = opponent(pos.toMove);
  const after = play(pos, m);
  return legalMovesFor(after.cells, opp).find((r) => mine(pos, play({ cells: after.cells, toMove: opp }, r).cells) === 0);
}

/** Corners the opponent could take after `m` that they couldn't take before it. */
export function cornersGiven(pos: Position, m: number): number[] {
  const opp = opponent(pos.toMove);
  const before = new Set(legalMovesFor(pos.cells, opp));
  return legalMovesFor(play(pos, m).cells, opp).filter((r) => isCorner(r) && !before.has(r));
}

interface Texts {
  hint: Opportunity['hint'];
  explain: Opportunity['explain'];
  praise?: Opportunity['praise'];
}

/** A check of the form "these moves follow the idea, those break it". */
function split(unit: string, good: number[], bad: number[], t: Texts, tempting = true): Opportunity | null {
  if (!good.length || !bad.length) return null;
  return { unit, good, bad, hint: t.hint, explain: t.explain, praise: t.praise ?? ((m) => `${name(m)}, well spotted.`), tempting };
}

/** An avoid-type trap is tempting when it catches a third of your moves, or you have few to choose from. */
const bigTrap = (bad: number[], legal: number[]) => bad.length * 3 >= legal.length || legal.length <= 4;

function nextToCorner(unit: string, map: Record<number, number>, kind: 'X' | 'C'): Check {
  const risky = (pos: Position, m: number) => m in map && pos.cells[map[m]!] === EMPTY;
  return {
    could: (pos) => legalMoves(pos).some((m) => risky(pos, m)),
    check(pos, v) {
      const best = bestOf(v);
      const legal = legalMoves(pos);
      const other = otherName(pos);
      const good = legal.filter((m) => !risky(pos, m) && val(v, m) >= best - GOOD);
      const bad = legal.filter((m) => risky(pos, m) && val(v, m) <= best - BAD);
      return split(unit, good, bad, {
        hint: (m) => kind === 'X'
          ? `${name(m)} is an X-square, next to the empty ${name(map[m]!)}. What could ${other} do after it?`
          : `${name(m)} is a C-square, next to the empty ${name(map[m]!)}. Look along that edge: could ${other} reach the corner?`,
        explain: (m) => {
          const corner = name(map[m]!);
          const now = cornersGiven(pos, m).includes(map[m]!);
          const what = `${name(m)} is ${kind === 'X' ? 'an X-square' : 'a C-square'} next to the empty ${corner}.`;
          const in2 = now ? [] : cornerForcingMoves(play(pos, m), { inMoves: 2, corners: [map[m]!] });
          const then = now ? `After it, ${other} can take ${corner} straight away.`
            : in2.length ? `After it, ${other} can force ${corner} within two moves, starting with ${names(in2)}.`
            : `${other} can’t take ${corner} straight away, but ${kind === 'X' ? 'X-squares usually give' : 'a C-square often gives'} the corner up a few moves later.`;
          return `${what} ${then} ${rating(v, m, bestAmong(v, good))}`;
        },
        praise: () => `you kept off ${and(bad)}.`,
      }, bigTrap(bad, legal));
    },
  };
}

function forcedCorner(unit: string, n: 2 | 3): Check {
  return {
    could: (pos) => {
      const legal = legalMoves(pos);
      return discs(pos) >= 20 && !legal.some(isCorner) && legal.length <= (n === 2 ? 16 : 10);
    },
    check(pos, v) {
      if (n === 3 && cornerForcingMoves(pos, { inMoves: 2 }).length > 0) return null;
      const best = bestOf(v);
      const forcing = cornerForcingMoves(pos, { inMoves: n });
      const good = forcing.filter((m) => val(v, m) >= best - 3);
      return split(unit, good, legalMoves(pos).filter((m) => !forcing.includes(m) && val(v, m) <= best - BAD), {
        hint: () => `You can force a corner within ${n === 2 ? 'two' : 'three'} moves here. Look for a move after which every reply lets you take one.`,
        explain: (m) => `${names(good)} forces a corner: whatever ${otherName(pos)} replies, a corner is yours within ${n === 2 ? 'two' : 'three'} moves. ${rating(v, m, bestAmong(v, good))}`,
      });
    },
  };
}

/** Moves that follow a measure (fewest replies, fewest new frontier discs) against those far from it. */
function fewest(unit: string, measure: (pos: Position, m: number) => number, good: number, bad: number,
  hint: (pos: Position, m: number, x: number) => string, explain: (pos: Position, g: number, gx: number, m: number, mx: number) => string): Check {
  return {
    could: (pos) => legalMoves(pos).length >= 4 && discs(pos) >= 10,
    check(pos, v) {
      const best = bestOf(v);
      const legal = legalMoves(pos);
      const x = new Map(legal.map((m) => [m, measure(pos, m)]));
      const min = Math.min(...x.values());
      const g = legal.filter((m) => x.get(m)! <= min + good && val(v, m) >= best - GOOD)
        .sort((a, b) => x.get(a)! - x.get(b)! || val(v, b) - val(v, a));
      return split(unit, g, legal.filter((m) => x.get(m)! >= min + bad && val(v, m) <= best - BAD), {
        hint: (m) => hint(pos, m, x.get(m)!),
        explain: (m) => `${explain(pos, g[0]!, x.get(g[0]!)!, m, x.get(m)!)} ${rating(v, m, g[0]!)}`,
      });
    },
  };
}

const replies = (pos: Position, m: number) => legalMovesFor(play(pos, m).cells, opponent(pos.toMove)).length;

export const CHECKS: Record<string, Check> = {
  corners: {
    could: (pos) => legalMoves(pos).some(isCorner),
    check(pos, v) {
      const best = bestOf(v);
      const legal = legalMoves(pos);
      const good = legal.filter((m) => isCorner(m) && val(v, m) >= best - GOOD);
      return split('corners', good, legal.filter((m) => !isCorner(m) && val(v, m) <= best - 5), {
        hint: () => 'There’s a much better move here. Look at the corners.',
        explain: (m) => `${names(good)} was there to take, and a disc in a corner can never be flipped. ${rating(v, m, bestAmong(v, good))}`,
      });
    },
  },

  'x-squares': nextToCorner('x-squares', X_CORNER, 'X'),
  'c-squares': nextToCorner('c-squares', C_CORNER, 'C'),

  'threat-check': {
    could: (pos) => {
      const gives = legalMoves(pos).map((m) => cornersGiven(pos, m).length > 0);
      return gives.some(Boolean) && gives.some((g) => !g);
    },
    check(pos, v) {
      const best = bestOf(v);
      const legal = legalMoves(pos);
      const gives = (m: number) => cornersGiven(pos, m).length > 0;
      const good = legal.filter((m) => !gives(m) && val(v, m) >= best - GOOD);
      const bad = legal.filter((m) => gives(m) && val(v, m) <= best - BAD);
      return split('threat-check', good, bad, {
        hint: (m) => `Before you move, check what it gives. After ${name(m)}, what can ${otherName(pos)} do?`,
        explain: (m) => `After ${name(m)}, ${otherName(pos)} can take ${names(cornersGiven(pos, m))}. ${rating(v, m, bestAmong(v, good))}`,
        praise: () => `you kept off ${and(bad)}, which would have given ${otherName(pos)} a corner.`,
      }, bigTrap(bad, legal));
    },
  },

  mobility: fewest('mobility', replies, 1, 4,
    (pos, m, x) => `After ${name(m)}, ${otherName(pos)} has ${plural(x, 'move')} to choose from. Is there a move that leaves fewer?`,
    (pos, g, gx, m, mx) => `${name(g)} leaves ${otherName(pos)} ${plural(gx, 'move')}; ${name(m)} leaves ${mx}.`),

  quiet: fewest('quiet', openness, 1, 3,
    (_pos, m, x) => `${name(m)} opens ${plural(x, 'empty square')} next to the discs it flips. Is there a quieter move?`,
    (_pos, g, gx, m, mx) => `${name(m)} opens ${plural(mx, 'empty square')} next to the discs it flips; ${name(g)} opens ${gx}.`),

  edges: {
    // A loud move on an edge (not a C-square or corner) when a quiet move inside does as well.
    could: (pos) => discs(pos) >= 12 && legalMoves(pos).some((m) => plainEdge(m) && openness(pos, m) >= 3),
    check(pos, v) {
      const best = bestOf(v);
      const legal = legalMoves(pos);
      const inside = ideaMoves('edges', pos) ?? [];
      const good = inside.filter((m) => !isEdge(m) && val(v, m) >= best - GOOD);
      const bad = legal.filter((m) => plainEdge(m) && openness(pos, m) >= 3 && val(v, m) <= best - BAD);
      return split('edges', good, bad, {
        hint: (m) => `${name(m)} takes an edge, but it opens ${plural(openness(pos, m), 'empty square')}. Edges can wait: is there a quiet move inside?`,
        explain: (m) => `${name(m)} opens ${plural(openness(pos, m), 'empty square')} next to the discs it flips; ${name(good[0]!)}, inside, opens ${openness(pos, good[0]!)}. An edge disc isn’t safe on its own: it can still be flipped along the edge. ${rating(v, m, bestAmong(v, good))}`,
        praise: () => `you left the edge${bad.length === 1 ? '' : 's'} (${and(bad)}) for later.`,
      }, bigTrap(bad, legal));
    },
  },

  pqm: {
    could: (pos) => legalMoves(pos).some((m) => isPerfectlyQuiet(pos, m)),
    check(pos, v) {
      const best = bestOf(v);
      const legal = legalMoves(pos);
      const good = legal.filter((m) => isPerfectlyQuiet(pos, m) && val(v, m) >= best - GOOD);
      return split('pqm', good, legal.filter((m) => !isPerfectlyQuiet(pos, m) && val(v, m) <= best - BAD), {
        hint: () => `There’s a perfectly quiet move here: it flips one disc and gives ${otherName(pos)} no new move.`,
        explain: (m) => `${names(good)} flips a single disc and gives ${otherName(pos)} nothing new. ${rating(v, m, bestAmong(v, good))}`,
      });
    },
  },

  'corner-in-2': forcedCorner('corner-in-2', 2),
  'corner-in-3': forcedCorner('corner-in-3', 3),

  wipeouts: {
    could: (pos) => mine(pos, pos.cells) <= 6,
    check(pos) {
      const wipe = (m: number) => wipeoutReply(pos, m);
      const legal = legalMoves(pos);
      const good = legal.filter((m) => wipe(m) === undefined);
      const bad = legal.filter((m) => wipe(m) !== undefined);
      return split('wipeouts', good, bad, {
        hint: (m) => `Careful: after ${name(m)}, could ${otherName(pos)} take every one of your discs?`,
        explain: (m) => `After ${name(m)}, ${otherName(pos)} plays ${name(wipe(m)!)} and you have no discs left. ${names(good)} avoids it.`,
        praise: () => `you kept off ${and(bad)}, which would have let ${otherName(pos)} wipe you out.`,
      });
    },
  },

  regions: {
    could: (pos) => {
      const e = count(pos.cells).empty;
      if (e < 4 || e > 10) return false;
      const rs = regions(pos.cells);
      return rs.some((r) => r.length % 2 === 1) && rs.some((r) => r.length % 2 === 0);
    },
    check(pos, v) {
      const best = bestOf(v);
      const rs = regions(pos.cells);
      const size = (m: number) => rs.find((r) => r.includes(m))!.length;
      const legal = legalMoves(pos);
      const top = legal.filter((m) => val(v, m) === best);
      if (!top.every((m) => size(m) % 2 === 1)) return null;
      return split('regions', top, legal.filter((m) => size(m) % 2 === 0 && val(v, m) <= best - 4), {
        hint: () => 'Count the empty regions. Which ones have an odd number of squares?',
        explain: (m) => {
          // The regions unit adds parity to counting replies: say which of the two decided.
          const mine = replies(pos, m), theirs = replies(pos, top[0]!);
          const also = mine > theirs ? ` It also leaves ${otherName(pos)} ${mine} replies against ${theirs}.` : mine === theirs ? ` Both leave ${otherName(pos)} ${mine} replies, so the regions decide.` : '';
          return `${name(m)} goes into a region of ${size(m)} empty squares, an even one. ${names(top)}, in an odd region, is best with perfect play.${also} ${rating(v, m, top[0]!)}`;
        },
        praise: (m) => `${name(m)}, into an odd region: the best move with perfect play.`,
      });
    },
  },

  'opening-f5': {
    could: (_pos, ctx) => ctx.ply < 6,
    check(pos, v) {
      const best = bestOf(v);
      const legal = legalMoves(pos);
      const good = legal.filter((m) => val(v, m) >= best - 1);
      return split('opening-f5', good, legal.filter((m) => val(v, m) <= best - 4), {
        hint: () => 'There’s a clearly better opening move here. Think back to the f5 lines.',
        explain: (m) => `${names(good)} is the main line here. ${rating(v, m, bestAmong(v, good))}`,
        praise: (m) => `${name(m)}, a main-line move.`,
      });
    },
  },
};

/** Most specific first: when one move breaks several ideas, the coach names the first. */
export const CHECK_ORDER = [
  'wipeouts', 'corners', 'corner-in-2', 'corner-in-3', 'x-squares', 'c-squares', 'threat-check',
  'edges', 'regions', 'pqm', 'quiet', 'mobility', 'opening-f5',
];

export const hasGameCheck = (unit: string) => unit in CHECKS;

/** Every active unit's check that applies to this position. */
export function opportunities(pos: Position, v: Values, units: readonly string[], ctx: Context): Opportunity[] {
  return CHECK_ORDER.filter((u) => units.includes(u) && CHECKS[u]!.could(pos, ctx))
    .map((u) => CHECKS[u]!.check(pos, v, ctx))
    .filter((o): o is Opportunity => o !== null);
}

export type Verdict = 'hit' | 'miss' | 'none';

/** Judges a move: a miss if it breaks an idea that applies, a hit if it follows one, else none. */
export function judge(pos: Position, v: Values, units: readonly string[], move: number, ctx: Context): { verdict: Verdict; opp?: Opportunity } {
  const opps = opportunities(pos, v, units, ctx);
  const miss = opps.find((o) => o.bad.includes(move));
  if (miss) return { verdict: 'miss', opp: miss };
  const hit = opps.find((o) => o.good.includes(move) && o.tempting);
  return hit ? { verdict: 'hit', opp: hit } : { verdict: 'none' };
}
