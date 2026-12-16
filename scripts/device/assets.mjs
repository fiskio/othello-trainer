// Copies what the device build fetches at run time into it (docs/plans/14-slices.md, V1): Egaroucid built to
// WebAssembly with its evaluation and book under /engine/, and the bank's files under /banks/. The bank includes the
// private book bank, so the device build stays on this machine until it's published on purpose.
// Then (V5) it makes the build installable and usable without a signal: files over the host's 25 MB limit are split
// into parts, the service worker is bundled, and files.json lists every file with its size and hash. The version
// (a hash of that list) is written into the service worker, so any change to the files makes the browser update.
//   node scripts/device/assets.mjs [outDir, default dist-device]
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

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

// Cloudflare serves static files up to 25 MiB: bigger ones become name.0, name.1, … (the engine worker joins them).
const PART = 24 * 1024 * 1024;
for (const f of ['eval.egev2', 'book.egbk3']) {
  const file = path.join(OUT, 'engine', f);
  if (!existsSync(file) || statSync(file).size <= PART) continue;
  const bytes = readFileSync(file);
  for (let i = 0; i * PART < bytes.length; i++) writeFileSync(`${file}.${i}`, bytes.subarray(i * PART, (i + 1) * PART));
  rmSync(file);
}

// What makes it an installable app: the web app manifest, its icons, the sign-in page, and the host's headers.
const PUBLIC = path.join(ROOT, 'src/web/device/public');
for (const f of readdirSync(PUBLIC)) copyFileSync(path.join(PUBLIC, f), path.join(OUT, f));

// Every file the app needs, with its size and hash. Not listed: what the service worker always fetches afresh.
const UNLISTED = new Set(['sw.js', 'files.json', 'signin.html', '_headers']);
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const full = path.join(dir, e.name);
  return e.isDirectory() ? walk(full) : [full];
});
const files = walk(OUT)
  .map((full) => path.relative(OUT, full).split(path.sep).join('/'))
  .filter((p) => !UNLISTED.has(p) && !p.split('/').some((part) => part.startsWith('.')))
  .sort()
  .map((p) => {
    const bytes = readFileSync(path.join(OUT, p));
    return { path: p, size: bytes.length, hash: createHash('sha256').update(bytes).digest('hex').slice(0, 16) };
  });
// The service worker, with the version written in. Its own code counts towards the version: a change to it alone is
// a new version too. A classic script (iife), since a module one is fetched without the login's cookie (offline.ts).
const sw = (await build({ entryPoints: [path.join(ROOT, 'src/web/device/sw.ts')], bundle: true, format: 'iife', write: false, target: 'es2022' })).outputFiles[0].text;
const version = createHash('sha256').update(files.map((f) => `${f.path} ${f.hash}`).join('\n')).update(sw).digest('hex').slice(0, 12);
writeFileSync(path.join(OUT, 'files.json'), JSON.stringify({ version, files }, null, 1));
writeFileSync(path.join(OUT, 'sw.js'), sw.replace('__VERSION__', version));
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
console.log(`version ${version}: ${files.length} files, ${mb(files.reduce((s, f) => s + f.size, 0))}; largest ${mb(Math.max(...files.map((f) => f.size)))}`);
