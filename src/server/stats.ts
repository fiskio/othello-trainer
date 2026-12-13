import { MIN_JUDGED, RECENT_JUDGED, estimate } from '../core/judgment.ts';
import { LENSES } from '../core/lenses.ts';
import { BAND_KINDS } from './comparison.ts';
import { ADMIT, bandOf, lensOrder, lensProgress } from './lenses.ts';
import type { Progress } from './progress.ts';
import { endgameDepth, judgmentOpen, middlegameLevel, mistakeKinds, repertoireSize, skillGains, unitStates, type Bank, type ProgressReport } from './session.ts';
import { stageOf } from './stages.ts';

/**
 * The progress page's numbers, beyond the session summary's (progressReport): what you've done day by day, how
 * your middlegame level has moved, and where you're strong or weak.
 */
const DAYS = 30;
const CHECKPOINT = 25; // positions between points of the level history

export interface DayActivity { day: string; minutes: number; exercises: number; games: number }
export interface LevelPoint { n: number; day: string; loss: number; wof: number | null; low: number | null; high: number | null; below: number | null }
export interface Stats {
  days: DayActivity[]; // the last 30, oldest first, days off included
  totals: { exercises: number; minutes: number; daysTrained: number; games: number };
  byType: { type: string; n: number }[];
  history: LevelPoint[];
  /** The discs a game you'd gain in each skill by bringing it one band above your best: where to look first. */
  gains: { skill: 'opening' | 'middlegame' | 'endgame'; discs: number }[];
  gainTarget: number; // the level the gains are measured to
  /** The last 30 days' mistakes by kind, against the share typical of your band. */
  kinds: { kind: 'idea' | 'judgment' | 'reading'; n: number; discs: number; share: number; typical: number }[];
  ideas: ProgressReport['kinds']['ideas'];
  reading: { given: number; right: number };
  trials: { n: number; right: number };
  /** What the path has opened for you so far, and what opens the rest. */
  unlocks: { name: string; open: boolean; detail: string }[];
  /**
   * Every lens, in the order they open (most valuable at your level first): mastered, being practised, next, later, or
   * not worth practising at your level; `after`: for one not open yet, the Foundations units it still waits for.
   */
  lenses: { id: string; title: string; level: string; status: 'mastered' | 'practising' | 'next' | 'later' | 'skipped'; arm: 'mixed' | 'themed' | null; after: string | null }[];
}

const TYPE_NAMES: Record<string, [one: string, many: string]> = {
  practice: ['unit practice', 'unit practice'], guess: ['guess the move', 'guess the move'], lens: ['lens position', 'lens positions'],
  endgame: ['endgame', 'endgames'], opening: ['opening position', 'opening positions'], trial: ['quick trial', 'quick trials'],
  'warm-up': ['warm-up question', 'warm-up questions'], game: ['coached or pasted game', 'coached or pasted games'],
};

