import { squareName, type Ply } from '../core/notation.ts';
import { BLACK } from '../core/board.ts';

/** Disc loss of a played move against the best move, and its annotation. */
export interface MoveQuality {
  loss: number;
}

export function annotate(loss: number): { symbol: string; label: string; cls: string } {
  if (loss >= 10) return { symbol: '??', label: 'Blunder', cls: 'q-blunder' };
  if (loss >= 6) return { symbol: '?', label: 'Mistake', cls: 'q-mistake' };
  if (loss >= 3) return { symbol: '?!', label: 'Inaccuracy', cls: 'q-inaccuracy' };
  return { symbol: '', label: loss === 0 ? 'Best' : 'Good', cls: '' };
}

interface MoveListProps {
  plies: Ply[];
  current: number; // number of plies played in the shown position
  quality: Map<number, MoveQuality>; // ply index -> quality
  onSelect: (ply: number) => void;
}

export function MoveList({ plies, current, quality, onSelect }: MoveListProps) {
  return (
    <ol className="moves">
      {plies.map((p, i) => {
        const q = quality.get(i);
        const a = q ? annotate(q.loss) : null;
        return (
          <li key={i}>
            <button
              className={`move ${p.player === BLACK ? 'by-black' : 'by-white'} ${i + 1 === current ? 'current' : ''} ${a?.cls ?? ''}`}
              title={q ? `${a!.label}: −${q.loss} discs` : undefined}
              onClick={() => onSelect(i + 1)}>
              <span className="num">{i + 1}</span>
              <span className="sq">{p.sq === null ? 'pass' : squareName(p.sq)}</span>
              {a?.symbol && <span className="ann">{a.symbol}</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
