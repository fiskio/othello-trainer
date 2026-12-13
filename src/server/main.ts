import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine, type Analysis } from './engine.ts';
import { Progress } from './progress.ts';
import { checkMastery, coachStrength, recordAnswer, finishPlacement, loadBank, middlegameLevel, planSession, repertoireSize, progressReport, recordEndgame, recordEndgameTaught, recordReading, unitStates, withGameItems } from './session.ts';
import { botMove, checkMove, gameItem, readGame, reviewGame, targets, updateStrength, type Mistake, type ValuesFn } from './coach.ts';
import { BLACK, WHITE, legalMoves } from '../core/board.ts';
import { UNITS } from '../core/curriculum.ts';
import { READINGS } from '../core/lessons.ts';
import { fromEngineBoard, parseSquare, squareName } from '../core/notation.ts';
import { lossOf } from '../core/judgment.ts';
import { answerPosition, answerRepertoire, bestLine } from './trace.ts';
import { answerMaster } from './masters.ts';
import { stageOf } from './stages.ts';
import { progressStats } from './stats.ts';
import { assistedUnits, wheelDefaults } from '../core/wheels.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BIN_DIR = path.join(ROOT, 'engine/egaroucid/bin');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 8787);
const PRIVATE = path.join(ROOT, 'data/private');

// Your training history, and the puzzle bank made from the books (both private, both optional:
// without the bank the trainer says how to build it).
const progress = new Progress(process.env.PROGRESS_DB ?? path.join(PRIVATE, 'progress.db'));
const BANK_DIR = path.join(PRIVATE, 'bank');
const PRACTICE_FILE = path.join(ROOT, 'data/practice/items.json');
const JUDGMENT_FILE = path.join(ROOT, 'data/practice/judgment.json');
const TRIALS_FILE = path.join(ROOT, 'data/practice/trials.json');
const LENSES_FILE = path.join(ROOT, 'data/practice/lenses.json');
const ENDGAMES_FILE = path.join(ROOT, 'data/practice/endgames.json');
const OPENINGS_FILE = path.join(ROOT, 'data/practice/openings.json');
const MASTERS_FILE = path.join(ROOT, 'data/practice/masters.json');
const loadAll = () => loadBank(BANK_DIR, PRACTICE_FILE, JUDGMENT_FILE, TRIALS_FILE, LENSES_FILE, ENDGAMES_FILE, OPENINGS_FILE, MASTERS_FILE);
let books = loadAll();
/** The bank plus positions you missed in coached games (they change as you play). */
const bankNow = () => {
  // Pick up a bank built while the server runs, without re-reading the files on every request.
  const booksBuilt = !books.hasBooks && existsSync(path.join(BANK_DIR, 'puzzles.json')) && existsSync(path.join(BANK_DIR, 'diagrams.json'));
  if (booksBuilt || (!books.available && existsSync(PRACTICE_FILE))) books = loadAll();
  return withGameItems(books, progress);
};

// Interactive requests get most of the CPU; whole-game analysis runs on a second process.
const interactive = new Engine({ binDir: BIN_DIR, threads: 8 });
const background = new Engine({ binDir: BIN_DIR, threads: 2 });

const cache = new Map<string, Analysis>();
const CACHE_LIMIT = 20000;

function remember(a: Analysis) {
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(`${a.level}|${a.board}`, a);
}

// "Latest wins" per channel: when the user steps through a game quickly, queued requests for
// positions they've already left are dropped instead of searched.
const tickets = new Map<string, number>();
const queues = new Map<Engine, Promise<unknown>>();

function exclusive<T>(engine: Engine, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(engine) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  queues.set(engine, next);
  return next;
}

function nextTicket(channel: string): number {
  const t = (tickets.get(channel) ?? 0) + 1;
  tickets.set(channel, t);
  return t;
}

const isCurrent = (channel: string, ticket: number) => tickets.get(channel) === ticket;

async function analyze(engine: Engine, board: string, level: number, channel: string, ticket: number) {
  const hit = cache.get(`${level}|${board}`);
  if (hit) return hit;
  return exclusive(engine, async () => {
    if (!isCurrent(channel, ticket)) return null;
    const hitNow = cache.get(`${level}|${board}`);
    if (hitNow) return hitNow;
    const a = await engine.analyze(board, level);
    remember(a);
    return a;
  });
}

/** For the coach: no "latest wins" dropping, since each answer is needed. */
const coachValues: ValuesFn = async (board, level) => {
  const a = cache.get(`${level}|${board}`) ?? await exclusive(interactive, async () => {
    const hit = cache.get(`${level}|${board}`);
    if (hit) return hit;
    const fresh = await interactive.analyze(board, level);
    remember(fresh);
    return fresh;
  });
  return new Map(a.moves.map((m) => [parseSquare(m.move), m.value]));
};

