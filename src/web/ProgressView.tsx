import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getProgress, getStats, type ProgressReport, type Stats } from './api.ts';
import { GameTrend } from './GameTrend.tsx';
import { IDEA_NAMES } from './train/items.tsx';
import { Path, emptySquares, sendSessionTime } from './train/TrainView.tsx';

// One series per chart, in the app's accent; reference lines and the range band are recessive greys and tints, and
// every value is also in a table view.
const ACCENT = '#138a5c';
const BAND = 'rgba(19, 138, 92, 0.14)';
const REF = '#7b827c';
const SURFACE = '#fffdf8';
const TARGET = 2150;
const FLOOR = 1300;

const dayName = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const shortDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '–');
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Width of a chart's box, so the SVG is drawn at its real size and text stays at its set size. */
function useWidth(min = 280): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(760);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(min, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return [ref, w];
}

/**
 * Your progress (U25–U31 gathered on one page): stat tiles, your level per skill and the middlegame's history,
 * activity day by day, strengths and weaknesses, and what the path has unlocked.
 */
export function ProgressView() {
  const [report, setReport] = useState<ProgressReport | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getProgress().then(setReport, (e) => setError(String(e)));
    // The day's minutes come from the session clock: send the saved total first, then read the stats.
    sendSessionTime().then(getStats).then(setStats, (e) => setError(String(e)));
  }, []);
  if (error) return <main className="progress-page"><p className="error">Couldn’t load your progress: {error}</p></main>;
  if (!report || !stats) return <main className="progress-page"><p>Loading your progress…</p></main>;
  const t = stats.totals;
  return (
    <main className="progress-page">
      <h2>Your progress</h2>
      <div className="tiles">
        <Tile value={report.streak} label="day streak" />
        <Tile value={t.daysTrained} label="days trained" />
        <Tile value={t.exercises.toLocaleString()} label="exercises" />
        <Tile value={t.minutes < 120 ? `${t.minutes}` : `${(t.minutes / 60).toFixed(1)}`} label={t.minutes < 120 ? 'minutes' : 'hours'} />
        <Tile value={t.games} label="games reviewed" />
      </div>

      <Section title="Your level">
        <Levels report={report} />
        <h4>Middlegame level over time</h4>
        <LevelChart history={stats.history} judged={report.judgment.judged} />
      </Section>

      <Section title="Activity">
        <h4>Minutes a day, last 30 days</h4>
        <MinutesChart days={stats.days} />
        {stats.byType.length > 0 && (
          <p className="hint">All time: {stats.byType.map((x) => `${x.n.toLocaleString()} ${x.type}`).join(' · ')}.</p>
        )}
        {report.games.length >= 2 && <><h4>Coached games</h4><GameTrend games={report.games} /></>}
      </Section>

      <Section title="Strengths and weaknesses">
        <Strengths stats={stats} report={report} />
      </Section>

      <Section title="Unlocked">
        <ul className="unlocks">
          {stats.unlocks.map((u) => (
            <li key={u.name} className={u.open ? 'open' : 'locked'}>
              <span className="mark" aria-hidden>{u.open ? '✓' : '○'}</span>
              <span className="name">{u.name}</span>
              <span className="detail">{u.open ? u.detail : `opens ${u.detail}`}</span>
            </li>
          ))}
        </ul>
        <h4>Concepts: Foundations</h4>
        <div className="pg-path"><Path report={report} /></div>
        <h4>Concepts: lenses</h4>
        <LensList stats={stats} report={report} />
      </Section>
    </main>
  );
}

function Tile({ value, label }: { value: ReactNode; label: string }) {
  return <div className="tile"><span className="tile-value">{value}</span><span className="tile-label">{label}</span></div>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="pg-section"><h3>{title}</h3>{children}</section>;
}

