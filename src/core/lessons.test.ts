import { describe, expect, it } from 'vitest';
import { EMPTY, count, flipsFor, legalMoves, legalMovesFor, opponent, play, type Position } from './board.ts';
import { isPerfectlyQuiet } from './concepts.ts';
import { frontierDiscs, openness, poisonDiscs, regions, stableDiscs } from './features.ts';
import { CHECKLIST, checklist, fewest, freeMoves, givesNewCorner, ideaMoves, isEdge, oddRegionMoves, replies } from './ideas.ts';
import { LESSONS, READINGS, lessonById, type LessonStep } from './lessons.ts';
import { UNITS } from './curriculum.ts';
import { LENSES } from './lenses.ts';
import { parseSquare, squareName } from './notation.ts';
import { answerFor } from './practice.ts';
import { CORNERS, cornerForcingMoves } from './tactics.ts';

/** What the numbers on each lesson's example boards mean; the test recomputes every label. */
const LABELS: Record<string, (p: Position, m: number) => string> = {
  mobility: (p, m) => String(replies(p, m)),
  quiet: (p, m) => String(openness(p, m)),
  edges: (p, m) => String(openness(p, m)),
  'opening-principles': (p, m) => String(openness(p, m)),
  // What the checklist counts: openness, or late in the game, the opponent's replies.
  checklist: (p, m) => String(count(p.cells).empty <= CHECKLIST.lateEmpty ? replies(p, m) : openness(p, m)),
  regions: (p, m) => String(regions(p.cells).find((r) => r.includes(m))!.length),
  // The corner the other side can take after this reply (one of them, if several).
  'corner-in-2': (p, m) => {
    const corners = legalMovesFor(play(p, m).cells, opponent(p.toMove)).filter((c) => CORNERS.includes(c)).map(squareName);
    return corners.join('/');
  },
};

/**
 * What the green (good) and red (bad) rings on each lesson's example boards claim, as a test of each
 * ringed square; `all` lists the colours that must ring every square passing the test, not just some.
 * Amber (look here) rings only point and claim nothing.
 */
type RingCheck = { good?: (p: Position, sq: number, step: LessonStep) => boolean; bad?: (p: Position, sq: number, step: LessonStep) => boolean; all?: ('good' | 'bad')[] };
const legal = (p: Position, sq: number) => legalMoves(p).includes(sq);
const mine = (p: Position, sq: number) => p.cells[sq] === p.toMove;
const lookMoves = (step: LessonStep) => (step.rings?.look ?? []).map(parseSquare);
const wiped = (p: Position) => answerFor(p, { rule: 'wiped' }).squares;
const isEdgeSq = isEdge;
const quietest = (p: Position) => fewest(legalMoves(p), (m) => openness(p, m));
/** Clearly louder than the quietest move: at least 2 more open squares. */
const louder = (p: Position, sq: number) => legal(p, sq) && openness(p, sq) >= openness(p, quietest(p)[0]!) + 2;
const C_SQUARES = [1, 8, 6, 15, 48, 57, 55, 62];
const C_CORNER: Record<number, number> = { 1: 0, 8: 0, 6: 7, 15: 7, 48: 56, 57: 56, 55: 63, 62: 63 };
const X_CORNER: Record<number, number> = { 9: 0, 14: 7, 49: 56, 54: 63 };
/** The eight squares of the edge a C-square is on. */
const edgeOf = (c: number) => ((c >> 3) % 7 === 0 && [1, 6].includes(c & 7)
  ? Array.from({ length: 8 }, (_, i) => (c & 56) + i)
  : Array.from({ length: 8 }, (_, i) => i * 8 + (c & 7)));