const activeUnits = () => unitStates(bankNow(), progress).filter((s) => s.games?.active);

const BOARD_RE = /^[XO-]{64} [XO]$/;

function validLevel(v: unknown): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 60) throw new HttpError(400, 'level must be 1..60');
  return n;
}

function validBoard(v: unknown): string {
  if (typeof v !== 'string' || !BOARD_RE.test(v)) throw new HttpError(400, 'bad board');
  return v;
}

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let body = '';
  for await (const chunk of req) body += chunk;
  try {
    return JSON.parse(body || '{}');
  } catch {
    throw new HttpError(400, 'invalid JSON');
  }
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data));
}

/** A game's review, made once: its biggest mistakes, review cards and every traced mistake, stored; later, the stored one. */
async function reviewOnce(gameId: string, color: 'black' | 'white', moves: string) {
  type Review = { avgLoss: number | null; mistakes: Mistake[] };
  const previous = progress.losses().filter((l) => l.gameId !== gameId).at(-1)?.avgLoss ?? null;
  const saved = progress.review<Review>(gameId);
  if (saved) return { ...saved, previous };
  let r;
  try {
    r = await reviewGame(moves, color === 'black' ? BLACK : WHITE, unitStates(bankNow(), progress), coachValues);
  } catch (e) {
    throw new HttpError(400, `bad game: ${e instanceof Error ? e.message : e}`);
  }
  for (const item of r.items) progress.addGameItem(item);
  progress.addGameMistakes(gameId, r.traced);
  progress.saveReview(gameId, r.avgLoss, { avgLoss: r.avgLoss, mistakes: r.mistakes });
  return { avgLoss: r.avgLoss, mistakes: r.mistakes, previous };
}

