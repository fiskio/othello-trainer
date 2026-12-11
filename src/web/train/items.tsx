import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BLACK, EMPTY, count, flipsFor, isGameOver, legalMoves, pass, play } from '../../core/board.ts';
import { fromEngineBoard, parseSquare, squareName } from '../../core/notation.ts';
import { analyze, getLine, postAttempt, postJudgment, postVision, type Analysis, type JudgmentPosition, type LensItem, type OpeningPosition, type PositionAnswer, type Puzzle, type VisionDrill } from '../api.ts';
import { lensById, lensReveal } from '../../core/lenses.ts';
import { Board, type Selection, type SquareMark } from '../Board.tsx';
import { clickableFor } from '../../core/practice.ts';
import { C_CORNER, cornersGiven } from '../../core/coach.ts';
import { compareMoves, explainChoice, recommended } from '../../core/explain.ts';
import { edgeComparison } from '../../core/edges.ts';
import { EdgeRow } from './EdgeStrip.tsx';
import { MoveCompare } from './Compare.tsx';
import { usePlayOn } from './playOn.ts';
import { findsEveryMove, type VisionFocus } from '../../core/vision.ts';
import { LegalMovesWhy, SideDisc, VisionFocusNote, firstFocus, whyLines } from './Vision.tsx';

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

/** The verdict on "click every legal move": what was found, and what wasn't a move. */
function foundText(expected: number[], picked: number[]): string {
  const found = picked.filter((s) => expected.includes(s)).length;
  const wrong = picked.length - found;
  const extra = wrong ? `, and ${wrong} square${wrong === 1 ? ' that isn’t a move' : 's that aren’t moves'}` : '';
  return `Found ${found} of ${expected.length}${extra} (green found, amber missed, red not a move).`;
}

interface ItemProps {
  header: ReactNode;
  /** null: skipped (the engine failed), so it doesn't count either way. */
  onDone: (correct: boolean | null) => void;
}

/**
 * "Click every legal move", "click every disc this move flips", or, read in your head, "after these moves, click
 * every legal move": the moves are listed and numbered on the board but not played, so you picture the flips.
 */
