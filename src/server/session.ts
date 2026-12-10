import type { GameRecord } from '../core/trend.ts';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { count, isGameOver, legalMoves } from '../core/board.ts';
import type { Concept } from '../core/concepts.ts';
import { hasGameCheck } from '../core/coach.ts';
import { MASTERY, UNITS, unitForBook } from '../core/curriculum.ts';
import { RECENT_JUDGED, estimate, type Estimate, type JudgmentPosition } from '../core/judgment.ts';
import { edgeDrillItems, type EdgeDrillItem } from '../core/edgedrill.ts';
import type { Targets } from '../core/practice.ts';
import { fromEngineBoard, squareName } from '../core/notation.ts';
import type { Progress } from './progress.ts';

/**
 * A practice item: a book puzzle (scripts/books/export.ts) or a generated one (scripts/practice/build.ts).
 * `input` says how it's answered: one click, a set of squares, or a choice.
 */
export interface Puzzle {
  id: string;
  ref: string;
  board: string;
  task: string;
  prompt: string;
  answer: string[]; // moves or squares, 'pass', or the right choice
  bookAnswer?: string;
  verdict?: string;
  note?: string;
  concepts: Concept[];
  level: string;
  depth?: number;
  unit?: string; // the curriculum unit it practises
  input: 'one' | 'set' | 'choice';
  targets?: Targets; // clickable squares for 'one' and 'set' (default: legal moves)
  ghost?: string; // a move shown as a translucent disc
  choices?: string[];
  allowPass?: boolean;
  /** In a review: the card this fresh position stands in for (its answer reschedules that card). */
  reviewOf?: string;
}

export interface Diagram {
  id: string;
  ref: string;
  board: string;
  caption: string;
  concepts: string[];
}

export interface Bank {
  available: boolean;
  hasBooks: boolean;
  puzzles: Puzzle[];
  diagrams: Diagram[];
  /** Plain positions for the warm-up and endgame blocks: book diagrams plus generated ones. */
  boards: string[];
  /** Guess-the-move positions from tournament games, in serving order (scripts/practice/judgment.ts). */
  judgment?: JudgmentPosition[];
}

/** Book puzzles keep their own task names; this says how each is answered. */
function bookInput(p: Puzzle): Puzzle {
  if (p.task === 'legal-moves') return { ...p, input: 'set', targets: 'empty' };
  if (p.task === 'worst-moves') return { ...p, input: 'set', targets: 'legal' };
  if (p.task === 'stoner-check') {
    return { ...p, input: 'choice', choices: ['It works', 'It fails'], answer: [p.answer[0] === 'succeeds' ? 'It works' : 'It fails'] };
  }
  return { ...p, input: 'one', targets: 'legal' };
}

export function loadBank(bookDir: string, practiceFile: string, judgmentFile?: string): Bank {
  const read = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
  const p = path.join(bookDir, 'puzzles.json');
  const d = path.join(bookDir, 'diagrams.json');
  const hasBooks = existsSync(p) && existsSync(d);
  const book: Puzzle[] = hasBooks ? (read(p) as Puzzle[]).map((x) => ({ ...bookInput(x), unit: unitForBook(x) })) : [];
  const diagrams: Diagram[] = hasBooks ? read(d) : [];
  const practice = existsSync(practiceFile) ? (read(practiceFile) as { items: Puzzle[]; boards: string[] }) : { items: [], boards: [] };
  const puzzles = [...practice.items, ...book];
  const judgment = judgmentFile && existsSync(judgmentFile) ? (read(judgmentFile) as { positions: JudgmentPosition[] }).positions : [];
  return { available: puzzles.length > 0, hasBooks, puzzles, diagrams, boards: [...diagrams.map((x) => x.board), ...practice.boards], judgment };
}

/** Positions missed in coached games are review items too (ids start with "game:"). */
export const isGameItem = (p: { id: string }) => p.id.startsWith('game:');

