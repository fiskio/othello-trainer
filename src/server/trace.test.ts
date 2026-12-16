import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BLACK, WHITE, legalMoves, play, type Position } from '../core/board.ts';
import type { Values } from '../core/coach.ts';
import { fromEngineBoard, parseSquare, squareName, toEngineBoard } from '../core/notation.ts';
import type { ValuesFn } from './coach.ts';
import { openProgress } from './progressNode.ts';
import { answerPosition, answerRepertoire, bestLine, bestReply, deservesCard, positionCard, REPLIES_VERSION, traceMistake } from './trace.ts';
import { bankFrom } from './session.ts';

const mk = (b: string[], w: string[]): Position => {
  const cells = new Uint8Array(64);
  for (const s of b) cells[parseSquare(s)] = BLACK;
  for (const s of w) cells[parseSquare(s)] = WHITE;
  return { cells, toMove: BLACK };
};
const vals = (o: Record<string, number>): Values => new Map(Object.entries(o).map(([m, v]) => [parseSquare(m), v]));
// a1 is a corner Black can take; e3 is the only other move.
const corner = mk(['c3', 'e5'], ['b2', 'e4']);
// Six moves, none of which the explainer can tell apart from d3 by an idea.
const plain = mk(['d5', 'e5', 'e4'], ['d4', 'c5', 'f4']);
const plainValues = { d3: 6, c3: 0, g3: 2, c4: 1, g4: 4, b5: -2 };

/**
 * A stand-in engine: on the plain position, level 1 rates c3 `gapAtLevel1` discs below d3; anywhere else, the first
 * legal move is best.
 */
const engine = (gapAtLevel1: number): ValuesFn => async (board, level) => {
  if (board === toEngineBoard(plain) && level === 1) return vals({ d3: gapAtLevel1, c3: 0, g3: 0, c4: 0, g4: 0, b5: 0 });
  const moves = legalMoves(fromEngineBoard(board));
  return new Map(moves.map((m, i) => [m, i === 0 ? 10 : 0]));
};

describe('mistake trace', () => {
  it('names an idea when the explainer has one, and says whether it points at the move', async () => {
    const t = await traceMistake(corner, parseSquare('e3'), vals({ a1: 10, e3: -5 }), engine(0));
    expect(t).toEqual({ kind: 'idea', idea: 'corners', reliable: true });
  });

  it('otherwise: judgment when an evaluation with no search sees the loss, reading when it doesn\'t', async () => {
    const c3 = parseSquare('c3');
    expect((await traceMistake(plain, c3, vals(plainValues), engine(4))).kind).toBe('judgment');
    expect((await traceMistake(plain, c3, vals(plainValues), engine(1))).kind).toBe('reading');
  });

  it('caps reviews: a card only for reading, or an idea that points at the move', () => {
    expect(deservesCard(6, { kind: 'reading', idea: null, reliable: false })).toBe(true);
    expect(deservesCard(6, { kind: 'idea', idea: 'corners', reliable: true })).toBe(true);
    expect(deservesCard(6, { kind: 'idea', idea: 'quiet', reliable: false })).toBe(false);
    expect(deservesCard(6, { kind: 'judgment', idea: null, reliable: false })).toBe(false);
    expect(deservesCard(2, { kind: 'reading', idea: null, reliable: false })).toBe(false); // close isn't a mistake
  });

  it('makes a review card of the same position, accepting every move within 2 discs', () => {
    const card = positionCard(plain, vals(plainValues), parseSquare('c3'), { kind: 'reading', idea: null, reliable: false });
    expect(card.id).toMatch(/^game:pos-/); // reviewed on the same position, never a stand-in
    expect(card.board).toBe(toEngineBoard(plain));
    expect(card.answer).toEqual(['d3', 'g4']);
    expect(card.concepts).toEqual(['reading']);
  });

  it('plays out the best line after a move, passes included', async () => {
    const line = await bestLine(plain, parseSquare('c3'), 3, engine(0));
    expect(line).toHaveLength(3);
    expect(line.every((m) => m === null || (m >= 0 && m < 64))).toBe(true);
  });
});

