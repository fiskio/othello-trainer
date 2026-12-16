/**
 * Egaroucid in the browser (engine/wasm/, GPL-3.0-or-later): every legal move's value at a level, as the native
 * console's `hint 64` gives it. One search at a time: messages are answered in order, each search blocking this worker.
 *
 * Message in: { id, board, level } (board: 64 squares from a1 and the side to move, as the server's engine takes it).
 * Message out: { id, analysis } or { id, error }.
 */
import type { Analysis } from '../../server/engine.ts';

const BUILD = 'egaroucid-st-h23';
const RESOURCES = ['eval.egev2', 'eval_move_ordering_end.egev', 'book.egbk3'];
const SQ = (i: number) => 'abcdefgh'[i % 8]! + (Math.floor(i / 8) + 1);

interface EngineModule {
  FS: { mkdirTree(p: string): void; writeFile(p: string, data: Uint8Array): void };
  HEAP32: Int32Array;
  HEAPF64: Float64Array;
  _malloc(n: number): number;
  _eg_init(threads: number, useBook: number): number;
  _eg_values(cells: number, player: number, level: number, values: number, depths: number, nodes: number): number;
}

/**
 * Files over the host's 25 MB limit are published in parts, name.0, name.1, … (scripts/device/assets.mjs): each
 * resource's parts in order, from the build's list of files. Without the list, every resource is one file.
 */
async function partsOf(): Promise<Map<string, string[]>> {
  const parts = new Map<string, string[]>();
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}files.json`);
    const list = (await res.json()) as { files: { path: string }[] };
    for (const f of RESOURCES) {
      const found = list.files.map((x) => x.path.match(new RegExp(`^engine/(${f.replace('.', '\\.')}(?:\\.(\\d+))?)$`)))
        .filter((m): m is RegExpMatchArray => m !== null)
        .sort((a, b) => Number(a[2] ?? 0) - Number(b[2] ?? 0))
        .map((m) => m[1]!);
      if (found.length) parts.set(f, found);
    }
  } catch {
    // No list (a development server): one file each.
  }
  return parts;
}

/** The files' bytes end to end, or null if one is missing. */
async function joined(urls: string[]): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  for (const u of urls) {
    const res = await fetch(u);
    // A missing file can come back as the app's index.html (a single-page app's fallback): not a resource.
    if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) return null;
    chunks.push(new Uint8Array(await res.arrayBuffer()));
  }
  if (chunks.length === 1) return chunks[0]!;
  const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

async function start() {
  const base = `${import.meta.env.BASE_URL}engine/`;
  const url = `${base}${BUILD}.mjs`;
  const factory = (await import(/* @vite-ignore */ url)).default as (o: { printErr(t: string): void }) => Promise<EngineModule>;
  // The engine warns that it has no precomputed hash file for its smaller table and makes one instead: not a problem.
  const mod = await factory({ printErr: (t) => { if (!/hash/i.test(t)) console.warn(`engine: ${t}`); } });
  mod.FS.mkdirTree('/eg/resources');
  const parts = await partsOf();
  await Promise.all(RESOURCES.map(async (f) => {
    const bytes = await joined((parts.get(f) ?? [f]).map((p) => `${base}${p}`));
    if (bytes) mod.FS.writeFile(`/eg/resources/${f}`, bytes);
  }));
  const init = mod._eg_init(1, 1);
  if (init < 0) throw new Error('the engine’s evaluation didn’t load');
  if (init === 0) console.warn('engine: the opening book didn’t load; opening values are searched instead');
  const cells = mod._malloc(256), values = mod._malloc(256), depths = mod._malloc(256), nodes = mod._malloc(8);

  return (board: string, level: number): Analysis => {
    const t0 = performance.now();
    mod.HEAP32.set(Array.from(board.slice(0, 64), (c) => (c === 'X' ? 0 : c === 'O' ? 1 : -1)), cells >> 2);
    mod.HEAP32.fill(-999, values >> 2, (values >> 2) + 64);
    mod._eg_values(cells, board[65] === 'X' ? 0 : 1, level, values, depths, nodes);
    const moves = [];
    for (let i = 0; i < 64; i++) {
      const v = mod.HEAP32[(values >> 2) + i]!;
      if (v === -999) continue;
      const depth = mod.HEAP32[(depths >> 2) + i]!;
      moves.push({ move: SQ(i), value: v, features: { depth: depth < 0 ? 'book' : String(depth) } });
    }
    moves.sort((a, b) => b.value - a.value);
    return { board, level, bestValue: moves[0]?.value ?? 0, moves, ms: Math.round(performance.now() - t0) };
  };
}

const ready = start();
type Search = { id: number; board: string; level: number };
async function answer(data: Search, reply: (m: unknown) => void) {
  try {
    const search = await ready;
    reply({ id: data.id, analysis: search(data.board, data.level) });
  } catch (e) {
    reply({ id: data.id, error: e instanceof Error ? e.message : String(e) });
  }
}
// Searches come over a port the page hands over (the training worker holds its other end), or straight in.
self.onmessage = ({ data }: MessageEvent<Search | { port: MessagePort }>) => {
  if ('port' in data) {
    const port = data.port;
    port.onmessage = ({ data: d }: MessageEvent<Search>) => void answer(d, (m) => port.postMessage(m));
    return;
  }
  void answer(data, (m) => self.postMessage(m));
};
