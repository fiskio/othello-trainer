import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BLACK, count } from '../../core/board.ts';
import { compareMoves } from '../../core/explain.ts';
import { fromEngineBoard, parseSquare, squareName } from '../../core/notation.ts';
import { postTrial, type Trial } from '../api.ts';
import { Board, type SquareMark } from '../Board.tsx';
import { TrainFrame } from './items.tsx';
import { activeNow } from './clock.ts';

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 5);
const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);

/**
 * A two-choice trial (docs/plans/11-shaping.md, B12): two marked moves, one of them a tournament player's move that
 * lost discs, by a player at about your level. A right answer moves on by itself; a wrong one stays to show why.
 */
export function TrialItem({ trial, header, onDone, intro }: { trial: Trial; header: ReactNode; onDone: (correct: boolean | null) => void; intro?: boolean }) {
  const pos = useMemo(() => fromEngineBoard(trial.board), [trial.board]);
  const best = parseSquare(trial.best), mistake = parseSquare(trial.mistake);
  // Which move is A is fixed per position, so the better one isn't always first.
  const [a, b] = hash(trial.board) & 1 ? [mistake, best] : [best, mistake];
  const [picked, setPicked] = useState<number | null>(null);
  const [start] = useState(() => activeNow());
  const side = pos.toMove === BLACK ? 'Black' : 'White';
  useEffect(() => {
    if (picked !== best) return;
    const t = setTimeout(() => onDone(true), 900);
    return () => clearTimeout(t);
  }, [picked]); // onDone and best are fixed for an item
  const pick = (sq: number) => {
    if (picked !== null) return;
    setPicked(sq);
    void postTrial(trial.board, squareName(sq), activeNow() - start).catch(() => {});
  };
  const value = (sq: number) => (sq === best ? trial.values[0] : trial.values[1]);
  const marks: SquareMark[] = [a, b].map((sq, i) => ({ sq, text: picked === null ? (i === 0 ? 'A' : 'B') : fmt(value(sq)), best: picked !== null && sq === best, provisional: false }));
  const gap = trial.values[0] - trial.values[1];
  const reason = picked === mistake ? compareMoves(pos, mistake, best)[0]?.text ?? 'No single idea explains it: the difference shows a few moves later.' : null;
  return (
    <TrainFrame header={header} board={
      <Board position={pos} legal={[a, b]} marks={marks} showLegalDots={false} lastMove={null}
        footerLeft={`${count(pos.cells).empty} empty`} footerRight={`${side} to move`}
        onPlay={pick} clickable={picked === null ? [a, b] : []}
        selection={picked === null ? undefined : { picked: [picked], correct: picked === best ? [picked] : [], wrong: picked === mistake ? [picked] : [] }} />
    }>
      <p className="status">{side} to move: which is better, {squareName(a)} (A) or {squareName(b)} (B)?</p>
      {intro && picked === null && (
        <p className="note-box">
          Quick trials: in each position, one of the two moves was played by a tournament player at about your level, and
          lost discs. Pick the better one. A few seconds each: this is volume, the way strong players build their eye.
        </p>
      )}
      {picked !== null && (
        <>
          <p className={picked === best ? 'good' : 'bad'}>
            {picked === best ? `Right: ${trial.best} is ${gap} discs better.` : `${trial.mistake} loses ${gap} discs against ${trial.best}.`}
          </p>
          <p className="hint">A player rated about {Math.round(trial.rating / 100) * 100} played {trial.mistake} here.</p>
          {reason && <p>{reason}</p>}
          {picked === mistake && <div className="row"><button className="primary" onClick={() => onDone(false)}>Next</button></div>}
        </>
      )}
    </TrainFrame>
  );
}
