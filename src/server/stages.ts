/**
 * Stages (docs/plans/11-shaping.md, B11): the path is the rating bands from below 1200 to 2100+, per skill. You are
 * at a skill's stage when your measured level there is in its band, and move up when it reaches the next. A stage sets
 * how far the refutation line goes and the repertoire's size; the endgame ladder sets its own depth from your
 * results, and lenses are admitted by level (src/server/lenses.ts).
 */
export interface Stage {
  n: number; // 1–5
  name: string;
  floor: number; // the band's lowest rating
  /** How many moves "Play it out" shows after yours: reading grows with level. */
  replyPlies: number;
  /** How many of the commonest opening positions your repertoire covers (docs/plans/10-review.md §5). */
  repertoire: number;
}

export const STAGES: Stage[] = [
  { n: 1, name: 'below 1200', floor: 0, replyPlies: 4, repertoire: 30 },
  { n: 2, name: '1200–1499', floor: 1200, replyPlies: 4, repertoire: 100 },
  { n: 3, name: '1500–1799', floor: 1500, replyPlies: 6, repertoire: 300 },
  { n: 4, name: '1800–2099', floor: 1800, replyPlies: 8, repertoire: 300 },
  { n: 5, name: '2100+', floor: 2100, replyPlies: 8, repertoire: 300 },
];

/** The stage of a level; with no level yet, or below the scale's floor, the first. */
export const stageOf = (level: number | null): Stage => (level === null ? STAGES[0]! : [...STAGES].reverse().find((s) => level >= s.floor)!);
