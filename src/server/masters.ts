import { fromEngineBoard, parseSquare } from '../core/notation.ts';
import type { Comparison } from '../core/compare.ts';
import type { ValuesFn } from './coach.ts';
import type { Progress } from './progress.ts';
import type { Bank, MasterGame } from './session.ts';
import { comparison, type Replies } from './trace.ts';

/**
 * Master games (PLAN module 8; docs/plans/12-coach-review.md): you guess the winner's moves through a whole game
 * between two players rated 2300+, a few at a time, in "Keep going" rounds, continuing where you left off. Not part
 * of any level: these aren't a natural sample of positions. What's kept is how often you matched the master, and the
 * discs your guesses lost against the master's.
 */

/** Guesses a round. */
export const MASTER_GUESSES = 8;
/** Minutes a round takes from Keep going's 10. */
const MASTER_MINUTES = 4;

export interface MasterRecord {
  /** The game you're on, and the index of its next guess. */
  key: string;
  next: number;
  matched: number;
  guessed: number;
  lost: number; // discs your guesses lost
  masterLost: number; // discs the master's moves lost at the same positions
  /** Games finished, oldest first. */
  done: string[];
}

export interface MasterSegment {
  game: MasterGame;
  /** The first guess this round, and how many it has. */
  from: number;
  count: number;
  minutes: number;
  record: MasterRecord;
}

const SETTING = 'master-game';

export function masterRecord(progress: Progress): MasterRecord | null {
  return JSON.parse(progress.getSetting(SETTING) ?? 'null') as MasterRecord | null;
}

/** The game you're on (or the next one, strongest pairings first), from its next guess; null without games. */
export function masterSegment(bank: Bank, progress: Progress): MasterSegment | null {
  const games = bank.masters ?? [];
  if (!games.length) return null;
  let r = masterRecord(progress);
  let game = r ? games.find((g) => g.key === r!.key) : undefined;
  if (!r || !game || r.next >= game.guesses.length) {
    const done = r ? [...new Set([...r.done, ...(game && r.next >= game.guesses.length ? [game.key] : [])])] : [];
    game = games.find((g) => !done.includes(g.key)) ?? games[0]!;
    r = { key: game.key, next: 0, matched: 0, guessed: 0, lost: 0, masterLost: 0, done };
    progress.setSetting(SETTING, JSON.stringify(r));
  }
  return { game, from: r.next, count: Math.min(MASTER_GUESSES, game.guesses.length - r.next), minutes: MASTER_MINUTES, record: r };
}

export interface MasterAnswer {
  loss: number;
  /** The master's move here, and what it lost. */
  master: string;
  masterLoss: number;
  /** The engine's best moves. */
  best: string[];
  /** Your move against the master's, side by side, when they differ. */
  compare: Comparison | null;
  record: MasterRecord;
}

/**
 * A guess at a master game's move. The first answer at the guess you're on moves the record on; answering an earlier
 * one again (after a reload) changes nothing.
 */
/** `stored`: the guess's stored replies (scripts/practice/replies.ts). */
export async function answerMaster(progress: Progress, game: MasterGame, index: number, move: string, evaluate: ValuesFn, stored?: Replies): Promise<MasterAnswer> {
  const guess = game.guesses[index];
  if (!guess || guess.values[move] === undefined) throw new Error('not a legal move at that guess');
  const top = Math.max(...Object.values(guess.values));
  const master = game.moves.slice(guess.ply * 2, guess.ply * 2 + 2);
  const loss = top - guess.values[move]!;
  const masterLoss = top - (guess.values[master] ?? top);
  const best = Object.entries(guess.values).filter(([, v]) => v === top).map(([m]) => m);
  const pos = fromEngineBoard(guess.board);
  const compare = move === master ? null : await comparison(pos, parseSquare(move), parseSquare(master), evaluate, undefined, stored);
  let record = masterRecord(progress);
  if (record && record.key === game.key && record.next === index) {
    record = { ...record, next: index + 1, guessed: record.guessed + 1, matched: record.matched + (move === master ? 1 : 0), lost: record.lost + loss, masterLost: record.masterLost + masterLoss };
    progress.setSetting(SETTING, JSON.stringify(record));
  }
  return { loss, master, masterLoss, best, compare, record: record ?? { key: game.key, next: index + 1, matched: 0, guessed: 0, lost: 0, masterLost: 0, done: [] } };
}
