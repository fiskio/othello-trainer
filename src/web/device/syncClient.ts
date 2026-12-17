/**
 * The page's side of sync (docs/plans/14-slices.md, V6): this device's id, when to sync, and the status the header
 * shows. The sync itself runs in the training worker, which holds the record.
 */
import { deviceCall, onWrite } from './client.ts';

export type SyncStatus =
  /** The Mac's old local copy (127.0.0.1:4173): no sync store, so whatever's done here stays here. */
  | { kind: 'elsewhere'; address: string }
  | { kind: 'synced'; last: string | null; waiting: number }
  | { kind: 'syncing'; received?: number; total?: number }
  | { kind: 'offline' | 'signin'; last: string | null; waiting: number }
  | { kind: 'error'; error: string; last: string | null; waiting: number };

export interface SyncOutcome {
  ok: boolean;
  kind?: 'offline' | 'signin' | 'store';
  error?: string;
  sent?: number;
  received?: number;
  at?: string;
  last?: string | null;
  waiting: number;
}

let store: Promise<boolean> | null = null;
/**
 * Whether this address has a sync store: the hosted app (and Cloudflare's local runner) answer /sync/hello; a build
 * served elsewhere (the Mac's preview, the walkers) doesn't, and never syncs. Without a signal, the hosted app (HTTPS)
 * is taken to have one.
 */
export function hasSyncStore(): Promise<boolean> {
  store ??= fetch(`${import.meta.env.BASE_URL}sync/hello`, { cache: 'no-store', redirect: 'manual' }).then(
    (r) => r.type === 'opaqueredirect' || (r.headers.get('content-type') ?? '').includes('application/json'),
    () => location.protocol === 'https:',
  );
  return store;
}

const DEVICE_KEY = 'othello-trainer.device';
/** This browser's id: random, kept beside the record (not in it, so an imported copy isn't the same device). */
export function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    id = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

/** Null until sync has started (no sync store: it never does, and the header shows nothing). */
let status: SyncStatus | null = null;
const listeners = new Set<(s: SyncStatus | null) => void>();
const set = (s: SyncStatus) => {
  status = s;
  for (const l of listeners) l(s);
};
export function watchSync(listener: (s: SyncStatus | null) => void): () => void {
  listeners.add(listener);
  listener(status);
  return () => listeners.delete(listener);
}

let running: Promise<SyncOutcome> | null = null;
/** Syncs now (or joins the sync already running). `progress` hears rows received of the total. */
export function syncNow(progress?: (received: number, total: number) => void): Promise<SyncOutcome> {
  if (running) return running;
  set({ kind: 'syncing' });
  // A sync that hasn't answered in a minute says so (and the next try starts afresh), instead of "Syncing…" forever.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SyncOutcome>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, kind: 'store', error: 'the sync didn’t finish within a minute: close and reopen the app', waiting: 0 }), 60_000);
  });
  running = Promise.race([late, deviceCall<SyncOutcome>('POST', '/api/device/sync', { device: deviceId() }, (p) => {
    const { received, total } = p as unknown as { received: number; total: number };
    set({ kind: 'syncing', received, total });
    progress?.(received, total);
  })]).then((r) => {
    if (r.ok) set({ kind: 'synced', last: r.at ?? null, waiting: r.waiting });
    else if (r.kind === 'offline' || r.kind === 'signin') set({ kind: r.kind, last: r.last ?? null, waiting: r.waiting });
    else set({ kind: 'error', error: r.error ?? 'sync failed', last: r.last ?? null, waiting: r.waiting });
    return r;
  }, (e: unknown) => {
    set({ kind: 'error', error: e instanceof Error ? e.message : String(e), last: null, waiting: 0 });
    return { ok: false, kind: 'store' as const, error: String(e), waiting: 0 };
  }).finally(() => {
    clearTimeout(timer);
    running = null;
  });
  return running;
}

/** The app's address, where training syncs. */
export const APP_ADDRESS = 'https://othello-trainer.othello-trainer.workers.dev/';
/** The Mac's old local copy, served on port 4173 before the app had an address of its own. */
const oldMacCopy = () => location.port === '4173';

let started = false;
/**
 * Keeps the record in step: syncs when the app opens or comes back into view, when the signal returns, half a minute
 * after training writes something, and every 15 minutes.
 */
export async function startSync() {
  if (started) return;
  started = true;
  if (!(await hasSyncStore())) {
    if (oldMacCopy()) set({ kind: 'elsewhere', address: APP_ADDRESS });
    return;
  }
  void deviceCall<{ waiting: number; last: string | null }>('GET', '/api/device/sync').then((s) => {
    if (!status || status.kind === 'synced') set({ kind: 'synced', last: s.last, waiting: s.waiting });
  }, () => undefined);
  void syncNow();
  let soon: ReturnType<typeof setTimeout> | null = null;
  onWrite(() => {
    if (soon) clearTimeout(soon);
    soon = setTimeout(() => { soon = null; void syncNow(); }, 30_000);
  });
  window.addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });
  setInterval(() => void syncNow(), 15 * 60_000);
}