describe('answering a position', () => {
  const dirs: string[] = [];
  const open = (file = 'p.db') => { const d = mkdtempSync(path.join(tmpdir(), 'trace-')); dirs.push(d); return { p: openProgress(path.join(d, file)), d }; };
  afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
  const position = { board: toEngineBoard(plain), values: plainValues };

  it('records the reply you expected, their best reply, and the trace; a reading miss becomes a card', async () => {
    const { p } = open();
    const theirBest = squareName(legalMoves(play(plain, parseSquare('c3')))[0]!); // the stand-in engine's best reply
    const a = await answerPosition(p, position, 'c3', theirBest, 9000, engine(1));
    expect(a).toMatchObject({ loss: 6, recorded: true, trace: { kind: 'reading' }, card: true, reply: { best: theirBest, expected: theirBest, predicted: true, pass: false } });
    expect(p.judgments()).toMatchObject([{ move: 'c3', loss: 6, reply: theirBest, predicted: true, kind: 'reading', idea: null }]);
    expect(p.gameItems<{ id: string }>().map((i) => i.id)).toEqual([expect.stringMatching(/^game:pos-/)]);
    // The mistake comes with the best move side by side, each with the stand-in engine's best reply.
    const best = legalMoves(plain).find((m) => (plainValues as Record<string, number>)[squareName(m)] === Math.max(...Object.values(plainValues)))!;
    expect(a.compare).toMatchObject({ side: plain.toMove, chosen: { move: 'c3', reply: theirBest }, best: { move: squareName(best), reply: squareName(legalMoves(play(plain, best))[0]!) } });
    // A second try isn't recorded, and makes no second card.
    const again = await answerPosition(p, position, 'b5', null, 9000, engine(1));
    expect(again).toMatchObject({ recorded: false, card: false });
  });

  it('makes no card for a judgment miss or a good move, and ignores an expected reply that isn\'t legal', async () => {
    const { p } = open();
    expect(await answerPosition(p, position, 'c3', 'a1', 9000, engine(4))).toMatchObject({ trace: { kind: 'judgment' }, card: false, reply: { expected: null, predicted: null } });
    const { p: q } = open();
    expect(await answerPosition(q, position, 'c4', null, 9000, engine(4))).toMatchObject({ loss: 5, trace: { kind: 'judgment' }, card: false });
    const { p: r } = open();
    expect(await answerPosition(r, position, 'd3', null, 9000, engine(4))).toMatchObject({ loss: 0, trace: null, card: false, compare: null });
  });

  it('records a lens answer apart from the stream: right is its move where it decides, any other on a decoy', async () => {
    const { p } = open();
    const decides = await answerPosition(p, position, 'd3', null, 9000, engine(4), new Date(), { lens: { id: 'mobility', kind: 'decides', moves: ['d3'] } });
    expect(decides.lens).toEqual({ id: 'mobility', kind: 'decides', moves: ['d3'], ok: true });
    const other = { board: toEngineBoard(corner), values: { a1: 10, e3: -5 } };
    const decoy = await answerPosition(p, other, 'a1', null, 9000, engine(4), new Date(), { lens: { id: 'take-corner', kind: 'decoy', moves: ['a1'] } });
    expect(decoy.lens!.ok).toBe(false);
    expect(p.lensAnswers().map((a) => [a.lens, a.kind, a.ok])).toEqual([['mobility', 'decides', true], ['take-corner', 'decoy', false]]);
    expect(p.judgmentLosses()).toEqual([]);
  });

  it('on a decoy, sets the idea’s move against the best, unless your own move was it and is compared already', async () => {
    const { p } = open();
    const lens = { id: 'mobility', kind: 'decoy' as const, moves: ['c3'] };
    // Not fooled: the idea's c3 against the best, d3.
    const avoided = await answerPosition(p, position, 'd3', null, 9000, engine(4), new Date(), { lens });
    expect(avoided).toMatchObject({ compare: null, decoy: { chosen: { move: 'c3' }, best: { move: 'd3' } } });
    // Fooled: your c3 is compared already.
    const fooled = await answerPosition(p, position, 'c3', null, 9000, engine(4), new Date(), { lens });
    expect(fooled).toMatchObject({ compare: { chosen: { move: 'c3' } }, decoy: null });
    // Not fooled but still wrong: your g3 against d3, and the idea's c3 against d3.
    const { p: q } = open();
    const other = await answerPosition(q, position, 'g3', null, 9000, engine(4), new Date(), { lens });
    expect(other).toMatchObject({ compare: { chosen: { move: 'g3' } }, decoy: { chosen: { move: 'c3' } } });
  });

  it('makes a repertoire card when you miss its move, and none outside the repertoire', async () => {
    const { p } = open();
    const miss = await answerPosition(p, position, 'c4', null, 5000, engine(4), new Date(), { opening: { repertoire: 'd3' } });
    expect(miss.card).toBe(true);
    const card = p.gameItems<{ id: string; ref: string; concepts: string[] }>()[0]!;
    expect(card.ref).toMatch(/^your repertoire/);
    expect(card.concepts).toEqual(['openings']);
    const { p: q } = open();
    expect((await answerPosition(q, position, 'd3', null, 5000, engine(4), new Date(), { opening: { repertoire: 'd3' } })).card).toBe(false); // its move
    expect((await answerPosition(q, { board: toEngineBoard(corner), values: { a1: 10, e3: -5 } }, 'e3', null, 5000, engine(4), new Date(), { opening: { repertoire: null } })).card).toBe(false); // outside it
    expect(q.openingLosses()).toEqual([0, 15]);
  });

  it('adds the new columns to a progress file from before them', () => {
    const d = mkdtempSync(path.join(tmpdir(), 'trace-')); dirs.push(d);
    const file = path.join(d, 'old.db');
    const db = new DatabaseSync(file);
    db.exec('create table judgments (board text primary key, at text not null, move text not null, loss real not null, ms integer not null)');
    db.prepare('insert into judgments values (?, ?, ?, ?, ?)').run('old', '2026-12-01T10:00:00.000Z', 'c4', 1.5, 8000);
    db.close();
    const p = openProgress(file);
    expect(p.judgments()).toEqual([{ board: 'old', at: '2026-12-01T10:00:00.000Z', move: 'c4', loss: 1.5, reply: null, predicted: null, kind: null, idea: null }]);
    expect(p.recordJudgment({ board: 'new', move: 'd3', loss: 0, ms: 5000, reply: 'c5', predicted: false })).toBe(true);
    expect(p.judgmentLosses()).toEqual([1.5, 0]);
  });

  it('a missed repertoire move in a line becomes a card only when it\'s more than a disc off', () => {
    const { p } = open();
    const rep = { board: toEngineBoard(plain), values: plainValues, repertoire: 'd3' };
    expect(answerRepertoire(p, rep, 'd3')).toEqual({ loss: 0, card: false });
    expect(answerRepertoire(p, { ...rep, values: { ...plainValues, g3: 5 } }, 'g3')).toEqual({ loss: 1, card: false });
    expect(answerRepertoire(p, rep, 'c3')).toEqual({ loss: 6, card: true });
    expect(p.gameItems<{ ref: string }>().map((i) => i.ref)).toEqual([expect.stringMatching(/^your repertoire/)]);
  });
});

