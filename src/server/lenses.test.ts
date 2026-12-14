import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { lensReveal } from '../core/lenses.ts';
import { bandOf, LENS_WINDOW, lensOrder, lensProgress, openLenses, pickLensPositions } from './lenses.ts';
import { compareArms, ownProfile } from './comparison.ts';
import { openProgress } from './progressNode.ts';
import type { Lens, LensPosition } from './session.ts';

const pos = (id: string, i: number, kind: LensPosition['kind']): LensPosition => ({ board: `${id}-${i}`, values: { c4: 0, d3: -6 }, kind, moves: kind === 'decides' ? ['c4'] : ['d3'] });
/** A lens worth `worth` at every band, with find and avoid rates rising by band. */
const lens = (id: string, worth = 0.5, n = 60): Lens => ({
  id, worth: [worth, worth, worth, worth, worth],
  find: [0.5, 0.6, 0.7, 0.8, 0.9], reject: [0.5, 0.6, 0.7, 0.8, 0.9],
  positions: Array.from({ length: n }, (_, i) => pos(id, i, i < n / 2 ? 'decides' : 'decoy')), // all deciding ones first
});
const answers = (id: string, kind: LensPosition['kind'], right: number, of: number) =>
  Array.from({ length: of }, (_, i) => ({ lens: id, kind, ok: i < right }));