/** A C-square next to an empty corner: does it give the corner now or within two moves, or leave them a move on that edge? */
const cRisk = (p: Position, c: number) => {
  const corner = C_CORNER[c]!;
  const after = play(p, c);
  const opp = opponent(p.toMove);
  const now = legalMovesFor(after.cells, opp).includes(corner);
  const in2 = !now && after.toMove === opp && cornerForcingMoves(after, { inMoves: 2, corners: [corner] }).length > 0;
  return { now, in2, edge: legalMovesFor(after.cells, opp).some((r) => edgeOf(c).includes(r)) };
};
const riskyC = (p: Position, sq: number) => sq in C_CORNER && p.cells[C_CORNER[sq]!] === EMPTY;
const RINGS: Record<string, RingCheck> = {
  flips: { good: (p, sq, step) => lookMoves(step).some((m) => flipsFor(p.cells, p.toMove, m).includes(sq)), all: ['good'] },
  'legal-moves': { bad: (p, sq) => p.cells[sq] === EMPTY && !legal(p, sq) },
  'x-squares': { bad: (p, sq) => legal(p, sq) && [9, 14, 49, 54].includes(sq) },
  'threat-check': { bad: (p, sq) => legal(p, sq) && answerFor(p, { rule: 'gives-corner' }).squares.includes(sq), all: ['bad'] },
  mobility: { good: (p, sq) => legal(p, sq) && fewest(legalMoves(p), (m) => replies(p, m)).includes(sq), all: ['good'] },
  quiet: { good: (p, sq) => legal(p, sq) && quietest(p).includes(sq), bad: louder, all: ['good'] },
  'corner-in-2': { good: (p, sq) => cornerForcingMoves(p, { inMoves: 2 }).includes(sq), all: ['good'] },
  stability: { good: (p, sq) => p.cells[sq] !== EMPTY && stableDiscs(p.cells).has(sq), bad: (p, sq) => p.cells[sq] !== EMPTY && !stableDiscs(p.cells).has(sq), all: ['good'] },
  frontier: { good: (p, sq) => mine(p, sq) && !frontierDiscs(p.cells, p.toMove).includes(sq), bad: (p, sq) => frontierDiscs(p.cells, p.toMove).includes(sq), all: ['good', 'bad'] },
  pqm: { good: (p, sq) => legal(p, sq) && isPerfectlyQuiet(p, sq), bad: (p, sq) => legal(p, sq) && !isPerfectlyQuiet(p, sq), all: ['good'] },
  poison: { bad: (p, sq, step) => lookMoves(step).some((m) => poisonDiscs(p, m).includes(sq)), all: ['bad'] },
  // Good: the quietest move. Bad: a loud move on an edge (not a corner or C-square).
  edges: {
    good: (p, sq) => legal(p, sq) && quietest(p).includes(sq),
    bad: (p, sq) => louder(p, sq) && isEdge(sq) && !CORNERS.includes(sq) && !C_SQUARES.includes(sq),
    all: ['good', 'bad'],
  },
  wipeouts: { good: (p, sq) => legal(p, sq) && !wiped(p).includes(sq), bad: (p, sq) => wiped(p).includes(sq), all: ['good', 'bad'] },
  'opening-principles': { good: (p, sq) => (ideaMoves('opening-principles', p) ?? []).includes(sq), bad: (p, sq) => legal(p, sq) && isEdgeSq(sq) },
  // Bad: a C-square that gives the corner now or in two, or leaves them a move on that edge. Good: a C-square
  // that does none of those, or a move that is no C- or X-square next to an empty corner and gives no corner.
  // Green: a square the opponent could play after the red move (where they want to go); red: a legal move.
  defence: {
    good: (p, sq, step) => legal(p, sq) && (step.rings?.bad ?? []).every((b) => legalMoves(play(p, parseSquare(b))).includes(sq)),
    bad: (p, sq) => legal(p, sq),
  },
  // Red: a free move that can wait; green: a legal move.
  tempo: { good: (p, sq) => legal(p, sq), bad: (p, sq) => freeMoves(p).includes(sq) },
  'c-squares': {
    good: (p, sq) => {
      if (!legal(p, sq)) return false;
      if (riskyC(p, sq)) { const r = cRisk(p, sq); return !r.now && !r.in2 && !r.edge; }
      return !(sq in X_CORNER && p.cells[X_CORNER[sq]!] === EMPTY) && !givesNewCorner(p, sq);
    },
    bad: (p, sq) => legal(p, sq) && riskyC(p, sq) && Object.values(cRisk(p, sq)).some(Boolean),
  },
  // Good: the checklist's move. Bad: crossed out, or clearly louder (late: leaving clearly more replies) than its move.
  checklist: {
    good: (p, sq) => checklist(p).moves.includes(sq),
    bad: (p, sq) => {
      const c = checklist(p);
      if (!legal(p, sq) || c.moves.includes(sq)) return false;
      if (c.crossed.includes(sq)) return true;
      const f = (m: number) => (c.late ? replies(p, m) : openness(p, m));
      return f(sq) >= Math.min(...c.rest.map(f)) + 2;
    },
    all: ['good'],
  },
  regions: { good: (p, sq) => oddRegionMoves(p).includes(sq), bad: (p, sq) => legal(p, sq) && !oddRegionMoves(p).includes(sq), all: ['good', 'bad'] },
};

