import { useEffect, useRef, useState, type ReactNode } from 'react';
import { unitById } from '../../core/curriculum.ts';
import { getMore, getProgress, getSession, postDrill, postPlacement, postSessionDay, type EndgamePosition, type JudgmentPosition, type MasterSegment, type OpeningLine, type OpeningPosition, type LensItem, type LensLesson, type ProgressReport, type Puzzle, type SessionPlan, type Trial, type VisionDrill } from '../api.ts';
import { MIN_JUDGED, lossAt } from '../../core/judgment.ts';
import { CoachView, type GameOutcome } from '../coach/CoachView.tsx';
import { GameTrend } from '../GameTrend.tsx';
import { PlacementOffer, PlacementRun } from './Placement.tsx';
import { EndgameItem, IDEA_NAMES, JudgmentItem, PuzzleItem, VisionDrillItem } from './items.tsx';
import { LessonItem } from './LessonItem.tsx';
import { TrialItem } from './TrialItem.tsx';
import { OpeningLineItem, lineKey } from './OpeningLine.tsx';
import { CoachNote } from './CoachNote.tsx';
import { MasterGameItem } from './MasterGame.tsx';
import { CountingLessonItem, EndgameCountItem } from './Counting.tsx';
import { pauseActive, resumeActive } from './clock.ts';
import { ComparisonPanel, LensLessonItem, LensSummary } from './Lenses.tsx';

type Item =
  | { type: 'vision'; drill: VisionDrill }
  | { type: 'puzzle'; puzzle: Puzzle }
  | { type: 'lesson'; id: string; title: string }
  | { type: 'endgame'; board: string }
  | { type: 'judgment'; position: JudgmentPosition }
  | { type: 'lens-lesson'; lesson: LensLesson }
  | { type: 'lens'; item: LensItem }
  | { type: 'endgame-position'; position: EndgamePosition }
  | { type: 'endgame-lesson'; depth: number; board: string }
  | { type: 'opening'; position: OpeningPosition }
  | { type: 'opening-line'; line: OpeningLine }
  | { type: 'master'; segment: MasterSegment }
  | { type: 'trial'; trial: Trial }
  | { type: 'game' };

interface Block {
  key: 'master' | 'warmup' | 'review' | 'new' | 'openings' | 'lenses' | 'trials' | 'judgment' | 'endgame' | 'game';
  title: string;
  minutes: number;
  items: Item[];
}

interface BlockResult {
  title: string;
  done: number;
  correct: number;
  skipped: number; // the engine failed, so they don't count
  text?: string; // instead of a score: how the game went
}

function blocksFrom(plan: SessionPlan): Block[] {
  return ([
    { key: 'master', title: 'Master game', minutes: plan.master?.minutes ?? 0, items: plan.master ? [{ type: 'master', segment: plan.master }] : [] },
    { key: 'warmup', title: 'Warm-up', minutes: plan.minutes.warmup, items: plan.warmup.map((drill) => ({ type: 'vision', drill })) },
    { key: 'review', title: 'Review', minutes: plan.minutes.review, items: plan.review.map((puzzle) => ({ type: 'puzzle', puzzle })) },
    {
      key: 'new', title: 'New', minutes: plan.minutes.new,
      items: [...(plan.lesson ? [{ type: 'lesson', id: plan.lesson.id, title: plan.lesson.title }] : []), ...plan.fresh.map((puzzle) => ({ type: 'puzzle', puzzle }))],
    },
    {
      key: 'openings', title: 'Openings', minutes: plan.minutes.openings,
      items: [...(plan.openings.lesson ? [{ type: 'lesson', id: plan.openings.lesson.id, title: plan.openings.lesson.title } as Item] : []),
        ...(plan.openings.lines ?? []).map((line): Item => ({ type: 'opening-line', line })), ...plan.openings.positions.map((position): Item => ({ type: 'opening', position }))],
    },
    {
      key: 'lenses', title: 'Lenses', minutes: plan.minutes.lenses,
      items: [...(plan.lenses.lesson ? [{ type: 'lens-lesson', lesson: plan.lenses.lesson }] : []), ...plan.lenses.positions.map((item) => ({ type: 'lens', item }))],
    },
    { key: 'trials', title: 'Quick trials', minutes: plan.minutes.trials, items: plan.trials.items.map((trial) => ({ type: 'trial', trial })) },
    {
      key: 'judgment', title: 'Guess the move', minutes: plan.minutes.judgment,
      items: plan.judgment.positions.map((position) => ({ type: 'judgment', position })),
    },
    {
      key: 'endgame', title: 'Endgame', minutes: plan.minutes.endgame,
      items: [
        ...(plan.endgame.lesson ? [{ type: 'endgame-lesson', ...plan.endgame.lesson }] : []),
        ...plan.endgame.positions.map((position) => ({ type: 'endgame-position', position })), ...plan.endgame.boards.map((board) => ({ type: 'endgame', board })),
      ],
    },
    { key: 'game', title: 'Coached game', minutes: plan.minutes.game, items: plan.game ? [{ type: 'game' }] : [] },
  ] as Block[]).filter((b) => b.items.length > 0);
}

