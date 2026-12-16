import { useEffect, useRef, useState } from 'react';
import { TREND_WINDOW, rolling, trendHeadline, type GameRecord } from '../core/trend.ts';

// Each game as a dot in the de-emphasis grey, the 5-game average as the accent line. The two differ in
// form as well as colour, and the legend and table carry identity and every value (the grey sits below
// 3:1 on the card, so the table view is required, not optional).
const DOT = '#9aa09b';
const LINE = '#138a5c';
const SURFACE = '#fffdf8';
const H = 150;
const M = { left: 30, right: 34, top: 10, bottom: 22 };
const SHOWN = 40; // games on the chart; the table lists them all
const STRENGTH = ['gentle', 'relaxed', 'steady', 'firm', 'sharp'];

const one = (x: number) => x.toFixed(1);
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const result = (g: GameRecord) => `${g.mine > g.theirs ? 'Won' : g.mine < g.theirs ? 'Lost' : 'Drew'} ${g.mine}–${g.theirs}`;

/**
 * Discs lost per move in each coached game, with a one-line verdict. The plot appears from the second
 * game; the 5-game average starts at the fifth, so it always averages five.
 */
export function GameTrend({ games }: { games: GameRecord[] }) {
  const [at, setAt] = useState<number | null>(null);
  // Drawn at the panel's own width, so text stays at its set size instead of scaling with the panel.
  const plot = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(360);
  const headline = trendHeadline(games);
  const plotted = games.length >= 2;
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [plotted]);
  if (!headline) return null;

  // The average of the game and the four before it, from the fifth game on.
  const avg = rolling(games).map((v, i) => (i >= TREND_WINDOW - 1 ? v : null));
  const first = Math.max(0, games.length - SHOWN);
  const shown = games.slice(first);
  const shownAvg = avg.slice(first);
  const line = shownAvg.flatMap((v, i) => (v === null ? [] : [{ i, v }]));
  const hasLine = line.length >= 2;

  const top = Math.max(2, Math.ceil(Math.max(...shown.map((g) => g.avgLoss), ...line.map((p) => p.v)) / 2) * 2);
  const ticks = [0, top / 2, top];
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const lastI = shown.length - 1;
  const x = (i: number) => M.left + (i / Math.max(1, lastI)) * plotW;
  const y = (v: number) => M.top + plotH - (v / top) * plotH;
  const path = line.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const nearest = (px: number) => Math.max(0, Math.min(lastI, Math.round(((px - M.left) / plotW) * lastI)));
  const hovered = at !== null ? shown[at] : undefined;
  const end = line.at(-1);

  return (
    <div className="trend">
      <p className="trend-head">{headline}</p>
      {plotted && (
        <>
          <div className="trend-legend" aria-hidden="true">
            <span><svg width="12" height="12"><circle cx="6" cy="6" r="5" fill={DOT} /></svg> each game</span>
            {hasLine && <span><svg width="16" height="12"><line x1="1" y1="6" x2="15" y2="6" stroke={LINE} strokeWidth="2" strokeLinecap="round" /></svg> {TREND_WINDOW}-game average</span>}
            <span className="hint">discs lost per move · lower is better</span>
          </div>
          <div className="trend-plot" ref={plot}>
            <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0}
              aria-label={`Discs lost per move in your last ${shown.length} coached games. ${headline}`}
              onPointerDown={(e) => setAt(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left))}
              onPointerMove={(e) => setAt(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left))}
              // A finger lifted leaves the game showing; only the mouse leaving clears it.
              onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)}
              onFocus={() => setAt(lastI)}
              onBlur={() => setAt(null)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') setAt((a) => Math.max(0, (a ?? lastI) - 1));
                if (e.key === 'ArrowRight') setAt((a) => Math.min(lastI, (a ?? lastI) + 1));
              }}>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} stroke="#e3ddd0" strokeWidth="1" />
                  <text className="trend-tick" x={M.left - 6} y={y(t) + 4} textAnchor="end">{t}</text>
                </g>
              ))}
              <text className="trend-tick" x={x(0)} y={H - 5} textAnchor="start">game {first + 1}</text>
              <text className="trend-tick" x={x(lastI)} y={H - 5} textAnchor="end">{games.length}</text>
              {hovered && <line x1={x(at!)} x2={x(at!)} y1={M.top} y2={M.top + plotH} stroke="#c9c3b6" strokeWidth="1" />}
              {shown.map((g, i) => (
                <circle key={g.id} cx={x(i)} cy={y(g.avgLoss)} r={at === i ? 6.5 : 5} fill={DOT} stroke={SURFACE} strokeWidth="2" />
              ))}
              {hasLine && end && (
                <>
                  <path d={path} fill="none" stroke={LINE} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                  <circle cx={x(end.i)} cy={y(end.v)} r="5" fill={LINE} stroke={SURFACE} strokeWidth="2" />
                  <text className="trend-end" x={x(end.i) + 8} y={y(end.v) + 4}>{one(end.v)}</text>
                </>
              )}
            </svg>
            {hovered && (
              <div className="trend-tip" style={x(at!) > W / 2 ? { right: W - x(at!) + 10 } : { left: x(at!) + 10 }}>
                <strong>{one(hovered.avgLoss)}</strong> discs lost per move
                {hasLine && shownAvg[at!] !== null && (
                  <div className="tip-row"><svg width="14" height="8"><line x1="1" y1="4" x2="13" y2="4" stroke={LINE} strokeWidth="2" strokeLinecap="round" /></svg> {TREND_WINDOW}-game average {one(shownAvg[at!]!)}</div>
                )}
                <div className="hint">Game {first + at! + 1}, {day(hovered.date)} · {result(hovered)} · bot {STRENGTH[hovered.strength - 1]}</div>
              </div>
            )}
          </div>
        </>
      )}
      <details className="trend-table">
        <summary>Show as a table</summary>
        <table>
          <thead><tr><th>Game</th><th>Date</th><th>Lost per move</th><th>{TREND_WINDOW}-game average</th><th>Result</th><th>Bot</th><th>Spotted</th></tr></thead>
          <tbody>
            {games.map((g, i) => (
              <tr key={g.id}>
                <td>{i + 1}</td><td>{day(g.date)}</td><td>{one(g.avgLoss)}</td><td>{avg[i] === null ? '–' : one(avg[i]!)}</td><td>{result(g)}</td>
                <td>{STRENGTH[g.strength - 1]}</td><td>{g.spotted + g.missed ? `${g.spotted} of ${g.spotted + g.missed}` : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
