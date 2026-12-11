import { useEffect, useState } from 'react';
import { BLACK, finalScore, isGameOver, legalMoves, pass, play, type Player, type Position } from '../../core/board.ts';
import { parseSquare, toEngineBoard } from '../../core/notation.ts';
import { analyze } from '../api.ts';

/**
 * A move of the played-out ending: `sq` null for a pass; for yours, `loss` is what it cost and `best` a perfect move
 * (for theirs, 0 and null).
 */
export interface PlayOnMove { sq: number | null; mine: boolean; loss: number; best: number | null }

/** Exact from here: the endgame pool's positions have at most 14 empty squares. */
const EXACT = 60;
/** A short pause before their reply, so you see your move land first. */
const REPLY_MS = 450;

/**
 * Playing an endgame out to the end against perfect play (Rose ch13: count it, then play it). Their moves are the
 * engine's best; each of yours is checked exactly as you play it. `start` is the position after your first move;
 * nothing happens until `begin`.
 */
export function usePlayOn(start: Position | null, me: Player) {
  const [pos, setPos] = useState<Position | null>(null);
  const [log, setLog] = useState<PlayOnMove[]>([]);
  const [values, setValues] = useState<Map<number, number> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!pos || isGameOver(pos)) return;
    if (!legalMoves(pos).length) {
      setLog((l) => [...l, { sq: null, mine: pos.toMove === me, loss: 0, best: null }]);
      setPos(pass(pos));
      return;
    }
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setValues(null);
    analyze(toEngineBoard(pos), EXACT, 'play-on').then((a) => {
      if (!live) return;
      if (!a?.moves.length) { setFailed(true); return; }
      if (pos.toMove === me) { setValues(new Map(a.moves.map((m) => [parseSquare(m.move), m.value]))); return; }
      const reply = parseSquare(a.moves[0]!.move); // best first
      timer = setTimeout(() => {
        if (!live) return;
        setLog((l) => [...l, { sq: reply, mine: false, loss: 0, best: null }]);
        setPos(play(pos, reply));
      }, REPLY_MS);
    }, () => { if (live) setFailed(true); });
    return () => { live = false; clearTimeout(timer); };
  }, [pos, me]);

  const myTurn = pos !== null && !isGameOver(pos) && pos.toMove === me && values !== null;
  const pick = (sq: number) => {
    if (!myTurn || !pos || !values?.has(sq)) return;
    const top = Math.max(...values.values());
    const best = [...values].find(([, v]) => v === top)![0];
    setLog((l) => [...l, { sq, mine: true, loss: top - values.get(sq)!, best }]);
    setPos(play(pos, sq));
  };
  const over = pos !== null && isGameOver(pos);
  const score = over ? finalScore(pos.cells) : null;
  return {
    active: pos !== null,
    begin: () => { if (start && !pos) setPos(start); },
    pos,
    log,
    clickable: myTurn ? legalMoves(pos!) : [],
    myTurn,
    pick,
    over,
    failed,
    /** Discs your moves dropped along the way. */
    lost: log.reduce((t, m) => t + m.loss, 0),
    /** The final score, yours first. */
    final: score ? (me === BLACK ? [score.black, score.white] : [score.white, score.black]) as [number, number] : null,
  };
}
