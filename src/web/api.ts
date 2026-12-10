import type { GameRecord } from '../core/trend.ts';
import type { Wheel } from '../core/wheels.ts';
import type { Analysis } from '../server/engine.ts';
import type { Judgement, Mistake } from '../server/coach.ts';
import type { ProgressReport, SessionPlan } from '../server/session.ts';

export type { Analysis };

async function post<T>(url: string, body: unknown): Promise<T> {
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
export type { Puzzle, VisionDrill } from '../server/session.ts';
export type { Estimate, JudgmentPosition } from '../core/judgment.ts';

export async function getSession(): Promise<SessionPlan> {
  const res = await fetch('/api/train/session');
  if (!res.ok) throw new Error(`session: ${res.status}`);
  return res.json();
}

export async function getProgress(): Promise<ProgressReport> {
  const res = await fetch('/api/train/progress');
  if (!res.ok) throw new Error(`progress: ${res.status}`);
  return res.json();
}

/** `cardId`: the review card a fresh position stood in for. */
export const postAttempt = (itemId: string, correct: boolean, ms: number, answer: string, cardId?: string) =>
  post<{ due: string; mastered: string | null }>('/api/train/attempt', { itemId, correct, ms, answer, cardId });

export const postDrill = (kind: 'legal-moves' | 'flips' | 'endgame', correct: number, total: number, ms: number) =>
  post<{ ok?: boolean; empties?: number }>('/api/train/drill', { kind, correct, total, ms });

export const postLesson = (lessonId: string) => post<{ ok: boolean }>('/api/train/lesson', { lessonId });

/** A first try at a guess-the-move position: the discs it lost, and whether it counted (only the first try does). */
export const postJudgment = (board: string, move: string, ms: number) =>
  post<{ loss: number; recorded: boolean }>('/api/train/judgment', { board, move, ms });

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

export interface CoachState {
  active: { id: string; title: string }[];
  strength: number; // 1-5
  gamesThisWeek: number;
  /** Training wheels on by default: each is on until the unit teaching it is mastered. */
  wheels: Record<Wheel, boolean>;
  /** Reviewed coached games, oldest first, for the trend. */
  games: GameRecord[];
}

export async function getCoachState(): Promise<CoachState> {
  const res = await fetch('/api/coach/state');
  if (!res.ok) throw new Error(`coach: ${res.status}`);
  return res.json();
}

export const coachBot = (board: string, ply: number, lastSetupPly: number, setups: string[]) =>
  post<{ move: string; setup: string | null }>('/api/coach/bot', { board, ply, lastSetupPly, setups });

/** `wheels`: the overlays showing when the move was chosen; the checks they give away don't count. */
export const coachCheck = (b: { board: string; move: string; ply: number; gameId: string; attempt: 1 | 2; wheels: Wheel[] }) =>
  post<Judgement>('/api/coach/check', b);

export const coachGame = (b: { gameId: string; color: 'black' | 'white'; moves: string; mine: number; theirs: number }) =>
  post<{ strength: number; previous: number }>('/api/coach/game', b);
