import { sha1Hex } from '../core/sha1.ts';
import { BLACK, count, isGameOver, legalMoves, pass, play, type Position } from '../core/board.ts';
import type { Values } from '../core/coach.ts';
import { levelOf, type Concept } from '../core/concepts.ts';
import { edgeChange } from '../core/edges.ts';
import { moveFacts, type Comparison } from '../core/compare.ts';
import { compareMoves, recommended } from '../core/explain.ts';
import { lossOf, type JudgmentPosition } from '../core/judgment.ts';
import { fromEngineBoard, parseSquare, squareName, toEngineBoard } from '../core/notation.ts';
import type { ValuesFn } from './coach.ts';
import type { Progress } from './progress.ts';
import type { Puzzle } from './session.ts';

/**
 * Method B's mistake trace and review cap (docs/plans/11-shaping.md, B3 and B10; evidence in
 * docs/plans/11-spike-b3-tracer.md). A mistake loses more than 2 discs, the line the app calls "close".
 */
export const MISTAKE = 2;

export type MistakeKind = 'idea' | 'judgment' | 'reading';
export interface Trace {
  kind: MistakeKind;
  /** The explainer's unit for an idea mistake ('corners', 'pqm', 'mobility', …); null otherwise. */
  idea: string | null;
  /** The idea points at the move: following it fixed 79–91% of the mistakes it was named for. */
  reliable: boolean;
}

/** The explainer's ideas a trace can name, and the ones whose name points at the move (the rest narrow the choice). */
const TRACED = new Set(['wipeouts', 'corners', 'x-squares', 'c-squares', 'threat-check', 'regions', 'pqm', 'mobility', 'quiet']);
const RELIABLE = new Set(['wipeouts', 'corners', 'pqm']);
const argmax = (v: Values) => [...v].reduce((a, b) => (b[1] > a[1] ? b : a))[0];

/**
 * Why a move lost: the idea the explainer names (an edge structure typically 4+ discs worse counts too); otherwise
 * judgment if engine level 1, an evaluation with no search, already sees the loss; otherwise reading.
 */
export async function traceMistake(pos: Position, move: number, values: Values, evaluate: ValuesFn): Promise<Trace> {
  const top = Math.max(...values.values());
  const rec = recommended([...values].filter(([, v]) => v === top).map(([m]) => m), values);
  const units = compareMoves(pos, move, rec).map((r) => r.unit).filter((u): u is string => !!u && TRACED.has(u));
  const ce = edgeChange(pos, move)?.change, be = edgeChange(pos, rec)?.change ?? 0;
  if (ce !== undefined && ce !== null && ce - be <= -4) units.push('edges');
  if (units.length) return { kind: 'idea', idea: units[0]!, reliable: RELIABLE.has(units[0]!) };
  const v1 = await evaluate(toEngineBoard(pos), 1);
  const gap = v1?.has(rec) && v1.has(move) ? v1.get(rec)! - v1.get(move)! : 0;
  return { kind: gap >= MISTAKE ? 'judgment' : 'reading', idea: null, reliable: false };
}

/**
 * Exact with 14 or fewer empty squares, else level 16: the guess-the-move pool's own level. `rest` lowers the level
 * above 14 empties for the moves of a line after the first (the phone plays lines out at 12).
 */
export const lineLevel = (p: Position, rest = 16) => (count(p.cells).empty <= 14 ? 60 : rest);

/**
 * Replies worked out ahead (scripts/practice/replies.ts, docs/plans/14-slices.md V3): for one position, the opponent's
 * best reply to each move, as `bestReply` would find it. Moves after which they pass, or the game ends, have none.
 */
export type Replies = Readonly<Record<string, string>>;
/** The rule stored replies were found by; a file found by another is ignored. 1: `lineLevel`, 8 threads, the book. */
export const REPLIES_VERSION = 1;
/** data/practice/replies.json: stored replies by position (engine board). */
export interface RepliesFile { source: string; version: number; replies: Record<string, Record<string, string>> }

/** The opponent's best reply to `move`: null when they must pass (pass: true) or the game is over. */
export async function bestReply(pos: Position, move: number, evaluate: ValuesFn, stored?: Replies): Promise<{ reply: number | null; pass: boolean }> {
  const after = play(pos, move);
  if (isGameOver(after)) return { reply: null, pass: false };
  if (!legalMoves(after).length) return { reply: null, pass: true };
  const known = stored?.[squareName(move)];
  if (known) return { reply: parseSquare(known), pass: false };
  const v = await evaluate(toEngineBoard(after), lineLevel(after));
  return { reply: v?.size ? argmax(v) : null, pass: false };
}