describe('lessons', () => {
  it('one per unit, in order', () => {
    expect(LESSONS.map((l) => l.id)).toEqual(UNITS.map((u) => u.id));
  });

  for (const lesson of [...LESSONS, ...READINGS]) {
    it(`${lesson.id}: every exercise has a board and a non-empty answer`, () => {
      for (const step of lesson.steps) {
        if (!step.try) continue;
        expect(step.board).toBeDefined();
        const legal = legalMoves(step.board!).map(squareName);
        const a = answerFor(step.board!, step.try);
        expect(a.squares.length > 0 || a.pass).toBe(true);
        if ('move' in step.try) expect(legal).toContain(step.try.move);
        // Answers given by playing a move must be legal moves.
        if (a.targets === 'legal' && !a.all) for (const sq of a.squares) expect(legal).toContain(squareName(sq));
      }
    });

    it(`${lesson.id}: a try accepts every move the unit’s idea points to`, () => {
      for (const step of lesson.steps) {
        if (!step.try || !step.board) continue;
        const idea = ideaMoves(lesson.id, step.board);
        const a = answerFor(step.board, step.try);
        if (!idea || a.all || a.targets !== 'legal') continue;
        for (const m of idea) expect(a.squares.map(squareName), `${lesson.id}: ${squareName(m)}`).toContain(squareName(m));
      }
    });

    it(`${lesson.id}: green and red rings say what they claim`, () => {
      const shown = (i: number) => lesson.steps.slice(0, i + 1).reverse().find((s) => s.board)?.board;
      lesson.steps.forEach((step, i) => {
        for (const colour of ['good', 'bad'] as const) {
          const ringed = (step.rings?.[colour] ?? []).map(parseSquare);
          if (!ringed.length) continue;
          const test = RINGS[lesson.id]?.[colour];
          expect(test, `${lesson.id}: say what ${colour} rings mean in RINGS`).toBeDefined();
          const board = shown(i)!;
          for (const sq of ringed) expect(test!(board, sq, step), `${lesson.id} step ${i}: ${colour} ${squareName(sq)}`).toBe(true);
          if (RINGS[lesson.id]!.all?.includes(colour)) {
            const every = [...Array(64).keys()].filter((sq) => test!(board, sq, step));
            expect(ringed.map(squareName).sort(), `${lesson.id} step ${i}: ring every ${colour} square`).toEqual(every.map(squareName).sort());
          }
        }
      });
    });

    it(`${lesson.id}: labels sit on legal moves and say what they claim, rings on real squares`, () => {
      const shown = (i: number) => lesson.steps.slice(0, i + 1).reverse().find((s) => s.board)?.board;
      lesson.steps.forEach((step, i) => {
        if (step.labels) {
          const board = shown(i)!;
          const legal = legalMoves(board).map(squareName);
          const fact = LABELS[lesson.id];
          expect(fact, `${lesson.id}: say what its labels mean in LABELS`).toBeDefined();
          for (const [sq, text] of Object.entries(step.labels)) {
            expect(legal, `${lesson.id} step ${i}`).toContain(sq);
            const actual = fact!(board, parseSquare(sq));
            if (lesson.id === 'corner-in-2') expect(actual.split('/'), `${lesson.id} step ${i} ${sq}`).toContain(text);
            else expect(actual, `${lesson.id} step ${i} ${sq}`).toBe(text);
          }
          // An example labels every move, so nothing on the board is left unexplained.
          expect(Object.keys(step.labels).sort(), `${lesson.id} step ${i}: label every move`).toEqual([...legal].sort());
        }
        for (const s of [...(step.rings?.good ?? []), ...(step.rings?.bad ?? []), ...(step.rings?.look ?? [])]) expect(s).toMatch(/^[a-h][1-8]$/);
      });
    });
  }

  it('compute the answers the explanations describe', () => {
    const answer = (id: string, n: number) => {
      const step = LESSONS.find((l) => l.id === id)!.steps[n]!;
      return answerFor(step.board!, step.try!).squares.map(squareName).sort();
    };
    expect(answer('flips', 3)).toEqual(['c4', 'd5', 'e5']);
    expect(answer('passing', 3)).toEqual(['c8']); // not a pass: there is a move
    expect(answer('corners', 0)).toEqual(['a1']);
    expect(answer('x-squares', 2)).not.toContain('g2');
    expect(answer('x-squares', 2)).not.toContain('b7');
    expect(answer('corners', 1)).toEqual(['h8']);
    expect(answer('threat-check', 2)).toEqual(['d1']);
    expect(answer('threat-check', 3)).toEqual(['c1', 'h2']);
    expect(answer('mobility', 2)).toEqual(['c5']);
    expect(answer('mobility', 3)).toEqual(['d6']);
    expect(answer('corner-in-2', 3)).toEqual(['h5']);
    expect(answer('quiet', 2)).toEqual(['c5', 'c6', 'e6']); // the open squares around d4 and d5
    expect(answer('quiet', 3)).toEqual(['e6']);
    expect(answer('edges', 3)).toEqual(['d7', 'f7', 'g4']);
    expect(answer('opening-principles', 2)).toEqual(['d3', 'e3']);
    expect(answer('regions', 2)).toEqual(['b2', 'd2', 'e2']); // the moves into the seven-square region
    expect(answer('regions', 3)).toEqual(['d8']);
    expect(answer('regions', 4)).toEqual(['a6']);
    expect(answer('counting', 1)).toEqual(['a8']);
    expect(answer('corner-in-3', 1)).toEqual(['a2']);
    expect(answer('pqm', 2)).toEqual(['f3']);
    expect(answer('wipeouts', 2)).toEqual(['c4', 'e4']); // the moves that let White wipe Black out
    expect(answer('opening-f5', 0)).toEqual(['d6', 'f6']);
    expect(answer('checklist', 4)).toEqual(['f6']);
    expect(answer('checklist', 5)).toEqual(['h4']);
  });
});

