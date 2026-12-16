// Copies what the device build fetches at run time into it (docs/plans/14-slices.md, V1): Egaroucid built to
// WebAssembly with its evaluation and book under /engine/, and the bank's files under /banks/. The bank includes the
// private book bank, so the device build stays on this machine until it's published on purpose.
//   node scripts/device/assets.mjs [outDir, default dist-device]
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.resolve(ROOT, process.argv[2] ?? 'dist-device');
const ENGINE = path.join(ROOT, 'engine/wasm/out');
const RESOURCES = path.join(ROOT, 'engine/egaroucid/bin/resources');

const copy = (from, toDir, required = true) => {
  if (!existsSync(from)) {
    if (required) throw new Error(`missing ${path.relative(ROOT, from)}`);
    console.log(`skipped ${path.relative(ROOT, from)} (not built)`);
    return;
  }
  mkdirSync(toDir, { recursive: true });
  copyFileSync(from, path.join(toDir, path.basename(from)));
};

if (!existsSync(path.join(ENGINE, 'egaroucid-st-h23.wasm'))) throw new Error('build the engine first: engine/wasm/build.sh 23 st');
for (const f of ['egaroucid-st-h23.mjs', 'egaroucid-st-h23.wasm']) copy(path.join(ENGINE, f), path.join(OUT, 'engine'));
for (const f of ['eval.egev2', 'eval_move_ordering_end.egev', 'book.egbk3']) copy(path.join(RESOURCES, f), path.join(OUT, 'engine'));
for (const f of ['items', 'judgment', 'trials', 'lenses', 'endgames', 'openings', 'masters', 'replies']) {
  copy(path.join(ROOT, 'data/practice', `${f}.json`), path.join(OUT, 'banks'), false);
}
for (const f of ['puzzles', 'diagrams']) copy(path.join(ROOT, 'data/private/bank', `${f}.json`), path.join(OUT, 'banks'), false);
console.log(`engine and banks copied into ${path.relative(ROOT, OUT)}`);
