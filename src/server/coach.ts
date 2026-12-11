import { createHash } from 'node:crypto';
import { BLACK, count, finalScore, isGameOver, legalMoves, play, type Player, type Position } from '../core/board.ts';
import { CHECKS, CHECK_ORDER, judge, opportunities, type Opportunity, type Values, type Verdict } from '../core/coach.ts';
import { levelOf } from '../core/concepts.ts';
import { UNITS, unitById } from '../core/curriculum.ts';
import { explainChoice } from '../core/explain.ts';
import { formatTranscript, parseTranscript, squareName, toEngineBoard } from '../core/notation.ts';
import type { Progress } from './progress.ts';
import { comparison, deservesCard, positionCard, traceMistake, type Trace } from './trace.ts';
import type { Comparison } from '../core/compare.ts';
import { coachStrength, type Puzzle, type UnitState } from './session.ts';

/** Engine values for a board, keyed by square; null if the engine couldn't answer. */
export type ValuesFn = (board: string, level: number) => Promise<Values | null>;

/** Checks are judged at level 12 in the midgame (about 0.1 s) and exactly with ≤14 empty squares. */
export const checkLevel = (pos: Position) => (count(pos.cells).empty <= 14 ? 60 : 12);
const BOT_LEVEL = 8;
/** Softmax temperature by strength 1–5: lower plays closer to the engine's best. */
const TEMPERATURE = [8, 5, 3, 1.5, 0.5];
const MAX_SETUPS = 5;
const SETUP_GAP = 4; // plies between set-ups: at least two of the bot's own moves
const SETUP_CHANCE = 0.7;
/** How many discs the bot may give up to set a test: a free corner costs a lot. */
const tolerance = (unit: string) => (unit === 'corners' || unit === 'corner-in-2' || unit === 'corner-in-3' ? 24 : 10);

export interface Target {
  unit: string;
  weight: number;
}

/** Units the bot tests: the current unit three times as often, and units you've been missing more often. */
export function targets(states: UnitState[]): Target[] {
  return states.filter((s) => s.games?.active).map((s) => {
    const g = s.games!;
    const missRate = g.recent.of ? 1 - g.recent.right / g.recent.of : 0.5;
    return { unit: s.id, weight: (s.status === 'current' ? 3 : 1) * (1 + 2 * missRate) };
  });
}

function weightedOrder(ts: Target[], rnd: () => number): Target[] {
  const pool = [...ts];
  const out: Target[] = [];
  while (pool.length) {
    let r = rnd() * pool.reduce((s, t) => s + t.weight, 0);
    const i = Math.max(0, pool.findIndex((t) => (r -= t.weight) <= 0));
    out.push(pool.splice(i, 1)[0]!);
  }
  return out;
}

export interface BotState {
  ply: number; // plies played so far
  strength: number;
  lastSetupPly: number;
  setups: string[]; // units set up so far this game
}

/**
 * The coach bot's move. Every few moves it looks for a move that leaves you a position where one of
 * your active units decides the game; otherwise it plays like a weaker player.
 */
export async function botMove(pos: Position, st: BotState, ts: Target[], values: ValuesFn, rnd = Math.random): Promise<{ move: number; setup: string | null }> {
  const legal = legalMoves(pos);
  const v = (await values(toEngineBoard(pos), BOT_LEVEL)) ?? new Map(legal.map((m) => [m, 0]));
  const best = Math.max(...legal.map((m) => v.get(m) ?? -64));

  if (ts.length && st.setups.length < MAX_SETUPS && st.ply - st.lastSetupPly >= SETUP_GAP && rnd() < SETUP_CHANCE) {
    // Units already set up this game count for less, so one game tests several ideas.
    const weighted = ts.map((t) => ({ ...t, weight: t.weight * 0.5 ** st.setups.filter((u) => u === t.unit).length }));
    for (const t of weightedOrder(weighted, rnd).slice(0, 3)) {
      const ctx = { ply: st.ply + 1 };
      const candidates = legal
        .filter((m) => best - (v.get(m) ?? -64) <= tolerance(t.unit))
        .sort((a, b) => (v.get(b) ?? -64) - (v.get(a) ?? -64))
        .map((m) => ({ m, after: play(pos, m) }))
        .filter(({ after }) => legalMoves(after).length > 0 && CHECKS[t.unit]!.could(after, ctx))
        .slice(0, 4);
      for (const { m, after } of candidates) {
        const uv = await values(toEngineBoard(after), checkLevel(after));
        if (uv && CHECKS[t.unit]!.check(after, uv, ctx)) return { move: m, setup: t.unit };
      }
    }
  }

  // An ordinary move: better moves are likelier, more so at higher strength.
  const temp = TEMPERATURE[Math.min(5, Math.max(1, st.strength)) - 1]!;
  const weights = legal.map((m) => Math.exp(((v.get(m) ?? -64) - best) / temp));
  let r = rnd() * weights.reduce((s, w) => s + w, 0);
  const i = weights.findIndex((w) => (r -= w) <= 0);
  return { move: legal[i === -1 ? 0 : i]!, setup: null };
}