export function withGameItems(bank: Bank, progress: Progress): Bank {
  return { ...bank, puzzles: [...bank.puzzles, ...progress.gameItems<Puzzle>()] };
}

export interface VisionDrill {
  kind: 'legal-moves' | 'flips';
  board: string;
  move?: string; // for 'flips': the move whose flipped discs must be found
}

export interface UnitState {
  id: string;
  stage: string;
  title: string;
  /** mastered; done (ran out of positions before mastery); current; locked. */
  status: 'mastered' | 'done' | 'current' | 'locked';
  lessonRead: boolean;
  supply: number; // practice items in the bank
  tried: number; // items answered at least once
  right: number; // of those, right the first time
  recent: { right: number; of: number; window: number; pass: number }; // the mastery check
  /** In coached games (null if the unit has no game check): active once taught and practised. */
  games: { active: boolean; hits: number; misses: number; recent: { right: number; of: number } } | null;
}

export const GAME_WINDOW = 10;

export interface ProgressReport {
  streak: number; // consecutive days trained, counting today or, if not yet, yesterday
  dueTomorrow: number; // reviews due by the end of tomorrow
  endgameEmpties: number;
  units: UnitState[];
  coach: { strength: number; gamesThisWeek: number };
  /** Reviewed coached games, oldest first, for the trend. */
  games: GameRecord[];
  /** Guess the move: positions answered, and the middlegame level they show (null until there are enough). */
  judgment: { judged: number; recent: Estimate | null; first: Estimate | null };
}

/** A question with two answers (yes/no, good/bad): guessing gets half of them right. */
const twoWay = (p: Puzzle) => p.input === 'choice' && (p.choices?.length ?? 0) === 2;

/**
 * Mastery: `pass` of the last `window` first tries, with a smaller window for units with few items, and a
 * higher pass mark when most of the unit's questions have two answers.
 */
function masteryCheck(items: Puzzle[]) {
  const window = Math.max(1, Math.min(MASTERY.window, items.length));
  const pass = items.filter(twoWay).length * 2 > items.length ? MASTERY.passTwoWay : MASTERY.pass;
  return { window, pass: Math.ceil((window * pass) / MASTERY.window) };
}

export function unitStates(bank: Bank, progress: Progress): UnitState[] {
  const mastered = progress.mastered();
  const read = progress.lessonsDone();
  const firsts = progress.firstAttempts();
  // Game items don't count towards mastery: they are reviews of your own games.
  const practice = bank.puzzles.filter((p) => p.unit && !isGameItem(p));
  const unitOfItem = new Map(practice.map((p) => [p.id, p.unit!]));
  const checks = progress.checksByUnit();
  let current = false;
  return UNITS.map((u) => {
    const items = practice.filter((p) => p.unit === u.id);
    const supply = items.length;
    const tries = firsts.filter((a) => unitOfItem.get(a.itemId) === u.id);
    const { window, pass } = masteryCheck(items);
    const last = tries.slice(-window);
    const status: UnitState['status'] = mastered.has(u.id) ? 'mastered' : current ? 'locked'
      : supply > 0 && tries.length >= supply ? 'done' : 'current';
    if (status === 'current') current = true;
    const lessonRead = read.has(u.id);
    const g = checks.get(u.id) ?? [];
    const recentGames = g.slice(-GAME_WINDOW);
    return {
      id: u.id, stage: u.stage, title: u.title, status, lessonRead, supply, tried: tries.length,
      right: tries.filter((a) => a.correct).length, recent: { right: last.filter((a) => a.correct).length, of: last.length, window, pass },
      games: hasGameCheck(u.id) ? {
        // Taught and practised: mastered or done, or the current unit after its lesson and a few tries.
        active: status === 'mastered' || status === 'done' || (status === 'current' && lessonRead && tries.length >= 4),
        hits: g.filter((x) => x === 'hit').length,
        misses: g.filter((x) => x === 'miss').length,
        recent: { right: recentGames.filter((x) => x === 'hit').length, of: recentGames.length },
      } : null,
    };
  });
}

