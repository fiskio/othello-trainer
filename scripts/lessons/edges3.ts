// Edge structures (Rose ch. 5): which kinds of edge move are good? Scores every move on an edge (not a
// corner) next to features a learner can see, against the engine (level 16, exact with ≤14 empty).
// Usage: POSITIONS=… npx tsx scripts/lessons/edges3.ts [positions=800]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { EMPTY, count, legalMoves, legalMovesFor, opponent, play, type Position } from '../../src/core/board.ts';
import { openness } from '../../src/core/features.ts';
import { checklist } from '../../src/core/ideas.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';

const [N = '800'] = process.argv.slice(2);
const data = JSON.parse(readFileSync(path.resolve(process.env.POSITIONS ?? 'data/practice/positions.json'), 'utf8')) as { positions: string[] };
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
let seed = 53;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const discs = (p: Position) => 64 - count(p.cells).empty;

/** The edges as lists of 8 squares, corner to corner. */
const EDGES = [
  Array.from({ length: 8 }, (_, i) => i), Array.from({ length: 8 }, (_, i) => 56 + i),
  Array.from({ length: 8 }, (_, i) => i * 8), Array.from({ length: 8 }, (_, i) => i * 8 + 7),
];
const edgeOf = (sq: number) => EDGES.find((e) => e.includes(sq));
/** The edge as a string from the mover's view: m mine, t theirs, . empty. */
const view = (cells: Uint8Array, edge: number[], me: number) => edge.map((s) => (cells[s] === EMPTY ? '.' : cells[s] === me ? 'm' : 't')).join('');

const pool = data.positions.map(fromEngineBoard).filter((p) => discs(p) >= 16 && discs(p) <= 52 && legalMoves(p).some((m) => edgeOf(m) && !CORNERS.includes(m)));
const sample: Position[] = [];
while (sample.length < Number(N)) sample.push(pool[Math.floor(rnd() * pool.length)]!);

type Row = { loss: number; f: Record<string, boolean> };
const rows: Row[] = [];
for (const p of sample) {
  const a = await engine.analyze(toEngineBoard(p), count(p.cells).empty <= 14 ? 60 : 16);
  const v = new Map(a.moves.map((m) => [m.move, m.value]));
  const top = Math.max(...v.values());
  const legal = legalMoves(p);
  const lo = Math.min(...legal.map((m) => openness(p, m)));
  const c = checklist(p);
  const me = p.toMove;
  const opp = opponent(me);
  for (const m of legal) {
    const edge = edgeOf(m);
    if (!edge || CORNERS.includes(m)) continue;
    const i = edge.indexOf(m);
    const before = view(p.cells, edge, me);
    const after = view(play(p, m).cells, edge, me);
    const left = before[i - 1], right = before[i + 1];
    const cornersEmpty = after[0] === '.' && after[7] === '.';
    const mine = (s: string) => s.replace(/[^m]/g, '').length;
    const run = after.slice(1, 7);
    const theyCanPlayEdge = legalMovesFor(play(p, m).cells, opp).some((r) => edge.includes(r));
    rows.push({
      loss: top - v.get(squareName(m))!,
      f: {
        'C-square': i === 1 || i === 6,
        'A/B-square (not C)': i >= 2 && i <= 5,
        'wedge: between two of theirs on the edge': left === 't' && right === 't',
        'fills a one-square gap': left !== '.' && right !== '.' && left !== undefined && right !== undefined,
        'half of a two-square gap': (left === '.' && before[i - 2] !== '.' && before[i - 2] !== undefined && right !== '.') || (right === '.' && before[i + 2] !== '.' && before[i + 2] !== undefined && left !== '.'),
        'first disc on an empty edge': before.replace(/\./g, '') === '',
        'makes a balanced edge (b–g mine, corners empty)': cornersEmpty && run === 'mmmmmm',
        'makes an unbalanced edge (5 mine with a C, rest empty)': cornersEmpty && (after === '.mmmmm..' || after === '..mmmmm.'),
        'all six b–g filled after it': cornersEmpty && !run.includes('.'),
        'they can then play on this edge': theyCanPlayEdge,
        'they can play on this edge now, and not after': legalMovesFor(p.cells, opp).some((r) => edge.includes(r)) && !theyCanPlayEdge,
        'quietest move on the board': openness(p, m) === lo,
        'the checklist picks it': c.moves.includes(m),
        'only one of mine on the edge after': mine(after) === 1,
      },
    });
  }
}
engine.stop();

const pct = (n: number, d: number) => `${String(Math.round((100 * n) / Math.max(1, d))).padStart(3)}%`;
const good = (r: Row) => r.loss <= 1, bad = (r: Row) => r.loss >= 6;
console.log(`\nEdge moves (not corners) in ${sample.length} positions: ${rows.length}, good (≤1 from best) ${pct(rows.filter(good).length, rows.length)}, bad (≥6) ${pct(rows.filter(bad).length, rows.length)}`);
console.log(`  ${'feature'.padEnd(56)} moves  share  good  bad`);
for (const k of Object.keys(rows[0]!.f)) {
  const ys = rows.filter((r) => r.f[k]);
  console.log(`  ${k.padEnd(56)} ${String(ys.length).padStart(5)}  ${pct(ys.length, rows.length)}  ${pct(ys.filter(good).length, ys.length)}  ${pct(ys.filter(bad).length, ys.length)}`);
}
for (const [a, b] of [['wedge: between two of theirs on the edge', 'quietest move on the board'], ['A/B-square (not C)', 'they can play on this edge now, and not after'], ['A/B-square (not C)', 'they can then play on this edge'], ['fills a one-square gap', 'A/B-square (not C)']]) {
  const ys = rows.filter((r) => r.f[a!] && r.f[b!]);
  console.log(`  ${`${a} + ${b}`.padEnd(80)} ${String(ys.length).padStart(5)}  good ${pct(ys.filter(good).length, ys.length)}  bad ${pct(ys.filter(bad).length, ys.length)}`);
}
process.exit(0);