/**
 * The best play after `move`, for `plies` moves (null: a pass): how the loss shows. The first is the stored reply when
 * there is one; the rest are searched at `lineLevel(p, level)`. `onMove` hears the line so far after each move.
 */
export async function bestLine(pos: Position, move: number, plies: number, evaluate: ValuesFn,
  opts: { stored?: Replies; level?: number; onMove?: (line: (number | null)[]) => void } = {}): Promise<(number | null)[]> {
  let p = play(pos, move);
  const out: (number | null)[] = [];
  while (out.length < plies && !isGameOver(p)) {
    if (!legalMoves(p).length) { out.push(null); p = pass(p); opts.onMove?.([...out]); continue; }
    let m: number;
    if (!out.length && opts.stored?.[squareName(move)]) m = parseSquare(opts.stored[squareName(move)]!);
    else {
      const v = await evaluate(toEngineBoard(p), out.length ? lineLevel(p, opts.level) : lineLevel(p));
      if (!v?.size) break;
      m = argmax(v);
    }
    out.push(m);
    p = play(p, m);
    opts.onMove?.([...out]);
  }
  return out;
}

/**
 * The review cap (B10): a missed position becomes a card only when there is something to teach: a reading mistake,
 * or an idea whose name points at the move. Other misses are left to fresh positions of the same kind.
 */
export const deservesCard = (loss: number, t: Trace | null) => loss > MISTAKE && t !== null && (t.kind === 'reading' || (t.kind === 'idea' && t.reliable));

const IDEA_CONCEPT: Record<string, Concept> = { corners: 'corners', pqm: 'perfectly-quiet-move', wipeouts: 'wipeout' };

/** A missed guess-the-move position as a review card, reviewed on the same position (ids start with "game:"). */
export function positionCard(pos: Position, values: Values, move: number, trace: Trace, now = new Date(), from = 'guess the move', concept?: Concept): Puzzle {
  const board = toEngineBoard(pos);
  const top = Math.max(...values.values());
  const good = [...values].filter(([, v]) => v >= top - MISTAKE).sort((a, b) => b[1] - a[1]).map(([m]) => squareName(m));
  concept ??= trace.kind === 'reading' ? 'reading' : IDEA_CONCEPT[trace.idea ?? ''] ?? 'reading';
  const side = pos.toMove === BLACK ? 'Black' : 'White';
  const day = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const why = concept === 'openings' ? 'A position from your repertoire: its move is worth knowing by heart.'
    : trace.kind === 'reading' ? 'The loss shows a few moves ahead: before you play, find their best reply.'
    : 'Look for the idea that points at the move.';
  return {
    id: `game:pos-${sha1Hex(board).slice(0, 10)}`,
    ref: `${from}, ${day}`,
    board,
    task: 'game',
    prompt: `${side} to move: find a good move.`,
    answer: good,
    note: `You played ${squareName(move)} here, ${top - values.get(move)!} discs worse than ${good[0]}. ${why}`,
    concepts: [concept],
    level: levelOf(concept),
    input: 'one',
    targets: 'legal',
  };
}

export interface PositionAnswer {
  loss: number;
  recorded: boolean;
  /** Their best reply to your move, and how it compared with the reply you expected. */
  reply: { best: string | null; pass: boolean; expected: string | null; predicted: boolean | null };
  trace: Trace | null;
  /** The position became a review card. */
  card: boolean;
  /** For a mistake: your move and the best one side by side, each with their best reply. */
  compare: Comparison | null;
  /** On a decoy, the idea's move against the best, to show why the idea misleads here (null when `compare` already
   * sets your own move, one of the idea's, against the best). */
  decoy: Comparison | null;
  /** For a lens position: was it one the lens decides, or a decoy, and did your move get that right? */
  lens: { id: string; kind: 'decides' | 'decoy'; ok: boolean; moves: string[]; labelled?: boolean } | null;
}

/**
 * A guess-the-move answer (B2, B3, B10): the move's loss, their best reply against the one you expected, the
 * mistake's trace, and a review card when the cap allows. Only a first try is recorded, and only it can make a card.
 * An endgame is all counting (docs/plans/13-coach-review.md, finding 6): no trace, comparison or card, and with
 * `count` (the discs you counted for yourself after your move), whether that count was right.
 */
