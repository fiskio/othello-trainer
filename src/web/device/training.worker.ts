/**
 * The trainer on the device (docs/plans/14-slices.md, V1): the same routes the Node server serves (src/server/routes.ts),
 * over the progress store in SQLite's WebAssembly build and the bank's files, with Egaroucid in a worker of its own.
 *
 * Message in: { id, key: 'POST /api/train/judgment', body }. Message out: { id, result } or { id, error }, after any
 * { id, partial } a route sends before its answer (a line's moves, as they're found).
 */
import type { Analysis } from '../../server/engine.ts';
import { makeAnalysis } from '../../server/analysis.ts';
import { HttpError, makeRoutes, type Routes } from '../../server/routes.ts';
import { Progress, type Db } from '../../server/progress.ts';
import { bankFrom, withGameItems, type BankFiles } from '../../server/session.ts';
import { checkProgressDb, PROGRESS_DB, replaceProgressDb, summarize } from './import.ts';
import { openDeviceStore } from './sqliteDb.ts';

const post = (m: unknown) => (self as unknown as { postMessage(m: unknown): void }).postMessage(m);

// --- The engine, in its own worker: one search at a time, answered in order. The page starts it and hands this worker
// a port to it (client.ts): a worker started by a worker doesn't read the offline files, so it couldn't load offline.
const searches = new Map<number, { resolve: (a: Analysis) => void; reject: (e: Error) => void }>();
let nextSearch = 1;
let connect: (port: MessagePort) => void;
const engine = new Promise<MessagePort>((resolve) => { connect = resolve; });
void engine.then((port) => {
  port.onmessage = ({ data }: MessageEvent<{ id: number; analysis?: Analysis; error?: string }>) => {
    const s = searches.get(data.id);
    searches.delete(data.id);
    if (data.analysis) s?.resolve(data.analysis);
    else s?.reject(new Error(data.error ?? 'engine error'));
  };
});
// An engine worker that fails to load or crashes answers nothing (the page says so): fail the searches waiting on it,
// and every later one.
let engineFailed: Error | null = null;
function failEngine(message: string) {
  engineFailed = new Error(`the engine failed: ${message || 'could not load'}`);
  const pending = [...searches.values()];
  searches.clear();
  for (const s of pending) s.reject(engineFailed);
}
const search = (board: string, level: number) => new Promise<Analysis>((resolve, reject) => {
  if (engineFailed) return reject(engineFailed);
  const id = nextSearch++;
  searches.set(id, { resolve, reject });
  void engine.then((port) => port.postMessage({ id, board, level }));
});

// --- The bank's files, as the build copies them under /banks/ (scripts/device/assets.mjs). Each is optional.
async function json<T>(name: string): Promise<T | undefined> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}banks/${name}`);
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return undefined;
    return (await res.json()) as T;
  } catch (e) {
    console.warn(`bank file ${name} not loaded: ${e instanceof Error ? e.message : e}`);
    return undefined;
  }
}

async function loadFiles(): Promise<BankFiles> {
  const [bookPuzzles, diagrams, practice, judgment, trials, lenses, endgames, openings, masters, replies] = await Promise.all([
    json<BankFiles['bookPuzzles']>('puzzles.json'), json<BankFiles['diagrams']>('diagrams.json'),
    json<BankFiles['practice']>('items.json'), json<BankFiles['judgment']>('judgment.json'),
    json<BankFiles['trials']>('trials.json'), json<BankFiles['lenses']>('lenses.json'),
    json<BankFiles['endgames']>('endgames.json'), json<BankFiles['openings']>('openings.json'),
    json<BankFiles['masters']>('masters.json'), json<BankFiles['replies']>('replies.json'),
  ]);
  return { bookPuzzles, diagrams, practice, judgment, trials, lenses, endgames, openings, masters, replies };
}

// --- The record and the routes over it. An import replaces the record, and the routes are built again over the new one.
const store = openDeviceStore();
const files = loadFiles();
let db: Promise<Db> = store.then((s) => s.open(PROGRESS_DB));
let progress: Promise<Progress> = db.then((d) => new Progress(d));

async function build(): Promise<Routes> {
  const [p, f] = await Promise.all([progress, files]);
  const bank = bankFrom(f);
  // The device has one engine: interactive and background searches share its queue.
  const engine = makeAnalysis({ interactive: search, background: search });
  // "Play it out" past the stored first move at level 12: about half a second a move on the Pixel, at 16 several.
  return makeRoutes({ progress: p, bankNow: () => withGameItems(bank, p), engine, playOutLevel: 12 });
}
let ready = build();

// Replace this browser's record with `bytes`, a copy of progress.db. One import at a time: they share the scratch copy.
async function importRecord(bytes: Uint8Array) {
  const s = await store;
  const summary = await checkProgressDb(s, bytes); // throws, leaving the record alone, unless it's a training record
  await ready.catch(() => undefined); // let routes being built over the old record finish first
  const replaced = replaceProgressDb(s, await db, bytes);
  // A failed replacement puts the old bytes back: reopen them, so the device keeps working.
  db = replaced.catch(() => s.open(PROGRESS_DB));
  progress = db.then((d) => new Progress(d));
  ready = build();
  await replaced;
  await ready;
  return summary;
}
let importing: Promise<unknown> = Promise.resolve();

// Routes only the device has. They don't wait for the bank.
const deviceRoutes: Routes = {
  // What this browser's record holds: the first run offers an import while it's empty.
  'GET /api/device/record': async () => summarize(await progress),
  // Body: { bytes: ArrayBuffer }.
  'POST /api/device/import': async (body) => {
    const bytes = body.bytes;
    if (!(bytes instanceof ArrayBuffer)) throw new HttpError(400, 'bytes must be an ArrayBuffer');
    const run = importing.catch(() => undefined).then(() => importRecord(new Uint8Array(bytes)));
    importing = run;
    return run;
  },
};

self.onmessage = async ({ data }: MessageEvent<{ id: number; key: string; body?: Record<string, unknown> } | { enginePort: MessagePort } | { engineFailed: string }>) => {
  if ('enginePort' in data) return connect(data.enginePort);
  if ('engineFailed' in data) return failEngine(data.engineFailed);
  try {
    const route = deviceRoutes[data.key] ?? (await ready)[data.key];
    if (!route) throw new HttpError(404, `no route for ${data.key}`);
    post({ id: data.id, result: await route(data.body ?? {}, (partial) => post({ id: data.id, partial })) });
  } catch (e) {
    post({ id: data.id, error: e instanceof Error ? e.message : String(e) });
  }
};
