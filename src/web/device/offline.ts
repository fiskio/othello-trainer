/**
 * The page's side of the service worker (sw.ts; docs/plans/14-slices.md, V5): register it, wait for the first install
 * with its progress, hear when a new version is ready, switch to it, and notice when the host's login has lapsed.
 */
import type { OfflineMessage } from './sw.ts';

/** What the update bar shows: nothing, a new version to switch to, or a lapsed login holding updates back. */
export type UpdateState = 'none' | 'ready' | 'signin';

const supported = () => 'serviceWorker' in navigator && !import.meta.env.DEV;
const base = import.meta.env.BASE_URL;
let registration: Promise<ServiceWorkerRegistration | null> | null = null;

function register(): Promise<ServiceWorkerRegistration | null> {
  // A classic worker, not a module: Chrome fetches a module service worker's script without cookies, so behind
  // Cloudflare Access it gets the login's redirect instead, and a worker behind a redirect can't be registered.
  registration ??= supported()
    ? navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch((e: unknown) => {
      console.warn(`no offline files: ${e instanceof Error ? e.message : e}`);
      return null;
    })
    : Promise.resolve(null);
  return registration;
}

/** Whether the trainer still has to be downloaded: no service worker controls the page yet. */
export function needsFirstInstall(): boolean {
  return supported() && !navigator.serviceWorker.controller;
}

/**
 * The first install: resolves once the service worker has every file and controls the page, so the trainer's workers
 * read their files from it. `progress` hears bytes done and the total; a failed install rejects.
 */
export function firstInstall(progress: (done: number, total: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const channel = new BroadcastChannel('othello-trainer-offline');
    const finish = (err?: Error) => {
      channel.close();
      if (err) reject(err);
      else resolve();
    };
    channel.onmessage = ({ data }: MessageEvent<OfflineMessage>) => {
      if (data.type === 'progress') progress(data.done, data.total);
      if (data.type === 'failed') finish(new Error(data.error));
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => finish(), { once: true });
    void register().then((reg) => {
      if (!reg) finish(new Error('this browser can’t keep the trainer for use without a signal'));
      else if (navigator.serviceWorker.controller) finish();
    });
  });
}

/** Asks the browser to keep the record and the offline files when space runs low (it may say no; nothing to do then). */
export function keepStorage() {
  void navigator.storage?.persist?.().catch(() => false);
}

/**
 * Watches for updates: a new version installed and waiting ('ready'), or the host's login lapsed ('signin'). Checks when
 * the page opens, comes back into view, or gets a signal back, and every half hour. Returns a function that stops it.
 */
export function watchUpdates(onState: (s: UpdateState) => void): () => void {
  let stopped = false;
  let state: UpdateState = 'none';
  const set = (s: UpdateState) => {
    if (!stopped && s !== state) onState((state = s));
  };
  const check = async () => {
    const reg = await register();
    if (!reg || stopped) return;
    if (reg.waiting && navigator.serviceWorker.controller) return set('ready');
    // A lapsed login sends every request to the login page: the list of files comes back as a redirect.
    try {
      const res = await fetch(`${base}files.json`, { cache: 'no-store', redirect: 'manual' });
      if (res.type === 'opaqueredirect') return set('signin');
      if (res.ok && state === 'signin') set('none');
    } catch {
      return; // no signal: nothing to say
    }
    await reg.update().catch(() => undefined);
  };
  void register().then((reg) => {
    if (!reg) return;
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) set('ready');
      });
    });
  });
  const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
  const onOnline = () => void check();
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  const timer = setInterval(() => void check(), 30 * 60_000);
  void check();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onOnline);
    clearInterval(timer);
  };
}

/** Switches to the waiting version: it takes over, and the page reloads with it. */
export async function applyUpdate() {
  const reg = await register();
  if (!reg?.waiting) return location.reload();
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  reg.waiting.postMessage({ type: 'skip-waiting' });
}
