import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BLACK, EMPTY, count, flipsFor, legalMoves } from '../../core/board.ts';
import { fromEngineBoard, parseSquare, squareName } from '../../core/notation.ts';
import { analyze, postAttempt, postJudgment, type Analysis, type JudgmentPosition, type Puzzle, type VisionDrill } from '../api.ts';
import { Board, type Selection, type SquareMark } from '../Board.tsx';
import { clickableFor } from '../../core/practice.ts';
import { C_CORNER, cornersGiven } from '../../core/coach.ts';
import { compareMoves, explainChoice, recommended } from '../../core/explain.ts';
import { edgeComparison } from '../../core/edges.ts';
import { EdgeRow } from './EdgeStrip.tsx';

const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);
export const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Board on the left, the item's instructions and feedback on the right. */
export function TrainFrame({ header, board, children }: { header: ReactNode; board: ReactNode; children: ReactNode }) {
  return (
    <main>
      <section className="board-column">{board}</section>
      <aside className="side">
        {header}
        <div className="mode-card train-card">{children}</div>
      </aside>
    </main>
  );
}

/** Evaluations of every legal move, written on the board like the analysis view. */
function marksFrom(a: Analysis | null): SquareMark[] {
  if (!a) return [];
  return a.moves.map((m) => ({ sq: parseSquare(m.move), text: fmt(m.value), best: m.value === a.bestValue, provisional: false }));
}

const exactLevel = (board: string) => (count(fromEngineBoard(board).cells).empty <= 20 ? 60 : 18);
const valuesOf = (a: Analysis) => new Map(a.moves.map((m) => [parseSquare(m.move), m.value]));
const discWord = (n: number) => `${n} disc${n === 1 ? '' : 's'}`;

/** "Why": the reasons in words, under the verdict. */
function Why({ why, pending }: { why: { rec: number | null; lines: string[] } | null; pending: boolean }) {
  if (!why) return pending ? <p className="hint">Working out why…</p> : null;
  return (
    <div className="why">
      {why.rec !== null && <p className="why-title">Why {squareName(why.rec)}</p>}
      {why.lines.map((l) => <p key={l}>{l}</p>)}
    </div>
  );
}

export function outcome(picked: number[], expected: number[]): Selection {
  return {
    picked,
    correct: picked.filter((s) => expected.includes(s)),
    missed: expected.filter((s) => !picked.includes(s)),
    wrong: picked.filter((s) => !expected.includes(s)),
  };
}

interface ItemProps {
  header: ReactNode;
  /** null: skipped (the engine failed), so it doesn't count either way. */
  onDone: (correct: boolean | null) => void;
}

/** "Click every legal move" or "click every disc this move flips". */
export function VisionDrillItem({ drill, header, onDone }: ItemProps & { drill: VisionDrill }) {
  const pos = useMemo(() => fromEngineBoard(drill.board), [drill.board]);
  const move = drill.move ? parseSquare(drill.move) : null;
  const expected = useMemo(
    () => (move === null ? legalMoves(pos) : flipsFor(pos.cells, pos.toMove, move)),
    [pos, move],
  );
  const [picked, setPicked] = useState<number[]>([]);
  const [result, setResult] = useState<boolean | null>(null);
  const [start] = useState(() => performance.now());
  const clickable = [...pos.cells.keys()].filter((i) => (move === null ? pos.cells[i] === EMPTY : pos.cells[i] !== EMPTY));
  const toggle = (sq: number) => {
    if (result !== null) return;
    setPicked((p) => (p.includes(sq) ? p.filter((x) => x !== sq) : [...p, sq]));
  };
  const side = pos.toMove === BLACK ? 'Black' : 'White';
  const sel = result === null ? { picked } : outcome(picked, expected);
  const missed = expected.filter((s) => !picked.includes(s)).length;
  const wrong = picked.filter((s) => !expected.includes(s)).length;
  return (
    <TrainFrame header={header} board={
      <Board position={pos} legal={[]} marks={[]} showLegalDots={false} lastMove={null}
        footerLeft={`${side} to move`} footerRight="" onPlay={toggle} clickable={clickable} selection={sel}
        ghost={move === null ? undefined : { sq: move, player: pos.toMove }} />
    }>
      <p className="status">
        {move === null ? `${side} to move: click every legal move.` : `If ${side} plays ${squareName(move)}, which discs flip? Click them.`}
      </p>
      {result === null ? (
        <div className="row">
          <button className="primary" onClick={() => setResult(sameSet(picked, expected))}>Check</button>
          <span>{picked.length} selected</span>
        </div>
      ) : (
        <>
          <p className={result ? 'good' : 'bad'}>
            {result ? `Right: all ${expected.length} found.` : `${missed ? `Missed ${missed}` : ''}${missed && wrong ? ', ' : ''}${wrong ? `${wrong} wrong` : ''} (green right, amber missed, red wrong).`}
          </p>
          <div className="row"><button className="primary" onClick={() => onDone(result)}>Next</button></div>
        </>
      )}
      {result === null && <p className="hint">Took {Math.round((performance.now() - start) / 1000)} s so far.</p>}
    </TrainFrame>
  );
}

