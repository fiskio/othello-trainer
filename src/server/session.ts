import type { GameRecord } from '../core/trend.ts';
import { BLACK, WHITE, count, isGameOver, legalMoves, play, type Player, type Position } from '../core/board.ts';
import type { Concept } from '../core/concepts.ts';
import { hasGameCheck } from '../core/coach.ts';
import { MASTERY, UNITS, unitForBook } from '../core/curriculum.ts';
import { RECENT_JUDGED, estimate, lossAt, type Estimate, type JudgmentPosition } from '../core/judgment.ts';
import { lensById } from '../core/lenses.ts';
import { repertoireLine, type OpeningLine } from './openingLines.ts';
import { masterSegment, type MasterSegment } from './masters.ts';
import { REPLIES_VERSION, type Replies, type RepliesFile } from './trace.ts';
import { bandOf, openLenses, pickLensPositions, lensProgress, type LensItem, type LensProgress } from './lenses.ts';
import { STAGES, stageOf, type Stage } from './stages.ts';
import { BAND_KINDS, compareArms, ownProfile, type Comparison, type OwnProfile } from './comparison.ts';
import type { Targets } from '../core/practice.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../core/notation.ts';
import { COUNTING_LESSONS, exactValues, oneEmptyFrom, pickExample } from '../core/endgame.ts';
/** Depths of the endgame ladder that open with a counting lesson. */
const COUNTING_DEPTHS = new Set(COUNTING_LESSONS.map((l) => l.depth));
import type { Attempt, Progress } from './progress.ts';
import type { VisionFocus } from '../core/vision.ts';
import { boardVisionFocus, diagonalRich } from './vision.ts';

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
  /** Two-choice trials from rated games, in serving order (scripts/practice/trials.ts). */
  trials?: Trial[];
  /** Lens positions and each band's rates, in the books' order (scripts/practice/lenses.ts). */
  lenses?: Lens[];
  /** Endgame positions from rated games, and each band's loss by empties (scripts/practice/endgames.ts). */
  endgames?: Endgames;
  /** Opening positions, a natural sample, with the repertoire (scripts/practice/openings.ts). */
  openings?: OpeningPosition[];
  /** Master games, strongest pairings first (scripts/practice/masters.ts). */
  masters?: MasterGame[];
  /** Stored replies by position (scripts/practice/replies.ts): answers on these positions need no deep search. */
  replies?: ReadonlyMap<string, Replies>;
}

/**
 * A master game (scripts/practice/masters.ts): a tournament game between two players rated 2300+, with the winner's
 * moves to guess from ply 10, each with every legal move's value.
 */
export interface MasterGame {
  key: string;
  year: string;
  players: [string, string]; // Black, White
  ratings: [number, number];
  /** The transcript, passes left out. */
  moves: string;
  side: 'black' | 'white';
  score: [number, number]; // Black, White
  /** `ply`: moves of the transcript played before it. */
  guesses: { ply: number; board: string; values: Record<string, number> }[];
}

/**
 * A position from the first 8 moves each: every legal move's value, how common it is (rank 1: the commonest of all
 * rated games), what players rated 2100+ chose there, and the repertoire move for the 300 commonest.
 */
export interface OpeningPosition {
  board: string;
  values: Record<string, number>;
  rank: number;
  seen: number;
  choices: Record<string, number>;
  repertoire: string | null;
}

/** A last-14 position from a rated game, every legal move valued exactly. */
export interface EndgamePosition { board: string; values: Record<string, number>; empties: number }
export interface Endgames {
  positions: EndgamePosition[];
  /** Mean rating of each band, and the discs its players lose a move at each number of empties (index 1–14). */
  bandRatings: number[];
  bandLoss: (number | null)[][];
}

/** A lens position: one the idea decides, or a decoy where it misleads; `moves` are the idea's moves. */
export interface LensPosition {
  board: string;
  values: Record<string, number>;
  kind: 'decides' | 'decoy';
  moves: string[];
}

/**
 * A lens's positions, and per band (<1200, 1200–1499, 1500–1799, 1800–2099, 2100+): how often players find its
 * move where it decides, avoid it on decoys, and what getting the deciding ones right is worth a move.
 */
export interface Lens {
  id: string;
  find: (number | null)[];
  reject: (number | null)[];
  worth: number[];
  positions: LensPosition[];
}