/** After an answer: records the unit as mastered when its check passes. Returns the unit's title if so. */
export function checkMastery(bank: Bank, progress: Progress, itemId: string): string | null {
  const unit = bank.puzzles.find((p) => p.id === itemId)?.unit;
  if (!unit) return null;
  const state = unitStates(bank, progress).find((s) => s.id === unit)!;
  if (state.status !== 'current' || state.recent.of < state.recent.window || state.recent.right < state.recent.pass) return null;
  progress.markMastered(unit);
  return state.title;
}

const DAY = 864e5;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export function progressReport(bank: Bank, progress: Progress, now = new Date()): ProgressReport {
  const days = progress.activeDays();
  let d = days.has(isoDay(now)) ? now : new Date(now.getTime() - DAY);
  let streak = 0;
  while (days.has(isoDay(d))) {
    streak++;
    d = new Date(d.getTime() - DAY);
  }
  const endOfTomorrow = new Date(`${isoDay(new Date(now.getTime() + DAY))}T23:59:59.999Z`);
  return {
    streak,
    dueTomorrow: progress.dueCount(endOfTomorrow),
    endgameEmpties: Number(progress.getSetting('endgame-empties') ?? DEFAULT_ENDGAME_EMPTIES),
    units: unitStates(bank, progress),
    coach: { strength: coachStrength(progress), gamesThisWeek: progress.gamesSince(new Date(now.getTime() - 7 * DAY)) },
    games: progress.gameHistory(),
    judgment: judgmentReport(progress),
  };
}

/** The level over your most recent positions, and over your first ones once there are twice as many to compare. */
function judgmentReport(progress: Progress): ProgressReport['judgment'] {
  const losses = progress.judgmentLosses();
  return {
    judged: losses.length,
    recent: estimate(losses.slice(-RECENT_JUDGED)),
    first: losses.length >= 2 * RECENT_JUDGED ? estimate(losses.slice(0, RECENT_JUDGED)) : null,
  };
}

export interface SessionPlan {
  date: string;
  bankAvailable: boolean;
  minutes: { warmup: number; review: number; new: number; judgment: number; endgame: number; game: number };
  warmup: VisionDrill[];
  review: Puzzle[];
  /** The unit being learned (null past the last one). */
  unit: { id: string; title: string; stage: string } | null;
  lesson: { id: string; title: string } | null;
  fresh: Puzzle[];
  /**
   * Guess the move: edge-drill questions first (reviews due, then new ones), then fresh middlegame positions from
   * tournament games, every move valued.
   */
  judgment: { edges: EdgeDrillItem[]; positions: JudgmentPosition[]; firstTime: boolean; edgesFirstTime: boolean };
  endgame: { empties: number; boards: string[]; firstTime: boolean };
  /** For a first visit: a quick check that skips the rules units you already know (null otherwise). */
  placement: Puzzle[] | null;
  /** A game day: warm-up, a short review, then a coached game and its review (no new material or endgame). */
  game: boolean;
}

/** Units reviewed on the exact same positions: memory is the point (positions from your games are too). */
const EXACT_REVIEW_UNITS = new Set(['opening-f5']);
/** A position answered at least this long ago can stand in for another card again. */
const STAND_IN_REST = 14 * 864e5;

/**
 * Reviews test the idea, not the board: a due card is shown as another position from the same unit
 * that has no card of its own and isn't in today's plan, preferably one never answered, otherwise the
 * one answered longest ago (at least two weeks back). Openings, positions from your games, and book
 * puzzles outside the curriculum are shown as they are.
 */
