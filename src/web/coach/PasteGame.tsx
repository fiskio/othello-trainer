import { useMemo, useState } from 'react';
import { count } from '../../core/board.ts';
import { parseSquare, parseTranscript } from '../../core/notation.ts';
import { importGame, type ImportedGame } from '../api.ts';
import { Board } from '../Board.tsx';
import { MistakeList } from './MistakeList.tsx';

/**
 * A game played elsewhere (docs/plans/11-shaping.md, B8): paste FlipSight's "Copy Moves", say which colour you were
 * and who you played, and it's reviewed like a coached game. Its misses join your reviews and its mistakes this
 * week's kinds; it doesn't change the coach bot's strength.
 */
export function PasteGame({ onClose }: { onClose: () => void }) {
  const [moves, setMoves] = useState('');
  const [color, setColor] = useState<'black' | 'white'>('black');
  const [opponent, setOpponent] = useState('');
  const [rating, setRating] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<ImportedGame | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const game = useMemo(() => (done ? parseTranscript(done.moves) : null), [done]);

  const submit = () => {
    setBusy(true);
    setError(null);
    importGame({ moves, color, opponent: opponent || undefined, rating: rating ? Number(rating) : undefined })
      .then(setDone, (e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  if (!done || !game) {
    return (
      <main className="train-message">
        <h2>Review a game from FlipSight</h2>
        <p>In the game on FlipSight, open its share menu and choose <strong>Copy Moves</strong>, then paste them here. The review finds your biggest mistakes, says what kind each was, and turns the ones worth it into review cards.</p>
        <textarea className="paste-moves" rows={3} placeholder="F5D6C3D3C4…" value={moves} onChange={(e) => setMoves(e.target.value)} />
        <div className="row">
          <label>You played <select value={color} onChange={(e) => setColor(e.target.value as 'black' | 'white')}><option value="black">Black</option><option value="white">White</option></select></label>
          <label>against <input value={opponent} placeholder="e.g. Robin" onChange={(e) => setOpponent(e.target.value)} /></label>
          <label>rated <input value={rating} inputMode="numeric" placeholder="1504" size={6} onChange={(e) => setRating(e.target.value.replace(/\D/g, ''))} /></label>
        </div>
        <div className="row">
          <button className="primary" onClick={submit} disabled={busy || !moves.trim()}>{busy ? 'Reviewing…' : 'Review'}</button>
          <button onClick={onClose}>Back</button>
        </div>
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  const m = viewPly === null ? null : done.review.mistakes.find((x) => x.ply === viewPly) ?? null;
  const pos = m ? game.positions[m.ply]! : game.positions.at(-1)!;
  const verdict = done.mine > done.theirs ? 'You won' : done.mine < done.theirs ? 'You lost' : 'Draw';
  const against = opponent ? ` against ${opponent}${rating ? ` (${rating})` : ''}` : '';
  return (
    <main>
      <section className="board-column">
        <Board position={pos} legal={[]} marks={[]} showLegalDots={false} lastMove={null}
          footerLeft={m ? `Move ${m.ply + 1}: you played ${m.move}` : `${count(pos.cells).empty} empty`} footerRight={m ? `best ${m.best}` : 'final position'}
          onPlay={() => {}} clickable={[]}
          selection={m ? { picked: [], wrong: [parseSquare(m.move)], correct: [parseSquare(m.best)] } : undefined} />
      </section>
      <aside className="side">
        <div className="mode-card review">
          <p className="coach-title">{done.over ? `${verdict} ${done.mine}–${done.theirs}${against}.` : `Stopped at ${done.mine}–${done.theirs}${against}.`}</p>
          <p className="coach-title">Your biggest mistakes</p>
          <MistakeList review={done.review} viewPly={viewPly} onView={setViewPly} />
          {done.review.avgLoss !== null && <p className="hint">You lost {done.review.avgLoss} discs per move on average. This week’s mistakes on the summary now include this game’s.</p>}
          <div className="row">
            <button onClick={() => { window.location.href = `/?mode=analysis&moves=${done.moves}`; }}>Review in Analyse</button>
            <button onClick={() => { setDone(null); setMoves(''); setViewPly(null); }}>Paste another</button>
            <button onClick={onClose}>Back</button>
          </div>
        </div>
      </aside>
    </main>
  );
}
