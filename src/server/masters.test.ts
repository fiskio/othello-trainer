import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BLACK, initialPosition, isGameOver, legalMoves, pass, play } from '../core/board.ts';
import { parseSquare, squareName, toEngineBoard } from '../core/notation.ts';
import type { ValuesFn } from './coach.ts';
import { MASTER_GUESSES, answerMaster, masterRecord, masterSegment } from './masters.ts';
import { openProgress } from './progressNode.ts';
import type { Bank, MasterGame } from './session.ts';

// A stand-in engine: every move worth 0, so each best reply is the first legal move.
const flat: ValuesFn = async (board) => {
  const { fromEngineBoard } = await import('../core/notation.ts');
  return new Map(legalMoves(fromEngineBoard(board)).map((m) => [m, 0]));
};

// A game of 12 guesses: Black's moves in a line where both sides play their first legal move (passes skipped).
function makeGame(key: string, guesses = 12): MasterGame {
  let p = initialPosition();
  let moves = '';
  const gs: MasterGame['guesses'] = [];
  while (gs.length < guesses && !isGameOver(p)) {
    const legal = legalMoves(p);
    if (!legal.length) { p = pass(p); continue; }
    const m = legal[0]!;
    if (p.toMove === BLACK) gs.push({ ply: moves.length / 2, board: toEngineBoard(p), values: Object.fromEntries(legal.map((x, i) => [squareName(x), i === 0 ? 0 : -4])) });
    moves += squareName(m);
    p = play(p, m);
  }
  return { key, year: '2024', players: ['Master One', 'Other Two'], ratings: [2600, 2500], moves, side: 'black', score: [40, 24], guesses: gs };
}

describe('master games', () => {
  const dirs: string[] = [];
  const open = () => { const d = mkdtempSync(path.join(tmpdir(), 'masters-')); dirs.push(d); return openProgress(path.join(d, 'p.db')); };
  afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
  const bank = { masters: [makeGame('a'), makeGame('b')] } as unknown as Bank;

  it('serves a game a round at a time, and moves on when it ends', async () => {
    const p = open();
    const first = masterSegment(bank, p)!;
    expect([first.game.key, first.from, first.count]).toEqual(['a', 0, MASTER_GUESSES]);
    const g = first.game;
    // Matching the master, then missing by 4 discs.
    const a0 = await answerMaster(p, g, 0, g.moves.slice(0, 2), flat);
    expect(a0).toMatchObject({ loss: 0, masterLoss: 0, compare: null, record: { next: 1, matched: 1, guessed: 1 } });
    const at = (i: number) => g.moves.slice(g.guesses[i]!.ply * 2, g.guesses[i]!.ply * 2 + 2);
    const i1 = g.guesses.findIndex((x, i) => i > 0 && Object.keys(x.values).length > 1);
    expect(i1).toBe(1); // the test needs a choice at the second guess
    const other = Object.keys(g.guesses[1]!.values).find((m) => m !== at(1))!;
    const a1 = await answerMaster(p, g, 1, other, flat);
    expect(a1).toMatchObject({ loss: 4, master: at(1), record: { next: 2, matched: 1, guessed: 2, lost: 4 } });
    expect(a1.compare).toMatchObject({ chosen: { move: other }, best: { move: at(1) } });
    // Answering an earlier guess again changes nothing.
    await answerMaster(p, g, 0, other, flat);
    expect(masterRecord(p)).toMatchObject({ next: 2, guessed: 2 });
    expect(masterSegment(bank, p)).toMatchObject({ from: 2, count: MASTER_GUESSES });
    for (let i = 2; i < g.guesses.length; i++) await answerMaster(p, g, i, at(i), flat);
    // Game a is over: the next round starts game b.
    expect(masterSegment(bank, p)).toMatchObject({ game: { key: 'b' }, from: 0, record: { done: ['a'] } });
  });

  it('rejects a move that isn’t legal at the guess', async () => {
    const g = makeGame('a');
    await expect(answerMaster(open(), g, 0, 'a1', flat)).rejects.toThrow();
    expect(parseSquare('a1')).toBe(0);
  });
});
