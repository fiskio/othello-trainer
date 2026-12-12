import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BLACK, WHITE, count, finalScore, isGameOver, legalMoves, mustPass, pass, type Player, type Position } from '../../core/board.ts';
import { parseSquare, parseTranscript, squareName, toEngineBoard } from '../../core/notation.ts';
import { coachBot, coachCheck, coachGame, coachReview, getCoachState, type CoachState, type GameReview, type Judgement } from '../api.ts';
import { Board } from '../Board.tsx';
import { GameTrend } from '../GameTrend.tsx';
import { MistakeList } from './MistakeList.tsx';
import { PasteGame } from './PasteGame.tsx';
import { WHEELS, WHEEL_UNTIL, preview, type Wheel } from '../../core/wheels.ts';
import { unitById } from '../../core/curriculum.ts';
import { squareWhy, type SquareWhy } from '../../core/vision.ts';
import { whyLines } from '../train/Vision.tsx';

/** What the coach said about one of your moves. */
interface Note {
  ply: number;
  verdict: 'hit' | 'miss';
  title: string;
  text: string;
  /** After a miss: found on the second try, played after being shown, kept, or played in a game without hints. */
  then?: 'found' | 'shown' | 'kept' | 'unprompted';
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
  /** The coach stops you on a miss (false: as in a tournament, no hints, and a clock). Missing: an older game, with hints. */
  hints?: boolean;
  /** Your thinking time so far, in ms (games without hints). */
  myMs?: number;
  /** Clicks on squares that weren't moves (games where you find your own moves). */
  notMoves?: number;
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

/** Whether you asked for hints in games, overriding the coach's default (hints until S1 is done). */
const HINTS_KEY = 'othello-trainer.coach-hints';
function loadHints(): boolean | null {
  try {
    const v = localStorage.getItem(HINTS_KEY);
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}

/** Whether you asked for the legal-move dots, overriding the coach's default (dots until the legal-moves unit is done). */
const DOTS_KEY = 'othello-trainer.coach-dots';
function loadDots(): boolean | null {
  try {
    const v = localStorage.getItem(DOTS_KEY);
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
}

/** A game without hints gives you this much thinking time; the clock shows it and never stops you. */
const CLOCK_MS = 15 * 60_000;
const clockText = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Your time left in a game without hints, ticking while it's your move. */
function GameClock({ usedMs, since }: { usedMs: number; since: number | null }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (since === null) return;
    const t = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  const used = usedMs + (since === null ? 0 : Math.max(0, now - since));
  const left = CLOCK_MS - used;
  return (
    <p className={`game-clock${left < 0 ? ' late' : ''}`}>
      Your clock: <strong>{left >= 0 ? clockText(left) : `−${clockText(-left)}`}</strong> {left >= 0 ? 'left' : 'over'} of {clockText(CLOCK_MS)}
    </p>
  );
}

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
  const [pasting, setPasting] = useState(false); // reviewing a game from elsewhere
  const [hintsChoice, setHintsChoice] = useState(loadHints);
  const [turnStart, setTurnStart] = useState<number | null>(null); // when your current move's thinking started
  const [dotsChoice, setDotsChoice] = useState(loadDots);
  // Finding your own moves: a square you clicked that isn't one, explained; and, with wheels on, the move picked
  // (a second click plays it), since showing what a hovered move gives would show which squares are moves.
  const [notMove, setNotMove] = useState<SquareWhy | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const gameId = useRef<string | null>(null); // the game on screen, for answers that arrive late
  gameId.current = g?.id ?? null;

  useEffect(() => {
    getCoachState().then(setInfo).catch((e) => setError(String(e)));
  }, [g?.result, g?.review]);

  // A hover from the previous turn shouldn't preview a move in the new position.
  useEffect(() => { setHover(null); setNotMove(null); setChosen(null); }, [g?.moves]);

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

  // Hints by default until S1 is done; after that, games as in a tournament. Your own choice wins.
  const hintsDefault = info ? !info.hintFree : true;
  const wantHints = hintsChoice ?? hintsDefault;
  const chooseHints = (on: boolean) => {
    setHintsChoice(on);
    try { localStorage.setItem(HINTS_KEY, on ? '1' : '0'); } catch { /* not remembered */ }
  };
  const start = (c: 'black' | 'white') => {
    setPending(null);
    setTurnStart(null);
    setBusy(null);
    setViewPly(null);
    setError(null);
    update({ id: `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, color: c, moves: '', lastSetupPly: -99, setups: [], notes: [], hints: wantHints, myMs: 0 });
  };
  const hints = g?.hints ?? true;
  // Legal-move dots until the legal-moves unit is done; after that you find your moves, as at a real board.
  const dotsDefault = info ? !info.findMoves : true;
  const dots = dotsChoice ?? dotsDefault;
  const chooseDots = (on: boolean) => {
    setDotsChoice(on);
    setNotMove(null);
    setChosen(null);
    try { localStorage.setItem(DOTS_KEY, on ? '1' : '0'); } catch { /* not remembered */ }
  };

  const missNote = (p: Pending, then: Note['then']): Note => ({ ply, verdict: 'miss', title: p.first.title ?? '', text: p.first.explain ?? '', then });

  const playMine = (sq: number, note?: Note) => {
    if (!g) return;
    setPending(null);
    const spent = !hints && turnStart !== null ? performance.now() - turnStart : 0;
    setTurnStart(null);
    update({ ...g, moves: g.moves + squareName(sq), notes: note ? [...g.notes, note] : g.notes, ...(hints ? {} : { myMs: (g.myMs ?? 0) + spent }) });
  };

  // The clock runs while it's your move (games without hints).
  useEffect(() => {
    if (!hints && myTurn && !busy && !over && turnStart === null) setTurnStart(performance.now());
  }, [hints, myTurn, busy, over, turnStart, g?.moves]);

  // Training wheels: on until the unit teaching each is mastered, unless you chose otherwise; never without hints.
  const wheelOn = (w: Wheel) => hints && (chosenWheels[w] ?? info?.wheels[w] ?? false);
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
    if (!dots && !pending?.revealed) {
      if (!legalMoves(pos).includes(sq)) {
        // Not a move: say why, and count it.
        setNotMove(squareWhy(pos, sq));
        setChosen(null);
        update({ ...g, notMoves: (g.notMoves ?? 0) + 1 });
        return;
      }
      setNotMove(null);
      // With a wheel on, the first click shows what the move gives; a second click plays it.
      if (shownWheels.length && chosen !== sq) { setChosen(sq); return; }
      setChosen(null);
    }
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
    // Without hints a miss is played like any move; it's recorded, and shown after the game.
    if (j.verdict === 'miss' && !hints) {
      playMine(sq, { ply, verdict: 'miss', title: j.title ?? '', text: j.explain ?? '', then: 'unprompted' });
      return;
    }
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
        <p>Play a full game against the coach bot. It steers towards positions where what you’ve learned decides the move, {wantHints ? 'and stops you with a hint if you miss one' : 'and plays it as a tournament would: no hints, and a clock'}. Afterwards it shows what you spotted and missed, and explains your biggest mistakes.</p>
        {info && (info.active.length > 0
          ? <p>Testing: <strong>{info.active.map((a) => a.title).join(' · ')}</strong>.</p>
          : <p>Nothing to test yet, so it’s a plain game{dots ? '' : ': finding your own moves is the practice'}.</p>)}
        {!dots && <p>No dots on your legal moves: find them yourself. A click on a square that isn’t a move says why.</p>}
        <HintsChoice on={wantHints} onChange={chooseHints} recommended={hintsDefault} />
        {info && <DotsChoice on={dots} onChange={chooseDots} recommended={dotsDefault} />}
        <ColourButtons colours={info?.colours} onStart={start} />
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  if (!g && pasting) return <PasteGame onClose={() => setPasting(false)} />;
  if (!g) {
    return (
      <main className="train-message">
        <h2>Coached game</h2>
        <p>A full game against a bot that coaches you. It steers the game towards positions where what you’ve learned decides the move, and watches whether you use it. {wantHints ? 'If you miss one, it stops you before the move is played and gives you a hint.' : 'With hints off it doesn’t stop you, as in a tournament: what you spotted and missed shows at the end, with a clock for your moves.'}</p>
        {info && (info.active.length
          ? <p>Testing now: <strong>{info.active.map((a) => a.title).join(' · ')}</strong>.</p>
          : <p>Nothing to test yet: coaching starts once you’ve read the Corners lesson and practised it a little. Until then this is a plain game.</p>)}
        {!dots && <p>No dots on your legal moves: find them yourself. A click on a square that isn’t a move says why.</p>}
        {info && <DotsChoice on={dots} onChange={chooseDots} recommended={dotsDefault} />}
        {info && <p className="hint">The bot is {STRENGTH[info.strength - 1]} ({info.strength} of 5). It gets stronger when you win by more than 10, and gentler when you lose by more than 20.</p>}
        <HintsChoice on={wantHints} onChange={chooseHints} recommended={hintsDefault} />
        <ColourButtons colours={info?.colours} onStart={start} />
        {info && info.games.length > 0 && <div className="mode-card trend-card"><GameTrend games={info.games} /></div>}
        <div className="mode-card">
          <p>Played a game on FlipSight? Paste its moves to have it reviewed the same way: its mistakes and their kinds, and review cards for the ones worth it.</p>
          <button onClick={() => setPasting(true)}>Review a game from FlipSight</button>
        </div>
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
  // Without dots, only a move you picked is previewed: previewing on hover would show which squares are moves.
  const looked = dots ? hover : chosen;
  const hovered = canPreview && looked !== null && legalMoves(pos!).includes(looked) ? preview(pos!, looked) : null;
  const shown = hovered && { replies: wheelOn('replies') ? hovered.replies : [], corners: wheelOn('corners') ? hovered.corners : [] };
  const otherName = color === BLACK ? 'White' : 'Black';
  const previewText = hovered && looked !== null ? [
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
          <Board position={pos ?? last!} legal={myTurn && !busy && (dots || pending?.revealed) ? legalMoves(pos!) : []} marks={[]} showLegalDots={dots} lastMove={lastPly?.sq ?? null}
            footerLeft={lastPly ? `${plies}. ${squareName(lastPly.sq!).toUpperCase()}` : 'Start'} footerRight={`You play ${g.color === 'black' ? 'Black' : 'White'}`}
            // Without dots every empty square takes a click: finding the moves is yours to do.
            clickable={myTurn && !busy && !dots && !pending?.revealed ? [...pos!.cells.keys()].filter((i) => pos!.cells[i] === 0) : undefined}
            onPlay={onSquare} onHover={setHover} preview={shown ?? undefined}
            ghost={pending && !pending.revealed ? { sq: pending.sq, player: color } : chosen !== null ? { sq: chosen, player: color } : undefined}
            selection={pending?.revealed ? { picked: [], correct: answer, wrong: [pending.sq] } : notMove ? { picked: [], wrong: [notMove.sq] } : undefined}
            lines={notMove ? whyLines(pos!, notMove.sq) : undefined} />
        )}
        {card(color)}
      </section>

      <aside className="side">
        {session?.header}
        <div className="mode-card play">
          <p className="status" aria-live="polite">{status}</p>
          {notMove && !over && <p className="not-move">{notMove.text.replace(/ Black is to play\.| White is to play\./, '')}</p>}
          {!hints && !over && <GameClock usedMs={g.myMs ?? 0} since={myTurn && !busy ? turnStart : null} />}
          {!over && <p className="hint">{hints ? 'Testing' : 'Watching for'}: {info?.active.length ? info.active.map((a) => a.title).join(' · ') : 'nothing yet (a plain game)'}.{!hints && ' No hints this game: what you spotted and missed shows at the end.'}</p>}
          {!over && info && hints && (
            <>
              <div className="wheels" title="Training wheels: hover a move to see what it gives. The coach doesn't count its checks for ideas a wheel shows.">
                <span>Show:</span>
                {WHEELS.map((w) => (
                  <label key={w}><input type="checkbox" checked={wheelOn(w)} onChange={() => toggleWheel(w)} /> {WHEEL_LABEL[w]}</label>
                ))}
              </div>
              <p className="hint wheel-note">
                {previewText ? `${squareName(looked!)}: ${previewText}.${dots ? '' : ` Click ${squareName(looked!)} again to play it.`}`
                  : shownWheels.length ? (dots ? 'Hover a move to see what it gives. Checks for what’s shown don’t count.' : 'Click a move to see what it gives, and again to play it. Checks for what’s shown don’t count.')
                  : `Training wheels are off${WHEELS.some((w) => info.wheels[w]) ? '' : ` now that you’ve mastered ${WHEELS.map((w) => unitById(WHEEL_UNTIL[w])?.title ?? WHEEL_UNTIL[w]).join(' and ')}`}.`}
              </p>
            </>
          )}
          {!over && info && <DotsChoice on={dots} onChange={chooseDots} recommended={dotsDefault} brief />}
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
            {!g.review ? <p>Looking over your game…</p> : <MistakeList review={g.review} viewPly={viewPly} onView={setViewPly} />}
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
            {g.notMoves !== undefined && g.notMoves > 0 && <p className="hint">You clicked {g.notMoves} square{g.notMoves === 1 ? '' : 's'} that {g.notMoves === 1 ? 'wasn’t a move' : 'weren’t moves'}. Before you move, check whose turn it is, and look along the diagonals too.</p>}
            {!hints && g.myMs !== undefined && (
              <p className="hint">You used {clockText(g.myMs)} of your {clockText(CLOCK_MS)}.{g.myMs > CLOCK_MS ? ' In a tournament you’d have lost on time: bank time in the opening, and spend it where the game turns.' : ''}</p>
            )}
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

        {g.notes.length > 0 && (hints || over) && (
          <ol className="coach-notes">
            {[...g.notes].reverse().map((n) => (
              <li key={n.ply} className={n.verdict}>
                <span className="mark">{n.verdict === 'hit' ? '✓' : '✗'}</span>
                <span>
                  <strong>Move {moveNo(n.ply)} · {n.title}</strong>
                  <span className="note-text">
                    {n.verdict === 'hit' ? cap(n.text)
                      : `${n.then === 'found' ? 'Found on the second try.' : n.then === 'shown' ? 'Played after being shown.' : n.then === 'unprompted' ? 'Missed.' : 'You kept your move.'} ${n.text}`}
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

/** The dots on your legal moves, or find them yourself. */
function DotsChoice({ on, onChange, recommended, brief }: { on: boolean; onChange: (on: boolean) => void; recommended: boolean; brief?: boolean }) {
  return (
    <p className="hints-choice">
      <label><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /> Show my legal moves</label>
      {!recommended && !brief && <span className="hint"> Off is recommended now that you’ve passed Finding every move: finding them is the practice.</span>}
    </p>
  );
}

/** Hints during the game, or play it as a tournament would. */
function HintsChoice({ on, onChange, recommended }: { on: boolean; onChange: (on: boolean) => void; recommended: boolean }) {
  return (
    <p className="hints-choice">
      <label><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /> Stop me with a hint when I miss an idea</label>
      <span className="hint">
        {recommended ? ' Recommended while you learn the Foundations.' : ' Off is recommended now: tournaments don’t stop you, and a game without hints shows what you use unprompted. It comes with a 15-minute clock for your moves.'}
      </span>
    </p>
  );
}

/**
 * Play Black or White, the colour you've played less lately first (Rose: play both colours equally, since each
 * needs its own openings and its own defence).
 */
function ColourButtons({ colours, onStart }: { colours?: { black: number; white: number }; onStart: (c: 'black' | 'white') => void }) {
  const lean = colours && Math.abs(colours.black - colours.white) >= 2 ? (colours.black > colours.white ? 'white' : 'black') : null;
  const first = lean ?? 'black';
  const name = (c: 'black' | 'white') => (c === 'black' ? 'Black' : 'White');
  return (
    <>
      <div className="row">
        <button className="primary big" onClick={() => onStart(first)}>Play {name(first)}</button>
        <button className="big" onClick={() => onStart(first === 'black' ? 'white' : 'black')}>Play {name(first === 'black' ? 'white' : 'black')}</button>
      </div>
      {lean && colours && <p className="hint">Your last {colours.black + colours.white} games: {colours.black} as Black, {colours.white} as White. Play {name(lean)} to keep both colours even.</p>}
    </>
  );
}