/** A two-choice trial: the best move against a rated player's move that lost more than 2 discs (B12). */
export interface Trial {
  board: string;
  best: string;
  mistake: string;
  values: [best: number, mistake: number];
  rating: number; // the player who made the mistake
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

/**
 * The endgame ladder starts at one empty square (docs/plans/13-coach-review.md, finding 6): those positions come from
 * the two-square ones, one move on, valued by the exact solver.
 */
export function withOneEmpty(e: Endgames): Endgames {
  if (e.positions.some((p) => p.empties === 1)) return e;
  const seen = new Set<string>();
  const ones: EndgamePosition[] = [];
  for (const q of oneEmptyFrom(e.positions.filter((p) => p.empties === 2).map((p) => fromEngineBoard(p.board)))) {
    const board = toEngineBoard(q);
    if (seen.has(board)) continue;
    seen.add(board);
    ones.push({ board, values: exactValues(q), empties: 1 });
  }
  return { ...e, positions: [...ones, ...e.positions] };
}

/**
 * The bank's files as parsed JSON, each optional: the book bank (puzzles.json, diagrams.json, built from the books),
 * and the practice files under data/practice/. Node reads them from disk (bankFiles.ts), the browser fetches them.
 */
export interface BankFiles {
  bookPuzzles?: Puzzle[];
  diagrams?: Diagram[];
  practice?: { items: Puzzle[]; boards: string[] };
  judgment?: { positions: JudgmentPosition[] };
  trials?: { trials: Trial[] };
  lenses?: { lenses: Lens[] };
  endgames?: Endgames;
  openings?: { positions: OpeningPosition[] };
  masters?: { games: MasterGame[] };
  replies?: RepliesFile;
}

/** The bank the planner serves from. */
export function bankFrom(f: BankFiles): Bank {
  const hasBooks = !!f.bookPuzzles && !!f.diagrams;
  const book: Puzzle[] = hasBooks ? f.bookPuzzles!.map((x) => ({ ...bookInput(x), unit: unitForBook(x) })) : [];
  const diagrams: Diagram[] = hasBooks ? f.diagrams! : [];
  const practice = f.practice ?? { items: [], boards: [] };
  const puzzles = [...practice.items, ...book];
  return {
    available: puzzles.length > 0, hasBooks, puzzles, diagrams, boards: [...diagrams.map((x) => x.board), ...practice.boards],
    judgment: f.judgment?.positions ?? [], trials: f.trials?.trials ?? [], lenses: f.lenses?.lenses ?? [],
    endgames: f.endgames ? withOneEmpty(f.endgames) : undefined, openings: f.openings?.positions ?? [], masters: f.masters?.games ?? [],
    // Replies found by another rule than today's would give other answers than a search: left out.
    replies: new Map(f.replies?.version === REPLIES_VERSION ? Object.entries(f.replies.replies ?? {}) : []),
  };
}

/** Positions missed in coached games are review items too (ids start with "game:"). */
export const isGameItem = (p: { id: string }) => p.id.startsWith('game:');

export function withGameItems(bank: Bank, progress: Progress): Bank {
  return { ...bank, puzzles: [...bank.puzzles, ...progress.gameItems<Puzzle>()] };
}

export interface VisionDrill {
  kind: 'legal-moves' | 'flips' | 'reading';
  board: string;
  move?: string; // for 'flips': the move whose flipped discs must be found
  /** For 'reading': moves to play in your head, from `board`; then find every legal move. */
  line?: string[];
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
  /** Your endgame level at the ladder's depth (null until there are enough answers there). */
  endgameLevel: EndgameLevel | null;
  units: UnitState[];
  coach: { strength: number; gamesThisWeek: number };
  /** Reviewed coached games, oldest first, for the trend. */
  games: GameRecord[];
  /** Guess the move: positions answered, and the middlegame level they show (null until there are enough). */
  judgment: { judged: number; recent: Estimate | null; first: Estimate | null };
  /** The open lenses, oldest first, against the next band's rates. */
  lenses: LensProgress[];
  /** Your stage in each skill (B11): the band your level there is in. Endgame: null until there's a level. */
  stages: { middlegame: Stage; endgame: Stage | null; opening: Stage | null };
  /** Your opening level on the opening curve (null until there are enough opening positions). */
  openingLevel: Estimate | null;
  /** The comparison for R7.3 (B13): each lens's arm, minutes, and how fast its unlabelled losses fall. */
  comparison: Comparison;
  /** Whether your own mix of mistakes predicts your next ones better than your band's, and so steers the plan (B9). */
  ownProfile: OwnProfile;
  /** This week's traced mistakes (B3): discs lost by kind, and the ideas named most. */
  kinds: { days: number; n: number; discs: number; byKind: { kind: 'idea' | 'judgment' | 'reading'; n: number; discs: number }[]; ideas: { idea: string; n: number; discs: number }[] };
  /** What your last answers to "click every legal move" show to work on, if anything (docs/plans/13-coach-review.md). */
  vision: VisionFocus[];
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

/** The units of the path: S1. S2's ideas come back as lenses once S1 is done (docs/plans/11-shaping.md, B1, B4). */
const PATH = UNITS.filter((u) => u.stage === 'S1');

export function unitStates(bank: Bank, progress: Progress): UnitState[] {
  const mastered = progress.mastered();
  const read = progress.lessonsDone();
  const firsts = progress.firstAttempts();
  // Game items don't count towards mastery: they are reviews of your own games.
  const practice = bank.puzzles.filter((p) => p.unit && !isGameItem(p));
  const unitOfItem = new Map(practice.map((p) => [p.id, p.unit!]));
  const checks = progress.checksByUnit();
  let current = false;
  return PATH.map((u) => {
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
  seedUnitCards(bank, progress, now);
  const canServe = servable(bank, new Map(bank.puzzles.map((p) => [p.id, p])));
  return {
    streak,
    // Only cards a session can serve: items dropped from the bank or the edge drill keep their cards, and so do a
    // unit's questions from before reviews were per unit.
    dueTomorrow: progress.due(endOfTomorrow, -1).filter(canServe).length,
    endgameEmpties: endgameDepth(progress),
    endgameLevel: bank.endgames ? endgameLevel(bank.endgames, progress.endgameAnswers(), endgameDepth(progress)) : null,
    units: unitStates(bank, progress),
    coach: { strength: coachStrength(progress), gamesThisWeek: progress.gamesSince(new Date(now.getTime() - 7 * DAY)) },
    games: progress.gameHistory(),
    judgment: judgmentReport(progress),
    lenses: lensReport(bank, progress),
    stages: { middlegame: stageOf(middlegameLevel(progress)), endgame: endgameStage(bank, progress), opening: (() => { const o = openingLevel(progress); return o ? stageOf(o.below ? null : o.wof) : null; })() },
    openingLevel: openingLevel(progress),
    kinds: mistakeKinds(progress, now),
    comparison: compareArms(progress),
    ownProfile: ownProfile(progress.mistakesSince('').map((x) => x.kind), middlegameLevel(progress) ?? BEGINNER_LEVEL),
    vision: boardVisionFocus(bank, progress),
  };
}

/** How many of the commonest opening positions your repertoire covers: by your opening stage (or middlegame's). */
export function repertoireSize(progress: Progress): number {
  const o = openingLevel(progress);
  return stageOf(o && !o.below ? o.wof : middlegameLevel(progress)).repertoire;
}

/** Your opening level, on the opening curve, from opening positions (a natural sample); null until there are enough. */
export function openingLevel(progress: Progress): Estimate | null {
  return estimate(progress.openingLosses().slice(-RECENT_JUDGED), 'opening');
}

/** Your middlegame level from the guess-the-move stream; null before there are enough positions, or below the floor. */
export function middlegameLevel(progress: Progress): number | null {
  const recent = estimate(progress.judgmentLosses().slice(-RECENT_JUDGED));
  return recent && !recent.below ? recent.wof : null;
}

function endgameStage(bank: Bank, progress: Progress): Stage | null {
  const l = bank.endgames ? endgameLevel(bank.endgames, progress.endgameAnswers(), endgameDepth(progress)) : null;
  return !l ? null : l.beyond === 'below' ? STAGES[0]! : l.beyond === 'above' ? STAGES.at(-1)! : stageOf(l.wof);
}

const KIND_DAYS = 7;
export function mistakeKinds(progress: Progress, now: Date, days = KIND_DAYS): ProgressReport['kinds'] {
  const ms = progress.mistakesSince(new Date(now.getTime() - days * DAY).toISOString());
  const sum = <K extends string>(key: (m: (typeof ms)[number]) => K | null) => {
    const by = new Map<K, { n: number; discs: number }>();
    for (const m of ms) { const k = key(m); if (k === null) continue; const x = by.get(k) ?? { n: 0, discs: 0 }; x.n++; x.discs += m.loss; by.set(k, x); }
    return [...by].map(([k, x]) => ({ k, n: x.n, discs: Math.round(x.discs) })).sort((a, b) => b.discs - a.discs);
  };
  return {
    days, n: ms.length, discs: Math.round(ms.reduce((t, m) => t + m.loss, 0)),
    byKind: sum((m) => m.kind).map(({ k, n, discs }) => ({ kind: k, n, discs })),
    ideas: sum((m) => m.idea).map(({ k, n, discs }) => ({ idea: k, n, discs })).slice(0, 3),
  };
}

function lensReport(bank: Bank, progress: Progress): LensProgress[] {
  const level = middlegameLevel(progress) ?? BEGINNER_LEVEL;
  const answers = progress.lensAnswers();
  return progress.openedLenses().flatMap((o) => { const l = bank.lenses?.find((x) => x.id === o.id); return l ? [lensProgress(l, answers, level)] : []; });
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
  minutes: { warmup: number; review: number; openings: number; new: number; lenses: number; trials: number; judgment: number; endgame: number; game: number };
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
  judgment: { positions: JudgmentPosition[]; firstTime: boolean };
  /** Lens practice (B4, B5): mixed, unlabelled positions of the open lenses, with a lesson for a lens opened today. */
  lenses: { positions: LensItem[]; lesson: LensLesson | null };
  /**
   * Openings (B7): positions from the first 8 moves each; `repertoire` is how many of the commonest your repertoire
   * covers; `lines`, your repertoire played from the start, one as each colour (src/server/openingLines.ts).
   */
  /** `lesson`: the opening-principles lesson, before the first openings block (a unit's lesson that left the path). */
  openings: { positions: OpeningPosition[]; repertoire: number; firstTime: boolean; lines: OpeningLine[]; lesson: { id: string; title: string } | null };
  /** Two-choice trials (B12): real mistakes by players at your level or the band above, a few seconds each. */
  trials: { items: Trial[]; firstTime: boolean };
  /**
   * Endgame positions from rated games at the ladder's depth; without them, plain boards solved as you answer. On
   * reaching a depth with a counting lesson not seen yet, `lesson` is its worked example (src/core/endgame.ts).
   */
  endgame: { empties: number; positions: EndgamePosition[]; boards: string[]; firstTime: boolean; lesson: { depth: number; board: string } | null };
  /** For a first visit: a quick check that skips the rules units you already know (null otherwise). */
  placement: Puzzle[] | null;
  /** A game day: warm-up, a short review, then a coached game and its review (no new material or endgame). */
  game: boolean;
  /** In "Keep going" after S1: the next guesses of the master game you're on (src/server/masters.ts). */
  master: MasterSegment | null;
  /** What your last answers to "click every legal move" show to work on: shown with those questions. */
  vision: VisionFocus[];
}

/** Units reviewed on the exact same positions: memory is the point (positions from your games are too). */
const EXACT_REVIEW_UNITS = new Set(['opening-f5']);

/**
 * Reviews keep one card per unit (`unit:<id>`), due the day after the unit is mastered; each review shows a fresh
 * position from the unit. A unit's questions answered in practice schedule nothing. With a card per question, three
 * days' practice left 87 reviews due, an hour's worth, 36 of them of one unit, and 25–57 more a day. Openings,
 * positions from your games and book puzzles outside the curriculum keep a card each.
 */
const UNIT_CARD = 'unit:';
export const unitCard = (unit: string) => `${UNIT_CARD}${unit}`;
const cardUnit = (id: string) => (id.startsWith(UNIT_CARD) ? id.slice(UNIT_CARD.length) : null);
/** Whether a question's reviews go to its unit's card. */
export const reviewedByUnit = (p: Puzzle | undefined): boolean => !!p?.unit && !EXACT_REVIEW_UNITS.has(p.unit) && !isGameItem(p);

/** Records an answer to a puzzle: a unit's question moves a card only as a review (its unit's card). */
export function recordAnswer(bank: Bank, progress: Progress, a: Attempt, now = new Date()) {
  return progress.recordAttempt(a, now, !!a.cardId || !reviewedByUnit(bank.puzzles.find((p) => p.id === a.itemId)));
}

/** A card for each mastered unit, due the day after it was mastered (so a unit mastered before cards were per unit is due now). */
export function seedUnitCards(bank: Bank, progress: Progress, now = new Date()) {
  const units = new Set(bank.puzzles.filter(reviewedByUnit).map((p) => p.unit!));
  for (const [unit, at] of progress.masteredAt()) if (units.has(unit)) progress.seedCard(unitCard(unit), new Date(Date.parse(at) + DAY), now);
}

/** The cards a session can serve: unit cards with questions, and items still in the bank that keep their own card. */
function servable(bank: Bank, byId: Map<string, Puzzle>): (id: string) => boolean {
  const units = new Set(bank.puzzles.filter(reviewedByUnit).map((p) => p.unit!));
  return (id) => { const u = cardUnit(id); return u !== null ? units.has(u) : byId.has(id) && !reviewedByUnit(byId.get(id)); };
}
/** A position answered at least this long ago can stand in for another card again. */
const STAND_IN_REST = 14 * 864e5;

/**
 * Reviews test the idea, not the board: a unit's card (or an old card of one of its questions) is shown as
 * a position from the unit that has no card of its own and isn't in today's plan, preferably one never
 * answered, otherwise the one answered longest ago (at least two weeks back); a unit's card with none to
 * show is skipped. Openings, positions from your games, and book puzzles outside the curriculum are shown
 * as they are.
 */
function standIns(cards: (Puzzle | string)[], bank: Bank, progress: Progress, taken: Set<string>, seen: Set<string>, now: Date, rnd: () => number, diagonals = false): Puzzle[] {
  const own = progress.cardIds();
  const answered = progress.lastAnswered();
  const used = new Set([...taken, ...cards.map((c) => (typeof c === 'string' ? c : c.id))]);
  return cards.flatMap((c) => {
    // A unit's card: any of its questions. An item with its own card: itself, or another from its unit.
    const card = typeof c === 'string' ? { id: c, unit: cardUnit(c)! } : c;
    if (typeof c !== 'string' && (!c.unit || EXACT_REVIEW_UNITS.has(c.unit) || isGameItem(c))) return [c];
    const all = bank.puzzles.filter((p) => p.unit === card.unit && !isGameItem(p) && !used.has(p.id) && !own.has(p.id));
    // Diagonals to work on: a stand-in rich in moves along them.
    const pool = diagonals && card.unit === 'legal-moves' ? diagonalRich(all, (p) => p.board, 1) : all;
    const rested = (p: Puzzle) => now.getTime() - Date.parse(answered.get(p.id)!) >= STAND_IN_REST;
    const pick = shuffle(pool.filter((p) => !seen.has(p.id)), rnd)[0]
      ?? pool.filter((p) => answered.has(p.id) && rested(p)).sort((a, b) => answered.get(a.id)!.localeCompare(answered.get(b.id)!))[0];
    if (!pick) return typeof c === 'string' ? [] : [c];
    used.add(pick.id);
    return [{ ...pick, reviewOf: card.id }];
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
 * Three sessions in seven are a coached game, once the rules units are done (a plain game, where finding your own
 * moves is the practice: docs/plans/13-coach-review.md) or some idea is active in games: not when your last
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
  const rulesDone = PLACEMENT_UNITS.every((id) => { const st = states.find((x) => x.id === id); return !st || st.status === 'mastered' || st.status === 'done'; });
  const game = (rulesDone || states.some((s) => s.games?.active))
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

export const DEFAULT_ENDGAME_EMPTIES = 1;
/**
 * The ladder's depth. A new key: the old ladder ('endgame-empties') started at 4 empty squares with no lesson, and
 * everyone restarts at 1 with the counting lessons.
 */
const DEPTH_KEY = 'endgame-depth';
export const endgameDepth = (progress: Progress) => Number(progress.getSetting(DEPTH_KEY) ?? DEFAULT_ENDGAME_EMPTIES);
/** The deepest counting lesson you've seen (0: none). */
export const endgameTaught = (progress: Progress) => Number(progress.getSetting('endgame-taught') ?? 0);
const ENDGAMES_PER_SESSION = 3;
/** The endgame level reads your last answers near the ladder's depth, once there are enough. */
const ENDGAME_WINDOW = 30;
const ENDGAME_MIN = 15;

export interface EndgameLevel {
  empties: number; // the ladder's depth the level is read at (±1)
  n: number;
  loss: number; // your discs lost a move there
  /** The rating of players who lose as much at that depth; null beyond the bands, with `beyond` saying which way. */
  wof: number | null;
  beyond: 'below' | 'above' | null;
}

/**
 * Your endgame level (B6): your discs lost a move within one empty of the ladder's depth, against what players of
 * each band lose at those depths (scripts/practice/endgames.ts). Between two bands, the rating is interpolated.
 */
export function endgameLevel(e: Endgames, answers: { loss: number; empties: number }[], depth: number): EndgameLevel | null {
  // Depths the bands have data for (none at one empty square).
  const near = answers.filter((a) => Math.abs(a.empties - depth) <= 1 && e.bandLoss[a.empties]?.some((x) => x !== null)).slice(-ENDGAME_WINDOW);
  if (near.length < ENDGAME_MIN) return null;
  const loss = near.reduce((t, a) => t + a.loss, 0) / near.length;
  // Each band's loss over the same depths, weighted as your answers are.
  const bandLoss = e.bandRatings.map((_, b) => {
    const xs = near.map((a) => e.bandLoss[a.empties]?.[b]).filter((x): x is number => x !== null && x !== undefined);
    return xs.reduce((t, x) => t + x, 0) / Math.max(1, xs.length);
  });
  const round = (x: number) => Math.round(x * 100) / 100;
  if (loss >= bandLoss[0]!) return { empties: depth, n: near.length, loss: round(loss), wof: null, beyond: 'below' };
  if (loss <= bandLoss.at(-1)!) return { empties: depth, n: near.length, loss: round(loss), wof: null, beyond: 'above' };
  const i = bandLoss.findIndex((l, k) => k > 0 && loss >= l); // the first band that loses no more than you
  const [l0, l1, r0, r1] = [bandLoss[i - 1]!, bandLoss[i]!, e.bandRatings[i - 1]!, e.bandRatings[i]!];
  const wof = l0 === l1 ? r1 : r0 + ((l0 - loss) / (l0 - l1)) * (r1 - r0);
  return { empties: depth, n: near.length, loss: round(loss), wof: Math.round(wof / 10) * 10, beyond: null };
}
export const coachStrength = (progress: Progress) => Number(progress.getSetting('coach-strength') ?? 2);

/**
 * Reading in your head (docs/plans/12-coach-review.md): the moves of a reading drill, played at random from `pos`, with
 * no passes on the way and a choice of at least two moves at the end; null if no such line turns up.
 */
export function readingLine(pos: Position, plies: number, rnd: () => number): string[] | null {
  for (let attempt = 0; attempt < 20; attempt++) {
    let p = pos;
    const line: string[] = [];
    while (line.length < plies) {
      const ms = legalMoves(p);
      if (!ms.length) break;
      const m = ms[Math.floor(rnd() * ms.length)]!;
      line.push(squareName(m));
      p = play(p, m);
    }
    if (line.length === plies && legalMoves(p).length >= 2) return line;
  }
  return null;
}

export const DEFAULT_READING_PLIES = 2;
const MAX_READING_PLIES = 6;
export const readingPlies = (progress: Progress) => Number(progress.getSetting('reading-plies') ?? DEFAULT_READING_PLIES);

/**
 * The reading ladder, like the endgame's: after two warm-ups in a row with every reading drill right, a move more to
 * picture; after one with none right, a move fewer.
 */
export function recordReading(progress: Progress, correct: number, total: number, ms: number): number {
  progress.recordDrill('reading', correct, total, ms);
  const current = readingPlies(progress);
  const streak = Number(progress.getSetting('reading-streak') ?? 0);
  let next = current;
  if (total > 0 && correct === total) {
    if (streak + 1 >= 2) { next = Math.min(MAX_READING_PLIES, current + 1); progress.setSetting('reading-streak', '0'); }
    else progress.setSetting('reading-streak', String(streak + 1));
  } else {
    progress.setSetting('reading-streak', '0');
    if (total > 0 && correct === 0) next = Math.max(1, current - 1);
  }
  progress.setSetting('reading-plies', String(next));
  return next;
}
const MAX_ENDGAME_EMPTIES = 14;
/** The ladder reads your last answers at its depth, since you reached it: up after 8 of 10 right, down below half. */
const LADDER_WINDOW = 10;
const LADDER_UP = 8;
const LADDER_DOWN_MIN = 6;

/**
 * The endgame ladder (docs/plans/13-coach-review.md, finding 6), after each endgame block: an answer is right when the
 * move is the best and your count of it is right. With 8 of your last 10 right at this depth, one empty square
 * more; with fewer than half of at least 6 right, one fewer.
 */
export function recordEndgame(progress: Progress, correct: number, total: number, ms: number, now = new Date()): number {
  progress.recordDrill('endgame', correct, total, ms, now);
  const current = endgameDepth(progress);
  const since = progress.getSetting('endgame-depth-since') ?? '';
  const window = progress.endgameAnswers().filter((a) => a.empties === current && a.at >= since).slice(-LADDER_WINDOW);
  const right = window.filter((a) => a.loss === 0 && a.counted === true).length;
  let next = current;
  if (window.length >= LADDER_WINDOW && right >= LADDER_UP) next = Math.min(MAX_ENDGAME_EMPTIES, current + 1);
  else if (window.length >= LADDER_DOWN_MIN && right * 2 < window.length) next = Math.max(DEFAULT_ENDGAME_EMPTIES, current - 1);
  if (next !== current) progress.setSetting('endgame-depth-since', now.toISOString());
  progress.setSetting(DEPTH_KEY, String(next));
  return next;
}

/** A counting lesson seen: the ladder won't show it again. */
export function recordEndgameTaught(progress: Progress, depth: number) {
  if (depth > endgameTaught(progress)) progress.setSetting('endgame-taught', String(depth));
}

/**
 * Guess the move: 8 fresh positions in about 5 minutes, on days without a game, once corners and X-squares are
 * done (its feedback talks in their terms). Positions answered on earlier days are never shown again: every
 * first try is a measurement.
 */
const JUDGMENT_PER_SESSION = 8;
const JUDGMENT_MINUTES = 5;
/**
 * The edge drill: 4 quick questions (about a minute) before the positions; ones due for review come first. It opens
 * after quiet moves, since one of its choices is "the quietest move elsewhere".
 */
const JUDGMENT_AFTER = ['corners', 'x-squares'];
/** Two-choice trials: about 15 in 2 minutes, opening with guess the move. */
const TRIALS_PER_SESSION = 15;
const TRIALS_MINUTES = 2;
/** Below the scale's floor, or before there is a level, trials come from players around this rating. */
const BEGINNER_LEVEL = 1150;

/**
 * Unseen trials made by players at `level` or the band above (−150 to +300 points): the decisions people at your
 * level get wrong. When there are too few, the nearest ratings fill in.
 */
export function pickTrials(all: Trial[], level: number, seen: Set<string>, n = TRIALS_PER_SESSION): Trial[] {
  const fresh = all.filter((t) => !seen.has(t.board));
  const near = fresh.filter((t) => t.rating >= level - 150 && t.rating < level + 300);
  if (near.length >= n) return near.slice(0, n);
  const taken = new Set(near), mid = level + 75;
  return [...near, ...fresh.filter((t) => !taken.has(t)).sort((a, b) => Math.abs(a.rating - mid) - Math.abs(b.rating - mid))].slice(0, n);
}
/** A newly opened lens: its idea in words, one position it decides and one where it misleads. */
export interface LensLesson { id: string; title: string; text: string; decides: LensPosition | null; decoy: LensPosition | null }
function lessonFor(lens: Lens): LensLesson {
  const d = lensById(lens.id)!;
  // From the end of its list: practice serves from the start.
  const last = (kind: LensPosition['kind']) => [...lens.positions].reverse().find((p) => p.kind === kind) ?? null;
  return { id: lens.id, title: d.title, text: d.lesson, decides: last('decides'), decoy: last('decoy') };
}
const passed = (states: UnitState[], ids: string[]) => ids.every((id) => { const st = states.find((s) => s.id === id)?.status; return st === 'mastered' || st === 'done'; });
export const judgmentOpen = (states: UnitState[]) => passed(states, JUDGMENT_AFTER);

/**
 * Where your discs go (B9): the endgame's share of the discs a game you'd gain by bringing each skill to one band
 * (300 points) above your best one, read on the curves at your level in each (15 middlegame and 7 endgame moves a
 * game), so a lagging skill gets more time; and this week's share of mistake discs that were idea mistakes, which
 * lenses train. Without data: your middlegame level for the endgame too, and an even split of kinds.
 */
/**
 * The discs a game you'd gain in each skill by bringing it to one band (300 points) above your best skill, read on
 * the curves at your level in each (8 opening, 15 middlegame and 7 endgame moves a game). Without a level, your
 * middlegame's (or a beginner's).
 */
export function skillGains(bank: Bank, progress: Progress): { target: number; opening: number; middlegame: number; endgame: number } {
  const mid = middlegameLevel(progress) ?? BEGINNER_LEVEL;
  const o = openingLevel(progress);
  const open = o && !o.below ? o.wof : mid;
  const e = bank.endgames ? endgameLevel(bank.endgames, progress.endgameAnswers(), endgameDepth(progress)) : null;
  const end = !e ? mid : e.beyond === 'below' ? 1000 : e.beyond === 'above' ? 2300 : e.wof!;
  const target = Math.max(mid, end, open) + 300;
  const gain = (level: number, phase: 'middlegame' | 'endgame' | 'opening', moves: number) => Math.max(0, lossAt(level, phase) - lossAt(target, phase)) * moves;
  return { target, opening: gain(open, 'opening', 8), middlegame: gain(mid, 'middlegame', 15), endgame: gain(end, 'endgame', 7) };
}

export function discShares(bank: Bank, progress: Progress, now = new Date()): { endgame: number; opening: number; ideas: number } {
  const mid = middlegameLevel(progress) ?? BEGINNER_LEVEL;
  const { opening: go, middlegame: gm, endgame: ge } = skillGains(bank, progress);
  const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
  // Your own mix steers only once it predicts your mistakes better than your band's (B9); until then, the band's.
  const k = mistakeKinds(progress, now);
  const own = ownProfile(progress.mistakesSince('').map((x) => x.kind), mid);
  const ideas = own.steers && k.discs ? (k.byKind.find((x) => x.kind === 'idea')?.discs ?? 0) / k.discs : BAND_KINDS[bandOf(mid)]!.idea;
  return {
    endgame: gm + ge ? clamp(ge / (gm + ge), 0.15, 0.4) : 0.2,
    opening: gm + ge + go ? clamp(go / (gm + ge + go), 0.1, 0.3) : 0.15,
    ideas: clamp(ideas, 0.3, 0.7),
  };
}

/**
 * New units, or lenses after the Foundations, get at least this many minutes: they are the curriculum. Left to what
 * the other blocks didn't take, they got 2 of 20, and the curriculum would have taken over a year at a session a day.
 */
export const CURRICULUM_MINUTES = 6;

/** The flexible minutes (after warm-up and reviews) by block: the endgame by its share, guess the move fixed, the rest
 * to new units or lenses and quick trials, split by kinds after the Foundations. The curriculum's floor comes from
 * the trials first, then a minute at a time from the larger of the endgame and openings, down to 2 each. */
export function allocate(flexible: number, o: { judgment: boolean; trials: boolean; lenses: boolean; endgame: boolean; openings: boolean; shares: { endgame: number; opening: number; ideas: number } }) {
  const openings = o.openings ? Math.min(5, Math.max(2, Math.round(flexible * o.shares.opening))) : 0;
  const after = flexible - openings;
  const endgame = o.endgame ? Math.min(8, Math.max(2, Math.round(after * o.shares.endgame))) : 0;
  const judgment = o.judgment ? JUDGMENT_MINUTES : 0;
  const rest = Math.max(0, after - endgame - judgment);
  const a = { openings, endgame, judgment, trials: 0, main: rest };
  if (o.trials && !o.lenses) { a.trials = Math.min(rest, TRIALS_MINUTES); a.main = Math.max(0, rest - TRIALS_MINUTES); }
  // Short of time, lenses first: after the Foundations they are the curriculum.
  else if (o.trials && rest >= 4) { a.main = Math.min(rest - 2, Math.max(2, Math.round(rest * o.shares.ideas))); a.trials = rest - a.main; }
  const fromTrials = Math.min(a.trials, Math.max(0, CURRICULUM_MINUTES - a.main));
  a.trials -= fromTrials; a.main += fromTrials;
  while (a.main < CURRICULUM_MINUTES) {
    const k = a.endgame >= a.openings ? 'endgame' : 'openings';
    if (a[k] <= 2) break;
    a[k]--; a.main++;
  }
  return a;
}

/**
 * Today's session. `extra`: another 10 minutes after it ("Keep going", R1): no warm-up or reviews, only positions
 * never answered, and no new lens opened.
 */
export function planSession(bank: Bank, progress: Progress, now = new Date(), opts: { extra?: boolean } = {}): SessionPlan {
  const extra = !!opts.extra;
  const date = now.toISOString().slice(0, 10);
  const rnd = seeded(date);
  const byId = new Map(bank.puzzles.map((p) => [p.id, p]));

  // Review: due items, the ones last answered wrongly first. About 40 s each.
  const wrong = progress.lastWrong();
  // No limit before the filter: cards for items no longer in the bank stay due forever and would
  // otherwise crowd out the real reviews.
  seedUnitCards(bank, progress, now);
  const due = progress.due(now, -1).filter(servable(bank, byId));
  const states = unitStates(bank, progress);
  // Not while the first-visit placement check is pending: it decides which units are known.
  const placement = extra ? null : placementItems(bank, progress, seeded(`${date}|placement`));
  const game = !extra && placement === null && gameDay(progress, states, date);
  const dueCards = extra ? [] : [...due.filter((id) => wrong.has(id)), ...due.filter((id) => !wrong.has(id))]
    .slice(0, game ? GAME_DAY_REVIEWS : 12).map((id) => byId.get(id) ?? id);
  // Positions not answered before today, so today's plan stays the same as you answer; for more, never answered.
  const until = extra ? '9999-12-31' : date;
  const judgedEarlier = progress.judgedBefore(until);
  const open = !game && judgmentOpen(states);
  const level = middlegameLevel(progress) ?? BEGINNER_LEVEL;
  const passed = new Set(states.filter((st) => st.status === 'mastered' || st.status === 'done').map((st) => st.id));
  const s1Done = passed.size === states.length;
  const lensesOn = !game && placement === null && !!bank.lenses?.length;
  // Lenses (B4, B5): each opens once the Foundations unit it builds on is mastered; after the Foundations, they take
  // the New block's place. A lens opened today brings its lesson.
  const lensState = !lensesOn ? { open: [] as string[], opened: null }
    : extra ? { open: progress.openedLenses().map((o) => o.id), opened: null } : openLenses(bank.lenses!, progress, level, now, { passed, foundations: s1Done });
  const opened = progress.openedLenses().at(-1);
  const lessonLens = extra ? null : lensState.opened ?? (opened && opened.opened.slice(0, 10) === date && lensState.open.includes(opened.id) ? opened.id : null);
  const lensLesson = lessonLens ? lessonFor(bank.lenses!.find((l) => l.id === lessonLens)!) : null;
  // Reviews: about 40 s each, at most 6 minutes with guess the move, 8 without.
  const reviewMinutes = dueCards.length === 0 ? 0 : Math.min(open ? 6 : 8, Math.max(2, Math.round(dueCards.length * 0.67)));
  // Openings (B7): after S1, positions from the first 8 moves each, never answered, in their natural-sample order.
  const openingsOn = !game && placement === null && s1Done && !!bank.openings?.length;
  const repertoire = repertoireSize(progress);
  // Endgame (B6): unseen last-14 positions of rated games at the ladder's depth; without those, plain boards within
  // one empty square of it, solved as you answer. A game day has no endgame block: the game ends in one.
  const target = endgameDepth(progress);
  const atDepth = (bank.endgames?.positions ?? []).filter((p) => p.empties === target);
  // A depth with a counting lesson you haven't seen: the lesson first, on a worked example kept out of the items.
  const lessonBoard = game || extra || target <= endgameTaught(progress) || !COUNTING_DEPTHS.has(target) ? null
    : (() => { const ex = pickExample(atDepth.slice(0, 200).map((p) => fromEngineBoard(p.board)), target); return ex ? toEngineBoard(ex) : null; })();
  const endgameReal = game ? [] : atDepth.filter((p) => !judgedEarlier.has(p.board) && p.board !== lessonBoard);
  const endgamePlain = game || endgameReal.length || extra ? [] : shuffle(bank.boards.filter((b) => Math.abs(empties(b) - target) <= 1 && playable(b)), rnd);
  // The warm-up drills (find every move, which discs flip) wait until the rules units that teach them are done; until
  // then its 2 minutes go to the rest.
  const rulesDone = PLACEMENT_UNITS.every((id) => { const st = states.find((x) => x.id === id); return !st || st.status === 'mastered' || st.status === 'done'; });
  const warmOn = !extra && rulesDone;
  // B9: the rest follows where your discs go.
  // Keep going after S1 opens with the next moves of a master game.
  const master = extra && s1Done && !game ? masterSegment(bank, progress) : null;
  const m = allocate(extra ? 10 - (master?.minutes ?? 0) : (warmOn ? 18 : 20) - reviewMinutes, {
    judgment: open && !!bank.judgment?.length, trials: open && !!bank.trials?.length, lenses: s1Done && lensState.open.length > 0, endgame: endgameReal.length + endgamePlain.length > 0,
    openings: openingsOn,
    shares: discShares(bank, progress, now),
  });
  const judgment = m.judgment ? (bank.judgment ?? []).filter((j) => !judgedEarlier.has(j.board)).slice(0, JUDGMENT_PER_SESSION) : [];
  const judgmentMinutes = judgment.length ? m.judgment : 0;
  const trials = m.trials ? pickTrials(bank.trials ?? [], level, progress.trialsBefore(until), Math.round(m.trials * 7.5)) : [];
  const trialMinutes = trials.length ? m.trials : 0;
  const arms = Object.fromEntries(progress.openedLenses().map((o) => [o.id, o.arm]));
  // New: about 75 s a question; a lens position about 55 s. While a unit is being learned, open lenses take the
  // earlier units' share of New (about 40%): those units' ideas, on tournament positions.
  const current = states.find((s) => s.status === 'current') ?? null;
  const newAll = game ? 0 : Math.max(2, Math.round(m.main * 0.8));
  const withUnit = !!current && !game && lensState.open.length > 0;
  const newCount = withUnit ? newAll - Math.floor(newAll * 0.4) : newAll;
  const lensCount = withUnit ? Math.max(2, Math.ceil((m.main * 60 - newCount * 75) / 55)) : Math.max(4, Math.round(m.main * 1.1));
  const lensItems = lensState.open.length ? pickLensPositions(bank.lenses ?? [], lensState.open, judgedEarlier, level, progress.lensAnswers(), lensCount, arms) : [];
  const lensMinutes = withUnit && lensItems.length ? Math.round((lensItems.length * 55) / 60) : 0;
  // About 45 s an opening position.
  const openingItems = m.openings ? (bank.openings ?? []).filter((p) => !judgedEarlier.has(p.board)).slice(0, Math.max(2, Math.round(m.openings * 1.3))) : [];
  // Two lines first, one as each colour, the colour that starts alternating by day; not in "Keep going".
  const lineRnd = seeded(`${date}|lines`);
  const colours: Player[] = lineRnd() < 0.5 ? [BLACK, WHITE] : [WHITE, BLACK];
  const lines = openingItems.length && !extra
    ? colours.map((c) => repertoireLine(bank.openings!, repertoire, c, lineRnd)).filter((l): l is OpeningLine => l !== null) : [];

  // New: the current unit's lesson if unread, then ~60% unseen items from it and ~40% from earlier units (none while
  // lenses are open: they practise the earlier units' ideas).
  const seen = progress.seen();
  // Board vision: with diagonals to work on, the positions richest in moves along them, until the gap closes.
  const vision = boardVisionFocus(bank, progress);
  const diagonals = vision.some((f) => f.kind === 'diagonals');
  const unseen = (pred: (p: Puzzle) => boolean) => shuffle(bank.puzzles.filter((p) => !seen.has(p.id) && pred(p)), rnd);
  let fresh: Puzzle[];
  if (game) {
    fresh = [];
  } else if (current) {
    // Units passed in the placement check don't come back as new items: you showed you know them.
    const placed = new Set(JSON.parse(progress.getSetting('placed') ?? '[]') as string[]);
    const earlierIds = new Set(states.slice(0, states.indexOf(current)).map((s) => s.id).filter((id) => !placed.has(id)));
    const earlierAll = lensItems.length ? [] : unseen((p) => p.unit !== undefined && earlierIds.has(p.unit));
    // ~40% from earlier units when there are enough; the current unit fills the rest.
    const mineAll = unseen((p) => p.unit === current.id);
    const mine = ramp(diagonals && current.id === 'legal-moves' ? diagonalRich(mineAll, (p) => p.board, newCount) : mineAll,
      current.tried, newCount - Math.min(earlierAll.length, Math.floor(newCount * 0.4)));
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
    // Past the Foundations: lenses take the New block's time.
    fresh = [];
  }

  // Each review on a fresh position for the same idea (chosen after New, so the two don't overlap).
  const review = standIns(dueCards, bank, progress, new Set(fresh.map((p) => p.id)), seen, now, seeded(`${date}|review`), diagonals);

  // Warm-up: real midgame positions. Busier boards once accuracy is high.
  const accuracy = Math.min(progress.drillAccuracy('legal-moves') ?? 0, progress.drillAccuracy('flips') ?? 0);
  const [lo, hi] = accuracy >= 0.9 ? [24, 44] : accuracy >= 0.7 ? [16, 32] : [10, 22];
  const midgame = shuffle(bank.boards.filter((b) => {
    const discs = 64 - empties(b);
    return discs >= lo && discs <= hi && playable(b);
  }), rnd);
  // Every third drill is read in your head: a few moves to picture, at the reading ladder's depth.
  const plies = readingPlies(progress);
  // "Click every legal move" on the boards richest in diagonal moves while those are the focus.
  const rich = warmOn && diagonals ? diagonalRich(midgame.slice(0, 40), (b) => b, 6) : [];
  const warmup: VisionDrill[] = midgame.slice(0, warmOn ? 6 : 0).map((board, i) => {
    const line = i % 3 === 2 ? readingLine(fromEngineBoard(board), plies, rnd) : null;
    if (line) return { kind: 'reading', board, line };
    if (i % 2 === 0) return { kind: 'legal-moves', board: rich[i] ?? board };
    const moves = legalMoves(fromEngineBoard(board));
    return { kind: 'flips', board, move: squareName(moves[Math.floor(rnd() * moves.length)]!) };
  });

  // About 35 s a position at one empty square, 12 s more for each square after that.
  const endgameCount = Math.min(10, Math.max(2, Math.round((m.endgame * 60) / (23 + 12 * target))));
  const endgamePositions = m.endgame ? endgameReal.slice(0, endgameCount) : [];
  const endgameBoards = m.endgame ? endgamePlain.slice(0, endgameCount) : [];

  return {
    date,
    bankAvailable: bank.available,
    minutes: game ? { warmup: 2, review: reviewMinutes, openings: 0, new: 0, lenses: 0, trials: 0, judgment: 0, endgame: 0, game: 18 - reviewMinutes }
      : {
        warmup: warmOn ? 2 : 0, review: reviewMinutes, openings: openingItems.length ? m.openings : 0,
        // After the Foundations the New block's time goes to lenses (before, open lenses take their share of it); guess
        // the move's or the trials' unused minutes go there too.
        new: lensItems.length && !withUnit ? 0 : m.main - lensMinutes + m.judgment - judgmentMinutes + m.trials - trialMinutes + m.openings - (openingItems.length ? m.openings : 0),
        lenses: !lensItems.length ? 0 : withUnit ? lensMinutes : m.main + m.judgment - judgmentMinutes + m.trials - trialMinutes + m.openings - (openingItems.length ? m.openings : 0),
        trials: trialMinutes, judgment: judgmentMinutes, endgame: m.endgame, game: 0,
      },
    warmup,
    review,
    unit: current ? { id: current.id, title: current.title, stage: current.stage } : null,
    lesson: current && !current.lessonRead && !game && !extra ? { id: current.id, title: current.title } : null,
    fresh,
    judgment: { positions: judgment, firstTime: progress.judgmentLosses().length === 0 },
    lenses: { positions: lensItems, lesson: lensLesson },
    trials: { items: trials, firstTime: progress.trialCount() === 0 },
    openings: { positions: openingItems, repertoire, firstTime: progress.openingLosses().length === 0, lines,
      lesson: openingItems.length && !extra && !progress.lessonsDone().has('opening-principles') ? { id: 'opening-principles', title: UNITS.find((u) => u.id === 'opening-principles')!.title } : null },
    master,
    endgame: { empties: target, positions: endgamePositions, boards: endgameBoards, firstTime: progress.drillAccuracy('endgame') === null,
      lesson: m.endgame && lessonBoard ? { depth: target, board: lessonBoard } : null },
    placement,
    game,
    vision,
  };
}