function standIns(cards: Puzzle[], bank: Bank, progress: Progress, taken: Set<string>, seen: Set<string>, now: Date, rnd: () => number): Puzzle[] {
  const own = progress.cardIds();
  const answered = progress.lastAnswered();
  const used = new Set([...taken, ...cards.map((c) => c.id)]);
  return cards.map((card) => {
    if (!card.unit || EXACT_REVIEW_UNITS.has(card.unit) || isGameItem(card)) return card;
    const pool = bank.puzzles.filter((p) => p.unit === card.unit && !isGameItem(p) && !used.has(p.id) && !own.has(p.id));
    const rested = (p: Puzzle) => now.getTime() - Date.parse(answered.get(p.id)!) >= STAND_IN_REST;
    const pick = shuffle(pool.filter((p) => !seen.has(p.id)), rnd)[0]
      ?? pool.filter((p) => answered.has(p.id) && rested(p)).sort((a, b) => answered.get(a.id)!.localeCompare(answered.get(b.id)!))[0];
    if (!pick) return card;
    used.add(pick.id);
    return { ...pick, reviewOf: card.id };
  });
}

/**
 * How much a question asks of you: the choices or moves to weigh (or squares to click), plus a little
 * for a busier board.
 */
export function difficulty(p: Puzzle): number {
  const moves = legalMoves(fromEngineBoard(p.board)).length;
  const base = p.input === 'choice' ? (p.choices?.length ?? 2) : Array.isArray(p.targets) ? p.targets.length
    : p.input === 'set' ? p.answer.length + moves / 2 : moves;
  return base + (64 - empties(p.board)) / 16;
}

/**
 * A unit's new questions get harder as you go: your first try gets the easiest, and by your 20th the
 * pick is at the 80th percentile of what's left. Mastery is then earned on medium questions, not
 * just the easiest ten; the hardest come back later as reviews and in the mix.
 */
const RAMP_TRIES = 20;
const RAMP_TOP = 0.8;
export function ramp(unseen: Puzzle[], tried: number, n: number): Puzzle[] {
  const left = [...unseen].sort((a, b) => difficulty(a) - difficulty(b)); // stable: ties keep their shuffled order
  const out: Puzzle[] = [];
  for (let j = 0; j < n && left.length; j++) {
    const q = Math.min(RAMP_TOP, (tried + j) / RAMP_TRIES);
    out.push(left.splice(Math.round(q * (left.length - 1)), 1)[0]!);
  }
  return out;
}

/** Reviews on a game day: the most urgent few, about 4 minutes. */
const GAME_DAY_REVIEWS = 6;

/** A game day needs at most this many games in the last few sessions: three in any seven, today's included. */
const GAME_DAY_MAX = 2;
const GAME_DAY_WINDOW = 6;

/**
 * Three sessions in seven are a coached game, once some idea is active in games: not when your last
 * session had one, and not when three of your last six did. Counting sessions rather than calendar days
 * means days off don't turn most sessions into games: daily training gets three a week, five days a
 * week about two. Decided at the day's first plan and kept for the day, so finishing the game doesn't
 * change it.
 */
export function gameDay(progress: Progress, states: UnitState[], date: string): boolean {
  const kept = JSON.parse(progress.getSetting('game-day') ?? 'null') as { date: string; game: boolean } | null;
  if (kept?.date === date) return kept.game;
  const games = progress.gameDays();
  const recent = [...progress.activeDays()].filter((d) => d < date).sort().slice(-GAME_DAY_WINDOW);
  const game = states.some((s) => s.games?.active)
    && !games.has(date) // already played one today
    && !(recent.length > 0 && games.has(recent.at(-1)!))
    && recent.filter((d) => games.has(d)).length <= GAME_DAY_MAX;
  progress.setSetting('game-day', JSON.stringify({ date, game }));
  return game;
}

/** Units a beginner who knows the rules can test out of, and how many questions each. */
export const PLACEMENT_UNITS = ['flips', 'passing', 'legal-moves'];
const PLACEMENT_PER_UNIT = 3;

