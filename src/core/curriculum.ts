import type { Concept } from './concepts.ts';

/**
 * The learning path, one concept per unit (see docs/plans/03-curriculum-s1-s2.md). Each unit has a
 * lesson (src/core/lessons.ts) and practice: generated positions (data/practice/items.json) plus any
 * book puzzles its `book` filter picks. A unit is mastered at MASTERY.pass of the last MASTERY.window
 * first tries (MASTERY.passTwoWay when most of its questions have two answers); then the next unit opens.
 * Ids carry no stage, so a unit can move between stages.
 */
/** S1 is shown as "Foundations"; S2's ideas come back as lenses. */
export type Stage = 'S1' | 'S2';

/** What a book puzzle exposes to the unit filters. */
export interface BookPuzzleInfo {
  task: string;
  concepts: readonly string[];
  depth?: number; // take-a-corner: moves allowed
  board: string;
}

export interface Unit {
  id: string;
  stage: Stage;
  title: string;
  concepts: Concept[];
  /** Book puzzles that practise this unit. */
  book?: (p: BookPuzzleInfo) => boolean;
}

/**
 * 8 of 10 where a random click is usually wrong (16–31% right, depending on the unit): about 75% known.
 * With two answers, guessing is right half the time, so 8 of 10 needs only 60% known; 9 of 10 needs 80%.
 */
export const MASTERY = { window: 10, pass: 8, passTwoWay: 9 };

const empties = (board: string) => [...board.slice(0, 64)].filter((c) => c === '-').length;
const first = (p: BookPuzzleInfo, c: string) => p.concepts[0] === c;

export const UNITS: Unit[] = [
  { id: 'flips', stage: 'S1', title: 'How discs flip', concepts: ['rules'] },
  { id: 'passing', stage: 'S1', title: 'Passing, the end, and the score', concepts: ['rules'] },
  { id: 'legal-moves', stage: 'S1', title: 'Finding every move', concepts: ['board-vision'], book: (p) => p.task === 'legal-moves' },
  { id: 'corners', stage: 'S1', title: 'Corners', concepts: ['corners'], book: (p) => first(p, 'corners') && p.task !== 'take-corner' },
  { id: 'x-squares', stage: 'S1', title: 'X-squares', concepts: ['x-square'], book: (p) => first(p, 'x-square') },
  { id: 'threat-check', stage: 'S1', title: 'Before you move: what does it give?', concepts: ['threat-check'] },
  { id: 'mobility', stage: 'S1', title: 'Mobility: leave them few moves', concepts: ['mobility'], book: (p) => first(p, 'mobility') },
  { id: 'quiet', stage: 'S1', title: 'Quiet moves: count the open squares', concepts: ['quiet-move', 'evaporation'] },
  { id: 'corner-in-2', stage: 'S1', title: 'Take a corner in two', concepts: ['reading', 'corners'], book: (p) => p.task === 'take-corner' && p.depth === 2 },
  { id: 'opening-f5', stage: 'S1', title: 'Your opening: f5 and the three replies', concepts: ['openings'] },
  { id: 'checklist', stage: 'S1', title: 'Choosing a move: three questions', concepts: ['quiet-move', 'threat-check', 'mobility', 'prioritization'] },
  { id: 'stability', stage: 'S2', title: 'Stable discs', concepts: ['stability'] },
  { id: 'frontier', stage: 'S2', title: 'Frontier discs and walls', concepts: ['frontier'] },
  { id: 'pqm', stage: 'S2', title: 'Perfectly quiet moves', concepts: ['perfectly-quiet-move'], book: (p) => first(p, 'perfectly-quiet-move') },
  { id: 'poison', stage: 'S2', title: 'Poison discs', concepts: ['poison'] },
  { id: 'edges', stage: 'S2', title: 'Edges can wait', concepts: ['edges'] },
  { id: 'c-squares', stage: 'S2', title: 'C-squares', concepts: ['c-square'] },
  { id: 'wipeouts', stage: 'S2', title: 'Not getting wiped out', concepts: ['wipeout', 'anchor'], book: (p) => first(p, 'wipeout') },
  { id: 'opening-principles', stage: 'S2', title: 'Opening principles', concepts: ['openings'], book: (p) => first(p, 'openings') },
  { id: 'regions', stage: 'S2', title: 'Regions and the last move', concepts: ['parity'] },
  { id: 'counting', stage: 'S2', title: 'Counting the last few squares', concepts: ['counting'], book: (p) => p.task === 'count' && empties(p.board) <= 4 },
  { id: 'corner-in-3', stage: 'S2', title: 'Take a corner in three', concepts: ['reading', 'corners'], book: (p) => p.task === 'take-corner' && p.depth === 3 },
];

export const unitById = (id: string) => UNITS.find((u) => u.id === id);

/** The unit a book puzzle practises, if any (the first unit whose filter matches). */
export function unitForBook(p: BookPuzzleInfo): string | undefined {
  return UNITS.find((u) => u.book?.(p))?.id;
}
