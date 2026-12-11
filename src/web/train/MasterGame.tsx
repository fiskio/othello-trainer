import { useMemo, useState, type ReactNode } from 'react';
import { BLACK, initialPosition, isLegal, legalMoves, pass, play, type Position } from '../../core/board.ts';
import { parseSquare, squareName } from '../../core/notation.ts';
import { postMaster, type MasterAnswer, type MasterSegment } from '../api.ts';
import { Board, type SquareMark } from '../Board.tsx';
import { openingBook } from '../openingBook.ts';
import { TrainFrame } from './items.tsx';
import { MoveCompare } from './Compare.tsx';

const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);
const discWord = (n: number) => `${n} disc${n === 1 ? '' : 's'}`;
/** WTHOR writes surname first. */
const surname = (name: string) => name.split(' ')[0] ?? name;

/** The positions of a transcript (passes left out), each before its move, with a pass applied when it's due. */
function replay(moves: string): Position[] {
  const out: Position[] = [];
  let p = initialPosition();
  for (let i = 0; i < moves.length; i += 2) {
    const m = parseSquare(moves.slice(i, i + 2));
    if (!isLegal(p, m)) p = pass(p);
    out.push(p);
    p = play(p, m);
  }
  out.push(p);
  return out;
}

/**
 * A round of a master game (src/server/masters.ts): the game replays on the board up to each of the winner's moves,
 * you guess it, and then see what the master played, every move's value, and your move against theirs side by side.
 */
