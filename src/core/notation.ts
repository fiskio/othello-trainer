import {
  BLACK, EMPTY, WHITE, initialPosition, isLegal, legalMoves, mustPass, pass, play,
  type Player, type Position,
} from './board.ts';

const FILES = 'abcdefgh';

export function squareName(sq: number): string {
  return `${FILES[sq & 7]}${(sq >> 3) + 1}`;
}

export function parseSquare(name: string): number {
  const m = /^([a-h])([1-8])$/i.exec(name.trim());
  if (!m) throw new Error(`not a square: ${name}`);
  return (Number(m[2]) - 1) * 8 + FILES.indexOf(m[1]!.toLowerCase());
}

/** One ply of a game record. `sq` is null for a pass. */
export interface Ply {
  sq: number | null;
  player: Player;
}

export interface Game {
  start: Position;
  plies: Ply[];
  /** positions[i] is the position before plies[i]; positions[plies.length] is the final one. */
  positions: Position[];
}

export function gameFromStart(start: Position = initialPosition()): Game {
  return { start, plies: [], positions: [start] };
}

/** Appends a move, inserting a pass first if the side to move has none. */
export function appendMove(game: Game, sq: number): Game {
  let pos = game.positions[game.positions.length - 1]!;
  const plies = [...game.plies];
  const positions = [...game.positions];
  if (mustPass(pos)) {
    plies.push({ sq: null, player: pos.toMove });
    pos = pass(pos);
    positions.push(pos);
  }
  if (!isLegal(pos, sq)) throw new Error(`illegal move ${squareName(sq)} at ply ${plies.length + 1}`);
  plies.push({ sq, player: pos.toMove });
  positions.push(play(pos, sq));
  return { start: game.start, plies, positions };
}

/**
 * Parses a transcript like "f5d6c3", "F5 D6 C3", "1. f5 2. d6" or with "pass"/"--".
 * Passes are optional: they are inserted wherever the side to move has no legal move.
 */
export function parseTranscript(text: string, start: Position = initialPosition()): Game {
  const tokens = text.toLowerCase().match(/[a-h][1-8]|pass|pa|--/g) ?? [];
  let game = gameFromStart(start);
  for (const t of tokens) {
    if (t === 'pass' || t === 'pa' || t === '--') continue; // implied by the rules
    game = appendMove(game, parseSquare(t));
  }
  return game;
}

export function formatTranscript(game: Game): string {
  return game.plies.filter((p) => p.sq !== null).map((p) => squareName(p.sq!)).join('');
}

/** Engine format: 64 chars ('X' black, 'O' white, '-' empty) followed by the side to move. */
export function toEngineBoard(pos: Position): string {
  let s = '';
  for (const c of pos.cells) s += c === BLACK ? 'X' : c === WHITE ? 'O' : '-';
  return `${s} ${pos.toMove === BLACK ? 'X' : 'O'}`;
}

export function fromEngineBoard(text: string): Position {
  const s = text.replace(/\s+/g, '');
  if (s.length !== 65) throw new Error(`expected 65 chars, got ${s.length}`);
  const cells = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    const ch = s[i]!.toUpperCase();
    cells[i] = ch === 'X' || ch === 'B' || ch === '*' ? BLACK : ch === 'O' || ch === 'W' ? WHITE : EMPTY;
  }
  const side = s[64]!.toUpperCase();
  return { cells, toMove: side === 'O' || side === 'W' ? WHITE : BLACK };
}

export function hasMoves(pos: Position): boolean {
  return legalMoves(pos).length > 0;
}