/** Each skill's level and stage, in a sentence. */
function Levels({ report }: { report: ProgressReport }) {
  const j = report.judgment.recent, e = report.endgameLevel, o = report.openingLevel, s = report.stages;
  const stage = (st: { n: number; name: string } | null) => (st ? `stage ${st.n} of 5 (${st.name})` : 'no stage yet');
  const rows: { skill: string; level: string; detail: string; stage: string }[] = [
    {
      skill: 'Middlegame',
      level: !j ? '–' : j.below ? `below ${j.below}` : `WOF ${j.wof}`,
      detail: !j ? `shows after 30 guess-the-move positions (${report.judgment.judged} so far)`
        : j.below ? `${j.loss} discs lost a move over your last ${j.n}` : `90% range ${j.low}–${j.high}; ${j.loss} discs lost a move over your last ${j.n}`,
      stage: j ? stage(s.middlegame) : 'no stage yet',
    },
    {
      skill: 'Endgame',
      level: !e ? '–' : e.beyond === 'below' ? 'below 1200' : e.beyond === 'above' ? '2100+' : `about ${e.wof}`,
      detail: !e ? `shows after 15 positions near your ladder’s depth (${emptySquares(report.endgameEmpties)})` : `${e.loss} discs lost a move at about ${emptySquares(e.empties)}`,
      stage: stage(s.endgame),
    },
    {
      skill: 'Openings',
      level: !o ? '–' : o.below ? `below ${o.below}` : `WOF ${o.wof}`,
      detail: !o ? 'shows after 30 opening positions; openings come once the Foundations are done' : `${o.loss} discs lost a move over your last ${o.n}`,
      stage: stage(s.opening),
    },
  ];
  return (
    <table className="pg-table levels">
      <thead><tr><th>Skill</th><th>Level</th><th>Stage</th><th></th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.skill}><td><strong>{r.skill}</strong></td><td className="num">{r.level}</td><td>{r.stage}</td><td className="hint">{r.detail}</td></tr>)}</tbody>
    </table>
  );
}

/**
 * The middlegame level every 25 guess-the-move positions, as a WOF rating with its 90% range, against the goal (2150)
 * and the scale's floor (1300), below which discs lost no longer tell ratings apart: those checkpoints sit on the
 * floor line, hollow, with their discs lost in the tooltip.
 */
