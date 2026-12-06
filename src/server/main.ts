import { createReadStream, existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine, type Analysis } from './engine.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BIN_DIR = path.join(ROOT, 'engine/egaroucid/bin');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 8787);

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
    process.exit(0);
  });
}