export interface Judgement {
  verdict: Verdict;
  unit?: string;
  title?: string;
  hint?: string;
  explain?: string;
  praise?: string;
  answer?: string[];
}

/** Judges your move against your active units. */
export async function checkMove(pos: Position, move: number, units: string[], ply: number, values: ValuesFn): Promise<{ judgement: Judgement; opp?: Opportunity }> {
  if (!units.length) return { judgement: { verdict: 'none' } };
  const v = await values(toEngineBoard(pos), checkLevel(pos));
  if (!v) return { judgement: { verdict: 'none' } };
  const { verdict, opp } = judge(pos, v, units, move, { ply });
  if (!opp) return { judgement: { verdict } };
  return {
    opp,
    judgement: {
      verdict, unit: opp.unit, title: unitById(opp.unit)?.title,
      hint: verdict === 'miss' ? opp.hint(move) : undefined,
      explain: verdict === 'miss' ? opp.explain(move) : undefined,
      praise: verdict === 'hit' ? opp.praise(move) : undefined,
      answer: opp.good.map(squareName),
    },
  };
}

/**
 * A game pasted from elsewhere (FlipSight's "Copy Moves", e.g. "F5D6C3…"): its transcript, your score and theirs,
 * and whether it finished. A game stopped early (resigned, on time) scores the discs on the board then. Throws on an
 * illegal move.
 */
export function readGame(text: string, color: 'black' | 'white'): { moves: string; mine: number; theirs: number; over: boolean; plies: number } {
  const game = parseTranscript(text);
  const last = game.positions.at(-1)!;
  const over = isGameOver(last);
  const s = over ? finalScore(last.cells) : count(last.cells);
  const [mine, theirs] = color === 'black' ? [s.black, s.white] : [s.white, s.black];
  return { moves: formatTranscript(game), mine, theirs, over, plies: game.plies.filter((p) => p.sq !== null).length };
}

/** A missed position as a review card. Its prompt doesn't name the idea: spotting it is the exercise. */
export function gameItem(pos: Position, opp: { unit: string; good: number[]; explain: (m: number) => string }, move: number, now = new Date()): Puzzle {
  const board = toEngineBoard(pos);
  const unit = unitById(opp.unit)!;
  const side = pos.toMove === BLACK ? 'Black' : 'White';
  const day = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return {
    id: `game:${createHash('sha1').update(`${board}|${opp.unit}`).digest('hex').slice(0, 10)}`,
    ref: `your coached game of ${day}`,
    board,
    task: 'game',
    prompt: `${side} to move: find a good move.`,
    answer: opp.good.map(squareName),
    note: `In the game you played ${squareName(move)}. ${opp.explain(move)}`,
    concepts: unit.concepts,
    level: levelOf(unit.concepts[0]!),
    unit: unit.id,
    input: 'one',
    targets: 'legal',
  };
}

/** After a game: one step up after a win by more than 10, one down after a loss by more than 20. */
export function updateStrength(progress: Progress, mine: number, theirs: number): { strength: number; previous: number } {
  const previous = coachStrength(progress);
  const margin = mine - theirs;
  const strength = Math.min(5, Math.max(1, previous + (margin > 10 ? 1 : margin < -20 ? -1 : 0)));
  progress.setSetting('coach-strength', String(strength));
  return { strength, previous };
}


export interface Mistake {
  ply: number;
  move: string;
  best: string;
  loss: number; // discs, by the engine
  /** The idea it's about, and where it is in your path. */
  idea: { unit: string; title: string; status: 'learned' | 'learning' | 'later'; unitNo: number } | null;
  text: string[];
  card: boolean; // added as a review card
  /** The kind of mistake (idea, judgment, reading; src/server/trace.ts). */
  trace: Trace | null;
  /** Your move against the best one, side by side (src/core/compare.ts). */
  compare: Comparison | null;
}

const REVIEW_LEVEL = 18;
const MIN_MISTAKE = 4;
/** For the trace, a mistake loses more than 2 discs: up to 2 the app calls close. */
const TRACE_MISTAKE = 2;