const routes: Record<string, (req: IncomingMessage) => Promise<unknown>> = {
  'GET /api/health': async () => {
    await interactive.ready;
    return { ok: true, engine: 'egaroucid' };
  },

  // Every legal move's value in one position. Body: { board, level, channel? }
  'POST /api/analyze': async (req) => {
    const body = await readJson(req);
    const board = validBoard(body.board);
    const level = validLevel(body.level);
    const channel = typeof body.channel === 'string' ? body.channel : 'default';
    const result = await analyze(interactive, board, level, channel, nextTicket(channel));
    return result ?? { stale: true };
  },

  // Today's training session (stable for the day).
  'GET /api/train/session': async () => planSession(bankNow(), progress),

  // Streak, reviews due, lessons and per-concept puzzle progress.
  'GET /api/train/progress': async () => progressReport(bankNow(), progress),
  // The progress page: activity by day, the level's history, strengths and weaknesses.
  'GET /api/progress/stats': async () => progressStats(bankNow(), progress),
  // Keep going (R1): another 10 minutes of positions never answered.
  'GET /api/train/more': async () => planSession(bankNow(), progress, new Date(), { extra: true }),

  // An answer to a puzzle. Body: { itemId, correct, ms, answer, cardId? }
  'POST /api/train/attempt': async (req) => {
    const body = await readJson(req);
    if (typeof body.itemId !== 'string' || typeof body.correct !== 'boolean' || typeof body.ms !== 'number') {
      throw new HttpError(400, 'need itemId, correct, ms');
    }
    if (body.cardId !== undefined && typeof body.cardId !== 'string') throw new HttpError(400, 'cardId must be a string');
    // cardId: the review card this fresh position stood in for.
    const r = recordAnswer(bankNow(), progress, { itemId: body.itemId, correct: body.correct, ms: body.ms, answer: String(body.answer ?? ''), cardId: body.cardId });
    return { ...r, mastered: checkMastery(bankNow(), progress, body.itemId) };
  },

  // A first try at a warm-up "click every legal move", for the board-vision focus. Body: { board, picked: ['c3', …] }
  'POST /api/train/vision': async (req) => {
    const body = await readJson(req);
    const board = validBoard(body.board);
    if (!Array.isArray(body.picked) || !body.picked.every((s: unknown) => typeof s === 'string' && /^[a-h][1-8]$/.test(s))) throw new HttpError(400, 'picked must be squares');
    progress.recordVision(board, body.picked as string[]);
    return { ok: true };
  },

  // A day's training so far on the session's clock (pauses left out), as the browser keeps it. Body: { day, ms }
  'POST /api/train/time': async (req) => {
    const body = await readJson(req);
    const ms = Number(body.ms);
    const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    if (typeof body.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.day) || body.day > tomorrow || !Number.isFinite(ms) || ms < 0 || ms > 12 * 3600_000) throw new HttpError(400, 'need a day and ms');
    progress.recordSessionDay(body.day, ms);
    return { ok: true };
  },

  // A counting lesson seen (src/core/endgame.ts). Body: { depth }
  'POST /api/train/endgame-lesson': async (req) => {
    const body = await readJson(req);
    const depth = Number(body.depth);
    if (!Number.isInteger(depth) || depth < 1 || depth > 64) throw new HttpError(400, 'need a depth');
    recordEndgameTaught(progress, depth);
    return { ok: true };
  },

  // A finished drill set. Body: { kind: 'legal-moves' | 'flips' | 'endgame', correct, total, ms }
  'POST /api/train/drill': async (req) => {
    const body = await readJson(req);
    const correct = Number(body.correct);
    const total = Number(body.total);
    const ms = Number(body.ms);
    if (![correct, total, ms].every(Number.isFinite) || total < 0 || correct < 0 || correct > total) throw new HttpError(400, 'bad counts');
    if (body.kind === 'endgame') return { empties: recordEndgame(progress, correct, total, ms) };
    if (body.kind === 'reading') return { plies: recordReading(progress, correct, total, ms) };
    if (body.kind !== 'legal-moves' && body.kind !== 'flips') throw new HttpError(400, 'unknown drill');
    progress.recordDrill(body.kind, correct, total, ms);
    return { ok: true };
  },

  // A first try at a guess-the-move position, scored from the pool's values. Body: { board, move, ms }
  // A guess-the-move, lens, endgame or opening answer. Body: { board, move, ms, reply?, lens?, endgame?, count?, opening? }: reply
  // is the opponent's move you expected (or null); lens is the lens a lens position came from; endgame marks an endgame
  // position, and count is the discs you counted for yourself after your move.
  'POST /api/train/judgment': async (req) => {
    const body = await readJson(req);
    const ms = Number(body.ms);
    const bank = bankNow();
    const lens = typeof body.lens === 'string' ? bank.lenses?.find((l) => l.id === body.lens) : undefined;
    const lensPosition = lens?.positions.find((p) => p.board === body.board);
    const endgame = body.endgame === true ? bank.endgames?.positions.find((p) => p.board === body.board) : undefined;
    const opening = body.opening === true ? bank.openings?.find((p) => p.board === body.board) : undefined;
    const position = lensPosition ?? endgame ?? opening ?? (typeof body.board === 'string' && !body.lens && !body.endgame && !body.opening ? bank.judgment?.find((j) => j.board === body.board) : undefined);
    if (!position) throw new HttpError(400, 'unknown position');
    const move = typeof body.move === 'string' ? body.move : '';
    if (lossOf(position.values, move) === null || !Number.isFinite(ms)) throw new HttpError(400, 'need a legal move and ms');
    const as = lensPosition ? { lens: { id: lens!.id, kind: lensPosition.kind, moves: lensPosition.moves, labelled: body.labelled === true } }
      : opening ? { opening: { repertoire: opening.rank <= repertoireSize(progress) ? opening.repertoire : null } }
      : { endgame: !!endgame, count: typeof body.count === 'number' && Number.isInteger(body.count) && body.count >= 0 && body.count <= 64 ? body.count : null };
    return answerPosition(progress, position, move, typeof body.reply === 'string' ? body.reply : null, ms, coachValues, new Date(), as);
  },

  // A guess at a master game's move. Body: { key, index, move }: index is the guess's place in the game.
  'POST /api/train/master': async (req) => {
    const body = await readJson(req);
    const game = typeof body.key === 'string' ? bankNow().masters?.find((g) => g.key === body.key) : undefined;
    const index = Number(body.index);
    if (!game || !Number.isInteger(index) || !game.guesses[index]) throw new HttpError(400, 'unknown master game or guess');
    if (typeof body.move !== 'string' || game.guesses[index]!.values[body.move] === undefined) throw new HttpError(400, 'need a legal move');
    return answerMaster(progress, game, index, body.move, coachValues);
  },

  // A move in an opening line, on your repertoire's position: a miss becomes a review card. Body: { board, move }.
  'POST /api/train/repertoire': async (req) => {
    const body = await readJson(req);
    const position = typeof body.board === 'string' ? bankNow().openings?.find((p) => p.board === body.board) : undefined;
    if (!position?.repertoire || position.rank > repertoireSize(progress)) throw new HttpError(400, 'not a position in your repertoire');
    if (typeof body.move !== 'string' || lossOf(position.values, body.move) === null) throw new HttpError(400, 'need a legal move');
    return { repertoire: position.repertoire, ...answerRepertoire(progress, position, body.move) };
  },

  // A two-choice trial's answer. Body: { board, picked, ms }.
  'POST /api/train/trial': async (req) => {
    const body = await readJson(req);
    const trial = typeof body.board === 'string' ? bankNow().trials?.find((t) => t.board === body.board) : undefined;
    const ms = Number(body.ms);
    if (!trial) throw new HttpError(400, 'unknown trial');
    if ((body.picked !== trial.best && body.picked !== trial.mistake) || !Number.isFinite(ms)) throw new HttpError(400, 'need one of the two moves and ms');
    const correct = body.picked === trial.best;
    return { correct, recorded: progress.recordTrial({ board: trial.board, picked: body.picked, correct, ms }) };
  },

  // The best play after a move, to see how its loss shows. Body: { board, move, plies? }. Moves, 'pass' for a pass.
  'POST /api/train/line': async (req) => {
    const body = await readJson(req);
    const pos = fromEngineBoard(validBoard(body.board));
    const move = typeof body.move === 'string' && /^[a-h][1-8]$/.test(body.move) ? parseSquare(body.move) : -1;
    if (!legalMoves(pos).includes(move)) throw new HttpError(400, 'need a legal move');
    // As far as your middlegame stage shows (B11), or as asked: up to the end of an endgame.
    const plies = Math.min(14, Math.max(1, Number(body.plies ?? stageOf(middlegameLevel(progress)).replyPlies) || 4));
    return { line: (await bestLine(pos, move, plies, coachValues)).map((m) => (m === null ? 'pass' : squareName(m))) };
  },

  // The first-visit check is over. Body: { itemIds } (the questions asked), or { skip: true }.
  'POST /api/train/placement': async (req) => {
    const body = await readJson(req);
    if (body.skip === true) return { results: finishPlacement(bankNow(), progress, null) };
    if (!Array.isArray(body.itemIds) || body.itemIds.length > 30) throw new HttpError(400, 'need itemIds');
    return { results: finishPlacement(bankNow(), progress, body.itemIds.map(String)) };
  },

  // A lesson finished. Body: { lessonId }
  'POST /api/train/lesson': async (req) => {
    const body = await readJson(req);
    if (!UNITS.some((u) => u.id === body.lessonId) && !READINGS.some((r) => r.id === body.lessonId)) throw new HttpError(400, 'unknown lesson');
    progress.completeLesson(String(body.lessonId));
    return { ok: true };
  },

  // --- Coached games (docs/plans/04-coached-games.md) ---

  // Which units the coach is testing, and the bot's strength.
  'GET /api/coach/state': async () => ({
    active: activeUnits().map((s) => ({ id: s.id, title: s.title })),
    strength: coachStrength(progress),
    gamesThisWeek: progress.gamesSince(new Date(Date.now() - 7 * 864e5)),
    wheels: wheelDefaults(progress.mastered()),
    games: progress.gameHistory(),
    // Once S1 is done, games are played as in a tournament: no hints, on a clock (docs/plans/12-coach-review.md).
    hintFree: unitStates(bankNow(), progress).every((s) => s.status === 'mastered' || s.status === 'done'),
    // Once the legal-moves unit is done, no dots: finding your moves is the practice (docs/plans/13-coach-review.md).
    findMoves: unitStates(bankNow(), progress).some((s) => s.id === 'legal-moves' && (s.status === 'mastered' || s.status === 'done')),
    colours: progress.recentColours(),
  }),

  // The bot's move. Body: { board, ply, lastSetupPly, setups }
  'POST /api/coach/bot': async (req) => {
    const body = await readJson(req);
    const pos = fromEngineBoard(validBoard(body.board));
    if (legalMoves(pos).length === 0) throw new HttpError(400, 'no legal move');
    const setups = Array.isArray(body.setups) ? body.setups.map(String) : [];
    const r = await botMove(pos, {
      ply: Number(body.ply) || 0, strength: coachStrength(progress), lastSetupPly: Number(body.lastSetupPly ?? -99), setups,
    }, targets(activeUnits()), coachValues);
    return { move: squareName(r.move), setup: r.setup };
  },

  // Your move, before it's played. Body: { board, move, ply, gameId, attempt }
  'POST /api/coach/check': async (req) => {
    const body = await readJson(req);
    const board = validBoard(body.board);
    const pos = fromEngineBoard(board);
    const move = parseSquare(String(body.move));
    if (!legalMoves(pos).includes(move)) throw new HttpError(400, 'illegal move');
    const ply = Number(body.ply) || 0;
    const { judgement, opp } = await checkMove(pos, move, activeUnits().map((s) => s.id), ply, coachValues);
    if (body.attempt === 1 && opp && judgement.verdict !== 'none') {
      // A check the training wheels gave away doesn't count; a miss still becomes a review card.
      if (!assistedUnits(body.wheels).includes(opp.unit)) {
        progress.recordCheck({ gameId: String(body.gameId), ply, unit: opp.unit, verdict: judgement.verdict, board, move: squareName(move) });
      }
      if (judgement.verdict === 'miss') progress.addGameItem(gameItem(pos, opp, move));
    }
    return judgement;
  },

  // A finished game. Body: { gameId, color, moves, mine, theirs }
  'POST /api/coach/game': async (req) => {
    const body = await readJson(req);
    const mine = Number(body.mine);
    const theirs = Number(body.theirs);
    if (typeof body.gameId !== 'string' || (body.color !== 'black' && body.color !== 'white') || !Number.isFinite(mine) || !Number.isFinite(theirs)) {
      throw new HttpError(400, 'need gameId, color, mine, theirs');
    }
    const strength = coachStrength(progress);
    if (!progress.recordGame({ id: body.gameId, color: body.color, strength, moves: String(body.moves ?? ''), mine, theirs })) {
      return { strength, previous: strength };
    }
    return updateStrength(progress, mine, theirs);
  },

  // Your biggest mistakes in a finished game (stored, so asking again is instant). Body: { gameId, color, moves }
  'POST /api/coach/review': async (req) => {
    const body = await readJson(req);
    if (typeof body.gameId !== 'string' || (body.color !== 'black' && body.color !== 'white')) throw new HttpError(400, 'need gameId, color');
    return reviewOnce(body.gameId, body.color, String(body.moves ?? ''));
  },

  // A game played elsewhere (FlipSight's "Copy Moves"), reviewed like a coached game (B8). Body: { moves, color,
  // opponent?, rating? }. It doesn't move the coach bot's strength.
  'POST /api/games/import': async (req) => {
    const body = await readJson(req);
    const color = body.color === 'black' || body.color === 'white' ? body.color : null;
    if (!color) throw new HttpError(400, 'need your colour');
    let read;
    try { read = readGame(String(body.moves ?? ''), color); } catch (e) { throw new HttpError(400, `those moves don’t make a legal game: ${e instanceof Error ? e.message : e}`); }
    if (read.plies < 10) throw new HttpError(400, 'paste the whole game: at least 10 moves');
    const { moves, mine, theirs, over } = read;
    const id = `import-${createHash('sha1').update(`${moves}|${color}`).digest('hex').slice(0, 12)}`;
    const opponent = typeof body.opponent === 'string' && body.opponent.trim() ? body.opponent.trim().slice(0, 40) : null;
    const rating = Number.isFinite(Number(body.rating)) && Number(body.rating) > 0 ? Math.round(Number(body.rating)) : null;
    progress.recordGame({ id, color, strength: 0, moves, mine, theirs, source: 'flipsight', opponent, opponentRating: rating });
    return { gameId: id, moves, mine, theirs, over, review: await reviewOnce(id, color, moves) };
  },

  // A whole game's positions, for the evaluation graph. Body: { boards: string[], level, channel? }
  'POST /api/analyze-line': async (req) => {
    const body = await readJson(req);
    if (!Array.isArray(body.boards) || body.boards.length > 130) throw new HttpError(400, 'bad boards');
    const boards = body.boards.map(validBoard);
    const level = validLevel(body.level);
    const channel = typeof body.channel === 'string' ? body.channel : 'line';
    const ticket = nextTicket(channel);
    const results: Analysis[] = [];
    for (const board of boards) {
      const a = await analyze(background, board, level, channel, ticket);
      if (!a) return { stale: true };
      results.push(a);
    }
    return { results };
  },
};

const MIME: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain',
};

function serveStatic(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let file = path.join(DIST, path.normalize(url.pathname));
  if (!file.startsWith(DIST) || !existsSync(file) || url.pathname === '/') file = path.join(DIST, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(404).end('Not built. Use `npm run dev`, or `npm run build` then `npm start`.');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}

createServer(async (req, res) => {
  const route = routes[`${req.method} ${(req.url ?? '').split('?')[0]}`];
  if (!route) return serveStatic(req, res);
  try {
    send(res, 200, await route(req));
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    send(res, status, { error: e instanceof Error ? e.message : String(e) });
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Othello trainer server on http://127.0.0.1:${PORT}`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    interactive.stop();
    background.stop();
    progress.close();
    process.exit(0);
  });
}
