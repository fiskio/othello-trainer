import { useState } from 'react';

export interface GraphPoint {
  ply: number; // index into game.positions
  blackEval: number; // final disc difference for Black with best play
}

interface EvalGraphProps {
  points: GraphPoint[];
  totalPlies: number;
  current: number;
  describe: (ply: number) => string; // tooltip text for a ply
  onSelect: (ply: number) => void;
}

const W = 520;
const H = 170;
const M = { left: 34, right: 10, top: 12, bottom: 22 };

/** Black's evaluation through the game. Above the zero line Black is ahead, below it White is. */
export function EvalGraph({ points, totalPlies, current, describe, onSelect }: EvalGraphProps) {
  const [hover, setHover] = useState<number | null>(null);
  const maxAbs = Math.max(8, ...points.map((p) => Math.abs(p.blackEval)));
  const yMax = [8, 16, 32, 64].find((v) => v >= maxAbs) ?? 64;
  const span = Math.max(totalPlies, 1);
  const px = (ply: number) => M.left + (ply / span) * (W - M.left - M.right);
  const py = (v: number) => M.top + ((yMax - v) / (2 * yMax)) * (H - M.top - M.bottom);
  const zero = py(0);

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${px(p.ply).toFixed(1)},${py(p.blackEval).toFixed(1)}`).join('');
  const area = points.length
    ? `${line}L${px(points.at(-1)!.ply).toFixed(1)},${zero}L${px(points[0]!.ply).toFixed(1)},${zero}Z`
    : '';

  const plyAt = (clientX: number, svg: SVGSVGElement) => {
    const r = svg.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * W;
    return Math.round(Math.min(Math.max((vx - M.left) / (W - M.left - M.right), 0), 1) * span);
  };
  const hovered = hover === null ? undefined : points.find((p) => p.ply === hover);

  return (
    <figure className="graph">
      <figcaption>Evaluation for Black (discs)</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Evaluation graph"
        onPointerMove={(e) => setHover(plyAt(e.clientX, e.currentTarget))}
        // A finger lifted leaves the move showing; only the mouse leaving clears it.
        onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
        onClick={(e) => onSelect(plyAt(e.clientX, e.currentTarget))}>
        <defs>
          <clipPath id="above"><rect x="0" y="0" width={W} height={zero} /></clipPath>
          <clipPath id="below"><rect x="0" y={zero} width={W} height={H - zero} /></clipPath>
        </defs>
        {[yMax, yMax / 2, 0, -yMax / 2, -yMax].map((v) => (
          <g key={v}>
            <line x1={M.left} x2={W - M.right} y1={py(v)} y2={py(v)} className={v === 0 ? 'axis' : 'grid'} />
            <text x={M.left - 6} y={py(v) + 4} textAnchor="end" className="tick">{v > 0 ? `+${v}` : v}</text>
          </g>
        ))}
        {[10, 20, 30, 40, 50, 60].filter((m) => m <= span).map((m) => (
          <text key={m} x={px(m)} y={H - 6} textAnchor="middle" className="tick">{m}</text>
        ))}
        <text x={W - M.right - 4} y={M.top + 12} textAnchor="end" className="side-label">Black ahead</text>
        <text x={W - M.right - 4} y={H - M.bottom - 6} textAnchor="end" className="side-label">White ahead</text>
        {area && <path d={area} clipPath="url(#above)" className="wash-black" />}
        {area && <path d={area} clipPath="url(#below)" className="wash-white" />}
        {line && <path d={line} className="eval-line" />}
        <line x1={px(current)} x2={px(current)} y1={M.top} y2={H - M.bottom} className="cursor" />
        {hovered && (
          <>
            <line x1={px(hovered.ply)} x2={px(hovered.ply)} y1={M.top} y2={H - M.bottom} className="crosshair" />
            <circle cx={px(hovered.ply)} cy={py(hovered.blackEval)} r="4.5" className="hover-dot" />
          </>
        )}
      </svg>
      <div className="graph-tooltip" aria-live="polite">
        {hovered ? describe(hovered.ply) : points.length ? 'Hover or slide along it to inspect a move; click or tap to jump to it.' : 'Analysing the game…'}
      </div>
    </figure>
  );
}
