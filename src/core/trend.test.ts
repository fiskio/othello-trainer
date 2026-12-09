import { describe, expect, it } from 'vitest';
import { rolling, trendHeadline, type GameRecord } from './trend.ts';

const games = (losses: number[], strength = (_i: number) => 2): GameRecord[] =>
  losses.map((avgLoss, i) => ({ id: `g${i}`, date: '2026-12-01', avgLoss, mine: 30, theirs: 34, strength: strength(i), spotted: 0, missed: 0 }));

describe('strength trend', () => {
  it('averages each game with up to four before it', () => {
    expect(rolling(games([4, 2, 6, 4, 4, 10]))).toEqual([4, 3, 4, 4, 4, 5.2]);
  });

  it('says nothing before the first reviewed game, and gives the average until there are six', () => {
    expect(trendHeadline([])).toBeNull();
    expect(trendHeadline(games([5.24]))).toBe('One game so far: 5.2 discs lost per move on average. The trend shows from your 6th game.');
    expect(trendHeadline(games([4, 6, 5]))).toMatch(/^3 games so far: 5\.0 discs/);
  });

  it('compares the last five games with the five before', () => {
    expect(trendHeadline(games([6, 6, 7, 5, 6, 4, 4, 5, 3, 4]))).toBe('Last 5 games: 4.0 discs lost per move, down from 6.0 in the 5 before. You’re getting stronger.');
    expect(trendHeadline(games([3, 3, 3, 3, 3, 5, 4, 5, 4, 5]))).toBe('Last 5 games: 4.6 discs lost per move, up from 3.0 in the 5 before.');
    expect(trendHeadline(games([4, 4, 4, 4, 4, 4.5, 4.5, 4.5, 4.5, 4.5]))).toBe('Last 5 games: 4.5 discs lost per move, about the same as the 5 before (4.0).');
    // Older games don't count; with six, the one before the last five is all there is to compare with.
    expect(trendHeadline(games([9, 9, 6, 6, 7, 5, 6, 4, 4, 5, 3, 4]))).toMatch(/down from 6\.0 in the 5 before/);
    expect(trendHeadline(games([7, 4, 4, 5, 3, 4]))).toBe('Last 5 games: 4.0 discs lost per move, down from 7.0 in the game before. You’re getting stronger.');
  });

  it('notes a stronger bot when the loss isn’t falling', () => {
    const harder = games([3, 3, 3, 3, 3, 4, 4, 4, 4, 4], (i) => (i < 5 ? 2 : 3));
    expect(trendHeadline(harder)).toBe('Last 5 games: 4.0 discs lost per move, up from 3.0 in the 5 before. The bot is stronger now, which can push this up.');
  });
});
