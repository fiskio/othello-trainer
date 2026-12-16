import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BLACK, WHITE, count, finalScore, isGameOver, legalMoves, mustPass, pass,
  type Player, type Position,
} from '../core/board.ts';
import {
  appendMove, formatTranscript, gameFromStart, parseSquare, parseTranscript, squareName, toEngineBoard,
  type Game,
} from '../core/notation.ts';
import { openingBook as openings } from './openingBook.ts';
import { analyze, analyzeLine, type Analysis } from './api.ts';
import { Board, type SquareMark } from './Board.tsx';
import { EvalGraph, type GraphPoint } from './EvalGraph.tsx';
import { MoveList, annotate, type MoveQuality } from './MoveList.tsx';
import { CoachView } from './coach/CoachView.tsx';
import { TrainView } from './train/TrainView.tsx';
import { ProgressView } from './ProgressView.tsx';
import { PHONE_MAX_LEVEL, levelsHere, onPhone } from './phone.ts';

const QUICK_LEVEL = 10; // instant first numbers
const GRAPH_LEVEL = 12; // whole-game pass for the graph and move annotations
// On a phone: levels 10 and 12 only (phone.ts).
const DEEP_LEVELS = onPhone ? [QUICK_LEVEL, PHONE_MAX_LEVEL] : [12, 16, 18, 21, 24, 30, 60];
const PLAY_LEVELS = levelsHere([1, 2, 4, 6, 8, 12, 16, 21]);

type Mode = 'train' | 'coach' | 'progress' | 'analysis' | 'play-black' | 'play-white';

const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);
const keyOf = (level: number, board: string) => `${level}|${board}`;

/** The position as the next mover sees it: a forced pass is applied. */
function effective(pos: Position): Position {
  return mustPass(pos) ? pass(pos) : pos;
}

function blackEvalOf(pos: Position, a: Analysis | undefined): number | undefined {
  if (isGameOver(pos)) {
    const s = finalScore(pos.cells);
    return s.black - s.white;
  }
  if (!a) return undefined;
  return effective(pos).toMove === BLACK ? a.bestValue : -a.bestValue;
}

function readPref(key: string): string | null {
  try {
    return localStorage.getItem(`othello-trainer.${key}`);
  } catch {
    return null;
  }
}

function writePref(key: string, value: string) {
  try {
    localStorage.setItem(`othello-trainer.${key}`, value);
  } catch {
    // Preferences are a convenience; ignore storage failures.
  }
}

/** Links like ?moves=f5d6c3&ply=2 open that game at that move. */
function gameFromUrl(): { game: Game; ply: number; error: string | null } {
  const params = new URLSearchParams(window.location.search);
  try {
    const game = parseTranscript(params.get('moves') ?? '');
    const ply = Number(params.get('ply') ?? game.positions.length - 1);
    return { game, ply: Math.max(0, Math.min(Number.isFinite(ply) ? ply : 0, game.positions.length - 1)), error: null };
  } catch (e) {
    return { game: gameFromStart(), ply: 0, error: `Couldn't open the linked game: ${e instanceof Error ? e.message : e}` };
  }
}

