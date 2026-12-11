import { EMPTY, isLegal, play, type Player, type Position } from './board.ts';
import { EDGE_VALUES } from './edge-values.ts';
import { squareName } from './notation.ts';

/**
 * Edge structures and what an edge move does to them (docs/plans/09-curriculum-review.md, studies 9 and 10).
 * An edge is read from one corner to the other as 8 characters from one side's view: '-' empty, 'o' mine,
 * 'x' theirs. Mirror images are the same structure. The values are a judgment's typical worth of each structure
 * in discs, fitted to the engine on tournament positions; only changes mean anything, because the judgment only
 * ever compares moves within a position.
 */
export const EDGES = [
  { name: 'top', line: [0, 1, 2, 3, 4, 5, 6, 7] },
  { name: 'bottom', line: [56, 57, 58, 59, 60, 61, 62, 63] },
  { name: 'left', line: [0, 8, 16, 24, 32, 40, 48, 56] },
  { name: 'right', line: [7, 15, 23, 31, 39, 47, 55, 63] },
] as const;

const VALUES = new Map(EDGE_VALUES.patterns.map((p) => [p.edge, p.value]));

export const edgeString = (cells: ArrayLike<number>, line: readonly number[], me: Player) =>
  line.map((sq) => (cells[sq] === EMPTY ? '-' : cells[sq] === me ? 'o' : 'x')).join('');

const canonical = (s: string) => { const r = [...s].reverse().join(''); return r < s ? r : s; };

/** The typical value of an edge structure to the side it's read for, or null for a structure too rare to have one. */
export const edgeValue = (s: string): number | null => VALUES.get(canonical(s)) ?? null;

/** The classic names the books give a few structures, for the side it's read for. */
export function edgeName(s: string): string | null {
  const c = canonical(s);
  if (c === '-oooooo-') return 'a balanced edge';
  if (c === '--ooooo-') return 'an unbalanced edge';
  if (c === '-xxxxxx-') return 'their balanced edge';
  if (c === '--xxxxx-') return 'their unbalanced edge';
  return null;
}

/** The edge a move is on, unless it's a corner (corners sit on two edges). */
export const edgeOf = (sq: number) => (EDGES.filter((e) => (e.line as readonly number[]).includes(sq)).length === 1
  ? EDGES.find((e) => (e.line as readonly number[]).includes(sq))! : null);

export interface EdgeChange {
  edge: (typeof EDGES)[number]['name'];
  line: readonly number[];
  before: string; // from the mover's side
  after: string;
  /** Typical change in the mover's edge value, in discs (null: a structure too rare to have a value). */
  change: number | null;
  /** The move goes between two of the opponent's edge discs. */
  wedge: boolean;
}

/** What an edge move does to its edge, from the mover's side; null for a move that isn't on an edge, or a corner. */
export function edgeChange(pos: Position, sq: number): EdgeChange | null {
  const e = edgeOf(sq);
  if (!e || !isLegal(pos, sq)) return null;
  const me = pos.toMove;
  const before = edgeString(pos.cells, e.line, me), after = edgeString(play(pos, sq).cells, e.line, me);
  const i = (e.line as readonly number[]).indexOf(sq);
  const vb = edgeValue(before), va = edgeValue(after);
  return {
    edge: e.name, line: e.line, before, after,
    change: vb === null || va === null ? null : Math.round((va - vb) * 10) / 10,
    wedge: before[i - 1] === 'x' && before[i + 1] === 'x',
  };
}

const discs = (v: number) => `${v} disc${v === 1 ? '' : 's'}`;

/**
 * For feedback after a choice: the edge moves among the chosen and the best move, and a sentence comparing them by
 * typical edge value. When the values point the other way from the engine, it says the answer lies elsewhere.
 * `favours`: by how many discs the typical edge values favour the best move (null: not comparable).
 */
export function edgeComparison(pos: Position, chosen: number, best: number): { moves: { sq: number; change: EdgeChange }[]; text: string | null; favours: number | null } {
  const c = edgeChange(pos, chosen), b = chosen === best ? null : edgeChange(pos, best);
  const moves = [...(c ? [{ sq: chosen, change: c }] : []), ...(b ? [{ sq: best, change: b }] : [])];
  const cv0 = c ? c.change : 0, bv0 = b ? b.change : 0;
  const favours = chosen === best || !moves.length || cv0 === null || bv0 === null ? null : Math.round((bv0 - cv0) * 10) / 10;
  return { ...edgeText(chosen, best, c, b, moves), favours };
}

function edgeText(chosen: number, best: number, c: EdgeChange | null, b: EdgeChange | null, moves: { sq: number; change: EdgeChange }[]): { moves: { sq: number; change: EdgeChange }[]; text: string | null } {
  if (chosen === best || !moves.length) return { moves, text: null };
  const [cn, bn] = [squareName(chosen), squareName(best)];
  const cv = c?.change ?? null, bv = b?.change ?? null;
  if (c && b) {
    if (cv === null || bv === null) return { moves, text: null };
    // Values within a disc of each other are the same, as far as typical values go.
    if (Math.abs(bv - cv) < 1) return { moves, text: `The two edges are typically worth about the same: what decides it is elsewhere on the board.` };
    return { moves, text: bv > cv
      ? `Typically ${bn}’s edge is worth ${discs(Math.round((bv - cv) * 10) / 10)} more than ${cn}’s.`
      : `Here the usual edge values favour ${cn}: what decides it is elsewhere on the board.` };
  }
  if (c) {
    if (cv === null) return { moves, text: `${bn} leaves the edges as they are.` };
    return { moves, text: cv < 0
      ? `${cn} typically costs ${discs(-cv)} on its edge; ${bn} leaves the edges as they are.`
      : `${cn} is typically fine for its edge (+${cv}), so what decides it is elsewhere on the board.` };
  }
  if (bv === null) return { moves, text: `${cn} leaves the edges as they are.` };
  return { moves, text: bv > 0
    ? `${bn} typically gains ${discs(bv)} on its edge; ${cn} leaves the edges as they are.`
    : `${bn} typically costs ${discs(-bv)} on its edge, yet it’s the best move here: what it gains is elsewhere on the board.` };
}
