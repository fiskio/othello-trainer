import type { GameRecord } from '../core/trend.ts';
import type { Wheel } from '../core/wheels.ts';
import type { Analysis } from '../server/engine.ts';
import type { Judgement, Mistake } from '../server/coach.ts';
import type { ProgressReport, SessionPlan } from '../server/session.ts';
import type { PositionAnswer } from '../server/trace.ts';

export type { Analysis };

/**
 * The device build (VITE_DEVICE=1) runs the API in a worker in the browser; otherwise it's the Node server's. The
 * worker's code is only loaded, and only bundled, in the device build.
 */
const DEVICE = import.meta.env.VITE_DEVICE === '1';
const device = <T>(method: 'GET' | 'POST', url: string, body?: unknown, partial?: (v: T) => void) =>
  import('./device/client.ts').then((c) => c.deviceCall<T>(method, url, body, partial));

async function get<T>(url: string): Promise<T> {
  if (DEVICE) return device<T>('GET', url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

/** `partial`: on the device, what the route sends before its answer (the Node server sends the answer only). */
async function post<T>(url: string, body: unknown, partial?: (v: T) => void): Promise<T> {
  if (DEVICE) return device<T>('POST', url, body, partial);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data as T;
}

/** Returns null when a newer request on the same channel superseded this one. */
export async function analyze(board: string, level: number, channel: string): Promise<Analysis | null> {
  const r = await post<Analysis | { stale: true }>('/api/analyze', { board, level, channel });
  return 'stale' in r ? null : r;
}

export async function analyzeLine(boards: string[], level: number): Promise<Analysis[] | null> {
  const r = await post<{ results: Analysis[] } | { stale: true }>('/api/analyze-line', { boards, level, channel: 'line' });
  return 'stale' in r ? null : r.results;
}

// --- Training ---

export type { ProgressReport, SessionPlan };
export type { EndgameLevel, EndgamePosition, LensLesson, LensPosition, OpeningPosition, Puzzle, Trial, VisionDrill } from '../server/session.ts';
export type { LineStep, OpeningLine } from '../server/openingLines.ts';
export type { LensItem, LensProgress } from '../server/lenses.ts';
export type { Comparison, OwnProfile } from '../server/comparison.ts';
export type { Estimate, JudgmentPosition } from '../core/judgment.ts';

export async function getSession(): Promise<SessionPlan> {
  return get('/api/train/session');
}

export type { Stats } from '../server/stats.ts';
export async function getStats(): Promise<import('../server/stats.ts').Stats> {
  return get('/api/progress/stats');
}

/** Another 10 minutes after today's session (R1). */
export async function getMore(): Promise<SessionPlan> {
  return get('/api/train/more');
}

export async function getProgress(): Promise<ProgressReport> {
  return get('/api/train/progress');
}

/** `cardId`: the review card a fresh position stood in for. */
export const postAttempt = (itemId: string, correct: boolean, ms: number, answer: string, cardId?: string) =>
  post<{ due: string | null; mastered: string | null }>('/api/train/attempt', { itemId, correct, ms, answer, cardId });

export const postDrill = (kind: 'legal-moves' | 'flips' | 'reading' | 'endgame', correct: number, total: number, ms: number) =>
  post<{ ok?: boolean; empties?: number; plies?: number }>('/api/train/drill', { kind, correct, total, ms });

/** A first try at a warm-up "click every legal move": the squares given. */
export const postVision = (board: string, picked: string[]) => post<{ ok: boolean }>('/api/train/vision', { board, picked });

export const postLesson = (lessonId: string) => post<{ ok: boolean }>('/api/train/lesson', { lessonId });

/** A first try at a guess-the-move position: the discs it lost, and whether it counted (only the first try does). */
export type { PositionAnswer };
/** A guess-the-move answer, with the opponent's reply you expected (null: skipped). */
export const postJudgment = (board: string, move: string, ms: number, reply: string | null, as: { lens?: string; labelled?: boolean; endgame?: boolean; count?: number | null; opening?: boolean } = {}) =>
  post<PositionAnswer>('/api/train/judgment', { board, move, ms, reply, ...as });
/** A day's training so far on the session clock, pauses left out: the Progress page's minutes. */
export const postSessionDay = (day: string, ms: number) => post<{ ok: true }>('/api/train/time', { day, ms: Math.round(ms) });
/** A counting lesson seen: the endgame ladder won't show it again. */
export const postEndgameLesson = (depth: number) => post<{ ok: true }>('/api/train/endgame-lesson', { depth });
export type { MasterAnswer, MasterSegment } from '../server/masters.ts';
export type { MasterGame } from '../server/session.ts';
/** A guess at a master game's move. */
export const postMaster = (key: string, index: number, move: string) => post<import('../server/masters.ts').MasterAnswer>('/api/train/master', { key, index, move });
/** A move in an opening line, on a repertoire position: a miss becomes a review card. */
export const postRepertoire = (board: string, move: string) => post<{ repertoire: string; loss: number; card: boolean }>('/api/train/repertoire', { board, move });
/** A two-choice trial's answer: one of its two moves. */
export const postTrial = (board: string, picked: string, ms: number) => post<{ correct: boolean; recorded: boolean }>('/api/train/trial', { board, picked, ms });
/** The best play after a move ('pass' for a pass), to see how its loss shows. */
/** The best play after `move`; `onMoves` hears the line so far as its moves are found, where the transport can. */
export const getLine = (board: string, move: string, plies?: number, onMoves?: (line: string[]) => void) =>
  post<{ line: string[] }>('/api/train/line', { board, move, plies }, onMoves && ((r) => onMoves(r.line)));

export type { PlacementResult } from '../server/session.ts';
export const postPlacement = (itemIds: string[] | null) =>
  post<{ results: import('../server/session.ts').PlacementResult[] }>('/api/train/placement', itemIds ? { itemIds } : { skip: true });

// --- Coached games ---

export type { Judgement, Mistake };

export interface GameReview {
  avgLoss: number | null;
  previous: number | null; // the last reviewed game's average loss
  mistakes: Mistake[];
}

export const coachReview = (b: { gameId: string; color: 'black' | 'white'; moves: string }) => post<GameReview>('/api/coach/review', b);

/** A game played elsewhere, reviewed like a coached game (B8). */
export interface ImportedGame { gameId: string; moves: string; mine: number; theirs: number; over: boolean; review: GameReview }
export const importGame = (b: { moves: string; color: 'black' | 'white'; opponent?: string; rating?: number }) => post<ImportedGame>('/api/games/import', b);

export interface CoachState {
  active: { id: string; title: string }[];
  strength: number; // 1-5
  gamesThisWeek: number;
  /** Training wheels on by default: each is on until the unit teaching it is mastered. */
  wheels: Record<Wheel, boolean>;
  /** Reviewed coached games, oldest first, for the trend. */
  games: GameRecord[];
  /** S1 is done: games default to no hints, on a clock. */
  hintFree: boolean;
  /** The legal-moves unit is done: no dots on your legal moves by default, you find them. */
  findMoves: boolean;
  /** Your colour in your last 10 games. */
  colours: { black: number; white: number };
}

export async function getCoachState(): Promise<CoachState> {
  return get('/api/coach/state');
}

export const coachBot = (board: string, ply: number, lastSetupPly: number, setups: string[]) =>
  post<{ move: string; setup: string | null }>('/api/coach/bot', { board, ply, lastSetupPly, setups });

/** `wheels`: the overlays showing when the move was chosen; the checks they give away don't count. */
export const coachCheck = (b: { board: string; move: string; ply: number; gameId: string; attempt: 1 | 2; wheels: Wheel[] }) =>
  post<Judgement>('/api/coach/check', b);

export const coachGame = (b: { gameId: string; color: 'black' | 'white'; moves: string; mine: number; theirs: number }) =>
  post<{ strength: number; previous: number }>('/api/coach/game', b);