export function progressStats(bank: Bank, progress: Progress, now = new Date()): Stats {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const since = new Date(now.getTime() - (DAYS - 1) * 864e5);
  const recent = progress.activityByType(`${iso(since)}T00:00:00.000Z`);
  const all = progress.activityByType('');
  // A day's time: the session clock's (pauses left out, lessons and reading feedback in), or the answers' own times
  // where those add up to more (a block left unfinished isn't on the session clock; days before it was kept).
  const clock = new Map(progress.sessionTimeByDay('').map((r) => [r.day, r.ms]));
  const dayMs = (day: string, rows: { day: string; ms: number }[]) => Math.max(clock.get(day) ?? 0, rows.filter((r) => r.day === day).reduce((t, r) => t + r.ms, 0));
  const days = Array.from({ length: DAYS }, (_, i): DayActivity => {
    const day = iso(new Date(since.getTime() + i * 864e5));
    const rows = recent.filter((r) => r.day === day);
    return {
      day,
      minutes: Math.round(dayMs(day, rows) / 60000),
      exercises: rows.filter((r) => r.type !== 'game').reduce((t, r) => t + r.n, 0),
      games: rows.filter((r) => r.type === 'game').reduce((t, r) => t + r.n, 0),
    };
  });
  const byTypeMap = new Map<string, number>();
  for (const r of all) byTypeMap.set(r.type, (byTypeMap.get(r.type) ?? 0) + r.n);
  const trained = new Set(all.filter((r) => r.n > 0).map((r) => r.day));

  // The middlegame level every 25 positions, over the positions up to then (the last 150, as the summary reads it).
  const stream = progress.streamLosses();
  const history: LevelPoint[] = [];
  // Checkpoints every 25, and one at the latest position, so the history ends where the summary's level stands.
  const marks = Array.from({ length: Math.max(0, Math.floor((stream.length - MIN_JUDGED) / CHECKPOINT) + 1) }, (_, i) => MIN_JUDGED + i * CHECKPOINT);
  if (stream.length >= MIN_JUDGED && marks.at(-1) !== stream.length) marks.push(stream.length);
  for (const n of marks) {
    const e = estimate(stream.slice(Math.max(0, n - RECENT_JUDGED), n).map((x) => x.loss))!;
    history.push({ n, day: stream[n - 1]!.at.slice(0, 10), loss: e.loss, wof: e.below ? null : e.wof, low: e.below ? null : e.low, high: e.below ? null : e.high, below: e.below });
  }

  // What's unlocked (the same rules the planner uses).
  const states = unitStates(bank, progress);
  const passedUnit = (s: { status: string }) => s.status === 'mastered' || s.status === 'done';
  const s1 = states.filter(passedUnit).length, s1Done = s1 === states.length;
  const open = judgmentOpen(states);
  const mid = middlegameLevel(progress);
  const level = mid ?? 1150;
  const stage = stageOf(mid);
  const unlocks = [
    { name: 'Foundations', open: true, detail: `${s1} of ${states.length} done` },
    { name: 'Endgames', open: true, detail: `at ${endgameDepth(progress)} empty square${endgameDepth(progress) === 1 ? '' : 's'}; one more after 8 of your last 10 right (the best move, counted right)` },
    { name: 'Coached games', open: states.some((s) => s.games?.active), detail: states.some((s) => s.games?.active) ? 'the bot tests the units you’ve practised' : 'after the Corners lesson and a little practice' },
    { name: 'Guess the move', open, detail: open ? 'tournament positions; your middlegame level' : 'after Corners and X-squares' },
    { name: 'Quick trials', open, detail: open ? 'real mistakes by players at your level' : 'after Corners and X-squares' },
    { name: 'Lenses', open: progress.openedLenses().length > 0, detail: progress.openedLenses().length > 0 ? 'the books’ ideas, one at a time' : 'one at a time, each after the Foundations unit it builds on' },
    { name: 'Openings', open: s1Done, detail: s1Done ? `a repertoire of the ${repertoireSize(progress)} commonest positions` : 'after the Foundations' },
    { name: '“Play it out” depth', open: true, detail: `${stage.replyPlies} moves at stage ${stage.n}; deeper from 1500 and 1800` },
  ];
  const opened = progress.openedLenses();
  const answers = progress.lensAnswers();
  const band = bandOf(level);
  let nextFound = false;
  // The order they open in: the opened ones as they opened, then the rest most valuable first, then the skipped.
  const order = lensOrder(bank.lenses ?? [], level).map((l) => l.id);
  const rank = (id: string) => { const o = opened.findIndex((x) => x.id === id); return o >= 0 ? o : order.includes(id) ? opened.length + order.indexOf(id) : 1000 + LENSES.findIndex((d) => d.id === id); };
  const lenses = [...LENSES].sort((a, b) => rank(a.id) - rank(b.id)).map((d) => {
    const l = bank.lenses?.find((x) => x.id === d.id);
    const o = opened.find((x) => x.id === d.id);
    let status: Stats['lenses'][number]['status'];
    if (o && l) status = lensProgress(l, answers, level).mastered ? 'mastered' : 'practising';
    else if (!l || (l.worth[band] ?? 0) < ADMIT) status = 'skipped';
    else if (!nextFound) { status = 'next'; nextFound = true; } else status = 'later';
    const waits = o || status === 'skipped' ? [] : (d.after ?? states.map((s) => s.id)).filter((u) => !states.some((s) => s.id === u && passedUnit(s)));
    const after = !waits.length ? null : d.after ? waits.map((u) => states.find((s) => s.id === u)?.title ?? u).join(', ') : 'the Foundations';
    return { id: d.id, title: d.title, level: d.level, status, arm: o?.arm ?? null, after };
  });

  const g = skillGains(bank, progress);
  const k = mistakeKinds(progress, now, DAYS);
  const typical = BAND_KINDS[bandOf(middlegameLevel(progress) ?? 1150)]!;
  return {
    days,
    totals: {
      exercises: all.filter((r) => r.type !== 'game').reduce((t, r) => t + r.n, 0),
      minutes: Math.round([...new Set([...all.map((r) => r.day), ...clock.keys()])].reduce((t, d) => t + dayMs(d, all), 0) / 60000),
      daysTrained: trained.size,
      games: byTypeMap.get('game') ?? 0,
    },
    byType: [...byTypeMap].map(([type, n]) => ({ type: TYPE_NAMES[type]?.[n === 1 ? 0 : 1] ?? type, n })).sort((a, b) => b.n - a.n),
    history,
    gains: (['opening', 'middlegame', 'endgame'] as const).map((skill) => ({ skill, discs: Math.round(g[skill] * 10) / 10 })),
    gainTarget: Math.round(g.target / 10) * 10,
    kinds: (['idea', 'judgment', 'reading'] as const).map((kind) => {
      const x = k.byKind.find((b) => b.kind === kind);
      return { kind, n: x?.n ?? 0, discs: x?.discs ?? 0, share: k.n ? (x?.n ?? 0) / k.n : 0, typical: typical[kind] };
    }),
    ideas: k.ideas,
    reading: progress.replyPredictions(),
    trials: progress.trialRecord(),
    unlocks,
    lenses,
  };
}