/**
 * Your biggest mistakes in a finished game: every move of yours is rated at the check level, the five
 * worst are re-rated at level 18 (exact positions stay exact), and the three worst of those are
 * explained. Mistakes about an idea you've been taught become review cards.
 */
export async function reviewGame(moves: string, color: Player, states: UnitState[], values: ValuesFn, now = new Date()): Promise<{ avgLoss: number | null; mistakes: Mistake[]; items: Puzzle[]; traced: { ply: number; kind: Trace['kind']; idea: string | null; loss: number }[] }> {
  const game = parseTranscript(moves);
  const mine: { ply: number; pos: Position; sq: number; v: Values; loss: number }[] = [];
  for (let i = 0; i < game.plies.length; i++) {
    const p = game.plies[i]!;
    const pos = game.positions[i]!;
    if (p.player !== color || p.sq === null || legalMoves(pos).length < 2) continue; // forced moves aren't decisions
    const v = await values(toEngineBoard(pos), checkLevel(pos));
    if (!v?.has(p.sq)) continue;
    mine.push({ ply: i, pos, sq: p.sq, v, loss: Math.max(...v.values()) - v.get(p.sq)! });
  }
  const avgLoss = mine.length ? Math.round((mine.reduce((t, m) => t + m.loss, 0) / mine.length) * 10) / 10 : null;

  const worst = [...mine].sort((a, b) => b.loss - a.loss).filter((m) => m.loss >= MIN_MISTAKE).slice(0, 5);
  for (const m of worst) {
    if (count(m.pos.cells).empty <= 14) continue;
    const deep = await values(toEngineBoard(m.pos), REVIEW_LEVEL);
    if (deep?.has(m.sq)) {
      m.v = deep;
      m.loss = Math.max(...deep.values()) - deep.get(m.sq)!;
    }
  }
  const picked = worst.filter((m) => m.loss >= MIN_MISTAKE).sort((a, b) => b.loss - a.loss).slice(0, 3).sort((a, b) => a.ply - b.ply);
  // Every mistake of the game is traced (B8, B3), for this week's kinds; the three shown carry theirs.
  const traces = new Map<number, Trace>();
  for (const m of mine) if (m.loss > TRACE_MISTAKE) traces.set(m.ply, await traceMistake(m.pos, m.sq, m.v, values));
  const traced = [...traces].map(([ply, t]) => ({ ply, kind: t.kind, idea: t.idea, loss: mine.find((m) => m.ply === ply)!.loss }));

  // The three shown, each against the best move with both best replies (two more searches each).
  const compares = new Map<number, Comparison>();
  for (const m of picked) {
    const top = Math.max(...m.v.values());
    compares.set(m.ply, await comparison(m.pos, m.sq, [...m.v].find(([, x]) => x === top)![0], values));
  }
  const items: Puzzle[] = [];
  const mistakes = picked.map((m): Mistake => {
    const best = Math.max(...m.v.values());
    const good = [...m.v].filter(([, x]) => x >= best - 2).sort((a, b) => b[1] - a[1]).map(([sq]) => sq);
    const rec = good[0]!;
    // Name the idea: a game check that applies (any unit, taught or not), else the explainer's first reason.
    const opp = opportunities(m.pos, m.v, CHECK_ORDER, { ply: m.ply }).find((o) => o.bad.includes(m.sq));
    const explained = explainChoice(m.pos, m.sq, rec, { values: m.v });
    const unitId = opp?.unit ?? explained.unit;
    const state = unitId ? states.find((s) => s.id === unitId) : undefined;
    const status = !state ? null : state.status === 'mastered' || state.status === 'done' ? 'learned' : state.status === 'current' ? 'learning' : 'later';
    const text = opp ? [opp.explain(m.sq)] : explained.lines;
    // A card for a unit you've practised, as before; otherwise when the review cap allows it (B10).
    const trace = traces.get(m.ply) ?? null;
    const unitCard = status === 'learned' || status === 'learning';
    const card = unitCard || deservesCard(m.loss, trace);
    if (unitCard) items.push(gameItem(m.pos, { unit: unitId!, good, explain: () => text.join(' ') }, m.sq));
    else if (card) items.push(positionCard(m.pos, m.v, m.sq, trace!, now, 'your game'));
    return {
      ply: m.ply, move: squareName(m.sq), best: squareName(rec), loss: m.loss, text, card, trace, compare: compares.get(m.ply) ?? null,
      idea: state && status ? { unit: state.id, title: state.title, status, unitNo: UNITS.findIndex((u) => u.id === state.id) + 1 } : null,
    };
  });
  return { avgLoss, mistakes, items, traced };
}
