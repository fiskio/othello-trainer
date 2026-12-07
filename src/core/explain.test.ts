import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { C_CORNER, X_CORNER, cornersGiven } from './coach.ts';
import { legalMoves, type Position } from './board.ts';
import { compareMoves, explainChoice, NO_SIMPLE_REASON, recommended } from './explain.ts';
import { LESSONS } from './lessons.ts';
import { fromEngineBoard, parseSquare as sq } from './notation.ts';
import { answerFor } from './practice.ts';

const tryStep = (id: string) => LESSONS.find((l) => l.id === id)!.steps.find((s) => s.try)!;
const board = (id: string): Position => tryStep(id).board!;
const units = (rs: { unit?: string }[]) => rs.map((r) => r.unit);

describe('explaining a choice', () => {
  it('a missed corner', () => {
    const pos = board('corners');
    const { unit, lines } = explainChoice(pos, sq('e2'), sq('a1'), { values: new Map([[sq('a1'), 33], [sq('e2'), 11]]) });
    expect(unit).toBe('corners');
    expect(lines[0]).toBe('a1 takes a corner, and a disc in a corner can never be flipped.');
    expect(lines.at(-1)).toBe('The engine rates e2 22 discs worse than a1.');
  });

  it('a corner handed over, named by the square that did it', () => {
    const threat = board('threat-check');
    const safe = legalMoves(threat).find((m) => m !== sq('a2'))!;
    // a2 is the C-square next to a1, so that's the reason given.
    expect(compareMoves(threat, sq('a2'), safe)[0]).toEqual({ unit: 'c-squares', text: 'a2 is a C-square: after it, White can take a1 along the edge.' });
    const x = board('x-squares'); // White to move: g2 gives Black h1
    const xSafe = answerFor(x, { rule: 'safe' }).squares[0]!;
    expect(compareMoves(x, sq('g2'), xSafe)[0]).toEqual({ unit: 'x-squares', text: 'g2 is an X-square: after it, Black can take h1 along the diagonal.' });
  });

  it('a corner handed over by a flip elsewhere', () => {
    // A generated threat-check item where a move away from the corner's neighbours opens it.
    const items = JSON.parse(readFileSync('data/practice/items.json', 'utf8')).items as { unit: string; board: string; answer: string[] }[];
    const found = items.filter((i) => i.unit === 'threat-check').map((i) => fromEngineBoard(i.board)).flatMap((pos) => {
      const bad = answerFor(pos, { rule: 'gives-corner' }).squares.find((m) => !(m in X_CORNER) && !(m in C_CORNER) && cornersGiven(pos, m).length > 0);
      const safe = legalMoves(pos).find((m) => cornersGiven(pos, m).length === 0);
      return bad !== undefined && safe !== undefined ? [{ pos, bad, safe }] : [];
    })[0]!;
    expect(compareMoves(found.pos, found.bad, found.safe)[0]!.unit).toBe('threat-check');
  });

  it('mobility, frontier and flips, with the lesson’s idea first', () => {
    const pos = board('evaporation'); // White: f7 flips 2, the greedy d2 flips 4
    const rs = compareMoves(pos, sq('d2'), sq('f7'), 'evaporation');
    expect(rs[0]).toEqual({ unit: 'evaporation', text: 'd2 flips 4 discs; f7 flips 2. Early in the game, fewer is usually better.' });
    const pqm = board('pqm'); // f3 is the only perfectly quiet move
    const other = legalMoves(pqm).find((m) => m !== sq('f3'))!;
    expect(units(compareMoves(pqm, other, sq('f3')))).toContain('pqm');
  });

  it('parity in the endgame', () => {
    const pos = board('regions');
    expect(compareMoves(pos, sq('g1'), sq('b8'))[0]).toEqual({
      unit: 'regions', text: 'b8 plays into a region of 3 empty squares (odd); g1 into one of 4 (even).',
    });
  });

  it('forced corners only when that is the lesson', () => {
    const pos = board('corner-in-2'); // f5 forces a corner within two moves
    const other = legalMoves(pos).find((m) => m !== sq('f5'))!;
    expect(units(compareMoves(pos, other, sq('f5'), 'corner-in-2'))[0]).toBe('corner-in-2');
    expect(units(compareMoves(pos, other, sq('f5')))).not.toContain('corner-in-2');
  });

  it('says so when no simple idea explains it', () => {
    const pos = board('corners');
    expect(explainChoice(pos, sq('a1'), sq('a1')).lines).toEqual([NO_SIMPLE_REASON]);
  });

  it('recommends the best-rated accepted move', () => {
    expect(recommended([sq('d6'), sq('f6')])).toBe(sq('d6'));
    expect(recommended([sq('d6'), sq('f6')], new Map([[sq('d6'), 0], [sq('f6'), 2]]))).toBe(sq('f6'));
  });
});
