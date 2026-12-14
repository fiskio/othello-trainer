import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sha1Hex } from './sha1.ts';

describe('sha1Hex', () => {
  it('matches Node for the ids the app makes, and for edge lengths and UTF-8', () => {
    const inputs = [
      '', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'a'.repeat(1000),
      '----------OOOX---OOOXXXXOOOXOXX-XOXXOXXX-XOOXOXO--OOOX-----OOO-- X',
      'f5d6c3d3c4f4f6f3e6e7|black', 'board|corners', 'naïve – “quotes” ♟',
    ];
    for (const s of inputs) expect(sha1Hex(s)).toBe(createHash('sha1').update(s).digest('hex'));
  });
});