export function VisionDrillItem({ drill, header, onDone, vision }: ItemProps & { drill: VisionDrill; vision?: VisionFocus[] }) {
  const start0 = useMemo(() => fromEngineBoard(drill.board), [drill.board]);
  const line = useMemo(() => (drill.kind === 'reading' ? (drill.line ?? []).map(parseSquare) : []), [drill]);
  // The position the question is about: after the line, for a reading drill.
  const pos = useMemo(() => line.reduce((p, m) => play(p, m), start0), [start0, line]);
  const move = drill.move ? parseSquare(drill.move) : null;
  const expected = useMemo(
    () => (move === null ? legalMoves(pos) : flipsFor(pos.cells, pos.toMove, move)),
    [pos, move],
  );
  const reading = line.length > 0;
  const [picked, setPicked] = useState<number[]>([]);
  const [result, setResult] = useState<boolean | null>(null);
  const [first, setFirst] = useState<boolean | null>(null); // the first try: it's the one that counts
  // After checking "click every legal move": the square explained, its line drawn.
  const [focus, setFocus] = useState<number | null>(null);
  const [start] = useState(() => performance.now());
  const everyMove = move === null;
  const clickable = [...pos.cells.keys()].filter((i) => (move === null ? pos.cells[i] === EMPTY : pos.cells[i] !== EMPTY));
  const check = () => {
    const ok = sameSet(picked, expected);
    setResult(ok);
    if (everyMove) setFocus(ok ? null : firstFocus(pos, picked));
    if (first !== null) return;
    setFirst(ok);
    // Kept for the board-vision focus; a reading drill's misses may be misreadings instead.
    if (drill.kind === 'legal-moves') postVision(drill.board, picked.map(squareName)).catch(() => {});
  };
  const retry = () => { setPicked([]); setResult(null); setFocus(null); };
  const toggle = (sq: number) => {
    if (result !== null) { if (everyMove) setFocus(sq); return; }
    setPicked((p) => (p.includes(sq) ? p.filter((x) => x !== sq) : [...p, sq]));
  };
  const side = pos.toMove === BLACK ? 'Black' : 'White';
  const sel = result === null ? { picked } : outcome(picked, expected);
  const missed = expected.filter((s) => !picked.includes(s)).length;
  const wrong = picked.filter((s) => !expected.includes(s)).length;
  // A reading drill shows the start with the line's squares numbered until you check; then the position it reaches.
  const shownPos = reading && result === null ? start0 : pos;
  const lineMarks: SquareMark[] = reading && result === null ? line.map((sq, i) => ({ sq, text: String(i + 1), best: false, provisional: false })) : [];
  const mover = (i: number) => ((start0.toMove === BLACK) === (i % 2 === 0) ? 'Black' : 'White');
  return (
    <TrainFrame header={header} board={
      <Board position={shownPos} legal={lineMarks.map((m) => m.sq)} marks={lineMarks} showLegalDots={false} lastMove={reading && result !== null ? line.at(-1)! : null}
        footerLeft={reading && result === null ? `${start0.toMove === BLACK ? 'Black' : 'White'} to move, before the move${line.length === 1 ? '' : 's'}` : `${side} to move`} footerRight=""
        onPlay={toggle} clickable={clickable} selection={sel}
        ghost={move === null ? undefined : { sq: move, player: pos.toMove }}
        lines={result !== null && everyMove ? whyLines(pos, focus) : undefined} />
    }>
      {reading && (
        <p className="status">
          <SideDisc player={pos.toMove} />Read it in your head: {line.map((m, i) => `${i + 1}. ${mover(i)} ${squareName(m)}`).join(', ')}. Then {side} is to move: click every legal move.
        </p>
      )}
      {!reading && <p className="status">
        <SideDisc player={pos.toMove} />{move === null ? `${side} to move: click every legal move.` : `If ${side} plays ${squareName(move)}, which discs flip? Click them.`}
      </p>}
      {everyMove && result === null && <VisionFocusNote focus={vision} />}
      {reading && result === null && <p className="hint">{line.length === 1 ? 'The board shows the position before the move, with its square numbered. Picture its flips' : 'The board shows the position before the moves, with their squares numbered. Picture each move’s flips'}; the board shows the result when you check.</p>}
      {result === null ? (
        <div className="row">
          <button className="primary" onClick={check}>Check</button>
          <span>{picked.length} selected</span>
        </div>
      ) : (
        <>
          <p className={result ? 'good' : 'bad'}>
            {result ? `Right${first === false ? ' this time' : ''}: all ${expected.length} found.`
              : everyMove ? foundText(expected, picked)
              : `${missed ? `Missed ${missed}` : ''}${missed && wrong ? ', ' : ''}${wrong ? `${wrong} wrong` : ''} (green right, amber missed, red wrong).`}
          </p>
          {first === false && result && <p className="hint">Your first try is the one that counts.</p>}
          {everyMove && <LegalMovesWhy pos={pos} picked={picked} focus={focus} />}
          <div className="row">
            {!result && <button onClick={retry}>Retry</button>}
            <button className="primary" onClick={() => onDone(first ?? result)}>Next</button>
          </div>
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
export function PuzzleItem({ puzzle, header, onDone, onMastered, vision }: ItemProps & { puzzle: Puzzle; onMastered?: (unit: string) => void; vision?: VisionFocus[] }) {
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
  const [first, setFirst] = useState<boolean | null>(null); // the first try: recorded, and the one that counts
  const [engine, setEngine] = useState<Analysis | null>(null);
  const [engineLoading, setEngineLoading] = useState(false);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [why, setWhy] = useState<{ rec: number | null; lines: string[] } | null>(null);
  const [explaining, setExplaining] = useState(false);
  // "Click every legal move": after checking, the square explained, its line drawn.
  const everyMove = findsEveryMove(puzzle);
  const [focus, setFocus] = useState<number | null>(null);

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
    if (everyMove) setFocus(ok ? null : firstFocus(pos, picked));
    if (!ok && ((isMove && /^[a-h][1-8]$/.test(answer)) || puzzle.task === 'c-square')) void explain(answer);
    if (first !== null) return; // a retry: practice only
    setFirst(ok);
    postAttempt(puzzle.id, ok, performance.now() - start, answer, puzzle.reviewOf).then((r) => {
      if (r.mastered) {
        setMastered(r.mastered);
        onMastered?.(r.mastered);
      }
    }).catch(() => {});
  };
  const onSquare = (sq: number) => {
    if (correct !== null) { if (everyMove) setFocus(sq); return; }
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
  // When any empty square can be clicked, finding the legal moves is the exercise: the board mustn't mark them
  // (its hover disc shows only on legal squares) until you've answered.
  const hideLegal = targets === 'empty' && correct === null;
  const answerText = puzzle.answer.includes('pass') ? 'pass' : puzzle.answer.join(input === 'set' ? ' ' : ' or ');

  return (
    <TrainFrame header={header} board={
      <Board position={pos} legal={hideLegal ? [] : candidates ?? legal} marks={marksFrom(engine)} showLegalDots={candidates !== null} lastMove={null}
        footerLeft={`${side} to move`} footerRight={puzzle.ref === 'Practice' ? '' : puzzle.ref} onPlay={onSquare}
        clickable={correct !== null ? (everyMove ? clickableFor(pos, 'empty') : []) : input === 'choice' ? [] : clickableFor(pos, targets)}
        selection={sel} ghost={puzzle.ghost ? { sq: parseSquare(puzzle.ghost), player: pos.toMove } : undefined}
        lines={correct !== null && everyMove ? whyLines(pos, focus) : undefined} />
    }>
      <p className="status"><SideDisc player={pos.toMove} />{puzzle.prompt}</p>
      {everyMove && correct === null && <VisionFocusNote focus={vision} />}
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
            {correct ? (first === false ? 'Right this time.' : 'Right.') : everyMove ? foundText(expected, picked) : input === 'set' ? 'Not quite: green right, amber missed, red wrong.' : `Not quite: you chose ${given || 'nothing'}. The answer: ${answerText}.`}
          </p>
          {first === false && correct && <p className="hint">Your first try is the one that counts.</p>}
          {everyMove && <LegalMovesWhy pos={pos} picked={picked} focus={focus} />}
          {!correct && <Why why={why} pending={explaining} />}
          {puzzle.note && <p className={why ? 'hint' : 'note-box'}>{puzzle.note}</p>}
          {mastered && <p className="mastered">Unit mastered: {mastered}. The next unit opens in your next session.</p>}
          <div className="row">
            {isMove && !engine && <button onClick={showEngine} disabled={engineLoading}>{engineLoading ? 'Thinking…' : 'Show the engine’s view'}</button>}
            {!correct && <button onClick={() => { setPicked([]); setGiven(null); setCorrect(null); setWhy(null); setFocus(null); }}>Retry</button>}
            <button className="primary" onClick={() => onDone(first ?? correct)}>Next</button>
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

export const IDEA_NAMES: Record<string, string> = {
  corners: 'corners', pqm: 'a perfectly quiet move', wipeouts: 'wipeouts', mobility: 'mobility (leave them the fewest moves)',
  quiet: 'quiet moves', 'x-squares': 'X-squares', 'c-squares': 'C-squares', 'threat-check': 'what your move gives them',
  regions: 'parity (odd regions)', edges: 'edge structure',
};

/** What kind of mistake it was (docs/plans/11-spike-b3-tracer.md), in a sentence. */
export function KindNote({ trace }: { trace: NonNullable<PositionAnswer['trace']> }) {
  if (trace.kind === 'idea') {
    return (
      <p className="kind"><strong>Idea: {IDEA_NAMES[trace.idea ?? ''] ?? trace.idea}.</strong>{' '}
        {trace.reliable ? 'It points straight at the move.' : 'It narrows the choice; which of its moves is right is judgment.'}</p>
    );
  }
  return trace.kind === 'judgment'
    ? <p className="kind"><strong>Judgment.</strong> This shows without reading ahead: the counts below compare the two moves as they stand.</p>
    : <p className="kind"><strong>Reading.</strong> The loss shows a few moves on: compare what each move leaves you after their best reply, then play it out.</p>;
}

/** After an opening position (B7): the repertoire move, if it's in yours, and what players rated 2100+ chose. */
function OpeningNote({ opening, chosen }: { opening: { position: OpeningPosition; repertoire: number }; chosen: string }) {
  const { position: p, repertoire } = opening;
  const total = Object.values(p.choices).reduce((t, n) => t + n, 0);
  const top = Object.entries(p.choices).slice(0, 3).map(([m, n]) => `${m} ${Math.round((100 * n) / total)}%`);
  const mine = p.repertoire && p.rank <= repertoire;
  // As the server decides: a repertoire miss comes back for review only when it's more than a disc off the move.
  const best = Math.max(...Object.values(p.values));
  const loss = best - (p.values[chosen] ?? best);
  return (
    <>
      {mine && (chosen === p.repertoire ? <p className="good">Your repertoire move here: {p.repertoire}. You knew it.</p>
        : loss <= 1 ? <p>{chosen} is about as good. Your repertoire plays {p.repertoire} here, which keeps you in positions you’ve learned.</p>
        : <p className="bad">Your repertoire move here: {p.repertoire}. Learn it: this position comes back for review.</p>)}
      {total > 0 && <p className="hint">Players rated 2100+ chose {top.join(', ')} ({total} game{total === 1 ? '' : 's'}). {mine ? `It’s one of the ${repertoire} commonest positions, which your repertoire covers at your stage.` : ''}</p>}
    </>
  );
}

/**
 * An endgame played out after its first move: the button to start, the moves so far (yours that dropped discs
 * marked), what a dropped move should have been, and how it finished against perfect play from the start.
 */
function PlayOnNote({ playOn, first, side, perfect }: { playOn: ReturnType<typeof usePlayOn>; first: number; side: string; perfect: number }) {
  const other = side === 'Black' ? 'White' : 'Black';
  if (!playOn.active) {
    return (
      <>
        <div className="row"><button className="primary" onClick={playOn.begin}>Play it to the end</button></div>
        <p className="hint">Their moves are the engine’s best; each of yours is checked as you play it. It counts as solved only with a perfect finish.</p>
      </>
    );
  }
  const lastMine = [...playOn.log].reverse().find((m) => m.mine && m.sq !== null);
  return (
    <div className="play-on">
      <p className="line-moves">
        <span>You {squareName(first)}</span>
        {playOn.log.map((m, i) => (
          <span key={i} className={m.mine && m.loss > 0 ? 'dropped' : ''}>
            {m.mine ? 'You' : other} {m.sq === null ? 'pass' : squareName(m.sq)}{m.mine && m.loss > 0 ? ` (−${m.loss})` : ''}
          </span>
        ))}
      </p>
      {lastMine && lastMine.loss > 0 && lastMine.best !== null && (
        <p className="bad">{squareName(lastMine.sq!)} drops {discWord(lastMine.loss)}: {squareName(lastMine.best)} was perfect.</p>
      )}
      {playOn.failed ? <p className="bad">The engine couldn’t solve this position, so the finish isn’t checked.</p>
        : playOn.over && playOn.final ? (
          <p className={playOn.lost === 0 && playOn.final[0] === perfect ? 'good' : 'bad'}>
            You finished {playOn.final[0]}–{playOn.final[1]}.
            {playOn.lost === 0 ? ' Every move of the finish was perfect.' : ` Your moves in the finish dropped ${discWord(playOn.lost)}.`}
            {playOn.final[0] !== perfect ? ` Perfect play from the start: ${perfect}–${64 - perfect}.` : ''}
          </p>
        ) : <p className="status">{playOn.myTurn ? 'Your move.' : `${other} replies…`}</p>}
    </div>
  );
}

const SOFT_CLOCK = 'soft-clock';
/** About a minute a move: a tournament's 30 minutes for a game's 30 moves. It only shows the time; it never stops you. */
function SoftClock({ start }: { start: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => { const t = setInterval(() => setNow(performance.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.floor((now - start) / 1000);
  return <span className={`soft-clock${s > 60 ? ' late' : ''}`}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')} of about 1:00</span>;
}

/**
 * Guess the move: a middlegame position from a tournament game. You pick the move you'd play and the reply you
 * expect; then every move's value shows, with their best reply, what kind of mistake it was (idea, judgment or
 * reading), why the best move is better, and the line that shows a loss. Only the first try at a position counts.
 */
export function JudgmentItem({ position, header, onDone, onLoss, intro, lens, endgame, opening }: ItemProps & { position: JudgmentPosition; onLoss: (loss: number) => void; intro?: boolean; lens?: LensItem; endgame?: boolean; opening?: { position: OpeningPosition; repertoire: number } }) {
  const pos = useMemo(() => fromEngineBoard(position.board), [position.board]);
  const legal = useMemo(() => legalMoves(pos), [pos]);
  const values = useMemo(() => new Map(Object.entries(position.values).map(([m, v]) => [parseSquare(m), v])), [position]);
  const best = Math.max(...values.values());
  const [chosen, setChosen] = useState<number | null>(null);
  const [step, setStep] = useState<'move' | 'reply' | 'count' | 'done'>('move');
  const [took, setTook] = useState(0);
  // Endgames: the reply you expected, kept while you count; your count of your final discs (null: skipped).
  const [expected, setExpected] = useState<number | null>(null);
  const [countText, setCountText] = useState('');
  const [counted, setCounted] = useState<number | null>(null);
  const [answer, setAnswer] = useState<PositionAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [line, setLine] = useState<{ moves: (number | null)[]; at: number } | null>(null);
  const [lineBusy, setLineBusy] = useState(false);
  const [start] = useState(() => performance.now());
  const [clockOn, setClockOn] = useState(() => localStorage.getItem(SOFT_CLOCK) === '1');
  const side = pos.toMove === BLACK ? 'Black' : 'White';
  const other = side === 'Black' ? 'White' : 'Black';
  const after = useMemo(() => (chosen === null ? null : play(pos, chosen)), [pos, chosen]);
  const theirs = useMemo(() => (after ? legalMoves(after) : []), [after]);
  // An endgame is played out to the end after its first move, against perfect play.
  const playOn = usePlayOn(endgame && step === 'done' ? after : null, pos.toMove);

  const submit = (move: number, reply: number | null, ms: number) => {
    setStep('done');
    postJudgment(position.board, squareName(move), ms, reply === null ? null : squareName(reply), { lens: lens?.lens, labelled: lens?.labelled, endgame, opening: !!opening }).then(setAnswer, () => setFailed(true));
  };
  // An endgame asks for the count before its values show.
  const next = (move: number, reply: number | null, ms: number) => {
    if (endgame) { setExpected(reply); setStep('count'); } else submit(move, reply, ms);
  };
  const pick = (sq: number) => {
    if (step === 'move') {
      const ms = performance.now() - start;
      setChosen(sq);
      setTook(ms);
      if (legalMoves(play(pos, sq)).length) setStep('reply');
      else next(sq, null, ms); // they must pass: nothing to expect
    } else if (step === 'reply' && chosen !== null) next(chosen, sq, took);
  };
  const countValue = /^\d{1,2}$/.test(countText.trim()) && Number(countText) <= 64 ? Number(countText) : null;
  const playItOut = () => {
    if (chosen === null) return;
    setLineBusy(true);
    getLine(position.board, squareName(chosen), endgame ? count(pos.cells).empty : undefined)
      .then((r) => setLine({ moves: r.line.map((m) => (m === 'pass' ? null : parseSquare(m))), at: 1 }), () => {})
      .finally(() => setLineBusy(false));
  };

  const done = step === 'done' && chosen !== null;
  const loss = done ? best - (values.get(chosen) ?? best) : null;
  const rec = recommended(legal.filter((m) => values.get(m) === best), values);
  // The explainer's reasons in words (the verdict above already gives the engine's numbers), then the side-by-side.
  const reasons = done && loss! > 0 ? compareMoves(pos, chosen, rec).slice(0, 2) : [];
  const said = new Set(reasons.flatMap((r) => (r.unit ? [r.unit] : [])));
  const edges = done ? edgeComparison(pos, chosen, rec) : null;
  // A lens position: did the idea decide it, or was it a decoy? Right means judging that, not only the discs.
  const reveal = done && lens ? lensReveal(lensById(lens.lens)?.title ?? lens.lens, lens, squareName(chosen)) : null;

  // Endgames: your final discs with perfect play, and whether the whole item is solved (a perfect first move, the right
  // count, and a perfect finish when there's one to play).
  const perfectMine = 32 + best / 2;
  const countRight = counted !== null && counted === perfectMine;
  const finishToPlay = !!after && !isGameOver(after);
  const solved = loss === 0 && countRight && (!finishToPlay || (playOn.over && playOn.lost === 0));

  // The board: the position; after your move while you pick their reply; a step along the line; or the ending played out.
  let shown = pos, lastMove: number | null = null, clickable: number[] = [], shownLegal = legal;
  if (step === 'move') clickable = legal;
  else if (step === 'reply' && after) { shown = after; lastMove = chosen; clickable = theirs; shownLegal = theirs; }
  else if (playOn.active && playOn.pos) {
    shown = playOn.pos; clickable = playOn.clickable; shownLegal = playOn.clickable;
    lastMove = [...playOn.log].reverse().find((m) => m.sq !== null)?.sq ?? chosen;
  } else if (line && after) {
    shown = after; lastMove = chosen; shownLegal = [];
    for (const m of line.moves.slice(0, line.at)) {
      if (m === null) shown = pass(shown);
      else { shown = play(shown, m); lastMove = m; }
    }
  }
  const marks: SquareMark[] = done && !line && !playOn.active ? legal.map((sq) => ({ sq, text: fmt(values.get(sq) ?? 0), best: values.get(sq) === best, provisional: false })) : [];
  const toMove = shown.toMove === BLACK ? 'Black' : 'White';
  return (
    <TrainFrame header={header} board={
      <Board position={shown} legal={shownLegal} marks={marks} showLegalDots={false} lastMove={lastMove}
        footerLeft={`${count(shown.cells).empty} empty`} footerRight={isGameOver(shown) ? 'Game over' : `${toMove} to move`}
        onPlay={playOn.active ? playOn.pick : pick} clickable={clickable}
        selection={!done || line || playOn.active ? undefined : { picked: [chosen], correct: loss === 0 ? [chosen] : [], wrong: loss! > 2 || (endgame && loss! > 0) ? [chosen] : [] }} />
    }>
      {step === 'move' && (
        <>
          <p className="status">{endgame ? `${side} to move: find the best move. Count it out before you click.` : `${side} to move: what would you play?`}</p>
          {lens && (lens.labelled
            ? <p className="hint">Theme: <strong>{lensById(lens.lens)?.title ?? lens.lens}</strong>{(lensById(lens.lens)?.title ?? '').endsWith('?') ? '' : '.'} Find the move where this idea decides.</p>
            : <p className="hint">Lens practice: an idea you know decides this position, or misleads in it. Judge which.</p>)}
          {intro && opening && (
            <p className="note-box">
              Openings: positions from the first 8 moves of tournament games. The commonest make up your repertoire, which
              grows with your level: learn their moves by heart, and a missed one comes back for review. Elsewhere, judge as
              in guess the move. Your first tries give your opening level.
            </p>
          )}
          {intro && endgame && (
            <p className="note-box">
              Endgames from tournament games, valued exactly. Try one of your moves in your head, then their best reply, and
              so on to the end; count the discs and compare with your other moves. Then say the reply you expect, and the
              final score you counted. Last, play it to the end against perfect play. It counts as solved when the move,
              the count and the finish are all perfect.
            </p>
          )}
          {intro && !endgame && !opening && (
            <p className="note-box">
              Guess the move: positions from tournament games. There’s no rule to apply: pick the move you’d play and the
              reply you expect, then see what every move is worth, how they would answer, and why the best one is better.
              This is how judgment and reading grow, and your first answers measure your middlegame against tournament
              players. Take your time.
            </p>
          )}
          <p className="hint clock-toggle">
            <label><input type="checkbox" checked={clockOn} onChange={(e) => { setClockOn(e.target.checked); localStorage.setItem(SOFT_CLOCK, e.target.checked ? '1' : '0'); }} /> Tournament-pace clock</label>
            {clockOn && <SoftClock start={start} />}
          </p>
        </>
      )}
      {step === 'reply' && chosen !== null && (
        <>
          <p className="status">You play {squareName(chosen)}. What do you expect {other} to reply?</p>
          {/* No skipping: naming their reply before you commit is the habit this trains (docs/plans/12-coach-review.md). */}
          <p className="hint">Click their move. Seeing their answer before you play is half of a good move. If it changes your mind, change your move.</p>
          <div className="row">
            <button onClick={() => { setChosen(null); setStep('move'); }}>Change my move</button>
          </div>
        </>
      )}
      {step === 'count' && chosen !== null && (
        <>
          <p className="status">You play {squareName(chosen)}. Now count it: with perfect play from both sides, how many discs does {side} finish with?</p>
          <form className="row count-row" onSubmit={(e) => { e.preventDefault(); if (countValue !== null) { setCounted(countValue); submit(chosen, expected, took); } }}>
            <input type="number" min={0} max={64} inputMode="numeric" autoFocus aria-label={`${side}’s discs at the end`}
              value={countText} onChange={(e) => setCountText(e.target.value)} />
            <span className="count-other">– {countValue === null ? '?' : 64 - countValue}</span>
            <button className="primary" type="submit" disabled={countValue === null}>Check</button>
            <button type="button" onClick={() => { setCounted(null); submit(chosen, expected, took); }}>Skip</button>
          </form>
          <p className="hint">Count the line where both sides play their best from this position, not only after your move. Empty squares at the end go to the winner, as in tournaments.</p>
        </>
      )}
      {done && loss !== null && (
        <>
          <p className={loss === 0 || (loss <= 2 && !endgame) ? 'good' : 'bad'}>
            {loss === 0 ? `${squareName(chosen)}: the best move.`
              : loss <= 2 ? `Close: ${squareName(chosen)} is ${discWord(loss)} worse than ${squareName(rec)}.`
              : `${squareName(chosen)} loses ${discWord(loss)} against ${squareName(rec)}.`}
          </p>
          {reveal && <p className={reveal.good ? 'good' : 'bad'}>{reveal.text}</p>}
          {endgame && (counted === null
            ? <p>With perfect play {side} finishes {perfectMine}–{64 - perfectMine}.</p>
            : <p className={countRight ? 'good' : 'bad'}>Your count: {counted}–{64 - counted}.{countRight ? ' Right.' : ` With perfect play ${side} finishes ${perfectMine}–${64 - perfectMine}.`}</p>)}
          {opening && <OpeningNote opening={opening} chosen={squareName(chosen)} />}
          {answer ? (
            <p className="reply-note">
              {answer.reply.pass ? `After ${squareName(chosen)}, ${other} has to pass.`
                : answer.reply.best ? `${other}’s best reply to ${squareName(chosen)}: ${answer.reply.best}.` : null}
              {answer.reply.expected && (answer.reply.predicted ? ' You saw it coming.' : ` You expected ${answer.reply.expected}.`)}
            </p>
          ) : !failed && <p className="hint">Finding their best reply…</p>}
          {answer?.trace && <KindNote trace={answer.trace} />}
          {(reasons.length > 0 || answer?.compare) && (
            <div className="why">
              <p className="why-title">Why {squareName(rec)}</p>
              {reasons.map((r) => <p key={r.text}>{r.text}</p>)}
              {answer?.compare && <MoveCompare compare={answer.compare} said={said} />}
            </div>
          )}
          {answer?.card && !opening && <p className="hint">This position comes back for review.</p>}
          {endgame && finishToPlay && <PlayOnNote playOn={playOn} first={chosen} side={side} perfect={perfectMine} />}
          {!endgame && loss > 2 && !line && <div className="row"><button onClick={playItOut} disabled={lineBusy}>{lineBusy ? 'Working it out…' : 'Play it out'}</button></div>}
          {line && (
            <>
              <p className="line-moves">
                <span>You {squareName(chosen)}</span>
                {line.moves.map((m, i) => (
                  <span key={i} className={i < line.at ? '' : 'ahead'}>{i % 2 === 0 ? other : 'You'} {m === null ? 'pass' : squareName(m)}</span>
                ))}
              </p>
              <div className="row">
                <button onClick={() => setLine({ ...line, at: line.at - 1 })} disabled={line.at === 0}>Back</button>
                <button onClick={() => setLine({ ...line, at: line.at + 1 })} disabled={line.at === line.moves.length}>Forward</button>
                <button onClick={() => setLine(null)}>Show the values</button>
              </div>
            </>
          )}
          {edges && edges.moves.length > 0 && (
            <div className="edge-note">
              <p className="why-title">Edges</p>
              {edges.moves.map((m) => <EdgeRow key={m.sq} sq={m.sq} change={m.change} mover={pos.toMove} />)}
              {/* Typical edge values only when they clearly back the best move: smaller differences are noise to a player. */}
              {edges.text && edges.favours !== null && edges.favours >= 2 && <p>{edges.text}</p>}
            </div>
          )}
          {!playOn.active && <p className="hint">{endgame ? `The numbers are the final disc difference for ${side} after each move, with perfect play from both sides.`
            : `The numbers are the engine’s estimate of the final disc difference for ${side} after each move, with best play from both sides.`}</p>}
          <div className="row"><button className="primary" onClick={() => { onLoss(loss); onDone(reveal ? reveal.good : endgame ? solved : opening ? loss <= 1 || squareName(chosen) === opening.position.repertoire : loss <= 2); }}>Next</button></div>
        </>
      )}
    </TrainFrame>
  );
}
