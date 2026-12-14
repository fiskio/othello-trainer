/**
 * The trainer on the device (docs/plans/14-slices.md, V1): the same routes the Node server serves (src/server/routes.ts),
 * over the progress store in SQLite's WebAssembly build and the bank's files, with Egaroucid in a worker of its own.
 *
 * Message in: { id, key: 'POST /api/train/judgment', body }. Message out: { id, result } or { id, error }.
 */
import type { Analysis } from '../../server/engine.ts';
import { makeAnalysis } from '../../server/analysis.ts';
import { HttpError, makeRoutes } from '../../server/routes.ts';
import { Progress } from '../../server/progress.ts';
import { bankFrom, withGameItems, type BankFiles } from '../../server/session.ts';
import { openDeviceDb } from './sqliteDb.ts';

const post = (m: unknown) => (self as unknown as { postMessage(m: unknown): void }).postMessage(m);

// --- The engine, in its own worker: one search at a time, answered in order.
const engineWorker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
const searches = new Map<number, { resolve: (a: Analysis) => void; reject: (e: Error) => void }>();
let nextSearch = 1;
engineWorker.onmessage = ({ data }: MessageEvent<{ id: number; analysis?: Analysis; error?: string }>) => {
  const s = searches.get(data.id);
  searches.delete(data.id);
  if (data.analysis) s?.resolve(data.analysis);
  else s?.reject(new Error(data.error ?? 'engine error'));
};
// An engine worker that fails to load or crashes answers nothing: fail the searches waiting on it, and every later one.
let engineFailed: Error | null = null;
engineWorker.onerror = (e) => {
  e.preventDefault();
  engineFailed = new Error(`the engine failed: ${e.message || 'could not load'}`);
  const pending = [...searches.values()];
  searches.clear();
  for (const s of pending) s.reject(engineFailed);
};
const search = (board: string, level: number) => new Promise<Analysis>((resolve, reject) => {
  if (engineFailed) return reject(engineFailed);
  const id = nextSearch++;
  searches.set(id, { resolve, reject });
  engineWorker.postMessage({ id, board, level });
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
  const [bookPuzzles, diagrams, practice, judgment, trials, lenses, endgames, openings, masters] = await Promise.all([
    json<BankFiles['bookPuzzles']>('puzzles.json'), json<BankFiles['diagrams']>('diagrams.json'),
    json<BankFiles['practice']>('items.json'), json<BankFiles['judgment']>('judgment.json'),
    json<BankFiles['trials']>('trials.json'), json<BankFiles['lenses']>('lenses.json'),
    json<BankFiles['endgames']>('endgames.json'), json<BankFiles['openings']>('openings.json'),
    json<BankFiles['masters']>('masters.json'),
  ]);
  return { bookPuzzles, diagrams, practice, judgment, trials, lenses, endgames, openings, masters };
}

async function start() {
  const [db, files] = await Promise.all([openDeviceDb(), loadFiles()]);
  const progress = new Progress(db);
  const bank = bankFrom(files);
  // The device has one engine: interactive and background searches share its queue.
  const engine = makeAnalysis({ interactive: search, background: search });
  return makeRoutes({ progress, bankNow: () => withGameItems(bank, progress), engine });
}

const ready = start();
self.onmessage = async ({ data }: MessageEvent<{ id: number; key: string; body?: Record<string, unknown> }>) => {
  try {
    const routes = await ready;
    const route = routes[data.key];
    if (!route) throw new HttpError(404, `no route for ${data.key}`);
    post({ id: data.id, result: await route(data.body ?? {}) });
  } catch (e) {
    post({ id: data.id, error: e instanceof Error ? e.message : String(e) });
  }
};
