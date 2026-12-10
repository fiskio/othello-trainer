import { describe, expect, it } from 'vitest';
import { edgeDrillItems, playEdge } from './edgedrill.ts';
import { edgeValue } from './edges.ts';

const rev = (s: string) => [...s].reverse().join('');

describe('edge drill', () => {
  it('plays a disc on an edge with the flips it makes along it', () => {
    expect(playEdge('--xxo---', 1)).toBe('-oooo---'); // flips c and d
    expect(playEdge('---x-x--', 4)).toBe('---xox--'); // a wedge: nothing to flip
    expect(playEdge('oxx-xxo-', 3)).toBe('ooooooo-'); // both ways at once
    expect(playEdge('o-xx-xo-', 4)).toBe('o-xxooo-'); // a gap stops the run
    expect(playEdge('--xx----', 1)).toBe('-oxx----'); // no disc of yours beyond: no flip
  });

  it('asks only questions with a clear tournament record, each with a stable id', () => {
    const items = edgeDrillItems();
    expect(items.length).toBeGreaterThan(100);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(edgeDrillItems().map((i) => i.id)).toEqual(items.map((i) => i.id));
    for (const it of items) {
      expect(it.record.share).toBeGreaterThanOrEqual(0.75);
      expect(it.record.n).toBeGreaterThanOrEqual(30);
      for (const o of it.options) {
        if (o.square === null) { expect(o.after).toBe(it.before); expect(o.value).toBe(0); continue; }
        expect(it.before[o.square]).toBe('-');
        expect(o.after).toBe(playEdge(it.before, o.square));
        expect(o.value).toBeCloseTo(edgeValue(o.after)! - edgeValue(it.before)!, 0);
      }
    }
    // Both kinds of question, both orders, edges shown both ways round, and commonest first.
    expect(items.some((i) => i.options.some((o) => o.square === null))).toBe(true);
    expect(items.some((i) => i.options.every((o) => o.square !== null))).toBe(true);
    expect(new Set(items.map((i) => i.answer))).toEqual(new Set([0, 1]));
    expect(items.some((i) => i.before !== rev(i.before) && edgeValue(i.before) !== null)).toBe(true);
    expect(items[0]!.record.n).toBeGreaterThan(items.at(-1)!.record.n);
  });

  it("doesn't teach 'always leave the edge'", () => {
    const items = edgeDrillItems();
    const leaveWins = (i: (typeof items)[number]) => i.options[i.answer]!.square === null;
    // Never three "play elsewhere" answers in a row, and in every session of four, at least one edge move is right.
    for (let k = 0; k + 2 < items.length; k++) expect(leaveWins(items[k]!) && leaveWins(items[k + 1]!) && leaveWins(items[k + 2]!)).toBe(false);
    expect(items.filter((i) => !leaveWins(i)).length).toBeGreaterThan(items.length / 2);
  });
});