/** `status`: the device build's sync status, shown in the header. */
export function App({ status }: { status?: ReactNode } = {}) {
  const [initial] = useState(gameFromUrl);
  const [game, setGame] = useState<Game>(initial.game);
  const [ply, setPly] = useState(initial.ply);
  const [deepLevel, setDeepLevel] = useState(onPhone ? PHONE_MAX_LEVEL : 18);
  const [showEvals, setShowEvals] = useState(
    () => {
      // Same rule as the mode below: a shared game link opens in analysis, with evaluations on.
      const params = new URLSearchParams(window.location.search);
      return (params.get('mode') ?? (params.has('moves') ? 'analysis' : readPref('mode') ?? 'analysis')) === 'analysis';
    },
  );
  const [mode, setMode] = useState<Mode>(() => {
    const params = new URLSearchParams(window.location.search);
    // A shared game link opens in analysis; otherwise the last mode used, and Train on a first visit.
    const m = params.get('mode') ?? (params.has('moves') ? 'analysis' : readPref('mode') ?? 'train');
    return m === 'play-black' || m === 'play-white' || m === 'analysis' || m === 'coach' || m === 'progress' ? m : 'train';
  });
  // Training is mounted the first time you open it, and then kept (hidden) while you use the other tabs.
  const [trainSeen, setTrainSeen] = useState(mode === 'train');
  useEffect(() => { if (mode === 'train') setTrainSeen(true); }, [mode]);
  // A level chosen on the Mac that this phone doesn't offer becomes its highest.
  const [playLevel, setPlayLevel] = useState(() => Math.min(Number(readPref('playLevel') ?? 2), PLAY_LEVELS.at(-1)!));
  const [thinking, setThinking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(initial.error);
  const [results, setResults] = useState<Map<string, Analysis>>(() => new Map());
  const [lineResults, setLineResults] = useState<Map<string, Analysis>>(() => new Map());

  const position = game.positions[ply]!;
  const next = effective(position);
  const board = toEngineBoard(next);
  const over = isGameOver(position);
  const legal = over ? [] : legalMoves(next);
  const atEnd = ply === game.positions.length - 1;
  const userColor: Player | null = mode === 'play-black' ? BLACK : mode === 'play-white' ? WHITE : null;
  const engineToMove = userColor !== null && !over && next.toMove !== userColor;
  const evalsVisible = showEvals && !engineToMove && mode !== 'train' && mode !== 'coach';
  // While playing the engine, judgments stay hidden until the game ends (or evaluations are turned on).
  const gameFinished = isGameOver(game.positions.at(-1)!);
  const reviewVisible = userColor === null || showEvals || gameFinished;

  const store = useCallback((a: Analysis) => {
    setResults((prev) => new Map(prev).set(keyOf(a.level, a.board), a));
  }, []);

  // Analyse the shown position: quick numbers first, then the chosen depth.
  useEffect(() => {
    if (over || !evalsVisible) return;
    let cancelled = false;
    (async () => {
      for (const [level, channel] of [[QUICK_LEVEL, 'quick'], [deepLevel, 'deep']] as const) {
        if (cancelled) return;
        if (results.has(keyOf(level, board))) continue;
        const a = await analyze(board, level, channel).catch(() => null);
        if (a && !cancelled) store(a);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [board, deepLevel, over, evalsVisible]); // eslint-disable-line react-hooks/exhaustive-deps

  // Whole-game analysis for the graph and move annotations, whenever the game record changes.
  const gameKey = formatTranscript(game);
  useEffect(() => {
    const boards = game.positions.filter((p) => !isGameOver(p)).map((p) => toEngineBoard(effective(p)));
    const unique = [...new Set(boards)].filter((b) => !lineResults.has(keyOf(GRAPH_LEVEL, b)));
    if (unique.length === 0) return;
    const timer = setTimeout(async () => {
      const res = await analyzeLine(unique, GRAPH_LEVEL).catch(() => null);
      if (!res) return;
      setLineResults((prev) => {
        const m = new Map(prev);
        for (const a of res) m.set(keyOf(a.level, a.board), a);
        return m;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [gameKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const lineAt = useCallback(
    (pos: Position) => lineResults.get(keyOf(GRAPH_LEVEL, toEngineBoard(effective(pos)))),
    [lineResults],
  );

  const graphPoints: GraphPoint[] = useMemo(() => {
    const pts: GraphPoint[] = [];
    game.positions.forEach((pos, i) => {
      const v = blackEvalOf(pos, lineAt(pos));
      if (v !== undefined) pts.push({ ply: i, blackEval: v });
    });
    return pts;
  }, [game, lineAt]);

  const quality = useMemo(() => {
    const q = new Map<number, MoveQuality>();
    game.plies.forEach((p, i) => {
      if (p.sq === null) return;
      const a = lineAt(game.positions[i]!);
      const played = a?.moves.find((m) => m.move === squareName(p.sq!));
      if (a && played) q.set(i, { loss: a.bestValue - played.value });
    });
    return q;
  }, [game, lineAt]);

  const averageLoss = (player: Player) => {
    const losses = game.plies.flatMap((p, i) => (p.player === player && quality.has(i) ? [quality.get(i)!.loss] : []));
    return losses.length ? (losses.reduce((s, x) => s + x, 0) / losses.length).toFixed(1) : '–';
  };

  const shown = results.get(keyOf(deepLevel, board)) ?? results.get(keyOf(QUICK_LEVEL, board));
  const marks: SquareMark[] = evalsVisible && shown
    ? shown.moves.map((m) => ({
        sq: parseSquare(m.move),
        text: fmt(m.value),
        best: m.value === shown.bestValue,
        provisional: shown.level !== deepLevel,
      }))
    : [];
  const blackEval = reviewVisible
    ? blackEvalOf(position, shown) ?? graphPoints.find((p) => p.ply === ply)?.blackEval
    : undefined;

  const goTo = useCallback((i: number) => setPly(Math.max(0, Math.min(i, game.positions.length - 1))), [game]);

  const playMove = useCallback(
    (sq: number) => {
      const prefix: Game = { start: game.start, plies: game.plies.slice(0, ply), positions: game.positions.slice(0, ply + 1) };
      const extended = appendMove(prefix, sq);
      const sameLine = extended.plies.every((p, i) => game.plies[i]?.sq === p.sq);
      if (sameLine) {
        setPly(extended.positions.length - 1);
      } else {
        setGame(extended);
        setPly(extended.positions.length - 1);
      }
    },
    [game, ply],
  );

  // Engine's turn in play mode.
  useEffect(() => {
    if (!engineToMove || !atEnd) return;
    let cancelled = false;
    setThinking(true);
    (async () => {
      const a = await analyze(board, playLevel, 'play').catch(() => null);
      if (!a || cancelled || a.moves.length === 0) return;
      const best = a.moves.filter((m) => m.value === a.bestValue);
      const choice = best[Math.floor(Math.random() * best.length)]!;
      setTimeout(() => {
        if (cancelled) return;
        setThinking(false);
        playMove(parseSquare(choice.move));
      }, 250);
    })();
    return () => {
      cancelled = true;
      setThinking(false);
    };
  }, [engineToMove, atEnd, board, playLevel, playMove]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      if (e.key === 'ArrowLeft') goTo(ply - 1);
      else if (e.key === 'ArrowRight') goTo(ply + 1);
      else if (e.key === 'Home') goTo(0);
      else if (e.key === 'End') goTo(game.positions.length - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, ply, game]);

  const loadTranscript = () => {
    try {
      const g = parseTranscript(transcript);
      setMode('analysis');
      setShowEvals(true);
      writePref('mode', 'analysis');
      setGame(g);
      setPly(g.positions.length - 1);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const newGame = (m: Mode) => {
    setMode(m);
    writePref('mode', m);
    setGame(gameFromStart());
    setPly(0);
    setShowEvals(m === 'analysis');
  };

  const lastPly = ply > 0 ? game.plies[ply - 1] : undefined;
  const lastMove = lastPly?.sq ?? null;
  const footerLeft = lastPly ? `${ply}. ${lastPly.sq === null ? 'pass' : squareName(lastPly.sq).toUpperCase()}` : 'Start';
  const footerRight = openings.nameAlong(game.positions, ply) ?? '';
  const discs = count(position.cells);
  const justPlayed = ply > 0 ? quality.get(ply - 1) : undefined;
  const bestBefore = ply > 0 ? lineAt(game.positions[ply - 1]!)?.moves[0] : undefined;

  const describe = (i: number) => {
    const p = graphPoints.find((g) => g.ply === i);
    const played = i > 0 ? game.plies[i - 1] : undefined;
    const q = i > 0 ? quality.get(i - 1) : undefined;
    const who = played?.player === BLACK ? 'Black' : 'White';
    const head = played ? `Move ${i}: ${who} ${played.sq === null ? 'passed' : squareName(played.sq)}` : 'Start';
    const loss = q ? ` · ${annotate(q.loss).label}${q.loss > 0 ? ` (−${q.loss})` : ''}` : '';
    return `${head}${loss} · Black ${p ? fmt(p.blackEval) : '?'}`;
  };

  const playerCard = (player: Player) => {
    const isBlack = player === BLACK;
    const toMove = !over && next.toMove === player;
    const name = userColor === null ? (isBlack ? 'Black' : 'White') : userColor === player ? 'You' : `Engine · level ${playLevel}`;
    return (
      <div className={`player ${toMove ? 'to-move' : ''}`}>
        <span className={`count ${isBlack ? 'black' : 'white'}`}>{isBlack ? discs.black : discs.white}</span>
        <span className="name">{name}</span>
        {reviewVisible && (
          <span className="avg-loss" title="Average discs lost per move, against the engine">
            avg loss {averageLoss(player)}
          </span>
        )}
      </div>
    );
  };

  function playStatus(): string {
    if (gameFinished && atEnd) {
      const s = finalScore(position.cells);
      const mine = userColor === BLACK ? s.black : s.white;
      const theirs = userColor === BLACK ? s.white : s.black;
      const result = mine > theirs ? 'You won' : mine < theirs ? 'You lost' : 'Draw';
      return `${result} ${mine}–${theirs}. The engine's verdicts are now shown.`;
    }
    if (!atEnd) return `Reviewing move ${ply}. Press End or » to return to the game.`;
    if (engineToMove) return thinking ? 'Engine is thinking…' : 'Engine to move.';
    if (mustPass(position)) return 'You have no legal move, so you pass.';
    return 'Your move.';
  }

  const barFraction = blackEval === undefined ? 0.5 : 0.5 + 0.5 * Math.tanh(blackEval / 16);

  return (
    <div className="app">
      <header>
        <h1>Othello Trainer</h1>
        <nav className="segmented" aria-label="Mode">
          <button className={mode === 'train' ? 'active' : ''} aria-pressed={mode === 'train'}
            onClick={() => mode !== 'train' && newGame('train')}>Train</button>
          <button className={mode === 'coach' ? 'active' : ''} aria-pressed={mode === 'coach'}
            onClick={() => mode !== 'coach' && newGame('coach')}><span className="label-long">Coached game</span><span className="label-short">Game</span></button>
          <button className={mode === 'progress' ? 'active' : ''} aria-pressed={mode === 'progress'}
            onClick={() => mode !== 'progress' && newGame('progress')}>Progress</button>
          <button className={mode === 'analysis' ? 'active' : ''} aria-pressed={mode === 'analysis'}
            onClick={() => mode !== 'analysis' && newGame('analysis')}>Analyse</button>
          <button className={userColor !== null ? 'active' : ''} aria-pressed={userColor !== null}
            onClick={() => userColor === null && newGame(readPref('playColor') === 'white' ? 'play-white' : 'play-black')}>
            <span className="label-long">Play vs engine</span><span className="label-short">Play</span>
          </button>
        </nav>
        {status}
      </header>

      {/* Training stays open in the background once started, paused while you're on another tab, so you come back
          to the same lesson step or position. */}
      {trainSeen && <div hidden={mode !== 'train'}><TrainView active={mode === 'train'} onPlayGame={() => newGame('coach')} /></div>}
      {mode === 'train' ? null
        : mode === 'progress' ? <ProgressView />
        : mode === 'coach' ? <CoachView onTrain={() => newGame('train')} /> : (
      <main>
        <section className="board-column">
          {playerCard(WHITE)}
          <div className="board-row">
            <div className="eval-bar" style={{ visibility: reviewVisible ? 'visible' : 'hidden' }} aria-label={`Black ${blackEval === undefined ? 'unknown' : fmt(blackEval)}`}>
              <div className="eval-bar-black" style={{ height: `${barFraction * 100}%` }} />
              <span className={`eval-bar-value${barFraction > 0.93 ? ' on-black' : ''}`}>
                {blackEval === undefined ? '' : fmt(blackEval)}
              </span>
            </div>
            <Board
              position={position}
              legal={engineToMove ? [] : legal}
              marks={marks}
              showLegalDots={!evalsVisible}
              lastMove={lastMove}
              footerLeft={footerLeft}
              footerRight={footerRight}
              onPlay={playMove}
            />
          </div>
          {playerCard(BLACK)}
          {mustPass(position) && !over && <p className="note">{position.toMove === BLACK ? 'Black' : 'White'} has no move and passes.</p>}
          {over && <p className="note">Game over: Black {finalScore(position.cells).black} – {finalScore(position.cells).white} White.</p>}
        </section>

        <aside className="side">
          {userColor === null ? (
            <div className="mode-card">
              <p><strong>Analysis board.</strong> You move for both sides; the numbers on the board are the engine's view of each move.</p>
              <div className="row">
                <button onClick={() => newGame('analysis')}>Clear board</button>
              </div>
            </div>
          ) : (
            <div className="mode-card play">
              <p className="status" aria-live="polite">{playStatus()}</p>
              <div className="row">
                <span>You play {userColor === BLACK ? 'Black' : 'White'} · engine level</span>
                <select value={playLevel} aria-label="Engine level" onChange={(e) => {
                  setPlayLevel(Number(e.target.value));
                  writePref('playLevel', e.target.value);
                }}>
                  {PLAY_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </div>
              <div className="row">
                <button onClick={() => { writePref('playColor', 'black'); newGame('play-black'); }}>New game as Black</button>
                <button onClick={() => { writePref('playColor', 'white'); newGame('play-white'); }}>New game as White</button>
              </div>
            </div>
          )}

          <div className="controls">
            <button onClick={() => goTo(0)} aria-label="Start">«</button>
            <button onClick={() => goTo(ply - 1)} aria-label="Back">‹</button>
            <button onClick={() => goTo(ply + 1)} aria-label="Forward">›</button>
            <button onClick={() => goTo(game.positions.length - 1)} aria-label="End">»</button>
            <label className="toggle">
              <input type="checkbox" checked={showEvals} onChange={(e) => setShowEvals(e.target.checked)} />
              Show evaluations
            </label>
            <label>
              Depth{' '}
              <select value={deepLevel} onChange={(e) => setDeepLevel(Number(e.target.value))}>
                {DEEP_LEVELS.map((l) => <option key={l} value={l}>{l === 60 ? 'perfect' : l}</option>)}
              </select>
            </label>
          </div>

          {reviewVisible && justPlayed && bestBefore && lastMove !== null && (() => {
            const a = annotate(justPlayed.loss);
            const mover = lastPly?.player === BLACK ? 'Black' : 'White';
            return (
              <p className={`verdict ${a.cls}`}>
                <strong>{mover} {squareName(lastMove)}{a.symbol && ` ${a.symbol}`}</strong>
                {justPlayed.loss === 0
                  ? ': the best move.'
                  : `: ${a.label.toLowerCase()}, loses ${justPlayed.loss} disc${justPlayed.loss === 1 ? '' : 's'}. Best was ${bestBefore.move} (${fmt(bestBefore.value)}).`}
              </p>
            );
          })()}

          <MoveList plies={game.plies} current={ply} quality={reviewVisible ? quality : new Map()} onSelect={goTo} />

          {reviewVisible ? (
            <EvalGraph points={graphPoints} totalPlies={Math.max(60, game.positions.length - 1)} current={ply}
              describe={describe} onSelect={goTo} />
          ) : (
            <p className="note">The engine's verdicts on your moves appear when the game ends.</p>
          )}

          <div className="transcript">
            <label htmlFor="transcript">Transcript</label>
            <textarea id="transcript" rows={2} placeholder="Paste a game, e.g. f5d6c3d3c4f4…"
              value={transcript} onChange={(e) => setTranscript(e.target.value)} />
            <div className="row">
              <button onClick={loadTranscript}>Load</button>
              <button onClick={() => navigator.clipboard.writeText(gameKey)}>Copy current game</button>
            </div>
            {error && <p className="error">{error}</p>}
          </div>
        </aside>
      </main>
      )}
    </div>
  );
}
