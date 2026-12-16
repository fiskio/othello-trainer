import { useEffect, useState } from 'react';
import { unitById } from '../../core/curriculum.ts';
import { postPlacement, type PlacementResult, type Puzzle } from '../api.ts';
import { PuzzleItem } from './items.tsx';

/** The first-visit offer: test out of the rules units, or start from the beginning. */
export function PlacementOffer({ count, onCheck, onSkip }: { count: number; onCheck: () => void; onSkip: () => void }) {
  return (
    <main className="train-message">
      <h2>Welcome</h2>
      <p>
        Your path starts with the rules: how discs flip, passing and the score, and finding every legal move.
        If you already know them, a quick check lets you skip straight to the first real idea, corners.
      </p>
      <div className="row">
        <button className="primary big" onClick={onCheck}>Take the quick check</button>
        <button className="big" onClick={onSkip}>Start from the beginning</button>
      </div>
      <p className="hint">{count} questions, about 3 minutes. Each part where you get at most one wrong is skipped.</p>
    </main>
  );
}

/** The check itself, then what it means for your path. */
export function PlacementRun({ puzzles, onDone }: { puzzles: Puzzle[]; onDone: () => void }) {
  const [i, setI] = useState(0);
  useEffect(() => { window.scrollTo(0, 0); }, [i]); // each question opens at the top, as in the session
  const [results, setResults] = useState<PlacementResult[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = () => {
    setSaving(true);
    postPlacement(puzzles.map((p) => p.id)).then((r) => setResults(r.results)).catch((e) => setError(String(e)));
  };

  if (results) {
    const next = results.find((r) => !r.placed)?.title ?? unitById('corners')!.title;
    return (
      <main className="train-message">
        <h2>Quick check done</h2>
        <ul className="placement">
          {results.map((r) => (
            <li key={r.id} className={r.placed ? 'placed' : ''}>
              <span className="mark">{r.placed ? '✓' : '●'}</span>
              <span>{r.title}: {r.right} of {r.of} right. {r.placed ? 'Skipped.' : 'This stays in your path.'}</span>
            </li>
          ))}
        </ul>
        <p>You start with <strong>{next}</strong>. Board-vision drills stay in every session’s warm-up.</p>
        <button className="primary big" onClick={onDone}>Start today’s session</button>
      </main>
    );
  }
  if (saving) return <main className="train-message">{error ? <p className="error">Couldn’t save the check: {error}</p> : <p>Saving…</p>}</main>;

  const header = (
    <div className="block-header">
      <span className="block-title">Quick check</span>
      <span>{i + 1} / {puzzles.length}</span>
      <span />
    </div>
  );
  return <PuzzleItem key={i} puzzle={puzzles[i]!} header={header} onDone={() => (i + 1 < puzzles.length ? setI(i + 1) : finish())} />;
}
