import { BLACK, type Player } from '../../core/board.ts';
import { edgeName, type EdgeChange } from '../../core/edges.ts';
import { squareName } from '../../core/notation.ts';

/**
 * One edge as a strip of 8 squares, corner to corner, with the square just played ringed: `mark` is a board square
 * (with `line`), `markIndex` a place along the edge (for an edge on its own).
 */
export function EdgeStrip({ pattern, line, mover, mark, markIndex, size = 18 }: {
  pattern: string; line?: readonly number[]; mover: Player; mark?: number; markIndex?: number; size?: number;
}) {
  const S = size;
  const moverBlack = mover === BLACK;
  const ringed = (i: number) => (markIndex !== undefined ? i === markIndex : line !== undefined && line[i] === mark);
  return (
    <svg className="edge-strip" width={S * 8 + 2} height={S + 2} role="img"
      aria-label={`${line ? `${squareName(line[0]!)} to ${squareName(line[7]!)}` : 'edge'}: ${pattern}`}>
      <rect x="1" y="1" width={S * 8} height={S} fill="#138a5c" stroke="#0d3d28" />
      {[...pattern].map((c, i) => (
        <g key={i}>
          {i > 0 && <line x1={1 + i * S} y1="1" x2={1 + i * S} y2={S + 1} stroke="#0d3d28" strokeWidth="0.75" />}
          {c !== '-' && (
            <circle cx={1 + i * S + S / 2} cy={1 + S / 2} r={S * 0.38}
              fill={(c === 'o') === moverBlack ? '#161a18' : '#f5f5f5'} stroke={(c === 'o') === moverBlack ? '#000' : '#8a8a8a'} strokeWidth="0.75" />
          )}
          {ringed(i) && <circle cx={1 + i * S + S / 2} cy={1 + S / 2} r={S * 0.46} fill="none" stroke="#f2c94c" strokeWidth={Math.max(2, S / 9)} />}
        </g>
      ))}
    </svg>
  );
}

const signed = (v: number) => (v > 0 ? `+${v}` : `${v}`);

/** An edge move: the edge before and after, and the typical change in its value for the mover. */
export function EdgeRow({ sq, change, mover }: { sq: number; change: EdgeChange; mover: Player }) {
  const name = edgeName(change.after);
  return (
    <div className="edge-row">
      <span className="edge-move">{squareName(sq)}</span>
      <EdgeStrip pattern={change.before} line={change.line} mover={mover} />
      <span className="arrow">→</span>
      <EdgeStrip pattern={change.after} line={change.line} mover={mover} mark={sq} />
      <span className={`edge-value ${change.change === null ? '' : change.change < 0 ? 'neg' : 'pos'}`}>
        {change.change === null ? 'rare shape' : `${signed(change.change)} discs`}
      </span>
      <span className="hint edge-what">{change.edge} edge{name ? ` · ${name}` : ''}{change.wedge ? ' · a wedge' : ''}</span>
    </div>
  );
}
