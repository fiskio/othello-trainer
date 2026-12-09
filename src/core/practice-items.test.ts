import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { legalMoves } from './board.ts';
import { UNITS } from './curriculum.ts';
import { fromEngineBoard, squareName } from './notation.ts';
import { ideaMoves } from './ideas.ts';
import { answerFor, type Rule } from './practice.ts';

const FILE = new URL('../../data/practice/items.json', import.meta.url);
const items = existsSync(FILE)
  ? (JSON.parse(readFileSync(FILE, 'utf8')).items as { id: string; unit: string; board: string; answer: string[]; input: string; targets?: string | string[]; choices?: string[]; rule?: Rule }[])
  : [];

describe.skipIf(items.length === 0)('generated practice items', () => {
  it('belong to known units, with unique ids', () => {
    const units = new Set(UNITS.map((u) => u.id));
    expect(items.every((i) => units.has(i.unit))).toBe(true);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });

  it('have answers that match their rule when recomputed', () => {
    for (const i of items.filter((x) => x.rule)) {
      const a = answerFor(fromEngineBoard(i.board), i.rule!);
      expect(a.pass ? ['pass'] : a.squares.map(squareName), i.id).toEqual(i.answer);
    }
  });

  it('accept every move the unit’s idea points to: they test the idea, not the engine’s taste', () => {
    for (const i of items.filter((x) => x.input === 'one')) {
      const idea = ideaMoves(i.unit, fromEngineBoard(i.board));
      if (idea) expect(i.answer, i.id).toEqual(expect.arrayContaining(idea.map(squareName)));
    }
  });

  it('can’t be passed by clicking at random', () => {
    for (const i of items.filter((x) => x.unit === 'wipeouts')) {
      // Click every losing move: some lose, some survive.
      expect(i.input, i.id).toBe('set');
      expect(i.answer.length, i.id).toBeLessThan(legalMoves(fromEngineBoard(i.board)).length);
    }
    for (const i of items.filter((x) => (x.unit === 'regions' || x.unit === 'checklist') && x.input === 'one')) {
      expect(i.answer.length * 2, i.id).toBeLessThanOrEqual(legalMoves(fromEngineBoard(i.board)).length);
    }
  });

  it('have legal answers for move questions and a valid choice for multiple choice', () => {
    for (const i of items) {
      if (i.input === 'choice') expect(i.choices, i.id).toContain(i.answer[0]);
      else if (Array.isArray(i.targets)) {
        // A question about a few named moves: they're legal, and the answer is one of them.
        const legal = legalMoves(fromEngineBoard(i.board)).map(squareName);
        for (const m of i.targets) expect(legal, i.id).toContain(m);
        for (const m of i.answer) expect(i.targets, i.id).toContain(m);
      } else if (i.input === 'one' && (i.targets ?? 'legal') === 'legal') {
        const legal = legalMoves(fromEngineBoard(i.board)).map(squareName);
        for (const m of i.answer) expect(legal, i.id).toContain(m);
      }
      expect(i.answer.length, i.id).toBeGreaterThan(0);
    }
  });
});
