import { BLACK, count, flipsFor, legalMovesFor, opponent, play, type Position } from './board.ts';
import { C_CORNER, X_CORNER, cornersGiven, wipeoutReply, type Values } from './coach.ts';
import { isPerfectlyQuiet } from './concepts.ts';
import { newFrontier, regions } from './features.ts';
import { squareName } from './notation.ts';
import { CORNERS, cornerForcingMoves } from './tactics.ts';

/**
 * Why one move beats another, in words. Every sentence states something computed from the position
 * (a corner taken or given, replies left, new frontier discs, discs flipped, region sizes), so it can't
 * be wrong about the board; the engine's numbers come last. Used after a wrong answer and in game reviews.
 */
export interface Reason {
  unit?: string; // the curriculum unit whose idea this is
  text: string;
}

const name = squareName;
const names = (sqs: number[]) => sqs.map(squareName).join(' and ');
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const isCorner = (sq: number) => CORNERS.includes(sq);

/** Ways `rec` is better than `chosen`, most important first (the `focus` unit's idea leads). */
export function compareMoves(pos: Position, chosen: number, rec: number, focus?: string): Reason[] {
  const other = pos.toMove === BLACK ? 'White' : 'Black';
  const c = name(chosen);
  const r = name(rec);
  const out: Reason[] = [];

  const wipe = wipeoutReply(pos, chosen);
  if (wipe !== undefined && wipeoutReply(pos, rec) === undefined) {
    out.push({ unit: 'wipeouts', text: `After ${c}, ${other} can take every one of your discs with ${name(wipe)}.` });
  }
  if (isCorner(rec) && !isCorner(chosen)) {
    out.push({ unit: 'corners', text: `${r} takes a corner, and a disc in a corner can never be flipped.` });
  }
  const given = cornersGiven(pos, chosen);
  if (given.length && !cornersGiven(pos, rec).length) {
    if (given.includes(X_CORNER[chosen] ?? -1)) {
      out.push({ unit: 'x-squares', text: `${c} is an X-square: after it, ${other} can take ${name(X_CORNER[chosen]!)} along the diagonal.` });
    } else if (given.includes(C_CORNER[chosen] ?? -1)) {
      out.push({ unit: 'c-squares', text: `${c} is a C-square: after it, ${other} can take ${name(C_CORNER[chosen]!)} along the edge.` });
    } else {
      out.push({ unit: 'threat-check', text: `After ${c}, ${other} can take ${names(given)}. After ${r}, no new corner opens for them.` });
    }
  }
  if (focus === 'corner-in-2' || focus === 'corner-in-3') {
    const n = focus === 'corner-in-2' ? 2 : 3;
    const forcing = cornerForcingMoves(pos, { inMoves: n });
    if (forcing.includes(rec) && !forcing.includes(chosen)) {
      out.push({ unit: focus, text: `${r} forces a corner within ${n} moves: every reply ${other} has lets you take one. After ${c}, ${other} has a reply that doesn’t.` });
    }
  }
  if (count(pos.cells).empty <= 12) {
    const rs = regions(pos.cells);
    const size = (m: number) => rs.find((x) => x.includes(m))?.length ?? 0;
    if (size(rec) % 2 === 1 && size(chosen) % 2 === 0) {
      out.push({ unit: 'regions', text: `${r} plays into a region of ${plural(size(rec), 'empty square')} (odd); ${c} into one of ${size(chosen)} (even).` });
    }
  }
  if (isPerfectlyQuiet(pos, rec) && !isPerfectlyQuiet(pos, chosen)) {
    out.push({ unit: 'pqm', text: `${r} is perfectly quiet: it flips one disc and gives ${other} no move they didn’t already have.` });
  }
  const opp = opponent(pos.toMove);
  const replies = (m: number) => legalMovesFor(play(pos, m).cells, opp).length;
  const [rc, rr] = [replies(chosen), replies(rec)];
  if (rc - rr >= 3) {
    out.push({ unit: 'mobility', text: rr === 0
      ? `${r} leaves ${other} no move at all, so they must pass; ${c} leaves them ${rc}.`
      : `${c} leaves ${other} ${plural(rc, 'move')} to choose from; ${r} leaves ${rr}.` });
  }
  const [fc, fr] = [newFrontier(pos, chosen), newFrontier(pos, rec)];
  if (fc - fr >= 2) {
    out.push({ unit: 'quiet', text: `${c} makes ${plural(fc, 'new frontier disc')} (discs next to an empty square); ${r} makes ${fr}.` });
  }
  const flips = (m: number) => flipsFor(pos.cells, pos.toMove, m).length;
  if (64 - count(pos.cells).empty <= 30 && flips(chosen) - flips(rec) >= 2) {
    out.push({ unit: 'evaporation', text: `${c} flips ${plural(flips(chosen), 'disc')}; ${r} flips ${flips(rec)}. Early in the game, fewer is usually better.` });
  }
  return focus ? [...out.filter((x) => x.unit === focus), ...out.filter((x) => x.unit !== focus)] : out;
}

export const NO_SIMPLE_REASON = 'No single simple idea explains this one: the difference shows up a few moves later. Play both moves out on the Analyse board to see it.';

/** The engine's comparison, or null if `chosen` isn't worse. */
export function engineLine(v: Values, chosen: number, rec: number): string | null {
  const d = (v.get(rec) ?? 0) - (v.get(chosen) ?? 0);
  return d > 0 ? `The engine rates ${name(chosen)} ${plural(d, 'disc')} worse than ${name(rec)}.` : null;
}

/** Up to two reasons in words, then the engine's numbers when known. */
export function explainChoice(pos: Position, chosen: number, rec: number, opts: { values?: Values; focus?: string } = {}): { unit?: string; lines: string[] } {
  const reasons = compareMoves(pos, chosen, rec, opts.focus).slice(0, 2);
  const engine = opts.values ? engineLine(opts.values, chosen, rec) : null;
  return {
    unit: reasons[0]?.unit,
    lines: [...(reasons.length ? reasons.map((x) => x.text) : [NO_SIMPLE_REASON]), ...(engine ? [engine] : [])],
  };
}

/** The best-rated of the accepted moves (the first one without values). */
export function recommended(answers: number[], v?: Values): number {
  if (!v) return answers[0]!;
  return answers.reduce((a, b) => ((v.get(b) ?? -99) > (v.get(a) ?? -99) ? b : a));
}