function LevelChart({ history, judged }: { history: Stats['history']; judged: number }) {
  const [box, W] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  if (history.length === 0) {
    return <p className="hint">Your middlegame level shows after 30 guess-the-move positions ({judged} so far), then a point every 25.</p>;
  }
  const H = 230, M = { left: 44, right: 96, top: 14, bottom: 28 };
  const pw = W - M.left - M.right, ph = H - M.top - M.bottom;
  const vals = history.flatMap((p) => (p.wof === null ? [] : [p.low!, p.high!]));
  const lo = Math.floor(Math.min(1100, ...vals) / 100) * 100;
  const hi = Math.ceil(Math.max(2300, ...vals) / 100) * 100;
  const n0 = history[0]!.n, n1 = history.at(-1)!.n;
  const x = (n: number) => M.left + (n1 === n0 ? pw / 2 : ((n - n0) / (n1 - n0)) * pw);
  const y = (v: number) => M.top + ph - ((v - lo) / (hi - lo)) * ph;
  const ticks = Array.from({ length: Math.floor((hi - lo) / 300) + 1 }, (_, i) => lo + i * 300).filter((v) => v <= hi);
  // Runs of rated checkpoints: the line and band break where a checkpoint is below the floor.
  const runs: Stats['history'][] = [];
  for (const p of history) {
    if (p.wof === null) { runs.push([]); continue; }
    if (!runs.length) runs.push([]);
    runs.at(-1)!.push(p);
  }
  const path = (r: Stats['history']) => r.map((p, i) => `${i ? 'L' : 'M'}${x(p.n).toFixed(1)},${y(p.wof!).toFixed(1)}`).join(' ');
  const band = (r: Stats['history']) => `${r.map((p, i) => `${i ? 'L' : 'M'}${x(p.n).toFixed(1)},${y(p.high!).toFixed(1)}`).join(' ')} ${[...r].reverse().map((p) => `L${x(p.n).toFixed(1)},${y(p.low!).toFixed(1)}`).join(' ')} Z`;
  const nearest = (px: number) => history.reduce((b, p, i) => (Math.abs(x(p.n) - px) < Math.abs(x(history[b]!.n) - px) ? i : b), 0);
  const hov = at === null ? null : history[at]!;
  const last = history.at(-1)!;
  return (
    <div className="pg-chart" ref={box}>
      <div className="trend-legend">
        <span><svg width="22" height="10" aria-hidden><line x1="1" y1="5" x2="21" y2="5" stroke={ACCENT} strokeWidth="2" /></svg> your level</span>
        <span><svg width="22" height="10" aria-hidden><rect x="1" y="1" width="20" height="8" fill={BAND} /></svg> 90% range</span>
        <span><svg width="22" height="10" aria-hidden><circle cx="11" cy="5" r="3.5" fill={SURFACE} stroke={ACCENT} strokeWidth="2" /></svg> below 1300: no number yet</span>
      </div>
      <svg width={W} height={H} role="img" aria-label={`Middlegame level over ${n1} positions, latest ${last.wof === null ? `below ${FLOOR}` : `WOF ${last.wof}`}`}
        // Pointer events, so a finger can tap or slide along the chart; a lifted finger leaves the value showing.
        onPointerDown={(e) => setAt(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left))}
        onPointerMove={(e) => setAt(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left))}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={M.left} x2={M.left + pw} y1={y(v)} y2={y(v)} stroke="#ece7dc" />
            <text x={M.left - 6} y={y(v) + 4} textAnchor="end" className="trend-tick">{v}</text>
          </g>
        ))}
        {[[TARGET, 'goal: 2150'], [FLOOR, 'floor: 1300']].map(([v, label]) => (
          <g key={v}>
            <line x1={M.left} x2={M.left + pw} y1={y(v as number)} y2={y(v as number)} stroke={REF} strokeDasharray="4 4" />
            <text x={M.left + pw + 6} y={y(v as number) + 4} className="trend-tick">{label}</text>
          </g>
        ))}
        {runs.filter((r) => r.length).map((r, i) => (
          <g key={i}>
            <path d={band(r)} fill={BAND} />
            {r.length > 1 && <path d={path(r)} fill="none" stroke={ACCENT} strokeWidth="2" strokeLinejoin="round" />}
          </g>
        ))}
        {history.map((p) => (p.wof === null
          ? <circle key={p.n} cx={x(p.n)} cy={y(FLOOR)} r="4" fill={SURFACE} stroke={ACCENT} strokeWidth="2" />
          : <circle key={p.n} cx={x(p.n)} cy={y(p.wof)} r="4" fill={ACCENT} stroke={SURFACE} strokeWidth="2" />))}
        {last.wof !== null && <text x={x(last.n) + 8} y={y(last.wof) - 8} className="trend-end">{last.wof}</text>}
        <text x={M.left} y={H - 8} className="trend-tick">{n0} positions</text>
        {n1 !== n0 && <text x={M.left + pw} y={H - 8} textAnchor="end" className="trend-tick">{n1}</text>}
        {hov && <line x1={x(hov.n)} x2={x(hov.n)} y1={M.top} y2={M.top + ph} stroke={REF} strokeWidth="1" />}
      </svg>
      <div className="graph-tooltip">
        {hov ? `After ${hov.n} positions (${shortDay(hov.day)}): ${hov.wof === null ? `below ${FLOOR}, ${hov.loss} discs lost a move` : `WOF ${hov.wof} (90% range ${hov.low}–${hov.high}), ${hov.loss} discs lost a move`}.`
          : 'Each point reads your last 150 positions (fewer at the start). Hover or tap for values.'}
      </div>
      <details className="trend-table">
        <summary>Table</summary>
        <table>
          <thead><tr><th>Positions</th><th>Date</th><th>Level</th><th>90% range</th><th>Discs lost a move</th></tr></thead>
          <tbody>{history.map((p) => (
            <tr key={p.n}><td>{p.n}</td><td>{shortDay(p.day)}</td><td>{p.wof === null ? `below ${FLOOR}` : p.wof}</td><td>{p.wof === null ? '–' : `${p.low}–${p.high}`}</td><td>{p.loss}</td></tr>
          ))}</tbody>
        </table>
      </details>
    </div>
  );
}

