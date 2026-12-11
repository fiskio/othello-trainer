import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { count, initialPosition, legalMoves, play, type Position } from '../../core/board.ts';
import { fromEngineBoard, parseSquare, squareName } from '../../core/notation.ts';
import { postRepertoire, type OpeningLine } from '../api.ts';
import { Board } from '../Board.tsx';
import { openingBook } from '../openingBook.ts';
import { TrainFrame } from './items.tsx';

/** A short pause before their move, so you see yours land first. */
const THEIR_MS = 600;

const discWord = (n: number) => `${n} disc${n === 1 ? '' : 's'}`;

/**
 * Your repertoire played from the start (src/server/openingLines.ts). On your turn you play the repertoire move from
 * memory; a different one is shown against it, and the line goes on with the repertoire's move. Theirs are played for
 * them, as often as strong players choose them. The opening's name shows as soon as the line reaches one.
 */
export function OpeningLineItem({ line, header, onDone, intro }: { line: OpeningLine; header: ReactNode; onDone: (correct: boolean) => void; intro?: boolean }) {
  const youBlack = line.color === 'black';
  const [at, setAt] = useState(0); // the step being played
  const [missed, setMissed] = useState<{ chosen: number; loss: number } | null>(null);
  const [right, setRight] = useState(0);
  const [last, setLast] = useState<string | null>(null); // what the last step said
  const step = line.steps[at];
  const done = at >= line.steps.length;
  const yours = line.steps.filter((s) => s.you).length;

  // Every position so far, from the start: for the board and the opening's name.
  const positions = useMemo(() => {
    const out: Position[] = [initialPosition()];
    out.push(fromEngineBoard(line.start));
    for (const s of line.steps.slice(0, at)) out.push(play(fromEngineBoard(s.board), parseSquare(s.move)));
    return out;
  }, [line, at]);
  const pos = positions.at(-1)!;
  const name = openingBook.nameAlong(positions, positions.length - 1);
  const lastMove = at === 0 ? parseSquare('f5') : parseSquare(line.steps[at - 1]!.move);

  // Their moves play themselves.
  useEffect(() => {
    if (!step || step.you) return;
    const t = setTimeout(() => {
      setLast(`${youBlack ? 'White' : 'Black'} plays ${step.move}${step.share !== undefined ? ` (${Math.round(step.share * 100)}% of strong players here)` : ''}.`);
      setAt((a) => a + 1);
    }, THEIR_MS);
    return () => clearTimeout(t);
  }, [step, youBlack]);

  const pick = (sq: number) => {
    if (!step?.you || missed) return;
    const move = squareName(sq);
    if (move === step.move) {
      setRight((r) => r + 1);
      setLast(`${move}: your repertoire move.`);
      setAt(at + 1);
      return;
    }
    const top = Math.max(...Object.values(step.values ?? {}));
    setMissed({ chosen: sq, loss: top - (step.values?.[move] ?? top) });
    postRepertoire(step.board, move).catch(() => {});
  };
  const carryOn = () => { setMissed(null); setLast(`The line goes on with ${step!.move}.`); setAt(at + 1); };

  const myTurn = !!step?.you && !missed;
  const clickable = myTurn ? legalMoves(pos) : [];
  const side = youBlack ? 'Black' : 'White';
  return (
    <TrainFrame header={header} board={
      <Board position={pos} legal={clickable} marks={[]} showLegalDots={false} lastMove={missed ? null : lastMove}
        footerLeft={name ?? `${count(pos.cells).empty} empty`} footerRight={`You play ${side}`}
        onPlay={pick} clickable={clickable}
        selection={missed ? { picked: [missed.chosen], wrong: [missed.chosen], missed: [parseSquare(step!.move)] } : undefined} />
    }>
      <p className="status">Your repertoire as {side}{name ? `: ${name}` : ''}.</p>
      <p className="line-moves">{['f5', ...line.steps.slice(0, at).map((s) => s.move)].map((m, i) => <span key={i}>{i % 2 === 0 ? `${i / 2 + 1}. ` : ''}{m}</span>)}</p>
      {intro && at === 0 && (
        <p className="note-box">
          Opening lines: play your repertoire from the start, from memory. The other side’s moves are what players rated
          2100+ choose here, as often as they choose them, so you meet the main lines most. A missed move comes back for
          review. Black always opens f5: all four first moves are the same by symmetry.
        </p>
      )}
      {last && !missed && <p className="hint">{last}</p>}
      {missed && step && (
        <>
          <p className="bad">
            Your repertoire plays {step.move} here.{' '}
            {missed.loss <= 1 ? `${squareName(missed.chosen)} is about as good, but it leads to positions you haven’t learned.`
              : `${squareName(missed.chosen)} loses ${discWord(missed.loss)} against it.`}
            {missed.loss > 1 ? ' This position comes back for review.' : ''}
          </p>
          <div className="row"><button className="primary" onClick={carryOn}>Continue</button></div>
        </>
      )}
      {!done && !missed && <p>{myTurn ? 'Your move.' : `${youBlack ? 'White' : 'Black'} replies…`}</p>}
      {done && (
        <>
          <p className={right === yours ? 'good' : 'bad'}>
            End of your repertoire on this line{name ? ` (${name})` : ''}: {right} of {yours} moves from memory.
          </p>
          <p className="hint">From here on, judge each move as in guess the move. Your repertoire grows with your level.</p>
          <div className="row"><button className="primary" onClick={() => onDone(right === yours)}>Next</button></div>
        </>
      )}
    </TrainFrame>
  );
}

/** For the plan's keys: a line is known by its colour and moves. */
export const lineKey = (line: OpeningLine) => `line:${line.color}:${line.steps.map((s) => s.move).join('')}`;

