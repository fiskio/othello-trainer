import { flipsFor, legalMovesFor, opponent, play, type Position } from './board.ts';
import { CORNERS } from './tactics.ts';

/**
 * The concepts the trainer tracks, grouped by the skill-tree levels in docs/othello-knowledge.md.
 * Puzzles and lesson positions are tagged with these so drills can follow what's being learned.
 */
export const CONCEPTS = {
  L0: ['rules', 'board-vision'],
  L1: ['corners', 'stability', 'x-square', 'c-square', 'threat-check', 'reading'],
  L2: ['mobility', 'frontier', 'evaporation', 'quiet-move', 'perfectly-quiet-move', 'poison', 'wipeout'],
  L3: ['openings'],
  L4: ['edges', 'tempo', 'free-move', 'unbalanced-edge', 'pairs', 'anchor'],
  L5: ['defense', 'access', 'semi-forcing'],
  L6: ['endgame-technique', 'interior-sweep', 'diagonal-control'],
  L7: ['parity', 'counting'],
  L8: ['tesuji', 'corner-attack', 'stoner-trap', 'swindle'],
  L9: ['shape', 'prioritization'],
  L10: ['time-management', 'tournament-practice', 'game-review'],
} as const;

export type Concept = (typeof CONCEPTS)[keyof typeof CONCEPTS][number];

const LABELS: Partial<Record<Concept, string>> = {
  'board-vision': 'Board vision',
  'x-square': 'X-squares',
  'c-square': 'C-squares',
  'perfectly-quiet-move': 'Perfectly quiet moves',
  'quiet-move': 'Quiet moves',
  'free-move': 'Free moves',
  'stoner-trap': 'Stoner traps',
  'corner-attack': 'Corner attacks',
  'threat-check': 'Checking what a move gives',
  'time-management': 'Time management',
  'tournament-practice': 'Tournament practice',
  'game-review': 'Game review',
};

/** A readable name for a concept. */
export function conceptLabel(c: Concept): string {
  return LABELS[c] ?? c[0]!.toUpperCase() + c.slice(1).replace(/-/g, ' ');
}

export function levelOf(concept: Concept): keyof typeof CONCEPTS {
  for (const [level, list] of Object.entries(CONCEPTS)) {
    if ((list as readonly string[]).includes(concept)) return level as keyof typeof CONCEPTS;
  }
  throw new Error(`unknown concept ${concept}`);
}

const X_SQUARES = [9, 14, 49, 54]; // b2 g2 b7 g7
const C_SQUARES = [1, 8, 6, 15, 48, 57, 55, 62]; // b1 a2 g1 h2 a7 b8 h7 g8
const isEdge = (sq: number) => (sq >> 3) === 0 || (sq >> 3) === 7 || (sq & 7) === 0 || (sq & 7) === 7;

/** Fang's perfectly quiet move: flips exactly one disc and gives the opponent no move they didn't have. */
export function isPerfectlyQuiet(pos: Position, sq: number): boolean {
  if (flipsFor(pos.cells, pos.toMove, sq).length !== 1) return false;
  const opp = opponent(pos.toMove);
  const before = new Set(legalMovesFor(pos.cells, opp));
  return legalMovesFor(play(pos, sq).cells, opp).every((m) => before.has(m));
}

/** Concepts a move touches, read off the move itself. */
export function moveConcepts(pos: Position, sq: number): Concept[] {
  const out: Concept[] = [];
  if (CORNERS.includes(sq)) out.push('corners');
  if (X_SQUARES.includes(sq)) out.push('x-square');
  if (C_SQUARES.includes(sq)) out.push('c-square');
  if (isEdge(sq) && !CORNERS.includes(sq)) out.push('edges');
  if (isPerfectlyQuiet(pos, sq)) out.push('perfectly-quiet-move');
  return out;
}

