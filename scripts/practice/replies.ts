// Stored replies (docs/plans/14-slices.md, V3): the opponent's best reply to every legal move of every position a
// session can answer on (guess the move, lenses, openings, master games), found as the server finds it when you
// answer: `lineLevel` (level 16, exact at 14 empties or fewer), the native engine on 8 threads with its book, the
// first of the best (`bestReply` in src/server/trace.ts). With them, an answer on the phone needs no deep search.
// Endgame positions are exact and quick to search, so they have none.
//
// Positions go in the order sessions serve them, the pools interleaved (the first of each, then the second, ...), so
// a partial run already covers what comes next. Each finished position is appended to data/practice/replies.jsonl,
// the cache: a rerun carries on, and a rebuilt pool only costs its new positions. data/practice/replies.json, what
// the app loads, is written from the cache every few minutes and at the end.
//
// A search at level 16 is too short to keep 8 threads busy, so several engines can work side by side, each taking the
// next whole position (its moves share that engine's hash table).
//
// Usage: npx tsx scripts/practice/replies.ts [--limit N] [--workers W] [--threads T] [--write-only]
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isGameOver, legalMoves, play } from '../../src/core/board.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { Engine } from '../../src/server/engine.ts';
import { lineLevel, REPLIES_VERSION, type RepliesFile } from '../../src/server/trace.ts';

const P = path.resolve('data/practice');
const CACHE = path.join(P, 'replies.jsonl');
const OUT = path.join(P, 'replies.json');
const args = process.argv.slice(2);
const arg = (name: string, d: number) => {
  if (!args.includes(name)) return d;
  const n = Number(args[args.indexOf(name) + 1]);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${name} needs a whole number of at least 1`);
  return n;
};
const limit = arg('--limit', Infinity);
const workers = arg('--workers', 1);
const threads = arg('--threads', 8);
const writeOnly = args.includes('--write-only');

const read = <T>(f: string): T | undefined => (existsSync(path.join(P, f)) ? (JSON.parse(readFileSync(path.join(P, f), 'utf8')) as T) : undefined);
type Pos = { board: string };
const judgment = read<{ positions: Pos[] }>('judgment.json')?.positions ?? [];
const lenses = read<{ lenses: { positions: Pos[] }[] }>('lenses.json')?.lenses ?? [];
const openings = read<{ positions: Pos[] }>('openings.json')?.positions ?? [];
const masters = (read<{ games: { guesses: Pos[] }[] }>('masters.json')?.games ?? []).flatMap((g) => g.guesses);

// Serve order: each pool in its own order (a lens's positions in file order), interleaved by place.
const pools = [judgment, ...lenses.map((l) => l.positions), openings, masters];
const order: string[] = [];
const seen = new Set<string>();
for (let i = 0; pools.some((p) => i < p.length); i++) {
  for (const p of pools) {
    const b = p[i]?.board;
    if (b && !seen.has(b)) { seen.add(b); order.push(b); }
  }
}

// The cache: one line per position, with the rule it was found by; lines found another way are ignored.
const cached = new Map<string, Record<string, string>>();
if (existsSync(CACHE)) {
  for (const line of readFileSync(CACHE, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as { b: string; r: Record<string, string>; v: number };
      if (r.v === REPLIES_VERSION) cached.set(r.b, r.r);
    } catch { /* a line cut short by a stop: found again */ }
  }
}

function writeOut() {
  const replies: Record<string, Record<string, string>> = {};
  for (const b of order) { const r = cached.get(b); if (r) replies[b] = r; }
  const file: RepliesFile = { source: 'scripts/practice/replies.ts', version: REPLIES_VERSION, replies };
  writeFileSync(`${OUT}.tmp`, JSON.stringify(file));
  renameSync(`${OUT}.tmp`, OUT);
  return Object.keys(replies).length;
}

const todo = order.filter((b) => !cached.has(b)).slice(0, limit);
console.log(`${order.length} positions: ${order.length - order.filter((b) => !cached.has(b)).length} cached, ${todo.length} to do${writeOnly ? ' (not now: --write-only)' : ''}`);
if (writeOnly || !todo.length) {
  console.log(`wrote ${writeOut()} positions to ${OUT}`);
  process.exit(0);
}

const engines = Array.from({ length: workers }, () => new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads }));
await Promise.all(engines.map((e) => e.ready));
console.log(`${workers} engine${workers === 1 ? '' : 's'} on ${threads} threads`);
const t0 = Date.now();
let lastWrite = Date.now(), moves = 0, next = 0, done = 0;
async function work(engine: Engine) {
  for (let i = next++; i < todo.length; i = next++) {
    const board = todo[i]!;
    const pos = fromEngineBoard(board);
    const r: Record<string, string> = {};
    for (const m of legalMoves(pos)) {
      const after = play(pos, m);
      if (isGameOver(after) || !legalMoves(after).length) continue; // a pass or the end: no search
      // The analysis's moves are sorted best first, stably: the first is the argmax bestReply takes.
      const a = await engine.analyze(toEngineBoard(after), lineLevel(after));
      const best = a.moves[0]?.move;
      if (best) r[squareName(m)] = best;
      moves++;
    }
    appendFileSync(CACHE, `${JSON.stringify({ b: board, r, v: REPLIES_VERSION })}\n`);
    cached.set(board, r);
    done++;
    if (Date.now() - lastWrite > 10 * 60_000) {
      writeOut();
      lastWrite = Date.now();
    }
    if (done % 100 === 0) {
      const s = (Date.now() - t0) / 1000;
      const left = (s / done) * (todo.length - done);
      console.log(`${done}/${todo.length} positions, ${moves} searches, ${(s / moves).toFixed(2)} s each; ${(left / 3600).toFixed(1)} h left`);
    }
  }
}
await Promise.all(engines.map(work));
engines.forEach((e) => e.stop());
console.log(`done: ${done}/${todo.length} positions, ${moves} searches; ${writeOut()} positions in ${OUT}`);