describe('stored replies (docs/plans/14-slices.md, V3)', () => {
  const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1009, 7);
  // A stand-in engine whose best move changes from position to position, counting its deep searches.
  const varied = () => {
    const seen = { deep: 0, levels: [] as number[] };
    const fn: ValuesFn = async (board, level) => {
      if (level > 1) { seen.deep++; seen.levels.push(level); }
      return new Map(legalMoves(fromEngineBoard(board)).map((m) => [m, (hash(board) + m * 13) % 9]));
    };
    return { fn, seen };
  };
  // What scripts/practice/replies.ts stores: each move's best reply, as bestReply searches it.
  const storedFor = async (pos: Position) => {
    const { fn } = varied();
    const r: Record<string, string> = {};
    for (const m of legalMoves(pos)) {
      const { reply } = await bestReply(pos, m, fn);
      if (reply !== null) r[squareName(m)] = squareName(reply);
    }
    return r;
  };
  const at = new Date('2026-12-14T10:00:00Z');

  it('gives the same answers as searching, with no deep search', async () => {
    const position = { board: toEngineBoard(plain), values: plainValues };
    const replies = await storedFor(plain);
    const lens = { id: 'take-corner', kind: 'decoy' as const, moves: ['g3'] };
    for (const [move, as] of [...Object.keys(plainValues).map((m) => [m, {}] as const), ['d3', { lens }] as const, ['c3', { lens }] as const]) {
      const searched = varied();
      const stored = varied();
      const a = await answerPosition(openProgress(':memory:'), position, move, null, 9000, searched.fn, at, as);
      const b = await answerPosition(openProgress(':memory:'), position, move, null, 9000, stored.fn, at, { ...as, replies });
      expect(b).toEqual(a);
      expect(searched.seen.deep).toBeGreaterThan(0);
      expect(stored.seen.deep).toBe(0);
    }
  });

  it('plays a line out from the stored reply, the rest at the level asked, one move at a time', async () => {
    const replies = await storedFor(plain);
    const full = await bestLine(plain, parseSquare('c3'), 4, varied().fn);
    const { fn, seen } = varied();
    const heard: number[] = [];
    const line = await bestLine(plain, parseSquare('c3'), 4, fn, { stored: replies, level: 12, onMove: (l) => heard.push(l.length) });
    expect(line).toEqual(full);
    expect(seen.levels).toEqual([12, 12, 12]); // the first was stored
    expect(heard).toEqual([1, 2, 3, 4]);
  });

  it('keeps only replies found by the current rule', () => {
    const replies = { [toEngineBoard(plain)]: { c3: 'b4' } };
    expect(bankFrom({ replies: { source: 't', version: REPLIES_VERSION, replies } }).replies?.get(toEngineBoard(plain))).toEqual({ c3: 'b4' });
    expect(bankFrom({ replies: { source: 't', version: REPLIES_VERSION + 1, replies } }).replies?.size).toBe(0);
  });
});
