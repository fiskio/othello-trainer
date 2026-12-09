import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BLACK, WHITE, count, finalScore, isGameOver, legalMoves, mustPass, pass, type Player, type Position } from '../../core/board.ts';
import { parseSquare, parseTranscript, squareName, toEngineBoard } from '../../core/notation.ts';
import { coachBot, coachCheck, coachGame, coachReview, getCoachState, type CoachState, type GameReview, type Judgement } from '../api.ts';
import { Board } from '../Board.tsx';
import { GameTrend } from '../GameTrend.tsx';
import { WHEELS, WHEEL_UNTIL, preview, type Wheel } from '../../core/wheels.ts';
import { unitById } from '../../core/curriculum.ts';

/** What the coach said about one of your moves. */
interface Note {
  ply: number;
  verdict: 'hit' | 'miss';
  title: string;
  text: string;
  /** After a miss: found on the second try, played after being shown, or kept. */
  then?: 'found' | 'shown' | 'kept';
}

/** The game in progress (kept across reloads) or just finished. */
interface Saved {
  id: string;
  color: 'black' | 'white';
  moves: string; // transcript, e.g. "f5d6c3"
  lastSetupPly: number;
  setups: string[]; // units the bot set up a test for
  notes: Note[];
  result?: { mine: number; theirs: number; strength: number; previous: number; date?: string }; // date: UTC day finished
  review?: GameReview;
}

/** A miss waiting for your second try. */
interface Pending {
  sq: number;
  first: Judgement;
  second?: Judgement;
  revealed: boolean;
}

const KEY = 'othello-trainer.coach-game';
function load(): Saved | null {
  try {
    const s = localStorage.getItem(KEY);
    return s ? (JSON.parse(s) as Saved) : null;
  } catch {
    return null;
  }
}
function store(g: Saved | null) {
  try {
    if (g) localStorage.setItem(KEY, JSON.stringify(g));
    else localStorage.removeItem(KEY);
  } catch {
    // An unfinished game just won't survive a reload.
  }
}

/** Training wheels you switched on or off yourself; unset ones follow the coach's default. */
const WHEELS_KEY = 'othello-trainer.wheels';
function loadWheels(): Partial<Record<Wheel, boolean>> {
  try {
    return JSON.parse(localStorage.getItem(WHEELS_KEY) ?? '{}') as Partial<Record<Wheel, boolean>>;
  } catch {
    return {};
  }
}
const WHEEL_LABEL: Record<Wheel, string> = { corners: 'Corners it gives away', replies: 'Replies it leaves' };

const effective = (pos: Position) => (mustPass(pos) ? pass(pos) : pos);
const STRENGTH = ['gentle', 'relaxed', 'steady', 'firm', 'sharp'];
const moveNo = (ply: number) => ply + 1;
/** Capitalised, except a leading square name: squares are always written lowercase. */
const cap = (t: string) => (/^[a-h][1-8]\b/.test(t) ? t : t.charAt(0).toUpperCase() + t.slice(1));

/**
 * A game against the coach bot. It steers towards positions where what you've learned decides the
 * move, and stops you before a move that misses it. See docs/plans/04-coached-games.md.
 */
/** How today's game went, for the session summary. */
export interface GameOutcome {
  mine: number;
  theirs: number;
  spotted: number;
  missed: number;
  avgLoss: number | null;
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * A coached game. On its own tab it keeps the last game on screen and offers new ones; inside the
 * daily session (`session`) it plays one game (resuming an unfinished one, or counting one finished
 * today), shows the session's header, and hands back the outcome with Continue.
 */
export function CoachView({ onTrain, session }: { onTrain?: () => void; session?: { header: ReactNode; onDone: (o: GameOutcome) => void } }) {
  const [info, setInfo] = useState<CoachState | null>(null);
  const [g, setG] = useState<Saved | null>(() => {
    const saved = load();
    return session && saved?.result && saved.result.date !== today() ? null : saved;
  });
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState<'bot' | 'check' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewPly, setViewPly] = useState<number | null>(null); // a mistake shown on the board
  const [chosenWheels, setChosenWheels] = useState(loadWheels);
  const [hover, setHover] = useState<number | null>(null);
  const gameId = useRef<string | null>(null); // the game on screen, for answers that arrive late
  gameId.current = g?.id ?? null;

