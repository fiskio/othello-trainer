import { EMPTY, flipsFor, type Player, type Position } from './board.ts';

/** The four lines through a square: across, down, and the two diagonals (as row/column steps). */
const AXES = [[0, 1], [1, 0], [1, 1], [1, -1]] as const;
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]] as const;
const on = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;

function lineFull(cells: Uint8Array, sq: number, dr: number, dc: number): boolean {
  for (const s of [1, -1]) {
    for (let r = (sq >> 3) + dr * s, c = (sq & 7) + dc * s; on(r, c); r += dr * s, c += dc * s) {
      if (cells[r * 8 + c] === EMPTY) return false;
    }
  }
  return true;
}

/**
 * Discs that can never be flipped. A disc is stable when, along each of its four lines, the line is
 * full, or a neighbour on that line is the board's edge or a stable disc of the same colour. This is
 * the standard sound lower bound: everything it returns is stable, and it finds the usual shapes
 * (corners, edges anchored to corners, filled-in blocks). Very rare exotic stable discs are missed.
 */
export function stableDiscs(cells: Uint8Array): Set<number> {
  const full = Array.from({ length: 64 }, (_, sq) => AXES.map(([dr, dc]) => lineFull(cells, sq, dr, dc)));
  const stable = new Set<number>();
  for (let changed = true; changed;) {
    changed = false;
    for (let sq = 0; sq < 64; sq++) {
      if (cells[sq] === EMPTY || stable.has(sq)) continue;
      const r = sq >> 3, c = sq & 7;
      const safe = AXES.every(([dr, dc], i) => full[sq]![i] || [1, -1].some((s) => {
        const nr = r + dr * s, nc = c + dc * s;
        return !on(nr, nc) || (cells[nr * 8 + nc] === cells[sq] && stable.has(nr * 8 + nc));
      }));
      if (safe) {
        stable.add(sq);
        changed = true;
      }
    }
  }
  return stable;
}

/** Whether a square touches an empty square (in any of the 8 directions). */
export function touchesEmpty(cells: Uint8Array, sq: number): boolean {
  const r = sq >> 3, c = sq & 7;
  return DIRS.some(([dr, dc]) => on(r + dr, c + dc) && cells[(r + dr) * 8 + c + dc] === EMPTY);
}

/** A player's frontier discs: discs next to at least one empty square. */
export function frontierDiscs(cells: Uint8Array, player: Player): number[] {
  return [...cells.keys()].filter((sq) => cells[sq] === player && touchesEmpty(cells, sq));
}

/** Groups of empty squares that touch each other (diagonals included), each sorted. */
export function regions(cells: Uint8Array): number[][] {
  const seen = new Set<number>();
  const out: number[][] = [];
  for (let sq = 0; sq < 64; sq++) {
    if (cells[sq] !== EMPTY || seen.has(sq)) continue;
    const group: number[] = [];
    const stack = [sq];
    seen.add(sq);
    while (stack.length) {
      const s = stack.pop()!;
      group.push(s);
      for (const [dr, dc] of DIRS) {
        const r = (s >> 3) + dr, c = (s & 7) + dc, n = r * 8 + c;
        if (on(r, c) && cells[n] === EMPTY && !seen.has(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    out.push(group.sort((a, b) => a - b));
  }
  return out;
}

/** The discs a move flips, line by line, with the mover's disc that closes each line. */
export function flipLines(cells: Uint8Array, player: Player, sq: number): { flipped: number[]; anchor: number }[] {
  if (cells[sq] !== EMPTY) return [];
  const out: { flipped: number[]; anchor: number }[] = [];
  for (const [dr, dc] of DIRS) {
    const flipped: number[] = [];
    let r = (sq >> 3) + dr, c = (sq & 7) + dc;
    while (on(r, c) && cells[r * 8 + c] !== EMPTY && cells[r * 8 + c] !== player) {
      flipped.push(r * 8 + c);
      r += dr;
      c += dc;
    }
    if (flipped.length && on(r, c) && cells[r * 8 + c] === player) out.push({ flipped, anchor: r * 8 + c });
  }
  return out;
}

/** New frontier discs a move makes: the placed disc and flipped discs that end up next to an empty square. */
export function newFrontier(pos: Position, sq: number): number {
  const flips = flipsFor(pos.cells, pos.toMove, sq);
  const after = pos.cells.slice();
  after[sq] = pos.toMove;
  for (const f of flips) after[f] = pos.toMove;
  return [sq, ...flips].filter((s) => touchesEmpty(after, s)).length;
}

/**
 * Openness (開放度): the empty squares next to the discs a move flips, each counted once. Low is quiet:
 * the flipped discs were inside, so the move opens no new squares for the opponent to play next to.
 * The placed disc doesn't count (it's on a square the opponent could already reach).
 */
export function openness(pos: Position, sq: number): number {
  return openSquares(pos, sq).length;
}

/** The empty squares a move's openness counts, in board order. */
export function openSquares(pos: Position, sq: number): number[] {
  const flips = flipsFor(pos.cells, pos.toMove, sq);
  const after = pos.cells.slice();
  after[sq] = pos.toMove;
  for (const f of flips) after[f] = pos.toMove;
  const open = new Set<number>();
  for (const f of flips) {
    const r = f >> 3, c = f & 7;
    for (const [dr, dc] of DIRS) {
      const n = (r + dr) * 8 + c + dc;
      if (on(r + dr, c + dc) && after[n] === EMPTY) open.add(n);
    }
  }
  return [...open].sort((a, b) => a - b);
}

/**
 * Poison discs for a move: the mover's discs that close a line of loud flips (flipped discs left next
 * to an empty square) when another line of the same move flips quietly. Without them the move would
 * be quiet. Empty when the move isn't "quiet but spoiled".
 */
export function poisonDiscs(pos: Position, sq: number): number[] {
  const lines = flipLines(pos.cells, pos.toMove, sq);
  if (lines.length < 2) return [];
  const after = pos.cells.slice();
  after[sq] = pos.toMove;
  for (const l of lines) for (const f of l.flipped) after[f] = pos.toMove;
  const loud = (l: { flipped: number[] }) => l.flipped.some((f) => touchesEmpty(after, f));
  const quiet = lines.filter((l) => !loud(l));
  if (quiet.length === 0) return [];
  return lines.filter(loud).map((l) => l.anchor);
}