/** Minutes spent answering each day (lessons and coached games aren't timed); a dot under a day with a coached game. */
function MinutesChart({ days }: { days: Stats['days'] }) {
  const [box, W] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const H = 170, M = { left: 34, right: 8, top: 10, bottom: 34 };
  const pw = W - M.left - M.right, ph = H - M.top - M.bottom;
  const max = Math.max(...days.map((d) => d.minutes));
  const top = Math.max(10, Math.ceil(max / 10) * 10);
  const slot = pw / days.length;
  const bw = Math.max(2, slot - 2); // a 2px surface gap between bars
  const y = (v: number) => M.top + ph - (v / top) * ph;
  const base = M.top + ph;
  const anyGame = days.some((d) => d.games > 0);
  // A bar with a 4px-rounded top, anchored square on the baseline.
  const bar = (x0: number, h: number) => {
    const r = Math.min(4, h, bw / 2);
    return `M${x0},${base} V${base - h + r} Q${x0},${base - h} ${x0 + r},${base - h} H${x0 + bw - r} Q${x0 + bw},${base - h} ${x0 + bw},${base - h + r} V${base} Z`;
  };
  const hov = at === null ? null : days[at]!;
  const dayAt = (e: React.PointerEvent<SVGSVGElement>) => {
    const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - M.left) / slot);
    return i >= 0 && i < days.length ? i : null;
  };
  const trained = days.filter((d) => d.exercises > 0 || d.games > 0).length;
  return (
    <div className="pg-chart" ref={box}>
      {anyGame && (
        <div className="trend-legend"><span><svg width="12" height="10" aria-hidden><circle cx="6" cy="5" r="3" fill="#4c544e" /></svg> a coached game that day</span></div>
      )}
      <svg width={W} height={H} role="img" aria-label={`Minutes trained a day over the last 30 days: ${trained} days trained`}
        // The day under the pointer: its whole column is the target, wider than the bar. A finger taps or slides.
        onPointerDown={(e) => setAt(dayAt(e))} onPointerMove={(e) => setAt(dayAt(e))}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)}>
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={M.left} x2={M.left + pw} y1={y(v)} y2={y(v)} stroke={v ? '#ece7dc' : '#cfc8b8'} />
            <text x={M.left - 6} y={y(v) + 4} textAnchor="end" className="trend-tick">{v}</text>
          </g>
        ))}
        {days.map((d, i) => {
          const x0 = M.left + i * slot + 1;
          const h = (d.minutes / top) * ph;
          return (
            <g key={d.day}>
              {d.minutes > 0 && <path d={bar(x0, h)} fill={ACCENT} opacity={at === null || at === i ? 1 : 0.55} />}
              {d.minutes === 0 && d.exercises > 0 && <rect x={x0} y={base - 2} width={bw} height={2} fill={ACCENT} />}
              {d.games > 0 && <circle cx={x0 + bw / 2} cy={base + 8} r="3" fill="#4c544e" />}
              {(days.length - 1 - i) % 7 === 0 && <text x={x0 + bw / 2} y={H - 6} textAnchor="middle" className="trend-tick">{shortDay(d.day)}</text>}
            </g>
          );
        })}
      </svg>
      <div className="graph-tooltip">
        {hov ? `${dayName(hov.day)}: ${hov.minutes} min · ${plural(hov.exercises, 'exercise')}${hov.games ? ` · ${plural(hov.games, 'coached game')}` : ''}.`
          : `${trained} of the last 30 days trained. Time counts answering; lessons and coached games aren’t timed. Hover or tap a day for details.`}
      </div>
      <details className="trend-table">
        <summary>Table</summary>
        <table>
          <thead><tr><th>Day</th><th>Minutes</th><th>Exercises</th><th>Coached games</th></tr></thead>
          <tbody>{days.filter((d) => d.exercises || d.games).map((d) => (
            <tr key={d.day}><td>{dayName(d.day)}</td><td>{d.minutes}</td><td>{d.exercises}</td><td>{d.games || ''}</td></tr>
          ))}</tbody>
        </table>
      </details>
    </div>
  );
}

const SKILL_NAMES = { opening: 'Openings', middlegame: 'Middlegame', endgame: 'Endgame' } as const;
const KIND_NAMES = { idea: 'Ideas', judgment: 'Judgment', reading: 'Reading' } as const;
const KIND_TRAINS = { idea: 'lenses train these', judgment: 'grows with guess the move and quick trials', reading: '“Play it out” and its reviews train this' } as const;

