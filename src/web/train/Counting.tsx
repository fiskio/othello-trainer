import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BLACK, count, isGameOver, legalMoves, play, type Player, type Position } from '../../core/board.ts';
import { fromEngineBoard, parseSquare, squareName } from '../../core/notation.ts';
import { countSteps, countingLesson, endText, firstStepText, perfectLine, scoreText, sideName, stepText, walkthrough, type CountStep } from '../../core/endgame.ts';
import { getLine, postEndgameLesson, postJudgment, type EndgamePosition } from '../api.ts';
import { Board, type SquareMark } from '../Board.tsx';
import { TrainFrame } from './items.tsx';
import { usePlayOn } from './playOn.ts';
import { activeNow } from './clock.ts';

/**
 * Counting endgames (docs/plans/13-coach-review.md, finding 6): the lesson for a new depth of the endgame ladder,
 * stepped through on a real position, and the drill itself: pick the move, count it, then see both lines counted.
 */

/** Up to this many empty squares the lines are solved here; deeper ones come from the engine. */
const LOCAL_SOLVE = 10;

const footer = (p: Position) => {
  const c = count(p.cells);
  return { left: scoreText(c.black, c.white), right: isGameOver(p) ? 'Game over' : `${c.empty} empty · ${sideName(p.toMove)} to move` };
};
/** "g1", "g1 and h1", "a1, g1 and h1". */
const orAnd = (sqs: number[]) => { const n = sqs.map(squareName); return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`; };
const mineOf = (p: Position, me: Player) => { const c = count(p.cells); return me === BLACK ? c.black : c.white; };

/** The lesson for a depth of the ladder: how to count, then a worked example on a real position, one step at a time. */
export function CountingLessonItem({ depth, board, header, onDone }: { depth: number; board: string; header: ReactNode; onDone: (correct: boolean | null) => void }) {
  const lesson = countingLesson(depth);
  const pos = useMemo(() => fromEngineBoard(board), [board]);
  const script = useMemo(() => walkthrough(pos), [pos]);
  const [at, setAt] = useState(-1); // -1: the lesson's text; then the example's entries shown so far
  const shown = at < 0 ? null : script[at]!;
  const f = footer(shown?.board ?? pos);
  const empties = count(pos.cells).empty;
  const finish = () => {
    postEndgameLesson(depth).catch(() => {});
    onDone(true);
  };
  return (
    <TrainFrame header={header} board={
      <Board position={shown?.board ?? pos} legal={[]} marks={[]} showLegalDots={false} lastMove={shown?.lastMove ?? null}
        footerLeft={f.left} footerRight={f.right} onPlay={() => {}} clickable={[]} />
    }>
      <p className="status">{lesson.title}</p>
      {at < 0 ? (
        <>
          {lesson.text.map((t) => <p key={t}>{t}</p>)}
          <div className="row"><button className="primary" onClick={() => setAt(0)}>Show me on this board</button></div>
        </>
      ) : (
        <>
          <p className="note-box">{lesson.tip}</p>
          <p className="why-title">{sideName(pos.toMove)} to move, {empties} empty square{empties === 1 ? '' : 's'}</p>
          <ol className="count-walk">
            {script.slice(0, at + 1).map((e, i) => <li key={i} className={`walk-${e.kind}${i === at ? ' current' : ''}`}>{e.text}</li>)}
          </ol>
          <div className="row">
            {at + 1 < script.length
              ? <button className="primary" onClick={() => setAt(at + 1)}>Next</button>
              : <button className="primary" onClick={finish}>Now you count</button>}
            {at > 0 && <button onClick={() => setAt(at - 1)}>Back</button>}
          </div>
          <details className="lesson-again"><summary>The lesson again</summary>{lesson.text.map((t) => <p key={t}>{t}</p>)}</details>
        </>
      )}
    </TrainFrame>
  );
}

interface CountedLine { sq: number; steps: CountStep[] }

/** A line counted out: the first move in full, then each move with the score after it; click one to see the board. */
function LineCount({ title, line, mineBefore, me, viewing, onView }: { title: string; line: CountedLine; mineBefore: number; me: Player; viewing: number | null; onView: (at: number) => void }) {
  const end = line.steps.at(-1)!.after;
  return (
    <div className="counted-line">
      <p className="why-title">{title}</p>
      <ol className="count-walk">
        {line.steps.map((s, i) => (
          <li key={i} className={viewing === i ? 'current' : ''}>
            <button className="link" onClick={() => onView(i)}>{i === 0 ? firstStepText(s, mineBefore) : stepText(s)}</button>
          </li>
        ))}
      </ol>
      <p>{isGameOver(end) ? endText(end, me) : 'The line goes on past what was worked out.'}</p>
    </div>
  );
}

/**
 * An endgame from a rated game at the ladder's depth: pick the move, then count your discs at the end of its line
 * with best play from both sides (the score is under the board, so you count only what changes). Right means the
 * best move and the right count. Afterwards your line and the best one are counted out move by move.
 */
export function EndgameCountItem({ position, header, onDone }: { position: EndgamePosition; header: ReactNode; onDone: (correct: boolean | null) => void }) {
  const pos = useMemo(() => fromEngineBoard(position.board), [position.board]);
  const legal = useMemo(() => legalMoves(pos), [pos]);
  const values = useMemo(() => new Map(Object.entries(position.values).map(([m, v]) => [parseSquare(m), v])), [position]);
  const best = Math.max(...values.values());
  // Often two moves finish the same (about 3 positions in 10): every one of them is best.
  const bests = legal.filter((m) => values.get(m) === best);
  const rec = bests[0]!;
  const me = pos.toMove;
  const side = sideName(me);
  const empties = count(pos.cells).empty;
  const mineNow = mineOf(pos, me);
  const [chosen, setChosen] = useState<number | null>(null);
  const [step, setStep] = useState<'move' | 'count' | 'done'>('move');
  const [start] = useState(() => activeNow());
  const [took, setTook] = useState(0);
  const [countText, setCountText] = useState('');
  const [counted, setCounted] = useState<number | null>(null);
  const [lines, setLines] = useState<CountedLine[] | null>(null);
  const [linesFailed, setLinesFailed] = useState(false);
  const [view, setView] = useState<{ line: number; at: number } | null>(null);
  const after = useMemo(() => (chosen === null ? null : play(pos, chosen)), [pos, chosen]);
  // Playing it out is optional, from 4 empty squares (with fewer, the lines below are the whole finish).
  const playOn = usePlayOn(step === 'done' && empties >= 4 ? after : null, me);

  const finishWith = (sq: number) => 32 + values.get(sq)! / 2;
  const submit = (n: number | null) => {
    if (chosen === null) return;
    setCounted(n);
    setStep('done');
    postJudgment(position.board, squareName(chosen), took, null, { endgame: true, count: n }).catch(() => {});
  };
  const countValue = /^\d{1,2}$/.test(countText.trim()) && Number(countText) <= 64 ? Number(countText) : null;

  // Both lines counted out, once the answer is in.
  useEffect(() => {
    if (step !== 'done' || chosen === null) return;
    let live = true;
    const moves = bests.includes(chosen) ? [chosen] : [chosen, rec];
    Promise.all(moves.map(async (m) => {
      const rest = empties <= LOCAL_SOLVE ? perfectLine(play(pos, m))
        : (await getLine(position.board, squareName(m), 14)).line.map((x) => (x === 'pass' ? null : parseSquare(x)));
      return { sq: m, steps: countSteps(pos, [m, ...rest]) };
    })).then((ls) => { if (live) setLines(ls); }, () => { if (live) setLinesFailed(true); });
    return () => { live = false; };
  }, [step, chosen]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = step === 'done' && chosen !== null;
  const mineAfter = chosen === null ? null : finishWith(chosen);
  const right = done && values.get(chosen) === best && counted === mineAfter;

  // The board: the position; a step of a counted line; or the finish being played out.
  let shown = pos, lastMove: number | null = null;
  if (playOn.active && playOn.pos) {
    shown = playOn.pos;
    lastMove = [...playOn.log].reverse().find((m) => m.sq !== null)?.sq ?? chosen;
  } else if (view && lines?.[view.line]) {
    const s = lines[view.line]!.steps[view.at]!;
    shown = s.after;
    lastMove = s.sq ?? null;
  }
  const atStart = shown === pos;
  const f = footer(shown);
  // After the answer: the discs you finish with after each move, as you counted them.
  const marks: SquareMark[] = done && atStart ? legal.map((sq) => ({ sq, text: String(finishWith(sq)), best: values.get(sq) === best, provisional: false })) : [];
  const clickable = playOn.active ? playOn.clickable : step === 'move' ? legal : [];
  const pick = (sq: number) => {
    if (playOn.active) return playOn.pick(sq);
    if (step !== 'move') return;
    setChosen(sq);
    setTook(activeNow() - start);
    setStep('count');
  };

  return (
    <TrainFrame header={header} board={
      <Board position={shown} legal={playOn.active ? playOn.clickable : step === 'move' || marks.length ? legal : []} marks={marks} showLegalDots={false} lastMove={lastMove}
        footerLeft={f.left} footerRight={f.right} onPlay={pick} clickable={clickable}
        selection={chosen === null || !atStart ? undefined : step === 'count' ? { picked: [chosen] }
          : { picked: [chosen], correct: values.get(chosen) === best ? [chosen] : [], wrong: values.get(chosen) === best ? [] : [chosen] }} />
    }>
      {step === 'move' && (
        <>
          <p className="status">{side} to move, {empties} empty square{empties === 1 ? '' : 's'}: {legal.length === 1
            ? 'there’s one move. Find it and count what it gives before you click.' : 'find the best move. Count each line before you click.'}</p>
          <p className="hint">{countingLesson(empties).tip}</p>
        </>
      )}
      {step === 'count' && chosen !== null && (
        <>
          <p className="status">You play {squareName(chosen)}. Count it: with best play from both sides after it, how many discs does {side} finish with?</p>
          <form className="row count-row" onSubmit={(e) => { e.preventDefault(); if (countValue !== null) submit(countValue); }}>
            <input type="number" min={0} max={64} inputMode="numeric" autoFocus aria-label={`${side}’s discs at the end`}
              value={countText} onChange={(e) => setCountText(e.target.value)} />
            <span className="count-other">– {countValue === null ? '?' : 64 - countValue}</span>
            <button className="primary" type="submit" disabled={countValue === null}>Check</button>
            <button type="button" onClick={() => submit(null)}>I can’t count it</button>
          </form>
          <p className="hint">{side} has {mineNow} now. Add 1 and the discs {squareName(chosen)} flips; take away what the replies flip back. Empty squares left at the end go to the winner.</p>
          <div className="row"><button onClick={() => { setChosen(null); setStep('move'); }}>Change my move</button></div>
        </>
      )}
      {done && mineAfter !== null && (
        <>
          <p className={values.get(chosen) === best ? 'good' : 'bad'}>
            {values.get(chosen) === best
              ? (bests.length === 1 ? `${squareName(chosen)}: the best move.`
                : `${squareName(chosen)}: the best move, tied with ${orAnd(bests.filter((m) => m !== chosen))}: ${bests.length === 2 ? 'both' : 'all'} finish ${mineAfter}–${64 - mineAfter}.`)
              : `${squareName(chosen)} isn’t the best: ${orAnd(bests)} finish${bests.length === 1 ? 'es' : ''} ${finishWith(rec)}–${64 - finishWith(rec)}, ${squareName(chosen)} ${mineAfter}–${64 - mineAfter}.`}
          </p>
          <p className={counted === null ? '' : counted === mineAfter ? 'good' : 'bad'}>
            {counted === null ? `After ${squareName(chosen)}, with best play from both sides, ${side} finishes ${mineAfter}–${64 - mineAfter}.`
              : counted === mineAfter ? `Your count is right: ${side} finishes ${mineAfter}–${64 - mineAfter}.`
              : `You counted ${counted}–${64 - counted}. After ${squareName(chosen)}, ${side} finishes ${mineAfter}–${64 - mineAfter}.`}
          </p>
          {!playOn.active && (lines ? lines.map((l, i) => (
            <LineCount key={l.sq} title={i === 0 ? `${squareName(l.sq)}, counted out` : `${squareName(l.sq)}, ${bests.length === 1 ? 'the best move' : `the best move (tied with ${orAnd(bests.filter((m) => m !== l.sq))})`}, counted out`} line={l} mineBefore={mineNow} me={me}
              viewing={view?.line === i ? view.at : null} onView={(at) => setView(view?.line === i && view.at === at ? null : { line: i, at })} />
          )) : linesFailed ? <p className="hint">Couldn’t work the lines out.</p> : <p className="hint">Counting the lines…</p>)}
          {!playOn.active && lines && <p className="hint">Click a move in a line to see the board after it{view ? '; click it again for the position' : ''}. The numbers on the board are the discs {side} finishes with after each move.</p>}
          {empties >= 4 && after && !isGameOver(after) && <PlayOnNote playOn={playOn} first={chosen} side={side} />}
          <div className="row"><button className="primary" onClick={() => onDone(right)}>Next</button></div>
        </>
      )}
    </TrainFrame>
  );
}

/** Playing the finish out against perfect play, after the answer: optional practice, not marked. */
function PlayOnNote({ playOn, first, side }: { playOn: ReturnType<typeof usePlayOn>; first: number; side: string }) {
  const other = side === 'Black' ? 'White' : 'Black';
  if (!playOn.active) {
    return (
      <div className="row">
        <button onClick={playOn.begin}>Play it to the end</button>
        <span className="hint">Optional: their moves are the engine’s best, and each of yours is checked.</span>
      </div>
    );
  }
  const lastMine = [...playOn.log].reverse().find((m) => m.mine && m.sq !== null);
  const discs = (n: number) => `${n / 2} disc${n === 2 ? '' : 's'}`;
  return (
    <div className="play-on">
      <p className="line-moves">
        <span>You {squareName(first)}</span>
        {playOn.log.map((m, i) => (
          <span key={i} className={m.mine && m.loss > 0 ? 'dropped' : ''}>
            {m.mine ? 'You' : other} {m.sq === null ? 'pass' : squareName(m.sq)}
          </span>
        ))}
      </p>
      {lastMine && lastMine.loss > 0 && lastMine.best !== null && (
        <p className="bad">{squareName(lastMine.sq!)} gives away {discs(lastMine.loss)}: {squareName(lastMine.best)} was best.</p>
      )}
      {playOn.failed ? <p className="bad">The engine couldn’t solve this position, so the finish isn’t checked.</p>
        : playOn.over && playOn.final ? (
          <p className={playOn.lost === 0 ? 'good' : 'bad'}>
            You finished {playOn.final[0]}–{playOn.final[1]}.{playOn.lost === 0 ? ' Every move of the finish was best.' : ` Your moves in the finish gave away ${discs(playOn.lost)}.`}
          </p>
        ) : <p className="status">{playOn.myTurn ? 'Your move.' : `${other} replies…`}</p>}
    </div>
  );
}
