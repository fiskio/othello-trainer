import { useState, type ReactNode } from 'react';
import { BLACK } from '../../core/board.ts';
import { EDGE_SQUARE_NAMES, type EdgeDrillItem as Item, type EdgeOption } from '../../core/edgedrill.ts';
import { edgeName } from '../../core/edges.ts';
import { postAttempt } from '../api.ts';
import { EdgeStrip } from './EdgeStrip.tsx';
import { TrainFrame } from './items.tsx';

// Each kind of square appears twice on an edge, so the label says which half.
const optionLabel = (o: EdgeOption) => (o.square === null ? 'Leave this edge: play elsewhere' : `Play the ${EDGE_SQUARE_NAMES[o.square]} on the ${o.square < 4 ? 'left' : 'right'}`);
const discWord = (n: number) => `${n} disc${n === 1 ? '' : 's'}`;

/**
 * The edge drill: an edge on its own (you are Black) and two choices; the answer is the one typically worth more
 * for your edge in tournament positions. Misses come back for review on the same edge.
 */
export function EdgeDrillItem({ item, header, onDone, intro }: {
  item: Item; header: ReactNode; onDone: (correct: boolean) => void; intro?: boolean;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [start] = useState(() => performance.now());
  const choose = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    void postAttempt(item.id, i === item.answer, performance.now() - start, optionLabel(item.options[i]!)).catch(() => {});
  };
  const best = item.options[item.answer]!, other = item.options[1 - item.answer]!;
  const gap = Math.round((best.value - other.value) * 10) / 10;
  const name = best.square === null ? null : edgeName(best.after);
  return (
    <TrainFrame header={header} board={
      <div className="edge-board">
        <p className="edge-board-title">Your edge: you are Black</p>
        <EdgeStrip pattern={item.before} mover={BLACK} size={64} />
        <div className="edge-board-squares">{EDGE_SQUARE_NAMES.map((n, i) => <span key={i}>{n.replace('-square', '')}</span>)}</div>
      </div>
    }>
      <p className="status">Which is better for your edge, typically?</p>
      {intro && picked === null && (
        <p className="note-box">
          Edge shapes, learned like vocabulary. Each choice is scored by what that change to the edge is typically worth in
          tournament positions (118,000 of them). In a game it’s one part of judgment, to weigh against mobility. Misses
          come back until they stick.
        </p>
      )}
      <div className="edge-options">
        {item.options.map((o, i) => (
          <button key={i} className={`edge-option${picked === null ? '' : i === item.answer ? ' right' : i === picked ? ' wrong' : ''}`}
            onClick={() => choose(i)} disabled={picked !== null}>
            <EdgeStrip pattern={o.after} mover={BLACK} markIndex={o.square ?? undefined} size={26} />
            <span className="edge-option-label">{optionLabel(o)}</span>
            {picked !== null && <span className={`edge-value ${o.value < 0 ? 'neg' : o.value > 0 ? 'pos' : ''}`}>{o.value > 0 ? `+${o.value}` : o.value}</span>}
          </button>
        ))}
      </div>
      {picked !== null && (
        <>
          <p className={picked === item.answer ? 'good' : 'bad'}>
            {picked === item.answer ? 'Right.' : 'Not this time.'} Typically, “{optionLabel(best).replace(/^./, (c) => c.toLowerCase())}” is worth {discWord(gap)} more for your edge{name ? `: it makes ${name}` : ''}.
          </p>
          <div className="row"><button className="primary" onClick={() => onDone(picked === item.answer)}>Next</button></div>
        </>
      )}
    </TrainFrame>
  );
}
