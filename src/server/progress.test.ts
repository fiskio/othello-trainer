import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Rating } from 'ts-fsrs';
import { Progress, grade } from './progress.ts';
import { edgeDrillItems } from '../core/edgedrill.ts';
import { checkMastery, finishPlacement, judgmentOpen, planSession, progressReport, ramp, unitStates, type Bank, type Puzzle } from './session.ts';

describe('progress', () => {
  const dirs: string[] = [];
  const open = () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'progress-'));
    dirs.push(dir);
    return new Progress(path.join(dir, 'progress.db'));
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
    expect(new Date(wrong.due) < new Date(right.due)).toBe(true);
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
  const bankOf = (puzzles: Puzzle[]): Bank => ({ available: true, hasBooks: false, diagrams: [], boards: [], puzzles });
  const day = (d: string) => new Date(`2026-12-${d}T10:00:00Z`);

  it('reviews an idea on a fresh position, and the answer reschedules the original card', () => {
    const p = open();
    const corners = Array.from({ length: 20 }, (_, i) => puzzle(`c${i}`, 'corners'));
    const bank = bankOf([...corners, puzzle('o0', 'opening-f5'), puzzle('o1', 'opening-f5'), puzzle('b0'),
      puzzle('x0', 'x-squares'), puzzle('x1', 'x-squares'), puzzle('x2', 'x-squares')]);
    for (const u of ['flips', 'passing', 'legal-moves']) p.markMastered(u);
    for (const id of ['c0', 'o0', 'b0', 'x0']) p.recordAttempt({ itemId: id, correct: false, ms: 3000, answer: 'a1' }, day('07'));
    p.recordAttempt({ itemId: 'x1', correct: true, ms: 3000, answer: 'a1' }, day('07')); // x1 has a card of its own

    const plan = planSession(bank, p, day('08'));
    const shown = (pl: typeof plan, card: string) => pl.review.find((r) => (r.reviewOf ?? r.id) === card)!;
    const c = shown(plan, 'c0');
    expect(c.id).not.toBe('c0');
    expect(c).toMatchObject({ unit: 'corners', reviewOf: 'c0' });
    expect(plan.fresh.map((f) => f.id)).not.toContain(c.id); // not also in New
    expect(shown(plan, 'o0')).toMatchObject({ id: 'o0' }); // openings: memory is the point
    expect(shown(plan, 'o0').reviewOf).toBeUndefined();
    expect(shown(plan, 'b0').reviewOf).toBeUndefined(); // a book puzzle outside the curriculum
    expect(shown(plan, 'x0')).toMatchObject({ id: 'x2', reviewOf: 'x0' }); // never x1: it has its own card

    // Answers go to the card they stood in for; the stand-in gets no card of its own.
    const before = p.due(day('08'), -1);
    p.recordAttempt({ itemId: c.id, correct: true, ms: 3000, answer: 'a1', cardId: 'c0' }, day('08'));
    p.recordAttempt({ itemId: 'x2', correct: false, ms: 3000, answer: 'b2', cardId: 'x0' }, day('08'));
    expect(before).toContain('c0');
    expect(p.due(day('08'), -1)).not.toContain('c0');
    expect(p.cardIds().has(c.id)).toBe(false);
    expect(p.seen().has(c.id)).toBe(true); // so it won't come up in New either
    expect([...p.lastWrong()].sort()).toEqual(['b0', 'o0', 'x0']); // c0 now right, x0 wrong on its stand-in

    // x0 again the next day: x2 was answered yesterday and x1 has a card, so x0 itself comes back.
    expect(shown(planSession(bank, p, day('09')), 'x0')).toMatchObject({ id: 'x0' });
    // Two weeks on, x2 has rested long enough to stand in again.
    expect(shown(planSession(bank, p, new Date('2026-12-23T10:00:00Z')), 'x0')).toMatchObject({ id: 'x2', reviewOf: 'x0' });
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
    const bank = bankOf([puzzle('a', 'flips'), puzzle('b', 'flips')]);
    p.recordAttempt({ itemId: 'a', correct: true, ms: 3000, answer: 'f5' }, day('05'));
    p.recordAttempt({ itemId: 'b', correct: false, ms: 3000, answer: 'd3' }, day('06'));
    const r = progressReport(bank, p, day('07'));
    expect(r.streak).toBe(2); // not trained yet today: yesterday's streak still counts
    expect(r.dueTomorrow).toBeGreaterThanOrEqual(1); // the wrong answer comes back soon
    expect(progressReport(bank, p, day('09')).streak).toBe(0); // a gap breaks it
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
    expect(plan.minutes).toEqual({ warmup: 2, review: 0, new: 14, judgment: 0, endgame: 4, game: 0 });
    const current = plan.fresh.filter((x) => x.unit === 'passing').length;
    const earlier = plan.fresh.filter((x) => x.unit === 'flips').length;
    expect(plan.fresh.length).toBe(11); // no reviews due: the New block gets the spare time
    expect(current).toBe(7);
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
    expect(planSession(bank, p, day('07')).judgment).toMatchObject({ positions: [], edges: [] }); // X-squares not done yet
    p.markMastered('x-squares');
    expect(judgmentOpen(unitStates(bank, p))).toBe(true);
    const plan = planSession(bank, p, day('07'));
    expect(plan.judgment).toMatchObject({ positions: judgment.slice(0, 8), firstTime: true, edgesFirstTime: true });
    expect(plan.judgment.edges.map((e) => e.id)).toEqual(edgeDrillItems().slice(0, 4).map((e) => e.id)); // commonest edges first
    expect(plan.minutes).toEqual({ warmup: 2, review: 0, new: 8, judgment: 6, endgame: 4, game: 0 });
    expect(plan.fresh.length).toBe(6); // five fewer: guess the move takes their time

    // A missed edge question comes back first, on the same edge; an answered one isn't new again.
    const [e0, e1] = plan.judgment.edges;
    p.recordAttempt({ itemId: e0!.id, correct: false, ms: 4000, answer: 'x' }, day('07'));
    p.recordAttempt({ itemId: e1!.id, correct: true, ms: 2000, answer: 'x' }, day('07'));

    // Only the first try counts; today's plan stays the same as you answer, tomorrow's moves on.
    expect(p.recordJudgment({ board: 'j0', move: 'd3', loss: 4, ms: 9000 }, day('07'))).toBe(true);
    expect(p.recordJudgment({ board: 'j0', move: 'c4', loss: 0, ms: 9000 }, day('07'))).toBe(false);
    p.recordJudgment({ board: 'j1', move: 'c4', loss: 0, ms: 9000 }, day('07'));
    expect(planSession(bank, p, day('07')).judgment.positions.map((j) => j.board)).toEqual(judgment.slice(0, 8).map((j) => j.board));
    noGame('08');
    const next = planSession(bank, p, day('08')).judgment;
    expect(next.positions[0]!.board).toBe('j2');
    expect(next.firstTime).toBe(false);
    expect(next.edgesFirstTime).toBe(false);
    expect(next.edges[0]!.id).toBe(e0!.id);
    expect(next.edges.map((e) => e.id)).not.toContain(e1!.id);
    expect(next.edges).toHaveLength(4);
    expect(p.activeDays().has('2026-12-07')).toBe(true);

    // A game day has no guess the move: the game is the middlegame practice.
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-09', game: true }));
    expect(planSession(bank, p, day('09')).judgment).toMatchObject({ positions: [], edges: [] });
  });

  it('reports the middlegame level from guess the move once there are enough positions', () => {
    const p = open();
    const bank = bankOf([puzzle('a', 'flips')]);
    for (let i = 0; i < 29; i++) p.recordJudgment({ board: `j${i}`, move: 'c4', loss: i % 2 ? 2.18 : 4.18, ms: 9000 }, new Date(Date.UTC(2026, 11, 7, 10, 0, i)));
    expect(progressReport(bank, p, day('07')).judgment).toEqual({ judged: 29, recent: null, first: null });
    p.recordJudgment({ board: 'j29', move: 'c4', loss: 2.18, ms: 9000 }, day('08'));
    const r = progressReport(bank, p, day('08')).judgment;
    expect(r.judged).toBe(30);
    expect(r.recent).toMatchObject({ n: 30, loss: 3.18, wof: 1670 }); // the 1500–1799 band's middlegame loss
    expect(r.recent!.low).toBeLessThan(1670);
    expect(r.first).toBeNull();
  });

  it('fills the New block from the current unit when there is nothing earlier to mix in', () => {
    const p = open();
    const bank = bankOf(Array.from({ length: 20 }, (_, i) => puzzle(`f${i}`, 'flips')));
    const plan = planSession(bank, p, day('07'));
    expect(plan.lesson?.id).toBe('flips');
    expect(plan.fresh.length).toBe(11);
  });
});