  useEffect(() => {
    getCoachState().then(setInfo).catch((e) => setError(String(e)));
  }, [g?.result, g?.review]);

  // A hover from the previous turn shouldn't preview a move in the new position.
  useEffect(() => setHover(null), [g?.moves]);

  const update = (next: Saved | null) => {
    setG(next);
    store(next);
  };

  const game = useMemo(() => (g ? parseTranscript(g.moves) : null), [g?.moves]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = game?.positions.at(-1) ?? null;
  const pos = last ? effective(last) : null;
  const over = last ? isGameOver(last) : false;
  const color: Player = g?.color === 'white' ? WHITE : BLACK;
  const myTurn = pos !== null && !over && pos.toMove === color;
  const plies = game?.plies.length ?? 0;
  // Plies played before `pos`, counting a pass the transcript will only add with the next move.
  const ply = plies + (last && !over && mustPass(last) ? 1 : 0);

  // The bot's turn.
  useEffect(() => {
    if (!g || !pos || over || myTurn || g.result) return;
    let cancelled = false;
    setBusy('bot');
    const started = Date.now();
    coachBot(toEngineBoard(pos), ply, g.lastSetupPly, g.setups).then((r) => {
      setTimeout(() => {
        if (cancelled) return;
        setBusy(null);
        update({ ...g, moves: g.moves + r.move, ...(r.setup ? { lastSetupPly: ply, setups: [...g.setups, r.setup] } : {}) });
      }, Math.max(0, 450 - (Date.now() - started)));
    }).catch((e) => {
      if (!cancelled) {
        setBusy(null);
        setError(`The bot couldn’t move: ${e instanceof Error ? e.message : e}`);
      }
    });
    return () => {
      cancelled = true;
      setBusy(null);
    };
  }, [g?.id, g?.moves, over, myTurn]); // eslint-disable-line react-hooks/exhaustive-deps

  // The end: record the game once.
  useEffect(() => {
    if (!g || !over || g.result || !last) return;
    const s = finalScore(last.cells);
    const mine = color === BLACK ? s.black : s.white;
    const theirs = color === BLACK ? s.white : s.black;
    coachGame({ gameId: g.id, color: g.color, moves: g.moves, mine, theirs })
      .then((r) => update({ ...g, result: { mine, theirs, ...r, date: today() } }))
      .catch((e) => setError(`Couldn’t save the game: ${e instanceof Error ? e.message : e}`));
  }, [over, g?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Then look over it: your biggest mistakes, explained.
  useEffect(() => {
    if (!g?.result || g.review) return;
    coachReview({ gameId: g.id, color: g.color, moves: g.moves })
      .then((review) => update({ ...g, review }))
      .catch((e) => setError(`Couldn’t review the game: ${e instanceof Error ? e.message : e}`));
  }, [g?.result, g?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = (c: 'black' | 'white') => {
    setPending(null);
    setBusy(null);
    setViewPly(null);
    setError(null);
    update({ id: `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, color: c, moves: '', lastSetupPly: -99, setups: [], notes: [] });
  };

  const missNote = (p: Pending, then: Note['then']): Note => ({ ply, verdict: 'miss', title: p.first.title ?? '', text: p.first.explain ?? '', then });

  const playMine = (sq: number, note?: Note) => {
    if (!g) return;
    setPending(null);
    update({ ...g, moves: g.moves + squareName(sq), notes: note ? [...g.notes, note] : g.notes });
  };

  // Training wheels: on until the unit teaching each is mastered, unless you chose otherwise.
  const wheelOn = (w: Wheel) => chosenWheels[w] ?? info?.wheels[w] ?? false;
  const shownWheels = WHEELS.filter(wheelOn);
  const toggleWheel = (w: Wheel) => {
    const next = { ...chosenWheels, [w]: !wheelOn(w) };
    setChosenWheels(next);
    try {
      localStorage.setItem(WHEELS_KEY, JSON.stringify(next));
    } catch {
      // The choice just won't be remembered.
    }
  };

  const onSquare = async (sq: number) => {
    if (!g || !pos || !myTurn || busy) return;
    if (pending?.revealed) {
      playMine(sq, missNote(pending, pending.first.answer?.includes(squareName(sq)) ? 'shown' : 'kept'));
      return;
    }
    const attempt = pending ? 2 : 1;
    setBusy('check');
    let j: Judgement = { verdict: 'none' };
    let failed: unknown = null;
    try {
      j = await coachCheck({ board: toEngineBoard(pos), move: squareName(sq), ply, gameId: g.id, attempt, wheels: shownWheels });
    } catch (e) {
      failed = e ?? 'error';
    }
    // A new game was started while the move was being checked: this answer belongs to the old one.
    if (gameId.current !== g.id) return;
    setBusy(null);
    if (failed) setError(`The coach couldn’t check that move, so it was played: ${failed instanceof Error ? failed.message : failed}`);
    if (j.verdict === 'miss') {
      setPending(pending ? { ...pending, sq, second: j, revealed: true } : { sq, first: j, revealed: false });
      return;
    }
    if (pending) playMine(sq, missNote(pending, 'found'));
    else playMine(sq, j.verdict === 'hit' ? { ply, verdict: 'hit', title: j.title ?? '', text: j.praise ?? squareName(sq) } : undefined);
  };

  if (!g && session) {
    return (
      <main className="train-message">
        {session.header}
        <h2>Today’s coached game</h2>
        <p>Play a full game against the coach bot. It steers towards positions where what you’ve learned decides the move, and stops you with a hint if you miss one. Afterwards it explains your biggest mistakes.</p>
        {info && info.active.length > 0 && <p>Testing: <strong>{info.active.map((a) => a.title).join(' · ')}</strong>.</p>}
        <p className="hint">No time limit: take the time to look before each move.</p>
        <div className="row">
          <button className="primary big" onClick={() => start('black')}>Play Black</button>
          <button className="big" onClick={() => start('white')}>Play White</button>
        </div>
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  if (!g) {
    return (
      <main className="train-message">
        <h2>Coached game</h2>
        <p>A full game against a bot that coaches you. It steers the game towards positions where what you’ve learned decides the move, and watches whether you use it. If you miss one, it stops you before the move is played and gives you a hint.</p>
        {info && (info.active.length
          ? <p>Testing now: <strong>{info.active.map((a) => a.title).join(' · ')}</strong>.</p>
          : <p>Nothing to test yet: coaching starts once you’ve read the Corners lesson and practised it a little. Until then this is a plain game.</p>)}
        {info && <p className="hint">The bot is {STRENGTH[info.strength - 1]} ({info.strength} of 5). It gets stronger when you win by more than 10, and gentler when you lose by more than 20.</p>}
        <div className="row">
          <button className="primary big" onClick={() => start('black')}>Play Black</button>
          <button className="big" onClick={() => start('white')}>Play White</button>
        </div>
        {info && info.games.length > 0 && <div className="mode-card trend-card"><GameTrend games={info.games} /></div>}
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  const viewing = viewPly !== null && game ? { pos: game.positions[viewPly]!, mistake: g.review?.mistakes.find((m) => m.ply === viewPly) } : null;
  const discs = count((viewing?.pos ?? pos ?? last)!.cells);
  const lastPly = [...(game?.plies ?? [])].reverse().find((p) => p.sq !== null);
  const answer = (pending?.first.answer ?? []).map(parseSquare);
  const status = over
    ? (g.result ? `${g.result.mine > g.result.theirs ? 'You won' : g.result.mine < g.result.theirs ? 'You lost' : 'Draw'} ${g.result.mine}–${g.result.theirs}.` : 'Game over.')
    : busy === 'bot' ? 'The bot is thinking…'
    : busy === 'check' ? 'Checking…'
    : myTurn ? (last && mustPass(last) ? 'The bot has no move and passes. Your move.' : 'Your move.')
    : last && mustPass(last) ? 'You have no move, so you pass.' : '';
  const card = (who: Player) => (
    <div className={`player ${!over && pos?.toMove === who ? 'to-move' : ''}`}>
      <span className={`count ${who === BLACK ? 'black' : 'white'}`}>{who === BLACK ? discs.black : discs.white}</span>
      <span className="name">{who === color ? 'You' : `Coach bot · ${STRENGTH[(info?.strength ?? 2) - 1]}`}</span>
    </div>
  );
  // What the hovered move gives, when a wheel is on and it's your move.
  const canPreview = myTurn && !busy && !pending?.revealed && pos !== null && shownWheels.length > 0;
  const hovered = canPreview && hover !== null && legalMoves(pos!).includes(hover) ? preview(pos!, hover) : null;
  const shown = hovered && { replies: wheelOn('replies') ? hovered.replies : [], corners: wheelOn('corners') ? hovered.corners : [] };
  const otherName = color === BLACK ? 'White' : 'Black';
  const previewText = hovered && hover !== null ? [
    wheelOn('replies') && `leaves ${otherName} ${hovered.replies.length} move${hovered.replies.length === 1 ? '' : 's'}`,
    wheelOn('corners') && (hovered.corners.length ? `gives away ${hovered.corners.map(squareName).join(' and ')}` : 'gives no corner'),
  ].filter(Boolean).join(' · ') : null;
  const spotted = g.notes.filter((n) => n.verdict === 'hit').length;
  const missed = g.notes.filter((n) => n.verdict === 'miss').length;

  return (
    <main>
      <section className="board-column">
        {card(color === BLACK ? WHITE : BLACK)}
        {viewing?.mistake ? (
          <Board position={viewing.pos} legal={[]} marks={[]} showLegalDots={false} lastMove={null}
            footerLeft={`Move ${moveNo(viewing.mistake.ply)}: you played ${viewing.mistake.move}`} footerRight={`best ${viewing.mistake.best}`}
            onPlay={() => {}} clickable={[]}
            selection={{ picked: [], wrong: [parseSquare(viewing.mistake.move)], correct: [parseSquare(viewing.mistake.best)] }} />
        ) : (
          <Board position={pos ?? last!} legal={myTurn && !busy ? legalMoves(pos!) : []} marks={[]} showLegalDots lastMove={lastPly?.sq ?? null}
            footerLeft={lastPly ? `${plies}. ${squareName(lastPly.sq!).toUpperCase()}` : 'Start'} footerRight={`You play ${g.color === 'black' ? 'Black' : 'White'}`}
            onPlay={onSquare} onHover={setHover} preview={shown ?? undefined}
            ghost={pending && !pending.revealed ? { sq: pending.sq, player: color } : undefined}
            selection={pending?.revealed ? { picked: [], correct: answer, wrong: [pending.sq] } : undefined} />
        )}
        {card(color)}
      </section>

      <aside className="side">
        {session?.header}
        <div className="mode-card play">
          <p className="status" aria-live="polite">{status}</p>
          {!over && <p className="hint">Testing: {info?.active.length ? info.active.map((a) => a.title).join(' · ') : 'nothing yet (a plain game)'}.</p>}
          {!over && info && (
            <>
              <div className="wheels" title="Training wheels: hover a move to see what it gives. The coach doesn't count its checks for ideas a wheel shows.">
                <span>Show:</span>
                {WHEELS.map((w) => (
                  <label key={w}><input type="checkbox" checked={wheelOn(w)} onChange={() => toggleWheel(w)} /> {WHEEL_LABEL[w]}</label>
                ))}
              </div>
              <p className="hint wheel-note">
                {previewText ? `${squareName(hover!)}: ${previewText}.`
                  : shownWheels.length ? 'Hover a move to see what it gives. Checks for what’s shown don’t count.'
                  : `Training wheels are off${WHEELS.some((w) => info.wheels[w]) ? '' : ` now that you’ve mastered ${WHEELS.map((w) => unitById(WHEEL_UNTIL[w])?.title ?? WHEEL_UNTIL[w]).join(' and ')}`}.`}
              </p>
            </>
          )}
        </div>

        {pending && !pending.revealed && (
          <div className="mode-card coach-card" role="alert">
            <p className="coach-title">Coach · {pending.first.title}</p>
            <p>{pending.first.hint}</p>
            <p className="hint">{squareName(pending.sq)} isn’t played yet. Pick another move, or:</p>
            <div className="row">
              <button onClick={() => setPending({ ...pending, revealed: true })}>Show me</button>
              <button onClick={() => playMine(pending.sq, missNote(pending, 'kept'))}>Play {squareName(pending.sq)} anyway</button>
            </div>
          </div>
        )}
        {pending?.revealed && (
          <div className="mode-card coach-card" role="alert">
            <p className="coach-title">Coach · {pending.first.title}</p>
            {pending.second && <p>{squareName(pending.sq)} misses it too.</p>}
            <p>{pending.first.explain}</p>
            <p className="hint">Click a move to play it. Green: {pending.first.answer?.join(', ')}.</p>
            <div className="row">
              <button onClick={() => playMine(pending.sq, missNote(pending, 'kept'))}>Play {squareName(pending.sq)}</button>
            </div>
          </div>
        )}

        {over && g.result && (
          <div className="mode-card review">
            <p className="coach-title">Your biggest mistakes</p>
            {!g.review ? <p>Looking over your game…</p> : g.review.mistakes.length === 0 ? (
              <p>No move of yours lost 4 discs or more. Well played.</p>
            ) : (
              <ol className="mistakes">
                {g.review.mistakes.map((m) => (
                  <li key={m.ply} className={viewPly === m.ply ? 'open' : ''}>
                    <button className="mistake-head" onClick={() => setViewPly(viewPly === m.ply ? null : m.ply)}>
                      Move {moveNo(m.ply)}: you played <strong>{m.move}</strong>, best was <strong>{m.best}</strong> ({m.loss} disc{m.loss === 1 ? '' : 's'})
                    </button>
                    {viewPly === m.ply && (
                      <div className="why">
                        {m.text.map((t) => <p key={t}>{t}</p>)}
                        {m.idea && (
                          <p className="hint">
                            {m.idea.title}: {m.idea.status === 'learned' ? 'an idea you’ve practised' : m.idea.status === 'learning' ? 'the unit you’re on now' : `you’ll learn this in unit ${m.idea.unitNo}`}.
                            {m.card && ' This position is now a review card.'}
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {g.review && g.review.avgLoss !== null && (
              <p className="hint">
                You lost {g.review.avgLoss} discs per move on average{g.review.previous !== null && ` (last game: ${g.review.previous})`}. Lower is better: it’s the clearest sign you’re improving.
              </p>
            )}
            {g.review && info && info.games.length >= 2 && info.games.some((x) => x.id === g.id) && <GameTrend games={info.games} />}
            {g.review && g.review.mistakes.length > 0 && <p className="hint">Click a mistake to see the position: red is your move, green the best.</p>}
          </div>
        )}

        {over && g.result && (
          <div className="mode-card">
            <p><strong>{spotted} spotted, {missed} missed.</strong> {missed > 0 && 'The positions you missed come back in your reviews.'}</p>
            <p className="hint">
              {g.result.strength > g.result.previous ? `The bot steps up to ${STRENGTH[g.result.strength - 1]}.`
                : g.result.strength < g.result.previous ? `The bot steps down to ${STRENGTH[g.result.strength - 1]}.`
                : `The bot stays ${STRENGTH[g.result.strength - 1]}.`}
              {g.setups.length > 0 && ` It set up ${g.setups.length} test${g.setups.length === 1 ? '' : 's'} for you this game.`}
            </p>
            {session ? (
              <div className="row">
                <button className="primary" disabled={!g.review && !error}
                  onClick={() => session.onDone({ mine: g.result!.mine, theirs: g.result!.theirs, spotted, missed, avgLoss: g.review?.avgLoss ?? null })}>
                  Continue
                </button>
              </div>
            ) : (
              <div className="row">
                <button onClick={() => { window.location.href = `/?mode=analysis&moves=${g.moves}`; }}>Review in Analyse</button>
                {onTrain && <button onClick={onTrain}>Back to training</button>}
              </div>
            )}
          </div>
        )}

        {g.notes.length > 0 && (
          <ol className="coach-notes">
            {[...g.notes].reverse().map((n) => (
              <li key={n.ply} className={n.verdict}>
                <span className="mark">{n.verdict === 'hit' ? '✓' : '✗'}</span>
                <span>
                  <strong>Move {moveNo(n.ply)} · {n.title}</strong>
                  <span className="note-text">
                    {n.verdict === 'hit' ? cap(n.text)
                      : `${n.then === 'found' ? 'Found on the second try.' : n.then === 'shown' ? 'Played after being shown.' : 'You kept your move.'} ${n.text}`}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}

        {session && over && !g.result && error && last && (
          <div className="row">
            <button className="primary" onClick={() => {
              const f = finalScore(last.cells);
              const [mine, theirs] = color === BLACK ? [f.black, f.white] : [f.white, f.black];
              session.onDone({ mine, theirs, spotted, missed, avgLoss: null });
            }}>Continue</button>
          </div>
        )}
        {!session && (
          <div className="row">
            <button onClick={() => start('black')}>New game as Black</button>
            <button onClick={() => start('white')}>New game as White</button>
          </div>
        )}
        {error && <p className="error">{error}</p>}
      </aside>
    </main>
  );
}