/** Where the discs go: per skill, per kind of mistake, and the habits that show in the numbers. */
function Strengths({ stats, report }: { stats: Stats; report: ProgressReport }) {
  const gains = [...stats.gains].sort((a, b) => b.discs - a.discs);
  const maxGain = Math.max(0.1, ...gains.map((g) => g.discs));
  const k = stats.kinds, total = k.reduce((t, x) => t + x.n, 0);
  return (
    <>
      <h4>Where your discs go</h4>
      <p className="hint">Discs a game you’d gain by bringing each skill to about WOF {stats.gainTarget}, one band above your best: the longest bar is where practice pays most. Sessions give it the most time.</p>
      <div className="gain-bars">
        {gains.map((g) => (
          <div key={g.skill} className="gain-row">
            <span className="gain-label">{SKILL_NAMES[g.skill]}</span>
            <span className="gain-track"><span className="gain-bar" style={{ width: `${(100 * g.discs) / maxGain}%` }} /></span>
            <span className="gain-value">{g.discs.toFixed(1)} discs</span>
          </div>
        ))}
      </div>

      <h4>Your mistakes, last 30 days</h4>
      {total === 0 ? <p className="hint">No traced mistakes yet: they come from guess the move, lenses, endgames, openings and reviewed games.</p> : (
        <table className="pg-table kinds">
          <thead><tr><th>Kind</th><th>Yours</th><th>Typical at your level</th><th>Discs lost</th><th></th></tr></thead>
          <tbody>{k.map((x) => {
            const more = total >= 20 && x.share > x.typical + 0.1, less = total >= 20 && x.share < x.typical - 0.1;
            return (
              <tr key={x.kind}>
                <td><strong>{KIND_NAMES[x.kind]}</strong></td>
                <td className="num">{pct(x.n, total)} <span className="hint">({x.n})</span></td>
                <td className="num">{Math.round(100 * x.typical)}%</td>
                <td className="num">{x.discs}</td>
                <td className="hint">{more ? `▲ more than typical: ${KIND_TRAINS[x.kind]}` : less ? '▼ a relative strength' : KIND_TRAINS[x.kind]}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
      {total > 0 && total < 20 && <p className="hint">“More than typical” shows from 20 mistakes.</p>}
      {stats.ideas.length > 0 && <p>Ideas behind the most discs: {stats.ideas.map((i) => `${IDEA_NAMES[i.idea] ?? i.idea} (${i.discs} discs, ${plural(i.n, 'mistake')})`).join(' · ')}.</p>}

      <h4>Habits</h4>
      <ul className="habits">
        <li>
          <strong>Seeing their reply:</strong> {stats.reading.given ? `you named their best reply ${stats.reading.right} of ${stats.reading.given} times (${pct(stats.reading.right, stats.reading.given)}).` : 'no expected replies yet: guess the move asks for one.'}
        </li>
        <li>
          <strong>Quick trials:</strong> {stats.trials.n ? `${stats.trials.right} of ${stats.trials.n} right (${pct(stats.trials.right, stats.trials.n)}).` : 'none yet.'}
        </li>
        {report.lenses.map((l) => (
          <li key={l.id}>
            <strong>{l.title}{l.title.endsWith('?') ? '' : ':'}</strong> found where it decides {l.found.right}/{l.found.of} (aim {Math.round(100 * l.target.find)}%), avoided on decoys {l.avoided.right}/{l.avoided.of} (aim {Math.round(100 * l.target.avoid)}%){l.mastered ? ' ✓' : ''}.
          </li>
        ))}
      </ul>
    </>
  );
}

const LENS_STATUS = {
  mastered: '✓ mastered', practising: '● practising', next: '○ next', later: '○ later', skipped: '– not needed at your level',
} as const;

function LensList({ stats, report }: { stats: Stats; report: ProgressReport }) {
  const s1Done = report.units.every((u) => u.status === 'mastered' || u.status === 'done');
  return (
    <>
      {!s1Done && <p className="hint">Lenses open one at a time, the one worth most at your level first: each once the one before is mastered and the Foundations unit it builds on is done.</p>}
      <ol className="units lens-list">
        {stats.lenses.map((l) => (
          <li key={l.id} className={l.status === 'mastered' ? 'mastered' : l.status === 'practising' ? 'current' : 'locked'}>
            <span className="mark">{l.level}</span>
            <span className="title">{l.title}</span>
            <span className="nums">{LENS_STATUS[l.status]}{l.after ? ` · after ${l.after}` : ''}{l.arm === 'themed' ? ' · themed sets' : l.arm === 'mixed' ? ' · mixed practice' : ''}</span>
          </li>
        ))}
      </ol>
    </>
  );
}
