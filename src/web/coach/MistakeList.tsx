import type { GameReview } from '../api.ts';
import { NO_SIMPLE_REASON } from '../../core/explain.ts';
import { KindNote } from '../train/items.tsx';
import { MoveCompare } from '../train/Compare.tsx';

const moveNo = (ply: number) => ply + 1;

/**
 * A reviewed game's biggest mistakes (coached or pasted): click one to see it on the board. Each says why the best
 * move is better, what kind of mistake it was (idea, judgment, reading), where its idea is in your path, and whether
 * it became a review card.
 */
export function MistakeList({ review, viewPly, onView }: { review: GameReview; viewPly: number | null; onView: (ply: number | null) => void }) {
  if (review.mistakes.length === 0) return <p>No move of yours lost 4 discs or more. Well played.</p>;
  return (
    <ol className="mistakes">
      {review.mistakes.map((m) => (
        <li key={m.ply} className={viewPly === m.ply ? 'open' : ''}>
          <button className="mistake-head" onClick={() => onView(viewPly === m.ply ? null : m.ply)}>
            Move {moveNo(m.ply)}: you played <strong>{m.move}</strong>, best was <strong>{m.best}</strong> ({m.loss} disc{m.loss === 1 ? '' : 's'})
          </button>
          {viewPly === m.ply && (
            <div className="why">
              {/* Without a simple reason the explainer only says so; the kind of mistake says more. */}
              {m.text.filter((t) => !(m.trace && t === NO_SIMPLE_REASON)).map((t) => <p key={t}>{t}</p>)}
              {m.trace && <KindNote trace={m.trace} />}
              {m.compare && <MoveCompare compare={m.compare} />}
              {m.idea && (
                <p className="hint">
                  {m.idea.title}: {m.idea.status === 'learned' ? 'an idea you’ve practised' : m.idea.status === 'learning' ? 'the unit you’re on now' : `you’ll learn this in unit ${m.idea.unitNo}`}.
                </p>
              )}
              {m.card && <p className="hint">This position is now a review card.</p>}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