export function MasterGameItem({ segment, header, onDone }: { segment: MasterSegment; header: ReactNode; onDone: (summary: string) => void }) {
  const { game, from, count } = segment;
  const positions = useMemo(() => replay(game.moves), [game.moves]);
  const youBlack = game.side === 'black';
  const master = surname(game.players[youBlack ? 0 : 1]);
  const opponent = surname(game.players[youBlack ? 1 : 0]);
  const [idx, setIdx] = useState(from);
  const [picked, setPicked] = useState<number | null>(null);
  const [answer, setAnswer] = useState<MasterAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [record, setRecord] = useState(segment.record);
  const [round, setRound] = useState({ matched: 0, guessed: 0 });
  const last = from + count;
  const done = idx >= last;
  const guess = game.guesses[Math.min(idx, game.guesses.length - 1)]!;
  // At the end of the round: after the master's last move guessed (the final position once the game is over).
  const pos = done ? (last >= game.guesses.length ? positions.at(-1)! : positions[game.guesses[last - 1]!.ply + 1]!) : positions[guess.ply]!;
  const name = openingBook.nameAlong(positions, Math.min(guess.ply, positions.length - 1));
  // The moves played since your last guess: the master's, then the opponent's and any forced ones.
  const prevPly = idx > 0 ? game.guesses[idx - 1]!.ply : null;
  const since = prevPly === null || done ? [] : Array.from({ length: guess.ply - prevPly }, (_, k) => prevPly + k)
    .map((ply) => `${(positions[ply]!.toMove === BLACK) === youBlack ? master : opponent} ${game.moves.slice(ply * 2, ply * 2 + 2)}`);

  const pick = (sq: number) => {
    if (picked !== null || done) return;
    setPicked(sq);
    postMaster(game.key, idx, squareName(sq)).then((a) => {
      setAnswer(a); setRecord(a.record);
      setRound((r) => ({ matched: r.matched + (a.master === squareName(sq) ? 1 : 0), guessed: r.guessed + 1 }));
    }, () => setFailed(true));
  };
  const next = () => {
    setPicked(null); setAnswer(null); setFailed(false);
    setIdx(idx + 1);
  };

  const legal = legalMoves(pos);
  const values = new Map(Object.entries(guess.values).map(([m, v]) => [parseSquare(m), v]));
  const top = Math.max(...values.values());
  const marks: SquareMark[] = answer ? legal.map((sq) => ({ sq, text: fmt(values.get(sq) ?? 0), best: values.get(sq) === top, provisional: false })) : [];
  const masterSq = answer ? parseSquare(answer.master) : null;
  const finished = done && last >= game.guesses.length;
  const perMove = (x: number) => (record.guessed ? Math.round((10 * x) / record.guessed) / 10 : 0);

  return (
    <TrainFrame header={header} board={
      <Board position={pos} legal={done ? [] : legal} marks={marks} showLegalDots={false}
        lastMove={guess.ply > 0 && !answer ? parseSquare(game.moves.slice((guess.ply - 1) * 2, guess.ply * 2)) : null}
        footerLeft={name ?? `Move ${guess.ply + 1}`} footerRight={`${game.players[0]} – ${game.players[1]}`}
        onPlay={pick} clickable={picked === null && !done ? legal : []}
        selection={answer && picked !== null ? { picked: [picked], correct: [masterSq!], wrong: picked !== masterSq && answer.loss > 2 ? [picked] : [] } : undefined} />
    }>
      <p className="status">
        {game.players[0]} ({game.ratings[0]}) – {game.players[1]} ({game.ratings[1]}), {game.year}. You guess {master}’s moves as {youBlack ? 'Black' : 'White'}.
      </p>
      {idx === 0 && !answer && (
        <p className="note-box">
          Master games: a whole tournament game between two players rated 2300+, a few moves each time you keep going.
          Guess each of the winner’s moves before you see it, the way Rose recommends studying expert games; then compare.
          The aim isn’t to match every move, but to see what they look at that you don’t.
        </p>
      )}
      {since.length > 0 && !answer && <p className="hint">Since your last guess: {since.join(', ')}.</p>}
      {!done && picked === null && <p>Move {guess.ply + 1}: what would {master} play?</p>}
      {picked !== null && !answer && !failed && <p className="hint">Comparing with {master}’s move…</p>}
      {failed && <><p className="bad">That guess couldn’t be checked.</p><div className="row"><button className="primary" onClick={next}>Next</button></div></>}
      {answer && picked !== null && (
        <>
          <p className={picked === masterSq ? 'good' : answer.loss <= 2 ? '' : 'bad'}>
            {picked === masterSq
              ? `Same as ${master}: ${answer.master}.${answer.masterLoss > 0 ? ` The engine prefers ${answer.best.join(' or ')}, by ${discWord(answer.masterLoss)}.` : ''}`
              : `${master} played ${answer.master}${answer.masterLoss === 0 ? ', the engine’s best too' : `, ${discWord(answer.masterLoss)} off the engine’s best (${answer.best.join(' or ')})`}. `
                + (answer.loss <= answer.masterLoss ? `Your ${squareName(picked)} is ${answer.loss < answer.masterLoss ? 'better, by the engine' : 'as good, by the engine'}.` : `Your ${squareName(picked)} loses ${discWord(answer.loss)}.`)}
          </p>
          {answer.compare && (
            <div className="why">
              <p className="why-title">{squareName(picked)} against {answer.master}</p>
              <MoveCompare compare={answer.compare} labels={['yours', master]} />
            </div>
          )}
          <p className="hint">The numbers are the engine’s estimate of the final disc difference after each move, for {youBlack ? 'Black' : 'White'}.</p>
          <div className="row"><button className="primary" onClick={next}>{idx + 1 >= last ? 'Finish' : 'Next move'}</button></div>
        </>
      )}
      {done && (
        <>
          <p>
            {finished ? `Game over: ${game.players[0]} ${game.score[0]}–${game.score[1]} ${game.players[1]}.` : `${game.guesses.length - last} more of ${master}’s moves next time you keep going.`}
          </p>
          <p>
            In this game so far you matched {master} {record.matched} time{record.matched === 1 ? '' : 's'} in {record.guessed}. Your guesses lost {perMove(record.lost)} discs a move; {master}’s moves {perMove(record.masterLost)}.
          </p>
          <div className="row"><button className="primary" onClick={() => onDone(`${game.players[0]} – ${game.players[1]}: matched ${round.matched} of ${round.guessed} · your guesses ${perMove(record.lost)} discs a move, ${master}’s ${perMove(record.masterLost)} (this game so far)`)}>Next</button></div>
        </>
      )}
    </TrainFrame>
  );
}
