import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initialPosition, legalMoves, play, type Position } from '../core/board.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../core/notation.ts';
import { diagonalOnly, diagonalShare } from '../core/vision.ts';
import { openProgress } from './progressNode.ts';
import { planSession, type Bank, type Puzzle } from './session.ts';
import { boardVisionFocus, diagonalRich, visionAnswers } from './vision.ts';

let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

/** Positions from random games, each with a few moves that flip only along diagonals and a few that don't. */
function positions(n: number): Position[] {
  const out: Position[] = [];
  for (let g = 0; out.length < n && g < 2000; g++) {
    let pos = initialPosition();
    for (let k = 0; k < 10 + (g % 12); k++) { const ms = legalMoves(pos); if (!ms.length) break; pos = play(pos, ms[Math.floor(rnd() * ms.length)]!); }
    const ms = legalMoves(pos);
    const diag = ms.filter((s) => diagonalOnly(pos.cells, pos.toMove, s)).length;
    if (diag >= 1 && ms.length - diag >= 2) out.push(pos);
  }
  return out;
}

const everyMove = (pos: Position, i: number): Puzzle => ({
  id: `gen:legal-moves:${i}`, ref: 'Practice', board: toEngineBoard(pos), concepts: [], level: 'L0', unit: 'legal-moves',
  task: 'all-legal', prompt: 'Click every legal move.', answer: legalMoves(pos).map(squareName), input: 'set', targets: 'empty',
});
/** An answer that finds every move except those flipping only along diagonals. */
const noDiagonals = (pos: Position) => legalMoves(pos).filter((s) => !diagonalOnly(pos.cells, pos.toMove, s)).map(squareName);

describe('board vision across sessions', () => {
  const dirs: string[] = [];
  const open = () => { const d = mkdtempSync(path.join(tmpdir(), 'vision-')); dirs.push(d); return openProgress(path.join(d, 'p.db')); };
  afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

  it('reads your answers from the unit’s questions and the warm-up, newest first', () => {
    const p = open();
    const ps = positions(3);
    const puzzles = ps.map(everyMove);
    const bank: Bank = { available: true, hasBooks: false, diagrams: [], boards: [], puzzles };
    p.recordAttempt({ itemId: puzzles[0]!.id, correct: false, ms: 9000, answer: noDiagonals(ps[0]!).join(' ') }, new Date('2026-12-10T10:00:00Z'));
    p.recordVision(puzzles[1]!.board, noDiagonals(ps[1]!), new Date('2026-12-11T10:00:00Z'));
    p.recordAttempt({ itemId: 'gen:flips:x', correct: true, ms: 3000, answer: 'd4' }, new Date('2026-12-11T11:00:00Z')); // not one of them
    const a = visionAnswers(bank, p);
    expect(a.map((x) => x.board)).toEqual([puzzles[1]!.board, puzzles[0]!.board]);
    expect(a[1]!.picked).toEqual(noDiagonals(ps[0]!));
  });

  it('names diagonals as the focus while you miss them, and lifts it once you find them', () => {
    const p = open();
    const ps = positions(10);
    const bank: Bank = { available: true, hasBooks: false, diagrams: [], boards: [], puzzles: [] };
    ps.forEach((pos, i) => p.recordVision(toEngineBoard(pos), noDiagonals(pos), new Date(Date.UTC(2026, 11, 10, 10, i))));
    expect(boardVisionFocus(bank, p).map((f) => f.kind)).toEqual(['diagonals']);
    ps.forEach((pos, i) => p.recordVision(toEngineBoard(pos), legalMoves(pos).map(squareName), new Date(Date.UTC(2026, 11, 11, 10, i))));
    expect(boardVisionFocus(bank, p)).toEqual([]);
  });

  it('keeps the half richest in diagonal moves', () => {
    const boards = positions(10).map(toEngineBoard);
    const rich = diagonalRich(boards, (b) => b, 3);
    expect(rich.length).toBeGreaterThanOrEqual(5);
    const least = Math.min(...rich.map((b) => diagonalShare(fromEngineBoard(b))));
    expect(boards.filter((b) => !rich.includes(b)).every((b) => diagonalShare(fromEngineBoard(b)) <= least)).toBe(true);
    expect(diagonalRich(boards.slice(0, 2), (b) => b, 3)).toEqual(boards.slice(0, 2));
  });

  it('steers the unit’s new questions and the warm-up towards diagonal moves while they’re the focus', () => {
    const p = open();
    const ps = positions(40);
    const puzzles = ps.slice(0, 30).map(everyMove);
    const boards = ps.slice(10).map(toEngineBoard);
    const bank: Bank = { available: true, hasBooks: false, diagrams: [], boards, puzzles };
    for (const u of ['flips', 'passing']) p.markMastered(u);
    p.completeLesson('legal-moves');
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-12', game: false }));
    ps.slice(30).forEach((pos, i) => p.recordVision(toEngineBoard(pos), noDiagonals(pos), new Date(Date.UTC(2026, 11, 11, 10, i))));
    const plan = planSession(bank, p, new Date('2026-12-12T10:00:00Z'));
    expect(plan.vision.map((f) => f.kind)).toEqual(['diagonals']);
    const unseen = puzzles.filter((x) => !p.seen().has(x.id));
    const rich = new Set(diagonalRich(unseen, (x) => x.board, plan.fresh.length).map((x) => x.id));
    const fresh = plan.fresh.filter((x) => x.unit === 'legal-moves');
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh.every((x) => rich.has(x.id))).toBe(true);

    // Once the rules are done, the warm-up's "click every legal move" boards too.
    p.markMastered('legal-moves');
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-13', game: false }));
    const warm = planSession(bank, p, new Date('2026-12-13T10:00:00Z')).warmup.filter((d) => d.kind === 'legal-moves');
    expect(warm.length).toBe(2);
    const share = (b: string) => diagonalShare(fromEngineBoard(b));
    const median = [...boards.map(share)].sort((a, b) => a - b)[Math.floor(boards.length / 2)]!;
    expect(warm.every((d) => share(d.board) >= median * 0.9)).toBe(true);
  });
});
