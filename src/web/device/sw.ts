/// <reference lib="webworker" />
/**
 * The device build's service worker (docs/plans/14-slices.md, V5): keeps every file the trainer needs, as listed in
 * `files.json`, so it runs without a signal, and fetches a new version's changed files in the background.
 *
 * Each version is a cache of its own. A new version installs beside the running one (copying the files that didn't
 * change, downloading the rest) and waits; the page offers "A new version is ready", and Reload switches to it.
 * The build (scripts/device/assets.mjs) writes the version into this file, so any change to the files changes it, and
 * the browser installs it.
 */
declare const self: ServiceWorkerGlobalScope;

const VERSION = '__VERSION__';
const PREFIX = 'othello-trainer-';
const CACHE = `${PREFIX}${VERSION}`;
const HASH = 'x-othello-trainer-hash';
/** Fetched from the network every time: the service worker itself and the sign-in page. */
const NETWORK_ONLY = new Set(['sw.js', 'signin.html', 'signin', '_headers']);
/** From the network when there's a signal (updates read it), else the version's own copy (the engine reads it). */
const LIST = 'files.json';

export interface FileEntry { path: string; size: number; hash: string }
export interface FilesManifest { version: string; files: FileEntry[] }
/** What the page hears on the channel `othello-trainer-offline`. */
export type OfflineMessage =
  | { type: 'progress'; version: string; done: number; total: number }
  | { type: 'installed'; version: string }
  | { type: 'failed'; version: string; error: string };

const channel = new BroadcastChannel('othello-trainer-offline');
const say = (m: OfflineMessage) => channel.postMessage(m);
const url = (path: string) => new URL(path, self.registration.scope).href;

/** The files the earlier versions kept, by hash: an unchanged file is copied, not downloaded again. */
async function keptByHash(): Promise<Map<string, Response>> {
  const kept = new Map<string, Response>();
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || name === CACHE) continue;
    const cache = await caches.open(name);
    for (const req of await cache.keys()) {
      const res = await cache.match(req);
      const hash = res?.headers.get(HASH);
      if (res && hash && !kept.has(hash)) kept.set(hash, res);
    }
  }
  return kept;
}

async function install() {
  const res = await fetch(url('files.json'), { cache: 'no-store' });
  if (!res.ok) throw new Error(`files.json: ${res.status}`);
  const manifest = (await res.json()) as FilesManifest;
  // A publish between fetching this worker and its list: fail, and the next check installs the newer one.
  if (manifest.version !== VERSION) throw new Error(`files.json is version ${manifest.version}, this is ${VERSION}`);
  const cache = await caches.open(CACHE);
  const kept = await keptByHash();
  const total = manifest.files.reduce((s, f) => s + f.size, 0);
  let done = 0;
  say({ type: 'progress', version: VERSION, done, total });
  // A few at a time: the big engine parts take most of the time, and the progress moves as each one lands.
  const queue = [...manifest.files];
  const worker = async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const have = await cache.match(url(f.path));
      if (have?.headers.get(HASH) !== f.hash) {
        const old = kept.get(f.hash);
        const body = old ? await old.clone().blob() : await download(f);
        await cache.put(url(f.path), new Response(body, {
          headers: { 'content-type': old?.headers.get('content-type') ?? contentType(f.path), [HASH]: f.hash },
        }));
      }
      done += f.size;
      say({ type: 'progress', version: VERSION, done, total });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  await cache.put(url(LIST), new Response(JSON.stringify(manifest), { headers: { 'content-type': 'application/json' } }));
}

async function download(f: FileEntry): Promise<Blob> {
  // The host serves index.html at the app's address (Cloudflare Pages redirects /index.html there).
  const res = await fetch(url(f.path === 'index.html' ? '' : f.path), { cache: 'no-store' });
  // Sent elsewhere (the login, when it has lapsed), or the single-page fallback in place of a file: not the file.
  const elsewhere = new URL(res.url).origin !== new URL(self.registration.scope).origin;
  if (!res.ok || elsewhere || (f.path !== 'index.html' && (res.headers.get('content-type') ?? '').includes('text/html'))) {
    throw new Error(`${f.path}: ${res.status}${elsewhere ? ' (sent to sign in)' : ''}`);
  }
  const blob = await res.blob();
  if (blob.size !== f.size) throw new Error(`${f.path}: ${blob.size} bytes, expected ${f.size}`);
  return blob;
}

function contentType(path: string): string {
  const ext = path.slice(path.lastIndexOf('.') + 1);
  return ({
    html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json',
    wasm: 'application/wasm', png: 'image/png', svg: 'image/svg+xml', webmanifest: 'application/manifest+json',
  } as Record<string, string>)[ext] ?? 'application/octet-stream';
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try {
      await install();
    } catch (e) {
      say({ type: 'failed', version: VERSION, error: e instanceof Error ? e.message : String(e) });
      throw e;
    }
    say({ type: 'installed', version: VERSION });
    // The first version takes over at once; later ones wait for the page's Reload.
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'skip-waiting') void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const u = new URL(req.url);
  const scope = new URL(self.registration.scope);
  if (req.method !== 'GET' || u.origin !== scope.origin || !u.pathname.startsWith(scope.pathname)) return;
  const path = u.pathname.slice(scope.pathname.length);
  if (NETWORK_ONLY.has(path)) return;
  if (path === LIST) {
    // A redirect (a lapsed login) passes through as it is, for the page to see.
    event.respondWith(fetch(req).catch(async () => (await (await caches.open(CACHE)).match(url(LIST))) ?? Response.error()));
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Every page of the app is index.html; everything else is the file at its path.
    const hit = await cache.match(url(req.mode === 'navigate' || path === '' ? 'index.html' : path));
    return hit ?? fetch(req);
  })());
});
