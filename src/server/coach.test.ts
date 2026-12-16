import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BLACK, WHITE, legalMoves, type Position } from '../core/board.ts';
import { CORNERS } from '../core/tactics.ts';
import { TEST_BOARDS } from '../core/test-boards.ts';
import { fromEngineBoard, parseSquare, parseTranscript, squareName, toEngineBoard } from '../core/notation.ts';
import { botMove, checkMove, gameItem, readGame, reviewGame, targets, updateStrength, type ValuesFn } from './coach.ts';
import { openProgress } from './progressNode.ts';
import { discShares, planSession, unitStates, withGameItems, type Bank, type Puzzle, type UnitState } from './session.ts';

const lessonBoard = (id: string): Position => TEST_BOARDS[id]!;
/** Swaps the colours, so the same shape can be seen from the other side. */
const swapped = (pos: Position): Position => ({
  cells: pos.cells.map((c) => (c === BLACK ? WHITE : c === WHITE ? BLACK : c)),
  toMove: pos.toMove === BLACK ? WHITE : BLACK,
});
/** A stand-in engine: corners are worth a lot, everything else the same. */
const cornerLover: ValuesFn = async (board) => {
  const pos = fromEngineBoard(board);
  return new Map(legalMoves(pos).map((m) => [m, CORNERS.includes(m) ? 10 : -10]));
};
const flat: ValuesFn = async (board) => new Map(legalMoves(fromEngineBoard(board)).map((m) => [m, 0]));

// A board with `e` empty squares (none playable, so no counting lesson's example among them); `i` tells them apart.
const egBoard = (e: number, i: number) => `${'O'.repeat(i)}${'X'.repeat(64 - e - i)}${'-'.repeat(e)} X`;
// A few endgames at the ladder's first depth, as a real bank has (the planner only gives the endgame time when it can fill it).
const someEndgames = { positions: [1, 2, 3].flatMap((e) => Array.from({ length: 6 }, (_, i) => ({ board: egBoard(e, i), values: { c4: 0 }, empties: e }))), bandRatings: [1000, 1400, 1700, 1950, 2200], bandLoss: [] };

