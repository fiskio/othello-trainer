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

async function start() {
  const base = `${import.meta.env.BASE_URL}engine/`;
  const url = `${base}${BUILD}.mjs`;
  const factory = (await import(/* @vite-ignore */ url)).default as (o: { printErr(t: string): void }) => Promise<EngineModule>;
  // The engine warns that it has no precomputed hash file for its smaller table and makes one instead: not a problem.
  const mod = await factory({ printErr: (t) => { if (!/hash/i.test(t)) console.warn(`engine: ${t}`); } });
  mod.FS.mkdirTree('/eg/resources');
  await Promise.all(RESOURCES.map(async (f) => {
    const res = await fetch(`${base}${f}`);
    // A missing file can come back as the app's index.html (a single-page app's fallback): not a resource.
    if (res.ok && !(res.headers.get('content-type') ?? '').includes('text/html')) {
      mod.FS.writeFile(`/eg/resources/${f}`, new Uint8Array(await res.arrayBuffer()));
    }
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
self.onmessage = async ({ data }: MessageEvent<{ id: number; board: string; level: number }>) => {
  try {
    const search = await ready;
    self.postMessage({ id: data.id, analysis: search(data.board, data.level) });
  } catch (e) {
    self.postMessage({ id: data.id, error: e instanceof Error ? e.message : String(e) });
  }
};
