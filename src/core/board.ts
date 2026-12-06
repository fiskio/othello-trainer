// Othello rules on a 64-cell array. Square index = row * 8 + col, so a1 = 0, h1 = 7, a8 = 56, h8 = 63.
// Heavy search is the engine's job; this module only needs to be correct and readable.

export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = 2;
export type Disc = typeof EMPTY | typeof BLACK | typeof WHITE;
export type Player = typeof BLACK | typeof WHITE;

export interface Position {
  readonly cells: Uint8Array; // length 64, values are Disc
  readonly toMove: Player;
}

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1],
];

export function opponent(p: Player): Player {
  return p === BLACK ? WHITE : BLACK;
}

export function initialPosition(): Position {
  const cells = new Uint8Array(64);
  cells[27] = WHITE; // d4
  cells[28] = BLACK; // e4
  cells[35] = BLACK; // d5
  cells[36] = WHITE; // e5
  return { cells, toMove: BLACK };
}

/** Discs flipped if `player` plays at `sq`; empty if the move is illegal. */
export function flipsFor(cells: Uint8Array, player: Player, sq: number): number[] {
  if (cells[sq] !== EMPTY) return [];
  const opp = opponent(player);
  const row = sq >> 3;
  const col = sq & 7;
  const flipped: number[] = [];
  for (const [dr, dc] of DIRECTIONS) {
    const line: number[] = [];
    let r = row + dr;
    let c = col + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && cells[r * 8 + c] === opp) {
      line.push(r * 8 + c);
      r += dr;
      c += dc;
    }
    if (line.length > 0 && r >= 0 && r < 8 && c >= 0 && c < 8 && cells[r * 8 + c] === player) {
      flipped.push(...line);
    }
  }
  return flipped;
}

export function legalMovesFor(cells: Uint8Array, player: Player): number[] {
  const moves: number[] = [];
  for (let sq = 0; sq < 64; sq++) {
    if (cells[sq] === EMPTY && flipsFor(cells, player, sq).length > 0) moves.push(sq);
  }
  return moves;
}

export function legalMoves(pos: Position): number[] {
  return legalMovesFor(pos.cells, pos.toMove);
}

export function isLegal(pos: Position, sq: number): boolean {
  return flipsFor(pos.cells, pos.toMove, sq).length > 0;
}

/** Plays a legal move. Throws on an illegal one. Does not auto-pass. */
export function play(pos: Position, sq: number): Position {
  const flipped = flipsFor(pos.cells, pos.toMove, sq);
  if (flipped.length === 0) throw new Error(`illegal move ${sq}`);
  const cells = pos.cells.slice();
  cells[sq] = pos.toMove;
  for (const f of flipped) cells[f] = pos.toMove;
  return { cells, toMove: opponent(pos.toMove) };
}

export function pass(pos: Position): Position {
  return { cells: pos.cells, toMove: opponent(pos.toMove) };
}

/** The side to move has no legal move but the opponent does. */
export function mustPass(pos: Position): boolean {
  return legalMoves(pos).length === 0 && legalMovesFor(pos.cells, opponent(pos.toMove)).length > 0;
}

export function isGameOver(pos: Position): boolean {
  return legalMoves(pos).length === 0 && legalMovesFor(pos.cells, opponent(pos.toMove)).length === 0;
}

export function count(cells: Uint8Array): { black: number; white: number; empty: number } {
  let black = 0;
  let white = 0;
  for (const c of cells) {
    if (c === BLACK) black++;
    else if (c === WHITE) white++;
  }
  return { black, white, empty: 64 - black - white };
}

/** Final score as tournaments record it: empty squares go to the winner. */
export function finalScore(cells: Uint8Array): { black: number; white: number } {
  const { black, white, empty } = count(cells);
  if (black > white) return { black: black + empty, white };
  if (white > black) return { black, white: white + empty };
  return { black: black + empty / 2, white: white + empty / 2 };
}

/** Number of leaf positions `depth` plies ahead, counting a pass as a ply (Egaroucid perft mode 1). */
export function perft(pos: Position, depth: number): number {
  if (depth === 0) return 1;
  const moves = legalMoves(pos);
  if (moves.length === 0) {
    if (legalMovesFor(pos.cells, opponent(pos.toMove)).length === 0) return 1;
    return perft(pass(pos), depth - 1);
  }
  let total = 0;
  for (const m of moves) total += perft(play(pos, m), depth - 1);
  return total;
}