/**
 * A practice item: a book puzzle or a generated one. Answered by one click (a move, a square, or Pass),
 * by a set of squares, or by a choice.
 */
export function PuzzleItem({ puzzle, header, onDone, onMastered }: ItemProps & { puzzle: Puzzle; onMastered?: (unit: string) => void }) {
  const pos = useMemo(() => fromEngineBoard(puzzle.board), [puzzle.board]);
  const legal = useMemo(() => legalMoves(pos), [pos]);
  const input = puzzle.input ?? 'one';
  const targets = puzzle.targets ?? 'legal';
  const isMove = input === 'one' && targets === 'legal';
  // A question about a few named moves shows them on the board.
  const candidates = Array.isArray(targets) ? targets.map(parseSquare) : null;
  const [start] = useState(() => performance.now());
  const [picked, setPicked] = useState<number[]>([]);
  const [given, setGiven] = useState<string | null>(null);
  const [correct, setCorrect] = useState<boolean | null>(null);
  const [mastered, setMastered] = useState<string | null>(null);
  const [engine, setEngine] = useState<Analysis | null>(null);
  const [engineLoading, setEngineLoading] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [why, setWhy] = useState<{ rec: number | null; lines: string[] } | null>(null);
  const [explaining, setExplaining] = useState(false);

  /** After a wrong answer: why the right move is better, in words. */
  const explain = async (answer: string) => {
    setExplaining(true);
    // Its own channel, so asking for the engine's view meanwhile doesn't cancel this request.
    const a = await analyze(puzzle.board, exactLevel(puzzle.board), 'train-why').catch(() => null);
    setAnalysis(a);
    const v = a ? valuesOf(a) : undefined;
    if (isMove) {
      const rec = recommended(expected.filter((m) => legal.includes(m)), v);
      setWhy({ rec, lines: explainChoice(pos, parseSquare(answer), rec, { values: v, focus: puzzle.unit }).lines });
    } else if (puzzle.task === 'c-square' && puzzle.ghost && v) {
      const c = parseSquare(puzzle.ghost);
      const best = recommended(legal, v);
      if (puzzle.answer[0] === 'Bad move') {
        setWhy({ rec: best, lines: explainChoice(pos, c, best, { values: v, focus: 'c-squares' }).lines });
      } else {
        const corner = C_CORNER[c]!;
        const d = (v.get(best) ?? 0) - (v.get(c) ?? 0);
        const other = pos.toMove === BLACK ? 'White' : 'Black';
        setWhy({ rec: null, lines: [
          `After ${puzzle.ghost}, ${other} ${cornersGiven(pos, c).includes(corner) ? 'can' : 'can’t'} take ${squareName(corner)}.`,
          d <= 0 ? `The engine rates ${puzzle.ghost} as good as any move here.` : `The engine rates ${puzzle.ghost} only ${discWord(d)} worse than the best move, ${squareName(best)}.`,
        ] });
      }
    }
    setExplaining(false);
  };

  const submit = (answer: string, ok: boolean) => {
    setGiven(answer);
    setCorrect(ok);
    if (!ok && ((isMove && /^[a-h][1-8]$/.test(answer)) || puzzle.task === 'c-square')) void explain(answer);
    postAttempt(puzzle.id, ok, performance.now() - start, answer, puzzle.reviewOf).then((r) => {
      if (r.mastered) {
        setMastered(r.mastered);
        onMastered?.(r.mastered);
      }
    }).catch(() => {});
  };
  const onSquare = (sq: number) => {
    if (correct !== null) return;
    if (input === 'set') {
      setPicked((p) => (p.includes(sq) ? p.filter((x) => x !== sq) : [...p, sq]));
      return;
    }
    setPicked([sq]);
    submit(squareName(sq), puzzle.answer.includes(squareName(sq)));
  };
  const showEngine = async () => {
    if (analysis) {
      setEngine(analysis);
      return;
    }
    setEngineLoading(true);
    setEngine(await analyze(puzzle.board, exactLevel(puzzle.board), 'train').catch(() => null));
    setEngineLoading(false);
  };
  const expected = puzzle.answer.filter((m) => /^[a-h][1-8]$/.test(m)).map(parseSquare);
  const sel: Selection | undefined = correct === null ? (picked.length ? { picked } : undefined)
    : input === 'set' ? outcome(picked, expected)
    : input === 'one' ? { picked, correct: correct ? picked : [], wrong: correct ? [] : picked, missed: correct ? [] : expected }
    : undefined;
  const side = pos.toMove === BLACK ? 'Black' : 'White';
  const answerText = puzzle.answer.includes('pass') ? 'pass' : puzzle.answer.join(input === 'set' ? ' ' : ' or ');

  return (
    <TrainFrame header={header} board={
      <Board position={pos} legal={candidates ?? legal} marks={marksFrom(engine)} showLegalDots={candidates !== null} lastMove={null}
        footerLeft={`${side} to move`} footerRight={puzzle.ref === 'Practice' ? '' : puzzle.ref} onPlay={onSquare}
        clickable={correct !== null || input === 'choice' ? [] : clickableFor(pos, targets)}
        selection={sel} ghost={puzzle.ghost ? { sq: parseSquare(puzzle.ghost), player: pos.toMove } : undefined} />
    }>
      <p className="status">{puzzle.prompt}</p>
      {correct === null && input === 'set' && (
        <div className="row">
          <button className="primary" onClick={() => submit(picked.map(squareName).join(' '), sameSet(picked, expected))}>Check</button>
          <span>{picked.length} selected</span>
        </div>
      )}
      {correct === null && input === 'one' && puzzle.allowPass && (
        <div className="row"><button onClick={() => submit('pass', puzzle.answer.includes('pass'))}>Pass</button></div>
      )}
      {correct === null && input === 'choice' && (
        <div className="row choices">
          {(puzzle.choices ?? []).map((c) => <button key={c} onClick={() => submit(c, puzzle.answer.includes(c))}>{c}</button>)}
        </div>
      )}
      {correct !== null && (
        <>
          <p className={correct ? 'good' : 'bad'}>
            {correct ? 'Right.' : input === 'set' ? 'Not quite: green right, amber missed, red wrong.' : `Not quite: you chose ${given || 'nothing'}. The answer: ${answerText}.`}
          </p>
          {!correct && <Why why={why} pending={explaining} />}
          {puzzle.note && <p className={why ? 'hint' : 'note-box'}>{puzzle.note}</p>}
          {mastered && <p className="mastered">Unit mastered: {mastered}. The next unit opens in your next session.</p>}
          <div className="row">
            {isMove && !engine && <button onClick={showEngine} disabled={engineLoading}>{engineLoading ? 'Thinking…' : 'Show the engine’s view'}</button>}
            <button className="primary" onClick={() => onDone(correct)}>Next</button>
          </div>
        </>
      )}
      {puzzle.ref !== 'Practice' && <p className="hint">From {puzzle.ref}.</p>}
    </TrainFrame>
  );
}

