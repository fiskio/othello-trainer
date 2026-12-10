import { lensById } from '../core/lenses.ts';
import { bandOf } from './lenses.ts';
import type { Progress } from './progress.ts';

/**
 * The comparison for R7.3 (docs/plans/11-shaping.md, B13): lenses alternate between B's way (unlabelled, mixed with
 * decoys) and themed sets (labelled, one idea, FlipSight's style) as they open. Both are measured on unlabelled
 * answers only. For each lens: the minutes spent on it, and how much its unlabelled answers' discs lost fell from its
 * first 10 to its last 10, per hour. It needs weeks of practice before it says much: it shows n throughout.
 */
const WINDOW = 10;

export interface LensComparison {
  id: string;
  title: string;
  arm: 'mixed' | 'themed';
  minutes: number;
  probes: number; // unlabelled answers
  first: number | null; // discs lost a move, first 10 unlabelled answers
  last: number | null; // last 10 (once there are 20)
  gainPerHour: number | null;
}
export interface Comparison {
  lenses: LensComparison[];
  arms: { arm: 'mixed' | 'themed'; lenses: number; minutes: number; gainPerHour: number | null }[];
}

export function compareArms(progress: Progress): Comparison {
  const answers = progress.lensAnswers();
  const mean = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;
  const lenses = progress.openedLenses().map((o): LensComparison => {
    const mine = answers.filter((a) => a.lens === o.id);
    const probes = mine.filter((a) => !a.labelled);
    const minutes = mine.reduce((t, a) => t + a.ms, 0) / 60000;
    const first = probes.length >= WINDOW ? mean(probes.slice(0, WINDOW).map((a) => a.loss)) : null;
    const last = probes.length >= 2 * WINDOW ? mean(probes.slice(-WINDOW).map((a) => a.loss)) : null;
    const round = (x: number | null) => (x === null ? null : Math.round(x * 100) / 100);
    return {
      id: o.id, title: lensById(o.id)?.title ?? o.id, arm: o.arm, minutes: Math.round(minutes), probes: probes.length,
      first: round(first), last: round(last), gainPerHour: first !== null && last !== null && minutes > 0 ? round((first - last) / (minutes / 60)) : null,
    };
  });
  const arms = (['mixed', 'themed'] as const).map((arm) => {
    const ls = lenses.filter((l) => l.arm === arm), measured = ls.filter((l) => l.gainPerHour !== null);
    return { arm, lenses: ls.length, minutes: ls.reduce((t, l) => t + l.minutes, 0), gainPerHour: measured.length ? Math.round(100 * mean(measured.map((l) => l.gainPerHour!))) / 100 : null };
  });
  return { lenses, arms };
}

/**
 * Each band's mix of mistake kinds in tournament games (docs/plans/11-spike-b3-tracer.md: the share the explainer
 * names an idea for, and among the rest the share an evaluation without search sees).
 */
export const BAND_KINDS: Record<'idea' | 'judgment' | 'reading', number>[] = [
  { idea: 0.46, judgment: 0.22, reading: 0.32 },
  { idea: 0.40, judgment: 0.23, reading: 0.37 },
  { idea: 0.38, judgment: 0.21, reading: 0.41 },
  { idea: 0.36, judgment: 0.20, reading: 0.44 },
  { idea: 0.37, judgment: 0.20, reading: 0.43 },
];
export const OWN_PROFILE_MIN = 500;
const SHRINK = 20; // your own profile counts like this many mistakes of your band's

export interface OwnProfile {
  n: number;
  /** Mean log-loss (nats a mistake) on your later half of mistakes: from your earlier half's mix (shrunk), and from your band's. */
  own: number | null;
  band: number | null;
  /** Your own mix steers the plan: enough mistakes, and it predicts them better than your band's. */
  steers: boolean;
}

/**
 * Does your own mix of mistakes say more than your band's (B9, B3-Q5)? Among tournament players it didn't. Your later
 * half of mistakes is predicted from the earlier half's kinds, shrunk to your band's, against your band's mix alone.
 */
export function ownProfile(kinds: ('idea' | 'judgment' | 'reading')[], level: number): OwnProfile {
  const n = kinds.length;
  if (n < OWN_PROFILE_MIN) return { n, own: null, band: null, steers: false };
  const band = BAND_KINDS[bandOf(level)]!;
  const train = kinds.slice(0, Math.floor(n / 2)), test = kinds.slice(Math.floor(n / 2));
  const share = (k: 'idea' | 'judgment' | 'reading') => (train.filter((x) => x === k).length + SHRINK * band[k]) / (train.length + SHRINK);
  let own = 0, base = 0;
  for (const k of test) { own -= Math.log(share(k)); base -= Math.log(band[k]); }
  const r = (x: number) => Math.round((1000 * x) / test.length) / 1000;
  return { n, own: r(own), band: r(base), steers: own < base };
}
