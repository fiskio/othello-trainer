import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine } from './engine.ts';
import { openProgress } from './progressNode.ts';
import { loadBank } from './bankFiles.ts';
import { withGameItems } from './session.ts';
import { makeAnalysis } from './analysis.ts';
import { HttpError, makeRoutes } from './routes.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BIN_DIR = path.join(ROOT, 'engine/egaroucid/bin');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 8787);
const PRIVATE = path.join(ROOT, 'data/private');

// Your training history, and the puzzle bank made from the books (both private, both optional:
// without the bank the trainer says how to build it).
const progress = openProgress(process.env.PROGRESS_DB ?? path.join(PRIVATE, 'progress.db'));
const BANK_DIR = path.join(PRIVATE, 'bank');
const PRACTICE_FILE = path.join(ROOT, 'data/practice/items.json');
const JUDGMENT_FILE = path.join(ROOT, 'data/practice/judgment.json');
const TRIALS_FILE = path.join(ROOT, 'data/practice/trials.json');
const LENSES_FILE = path.join(ROOT, 'data/practice/lenses.json');
const ENDGAMES_FILE = path.join(ROOT, 'data/practice/endgames.json');
const OPENINGS_FILE = path.join(ROOT, 'data/practice/openings.json');
const MASTERS_FILE = path.join(ROOT, 'data/practice/masters.json');
// Stored replies (scripts/practice/replies.ts): rewritten every few minutes while they're being worked out.
const REPLIES_FILE = path.join(ROOT, 'data/practice/replies.json');
// 0 while there's no file (also when it's removed between the check and the stat).
const repliesTime = () => statSync(REPLIES_FILE, { throwIfNoEntry: false })?.mtimeMs ?? 0;
let repliesLoaded = repliesTime();
const loadAll = () => loadBank(BANK_DIR, PRACTICE_FILE, JUDGMENT_FILE, TRIALS_FILE, LENSES_FILE, ENDGAMES_FILE, OPENINGS_FILE, MASTERS_FILE, REPLIES_FILE);
let books = loadAll();
/** The bank plus positions you missed in coached games (they change as you play). */
const bankNow = () => {
  // Pick up a bank built while the server runs, without re-reading the files on every request.
  const booksBuilt = !books.hasBooks && existsSync(path.join(BANK_DIR, 'puzzles.json')) && existsSync(path.join(BANK_DIR, 'diagrams.json'));
  const repliesNow = repliesTime();
  if (booksBuilt || (!books.available && existsSync(PRACTICE_FILE)) || repliesNow !== repliesLoaded) {
    books = loadAll();
    repliesLoaded = repliesNow; // only once loaded: a file that failed to load is tried again on the next request
  }
  return withGameItems(books, progress);
};

// Interactive requests get most of the CPU; whole-game analysis runs on a second process.
const interactive = new Engine({ binDir: BIN_DIR, threads: 8 });
const background = new Engine({ binDir: BIN_DIR, threads: 2 });
const engine = makeAnalysis({
  interactive: (board, level) => interactive.analyze(board, level),
  background: (board, level) => background.analyze(board, level),
});

// The API (routes.ts), served over HTTP: the same routes run in the browser's worker in the device build.
const routes = makeRoutes({ progress, bankNow, engine, ready: () => interactive.ready });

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
    send(res, 200, await route(req.method === 'POST' ? await readJson(req) : {}));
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
