/**
 * B1 spike: serves the engine test page to a phone on the home network, and saves what it measures.
 *
 *   npx tsx engine/wasm/serve.mts [port, default 8766]
 *
 * Every response is cross-origin isolated (COOP/COEP), which WebAssembly threads need. Off localhost, Chrome also needs
 * the page's origin listed in chrome://flags/#unsafely-treat-insecure-origin-as-secure.
 */
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { benchTasks } from './positions.mts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RES = path.join(HERE, '../egaroucid/bin/resources');
const PORT = Number(process.argv[2] ?? 8766);
const RESOURCES = new Set(['eval.egev2', 'eval_move_ordering_end.egev', 'book.egbk3']);
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };
const tasks = JSON.stringify(benchTasks());

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'POST' && url.pathname === '/result') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const r = JSON.parse(body);
      mkdirSync(path.join(HERE, 'out/results'), { recursive: true });
      const file = path.join(HERE, 'out/results', `${new Date().toISOString().replace(/[:.]/g, '-')}-${r.build}-t${r.threads}.json`);
      writeFileSync(file, body);
      console.log(`result saved: ${file}`);
      res.end('ok');
    });
    return;
  }
  if (url.pathname === '/tasks.json') { res.setHeader('Content-Type', 'application/json'); res.end(tasks); return; }
  let file: string | null = null;
  if (url.pathname === '/' || url.pathname === '/index.html') file = path.join(HERE, 'page/index.html');
  else if (url.pathname === '/worker.js') file = path.join(HERE, 'page/worker.js');
  else if (url.pathname.startsWith('/out/')) file = path.join(HERE, 'out', path.basename(url.pathname));
  else if (url.pathname.startsWith('/res/') && RESOURCES.has(path.basename(url.pathname))) file = path.join(RES, path.basename(url.pathname));
  if (!file || !existsSync(file)) { res.statusCode = 404; res.end('not found'); return; }
  res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
  res.setHeader('Content-Length', statSync(file).size);
  createReadStream(file).pipe(res);
}).listen(PORT, '0.0.0.0', () => console.log(`engine test page on port ${PORT}`));