/** Find the best move with few empty squares; checked against a perfect engine solve. */
export function EndgameItem({ board, header, onDone, intro }: ItemProps & { board: string; intro?: boolean }) {
  const pos = useMemo(() => fromEngineBoard(board), [board]);
  const legal = useMemo(() => legalMoves(pos), [pos]);
  const [solve, setSolve] = useState<Analysis | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [start] = useState(() => performance.now());
  useEffect(() => {
    let cancelled = false;
    analyze(board, 60, 'endgame')
      .then((a) => { if (!cancelled) (a ? setSolve(a) : setFailed(true)); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
    };
  }, [board]);
  const side = pos.toMove === BLACK ? 'Black' : 'White';
  const value = (sq: number) => solve?.moves.find((m) => m.move === squareName(sq))?.value;
  const correct = chosen !== null && solve !== null && value(chosen) === solve.bestValue;
  const discs = (v: number) => `${32 + v / 2}–${32 - v / 2}`;
  return (
    <TrainFrame header={header} board={
      <Board position={pos} legal={legal} marks={chosen !== null ? marksFrom(solve) : []} showLegalDots={false} lastMove={null}
        footerLeft={`${count(pos.cells).empty} empty`} footerRight={`${side} to move`}
        onPlay={(sq) => chosen === null && setChosen(sq)} clickable={chosen === null ? legal : []}
        selection={chosen === null ? undefined : { picked: [chosen], correct: correct ? [chosen] : [], wrong: correct ? [] : [chosen] }} />
    }>
      <p className="status">{side} to move: find the best move. Count it out before you click.</p>
      {intro && chosen === null && (
        <p className="note-box">
          How to count: try one of your moves in your head, then the reply you’d least like, and so on to the end; count the discs
          and compare with your other moves. With four empty squares that’s only a few lines. Once you know regions
          (a later unit), you’ll find a shortcut.
        </p>
      )}
      {chosen !== null && !solve && (failed ? (
        <>
          <p className="bad">The engine couldn’t solve this position, so it won’t count.</p>
          <div className="row"><button className="primary" onClick={() => onDone(null)}>Next</button></div>
        </>
      ) : <p>Solving…</p>)}
      {chosen !== null && solve && (
        <>
          <p className={correct ? 'good' : 'bad'}>
            {correct ? 'Right: that’s the best move.' : `${squareName(chosen)} ends ${discs(value(chosen) ?? 0)}; best was ${solve.moves[0]!.move}.`}
            {` With perfect play ${side} finishes ${discs(solve.bestValue)}.`}
          </p>
          {!correct && compareMoves(pos, chosen, parseSquare(solve.moves[0]!.move), 'regions').slice(0, 2).map((r) => <p key={r.text}>{r.text}</p>)}
          <p className="hint">The numbers on the board are the final disc difference for {side} after each move.</p>
          <div className="row"><button className="primary" onClick={() => onDone(correct)}>Next</button></div>
        </>
      )}
      {chosen === null && <p className="hint">Started {Math.round((performance.now() - start) / 1000)} s ago.</p>}
    </TrainFrame>
  );
}

/**
 * Guess the move: a middlegame position from a tournament game. You pick the move you'd play; then every move's
 * value shows on the board, with why the best one is better. Only the first try at a position counts.
 */
export function JudgmentItem({ position, header, onDone, onLoss, intro }: ItemProps & { position: JudgmentPosition; onLoss: (loss: number) => void; intro?: boolean }) {
  const pos = useMemo(() => fromEngineBoard(position.board), [position.board]);
  const legal = useMemo(() => legalMoves(pos), [pos]);
  const values = useMemo(() => new Map(Object.entries(position.values).map(([m, v]) => [parseSquare(m), v])), [position]);
  const best = Math.max(...values.values());
  const [chosen, setChosen] = useState<number | null>(null);
  const [start] = useState(() => performance.now());
  const side = pos.toMove === BLACK ? 'Black' : 'White';
  const pick = (sq: number) => {
    if (chosen !== null) return;
    setChosen(sq);
    void postJudgment(position.board, squareName(sq), performance.now() - start).catch(() => {});
  };
  const loss = chosen === null ? null : best - (values.get(chosen) ?? best);
  const rec = recommended(legal.filter((m) => values.get(m) === best), values);
  const why = chosen !== null && loss! > 0 ? explainChoice(pos, chosen, rec, { values }).lines : [];
  const edges = chosen === null ? null : edgeComparison(pos, chosen, rec);
  const marks: SquareMark[] = chosen === null ? [] : legal.map((sq) => ({ sq, text: fmt(values.get(sq) ?? 0), best: values.get(sq) === best, provisional: false }));
  return (
    <TrainFrame header={header} board={
      <Board position={pos} legal={legal} marks={marks} showLegalDots={false} lastMove={null}
        footerLeft={`${count(pos.cells).empty} empty`} footerRight={`${side} to move`}
        onPlay={pick} clickable={chosen === null ? legal : []}
        selection={chosen === null ? undefined : { picked: [chosen], correct: loss === 0 ? [chosen] : [], wrong: loss! > 2 ? [chosen] : [] }} />
    }>
      <p className="status">{side} to move: what would you play?</p>
      {intro && chosen === null && (
        <p className="note-box">
          Guess the move: positions from tournament games. There’s no rule to apply: pick the move you’d play, then see
          what every move is worth and why the best one is better. This is how judgment grows, and your first answers
          measure your middlegame against tournament players. Take your time.
        </p>
      )}
      {chosen !== null && loss !== null && (
        <>
          <p className={loss <= 2 ? 'good' : 'bad'}>
            {loss === 0 ? `${squareName(chosen)}: the best move.`
              : loss <= 2 ? `Close: ${squareName(chosen)} is ${discWord(loss)} worse than ${squareName(rec)}.`
              : `${squareName(chosen)} loses ${discWord(loss)} against ${squareName(rec)}.`}
          </p>
          {why.length > 0 && <Why why={{ rec, lines: why }} pending={false} />}
          {edges && edges.moves.length > 0 && (
            <div className="edge-note">
              <p className="why-title">Edges</p>
              {edges.moves.map((m) => <EdgeRow key={m.sq} sq={m.sq} change={m.change} mover={pos.toMove} />)}
              {edges.text && <p>{edges.text}</p>}
              <p className="hint">Typical worth of the change for {side} in tournament positions, in discs: one part of judgment, to weigh against mobility.</p>
            </div>
          )}
          <p className="hint">The numbers are the final disc difference for {side} after each move, with best play from both sides.</p>
          <div className="row"><button className="primary" onClick={() => { onLoss(loss); onDone(loss <= 2); }}>Next</button></div>
        </>
      )}
      {chosen === null && <p className="hint">Started {Math.round((performance.now() - start) / 1000)} s ago.</p>}
    </TrainFrame>
  );
}
