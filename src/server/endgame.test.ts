import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { legalMoves, play } from '../core/board.ts';
import { exactValue } from '../core/endgame.ts';
import { fromEngineBoard, parseSquare } from '../core/notation.ts';
import type { ValuesFn } from './coach.ts';
import { openProgress } from './progressNode.ts';
import { endgameDepth, endgameLevel, planSession, recordEndgame, recordEndgameTaught, withOneEmpty, type Bank, type Endgames } from './session.ts';
import { answerPosition } from './trace.ts';

// The counting lesson's board (src/core/lessons.ts): Black to move, a8 wins 33–31 and b8 loses 31–33.
const TWO = 'OXXXXXXXOOOOOOXXOXXOXXXXOXXOOXXXOXOOXOXXOOOXXXXXOOOOOOOO--XXXXXO X';
// Black to move, a1 b1 a2 b2 left (from the drill): b1 14, a2 30, b2 36.
const FOUR = '--OXXOOX--OXXOOXOOXOXXOXOOXXXXOXOOOXXOOXOOXOXXOXOXOXXXXXXXXXXXXX X';
// A board with `e` empty squares; `i` tells them apart (answers are kept per board).
const eg = (e: number, i: number) => `${'O'.repeat(i)}${'X'.repeat(64 - e - i)}${'-'.repeat(e)} X`;
const flat: ValuesFn = async (board) => new Map(legalMoves(fromEngineBoard(board)).map((m) => [m, 0]));
const day = (d: string, h = 10) => new Date(`2026-12-${d}T${String(h).padStart(2, '0')}:00:00Z`);

describe('endgame ladder and counting', () => {
  const dirs: string[] = [];
  const open = () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'endgame-'));
    dirs.push(dir);
    return openProgress(path.join(dir, 'progress.db'));
  };
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

  const endgames = (): Endgames => withOneEmpty({
    // A second position at 4 squares, so the block has an item once the lesson's example is taken out.
    positions: [{ board: TWO, values: { a8: 2, b8: -2 }, empties: 2 }, { board: FOUR, values: { b1: 14, a2: 30, b2: 36 }, empties: 4 }, { board: eg(4, 1), values: { h8: 0 }, empties: 4 }],
    bandRatings: [1000, 1400, 1700, 1950, 2200], bandLoss: Array.from({ length: 15 }, (_, e) => (e < 2 ? [null, null, null, null, null] : [4, 3, 2, 1, 0.5])),
  });

  it('derives one-square positions from two-square ones, valued exactly', () => {
    const ones = endgames().positions.filter((p) => p.empties === 1);
    expect(ones).toHaveLength(2); // after a8 White takes b8, after b8 White takes a8
    for (const p of ones) {
      const pos = fromEngineBoard(p.board);
      for (const [m, v] of Object.entries(p.values)) expect(-exactValue(play(pos, parseSquare(m)))).toBe(v);
    }
  });

  it('starts at one square with its counting lesson, once, on an example kept out of the items', () => {
    const p = open();
    const bank: Bank = { available: true, hasBooks: false, diagrams: [], boards: [], puzzles: [], endgames: endgames() };
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-07', game: false }));
    expect(endgameDepth(p)).toBe(1);
    const plan = planSession(bank, p, day('07'));
    expect(plan.endgame.empties).toBe(1);
    expect(plan.endgame.lesson).toMatchObject({ depth: 1 });
    expect(plan.endgame.positions.map((x) => x.board)).not.toContain(plan.endgame.lesson!.board);
    expect(plan.endgame.positions.every((x) => x.empties === 1)).toBe(true);
    recordEndgameTaught(p, 1);
    expect(planSession(bank, p, day('07')).endgame.lesson).toBeNull();
    recordEndgameTaught(p, 0); // never goes back
    expect(planSession(bank, p, day('07')).endgame.lesson).toBeNull();
    // At 4 squares, the shortcut's lesson.
    p.setSetting('endgame-depth', '4');
    expect(planSession(bank, p, day('07')).endgame.lesson).toEqual({ depth: 4, board: FOUR });
  });

  it('moves up a square after 8 of the last 10 right, the move and the count, and down below half', () => {
    const p = open();
    const answer = (e: number, i: number, right: boolean, at: Date, counted: boolean | null = right) =>
      p.recordJudgment({ board: eg(e, i), move: 'h8', loss: right ? 0 : 2, ms: 9000, endgame: true, counted }, at);
    // 7 right, then 2 best moves counted wrong, which aren't right; 9 answers aren't enough to read yet.
    for (let i = 0; i < 7; i++) answer(1, i, true, day('07'));
    for (let i = 7; i < 9; i++) answer(1, i, true, day('07'), false);
    expect(recordEndgame(p, 7, 9, 60_000, day('07', 11))).toBe(1);
    // One more right: 8 of the last 10.
    answer(1, 9, true, day('08'));
    expect(recordEndgame(p, 1, 1, 60_000, day('08', 11))).toBe(2);
    expect(p.getSetting('endgame-depth-since')).toBe(day('08', 11).toISOString());
    // At 2: 2 of 6 right is below half, back to 1.
    for (let i = 0; i < 6; i++) answer(2, i, i < 2, day('09'));
    expect(recordEndgame(p, 2, 6, 60_000, day('09', 11))).toBe(1);
    // Back at 1, the answers from before count only from now: 3 more right isn't 10 yet.
    for (let i = 10; i < 13; i++) answer(1, i, true, day('10'));
    expect(recordEndgame(p, 3, 3, 60_000, day('10', 11))).toBe(1);
    // Never below one square.
    for (let i = 13; i < 20; i++) answer(1, i, false, day('11'));
    expect(recordEndgame(p, 0, 7, 60_000, day('11', 11))).toBe(1);
  });

  it('records whether the count after your move was right, with no middlegame trace or comparison', async () => {
    const p = open();
    const position = { board: FOUR, values: { b1: 14, a2: 30, b2: 36 } };
    // a2 loses 3 discs; after it Black finishes 32 + 30 / 2 = 47.
    const a = await answerPosition(p, position, 'a2', null, 20_000, flat, day('07'), { endgame: true, count: 47 });
    expect(a).toMatchObject({ loss: 6, trace: null, compare: null, card: false });
    const b = { board: TWO, values: { a8: 2, b8: -2 } };
    await answerPosition(p, b, 'a8', null, 20_000, flat, day('07'), { endgame: true, count: 32 }); // 33 is right
    expect(p.endgameAnswers().map((x) => [x.empties, x.loss, x.counted])).toEqual([[4, 6, true], [2, 0, false]]);
  });

  it('reads the endgame level only at depths the bands have data for', () => {
    const e = endgames();
    const ones = Array.from({ length: 20 }, () => ({ loss: 0, empties: 1 }));
    expect(endgameLevel(e, ones, 1)).toBeNull();
    const twos = Array.from({ length: 20 }, () => ({ loss: 2.5, empties: 2 }));
    expect(endgameLevel(e, [...ones, ...twos], 1)).toMatchObject({ loss: 2.5, wof: 1550 });
  });
});