describe('lenses', () => {
  const dirs: string[] = [];
  const open = () => { const d = mkdtempSync(path.join(tmpdir(), 'lens-')); dirs.push(d); return openProgress(path.join(d, 'p.db')); };
  afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

  it('compares the arms: minutes, and the fall in unlabelled losses per hour', () => {
    const p = open();
    p.openLens('quiet', new Date('2026-12-01T10:00:00Z'), 'mixed');
    p.openLens('pqm', new Date('2026-12-02T10:00:00Z'), 'themed');
    // quiet: 20 unlabelled answers losing 4 then 2 discs, a minute each.
    for (let i = 0; i < 20; i++) p.recordJudgment({ board: `q${i}`, move: 'c4', loss: i < 10 ? 4 : 2, ms: 60000, lens: { id: 'quiet', kind: 'decides', ok: true } }, new Date(Date.UTC(2026, 11, 3, 10, i)));
    // pqm: 10 labelled (not counted as probes, but their minutes are), 10 probes so far.
    for (let i = 0; i < 20; i++) p.recordJudgment({ board: `p${i}`, move: 'c4', loss: 3, ms: 60000, lens: { id: 'pqm', kind: 'decides', ok: true, labelled: i % 2 === 0 } }, new Date(Date.UTC(2026, 11, 3, 11, i)));
    const c = compareArms(p);
    expect(c.lenses.map((l) => [l.id, l.arm, l.minutes, l.probes, l.first, l.last, l.gainPerHour])).toEqual([['quiet', 'mixed', 20, 20, 4, 2, 6], ['pqm', 'themed', 20, 10, 3, null, null]]);
    expect(c.arms).toEqual([{ arm: 'mixed', lenses: 1, minutes: 20, gainPerHour: 6 }, { arm: 'themed', lenses: 1, minutes: 20, gainPerHour: null }]);
  });

  it('lets your own mix of mistakes steer only when it predicts your later ones better than your band does', () => {
    const like = (n: number, f: (i: number) => 'idea' | 'judgment' | 'reading') => Array.from({ length: n }, (_, i) => f(i));
    expect(ownProfile(like(499, () => 'reading'), 1100)).toMatchObject({ n: 499, steers: false }); // too few yet
    // Your band's mix (below 1200: 46% ideas, 22% judgment, 32% reading), interleaved.
    const bandLike = like(1000, (i) => (i % 50 < 23 ? 'idea' : i % 50 < 34 ? 'judgment' : 'reading'));
    expect(ownProfile(bandLike, 1100).steers).toBe(false);
    expect(ownProfile(like(1000, (i) => (i % 10 < 8 ? 'reading' : 'idea')), 1100).steers).toBe(true); // mostly reading
  });

  it('reads bands from a level', () => {
    expect([500, 1199, 1200, 1650, 1800, 2400].map(bandOf)).toEqual([0, 0, 1, 2, 3, 4]);
  });

  it('is mastered at the next band’s rates, over the last 20 of each kind', () => {
    const l = lens('mobility');
    // At 1100 (band 0), the next band asks 60% and 60%.
    expect(lensProgress(l, [...answers('mobility', 'decides', 12, 20), ...answers('mobility', 'decoy', 12, 20)], 1100)).toMatchObject({ mastered: true, target: { find: 0.6, avoid: 0.6 } });
    expect(lensProgress(l, [...answers('mobility', 'decides', 12, 20), ...answers('mobility', 'decoy', 11, 20)], 1100).mastered).toBe(false);
    expect(lensProgress(l, [...answers('mobility', 'decides', 12, 19), ...answers('mobility', 'decoy', 12, 20)], 1100).mastered).toBe(false); // too few yet
    expect(lensProgress(l, [...answers('mobility', 'decides', 12, 20), ...answers('mobility', 'decoy', 12, 20)], 1900).mastered).toBe(false); // 90% asked at 1900
    expect(LENS_WINDOW).toBe(20);
  });

  it('opens lenses one at a time (equal worth: the books’ order), skipping ones not worth practising at your level', () => {
    const p = open();
    const lenses = [lens('take-corner', 0.01), lens('no-corner-gift'), lens('mobility')];
    expect(openLenses(lenses, p, 1100)).toEqual({ open: ['no-corner-gift'], opened: 'no-corner-gift' }); // take-corner isn't worth it
    expect(openLenses(lenses, p, 1100)).toEqual({ open: ['no-corner-gift'], opened: null }); // not mastered yet
    for (const a of [...answers('no-corner-gift', 'decides', 20, 20), ...answers('no-corner-gift', 'decoy', 20, 20)]) {
      p.recordJudgment({ board: `x${Math.random()}`, move: 'c4', loss: 0, ms: 1000, lens: { id: a.lens, kind: a.kind, ok: a.ok } });
    }
    expect(openLenses(lenses, p, 1100)).toEqual({ open: ['no-corner-gift', 'mobility'], opened: 'mobility' });
    expect(p.judgmentLosses()).toEqual([]); // lens answers don't count towards the level
  });

  it('opens the lens worth most at your level first, and waits for its Foundations unit rather than open a lesser one', () => {
    const p = open();
    // Below 1200: mobility 0.89 discs a move, quiet 0.64, take-corner 0.08 (the books' order is the reverse).
    const lenses = [lens('take-corner', 0.08), lens('mobility', 0.89), lens('quiet', 0.64)];
    expect(lensOrder(lenses, 1100).map((l) => l.id)).toEqual(['mobility', 'quiet', 'take-corner']);
    // Corners passed but not Mobility: nothing opens, not even the corner lens.
    expect(openLenses(lenses, p, 1100, new Date(), { passed: new Set(['corners']), foundations: false })).toEqual({ open: [], opened: null });
    expect(openLenses(lenses, p, 1100, new Date(), { passed: new Set(['corners', 'mobility']), foundations: false })).toEqual({ open: ['mobility'], opened: 'mobility' });
    // Equal worth keeps the books' order.
    expect(lensOrder([lens('quiet'), lens('mobility'), lens('take-corner')], 1100).map((l) => l.id)).toEqual(['take-corner', 'mobility', 'quiet']);
  });

  it('serves half from the newest lens and the rest from older ones, unseen only', () => {
    const lenses = [lens('quiet'), lens('mobility')];
    const picked = pickLensPositions(lenses, ['quiet', 'mobility'], new Set(['mobility-0', 'mobility-1']), 1100, [], 10);
    expect(picked).toHaveLength(10);
    expect(picked.filter((x) => x.lens === 'mobility')).toHaveLength(5);
    expect(picked.map((x) => x.board)).not.toContain('mobility-0');
    for (const id of ['quiet', 'mobility']) { // each lens's share alternates the two kinds
      const ks = picked.filter((x) => x.lens === id).map((x) => x.kind);
      expect(Math.abs(ks.filter((k) => k === 'decides').length - ks.filter((k) => k === 'decoy').length)).toBeLessThanOrEqual(1);
    }
    expect(pickLensPositions(lenses, [], new Set(), 1100, [])).toEqual([]);
  });

  it('alternates arms as lenses open; themed sets are labelled, with unlabelled probes, and only probes count', () => {
    const p = open();
    const lenses = [lens('no-corner-gift'), lens('mobility')];
    openLenses(lenses, p, 1100);
    for (const a of [...answers('no-corner-gift', 'decides', 20, 20), ...answers('no-corner-gift', 'decoy', 20, 20)]) {
      p.recordJudgment({ board: `x${Math.random()}`, move: 'c4', loss: 0, ms: 1000, lens: { id: a.lens, kind: a.kind, ok: a.ok } });
    }
    openLenses(lenses, p, 1100);
    expect(p.openedLenses().map((o) => [o.id, o.arm])).toEqual([['no-corner-gift', 'mixed'], ['mobility', 'themed']]);
    const themed = pickLensPositions(lenses, ['mobility'], new Set(), 1100, [], 8, { mobility: 'themed' });
    // Every second a probe (the session's order is then shuffled): 4 labelled positions the idea decides, 4 probes.
    expect(themed.filter((x) => x.labelled)).toHaveLength(4);
    expect(themed.filter((x) => x.labelled).every((x) => x.kind === 'decides')).toBe(true);
    expect(themed.filter((x) => !x.labelled).map((x) => x.kind).sort()).toEqual(['decides', 'decides', 'decoy', 'decoy']); // probes of both kinds
    // Labelled answers don't count towards mastery: the idea was named.
    const named = answers('mobility', 'decides', 20, 20).map((a) => ({ ...a, labelled: true }));
    expect(lensProgress(lens('mobility'), [...named, ...answers('mobility', 'decoy', 20, 20)], 1100).found.of).toBe(0);
  });

  it('says whether the lens decided the position or misled, and whether you judged it', () => {
    expect(lensReveal('Leave them the fewest moves', pos('m', 0, 'decides'), 'c4')).toMatchObject({ ok: true });
    expect(lensReveal('Leave them the fewest moves', pos('m', 0, 'decides'), 'd3').ok).toBe(false);
    const decoy = lensReveal('Leave them the fewest moves', pos('m', 1, 'decoy'), 'd3');
    expect(decoy.ok).toBe(false);
    expect(decoy.text).toMatch(/^A decoy: .* d3 here, and it loses about 6 discs; c4 was right/);
    // Avoiding a decoy counts for the lens, but only a good move is a success.
    const values = { c4: 0, d3: -6, e6: -1, f5: -9 };
    const avoided = lensReveal('Leave them the fewest moves', { kind: 'decoy', moves: ['d3'], values }, 'e6');
    expect(avoided).toMatchObject({ ok: true, good: true });
    expect(avoided.text).toMatch(/You weren’t fooled\.$/);
    const stillBad = lensReveal('Leave them the fewest moves', { kind: 'decoy', moves: ['d3'], values }, 'f5');
    expect(stillBad).toMatchObject({ ok: true, good: false });
    expect(stillBad.text).toMatch(/You avoided it, but f5 loses 9 discs too\.$/);
  });
});
