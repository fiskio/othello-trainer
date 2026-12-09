// Prints the facts a lesson may quote about a board: per move, flips, replies, new frontier discs, openness,
// corners handed over, and the engine's value (level 21, exact with ≤16 empties).
// Usage: npx tsx scripts/lessons/facts.ts <file>   where the file holds blocks of a `name|side` line (and
// optionally `|move,move` to also show the replies after those moves) and 8 rows as `rows()` takes them.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { count, finalScore, flipsFor, legalMoves, legalMovesFor, opponent, play } from '../../src/core/board.ts';
import { newFrontier, openSquares, regions } from '../../src/core/features.ts';
import { replies } from '../../src/core/ideas.ts';
import { rows } from '../../src/core/lessons.ts';
import { parseSquare, squareName as name, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS, cornerForcingMoves } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';
import type { Position } from '../../src/core/board.ts';

const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
const corners = (p: Position, m: number) => legalMovesFor(play(p, m).cells, opponent(p.toMove)).filter((r) => CORNERS.includes(r)).map(name);
async function values(p: Position) {
  const a = await engine.analyze(toEngineBoard(p), count(p.cells).empty <= 16 ? 60 : 21);
  return new Map(a.moves.map((m) => [m.move, m.value]));
}
async function describe(label: string, p: Position) {
  const v = await values(p);
  const c = count(p.cells);
  console.log(`\n## ${label}: ${p.toMove === 1 ? 'black' : 'white'} to move · black ${c.black}, white ${c.white}, empty ${c.empty}`);
  if (c.empty <= 12) console.log(`  regions: ${regions(p.cells).map((r) => r.map(name).join(' ')).join(' | ')}`);
  const forcing2 = cornerForcingMoves(p, { inMoves: 2 }).map(name);
  const forcing3 = cornerForcingMoves(p, { inMoves: 3 }).map(name);
  console.log(`  forcing a corner in 2: ${forcing2.join(', ') || '-'}; in 3: ${forcing3.join(', ') || '-'}`);
  for (const m of legalMoves(p).sort((a, b) => v.get(name(b))! - v.get(name(a))!)) {
    const f = flipsFor(p.cells, p.toMove, m).map(name);
    const gc = corners(p, m);
    const before = new Set(legalMovesFor(p.cells, opponent(p.toMove)));
    const fresh = legalMovesFor(play(p, m).cells, opponent(p.toMove)).filter((r) => !before.has(r)).map(name);
    console.log(`  ${name(m)}  ${String(v.get(name(m))).padStart(4)}  flips ${f.length} (${f.join(' ')})  replies ${replies(p, m)} (new: ${fresh.join(' ') || 'none'})  newFrontier ${newFrontier(p, m)}  open ${openSquares(p, m).length} (${openSquares(p, m).map(name).join(' ')})${gc.length ? `  GIVES ${gc.join('/')}` : ''}`);
  }
  if (c.empty <= 2) {
    for (const m of legalMoves(p)) {
      let q = play(p, m);
      const line = [name(m)];
      while (true) {
        const l = legalMoves(q);
        if (l.length) { line.push(name(l[0]!)); q = play(q, l[0]!); continue; }
        const o = legalMovesFor(q.cells, opponent(q.toMove));
        if (!o.length) break;
        line.push('pass'); q = { cells: q.cells, toMove: opponent(q.toMove) };
      }
      const s = finalScore(q.cells);
      console.log(`  line ${line.join(' ')} → black ${s.black}, white ${s.white}`);
    }
  }
}
const file = readFileSync(process.argv[2]!, 'utf8');
for (const block of file.split(/\n\s*\n/).filter((b) => b.trim())) {
  const [head, ...lines] = block.trim().split('\n');
  const [label, side, after] = head!.split('|').map((s) => s.trim());
  const p = rows(lines.join('\n'), side as 'black' | 'white');
  await describe(label!, p);
  for (const m of (after ?? '').split(',').filter(Boolean)) {
    const q = play(p, parseSquare(m));
    const l = legalMoves(q);
    console.log(`  after ${m}: replies ${l.map((r) => `${name(r)} → ${legalMovesFor(play(q, r).cells, p.toMove).filter((x) => CORNERS.includes(x)).map(name).join('/') || 'no corner'}`).join(', ')}`);
    // For deeper reading: after each reply, which moves force a corner in 2 (and how).
    for (const r of l) {
      const q2 = play(q, r);
      if (q2.toMove !== p.toMove) continue;
      const f = cornerForcingMoves(q2, { inMoves: 2 });
      if (!f.length) continue;
      const lines = f.map((x) => {
        const q3 = play(q2, x);
        const rs = legalMoves(q3);
        return `${name(x)} (then ${rs.length ? rs.map((y) => `${name(y)} → ${legalMovesFor(play(q3, y).cells, p.toMove).filter((z) => CORNERS.includes(z)).map(name).join('/') || '-'}`).join(', ') : 'pass'})`;
      });
      console.log(`    ${m} ${name(r)}: forcing in 2: ${lines.join('; ')}`);
    }
  }
}
engine.stop();
