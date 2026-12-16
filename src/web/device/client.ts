/**
 * The page's side of the device build: API calls go to the training worker instead of the Node server. The worker
 * starts on the first call.
 */
let worker: Worker | null = null;
const calls = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; partial?: (v: unknown) => void }>();
let nextCall = 1;

function trainingWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./training.worker.ts', import.meta.url), { type: 'module' });
  // The engine gets a worker of its own, started here so it reads the offline files too (a worker started by a worker
  // doesn't), and a channel to the training worker, which sends it the searches.
  const engine = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
  const channel = new MessageChannel();
  engine.postMessage({ port: channel.port1 }, [channel.port1]);
  worker.postMessage({ enginePort: channel.port2 }, [channel.port2]);
  const training = worker;
  engine.onerror = (e) => {
    e.preventDefault();
    training.postMessage({ engineFailed: e.message || 'could not load' });
  };
  worker.onmessage = ({ data }: MessageEvent<{ id: number; result?: unknown; partial?: unknown; error?: string }>) => {
    const c = calls.get(data.id);
    if ('partial' in data) return c?.partial?.(data.partial);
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
    engine.terminate();
    worker = null;
    for (const c of pending) c.reject(new Error(`the training worker failed: ${e.message || 'could not load'}`));
  };
  return worker;
}

/** Heard after each training write (a POST outside /api/device/): sync uses it to send new rows soon. */
const writeListeners = new Set<() => void>();
export function onWrite(listener: () => void): () => void {
  writeListeners.add(listener);
  return () => writeListeners.delete(listener);
}

/**
 * One API call, e.g. deviceCall('POST', '/api/train/judgment', { board, move, ms }). `partial` hears what the route
 * sends before its answer.
 */
export function deviceCall<T>(method: 'GET' | 'POST', url: string, body?: unknown, partial?: (v: T) => void): Promise<T> {
  const call = new Promise<T>((resolve, reject) => {
    const id = nextCall++;
    calls.set(id, { resolve: resolve as (v: unknown) => void, reject, partial: partial as ((v: unknown) => void) | undefined });
    trainingWorker().postMessage({ id, key: `${method} ${url}`, body });
  });
  if (method === 'POST' && !url.startsWith('/api/device/')) void call.then(() => { for (const l of writeListeners) l(); }, () => undefined);
  return call;
}
