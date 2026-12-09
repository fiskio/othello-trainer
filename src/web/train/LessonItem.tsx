import { useMemo, useState, type ReactNode } from 'react';
import { BLACK, initialPosition, legalMoves, pass, play, type Position } from '../../core/board.ts';
import { LESSONS, type LessonStep } from '../../core/lessons.ts';
import { parseSquare } from '../../core/notation.ts';
import { answerFor, clickableFor } from '../../core/practice.ts';
import { postLesson } from '../api.ts';
import { Board, type Selection } from '../Board.tsx';
import { TrainFrame, outcome, sameSet } from './items.tsx';

interface Props {
  lessonId: string;
  title: string;
  header: ReactNode;
  onDone: (correct: boolean) => void;
}

/** Walks through a lesson's steps; finishing it records the lesson, which unlocks its puzzles. */
export function LessonItem({ lessonId, title, header, onDone }: Props) {
  const lesson = LESSONS.find((l) => l.id === lessonId);
  const [stepIdx, setStepIdx] = useState(0);
  if (!lesson) {
    return (
      <TrainFrame header={header} board={<Board position={initialPosition()} legal={[]} marks={[]} showLegalDots={false}
        lastMove={null} footerLeft="" footerRight="" onPlay={() => {}} />}>
        <p className="status">Lesson: {title}</p>
        <p>This lesson isn’t written yet.</p>
        <div className="row"><button className="primary" onClick={() => onDone(true)}>Continue</button></div>
      </TrainFrame>
    );
  }
  const step = lesson.steps[stepIdx]!;
  // Text-only steps keep showing the previous board.
  const shown = lesson.steps.slice(0, stepIdx + 1).reverse().find((s) => s.board)?.board ?? initialPosition();
  const last = stepIdx === lesson.steps.length - 1;
  const next = () => {
    if (!last) return setStepIdx(stepIdx + 1);
    postLesson(lesson.id).catch(() => {});
    onDone(true);
  };
  return (
    <StepView key={stepIdx} step={step} board={shown} title={title} header={header}
      progress={`Step ${stepIdx + 1} of ${lesson.steps.length}`}
      onBack={stepIdx > 0 ? () => setStepIdx(stepIdx - 1) : null} onNext={next} nextLabel={last ? 'Finish lesson' : 'Continue'} />
  );
}

type State = 'open' | 'wrong' | 'right' | 'shown';

function StepView({ step, board, title, header, progress, onBack, onNext, nextLabel }: {
  step: LessonStep; board: Position; title: string; header: ReactNode; progress: string;
  onBack: (() => void) | null; onNext: () => void; nextLabel: string;
}) {
  const t = step.try;
  const answer = useMemo(() => (t ? answerFor(board, t) : null), [board, t]);
  const legal = useMemo(() => legalMoves(board), [board]);
  const [picked, setPicked] = useState<number[]>([]);
  const [state, setState] = useState<State>(t ? 'open' : 'right');
  const [played, setPlayed] = useState<number | 'pass' | null>(null);
  const multi = answer?.all ?? false;
  const done = state === 'right' || state === 'shown';

  const onSquare = (sq: number) => {
    if (!answer || done) return;
    if (multi) {
      setPicked((p) => (p.includes(sq) ? p.filter((x) => x !== sq) : [...p, sq]));
      return;
    }
    setPicked([sq]);
    if (answer.squares.includes(sq)) {
      setState('right');
      setPlayed(sq);
    } else {
      setState('wrong');
    }
  };

  const onPass = () => {
    if (!answer || done) return;
    if (answer.pass) {
      setState('right');
      setPlayed('pass');
    } else {
      setState('wrong');
    }
  };
  const clickable = !answer || done ? [] : clickableFor(board, answer.targets);
  const selection: Selection | undefined = !answer ? undefined
    : multi ? (done ? outcome(picked, answer.squares) : { picked })
    : state === 'wrong' ? { picked, wrong: picked }
    : state === 'shown' ? { picked: [], missed: answer.squares }
    : undefined;
  const position = played === 'pass' ? pass(board) : played !== null ? play(board, played) : board;
  const side = position.toMove === BLACK ? 'Black' : 'White';
  const dots = step.board !== undefined && !step.hideMoves && played === null && (!answer || answer.targets === 'legal');
  // A worked example: labels on moves and rings on squares, shown until a try is answered.
  const sq = (names?: string[]) => (names ?? []).map(parseSquare);
  const labels = played === null && step.labels
    ? Object.entries(step.labels).map(([s, text]) => ({ sq: parseSquare(s), text, best: (step.rings?.good ?? []).includes(s), provisional: false }))
    : [];
  const rings: Selection | undefined = step.rings && (!t || state === 'open')
    ? { picked: [], correct: sq(step.rings.good), wrong: sq(step.rings.bad), missed: sq(step.rings.look) }
    : undefined;

  return (
    <TrainFrame header={header} board={
      <Board position={position} legal={legalMoves(position)} marks={labels} showLegalDots={dots} lastMove={typeof played === 'number' ? played : null}
        footerLeft={`${side} to move`} footerRight="" onPlay={onSquare} clickable={clickable} selection={selection ?? rings}
        ghost={answer?.ghost !== undefined && played === null ? { sq: answer.ghost, player: board.toMove } : undefined} />
    }>
      <p className="lesson-title">{title}</p>
      <div className="lesson-text">{step.text.map((p) => <p key={p}>{p}</p>)}</div>
      {t && <p className="status">{t.prompt}</p>}
      {t && multi && state === 'open' && (
        <div className="row">
          <button className="primary" onClick={() => setState(sameSet(picked, answer!.squares) ? 'right' : 'shown')}>Check</button>
          <span>{picked.length} selected</span>
        </div>
      )}
      {t?.rule === 'pass-or-move' && state === 'open' && (
        <div className="row"><button onClick={onPass}>Pass</button></div>
      )}
      {state === 'wrong' && (
        <div className="row">
          <span className="bad">Not that one. Try again.</span>
          <button onClick={() => setState('shown')}>Show me</button>
        </div>
      )}
      {t && done && (
        <>
          {state === 'right' && <p className="good">Right.</p>}
          {state === 'shown' && <p className="bad">{multi ? 'Not quite: green right, amber missed, red wrong.' : answer?.pass ? 'The answer is to pass.' : answer?.squares.length === 1 ? 'The amber square is the answer.' : 'The amber squares are the answers.'}</p>}
          <p className="note-box">{t.explain}</p>
        </>
      )}
      <div className="row">
        {onBack && <button onClick={onBack}>Back</button>}
        <button className="primary" onClick={onNext} disabled={!done}>{nextLabel}</button>
        <span className="hint">{progress}</span>
      </div>
    </TrainFrame>
  );
}
