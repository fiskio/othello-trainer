import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initialPosition, isLegal, legalMoves, play } from '../core/board.ts';
import { parseSquare } from '../core/notation.ts';
import { openProgress } from './progressNode.ts';
import { DEFAULT_READING_PLIES, planSession, readingLine, readingPlies, recordReading, type Bank } from './session.ts';
import { toEngineBoard } from '../core/notation.ts';

let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

describe('reading in your head', () => {
  const dirs: string[] = [];
  const open = () => { const d = mkdtempSync(path.join(tmpdir(), 'reading-')); dirs.push(d); return openProgress(path.join(d, 'p.db')); };
  afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

  it('plays a legal line with no passes, ending where there are at least two moves', () => {
    for (const plies of [1, 3, 6]) {
      const line = readingLine(initialPosition(), plies, rnd)!;
      expect(line).toHaveLength(plies);
      let p = initialPosition();
      for (const m of line) { expect(isLegal(p, parseSquare(m))).toBe(true); p = play(p, parseSquare(m)); }
      expect(legalMoves(p).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('adds a move after two warm-ups all right, and takes one away after one with none right', () => {
    const p = open();
    expect(readingPlies(p)).toBe(DEFAULT_READING_PLIES);
    expect(recordReading(p, 2, 2, 9000)).toBe(2); // one all right: not yet
    expect(recordReading(p, 2, 2, 9000)).toBe(3); // two in a row
    expect(recordReading(p, 1, 2, 9000)).toBe(3); // a miss resets the streak, no step back
    expect(recordReading(p, 2, 2, 9000)).toBe(3);
    expect(recordReading(p, 0, 2, 9000)).toBe(2); // none right: one fewer
    expect(p.drillAccuracy('reading')).toBeCloseTo(7 / 10);
  });

  it('makes every third warm-up drill one to read in your head, once the rules units are done', () => {
    const p = open();
    for (const u of ['flips', 'passing', 'legal-moves']) p.markMastered(u);
    // Boards of 12–20 discs: the warm-up's range before your drill accuracy is known.
    const boards: string[] = [];
    for (let g = 0; boards.length < 12 && g < 200; g++) {
      let pos = initialPosition();
      for (let k = 0; k < 8 + (g % 9); k++) { const ms = legalMoves(pos); if (!ms.length) break; pos = play(pos, ms[Math.floor(rnd() * ms.length)]!); }
      if (legalMoves(pos).length) boards.push(toEngineBoard(pos));
    }
    const bank: Bank = { available: true, hasBooks: false, diagrams: [], boards, puzzles: [] };
    p.setSetting('game-day', JSON.stringify({ date: '2026-12-07', game: false }));
    const plan = planSession(bank, p, new Date('2026-12-07T10:00:00Z'));
    expect(plan.warmup).toHaveLength(6);
    expect(plan.warmup.map((d) => d.kind)).toEqual(['legal-moves', 'flips', 'reading', 'flips', 'legal-moves', 'reading']);
    expect(plan.warmup.filter((d) => d.kind === 'reading').every((d) => d.line?.length === DEFAULT_READING_PLIES)).toBe(true);
  });
});
