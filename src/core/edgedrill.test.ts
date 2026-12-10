import { describe, expect, it } from 'vitest';
import { edgeDrillItems, playEdge } from './edgedrill.ts';
import { edgeValue } from './edges.ts';

describe('edge drill', () => {
  it('plays a disc on an edge with the flips it makes along it', () => {
    expect(playEdge('--xxo---', 1)).toBe('-oooo---'); // flips c and d
    expect(playEdge('---x-x--', 4)).toBe('---xox--'); // a wedge: nothing to flip
    expect(playEdge('oxx-xxo-', 3)).toBe('ooooooo-'); // both ways at once
    expect(playEdge('o-xx-xo-', 4)).toBe('o-xxooo-'); // a gap stops the run
    expect(playEdge('--xx----', 1)).toBe('-oxx----'); // no disc of yours beyond: no flip
  });

  it('builds clear two-way questions from the commonest edges, each with a stable id', () => {
    const items = edgeDrillItems();
    expect(items.length).toBeGreaterThan(80);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(edgeDrillItems().map((i) => i.id)).toEqual(items.map((i) => i.id));
    for (const it of items) {
      const [a, b] = it.options;
      // The answer is the option worth more, by at least 2 discs.
      expect(it.options[it.answer]!.value - it.options[1 - it.answer]!.value).toBeGreaterThanOrEqual(2);
      // Each option is what it says: the edge after that move (or untouched), and its value matches the table's change.
      for (const o of [a, b]) {
        if (o.square === null) { expect(o.after).toBe(it.before); expect(o.value).toBe(0); continue; }
        expect(it.before[o.square]).toBe('-');
        expect(o.after).toBe(playEdge(it.before, o.square));
        expect(o.value).toBeCloseTo(edgeValue(o.after)! - edgeValue(it.before)!, 0);
      }
    }
    // Both kinds of question, both orders, and some edges shown mirrored.
    expect(items.some((i) => i.options.some((o) => o.square === null))).toBe(true);
    expect(items.some((i) => i.options.every((o) => o.square !== null))).toBe(true);
    expect(new Set(items.map((i) => i.answer))).toEqual(new Set([0, 1]));
  });
});