export async function answerPosition(progress: Progress, position: JudgmentPosition, move: string, expected: string | null, ms: number, evaluate: ValuesFn, now = new Date(),
  as: { lens?: { id: string; kind: 'decides' | 'decoy'; moves: string[]; labelled?: boolean }; endgame?: boolean; count?: number | null; opening?: { repertoire: string | null }; replies?: Replies } = {}): Promise<PositionAnswer> {
  const { lens, replies } = as;
  const loss = lossOf(position.values, move);
  if (loss === null) throw new Error('not a legal move here');
  const pos = fromEngineBoard(position.board);
  const sq = parseSquare(move);
  const values: Values = new Map(Object.entries(position.values).map(([m, v]) => [parseSquare(m), v]));
  const theirs = legalMoves(play(pos, sq));
  const exp = expected !== null && theirs.includes(parseSquare(expected)) ? expected : null;
  const { reply, pass: mustPass } = await bestReply(pos, sq, evaluate, replies);
  const best = reply === null ? null : squareName(reply);
  const trace = loss > MISTAKE && !as.endgame ? await traceMistake(pos, sq, values, evaluate) : null;
  // The best move as the app names it: the first of the best in board order.
  const top = Math.max(...values.values());
  const rec = legalMoves(pos).find((m) => values.get(m) === top)!;
  const compare = loss > MISTAKE && !as.endgame ? await comparison(pos, sq, rec, evaluate, { reply, pass: mustPass }, replies) : null;
  const counted = as.endgame && typeof as.count === 'number' ? as.count === 32 + position.values[move]! / 2 : null;
  // A decoy: the idea's move (yours, if you played one) against the best, unless the comparison above already shows it.
  const ideaMove = lens?.kind === 'decoy' ? (lens.moves.includes(move) ? move : lens.moves[0]) : undefined;
  const decoy = ideaMove && !(compare && ideaMove === move) && parseSquare(ideaMove) !== rec && values.has(parseSquare(ideaMove))
    ? await comparison(pos, parseSquare(ideaMove), rec, evaluate, undefined, replies) : null;
  // Where the lens decides, its moves are right; on a decoy, any other move is.
  const lensAnswer = lens ? { ...lens, ok: lens.kind === 'decides' ? lens.moves.includes(move) : !lens.moves.includes(move) } : null;
  const recorded = progress.recordJudgment({ board: position.board, move, loss, ms, reply: exp, predicted: exp && best ? exp === best : null, kind: trace?.kind ?? null, idea: trace?.idea ?? null, lens: lensAnswer ?? undefined, endgame: as.endgame, opening: !!as.opening, counted }, now);
  // A repertoire position (B7) is learned by heart: missing its move (by more than a disc) makes a card. Elsewhere,
  // the review cap (B10).
  const repertoire = as.opening?.repertoire ?? null;
  const repertoireMiss = repertoire !== null && move !== repertoire && loss > 1;
  const card = recorded && (as.opening ? repertoireMiss : deservesCard(loss, trace));
  if (card) progress.addGameItem(as.opening ? positionCard(pos, values, sq, trace ?? { kind: 'judgment', idea: null, reliable: false }, now, 'your repertoire', 'openings') : positionCard(pos, values, sq, trace!, now), now);
  return { loss, recorded, reply: { best, pass: mustPass, expected: exp, predicted: exp && best ? exp === best : null }, trace, card, lens: lensAnswer, compare, decoy };
}

/**
 * A move in an opening line (src/server/openingLines.ts): not measured, since a line isn't a natural sample, but a
 * missed repertoire move becomes a review card, by the same rule as a repertoire position (more than a disc off it).
 */
export function answerRepertoire(progress: Progress, position: { board: string; values: Record<string, number>; repertoire: string | null }, move: string, now = new Date()): { loss: number; card: boolean } {
  const loss = lossOf(position.values, move);
  if (loss === null || !position.repertoire) throw new Error('not a legal move in a repertoire position');
  const pos = fromEngineBoard(position.board);
  const values: Values = new Map(Object.entries(position.values).map(([m, v]) => [parseSquare(m), v]));
  const card = move !== position.repertoire && loss > 1;
  if (card) progress.addGameItem(positionCard(pos, values, parseSquare(move), { kind: 'judgment', idea: null, reliable: false }, now, 'your repertoire', 'openings'), now);
  return { loss, card };
}

/**
 * `move` against the best move `rec`, each with their best reply; `known` is the reply to `move` when already found,
 * `stored` the position's stored replies.
 */
export async function comparison(pos: Position, move: number, rec: number, evaluate: ValuesFn, known?: { reply: number | null; pass: boolean }, stored?: Replies): Promise<Comparison> {
  const replyTo = async (m: number) => {
    const r = m === move && known ? known : await bestReply(pos, m, evaluate, stored);
    return r.pass ? 'pass' as const : r.reply;
  };
  return { side: pos.toMove, chosen: moveFacts(pos, move, await replyTo(move)), best: moveFacts(pos, rec, await replyTo(rec)) };
}
