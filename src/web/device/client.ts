/**
 * The page's side of the device build: API calls go to the training worker instead of the Node server. The worker
 * starts on the first call.
 */
let worker: Worker | null = null;
const calls = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
let nextCall = 1;

function trainingWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./training.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
    const c = calls.get(data.id);
    calls.delete(data.id);
    if (data.error !== undefined) c?.reject(new Error(data.error));
    else c?.resolve(data.result);
  };
  // A worker that fails to load or crashes answers nothing: fail the calls waiting on it, and start afresh next call.
  worker.onerror = (e) => {
    e.preventDefault();
    const pending = [...calls.values()];
    calls.clear();
    worker?.terminate();
    worker = null;
    for (const c of pending) c.reject(new Error(`the training worker failed: ${e.message || 'could not load'}`));
  };
  return worker;
}

/** One API call, e.g. deviceCall('POST', '/api/train/judgment', { board, move, ms }). */
export function deviceCall<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = nextCall++;
    calls.set(id, { resolve: resolve as (v: unknown) => void, reject });
    trainingWorker().postMessage({ id, key: `${method} ${url}`, body });
  });
}