describe('coach', () => {
  const dirs: string[] = [];
  const open = () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'coach-'));
    dirs.push(dir);
    return openProgress(path.join(dir, 'progress.db'));
  };
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

  it('sets up a test: the bot plays the move that leaves you a corner', async () => {
    // The threat-check lesson with colours swapped: White's a2 would let Black take a1.
    const pos = swapped(lessonBoard('threat-check'));
    expect(pos.toMove).toBe(WHITE);
    const st = { ply: 20, strength: 2, lastSetupPly: -99, setups: [] };
    const r = await botMove(pos, st, [{ unit: 'corners', weight: 1 }], (b, l) => (l === 8 ? flat(b, l) : cornerLover(b, l)), () => 0);
    expect(r).toEqual({ move: parseSquare('a2'), setup: 'corners' });
    // Not straight after another set-up, and not with nothing to test.
    expect((await botMove(pos, { ...st, lastSetupPly: 18 }, [{ unit: 'corners', weight: 1 }], cornerLover, () => 0)).setup).toBeNull();
    expect((await botMove(pos, st, [], cornerLover, () => 0)).setup).toBeNull();
  });

  it('judges your move only against active units', async () => {
    const pos = lessonBoard('corners');
    const notA1 = legalMoves(pos).find((m) => !CORNERS.includes(m))!;
    expect((await checkMove(pos, notA1, ['corners'], 20, cornerLover)).judgement.verdict).toBe('miss');
    expect((await checkMove(pos, notA1, [], 20, cornerLover)).judgement.verdict).toBe('none');
    const hit = await checkMove(pos, parseSquare('a1'), ['corners'], 20, cornerLover);
    expect(hit.judgement).toMatchObject({ verdict: 'hit', unit: 'corners', title: 'Corners', answer: ['a1'] });
  });

  it('turns a miss into a review card that is due at once and does not count towards mastery', async () => {
    const p = open();
    const pos = lessonBoard('corners');
    const notA1 = legalMoves(pos).find((m) => !CORNERS.includes(m))!;
    const { opp } = await checkMove(pos, notA1, ['corners'], 20, cornerLover);
    const now = new Date('2026-12-07T10:00:00Z');
    const item = gameItem(pos, opp!, notA1, now);
    expect(item).toMatchObject({ unit: 'corners', answer: ['a1'], board: toEngineBoard(pos), ref: 'your coached game of 7 Dec' });
    expect(item.prompt).not.toMatch(/corner/i); // the review doesn't say which idea it's about
    expect(item.note).toContain(`you played ${squareName(notA1)}`);
    p.addGameItem(item, now);
    p.addGameItem(item, now); // the same position twice: one card
    const practice: Puzzle = { ...item, id: 'gen:corners:x', ref: 'Practice' };
    const bank: Bank = { available: true, hasBooks: false, diagrams: [], boards: [], puzzles: [practice] };
    const plan = planSession(withGameItems(bank, p), p, now);
    expect(plan.review.map((x) => x.id)).toEqual([item.id]);
    p.recordAttempt({ itemId: item.id, correct: true, ms: 4000, answer: 'a1' }, now);
    const corners = unitStates(withGameItems(bank, p), p).find((u) => u.id === 'corners')!;
    expect(corners.supply).toBe(1);
    expect(corners.tried).toBe(0);
  });

  it('activates a unit in games once it is taught and practised, and tracks the record', () => {
    const p = open();
    const items = (unit: string) => Array.from({ length: 6 }, (_, i): Puzzle => ({
      id: `gen:${unit}:${i}`, ref: 'Practice', board: toEngineBoard(lessonBoard('corners')), task: 't', prompt: '', answer: ['a1'],
      concepts: ['corners'], level: 'L1', input: 'one', unit,
    }));
    const bank: Bank = { available: true, hasBooks: false, diagrams: [], boards: [], puzzles: ['flips', 'passing', 'legal-moves', 'corners'].flatMap(items), endgames: someEndgames };
    for (const u of ['flips', 'passing', 'legal-moves']) p.markMastered(u);
    const corners = () => unitStates(bank, p).find((u) => u.id === 'corners')!;
    expect(unitStates(bank, p).find((u) => u.id === 'flips')!.games).toBeNull(); // no game check for the rules
    expect(corners().games!.active).toBe(false); // current, lesson unread
    p.completeLesson('corners');
    for (let i = 0; i < 3; i++) p.recordAttempt({ itemId: `gen:corners:${i}`, correct: true, ms: 3000, answer: 'a1' });
    expect(corners().games!.active).toBe(false); // three tries isn't enough practice yet
    p.recordAttempt({ itemId: 'gen:corners:3', correct: true, ms: 3000, answer: 'a1' });
    expect(corners().games!.active).toBe(true);
    p.recordCheck({ gameId: 'g1', ply: 30, unit: 'corners', verdict: 'miss', board: 'b', move: 'e2' });
    p.recordCheck({ gameId: 'g1', ply: 30, unit: 'corners', verdict: 'hit', board: 'b', move: 'a1' }); // same ply: a retry, ignored
    p.recordCheck({ gameId: 'g1', ply: 42, unit: 'corners', verdict: 'hit', board: 'b', move: 'h8' });
    expect(corners().games).toMatchObject({ hits: 1, misses: 1, recent: { right: 1, of: 2 } });
    const t = targets(unitStates(bank, p));
    expect(t).toEqual([{ unit: 'corners', weight: 3 * (1 + 2 * 0.5) }]); // current unit, missing half
  });

  it('reviews a game: the biggest mistake, explained, and a card only for an idea you’ve been taught', async () => {
    // Black plays f5, c3, c4. The stand-in engine says c3 lost 10 discs and every other move was fine.
    const moves = 'f5d6c3d3c4f4';
    const before = toEngineBoard(parseTranscript(moves).positions[2]!);
    const fake: ValuesFn = async (board) => new Map(legalMoves(fromEngineBoard(board)).map((m) => [m, board === before && m === parseSquare('c3') ? -10 : 0]));
    const r = await reviewGame(moves, BLACK, [], fake);
    expect(r.avgLoss).toBe(3.3); // 10 discs over three decisions
    expect(r.mistakes).toHaveLength(1);
    expect(r.mistakes[0]).toMatchObject({ ply: 2, move: 'c3', loss: 10, idea: null, card: false });
    // Early in the game the opening check names it; once that unit is being learned, it becomes a card.
    const learning = { id: 'opening-f5', title: 'Your opening: f5 and the three replies', status: 'current' } as UnitState;
    const r2 = await reviewGame(moves, BLACK, [learning], fake);
    expect(r2.mistakes[0]!.idea).toMatchObject({ unit: 'opening-f5', status: 'learning', unitNo: 10 });
    expect(r2.mistakes[0]!.text[0]).toContain('main line');
    expect(r2.items.map((i) => [i.unit, i.board])).toEqual([['opening-f5', before]]);
    // Small slips aren't mistakes.
    expect((await reviewGame(moves, BLACK, [], flat)).mistakes).toEqual([]);
    // Every mistake is traced (B8). Here the stand-in engine's level 1 sees the loss: judgment, so no card.
    expect(r.mistakes[0]!.trace).toEqual({ kind: 'judgment', idea: null, reliable: false });
    expect(r.traced).toEqual([{ ply: 2, kind: 'judgment', idea: null, loss: 10 }]);
    // When only reading shows it (level 1 doesn't), the review cap makes it a card even outside your units.
    const reading: ValuesFn = async (board, level) => (level === 1 ? new Map(legalMoves(fromEngineBoard(board)).map((m) => [m, 0])) : fake(board, level));
    const r3 = await reviewGame(moves, BLACK, [], reading);
    expect(r3.mistakes[0]).toMatchObject({ card: true, trace: { kind: 'reading' } });
    expect(r3.items.map((i) => [i.id.slice(0, 9), i.ref.startsWith('your game')])).toEqual([['game:pos-', true]]);
  });

  it('reads a game pasted from FlipSight: the score, finished or stopped early', () => {
    const stopped = readGame('F5D6C3D3C4F4F6F3E6E7', 'black');
    expect(stopped).toMatchObject({ moves: 'f5d6c3d3c4f4f6f3e6e7', over: false, plies: 10 });
    expect(stopped.mine + stopped.theirs).toBe(14); // the discs on the board when it stopped
    expect(readGame('f5 d6 c3', 'white').moves).toBe('f5d6c3');
    expect(() => readGame('F5A1', 'black')).toThrow();
  });

  it('makes three sessions in seven a coached game, once the rules are done', () => {
    const p = open();
    const items = (unit: string) => Array.from({ length: 6 }, (_, i): Puzzle => ({
      id: `gen:${unit}:${i}`, ref: 'Practice', board: toEngineBoard(lessonBoard('corners')), task: 't', prompt: '', answer: ['a1'],
      concepts: ['corners'], level: 'L1', input: 'one', unit,
    }));
    const bank: Bank = { available: true, hasBooks: false, diagrams: [], boards: [], puzzles: ['flips', 'passing', 'legal-moves', 'corners', 'x-squares'].flatMap(items), endgames: someEndgames };
    const day = (d: number, hour = 10) => new Date(Date.UTC(2026, 11, d, hour));
    const plan = (d: number) => planSession(bank, p, day(d));
    const played = (d: number, hour = 11) => p.recordGame({ id: `g${d}`, color: 'black', strength: 2, moves: 'f5', mine: 30, theirs: 34 }, day(d, hour));
    const learned = (d: number) => p.recordDrill('flips', 5, 6, 60000, day(d, 11)); // a session without a game
    /** Plans day `d`, checks whether it's a game day, then trains: a game, or a learning session. */
    const session = (d: number, game: boolean) => {
      expect(plan(d).game, `day ${d}`).toBe(game);
      if (game) played(d);
      else learned(d);
    };

    expect(plan(1).placement).not.toBeNull(); // first visit: the placement check comes first
    expect(plan(1).game).toBe(false);
    p.setSetting('placement', 'done');
    expect(plan(2).game).toBe(false); // the rules units still to learn
    for (const u of ['flips', 'passing', 'legal-moves']) p.markMastered(u, day(2));
    expect(plan(3).game).toBe(true); // the rules done: a plain game, where finding your own moves is the practice
    p.completeLesson('corners', day(2)); // dated: undated, it lands on today, which can fall on the test's days off
    for (let i = 0; i < 4; i++) p.recordAttempt({ itemId: `gen:corners:${i}`, correct: true, ms: 3000, answer: 'a1' }, day(2));

    const today = plan(7);
    expect(today.game).toBe(true);
    expect(today).toMatchObject({ fresh: [], lesson: null, endgame: { boards: [] } });
    expect(today.minutes).toMatchObject({ warmup: 2, new: 0, endgame: 0, game: 18 - today.minutes.review });
    played(7);
    expect(plan(7).game).toBe(true); // kept for the day once decided
    // Training every day: three games in seven sessions.
    session(8, false); // right after a game
    session(9, true);
    session(10, false);
    session(11, true);
    session(12, false);
    session(13, false); // three of the last six were games
    session(14, true);
    // Two days off don't make the next session a game: the last session was one.
    session(17, false);
    session(18, true);
    session(19, false);
    session(20, true); // the third in seven sessions (14, 18, 20)
    session(21, false);
    session(22, false);
    played(23, 9); // a game on the Coached game tab before the day's first plan
    expect(plan(23).game).toBe(false);
    const normal = plan(23);
    expect(normal.fresh.length).toBeGreaterThan(0);
    // The endgame's share of the flexible minutes (B9), read off the curves.
    expect(normal.minutes.game).toBe(0);
    expect(normal.minutes.new + normal.minutes.endgame).toBe(18 - normal.minutes.review);
    expect(normal.minutes.endgame).toBe(Math.round((18 - normal.minutes.review) * discShares(bank, p, day(23)).endgame));
  });

  it('adapts the bot after each game', () => {
    const p = open();
    expect(updateStrength(p, 40, 24)).toEqual({ strength: 3, previous: 2 }); // won by 16
    expect(updateStrength(p, 30, 34)).toEqual({ strength: 3, previous: 3 }); // close
    expect(updateStrength(p, 10, 54)).toEqual({ strength: 2, previous: 3 }); // lost by 44
    expect(p.recordGame({ id: 'g', color: 'black', strength: 2, moves: 'f5', mine: 33, theirs: 31 })).toBe(true);
    expect(p.recordGame({ id: 'g', color: 'black', strength: 2, moves: 'f5', mine: 33, theirs: 31 })).toBe(false);
  });

  it('lists reviewed games oldest first, with their checks, for the trend', () => {
    const p = open();
    const at = (d: number) => new Date(Date.UTC(2026, 11, d, 18));
    p.recordGame({ id: 'late', color: 'white', strength: 3, moves: 'f5', mine: 40, theirs: 24 }, at(5));
    p.recordGame({ id: 'early', color: 'black', strength: 2, moves: 'f5', mine: 20, theirs: 44 }, at(2));
    p.recordGame({ id: 'unreviewed', color: 'black', strength: 2, moves: 'f5', mine: 30, theirs: 34 }, at(3));
    p.recordGame({ id: 'no-loss', color: 'black', strength: 2, moves: 'f5', mine: 30, theirs: 34 }, at(4));
    p.saveReview('late', 2.5, []);
    p.saveReview('early', 6.1, []);
    p.saveReview('no-loss', null, []);
    p.recordCheck({ gameId: 'early', ply: 20, unit: 'corners', verdict: 'hit', board: 'b', move: 'a1' });
    p.recordCheck({ gameId: 'early', ply: 30, unit: 'x-squares', verdict: 'miss', board: 'b', move: 'b2' });
    p.recordCheck({ gameId: 'early', ply: 40, unit: 'corners', verdict: 'hit', board: 'b', move: 'h8' });
    expect(p.gameHistory()).toEqual([
      { id: 'early', date: '2026-12-02', avgLoss: 6.1, mine: 20, theirs: 44, strength: 2, spotted: 2, missed: 1 },
      { id: 'late', date: '2026-12-05', avgLoss: 2.5, mine: 40, theirs: 24, strength: 3, spotted: 0, missed: 0 },
    ]);
  });
});
