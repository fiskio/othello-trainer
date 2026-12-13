/**
 * B1 spike (docs/plans/14-spike-b1-engine.md): times the WebAssembly engine against the native one on bank positions,
 * and compares their values.
 *
 *   npx tsx engine/wasm/bench.mts [build, e.g. st-h23] [book: 1 | 0] [threads, for an mt build]
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine } from '../../src/server/engine.ts';
import { squareName } from '../../src/core/notation.ts';
import { benchTasks } from './positions.mts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '../..');
const BIN = path.join(ROOT, 'engine/egaroucid/bin');
const build = process.argv[2] ?? 'st-h23';
const useBook = (process.argv[3] ?? '1') === '1';
const threads = Number(process.argv[4] ?? 1);

// --- the WebAssembly engine
const factory = (await import(path.join(HERE, `out/egaroucid-${build}.mjs`))).default;
const t0 = performance.now();
const mod = await factory();
mod.FS.mkdirTree('/eg/resources');
for (const f of ['eval.egev2', 'eval_move_ordering_end.egev', ...(useBook ? ['book.egbk3'] : [])]) {
  mod.FS.writeFile(`/eg/resources/${f}`, readFileSync(path.join(BIN, 'resources', f)));
}
const init = mod._eg_init(threads, useBook ? 1 : 0);
console.log(`wasm ${build}: init ${init} in ${Math.round(performance.now() - t0)} ms, memory ${(mod.HEAP32.buffer.byteLength / 2 ** 20).toFixed(0)} MiB`);

const cellsPtr = mod._malloc(64 * 4), valuesPtr = mod._malloc(64 * 4), depthsPtr = mod._malloc(64 * 4), nodesPtr = mod._malloc(8);
function wasmValues(board: string, level: number) {
  const cells = Array.from(board.slice(0, 64), (c) => (c === 'X' ? 0 : c === 'O' ? 1 : -1));
  mod.HEAP32.set(cells, cellsPtr >> 2);
  mod.HEAP32.fill(-999, valuesPtr >> 2, (valuesPtr >> 2) + 64);
  const t = performance.now();
  mod._eg_values(cellsPtr, board[65] === 'X' ? 0 : 1, level, valuesPtr, depthsPtr, nodesPtr);
  const ms = performance.now() - t;
  const values = new Map<string, number>();
  let book = false;
  for (let i = 0; i < 64; i++) {
    const v = mod.HEAP32[(valuesPtr >> 2) + i];
    if (v !== -999) values.set(squareName(i), v);
    if (v !== -999 && mod.HEAP32[(depthsPtr >> 2) + i] === -1) book = true;
  }
  return { values, ms, nodes: mod.HEAPF64[nodesPtr >> 3] as number, book };
}

// --- the native engine, as the server runs it, at 1 and 8 threads
const native1 = new Engine({ binDir: BIN, threads: 1, useBook });
const native8 = new Engine({ binDir: BIN, threads: 8, useBook });
await Promise.all([native1.ready, native8.ready]);
async function nativeValues(e: Engine, board: string, level: number) {
  const a = await e.analyze(board, level);
  return { values: new Map(a.moves.map((m) => [m.move, m.value])), ms: a.ms };
}

const tasks = benchTasks();

const best = (v: Map<string, number>) => { const top = Math.max(...v.values()); return [...v].filter(([, x]) => x === top).map(([m]) => m).sort().join(' '); };
function diff(a: Map<string, number>, b: Map<string, number>) {
  let max = 0;
  for (const [m, x] of a) max = Math.max(max, Math.abs(x - (b.get(m) ?? NaN)));
  return { max, sameBest: best(a) === best(b) };
}

const rows: string[][] = [];
for (const t of tasks) {
  const ms = { w: [] as number[], n1: [] as number[], n8: [] as number[] };
  let maxW = 0, maxN = 0, bestW = 0, bestN = 0, nodes = 0, max1 = 0, best1 = 0, books = 0;
  for (const b of t.boards) {
    const w = wasmValues(b, t.level);
    const n1 = await nativeValues(native1, b, t.level);
    const n8 = await nativeValues(native8, b, t.level);
    ms.w.push(w.ms); ms.n1.push(n1.ms); ms.n8.push(n8.ms); nodes += w.nodes;
    const dw = diff(w.values, n8.values), dn = diff(n1.values, n8.values), d1 = diff(w.values, n1.values);
    max1 = Math.max(max1, d1.max);
    if (!d1.sameBest) best1++;
    if (w.book) books++;
    maxW = Math.max(maxW, dw.max); maxN = Math.max(maxN, dn.max);
    if (!dw.sameBest) bestW++;
    if (!dn.sameBest) bestN++;
  }
  const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  rows.push([t.name, String(t.boards.length), med(ms.w).toFixed(0), mean(ms.w).toFixed(0), med(ms.n1).toFixed(0), med(ms.n8).toFixed(0),
    (mean(ms.w) / mean(ms.n1)).toFixed(2), `${max1} / ${best1}`, `${maxW} / ${bestW}`, `${maxN} / ${bestN}`, String(books), (nodes / 1e6 / (mean(ms.w) * t.boards.length / 1000)).toFixed(1)]);
  console.log(rows.at(-1)!.join('\t'));
}
console.log('\n| Task | n | wasm median ms | wasm mean ms | native 1t median | native 8t median | wasm / native 1t | wasm vs native 1t: max diff / best differs | wasm vs 8t | native 1t vs 8t | book positions | wasm Mnodes/s |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.join(' | ')} |`);
native1.stop(); native8.stop();
process.exit(0);