function placementItems(bank: Bank, progress: Progress, rnd: () => number): Puzzle[] | null {
  if (progress.getSetting('placement') !== null || progress.lessonsDone().size > 0) return null;
  // Answers to the check's own units don't count: a check left half-way (a reload) is offered again.
  const checkable = new Set(bank.puzzles.filter((p) => p.unit && PLACEMENT_UNITS.includes(p.unit)).map((p) => p.id));
  if (progress.firstAttempts().some((a) => !checkable.has(a.itemId))) return null;
  const out: Puzzle[] = [];
  for (const unit of PLACEMENT_UNITS) {
    // A mix of kinds: for passing, a pass, a move and a final score rather than three of one.
    const kinds = new Map<string, Puzzle[]>();
    for (const p of shuffle(bank.puzzles.filter((x) => x.unit === unit && !isGameItem(x)), rnd)) {
      const k = `${p.task}|${p.answer.includes('pass')}`;
      kinds.set(k, [...(kinds.get(k) ?? []), p]);
    }
    const queues = [...kinds.values()];
    for (let i = 0; out.filter((p) => p.unit === unit).length < PLACEMENT_PER_UNIT && queues.some((q) => q.length); i++) {
      const next = queues[i % queues.length]!.shift();
      if (next) out.push(next);
    }
  }
  return out.length ? out : null;
}

export interface PlacementResult {
  id: string;
  title: string;
  right: number;
  of: number;
  placed: boolean;
}

/**
 * After the quick check: each unit with at most one wrong answer counts as mastered, and stays out of
 * the New block's mix of earlier units. Without item ids, the learner chose to start from the beginning.
 */
export function finishPlacement(bank: Bank, progress: Progress, itemIds: string[] | null): PlacementResult[] {
  if (!itemIds) {
    progress.setSetting('placement', 'skipped');
    return [];
  }
  const firsts = new Map(progress.firstAttempts().map((a) => [a.itemId, a.correct]));
  const unitOf = new Map(bank.puzzles.map((p) => [p.id, p.unit]));
  const results = PLACEMENT_UNITS.map((id) => {
    const ids = itemIds.filter((x) => unitOf.get(x) === id && firsts.has(x));
    const right = ids.filter((x) => firsts.get(x)).length;
    return { id, title: UNITS.find((u) => u.id === id)!.title, right, of: ids.length, placed: ids.length >= 2 && right >= ids.length - 1 };
  });
  for (const r of results) if (r.placed) progress.markMastered(r.id);
  progress.setSetting('placed', JSON.stringify(results.filter((r) => r.placed).map((r) => r.id)));
  progress.setSetting('placement', 'done');
  return results;
}

/** Deterministic per-day shuffling, so the plan doesn't change when the page reloads. */
function seeded(seed: string) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: T[], rnd: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const empties = (board: string) => count(fromEngineBoard(board).cells).empty;
const playable = (board: string) => {
  const pos = fromEngineBoard(board);
  return !isGameOver(pos) && legalMoves(pos).length > 0;
};

export const DEFAULT_ENDGAME_EMPTIES = 4;
export const coachStrength = (progress: Progress) => Number(progress.getSetting('coach-strength') ?? 2);
const MAX_ENDGAME_EMPTIES = 14;

/**
 * The endgame ladder: after three sessions in a row with every position solved, add two empty squares;
 * after a session with most of them wrong, step back two.
 */
export function recordEndgame(progress: Progress, correct: number, total: number, ms: number): number {
  progress.recordDrill('endgame', correct, total, ms);
  const current = Number(progress.getSetting('endgame-empties') ?? DEFAULT_ENDGAME_EMPTIES);
  const streak = Number(progress.getSetting('endgame-streak') ?? 0);
  let next = current;
  if (total > 0 && correct === total) {
    const s = streak + 1;
    if (s >= 3) {
      next = Math.min(MAX_ENDGAME_EMPTIES, current + 2);
      progress.setSetting('endgame-streak', '0');
    } else {
      progress.setSetting('endgame-streak', String(s));
    }
  } else {
    progress.setSetting('endgame-streak', '0');
    if (total > 0 && correct * 3 < total * 2) next = Math.max(DEFAULT_ENDGAME_EMPTIES, current - 2);
  }
  progress.setSetting('endgame-empties', String(next));
  return next;
}