/** "1 empty square", "4 empty squares". */
export const emptySquares = (n: number) => `${n} empty square${n === 1 ? '' : 's'}`;

/** "under a minute", "23 min", "1 h 05 min". */
export const duration = (s: number) => {
  const m = Math.round(s / 60);
  return m < 1 ? 'under a minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
};
const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, Math.floor(s)) % 60).padStart(2, '0')}`;

/**
 * Today's progress, kept in the browser so a reload or a closed tab continues where you stopped: finished blocks and
 * their results, the items already answered, the current block's elapsed time and its running tallies.
 */
interface SavedSession {
  date: string;
  finished: boolean;
  results: BlockResult[];
  doneBlocks: string[];
  answered: string[];
  current: { key: string; elapsed: number } | null; // seconds into the block you stopped in
  tally: { done: number; correct: number; skipped: number };
  drillTally: Record<string, { correct: number; total: number }>;
  judged: number[];
  endgameNote: string | null;
  /** The reading ladder's change after today's warm-up, if any. */
  readingNote?: string | null;
  mastered: string[];
  /** Seconds spent in today's finished blocks, pauses left out ("Keep going" rounds included). */
  spent?: number;
}
const SESSION_KEY = 'othello-trainer.session';
/** No input for this long pauses the session (from your last input): you've stepped away. */
const IDLE_MS = 5 * 60_000;
const freshSession = (date: string): SavedSession => ({
  date, finished: false, results: [], doneBlocks: [], answered: [], current: null,
  tally: { done: 0, correct: 0, skipped: 0 }, drillTally: {}, judged: [], endgameNote: null, mastered: [],
});
function loadSaved(date: string): SavedSession | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as SavedSession | null;
    return s?.date === date ? s : null;
  } catch {
    return null;
  }
}
function writeSaved(s: SavedSession) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch { /* the session just won't survive a reload */ }
}
/**
 * Sends the server the saved session's total time for its day: the Progress page's minutes. The server keeps the
 * larger total, so sending it again is harmless, and a total that didn't get through (or one kept before the server
 * asked for it) arrives on the next visit to Train or Progress.
 */
export async function sendSessionTime(): Promise<void> {
  let s: SavedSession | null = null;
  try { s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as SavedSession | null; } catch { return; }
  if (s?.date && (s.spent ?? 0) >= 1) await postSessionDay(s.date, s.spent! * 1000).catch(() => {});
}

/** An item's identity within a day, to skip what's been answered when you continue. */
function itemKey(it: Item): string {
  switch (it.type) {
    case 'vision': return `vision:${it.drill.kind}:${it.drill.board}:${it.drill.move ?? ''}`;
    case 'puzzle': return `puzzle:${it.puzzle.id}`;
    case 'lesson': return `lesson:${it.id}`;
    case 'endgame': return `endgame:${it.board}`;
    case 'judgment': return `judgment:${it.position.board}`;
    case 'trial': return `trial:${it.trial.board}`;
    case 'lens-lesson': return `lens-lesson:${it.lesson.id}`;
    case 'lens': return `lens:${it.item.board}`;
    case 'endgame-position': return `endgame:${it.position.board}`;
    case 'endgame-lesson': return `endgame-lesson:${it.depth}`;
    case 'opening': return `opening:${it.position.board}`;
    case 'opening-line': return lineKey(it.line);
    case 'master': return `master:${it.segment.game.key}:${it.segment.from}`;
    case 'game': return 'game';
  }
}

/**
 * Today's 20 minutes: warm-up, review, new material, guess the move, endgame (or, on a game day, a coached game),
 * then a summary.
 */
export function TrainView({ onPlayGame, active = true }: { onPlayGame?: () => void; active?: boolean }) {
  const [plan, setPlan] = useState<SessionPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [blockIdx, setBlockIdx] = useState(-1); // -1: intro; blocks.length: summary
  const [itemIdx, setItemIdx] = useState(0);
  const [results, setResults] = useState<BlockResult[]>([]);
  const [endgameNote, setEndgameNote] = useState<string | null>(null);
  const [readingNote, setReadingNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const blockStart = useRef(Date.now());
  const drillTally = useRef<Record<string, { correct: number; total: number }>>({});
  const judged = useRef<number[]>([]);
  const [report, setReport] = useState<ProgressReport | null>(null);
  const [masteredToday, setMasteredToday] = useState<string[]>([]);
  const [placing, setPlacing] = useState(false);
  const tally = useRef({ done: 0, correct: 0, skipped: 0 });
  const sess = useRef<SavedSession | null>(null);
  const persist = (patch: Partial<SavedSession>) => {
    if (!sess.current) return;
    sess.current = { ...sess.current, ...patch };
    writeSaved(sess.current);
  };
  // Pause: when it began (null: running). The block's clock stops while paused.
  const [paused, setPaused] = useState<number | null>(null);
  const [pausedWhy, setPausedWhy] = useState<string | null>(null);
  const [spent, setSpent] = useState(0); // seconds trained today, finished blocks only
  /** Adds the block just finished (or a part of it) to today's time, and sends the server the new total. */
  const addSpent = () => {
    const s = (sess.current?.spent ?? 0) + elapsed();
    setSpent(s);
    if (sess.current) postSessionDay(sess.current.date, s * 1000).catch(() => {});
    return s;
  };
  const [continuing, setContinuing] = useState(false); // today's session was started before this visit

  const [more, setMore] = useState<'idle' | 'loading' | 'none'>('idle');
  /** Keep going (R1): another 10 minutes of positions never answered, after today's. Results add to today's. */
  const keepGoing = () => {
    setMore('loading');
    getMore().then((p) => {
      const bs = blocksFrom(p);
      if (!bs.length) { setMore('none'); return; }
      setMore('idle');
      judged.current = []; // the summary's guess-the-move row counts each chunk's positions
      setPlan(p);
      setBlocks(bs);
      startBlock(0, bs);
    }).catch(() => setMore('none'));
  };

  const load = () => {
    getSession().then((p) => {
      setPlan(p);
      const s = loadSaved(p.date);
      sess.current = s ?? freshSession(p.date);
      void sendSessionTime();
      if (!s) { setBlocks(blocksFrom(p)); return; }
      // Continue today's session: its results so far, and only what's left.
      tally.current = s.tally;
      drillTally.current = s.drillTally;
      judged.current = s.judged;
      setResults(s.results);
      setEndgameNote(s.endgameNote);
      setReadingNote(s.readingNote ?? null);
      setMasteredToday(s.mastered);
      setSpent(s.spent ?? 0);
      if (s.finished) { setBlocks([]); setBlockIdx(0); return; }
      setContinuing(s.results.length > 0 || s.answered.length > 0);
      setBlocks(blocksFrom(p).filter((b) => !s.doneBlocks.includes(b.key))
        .map((b) => ({ ...b, items: b.items.filter((it) => !s.answered.includes(itemKey(it))) })).filter((b) => b.items.length > 0));
    }).catch((e) => setError(String(e)));
    getProgress().then(setReport).catch(() => {});
  };
  useEffect(load, []);
  /** After the placement check: today's plan starts from the new current unit. */
  const afterPlacement = () => {
    setPlacing(false);
    setBlockIdx(-1);
    load();
  };
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const block = blocks[blockIdx];
  const finished = plan !== null && blockIdx >= blocks.length;
  // Progress at the start, and again once today's answers are in.
  useEffect(() => {
    if (blockIdx === -1 || finished) getProgress().then(setReport).catch(() => {});
    if (finished) persist({ finished: true, current: null });
  }, [blockIdx === -1, finished]); // eslint-disable-line react-hooks/exhaustive-deps
  const elapsed = () => ((paused ?? Date.now()) - blockStart.current) / 1000;
  const remaining = block ? block.minutes * 60 - ((paused ?? now) - blockStart.current) / 1000 : 0;

  /**
   * Stops the block's clock and the one answers are timed by (src/web/train/clock.ts). `at` back-dates the pause:
   * after a while with no input, to your last input.
   */
  const pause = (at = Date.now(), why: string | null = null) => {
    if (paused !== null || !block || block.key === 'game') return;
    setPaused(at);
    setPausedWhy(why);
    pauseActive(performance.now() - (Date.now() - at));
    persist({ current: { key: block.key, elapsed: (at - blockStart.current) / 1000 } });
  };
  const resume = () => {
    if (paused === null) return;
    blockStart.current += Date.now() - paused;
    resumeActive();
    setPaused(null);
    setNow(Date.now());
  };
  // Switching to another tab or window pauses the clock.
  const pauseRef = useRef(pause);
  pauseRef.current = pause;
  // So does leaving for another of the app's tabs: training stays where it is, clock stopped.
  useEffect(() => { if (!active) pauseRef.current(); }, [active]);
  // Each item opens at the top of the page: on a phone you scroll down to its buttons, and the next board would
  // otherwise open scrolled off the screen.
  // (A block body: Chrome's scrollTo returns a promise, which React would take for a cleanup function.)
  useEffect(() => { window.scrollTo(0, 0); }, [blockIdx, itemIdx]);
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') pauseRef.current(); };
    const onBlur = () => pauseRef.current();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('blur', onBlur);
    // Away with the window still in front: no input for IDLE_MS pauses from your last input.
    let last = Date.now();
    const touch = () => { last = Date.now(); };
    const inputs = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const;
    for (const e of inputs) window.addEventListener(e, touch, { passive: true });
    const idle = setInterval(() => { if (Date.now() - last > IDLE_MS) pauseRef.current(last, `No input for ${IDLE_MS / 60_000} minutes, so the clock stopped at your last one.`); }, 15_000);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('blur', onBlur);
      for (const e of inputs) window.removeEventListener(e, touch);
      clearInterval(idle);
    };
  }, []);

  /** Starts block `i` of `list`; the block you stopped in continues its clock where it was. */
  const startBlock = (i: number, list = blocks) => {
    const saved = sess.current?.current;
    blockStart.current = Date.now() - (saved && saved.key === list[i]?.key ? saved.elapsed * 1000 : 0);
    resumeActive();
    setPaused(null);
    setNow(Date.now());
    setBlockIdx(i);
    setItemIdx(0);
  };

  const finishBlock = async (b: Block, done: number, correct: number, skipped: number) => {
    // Guess the move has no right or wrong, only discs lost.
    const losses = judged.current;
    const parts = losses.length ? [`${losses.length} position${losses.length === 1 ? '' : 's'} · ${(losses.reduce((a, x) => a + x, 0) / losses.length).toFixed(1)} discs lost per move`] : [];
    const next = [...results, b.key === 'judgment'
      ? { title: b.title, done: 0, correct: 0, skipped: 0, text: parts.join(' · ') }
      : { title: b.title, done, correct, skipped }];
    setResults(next);
    persist({ results: next, doneBlocks: [...(sess.current?.doneBlocks ?? []), b.key], current: null, tally: { done: 0, correct: 0, skipped: 0 }, drillTally: {}, judged: [], spent: addSpent() });
    if (b.key === 'warmup') {
      const ms = Date.now() - blockStart.current;
      const kinds = Object.entries(drillTally.current);
      for (const [kind, t] of kinds) {
        const r = await postDrill(kind as 'legal-moves' | 'flips' | 'reading', t.correct, t.total, ms / kinds.length).catch(() => null);
        // The reading ladder: how many moves to picture next time.
        if (kind === 'reading' && r?.plies !== undefined) {
          const shown = plan?.warmup.find((d) => d.kind === 'reading')?.line?.length ?? r.plies;
          const note = r.plies > shown ? `Reading in your head: ${r.plies} moves from next time.` : r.plies < shown ? `Reading in your head steps back to ${r.plies} move${r.plies === 1 ? '' : 's'} next time.` : '';
          if (note) { setReadingNote(note); persist({ readingNote: note }); }
        }
      }
    }
    if (b.key === 'endgame' && done > 0) { // all skipped: the ladder stays where it is
      const r = await postDrill('endgame', correct, done, Date.now() - blockStart.current).catch(() => null);
      if (r?.empties !== undefined && plan) {
        const note = r.empties > plan.endgame.empties ? `Endgame level up: ${emptySquares(r.empties)} from next time.`
          : r.empties < plan.endgame.empties ? `Endgame steps back to ${emptySquares(r.empties)} next time.`
          : `Endgame stays at ${emptySquares(r.empties)}.`;
        setEndgameNote(note);
        persist({ endgameNote: note });
      }
    }
    startBlock(blockIdx + 1);
  };

  const onItemDone = (correct: boolean | null) => {
    if (!block) return;
    const item = block.items[itemIdx]!;
    if (correct === null) tally.current.skipped++;
    else if (item.type !== 'lesson' && item.type !== 'lens-lesson' && item.type !== 'endgame-lesson') {
      tally.current.done++;
      if (correct) tally.current.correct++;
    }
    if (item.type === 'vision') {
      const t = (drillTally.current[item.drill.kind] ??= { correct: 0, total: 0 });
      t.total++;
      if (correct) t.correct++;
    }
    // Saved as you go: a reload continues after this item, with this block's clock and tallies.
    persist({
      answered: [...(sess.current?.answered ?? []), itemKey(item)], current: { key: block.key, elapsed: elapsed() },
      tally: { ...tally.current }, drillTally: { ...drillTally.current }, judged: [...judged.current],
    });
    // A counting lesson doesn't eat the block's time: its clock starts after it (the lesson's time still counts today).
    if (item.type === 'endgame-lesson' && itemIdx + 1 < block.items.length) {
      persist({ spent: addSpent(), current: null });
      blockStart.current = Date.now();
      setNow(Date.now());
      setItemIdx(itemIdx + 1);
      return;
    }
    const timeUp = elapsed() >= block.minutes * 60;
    if (itemIdx + 1 < block.items.length && !timeUp) {
      setItemIdx(itemIdx + 1);
      return;
    }
    const { done, correct: right, skipped } = tally.current;
    tally.current = { done: 0, correct: 0, skipped: 0 };
    void finishBlock(block, done, right, skipped);
  };

  /** A master game round is over: no score, a line on how it went. */
  const onMasterDone = (summary: string) => {
    const next = [...results, { title: 'Master game', done: 0, correct: 0, skipped: 0, text: summary }];
    setResults(next);
    persist({ results: next, doneBlocks: [...(sess.current?.doneBlocks ?? []), 'master'], current: null, spent: addSpent() });
    startBlock(blockIdx + 1);
  };

  /** The game block is over: no score, a line on how it went. */
  const onGameDone = (o: GameOutcome) => {
    const res = o.mine > o.theirs ? 'won' : o.mine < o.theirs ? 'lost' : 'drew';
    const parts = [`You ${res} ${o.mine}–${o.theirs}`];
    if (o.spotted + o.missed > 0) parts.push(`${o.spotted} spotted, ${o.missed} missed`);
    if (o.avgLoss !== null) parts.push(`${o.avgLoss} discs lost per move`);
    const next = [...results, { title: 'Coached game', done: 0, correct: 0, skipped: 0, text: parts.join(' · ') }];
    setResults(next);
    persist({ results: next, doneBlocks: [...(sess.current?.doneBlocks ?? []), 'game'], current: null, spent: addSpent() });
    startBlock(blockIdx + 1);
  };

  if (error) return <main className="train-message"><p className="error">Couldn’t load today’s session: {error}</p></main>;
  if (!plan) return <main className="train-message"><p>Preparing today’s session…</p></main>;
  if (!plan.bankAvailable) {
    return (
      <main className="train-message">
        <h2>The puzzle bank isn’t built yet</h2>
        <p>Training uses positions from the books in <code>books/</code>. Build the bank with the scripts in <code>scripts/books/</code> (extract, interpret, verify, then export), then reload.</p>
      </main>
    );
  }

  if (blockIdx === -1 && plan.placement) {
    return placing
      ? <PlacementRun puzzles={plan.placement} onDone={afterPlacement} />
      : <PlacementOffer count={plan.placement.length} onCheck={() => setPlacing(true)}
          onSkip={() => postPlacement(null).then(afterPlacement).catch((e) => setError(String(e)))} />;
  }

  if (blockIdx === -1) {
    return (
      <main className="train-message">
        <h2>{continuing ? 'Continue today’s session' : 'Today’s session'}</h2>
        {continuing && <p>Your answers so far are saved; here’s what’s left.</p>}
        {plan.unit && <p className="unit-line">{plan.lesson ? 'New unit' : 'Working on'}: <strong>{plan.unit.title}</strong> <span className="hint">({plan.unit.stage})</span></p>}
        <ol className="plan">
          {blocks.map((b) => (
            <li key={b.key}><strong>{b.title}</strong> · {b.key === 'game' ? `about ${b.minutes} min · a full game, then its review`
              : `${b.minutes} min · ${b.items.length} item${b.items.length === 1 ? '' : 's'}`}</li>
          ))}
        </ol>
        {plan.game && <p>Today is a game day: put what you’ve learned into a real game, then see your biggest mistakes explained.</p>}
        <p className="hint">Each block has a time budget; when it runs out, you finish the item you’re on and move on.{plan.game && ' The game has no time limit.'}</p>
        <button className="primary big" onClick={() => startBlock(0)}>{continuing ? 'Continue' : 'Start'}</button>
        {report && <Standing report={report} />}
      </main>
    );
  }

  if (!block) {
    const done = results.reduce((s, r) => s + r.done, 0);
    const right = results.reduce((s, r) => s + r.correct, 0);
    return (
      <main className="train-message">
        <h2>Done for today</h2>
        <CoachNote results={results} mastered={masteredToday} report={report} />
        <table className="summary">
          <tbody>
            {results.map((r, i) => (
              <tr key={`${i}-${r.title}`}><td>{r.title}</td><td>{r.text}{r.done ? `${r.correct} / ${r.done} right` : ''}{r.skipped ? `${r.done ? ', ' : ''}${r.skipped} skipped (engine error)` : ''}</td></tr>
            ))}
            {done > 0 && <tr><td><strong>Total</strong></td><td><strong>{right} / {done}</strong></td></tr>}
          </tbody>
        </table>
        {spent > 0 && <p className="time-today"><strong>Time today:</strong> {duration(spent)} <span className="hint">(time in today’s sessions, pauses left out)</span></p>}
        {endgameNote && <p>{endgameNote}</p>}
        {readingNote && <p>{readingNote}</p>}
        {masteredToday.map((t) => <p key={t} className="mastered">Unit mastered: {t}</p>)}
        {report && (
          <>
            <div className="next-game">
              <p>Want to keep going? Another 10 minutes{report.units.every((u) => u.status === 'mastered' || u.status === 'done') ? ': the next moves of a master game, then new positions' : ' of new positions'}, split the same way by where your discs go.</p>
              <button className="primary" onClick={keepGoing} disabled={more === 'loading'}>{more === 'loading' ? 'Planning…' : 'Keep going'}</button>
              {more === 'none' && <p className="hint">Nothing more for today: you’ve answered everything there is at your level.</p>}
            </div>
            {onPlayGame && !plan.game && report.units.some((u) => u.games?.active) && (
              <div className="next-game">
                <p>Want more? A coached game (10 to 15 minutes) puts what you’ve learned into a real game. Your sessions include one about three days a week.</p>
                <button onClick={onPlayGame}>Play a coached game</button>
              </div>
            )}
            {/* The numbers behind the note: levels, this week's mistakes, lenses and the comparison, the path. */}
            <details className="session-details">
              <summary>Details: your levels, this week’s mistakes, lenses, your path</summary>
              <SkillLevels report={report} />
              <MistakeKinds k={report.kinds} />
              <LensSummary lenses={report.lenses} />
              <ComparisonPanel c={report.comparison} own={report.ownProfile} />
              <Path report={report} />
              {report.games.length > 0 && <div className="trend-summary"><h3>Your coached games</h3><GameTrend games={report.games} /></div>}
            </details>
          </>
        )}
        <p className="hint">What you missed comes back sooner, and what you got right later. Reviews show a new position for the same idea, except openings and positions from your own games and guess the move.</p>
      </main>
    );
  }

  const item = block.items[itemIdx]!;
  // Only the current unit's own items name it: a review, or an earlier unit mixed into New, shouldn't
  // say which idea it's about. Spotting that is part of the exercise.
  const named = item.type === 'puzzle' && block.key === 'new' && item.puzzle.unit === plan.unit?.id;
  const unitTitle = named ? unitById(item.puzzle.unit!)?.title : null;
  const header = block.key === 'game' ? (
    <div className="block-header">
      <span className="block-title">{block.title}</span>
      <span className="hint">no time limit</span>
    </div>
  ) : (
    <div className="block-header">
      <span className="block-title">{block.title}{unitTitle && <span className="unit-sub"> · {unitTitle}</span>}</span>
      <span>{itemIdx + 1} / {block.items.length}</span>
      <span className={remaining < 30 ? 'time low' : 'time'}>{clock(remaining)}</span>
      <button className="pause" onClick={() => pause()} title="Stop the clock">Pause</button>
    </div>
  );
  const key = `${blockIdx}-${itemIdx}`;
  // A coached game in the session isn't kept open in the background: the Coached game tab has the same game (it's
  // saved, and continues when you come back).
  if (item.type === 'game' && !active) return null;
  const view = renderItem(item, key, header, plan);
  return (
    <>
      {view}
      {paused !== null && (
        <div className="paused-overlay">
          <div className="paused-card">
            <h2>Paused</h2>
            {pausedWhy && <p>{pausedWhy}</p>}
            <p>The block’s clock is stopped, and your answers so far are saved. You can also close the tab: today’s session continues where you left it.</p>
            <button className="primary big" onClick={resume}>Resume</button>
          </div>
        </div>
      )}
    </>
  );

  function renderItem(item: Item, key: string, header: ReactNode, plan: SessionPlan) {
  switch (item.type) {
    case 'vision': return <VisionDrillItem key={key} drill={item.drill} header={header} onDone={onItemDone} vision={plan?.vision} />;
    case 'puzzle': return <PuzzleItem key={key} puzzle={item.puzzle} header={header} onDone={onItemDone} vision={plan?.vision}
      onMastered={(t) => { const m = masteredToday.includes(t) ? masteredToday : [...masteredToday, t]; setMasteredToday(m); persist({ mastered: m }); }} />;
    case 'lens-lesson': return <LensLessonItem key={key} lesson={item.lesson} header={header} onDone={onItemDone} />;
    case 'lens': return <JudgmentItem key={key} position={item.item} lens={item.item} header={header} onDone={onItemDone} onLoss={() => {}} />;
    case 'judgment': return <JudgmentItem key={key} position={item.position} header={header} onDone={onItemDone}
      onLoss={(l) => judged.current.push(l)} intro={plan.judgment.firstTime && itemIdx === 0} />;
    case 'trial': return <TrialItem key={key} trial={item.trial} header={header} onDone={onItemDone} intro={plan.trials.firstTime && itemIdx === 0} />;
    case 'opening': return <JudgmentItem key={key} position={item.position} opening={{ position: item.position, repertoire: plan.openings.repertoire }} header={header} onDone={onItemDone} onLoss={() => {}} intro={plan.openings.firstTime && itemIdx === (plan.openings.lines ?? []).length} />;
    case 'opening-line': return <OpeningLineItem key={key} line={item.line} header={header} onDone={onItemDone} intro={plan.openings.firstTime && itemIdx === 0} />;
    case 'endgame-position': return <EndgameCountItem key={key} position={item.position} header={header} onDone={onItemDone} />;
    case 'endgame-lesson': return <CountingLessonItem key={key} depth={item.depth} board={item.board} header={header} onDone={onItemDone} />;
    case 'endgame': return <EndgameItem key={key} board={item.board} header={header} onDone={onItemDone} intro={plan.endgame.firstTime && itemIdx === 0} />;
    case 'lesson': return <LessonItem key={key} lessonId={item.id} title={item.title} header={header} onDone={onItemDone} />;
    case 'game': return <CoachView key={key} session={{ header, onDone: onGameDone }} />;
    case 'master': return <MasterGameItem key={key} segment={item.segment} header={header} onDone={onMasterDone} />;
  }
  }
}

/** Streak, the current unit's mastery check, and the endgame level. */
/** Your endgame level at the ladder's depth, in words (B6). */
const endgameNote = (l: ProgressReport['endgameLevel'], empties: number) => !l
  ? `your level shows after 15 positions near your ladder’s depth (now ${emptySquares(empties)}).`
  : `at about ${emptySquares(l.empties)} you lose ${l.loss} discs a move, ${l.beyond === 'below' ? 'more than players under 1200 do' : l.beyond === 'above' ? 'less than players rated 2100+ do' : `like players rated about ${l.wof}`}.`;

/** Your level and stage in each skill (B9, B11): middlegame, endgame, openings. */
function SkillLevels({ report }: { report: ProgressReport }) {
  const { stages } = report;
  const stage = (s: { n: number; name: string }) => `stage ${s.n} of 5 (${s.name})`;
  return (
    <div className="skills">
      <JudgmentLevel j={report.judgment} />
      {report.judgment.recent && <p className="hint">Middlegame: {stage(stages.middlegame)}.</p>}
      <p><strong>Endgame:</strong> {endgameNote(report.endgameLevel, report.endgameEmpties)}{stages.endgame && <span className="hint"> Endgame: {stage(stages.endgame)}.</span>}</p>
      <p><strong>Openings:</strong> {!report.openingLevel ? (report.units.every((u) => u.status === 'mastered' || u.status === 'done')
        ? 'your level shows after 30 opening positions.' : 'they come once the Foundations are done.')
        : report.openingLevel.below ? `${report.openingLevel.loss} discs lost a move, below WOF ${report.openingLevel.below}.`
        : `your last ${report.openingLevel.n} opening positions play like a WOF ${report.openingLevel.wof} player (90% range ${report.openingLevel.low}–${report.openingLevel.high}).`}
        {stages.opening && <span className="hint"> Openings: {stage(stages.opening)}.</span>}</p>
    </div>
  );
}

const KIND_LABELS = { idea: 'ideas', judgment: 'judgment', reading: 'reading' } as const;
/** This week's traced mistakes (B3): discs lost by kind, and the ideas named most. */
function MistakeKinds({ k }: { k: ProgressReport['kinds'] }) {
  if (!k.n) return null;
  return (
    <div className="kinds">
      <h3>This week’s mistakes</h3>
      <p>{k.n} mistake{k.n === 1 ? '' : 's'} cost {k.discs} discs: {k.byKind.map((x) => `${x.discs} to ${KIND_LABELS[x.kind]} (${x.n})`).join(', ')}.</p>
      {k.ideas.length > 0 && <p className="hint">Ideas named most: {k.ideas.map((i) => `${IDEA_NAMES[i.idea] ?? i.idea} (${i.discs} discs)`).join(', ')}.</p>}
      <p className="hint">Reading mistakes come back as reviews with their line; judgment grows with more positions; the ideas are what your lenses train.</p>
    </div>
  );
}

function Standing({ report }: { report: ProgressReport }) {
  const cur = report.units.find((u) => u.status === 'current');
  return (
    <p className="hint standing">
      {report.streak > 0 ? `${report.streak}-day streak. ` : ''}
      {cur && cur.recent.of > 0 && `${cur.title}: ${cur.recent.right} of your last ${cur.recent.of} first tries right (mastered at ${cur.recent.pass} of ${cur.recent.window}). `}
      Endgames at {emptySquares(report.endgameEmpties)}.
      {report.judgment.recent && (report.judgment.recent.below
        ? ` Middlegame judgment: ${report.judgment.recent.loss} discs lost a move (below WOF ${report.judgment.recent.below}).`
        : ` Middlegame judgment: about WOF ${report.judgment.recent.wof}.`)}
    </p>
  );
}

/** What guess the move says about your middlegame, with its uncertainty. */
function JudgmentLevel({ j }: { j: ProgressReport['judgment'] }) {
  if (j.judged === 0) return null;
  if (!j.recent) return <p className="hint">Guess the move: {j.judged} position{j.judged === 1 ? '' : 's'} so far. Your middlegame level shows from {MIN_JUDGED}.</p>;
  const first = j.first && (j.first.below ? ` Your first ${j.first.n}: ${j.first.loss} discs a move.` : ` Your first ${j.first.n}: about ${j.first.wof}.`);
  if (j.recent.below) return (
    <div className="judgment-level">
      <p>
        <strong>Middlegame judgment:</strong> your last {j.recent.n} guess-the-move positions lose {j.recent.loss} discs a move.{first}
      </p>
      <p className="hint">
        That’s below WOF {j.recent.below}, where tournament players’ discs lost stop telling ratings apart, so no number yet. Players
        rated {j.recent.below} lose about {lossAt(j.recent.below).toFixed(1)} discs a move: that’s the next mark.
      </p>
    </div>
  );
  return (
    <div className="judgment-level">
      <p>
        <strong>Middlegame judgment:</strong> your last {j.recent.n} guess-the-move positions play like a WOF {j.recent.wof} player
        {' '}(90% range {j.recent.low}–{j.recent.high}), losing {j.recent.loss} discs a move.{first}
      </p>
      <p className="hint">
        Measured against tournament players’ moves in their games. They had a clock and you don’t, so expect your games to run below it.
        {j.recent.spread !== null && ` Players with the same middlegame are rated about ${Math.round(j.recent.spread / 10) * 10} points either side of it: openings, endgames and the clock count too.`}
      </p>
    </div>
  );
}

const MARK: Record<string, string> = { mastered: '✓', done: '✓', current: '●', locked: '○' };

/** The learning path: every unit with its status. */
export function Path({ report }: { report: ProgressReport }) {
  const stages = [...new Set(report.units.map((u) => u.stage))];
  return (
    <>
      <h3>Your path</h3>
      {stages.map((st) => {
        const units = report.units.filter((u) => u.stage === st);
        const done = units.filter((u) => u.status === 'mastered' || u.status === 'done').length;
        return (
          <div key={st} className="stage">
            <p className="stage-title">{st} <span className="hint">{done} of {units.length} units</span></p>
            <ol className="units">
              {units.map((u) => (
                <li key={u.id} className={u.status}>
                  <span className="mark">{MARK[u.status]}</span>
                  <span className="title">{u.title}</span>
                  <span className="nums">
                    {u.status === 'current' && u.recent.of > 0 && `${u.recent.right}/${u.recent.of} recent · need ${u.recent.pass}/${u.recent.window}`}
                    {(u.status === 'mastered' || u.status === 'done') && (u.tried ? `${u.right}/${u.tried} first tries` : 'known already')}
                    {u.games?.active && u.games.recent.of > 0 && ` · in games ${u.games.recent.right}/${u.games.recent.of}`}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        );
      })}
    </>
  );
}