describe('readings', () => {
  const board = (id: string, n: number) => lessonById(id)!.steps[n]!.board!;
  it('defence: the square they wanted is the answer', () => {
    // After d7, White can play c3; Black takes it first.
    expect(legalMoves(play(board('defence', 1), parseSquare('d7'))).map(squareName)).toContain('c3');
    expect(answerFor(board('defence', 2), lessonById('defence')!.steps[2]!.try!).squares.map(squareName)).toEqual(['d8']);
    expect(legalMoves(play(board('defence', 2), parseSquare('g3'))).map(squareName)).toContain('d8');
  });

  it('tempo: the free corner waits, and is still yours after the best move and their reply', () => {
    const waits = (p: Position, free: string, best: string, reply: string) => {
      expect(freeMoves(p).map(squareName)).toEqual([free]);
      const after = play(p, parseSquare(best));
      expect(legalMoves(after).map(squareName)).not.toContain(free); // they can't take it
      expect(legalMoves(play(after, parseSquare(reply))).map(squareName)).toContain(free); // still yours
    };
    waits(board('tempo', 1), 'a8', 'h3', 'h4');
    waits(board('tempo', 2), 'h8', 'a5', 'g2');
  });

  it('every lens’s reading exists', () => {
    for (const l of LENSES) for (const id of l.reading ?? []) expect(lessonById(id), `${l.id}: ${id}`).toBeDefined();
  });

  it('every reading has a title, and no id is a unit’s', () => {
    for (const r of READINGS) {
      expect(r.title).toBeTruthy();
      expect(UNITS.map((u) => u.id)).not.toContain(r.id);
    }
  });
});