/**
 * Guess the move: 8 fresh positions in about 5 minutes, on days without a game, once corners and X-squares are
 * done (its feedback talks in their terms). Positions answered on earlier days are never shown again: every
 * first try is a measurement.
 */
const JUDGMENT_PER_SESSION = 8;
const JUDGMENT_MINUTES = 5;
/** The edge drill: 4 quick questions (about a minute) before the positions; ones due for review come first. */
const EDGE_DRILL_PER_SESSION = 4;
const EDGE_DRILL = edgeDrillItems();
const EDGE_DRILL_BY_ID = new Map(EDGE_DRILL.map((i) => [i.id, i]));
const JUDGMENT_AFTER = ['corners', 'x-squares'];
export function judgmentOpen(states: UnitState[]): boolean {
  return JUDGMENT_AFTER.every((id) => { const st = states.find((s) => s.id === id)?.status; return st === 'mastered' || st === 'done'; });
}

export function planSession(bank: Bank, progress: Progress, now = new Date()): SessionPlan {
  const date = now.toISOString().slice(0, 10);
  const rnd = seeded(date);
  const byId = new Map(bank.puzzles.map((p) => [p.id, p]));

  // Review: due items, the ones last answered wrongly first. About 40 s each.
  const wrong = progress.lastWrong();
  // No limit before the filter: cards for items no longer in the bank stay due forever and would
  // otherwise crowd out the real reviews.
  const due = progress.due(now, -1).filter((id) => byId.has(id));
  const states = unitStates(bank, progress);
  // Not while the first-visit placement check is pending: it decides which units are known.
  const placement = placementItems(bank, progress, seeded(`${date}|placement`));
  const game = placement === null && gameDay(progress, states, date);
  const dueCards = [...due.filter((id) => wrong.has(id)), ...due.filter((id) => !wrong.has(id))]
    .slice(0, game ? GAME_DAY_REVIEWS : 12).map((id) => byId.get(id)!);
  // Guess the move: positions not answered before today (so today's plan stays the same as you answer).
  const judgedEarlier = progress.judgedBefore(date);
  const open = !game && judgmentOpen(states);
  const judgment = open ? (bank.judgment ?? []).filter((j) => !judgedEarlier.has(j.board)).slice(0, JUDGMENT_PER_SESSION) : [];
  // Edge drill: questions due for review, then unseen ones, commonest edges first. Reviews are of the same edge:
  // learning what each structure is worth is the point.
  const edgeSeen = progress.seen();
  const edgeDue = open ? progress.due(now, -1).filter((id) => EDGE_DRILL_BY_ID.has(id)).slice(0, EDGE_DRILL_PER_SESSION) : [];
  const edges = open ? [...edgeDue.map((id) => EDGE_DRILL_BY_ID.get(id)!),
    ...EDGE_DRILL.filter((i) => !edgeSeen.has(i.id)).slice(0, EDGE_DRILL_PER_SESSION - edgeDue.length)] : [];
  const judgmentMinutes = (judgment.length ? JUDGMENT_MINUTES : 0) + (edges.length ? 1 : 0);
  // Spare review minutes go to new material. With guess the move, reviews get at most 6 minutes, so New keeps 2.
  const reviewMinutes = dueCards.length === 0 ? 0 : Math.min(judgmentMinutes ? 6 : 8, Math.max(2, Math.round(dueCards.length * 0.67)));
  const newCount = game ? 0 : Math.max(2, Math.min(12, 6 + Math.floor((8 - reviewMinutes) / 1.5)) - Math.round(judgmentMinutes * 0.8));

  // New: the current unit's lesson if unread, then ~60% unseen items from it and ~40% from earlier units.
  const current = states.find((s) => s.status === 'current') ?? null;
  const seen = progress.seen();
  const unseen = (pred: (p: Puzzle) => boolean) => shuffle(bank.puzzles.filter((p) => !seen.has(p.id) && pred(p)), rnd);
  let fresh: Puzzle[];
  if (game) {
    fresh = [];
  } else if (current) {
    // Units passed in the placement check don't come back as new items: you showed you know them.
    const placed = new Set(JSON.parse(progress.getSetting('placed') ?? '[]') as string[]);
    const earlierIds = new Set(states.slice(0, states.indexOf(current)).map((s) => s.id).filter((id) => !placed.has(id)));
    const earlierAll = unseen((p) => p.unit !== undefined && earlierIds.has(p.unit));
    // ~40% from earlier units when there are enough; the current unit fills the rest.
    const mine = ramp(unseen((p) => p.unit === current.id), current.tried, newCount - Math.min(earlierAll.length, Math.floor(newCount * 0.4)));
    const earlier = earlierAll.slice(0, newCount - mine.length);
    // Two from the current unit first (right after its lesson), then alternate.
    const total = mine.length + earlier.length;
    fresh = [...mine.slice(0, 2)];
    const rest = [mine.slice(2), [...earlier]];
    for (let i = 0; fresh.length < total; i++) {
      const next = rest[i % 2]!.shift() ?? rest[(i + 1) % 2]!.shift();
      if (next) fresh.push(next);
    }
  } else {
    // Past the last unit: anything unseen, units first, then the remaining book puzzles by level.
    fresh = [...unseen((p) => p.unit !== undefined), ...unseen((p) => p.unit === undefined).sort((a, b) => a.level.localeCompare(b.level))].slice(0, newCount);
  }

  // Each review on a fresh position for the same idea (chosen after New, so the two don't overlap).
  const review = standIns(dueCards, bank, progress, new Set(fresh.map((p) => p.id)), seen, now, seeded(`${date}|review`));

  // Warm-up: real midgame positions. Busier boards once accuracy is high.
  const accuracy = Math.min(progress.drillAccuracy('legal-moves') ?? 0, progress.drillAccuracy('flips') ?? 0);
  const [lo, hi] = accuracy >= 0.9 ? [24, 44] : accuracy >= 0.7 ? [16, 32] : [10, 22];
  const midgame = shuffle(bank.boards.filter((b) => {
    const discs = 64 - empties(b);
    return discs >= lo && discs <= hi && playable(b);
  }), rnd);
  const warmup: VisionDrill[] = midgame.slice(0, 6).map((board, i) => {
    if (i % 2 === 0) return { kind: 'legal-moves', board };
    const moves = legalMoves(fromEngineBoard(board));
    return { kind: 'flips', board, move: squareName(moves[Math.floor(rnd() * moves.length)]!) };
  });

  // Endgame: positions with the current number of empties (exactly solvable by the engine).
  const target = Number(progress.getSetting('endgame-empties') ?? DEFAULT_ENDGAME_EMPTIES);
  // A game day has no endgame block: the game ends in one.
  const endgameBoards = game ? [] : shuffle(bank.boards.filter((b) => Math.abs(empties(b) - target) <= 1 && playable(b)), rnd).slice(0, 3);

  return {
    date,
    bankAvailable: bank.available,
    minutes: game ? { warmup: 2, review: reviewMinutes, new: 0, judgment: 0, endgame: 0, game: 18 - reviewMinutes }
      : { warmup: 2, review: reviewMinutes, new: 14 - reviewMinutes - judgmentMinutes, judgment: judgmentMinutes, endgame: 4, game: 0 },
    warmup,
    review,
    unit: current ? { id: current.id, title: current.title, stage: current.stage } : null,
    lesson: current && !current.lessonRead && !game ? { id: current.id, title: current.title } : null,
    fresh,
    judgment: { edges, positions: judgment, firstTime: progress.judgmentLosses().length === 0, edgesFirstTime: !EDGE_DRILL.some((i) => edgeSeen.has(i.id)) },
    endgame: { empties: target, boards: endgameBoards, firstTime: progress.drillAccuracy('endgame') === null },
    placement,
    game,
  };
}
