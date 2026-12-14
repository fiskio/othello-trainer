import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import { grade } from './progress.ts';
import { openProgress } from './progressNode.ts';
import { STAGES, stageOf } from './stages.ts';
import { progressStats } from './stats.ts';
import { wofFromLoss } from '../core/judgment.ts';
import { allocate, checkMastery, discShares, endgameLevel, finishPlacement, judgmentOpen, pickTrials, planSession, progressReport, ramp, recordAnswer, unitStates, type Bank, type Puzzle } from './session.ts';

describe('progress', () => {
  const dirs: string[] = [];
  const open = () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'progress-'));
    dirs.push(dir);
    return openProgress(path.join(dir, 'progress.db'));
  };
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

  it('grades by correctness and speed', () => {
    expect(grade(false, 1000, 8000)).toBe(Rating.Again);
    expect(grade(true, 5000, 8000)).toBe(Rating.Easy);
    expect(grade(true, 20000, 8000)).toBe(Rating.Good);
    expect(grade(true, 60000, 8000)).toBe(Rating.Hard);
  });

  it('schedules a wrong answer sooner than a right one', () => {
    const p = open();
    const now = new Date('2026-12-07T10:00:00Z');
    const wrong = p.recordAttempt({ itemId: 'a', correct: false, ms: 9000, answer: 'c4' }, now);
    const right = p.recordAttempt({ itemId: 'b', correct: true, ms: 9000, answer: 'c4' }, now);
    expect(new Date(wrong.due!) < new Date(right.due!)).toBe(true);
    expect(p.seen()).toEqual(new Set(['a', 'b']));
    expect(p.lastWrong()).toEqual(new Set(['a']));
    expect(p.due(new Date('2026-12-08T10:00:00Z'))).toContain('a');
  });

  it('remembers lessons, drills and settings', () => {
    const p = open();
    p.completeLesson('l1-corners');
    expect(p.lessonsDone().has('l1-corners')).toBe(true);
    expect(p.drillAccuracy('legal-moves')).toBeNull();
    p.recordDrill('legal-moves', 8, 10, 30000);
    expect(p.drillAccuracy('legal-moves')).toBe(0.8);
    p.setSetting('endgame-empties', '6');
    expect(p.getSetting('endgame-empties')).toBe('6');
  });

  const puzzle = (id: string, unit?: string): Puzzle => ({
    id, ref: id, board: '---------------------------OX------XO--------------------------- X', task: 'best-move', prompt: '',
    answer: ['f5'], concepts: ['rules'], level: 'L0', input: 'one', unit,
  });
  // A board with `e` empty squares (none playable, so no counting lesson's example among them); `i` tells them apart.
  const egBoard = (e: number, i: number) => `${'O'.repeat(i)}${'X'.repeat(64 - e - i)}${'-'.repeat(e)} X`;
  // A few endgames at the ladder's first depth, as a real bank has (the planner only gives the endgame time when it can fill it).
  const someEndgames = { positions: [1, 2, 3].flatMap((e) => Array.from({ length: 6 }, (_, i) => ({ board: egBoard(e, i), values: { c4: 0 }, empties: e }))), bandRatings: [1000, 1400, 1700, 1950, 2200], bandLoss: [] };
  const bankOf = (puzzles: Puzzle[]): Bank => ({ available: true, hasBooks: false, diagrams: [], boards: [], puzzles, endgames: someEndgames });
  const day = (d: string) => new Date(`2026-12-${d}T10:00:00Z`);

  it('reviews a unit, not each question: one card a unit, shown as a fresh position, from the day after it is mastered', () => {
    const p = open();
    const corners = Array.from({ length: 20 }, (_, i) => puzzle(`c${i}`, 'corners'));
    const bank = bankOf([...corners, puzzle('o0', 'opening-f5'), puzzle('o1', 'opening-f5'), puzzle('b0'),
      puzzle('x0', 'x-squares'), puzzle('x1', 'x-squares'), puzzle('x2', 'x-squares')]);
    for (const u of ['flips', 'passing', 'legal-moves']) p.markMastered(u);
    p.markMastered('corners', day('06'));
    // Practice: a unit's questions make no card; an opening and a book puzzle outside the curriculum keep their own.
    for (const id of ['c0', 'o0', 'b0']) recordAnswer(bank, p, { itemId: id, correct: false, ms: 3000, answer: 'a1' }, day('07'));
    expect(p.cardIds()).toEqual(new Set(['o0', 'b0']));
    // A card of a unit's question from before reviews were per unit is never served.
    p.recordAttempt({ itemId: 'x0', correct: false, ms: 3000, answer: 'a1' }, day('07'));

    const plan = planSession(bank, p, day('08'));
    const shown = (pl: typeof plan, card: string) => pl.review.find((r) => (r.reviewOf ?? r.id) === card);
    const c = shown(plan, 'unit:corners')!;
    expect(c).toMatchObject({ unit: 'corners', reviewOf: 'unit:corners' });
    expect(c.id).not.toBe('c0'); // one never answered first
    expect(plan.fresh.map((f) => f.id)).not.toContain(c.id); // not also in New
    expect(shown(plan, 'o0')).toMatchObject({ id: 'o0' }); // openings: memory is the point
    expect(shown(plan, 'o0')!.reviewOf).toBeUndefined();
    expect(shown(plan, 'b0')!.reviewOf).toBeUndefined();
    expect(plan.review.map((r) => r.reviewOf ?? r.id).sort()).toEqual(['b0', 'o0', 'unit:corners']); // no x0, no unit:flips (no questions)

    // The answer goes to the unit's card; the stand-in gets no card of its own.
    recordAnswer(bank, p, { itemId: c.id, correct: true, ms: 3000, answer: 'a1', cardId: 'unit:corners' }, day('08'));
    expect(p.due(day('08'), -1)).not.toContain('unit:corners');
    expect(p.cardIds().has(c.id)).toBe(false);
    expect(p.seen().has(c.id)).toBe(true); // so it won't come up in New either

    // A unit with nothing to show (x0 has its old card, x1 and x2 were answered yesterday) is skipped until two
    // weeks have rested them.
    p.markMastered('x-squares', day('07'));
    for (const id of ['x1', 'x2']) recordAnswer(bank, p, { itemId: id, correct: true, ms: 3000, answer: 'a1' }, day('08'));
    expect(shown(planSession(bank, p, day('09')), 'unit:x-squares')).toBeUndefined();
    expect(shown(planSession(bank, p, new Date('2026-12-23T10:00:00Z')), 'unit:x-squares')).toMatchObject({ unit: 'x-squares', reviewOf: 'unit:x-squares' });
  });

  it('serves a unit’s new questions from easy to harder', () => {
    // Difficulty here is the number of choices: q1 has 1, q20 has 20.
    const qs = Array.from({ length: 20 }, (_, i) => ({ ...puzzle(`q${i + 1}`, 'corners'), input: 'choice' as const, choices: Array.from({ length: i + 1 }, (_, k) => `c${k}`) }));
    const shuffled = [...qs].reverse();
    expect(ramp(shuffled, 0, 3).map((q) => q.id)).toEqual(['q1', 'q3', 'q5']); // a fresh unit: the easiest first, then up
    expect(ramp(shuffled, 10, 1).map((q) => q.id)).toEqual(['q11']); // halfway through the ramp
    expect(ramp(shuffled, 40, 1).map((q) => q.id)).toEqual(['q16']); // capped at the 80th percentile
  });

  it('reports the streak and reviews due', () => {
    const p = open();
    const bank = bankOf([puzzle('a', 'flips'), puzzle('b', 'flips'), puzzle('o', 'opening-f5')]);
    recordAnswer(bank, p, { itemId: 'a', correct: true, ms: 3000, answer: 'f5' }, day('05'));
    recordAnswer(bank, p, { itemId: 'b', correct: false, ms: 3000, answer: 'd3' }, day('06'));
    const r = progressReport(bank, p, day('07'));
    expect(r.streak).toBe(2); // not trained yet today: yesterday's streak still counts
    expect(r.dueTomorrow).toBe(0); // practice on a unit schedules nothing
    recordAnswer(bank, p, { itemId: 'o', correct: false, ms: 3000, answer: 'd3' }, day('06'));
    p.markMastered('flips', day('06'));
    expect(progressReport(bank, p, day('07')).dueTomorrow).toBe(2); // the opening, and flips' card
    expect(progressReport(bank, p, day('09')).streak).toBe(0); // a gap breaks it
    // Cards no session serves aren't counted: an item no longer in the bank, a unit's question's old card.
    p.recordAttempt({ itemId: 'gone', correct: false, ms: 3000, answer: 'd3' }, day('06'));
    p.recordAttempt({ itemId: 'b', correct: false, ms: 3000, answer: 'd3' }, day('06'));
    expect(progressReport(bank, p, day('07')).dueTomorrow).toBe(2);
  });

  it('masters a unit at 8 of the last 10 first tries, and opens the next', () => {
    const p = open();
    const items = Array.from({ length: 14 }, (_, i) => puzzle(`f${i}`, 'flips'));
    const bank = bankOf([...items, puzzle('p0', 'passing')]);
    expect(unitStates(bank, p).map((u) => u.status).slice(0, 3)).toEqual(['current', 'locked', 'locked']);
    // Two wrong, then right: the check passes on the 10th first try (8 of the last 10).
    const results = [false, false, true, true, true, true, true, true, true, true];
    let mastered: string | null = null;
    results.forEach((ok, i) => {
      p.recordAttempt({ itemId: `f${i}`, correct: ok, ms: 3000, answer: '' });
      // Second tries don't count towards mastery.
      p.recordAttempt({ itemId: `f${i}`, correct: true, ms: 3000, answer: '' });
      mastered = checkMastery(bank, p, `f${i}`) ?? mastered;
      if (i < 9) expect(mastered).toBeNull();
    });
    expect(mastered).toBe('How discs flip');
    const states = unitStates(bank, p);
    expect(states[0]!.status).toBe('mastered');
    expect(states[1]!.status).toBe('current');
    expect(states[1]!.recent).toEqual({ right: 0, of: 0, window: 1, pass: 1 }); // one item: a window of one
  });

  it('asks 9 of 10 when most of a unit’s questions have two answers', () => {
    const p = open();
    const yesNo = (id: string): Puzzle => ({ ...puzzle(id, 'flips'), input: 'choice', choices: ['Yes', 'No'], answer: ['Yes'] });
    const items = Array.from({ length: 14 }, (_, i) => (i < 8 ? yesNo(`f${i}`) : puzzle(`f${i}`, 'flips')));
    const bank = bankOf([...items, puzzle('p0', 'passing')]);
    expect(unitStates(bank, p)[0]!.recent).toMatchObject({ window: 10, pass: 9 });
    // 8 of 10 isn't enough; the 11th try makes it 9 of the last 10.
    [false, false, true, true, true, true, true, true, true, true, true].forEach((ok, i) => {
      p.recordAttempt({ itemId: `f${i}`, correct: ok, ms: 3000, answer: '' });
      expect(checkMastery(bank, p, `f${i}`)).toBe(i === 10 ? 'How discs flip' : null);
    });
    // Mostly other questions: the usual 8 of 10.
    const mixed = bankOf(Array.from({ length: 14 }, (_, i) => (i < 7 ? yesNo(`m${i}`) : puzzle(`m${i}`, 'flips'))));
    expect(unitStates(mixed, open())[0]!.recent).toMatchObject({ window: 10, pass: 8 });
  });

  it('plans new items mostly from the current unit, mixed with earlier ones', () => {
    const p = open();
    const flips = Array.from({ length: 20 }, (_, i) => puzzle(`f${i}`, 'flips'));
    const passing = Array.from({ length: 20 }, (_, i) => puzzle(`p${i}`, 'passing'));
    const bank = bankOf([...flips, ...passing]);
    p.markMastered('flips');
    p.completeLesson('passing');
    const plan = planSession(bank, p, day('07'));
    expect(plan.unit?.id).toBe('passing');
    expect(plan.lesson).toBeNull(); // already read
    expect(plan.review).toEqual([]);
    // No warm-up until the rules units are done: its 2 minutes go to New and the endgame.
    expect(plan.minutes).toEqual({ warmup: 0, review: 0, openings: 0, new: 15, lenses: 0, trials: 0, judgment: 0, endgame: 5, game: 0 });
    expect(plan.warmup).toEqual([]);
    const current = plan.fresh.filter((x) => x.unit === 'passing').length;
    const earlier = plan.fresh.filter((x) => x.unit === 'flips').length;
    expect(plan.fresh.length).toBe(12); // no reviews due: the New block gets the spare time
    expect(current).toBe(8);
    expect(earlier).toBe(4);
    expect(plan.fresh.slice(0, 2).every((x) => x.unit === 'passing')).toBe(true);
  });

  it('offers a quick check on the first visit and skips the rules units you pass', () => {
    const p = open();
    const kinds = (unit: string, specs: [string, string][]) => specs.map(([task, answer], i): Puzzle => ({ ...puzzle(`${unit}${i}`, unit), task, answer: [answer] }));
    const bank = bankOf([
      ...kinds('flips', [['flips', 'e4'], ['flips', 'd5'], ['flips', 'e5'], ['flips', 'd4']]),
      ...kinds('passing', [['pass-or-move', 'pass'], ['pass-or-move', 'pass'], ['pass-or-move', 'c4'], ['final-score', 'Black wins 40–24']]),
      ...kinds('legal-moves', [['all-legal', 'c4'], ['all-legal', 'd3'], ['all-legal', 'e6']]),
      ...Array.from({ length: 12 }, (_, i) => puzzle(`c${i}`, 'corners')),
    ]);
    const plan = planSession(bank, p, day('07'));
    const asked = plan.placement!;
    expect(asked.map((x) => x.unit)).toEqual(['flips', 'flips', 'flips', 'passing', 'passing', 'passing', 'legal-moves', 'legal-moves', 'legal-moves']);
    // Passing asks one of each kind: a pass, a move and a final score.
    expect(new Set(asked.filter((x) => x.unit === 'passing').map((x) => `${x.task}|${x.answer[0] === 'pass'}`)).size).toBe(3);
    // Flips all right, passing one of three, legal moves two of three.
    const right: Record<string, boolean[]> = { flips: [true, true, true], passing: [true, false, false], 'legal-moves': [true, false, true] };
    for (const unit of Object.keys(right)) {
      asked.filter((x) => x.unit === unit).forEach((x, i) => p.recordAttempt({ itemId: x.id, correct: right[unit]![i]!, ms: 5000, answer: '' }, day('07')));
    }
    const results = finishPlacement(bank, p, asked.map((x) => x.id));
    expect(results.map((r) => [r.id, r.right, r.placed])).toEqual([['flips', 3, true], ['passing', 1, false], ['legal-moves', 2, true]]);
    expect(unitStates(bank, p).slice(0, 4).map((u) => u.status)).toEqual(['mastered', 'current', 'mastered', 'locked']);
    const after = planSession(bank, p, day('07'));
    expect(after.placement).toBeNull();
    expect(after.unit?.id).toBe('passing');
    // Flips was passed, so it isn't mixed into New: only passing items (the one left unseen).
    expect(after.fresh.map((x) => x.unit)).toEqual(['passing']);
  });

  it('starts from the beginning when the check is skipped, and offers it only once', () => {
    const p = open();
    const bank = bankOf(Array.from({ length: 6 }, (_, i) => puzzle(`f${i}`, 'flips')));
    expect(planSession(bank, p, day('07')).placement).not.toBeNull();
    expect(finishPlacement(bank, p, null)).toEqual([]);
    expect(planSession(bank, p, day('07')).placement).toBeNull();
    expect(unitStates(bank, p)[0]!.status).toBe('current');
  });

  it('opens guess the move after corners and X-squares, with positions never answered on an earlier day', () => {
    const p = open();
    const judgment = Array.from({ length: 20 }, (_, i) => ({ board: `j${i}`, values: { c4: 0, d3: -4 } }));
    const bank = { ...bankOf(Array.from({ length: 20 }, (_, i) => puzzle(`t${i}`, 'threat-check'))), judgment };
    const noGame = (d: string) => p.setSetting('game-day', JSON.stringify({ date: `2026-12-${d}`, game: false }));
    for (const u of ['flips', 'passing', 'legal-moves', 'corners']) p.markMastered(u);
    noGame('07');
    expect(planSession(bank, p, day('07')).judgment).toMatchObject({ positions: [] }); // X-squares not done yet
    p.markMastered('x-squares');
    expect(judgmentOpen(unitStates(bank, p))).toBe(true);
    const plan = planSession(bank, p, day('07'));
    expect(plan.judgment).toEqual({ positions: judgment.slice(0, 8), firstTime: true });
    expect(plan.minutes).toEqual({ warmup: 2, review: 0, openings: 0, new: 9, lenses: 0, trials: 0, judgment: 5, endgame: 4, game: 0 });
    expect(plan.fresh.length).toBe(7); // four fewer: guess the move takes their time

    // Only the first try counts; today's plan stays the same as you answer, tomorrow's moves on.
    expect(p.recordJudgment({ board: 'j0', move: 'd3', loss: 4, ms: 9000 }, day('07'))).toBe(true);
    expect(p.recordJudgment({ board: 'j0', move: 'c4', loss: 0, ms: 9000 }, day('07'))).toBe(false);
    p.recordJudgment({ board: 'j1', move: 'c4', loss: 0, ms: 9000 }, day('07'));
    expect(planSession(bank, p, day('07')).judgment.positions.map((j) => j.board)).toEqual(judgment.slice(0, 8).map((j) => j.board));
    noGame('08');
    const next = planSession(bank, p, day('08')).judgment;
    expect(next.positions[0]!.board).toBe('j2');
    expect(next.firstTime).toBe(false);
    expect(p.activeDays().has('2026-12-07')).toBe(true);

    // A game day has no guess the move: the game is the middlegame practice.
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-09', game: true }));
    expect(planSession(bank, p, day('09')).judgment).toMatchObject({ positions: [] });
  });

  it('serves quick trials with guess the move, from players at your level or the band above, each once', () => {
    const p = open();
    const judgment = Array.from({ length: 20 }, (_, i) => ({ board: `j${i}`, values: { c4: 0, d3: -4 } }));
    // Movers rated 900, 1150, 1400, 1900 in turn: with no level yet, trials come from around 1150 (1000–1449).
    const trials = Array.from({ length: 80 }, (_, i) => ({ board: `t${i}`, best: 'c4', mistake: 'd3', values: [0, -4] as [number, number], rating: [900, 1150, 1400, 1900][i % 4]! }));
    const bank = { ...bankOf(Array.from({ length: 20 }, (_, i) => puzzle(`u${i}`, 'threat-check'))), judgment, trials };
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-07', game: false }));
    for (const u of ['flips', 'passing', 'legal-moves', 'corners']) p.markMastered(u);
    expect(planSession(bank, p, day('07')).trials.items).toEqual([]); // not before guess the move opens
    p.markMastered('x-squares');
    const plan = planSession(bank, p, day('07'));
    expect(plan.trials.items).toHaveLength(15);
    expect(plan.trials.firstTime).toBe(true);
    expect(new Set(plan.trials.items.map((t) => t.rating))).toEqual(new Set([1150, 1400]));
    expect(plan.minutes).toEqual({ warmup: 2, review: 0, openings: 0, new: 7, lenses: 0, trials: 2, judgment: 5, endgame: 4, game: 0 });
    // Only the first try counts; today's plan stays the same, tomorrow's moves on.
    expect(p.recordTrial({ board: plan.trials.items[0]!.board, picked: 'c4', correct: true, ms: 3000 }, day('07'))).toBe(true);
    expect(p.recordTrial({ board: plan.trials.items[0]!.board, picked: 'd3', correct: false, ms: 3000 }, day('07'))).toBe(false);
    expect(planSession(bank, p, day('07')).trials.items).toEqual(plan.trials.items);
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-08', game: false }));
    const next = planSession(bank, p, day('08')).trials;
    expect(next.items.map((t) => t.board)).not.toContain(plan.trials.items[0]!.board);
    expect(next.firstTime).toBe(false);
  });

  it('opens each lens once its Foundations unit is mastered, beside the units, then in place of them', () => {
    const p = open();
    const judgment = Array.from({ length: 20 }, (_, i) => ({ board: `j${i}`, values: { c4: 0, d3: -4 } }));
    const lensOf = (id: string) => ({
      id, worth: [0.5, 0.5, 0.5, 0.5, 0.5], find: [0.5, 0.6, 0.7, 0.8, 0.9], reject: [0.5, 0.6, 0.7, 0.8, 0.9],
      positions: Array.from({ length: 30 }, (_, i) => ({ board: `${id}${i}`, values: { c4: 0, d3: -6 }, kind: (i % 2 ? 'decoy' : 'decides') as 'decides' | 'decoy', moves: [i % 2 ? 'd3' : 'c4'] })),
    });
    const units = ['mobility', 'quiet'].flatMap((u) => Array.from({ length: 10 }, (_, i) => puzzle(`${u}${i}`, u)));
    const bank = { ...bankOf(units), judgment, lenses: [lensOf('quiet'), lensOf('mobility')] };
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-07', game: false }));
    for (const u of ['flips', 'passing', 'legal-moves', 'corners', 'x-squares', 'threat-check']) p.markMastered(u);
    // Learning Mobility: the mobility lens (first in the books' order of these two) waits for it.
    const before = planSession(bank, p, day('07'));
    expect(before.lenses).toEqual({ positions: [], lesson: null });
    expect(new Set(before.fresh.map((f) => f.unit))).toEqual(new Set(['mobility']));

    // Mobility mastered: its lens opens beside the Quiet unit, in place of the earlier units' share of New.
    p.markMastered('mobility');
    const beside = planSession(bank, p, day('07'));
    expect(beside.lenses.lesson).toMatchObject({ id: 'mobility', title: 'Leave them the fewest moves' });
    expect(beside.lenses.lesson!.decides!.kind).toBe('decides');
    expect(beside.lenses.lesson!.decoy!.kind).toBe('decoy');
    expect(beside.lenses.positions).toHaveLength(3);
    expect(beside.fresh.map((f) => f.unit)).toEqual(Array(5).fill('quiet')); // no earlier units' questions
    expect(beside.minutes).toEqual({ warmup: 2, review: 0, openings: 0, new: 6, lenses: 3, trials: 0, judgment: 5, endgame: 4, game: 0 });

    // The Foundations done: lenses take all of New.
    for (const u of ['quiet', 'corner-in-2', 'opening-f5', 'checklist']) p.markMastered(u);
    expect(unitStates(bank, p).map((u) => u.stage)).toEqual(Array(11).fill('S1')); // S2 isn't on the path
    const plan = planSession(bank, p, day('07'));
    expect(plan.lenses.positions).toHaveLength(10);
    expect(new Set(plan.lenses.positions.map((x) => x.lens))).toEqual(new Set(['mobility'])); // quiet waits for mobility's mastery
    expect(plan.fresh).toEqual([]);
    expect(plan.minutes).toEqual({ warmup: 2, review: 0, openings: 0, new: 0, lenses: 9, trials: 0, judgment: 5, endgame: 4, game: 0 });
    expect(plan.lenses.lesson?.id).toBe('mobility'); // still today's lesson on a reload
    expect(progressReport(bank, p, day('07')).lenses).toMatchObject([{ id: 'mobility', found: { right: 0, of: 0 }, avoided: { right: 0, of: 0 }, mastered: false }]);
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-08', game: false }));
    expect(planSession(bank, p, day('08')).lenses.lesson).toBeNull(); // no lesson the next day
  });

  it('serves endgames from rated games at the ladder\u2019s depth, each once, and reads the endgame level there', () => {
    const p = open();
    const at = (e: number, i: number) => ({ board: egBoard(e, i), values: { c4: 0, d3: -4 }, empties: e });
    const positions = [1, 2, 3, 4, 5].flatMap((e) => Array.from({ length: 20 }, (_, i) => at(e, i)));
    // Bands lose 4, 3, 2, 1, 0.5 discs a move at every depth; their mean ratings 1000…2200.
    const endgames = { positions, bandRatings: [1000, 1400, 1700, 1950, 2200], bandLoss: Array.from({ length: 15 }, () => [4, 3, 2, 1, 0.5]) };
    const bank = { ...bankOf([puzzle('a', 'flips')]), endgames };
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-07', game: false }));
    const plan = planSession(bank, p, day('07'));
    // The ladder starts at one empty square: about 35 s a position, so 9 in the 5 minutes before the warm-up opens.
    expect(plan.endgame.positions.map((x) => x.empties)).toEqual(Array(9).fill(1));
    expect(planSession({ ...bankOf([puzzle('a', 'flips')]), endgames: undefined }, p, day('07')).endgame.positions).toEqual([]); // without real endgames, the plain boards
    for (const x of plan.endgame.positions) p.recordJudgment({ board: x.board, move: 'c4', loss: 0, ms: 5000, endgame: true }, day('07'));
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-08', game: false }));
    expect(planSession(bank, p, day('08')).endgame.positions.map((x) => x.board)).not.toContain(plan.endgame.positions[0]!.board);
    expect(p.judgmentLosses()).toEqual([]); // endgames don't count towards the middlegame level

    const answers = (loss: number, n = 20) => Array.from({ length: n }, () => ({ loss, empties: 4 }));
    expect(endgameLevel(endgames, answers(2.5, 14), 4)).toBeNull(); // too few yet
    expect(endgameLevel(endgames, answers(2.5), 4)).toMatchObject({ loss: 2.5, wof: 1550, beyond: null }); // between 1400 (3) and 1700 (2)
    expect(endgameLevel(endgames, answers(5), 4)).toMatchObject({ wof: null, beyond: 'below' });
    expect(endgameLevel(endgames, answers(0.2), 4)).toMatchObject({ wof: null, beyond: 'above' });
    expect(endgameLevel(endgames, answers(2.5).map((a) => ({ ...a, empties: 8 })), 4)).toBeNull(); // other depths don't count
  });

  it('reports a stage per skill, and this week\u2019s mistakes by kind', () => {
    const p = open();
    const bank = bankOf([puzzle('a', 'flips')]);
    expect(progressReport(bank, p, day('07')).stages).toEqual({ middlegame: STAGES[0], endgame: null, opening: null }); // no level yet
    expect([null, 1150, 1340, 1799, 1800, 2200].map((l) => stageOf(l).n)).toEqual([1, 1, 2, 3, 4, 5]);
    const add = (board: string, loss: number, kind: string | null, idea: string | null, d: string) => p.recordJudgment({ board, move: 'c4', loss, ms: 9000, kind, idea }, day(d));
    p.recordJudgment({ board: 'old', move: 'c4', loss: 9, ms: 9000, kind: 'reading' }, new Date('2026-11-20T10:00:00Z')); // more than a week before
    add('b1', 6, 'reading', null, '05');
    add('b2', 4, 'idea', 'quiet', '06');
    add('b3', 8, 'idea', 'quiet', '06');
    add('b4', 3, 'judgment', null, '07');
    add('b5', 1, null, null, '07'); // not a mistake
    expect(progressReport(bank, p, day('07')).kinds).toEqual({
      days: 7, n: 4, discs: 21,
      byKind: [{ kind: 'idea', n: 2, discs: 12 }, { kind: 'reading', n: 1, discs: 6 }, { kind: 'judgment', n: 1, discs: 3 }],
      ideas: [{ idea: 'quiet', n: 2, discs: 12 }],
    });
    // 150 positions at about 3.1 discs: the 1500–1799 band, stage 3.
    for (let i = 0; i < 150; i++) p.recordJudgment({ board: `m${i}`, move: 'c4', loss: i % 2 ? 2.1 : 4.1, ms: 9000 }, day('07'));
    expect(progressReport(bank, p, day('07')).stages.middlegame.n).toBe(3);
  });

  it('gives the endgame more time when it lags, and lenses more when ideas cost the most', () => {
    const p = open();
    const bank = bankOf([puzzle('a', 'flips')]);
    expect(discShares(bank, p, day('07'))).toEqual({ endgame: expect.closeTo(0.23, 2), opening: expect.closeTo(0.25, 1), ideas: 0.46 }); // no data: your middlegame level everywhere, your band's mix
    // A 1900-level middlegame, and an endgame at 4 empties losing more than players under 1200 do.
    p.setSetting('endgame-depth', '4');
    for (let i = 0; i < 150; i++) p.recordJudgment({ board: `m${i}`, move: 'c4', loss: i % 2 ? 1.5 : 3.3, ms: 9000 }, day('06'));
    const endgames = { ...someEndgames, bandLoss: Array.from({ length: 15 }, () => [2, 1.5, 1, 0.5, 0.3]) };
    const fourEmpty = (i: number) => `${[...'X'.repeat(60)].map((c, k) => (k === i ? 'O' : c)).join('')}---- X`; // a board string with 4 empties
    for (let i = 0; i < 20; i++) p.recordJudgment({ board: fourEmpty(i), move: 'c4', loss: 3, ms: 5000, endgame: true }, day('06'));
    const shares = discShares({ ...bank, endgames }, p, day('07'));
    expect(shares.endgame).toBeGreaterThan(0.3);
    // This week's mistakes were mostly ideas, but two mistakes don't outweigh your band's mix (1800–2099: 36%).
    p.recordJudgment({ board: 'k1', move: 'c4', loss: 9, ms: 9000, kind: 'idea', idea: 'quiet' }, day('06'));
    p.recordJudgment({ board: 'k2', move: 'c4', loss: 3, ms: 9000, kind: 'reading' }, day('06'));
    expect(discShares({ ...bank, endgames }, p, day('07')).ideas).toBe(0.36);
    // After 500+ mistakes that are consistently ideas, your own mix predicts better, and steers.
    for (let i = 0; i < 520; i++) p.recordJudgment({ board: `q${i}`, move: 'c4', loss: 5, ms: 9000, kind: i % 10 ? 'idea' : 'reading', idea: 'quiet' }, day('06'));
    expect(progressReport({ ...bank, endgames }, p, day('07')).ownProfile).toMatchObject({ steers: true });
    expect(discShares({ ...bank, endgames }, p, day('07')).ideas).toBe(0.7); // capped
  });

  it('splits the flexible minutes: openings, endgame, guess the move, then the curriculum, at least 6 minutes where it can', () => {
    const shares = { endgame: 0.23, opening: 0.25, ideas: 0.46 };
    const all = { judgment: true, trials: true, lenses: true, endgame: true, openings: true, shares };
    // Lenses would get 2 and trials 3: the floor takes the trials', then a minute from openings, the larger.
    expect(allocate(18, all)).toEqual({ openings: 4, endgame: 3, judgment: 5, trials: 0, main: 6 });
    // 6 review minutes: openings and the endgame go down to 2 each, and the curriculum still falls short of 6.
    expect(allocate(12, all)).toEqual({ openings: 2, endgame: 2, judgment: 5, trials: 0, main: 3 });
    expect(allocate(18, { ...all, openings: false, lenses: false })).toEqual({ openings: 0, endgame: 4, judgment: 5, trials: 2, main: 7 }); // above the floor
    // New units, short of time: the trials' 2 minutes, then the endgame's third.
    expect(allocate(12, { ...all, openings: false, lenses: false })).toEqual({ openings: 0, endgame: 2, judgment: 5, trials: 0, main: 5 });
  });

  it('keeps going after the session: only positions never answered, no warm-up or reviews', () => {
    const p = open();
    const judgment = Array.from({ length: 30 }, (_, i) => ({ board: `j${i}`, values: { c4: 0, d3: -4 } }));
    const bank = { ...bankOf(Array.from({ length: 20 }, (_, i) => puzzle(`t${i}`, 'threat-check'))), judgment };
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-07', game: false }));
    for (const u of ['flips', 'passing', 'legal-moves', 'corners', 'x-squares']) p.markMastered(u);
    const today = planSession(bank, p, day('07'));
    for (const j of today.judgment.positions) p.recordJudgment({ board: j.board, move: 'c4', loss: 0, ms: 9000 }, day('07'));
    p.recordAttempt({ itemId: 't0', correct: false, ms: 3000, answer: 'x' }, day('01')); // a review due
    const more = planSession(bank, p, day('07'), { extra: true });
    expect(more.warmup).toEqual([]);
    expect(more.review).toEqual([]);
    expect(more.judgment.positions[0]!.board).toBe('j8'); // after today's eight
    expect(more.minutes.warmup + more.minutes.review).toBe(0);
    expect(more.minutes.new + more.minutes.judgment + more.minutes.endgame + more.minutes.trials + more.minutes.lenses + more.minutes.openings).toBe(10);
    expect(planSession(bank, p, day('07')).judgment.positions).toEqual(today.judgment.positions); // today's plan is unchanged
  });

  it('keeps games from elsewhere out of the coach trend, and their mistakes in this week\u2019s kinds', () => {
    const p = open();
    const bank = bankOf([puzzle('a', 'flips')]);
    p.recordGame({ id: 'c1', color: 'black', strength: 2, moves: 'f5', mine: 40, theirs: 24 }, day('06'));
    p.recordGame({ id: 'import-x', color: 'white', strength: 0, moves: 'f5', mine: 20, theirs: 44, source: 'flipsight', opponent: 'Robin', opponentRating: 1504 }, day('06'));
    p.saveReview('c1', 2.1, {});
    p.saveReview('import-x', 3.4, {});
    expect(p.gameHistory().map((g) => g.id)).toEqual(['c1']);
    expect(p.recentColours()).toEqual({ black: 1, white: 1 }); // imported games count: they're your games too
    p.addGameMistakes('import-x', [{ ply: 12, kind: 'reading', idea: null, loss: 8 }, { ply: 20, kind: 'idea', idea: 'corners', loss: 6 }], day('06'));
    p.addGameMistakes('import-x', [{ ply: 12, kind: 'reading', idea: null, loss: 8 }], day('06')); // once per game
    expect(progressReport(bank, p, day('07')).kinds).toMatchObject({ n: 2, discs: 14, ideas: [{ idea: 'corners', n: 1, discs: 6 }] });
  });

  it('brings in openings after S1, never answered positions in order, with a repertoire sized by stage', () => {
    const p = open();
    const openings = Array.from({ length: 20 }, (_, i) => ({ board: `o${i}`, values: { c4: 0, d3: -4 }, rank: i + 1, seen: 100 - i, choices: { c4: 9 }, repertoire: 'c4' }));
    const bank = { ...bankOf(Array.from({ length: 20 }, (_, i) => puzzle(`t${i}`, 'threat-check'))), openings, lenses: [{
      id: 'mobility', worth: [0.5, 0.5, 0.5, 0.5, 0.5], find: [0.5, 0.6, 0.7, 0.8, 0.9], reject: [0.5, 0.6, 0.7, 0.8, 0.9],
      positions: Array.from({ length: 30 }, (_, i) => ({ board: `l${i}`, values: { c4: 0, d3: -6 }, kind: (i % 2 ? 'decoy' : 'decides') as 'decides' | 'decoy', moves: [i % 2 ? 'd3' : 'c4'] })),
    }] };
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-07', game: false }));
    expect(planSession(bank, p, day('07')).openings.positions).toEqual([]); // not before S1 is done
    for (const u of ['flips', 'passing', 'legal-moves', 'corners', 'x-squares', 'threat-check', 'mobility', 'quiet', 'corner-in-2', 'opening-f5', 'checklist']) p.markMastered(u);
    const plan = planSession(bank, p, day('07'));
    expect(plan.openings).toMatchObject({ repertoire: 30, firstTime: true, lesson: { id: 'opening-principles', title: 'Opening principles' } }); // stage 1
    expect(plan.minutes.openings).toBeGreaterThanOrEqual(2);
    expect(plan.openings.positions.map((x) => x.board)).toEqual(openings.slice(0, plan.openings.positions.length).map((x) => x.board));
    expect(plan.minutes.warmup + plan.minutes.review + plan.minutes.openings + plan.minutes.lenses + plan.minutes.endgame + plan.minutes.judgment + plan.minutes.trials).toBe(20);
    p.recordJudgment({ board: 'o0', move: 'c4', loss: 0, ms: 5000, opening: true }, day('07'));
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-08', game: false }));
    expect(planSession(bank, p, day('08')).openings.positions[0]!.board).toBe('o1');
    expect(planSession(bank, p, day('08')).openings.lesson).not.toBeNull(); // until it's read
    p.completeLesson('opening-principles');
    expect(planSession(bank, p, day('08')).openings.lesson).toBeNull();
    expect(p.judgmentLosses()).toEqual([]); // openings don't count towards the middlegame level
    expect(progressReport(bank, p, day('08')).openingLevel).toBeNull(); // too few yet
    for (let i = 0; i < 40; i++) p.recordJudgment({ board: `x${i}`, move: 'c4', loss: i % 2 ? 0.5 : 1.5, ms: 5000, opening: true }, day('08'));
    expect(progressReport(bank, p, day('08')).openingLevel).toMatchObject({ loss: expect.closeTo(1, 1) }); // about 1 disc a move
  });

  it('gathers the progress page: activity by day, the level history, strengths and what\u2019s unlocked', () => {
    const p = open();
    const bank = bankOf(Array.from({ length: 20 }, (_, i) => puzzle(`t${i}`, 'threat-check')));
    p.recordAttempt({ itemId: 't0', correct: true, ms: 60000, answer: 'x' }, day('05'));
    p.recordDrill('legal-moves', 5, 6, 120000, day('05'));
    for (let i = 0; i < 80; i++) p.recordJudgment({ board: `m${i}`, move: 'c4', loss: i % 2 ? 2 : 4, ms: 30000, reply: 'c5', predicted: i % 4 === 0 }, day('06'));
    p.recordTrial({ board: 'tr', picked: 'c4', correct: true, ms: 5000 }, day('06'));
    p.recordGame({ id: 'g1', color: 'black', strength: 2, moves: 'f5', mine: 30, theirs: 34 }, day('06'));
    const s = progressStats(bank, p, day('07'));
    expect(s.days).toHaveLength(30);
    expect(s.days.at(-1)!.day).toBe('2026-12-07');
    expect(s.days.find((d) => d.day === '2026-12-05')).toEqual({ day: '2026-12-05', minutes: 3, exercises: 7, games: 0 }); // 1 + 6 drill questions
    expect(s.days.find((d) => d.day === '2026-12-06')).toMatchObject({ minutes: 40, exercises: 81, games: 1 });
    expect(s.totals).toEqual({ exercises: 88, minutes: 43, daysTrained: 2, games: 1 });
    expect(s.history.map((h) => h.n)).toEqual([30, 55, 80]);
    p.recordJudgment({ board: 'm80', move: 'c4', loss: 30, ms: 30000 }, day('07'));
    expect(progressStats(bank, p, day('07')).history.map((h) => h.n)).toEqual([30, 55, 80, 81]); // ends at the latest
    expect(progressStats(bank, p, day('07')).byType.find((x) => x.type === 'coached or pasted game')).toEqual({ type: 'coached or pasted game', n: 1 });
    expect(s.history[0]).toMatchObject({ loss: 3 });
    expect(s.reading).toEqual({ given: 80, right: 20 });
    expect(s.trials).toEqual({ n: 1, right: 1 });
    expect(s.gains.map((g) => g.skill)).toEqual(['opening', 'middlegame', 'endgame']);
    expect(s.unlocks.find((u) => u.name === 'Guess the move')).toMatchObject({ open: false, detail: 'after Corners and X-squares' });
    expect(s.unlocks.find((u) => u.name === 'Foundations')!.detail).toBe('0 of 11 done');
  });

  it('times a day by the session clock, and caps an answer left open', () => {
    const p = open();
    const bank = bankOf([puzzle('a', 'flips')]);
    const at = (h: number) => new Date(`2026-12-06T${String(h).padStart(2, '0')}:00:00Z`);
    // Before the session clock was kept: one answer left open for 2 h 35 min counts 5 minutes.
    p.recordAttempt({ itemId: 'a', correct: true, ms: 60_000, answer: 'c4' }, at(9));
    p.recordJudgment({ board: 'e1', move: 'c4', loss: 0, ms: 9_295_000, endgame: true }, at(10));
    expect(progressStats(bank, p, day('07')).days.find((d) => d.day === '2026-12-06')!.minutes).toBe(6);
    // The session clock (lessons and feedback in, pauses out) counts when it's more than the answers' own times.
    p.recordSessionDay('2026-12-06', 12 * 60_000);
    p.recordSessionDay('2026-12-06', 20 * 60_000);
    p.recordSessionDay('2026-12-06', 20 * 60_000); // the same total again
    p.recordSessionDay('2026-12-06', 15 * 60_000); // an older total from another tab
    const s = progressStats(bank, p, day('07'));
    expect(s.days.find((d) => d.day === '2026-12-06')!.minutes).toBe(20);
    expect(s.totals.minutes).toBe(20);
  });

  it('fills quick trials from the nearest ratings when too few are near your level', () => {
    const t = (board: string, rating: number) => ({ board, best: 'c4', mistake: 'd3', values: [0, -4] as [number, number], rating });
    const all = [t('a', 900), t('b', 2200), t('c', 1800), t('d', 2600), t('e', 2100)];
    expect(pickTrials(all, 2150, new Set(), 4).map((x) => x.board)).toEqual(['b', 'e', 'd', 'c']); // 2000–2449 first, then by distance from 2225
    expect(pickTrials(all, 2150, new Set(['b']), 2).map((x) => x.board)).toEqual(['e', 'd']);
  });

  it('reports the middlegame level from guess the move once there are enough positions', () => {
    const p = open();
    const bank = bankOf([puzzle('a', 'flips')]);
    for (let i = 0; i < 29; i++) p.recordJudgment({ board: `j${i}`, move: 'c4', loss: i % 2 ? 2.18 : 4.18, ms: 9000 }, new Date(Date.UTC(2026, 11, 7, 10, 0, i)));
    expect(progressReport(bank, p, day('07')).judgment).toEqual({ judged: 29, recent: null, first: null });
    p.recordJudgment({ board: 'j29', move: 'c4', loss: 2.18, ms: 9000 }, day('08'));
    const r = progressReport(bank, p, day('08')).judgment;
    expect(r.judged).toBe(30);
    expect(r.recent).toMatchObject({ n: 30, loss: 3.18, wof: wofFromLoss(3.18), below: null }); // about the 1500–1799 band's middlegame
    expect(r.recent!.low).toBeLessThan(r.recent!.wof);
    expect(r.first).toBeNull();
  });

  it('fills the New block from the current unit when there is nothing earlier to mix in', () => {
    const p = open();
    const bank = bankOf(Array.from({ length: 20 }, (_, i) => puzzle(`f${i}`, 'flips')));
    const plan = planSession(bank, p, day('07'));
    expect(plan.lesson?.id).toBe('flips');
    expect(plan.fresh.length).toBe(12);
    expect(plan.minutes.warmup).toBe(0); // day one: the warm-up's drills come after the rules units
  });
});
