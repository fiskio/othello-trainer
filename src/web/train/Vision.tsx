import { BLACK, legalMoves, type Player, type Position } from '../../core/board.ts';
import { answerNote, squareWhy, type VisionFocus } from '../../core/vision.ts';

/** Whose move it is, as a disc beside the question: the words alone were easy to miss. */
export function SideDisc({ player }: { player: Player }) {
  return <span className={`side-disc ${player === BLACK ? 'black' : 'white'}`} aria-hidden="true" />;
}

/** The board's lines for the square in focus: what it flips, for you or (if only theirs) for the other side. */
export function whyLines(pos: Position, sq: number | null) {
  if (sq === null || pos.cells[sq] !== 0) return [];
  const w = squareWhy(pos, sq);
  return w.lines.map((l) => ({ from: sq, to: l.anchor, flips: l.flips, theirs: w.status === 'theirs' }));
}

/** The square to explain first after a wrong answer: the other side's move you gave, else a move you missed. */
export function firstFocus(pos: Position, picked: number[]): number | null {
  const legal = legalMoves(pos);
  const wrong = picked.filter((s) => !legal.includes(s));
  const theirs = wrong.find((s) => squareWhy(pos, s).status === 'theirs');
  return theirs ?? legal.find((s) => !picked.includes(s)) ?? wrong[0] ?? null;
}

/**
 * After "click every legal move": the pattern in this answer, and why the square in focus is or isn't a move, with
 * its line drawn on the board. Clicking any empty square explains that one.
 */
export function LegalMovesWhy({ pos, picked, focus }: { pos: Position; picked: number[]; focus: number | null }) {
  const notes = answerNote(pos, picked);
  const why = focus !== null && pos.cells[focus] === 0 ? squareWhy(pos, focus) : null;
  return (
    <div className="vision-why">
      {notes.map((n) => <p key={n}>{n}</p>)}
      {why && <p className="why-square">{why.text}</p>}
      <p className="hint">Click any empty square to see why it is or isn’t a move.</p>
    </div>
  );
}

/** What your last answers show to work on, before you answer: a coach's one line. */
export function VisionFocusNote({ focus }: { focus: VisionFocus[] | undefined }) {
  if (!focus?.length) return null;
  return (
    <div className="focus-note">
      {focus.map((f) => <p key={f.kind}><strong>{f.kind === 'diagonals' ? 'Work on diagonals.' : 'Work on whose turn it is.'}</strong> {f.text}</p>)}
    </div>
  );
}
