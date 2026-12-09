import { describe, expect, it } from 'vitest';
import { CHECKS } from './coach.ts';
import { UNITS } from './curriculum.ts';
import { rows } from './lessons.ts';
import { parseSquare, squareName } from './notation.ts';
import { WHEELS, WHEEL_UNITS, WHEEL_UNTIL, assistedUnits, preview, wheelDefaults } from './wheels.ts';

// White to move: h3 lets Black into h1 (the threat-check lesson's example); g2 doesn't, for now.
const THREAT = rows(`
  ...OXX..
  ..O.XX.O
  ...OXXO.
  ..OOOXXX
  ..OOOXXX
  ..OOOX.X
  ..O.OX..
  ........`, 'white');

describe('training wheels', () => {
  it('cover real units that have game checks', () => {
    for (const w of WHEELS) {
      expect(UNITS.map((u) => u.id)).toContain(WHEEL_UNTIL[w]);
      for (const u of WHEEL_UNITS[w]) expect(Object.keys(CHECKS), `${w}: ${u}`).toContain(u);
    }
  });

  it('are on until the unit teaching each is mastered', () => {
    expect(wheelDefaults(new Set())).toEqual({ corners: true, replies: true });
    expect(wheelDefaults(new Set(['threat-check']))).toEqual({ corners: false, replies: true });
    expect(wheelDefaults(new Set(['threat-check', 'mobility']))).toEqual({ corners: false, replies: false });
  });

  it('name the checks they give away, ignoring anything else', () => {
    expect(assistedUnits(['corners'])).toEqual(['threat-check', 'x-squares', 'c-squares']);
    expect(assistedUnits(['replies', 'corners']).sort()).toEqual(['c-squares', 'mobility', 'pqm', 'threat-check', 'x-squares']);
    expect(assistedUnits(['nonsense'])).toEqual([]);
    expect(assistedUnits(undefined)).toEqual([]);
    expect(assistedUnits('corners')).toEqual([]);
  });

  it('preview the replies a move leaves and the corners among them', () => {
    const h3 = preview(THREAT, parseSquare('h3'));
    expect(h3.corners.map(squareName)).toEqual(['h1']);
    expect(h3.replies).toHaveLength(13);
    expect(preview(THREAT, parseSquare('g2')).corners).toEqual([]);
  });
});
