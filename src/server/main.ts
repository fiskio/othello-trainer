import { createReadStream, existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine, type Analysis } from './engine.ts';
import { Progress } from './progress.ts';
import { checkMastery, coachStrength, finishPlacement, loadBank, planSession, progressReport, recordEndgame, unitStates, withGameItems } from './session.ts';
import { botMove, checkMove, gameItem, reviewGame, targets, updateStrength, type Mistake, type ValuesFn } from './coach.ts';
import { BLACK, WHITE, legalMoves } from '../core/board.ts';
import { UNITS } from '../core/curriculum.ts';
import { fromEngineBoard, parseSquare, squareName } from '../core/notation.ts';
import { lossOf } from '../core/judgment.ts';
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
const loadAll = () => loadBank(BANK_DIR, PRACTICE_FILE, JUDGMENT_FILE);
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

  // An answer to a puzzle. Body: { itemId, correct, ms, answer, cardId? }
  'POST /api/train/attempt': async (req) => {
    const body = await readJson(req);
    if (typeof body.itemId !== 'string' || typeof body.correct !== 'boolean' || typeof body.ms !== 'number') {
      throw new HttpError(400, 'need itemId, correct, ms');
    }
    if (body.cardId !== undefined && typeof body.cardId !== 'string') throw new HttpError(400, 'cardId must be a string');
    // cardId: the review card this fresh position stood in for.
    const r = progress.recordAttempt({ itemId: body.itemId, correct: body.correct, ms: body.ms, answer: String(body.answer ?? ''), cardId: body.cardId });
    return { ...r, mastered: checkMastery(bankNow(), progress, body.itemId) };
  },

  // A finished drill set. Body: { kind: 'legal-moves' | 'flips' | 'endgame', correct, total, ms }
  'POST /api/train/drill': async (req) => {
    const body = await readJson(req);
    const correct = Number(body.correct);
    const total = Number(body.total);
    const ms = Number(body.ms);
    if (![correct, total, ms].every(Number.isFinite) || total < 0 || correct < 0 || correct > total) throw new HttpError(400, 'bad counts');
    if (body.kind === 'endgame') return { empties: recordEndgame(progress, correct, total, ms) };
    if (body.kind !== 'legal-moves' && body.kind !== 'flips') throw new HttpError(400, 'unknown drill');
    progress.recordDrill(body.kind, correct, total, ms);
    return { ok: true };
  },

  // A first try at a guess-the-move position, scored from the pool's values. Body: { board, move, ms }
  'POST /api/train/judgment': async (req) => {
    const body = await readJson(req);
    const ms = Number(body.ms);
    const position = typeof body.board === 'string' ? bankNow().judgment?.find((j) => j.board === body.board) : undefined;
    if (!position) throw new HttpError(400, 'unknown position');
    const move = typeof body.move === 'string' ? body.move : '';
    const loss = lossOf(position.values, move);
    if (loss === null || !Number.isFinite(ms)) throw new HttpError(400, 'need a legal move and ms');
    return { loss, recorded: progress.recordJudgment({ board: position.board, move, loss, ms }) };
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
    if (!UNITS.some((u) => u.id === body.lessonId)) throw new HttpError(400, 'unknown lesson');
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
    type Review = { avgLoss: number | null; mistakes: Mistake[] };
    const losses = progress.losses().filter((l) => l.gameId !== body.gameId);
    const previous = losses.at(-1)?.avgLoss ?? null;
    const saved = progress.review<Review>(body.gameId);
    if (saved) return { ...saved, previous };
    let r;
    try {
      r = await reviewGame(String(body.moves ?? ''), body.color === 'black' ? BLACK : WHITE, unitStates(bankNow(), progress), coachValues);
    } catch (e) {
      throw new HttpError(400, `bad game: ${e instanceof Error ? e.message : e}`);
    }
    for (const item of r.items) progress.addGameItem(item);
    progress.saveReview(body.gameId, r.avgLoss, { avgLoss: r.avgLoss, mistakes: r.mistakes });
    return { avgLoss: r.avgLoss, mistakes: r.mistakes, previous };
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
