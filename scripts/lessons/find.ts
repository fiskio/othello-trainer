// Finds teaching positions for lessons in the self-play positions, and prints them as `rows()` boards
// with the facts a lesson would quote (replies, flips, corners given, engine values).
// Usage: npx tsx scripts/lessons/find.ts <kind> [count=3]    (kinds: see KINDS below)
//
// Lesson boards should be easy to read: few discs and few moves, one clear contrast. Judgment claims are
// checked with the engine at level 21 (exact with ≤16 empty squares), like the rest of the lessons.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BLACK, WHITE, count, flipsFor, legalMoves, legalMovesFor, opponent, play, type Position } from '../../src/core/board.ts';
import { openSquares, openness } from '../../src/core/features.ts';
import { checklist, fewest, flipCount, ideaMoves, oddRegionMoves, replies } from '../../src/core/ideas.ts';
import { flipLines, frontierDiscs, poisonDiscs, regions, stableDiscs } from '../../src/core/features.ts';
import { isPerfectlyQuiet } from '../../src/core/concepts.ts';
import { answerFor } from '../../src/core/practice.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS, cornerForcingMoves } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';

const [kind, n = '3'] = process.argv.slice(2);
const data = JSON.parse(readFileSync(path.resolve(process.env.POSITIONS ?? 'data/practice/positions.json'), 'utf8')) as { positions: string[] };
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
const X_SQUARES = [9, 14, 49, 54];
const C_SQUARES = [1, 8, 6, 15, 48, 57, 55, 62];
const discs = (p: Position) => 64 - count(p.cells).empty;
const name = squareName;
const side = (p: Position) => (p.toMove === BLACK ? 'black' : 'white');
const givesCorner = (p: Position, m: number) => legalMovesFor(play(p, m).cells, opponent(p.toMove)).filter((r) => CORNERS.includes(r));

async function values(p: Position): Promise<Map<number, number>> {
  const level = count(p.cells).empty <= 16 ? 60 : 21;
  const a = await engine.analyze(toEngineBoard(p), level);
  return new Map(a.moves.map((m) => [legalMoves(p).find((x) => name(x) === m.move)!, m.value]));
}
const best = (v: Map<number, number>) => Math.max(...v.values());
const isEdge = (sq: number) => (sq >> 3) % 7 === 0 || (sq & 7) % 7 === 0;
/** An answer that shows the plain idea: not on an edge or X-square. */
const plain = (sq: number) => !isEdge(sq) && !X_SQUARES.includes(sq);

function show(p: Position, facts: string[]) {
  const rows = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => {
    const d = p.cells[r * 8 + c];
    return d === BLACK ? 'X' : d === WHITE ? 'O' : '.';
  }).join(''));
  console.log(`\nrows(\`\n  ${rows.join('\n  ')}\`, '${side(p)}')  · ${discs(p)} discs, ${legalMoves(p).length} moves`);
  for (const f of facts) console.log(`  ${f}`);
}

type Finder = (p: Position) => Promise<string[] | null>;
const fmt = (v: Map<number, number>, ms: number[]) => ms.map((m) => `${name(m)} ${v.get(m)! > 0 ? '+' : ''}${v.get(m)}`).join(', ');
const byValue = (v: Map<number, number>) => [...v.keys()].sort((a, b) => v.get(b)! - v.get(a)!);

const C_CORNER: Record<number, number> = { 1: 0, 8: 0, 6: 7, 15: 7, 48: 56, 57: 56, 55: 63, 62: 63 };
/** The eight squares of the edge a C-square is on. */
const edgeOf = (c: number) => ((c >> 3) % 7 === 0 && [1, 6].includes(c & 7)
  ? Array.from({ length: 8 }, (_, i) => (c & 56) + i)
  : Array.from({ length: 8 }, (_, i) => i * 8 + (c & 7)));
/** A C-square next to an empty corner, with what it gives: the corner now, in two, and their moves on that edge after it. */
function cFacts(p: Position, c: number) {
  const corner = C_CORNER[c]!;
  const after = play(p, c);
  const opp = opponent(p.toMove);
  const now = legalMovesFor(after.cells, opp).includes(corner);
  const in2 = !now && after.toMove === opp ? cornerForcingMoves(after, { inMoves: 2, corners: [corner] }) : [];
  const edge = edgeOf(c);
  const before = new Set(legalMovesFor(p.cells, opp));
  const edgeReplies = legalMovesFor(after.cells, opp).filter((r) => edge.includes(r));
  return { corner, now, in2, edgeReplies, newEdge: edgeReplies.filter((r) => !before.has(r)) };
}
const cList = (p: Position) => legalMoves(p).filter((m) => m in C_CORNER && p.cells[C_CORNER[m]!] === 0);

const opens = (p: Position, ms: number[]) => `openness: ${ms.map((m) => `${name(m)} ${openness(p, m)}`).join(', ')}`;
const KINDS: Record<string, Finder> = {
  // Late: the moves leaving the fewest replies tie, one goes into an odd region and is best; an even one in the tie costs.
  'regions-tie': async (p) => {
    const l = legalMoves(p);
    const e = count(p.cells).empty;
    if (e < 7 || e > 12 || l.length < 3 || l.length > 6 || l.some((m) => CORNERS.includes(m))) return null;
    const rs = regions(p.cells);
    const size = (m: number) => rs.find((r) => r.includes(m))!.length;
    const tie = fewest(l, (m) => replies(p, m));
    const odd = tie.filter((m) => size(m) % 2 === 1);
    const even = tie.filter((m) => size(m) % 2 === 0);
    if (odd.length !== 1 || even.length < 1 || rs.length > 4) return null;
    const c = checklist(p);
    if (tie.some((m) => c.crossed.includes(m))) return null; // parity alone decides: nothing in the tie gives a corner
    const v = await values(p);
    if (byValue(v)[0] !== odd[0] || even.some((m) => v.get(m)! > best(v) - 6)) return null;
    return [`regions: ${rs.map((r) => `${r.map(name).join(' ')} (${r.length})`).join(' | ')}`, `replies: ${l.map((m) => `${name(m)} ${replies(p, m)}`).join(', ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // Choosing a move: the quietest move gives a corner or is an X-square; the checklist's move is best.
  'checklist-skip': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 14 || discs(p) > 34 || l.length < 4 || l.length > 7 || l.some((m) => CORNERS.includes(m))) return null;
    const c = checklist(p);
    const q = fewest(l, (m) => openness(p, m));
    if (c.moves.length !== 1 || !q.every((m) => c.crossed.includes(m)) || openness(p, c.moves[0]!) - openness(p, q[0]!) < 1) return null;
    const v = await values(p);
    if (byValue(v)[0] !== c.moves[0] || q.some((m) => v.get(m)! > best(v) - 8) || Math.abs(best(v)) > 12) return null;
    return [`crossed: ${c.crossed.map((m) => `${name(m)}${givesCorner(p, m).length ? ` (gives ${givesCorner(p, m).map(name).join('/')})` : ' (X)'}`).join(', ')}`, opens(p, l), `pick ${name(c.moves[0]!)}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // A loud corner that can wait: the quiet move is best, and the corner is still there after their best reply.
  'checklist-corner-waits': async (p) => {
    const l = legalMoves(p);
    const corners = l.filter((m) => CORNERS.includes(m));
    if (discs(p) < 20 || discs(p) > Number(process.env.MAXDISCS ?? 44) || l.length < 4 || l.length > 7 || corners.length !== 1) return null;
    const c = checklist(p);
    if (c.late || c.corners.length || c.moves.length !== 1) return null;
    const v = await values(p);
    if (byValue(v)[0] !== c.moves[0] || v.get(corners[0]!)! > best(v) - 4 || Math.abs(best(v)) > 12) return null;
    const after = play(p, c.moves[0]!);
    if (after.toMove === p.toMove) return null;
    const r = await engine.analyze(toEngineBoard(after), 21);
    const reply = legalMoves(after).find((x) => name(x) === r.moves[0]!.move)!;
    const still = legalMovesFor(play(after, reply).cells, p.toMove).includes(corners[0]!);
    if (!still) return null;
    return [`corner ${name(corners[0]!)} opens ${openness(p, corners[0]!)}, flips ${flipCount(p, corners[0]!)}`, opens(p, l), `pick ${name(c.moves[0]!)}; their best reply ${name(reply)}, corner still there`, `engine: ${fmt(v, byValue(v))}`];
  },
  // Late in the game: the fewest-replies move is best, and the quietest move isn't.
  'checklist-late': async (p) => {
    const l = legalMoves(p);
    if (count(p.cells).empty > 13 || count(p.cells).empty < 9 || l.length < 4 || l.length > 7 || l.some((m) => CORNERS.includes(m))) return null;
    const c = checklist(p);
    const q = fewest(c.rest, (m) => openness(p, m));
    if (c.moves.length !== 1 || q.includes(c.moves[0]!)) return null;
    const v = await values(p);
    if (byValue(v)[0] !== c.moves[0] || q.some((m) => v.get(m)! > best(v) - 4)) return null;
    return [`replies: ${l.map((m) => `${name(m)} ${replies(p, m)}`).join(', ')}`, opens(p, l), `crossed: ${c.crossed.map(name).join(' ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // A try: the checklist gives one move, it is best, and something tempting is crossed out.
  'checklist-try': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 16 || discs(p) > 40 || l.length < 5 || l.length > 8) return null;
    const c = checklist(p);
    if (c.late || c.moves.length !== 1 || c.crossed.length === 0) return null;
    const v = await values(p);
    if (byValue(v)[0] !== c.moves[0] || v.get(byValue(v)[1]!)! > best(v) - 3 || Math.abs(best(v)) > 12) return null;
    return [`crossed: ${c.crossed.map(name).join(' ')}`, opens(p, l), `pick ${name(c.moves[0]!)}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // A C-square that hands over the corner at once; the quietest plain move is good.
  'c-corner-now': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 16 || discs(p) > 34 || l.length < 4 || l.length > 7 || l.some((m) => CORNERS.includes(m))) return null;
    const c = cList(p).find((m) => cFacts(p, m).now);
    if (c === undefined) return null;
    const v = await values(p);
    const top = byValue(v)[0]!;
    if (!plain(top) || v.get(c)! > best(v) - 8 || Math.abs(best(v)) > 12) return null;
    return [`${name(c)} gives ${name(C_CORNER[c]!)} at once`, `openness: ${l.map((m) => `${name(m)} ${openness(p, m)}`).join(', ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // A C-square that gives no corner now or in two, yet costs: it hands them a new move on that edge.
  'c-edge-reply': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 16 || discs(p) > 36 || l.length < 4 || l.length > 7 || l.some((m) => CORNERS.includes(m))) return null;
    const c = cList(p).find((m) => { const f = cFacts(p, m); return !f.now && !f.in2.length && f.newEdge.length >= 1; });
    if (c === undefined) return null;
    const v = await values(p);
    const top = byValue(v)[0]!;
    if (!plain(top) || v.get(c)! > best(v) - 6 || Math.abs(best(v)) > 12) return null;
    const f = cFacts(p, c);
    return [`${name(c)}: no corner now or in two; new edge moves for them: ${f.newEdge.map(name).join(' ')}`, `openness: ${l.map((m) => `${name(m)} ${openness(p, m)}`).join(', ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // A C-square that is the best move: no corner now or in two, no move for them on that edge, and quiet.
  'c-good': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 18 || discs(p) > 44 || l.length < 4 || l.length > 8 || l.some((m) => CORNERS.includes(m))) return null;
    const c = cList(p).find((m) => { const f = cFacts(p, m); return !f.now && !f.in2.length && f.edgeReplies.length === 0 && openness(p, m) <= 1; });
    if (c === undefined) return null;
    const v = await values(p);
    if (byValue(v)[0] !== c || v.get(byValue(v)[1]!)! > best(v) - 3 || Math.abs(best(v)) > 12) return null;
    return [`${name(c)}: no corner now or in two, no reply on that edge, openness ${openness(p, c)}`, `openness: ${l.map((m) => `${name(m)} ${openness(p, m)}`).join(', ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // A corner that flips little against a greedy move that flips a lot.
  'corner-vs-greedy': async (p) => {
    const l = legalMoves(p);
    const corners = l.filter((m) => CORNERS.includes(m));
    if (discs(p) < 26 || discs(p) > 46 || l.length < 4 || l.length > 6 || corners.length !== 1) return null;
    const greedy = l.reduce((a, b) => (flipCount(p, b) > flipCount(p, a) ? b : a));
    if (flipCount(p, corners[0]!) > 2 || flipCount(p, greedy) < 5) return null;
    const v = await values(p);
    if (v.get(corners[0]!)! < best(v) || v.get(greedy)! > best(v) - 8) return null;
    return [`flips: ${l.map((m) => `${name(m)} ${flipCount(p, m)}`).join(', ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // X-square moves: one gives the corner at once, another doesn't (the diagonal is blocked).
  'x-one-of-two': async (p) => {
    const l = legalMoves(p);
    const xs = l.filter((m) => X_SQUARES.includes(m));
    if (discs(p) < 14 || discs(p) > 34 || l.length < 4 || l.length > 7 || xs.length < 2 || l.some((m) => CORNERS.includes(m))) return null;
    const giving = xs.filter((m) => givesCorner(p, m).length > 0);
    if (giving.length !== 1 || l.filter((m) => givesCorner(p, m).length > 0).length !== 1) return null;
    return [`X-squares: ${xs.map((m) => `${name(m)} ${givesCorner(p, m).length ? `gives ${givesCorner(p, m).map(name).join('/')}` : 'safe for now'}`).join(', ')}`];
  },
  // Few moves, exactly one hands over a corner, and it isn't next to a corner (a flip opens the line).
  'threat-hidden': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 16 || discs(p) > 40 || l.length < 4 || l.length > 6 || l.some((m) => CORNERS.includes(m))) return null;
    const giving = l.filter((m) => givesCorner(p, m).length > 0);
    if (giving.length !== 1 || X_SQUARES.includes(giving[0]!) || C_SQUARES.includes(giving[0]!)) return null;
    return [`gives a corner: ${name(giving[0]!)} → ${givesCorner(p, giving[0]!).map(name).join('/')}`, `others safe: ${l.filter((m) => m !== giving[0]).map(name).join(', ')}`];
  },
  // 6–8 moves, two hand over a corner: one an X- or C-square, one elsewhere.
  'threat-two': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 18 || discs(p) > 44 || l.length < 6 || l.length > 8 || l.some((m) => CORNERS.includes(m))) return null;
    const giving = l.filter((m) => givesCorner(p, m).length > 0);
    const near = giving.filter((m) => X_SQUARES.includes(m) || C_SQUARES.includes(m));
    if (giving.length !== 2 || near.length !== 1) return null;
    return [`give a corner: ${giving.map((m) => `${name(m)} → ${givesCorner(p, m).map(name).join('/')}`).join(', ')}`];
  },
  // 4–5 moves with clearly different reply counts; the fewest is a good move.
  'mobility-example': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 14 || discs(p) > 28 || l.length < 4 || l.length > 5) return null;
    const r = l.map((m) => replies(p, m)).sort((a, b) => a - b);
    if (r[1]! - r[0]! < 3 || r[r.length - 1]! - r[0]! < 6) return null;
    const v = await values(p);
    const f = fewest(l, (m) => replies(p, m))[0]!;
    if (v.get(f)! < best(v) - 1 || !plain(f) || Math.abs(best(v)) > 12) return null;
    return [`replies: ${l.map((m) => `${name(m)} ${replies(p, m)}`).join(', ')}`, `flips: ${l.map((m) => `${name(m)} ${flipCount(p, m)}`).join(', ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // 5–6 moves, the fewest replies by at least 2, and a good move.
  'mobility-try': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 16 || discs(p) > 34 || l.length < 5 || l.length > 6) return null;
    const a = fewest(l, (m) => replies(p, m));
    const next = Math.min(...l.filter((m) => !a.includes(m)).map((m) => replies(p, m)));
    if (a.length !== 1 || next - replies(p, a[0]!) < 3 || !plain(a[0]!)) return null;
    const v = await values(p);
    if (v.get(a[0]!)! < best(v) - 1 || Math.abs(best(v)) > 12) return null;
    return [`replies: ${l.map((m) => `${name(m)} ${replies(p, m)}`).join(', ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // Openness, worked: few moves, a clear quietest move that's good, and a greedy loud move that loses.
  'openness-example': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 10 || discs(p) > 22 || l.length < 4 || l.length > 6) return null;
    const o = l.map((m) => openness(p, m)).sort((a, b) => a - b);
    if (o[1]! - o[0]! < 2) return null;
    const q = fewest(l, (m) => openness(p, m));
    const greedy = l.reduce((a, b) => (flipCount(p, b) > flipCount(p, a) ? b : a));
    if (q.length !== 1 || !plain(q[0]!) || q[0] === greedy || flipCount(p, greedy) < 3) return null;
    const v = await values(p);
    if (v.get(q[0]!)! < best(v) - 1 || v.get(greedy)! > best(v) - 8 || Math.abs(best(v)) > 10) return null;
    return [`openness: ${l.map((m) => `${name(m)} ${openness(p, m)}`).join(', ')}`, `flips: ${l.map((m) => `${name(m)} ${flipCount(p, m)}`).join(', ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // Count one move's open squares: few discs, a move flipping 1-2 discs with 3-4 open squares.
  'openness-count': async (p) => {
    if (discs(p) < 8 || discs(p) > 14) return null;
    const m = legalMoves(p).find((x) => plain(x) && flipCount(p, x) === 2 && openness(p, x) >= 3 && openness(p, x) <= 4);
    if (m === undefined) return null;
    return [`${name(m)} flips ${flipsFor(p.cells, p.toMove, m).map(name).join(' ')}; open squares ${openSquares(p, m).map(name).join(' ')}`];
  },
  // Find the quietest: 4-6 moves, a clear quietest that's good.
  'quietest-try': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 12 || discs(p) > 24 || l.length < 4 || l.length > 6) return null;
    const o = l.map((m) => openness(p, m)).sort((a, b) => a - b);
    if (o[1]! - o[0]! < 2) return null;
    const q = fewest(l, (m) => openness(p, m));
    if (q.length !== 1 || !plain(q[0]!)) return null;
    const v = await values(p);
    if (v.get(q[0]!)! < best(v) - 1 || Math.abs(best(v)) > 10) return null;
    return [`openness: ${l.map((m) => `${name(m)} ${openness(p, m)}`).join(', ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // Fewer discs is a result, not the rule: the fewest-flips move is loud and loses; the quietest flips more and is good.
  'flips-trap': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 10 || discs(p) > 22 || l.length < 4 || l.length > 7) return null;
    const least = fewest(l, (m) => flipCount(p, m));
    const q = fewest(l, (m) => openness(p, m));
    if (least.length !== 1 || q.length !== 1 || q[0] === least[0] || !plain(q[0]!) || !plain(least[0]!)) return null;
    if (flipCount(p, q[0]!) <= flipCount(p, least[0]!) || openness(p, least[0]!) - openness(p, q[0]!) < 2) return null;
    const v = await values(p);
    if (v.get(q[0]!)! < best(v) - 1 || v.get(least[0]!)! > best(v) - 6 || Math.abs(best(v)) > 10) return null;
    return [`openness: ${l.map((m) => `${name(m)} ${openness(p, m)}`).join(', ')}`, `flips: ${l.map((m) => `${name(m)} ${flipCount(p, m)}`).join(', ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // Edges, worked: a loud edge move (not C/corner) that loses clearly, and a quiet move inside that's best.
  'edge-example': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 16 || discs(p) > 30 || l.length < 5 || l.length > 8 || l.some((m) => CORNERS.includes(m))) return null;
    const plainEdge = l.filter((m) => isEdge(m) && !C_SQUARES.includes(m));
    const loud = plainEdge.filter((m) => openness(p, m) >= 4);
    const idea = ideaMoves('edges', p)!.filter(plain);
    if (loud.length === 0 || idea.length !== 1) return null;
    const v = await values(p);
    if (v.get(idea[0]!)! < best(v) - 1 || loud.some((m) => v.get(m)! > best(v) - 8) || Math.abs(best(v)) > 10) return null;
    return [`openness: ${l.map((m) => `${name(m)} ${openness(p, m)}`).join(', ')}`, `loud edge: ${loud.map(name).join(' ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // An edge move that's right: the best move is a quiet plain edge move, and the moves inside are loud.
  'edge-good': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 16 || discs(p) > 34 || l.length < 4 || l.length > 7 || l.some((m) => CORNERS.includes(m))) return null;
    const v = await values(p);
    const top = byValue(v)[0]!;
    if (!isEdge(top) || C_SQUARES.includes(top) || openness(p, top) > 1) return null;
    const inside = l.filter(plain);
    if (inside.length < 2 || inside.some((m) => openness(p, m) <= openness(p, top) || v.get(m)! > best(v) - 4) || Math.abs(best(v)) > 10) return null;
    return [`openness: ${l.map((m) => `${name(m)} ${openness(p, m)}`).join(', ')}`, `best: ${name(top)}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // One move forces a corner in 2, and the opponent has few replies after it.
  'corner-in-2-easy': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 24 || discs(p) > 50 || l.length < 3 || l.length > 6 || l.some((m) => CORNERS.includes(m))) return null;
    const f = cornerForcingMoves(p, { inMoves: 2 });
    if (f.length !== 1 || X_SQUARES.includes(f[0]!)) return null;
    const after = play(p, f[0]!);
    const rs = legalMoves(after);
    if (rs.length < 2 || rs.length > 4) return null;
    const mine = (r: number) => legalMovesFor(play(after, r).cells, p.toMove).filter((m) => CORNERS.includes(m)).map(name);
    const v = await values(p);
    if (v.get(f[0]!)! < best(v) - 2) return null; // forcing the corner should also be a good move
    return [`forcing: ${name(f[0]!)}; replies after it: ${rs.map((r) => `${name(r)} → ${mine(r).join('/') || '(none: must be a pass)'}`).join(', ')}`];
  },
  'corner-in-2-try': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 24 || discs(p) > 50 || l.length < 5 || l.length > 8 || l.some((m) => CORNERS.includes(m))) return null;
    const f = cornerForcingMoves(p, { inMoves: 2 });
    if (f.length !== 1) return null;
    const rs = legalMoves(play(p, f[0]!));
    if (rs.length < 4 || rs.length > 6) return null;
    const v = await values(p);
    if (v.get(f[0]!)! < best(v) - 2) return null;
    return [`forcing: ${name(f[0]!)}; ${rs.length} replies; engine: ${fmt(v, byValue(v))}`];
  },
  // Black or White to move with two empty squares and two moves: one wins, the other doesn't.
  'two-empties': async (p) => {
    const l = legalMoves(p);
    if (count(p.cells).empty !== 2 || l.length !== 2) return null;
    const v = await values(p);
    const [a, b] = byValue(v);
    if (v.get(a!)! <= 0 || v.get(b!)! >= 0) return null;
    return [`exact: ${fmt(v, [a!, b!])}`];
  },
  // One first move forces a corner in 3; few moves now and few replies after it.
  'corner-in-3': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 30 || discs(p) > 52 || l.length < 3 || l.length > 6 || l.some((m) => CORNERS.includes(m))) return null;
    if (cornerForcingMoves(p, { inMoves: 2 }).length > 0) return null;
    const f = cornerForcingMoves(p, { inMoves: 3 });
    if (f.length !== 1) return null;
    const rs = legalMoves(play(p, f[0]!));
    if (rs.length < 1 || rs.length > 3) return null;
    return [`forcing: ${name(f[0]!)}; replies after it: ${rs.map(name).join(', ')}`];
  },
  // Endgame, 8–12 empties: every odd-region move is within 2 of best, every even-region move ≥4 worse.
  'regions-example': async (p) => {
    const l = legalMoves(p);
    const e = count(p.cells).empty;
    if (e < 8 || e > 12 || l.length < 3 || l.length > 5) return null;
    const odd = oddRegionMoves(p);
    if (odd.length === 0 || odd.length === l.length) return null;
    const rs = regions(p.cells);
    if (rs.length < 2 || rs.length > 3 || l.some((m) => givesCorner(p, m).length > 0)) return null;
    const v = await values(p);
    if (odd.some((m) => v.get(m)! < best(v) - 2) || l.some((m) => !odd.includes(m) && v.get(m)! > best(v) - 4)) return null;
    return [`regions: ${rs.map((r) => r.map(name).join(' ')).join(' | ')}`, `odd-region moves: ${odd.map(name).join(', ')}`, `exact: ${fmt(v, byValue(v))}`];
  },
  // Opening, 8–14 discs: the quiet central move is good, edge moves lose clearly.
  'opening': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 8 || discs(p) > 14 || l.length < 5 || l.length > 8) return null;
    const idea = ideaMoves('opening-principles', p)!;
    if (idea.length !== 1 || !plain(idea[0]!)) return null;
    const edges = l.filter(isEdge);
    if (edges.length < 2) return null;
    const v = await values(p);
    if (v.get(idea[0]!)! < best(v) - 1 || Math.abs(best(v)) > 8 || edges.some((m) => v.get(m)! > best(v) - 6)) return null;
    return [`openness: ${l.map((m) => `${name(m)} ${openness(p, m)}`).join(', ')}`, `edge moves: ${edges.map(name).join(', ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // Late game, exactly one legal move, flipping along a single line of 2+ discs: easy to miss, can't pass.
  'pass-hidden': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 54 || l.length !== 1) return null;
    const lines = flipLines(p.cells, p.toMove, l[0]!);
    if (lines.length !== 1 || lines[0]!.flipped.length < 2) return null;
    return [`only move: ${name(l[0]!)} flips ${lines[0]!.flipped.map(name).join(' ')} (closed by ${name(lines[0]!.anchor)})`];
  },
  // Few discs; exactly one legal move flips only along a diagonal; some empty squares next to opponent discs aren't moves.
  'legal-example': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 9 || discs(p) > 13 || l.length < 4 || l.length > 6) return null;
    const diag = l.filter((m) => flipLines(p.cells, p.toMove, m).every((ln) => Math.abs(ln.flipped[0]! - m) % 8 !== 0 && Math.abs(ln.flipped[0]! - m) !== 1));
    if (diag.length !== 1) return null;
    const opp = opponent(p.toMove);
    const near = [...Array(64).keys()].filter((sq) => p.cells[sq] === 0 && !l.includes(sq)
      && [-9, -8, -7, -1, 1, 7, 8, 9].some((d) => { const t = sq + d; return t >= 0 && t < 64 && Math.abs((t & 7) - (sq & 7)) <= 1 && p.cells[t] === opp; }));
    return [`moves: ${l.map((m) => `${name(m)} (${flipsFor(p.cells, p.toMove, m).map(name).join(' ')})`).join(', ')}`, `diagonal only: ${name(diag[0]!)}`, `next to ${p.toMove === BLACK ? 'white' : 'black'} but not moves: ${near.map(name).join(' ')}`];
  },
  // Few discs; a move flipping in two or three directions.
  'flips-example': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 8 || discs(p) > 14) return null;
    const m = l.find((x) => flipLines(p.cells, p.toMove, x).length >= 2 && flipsFor(p.cells, p.toMove, x).length <= 4);
    if (m === undefined) return null;
    return [`${name(m)}: ${flipLines(p.cells, p.toMove, m).map((ln) => `${ln.flipped.map(name).join(' ')} (closed by ${name(ln.anchor)})`).join('; ')}`];
  },
  // A side owns a corner with stable discs along an edge, and has other edge discs that aren't stable.
  'stability-example': async (p) => {
    if (discs(p) < 22 || discs(p) > 40) return null;
    const st = stableDiscs(p.cells);
    for (const side of [BLACK, WHITE]) {
      const mine = [...Array(64).keys()].filter((sq) => p.cells[sq] === side);
      const stable = mine.filter((sq) => st.has(sq));
      const edgeUnstable = mine.filter((sq) => !st.has(sq) && ((sq >> 3) % 7 === 0 || (sq & 7) % 7 === 0));
      const otherStable = [...st].filter((sq) => p.cells[sq] !== side).length;
      if (stable.length >= 3 && stable.length <= 5 && edgeUnstable.length >= 1 && edgeUnstable.length <= 3 && otherStable === 0 && CORNERS.some((c) => p.cells[c] === side)) {
        return [`${side === BLACK ? 'black' : 'white'} stable: ${stable.map(name).join(' ')}; edge, not stable: ${edgeUnstable.map(name).join(' ')}`];
      }
    }
    return null;
  },
  // Few discs; the side to move has a mix of frontier and interior discs.
  'frontier-example': async (p) => {
    if (discs(p) < 12 || discs(p) > 18) return null;
    const mine = [...Array(64).keys()].filter((sq) => p.cells[sq] === p.toMove);
    const front = frontierDiscs(p.cells, p.toMove);
    const interior = mine.filter((sq) => !front.includes(sq));
    if (mine.length < 7 || mine.length > 9 || interior.length < 2 || interior.length > 3) return null;
    return [`frontier: ${front.map(name).join(' ')}; interior: ${interior.map(name).join(' ')}`];
  },
  // Exactly one perfectly quiet move, a good one; another move flips one disc but gives a new move.
  'pqm-example': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 12 || discs(p) > 24 || l.length < 5 || l.length > 8) return null;
    const pq = l.filter((m) => isPerfectlyQuiet(p, m));
    if (pq.length !== 1 || !plain(pq[0]!)) return null;
    const opp = opponent(p.toMove);
    const before = new Set(legalMovesFor(p.cells, opp));
    const almost = l.filter((m) => m !== pq[0] && flipCount(p, m) === 1);
    if (almost.length === 0) return null;
    const v = await values(p);
    if (v.get(pq[0]!)! < best(v) || Math.abs(best(v)) > 10) return null; // the quiet move is (joint) best
    return [`pqm: ${name(pq[0]!)}`, `one flip but not perfectly quiet: ${almost.map((m) => `${name(m)} gives ${legalMovesFor(play(p, m).cells, opp).filter((r) => !before.has(r)).map(name).join(' ')}`).join('; ')}`, `engine: ${fmt(v, byValue(v))}`];
  },
  // Few discs; a move whose quiet flip is spoiled by exactly one poison disc.
  'poison-example': async (p) => {
    const l = legalMoves(p);
    if (discs(p) < 9 || discs(p) > 16) return null;
    const m = l.find((x) => poisonDiscs(p, x).length === 1 && flipCount(p, x) <= 3);
    if (m === undefined) return null;
    return [`${name(m)}: poison ${poisonDiscs(p, m).map(name).join(' ')}; lines ${flipLines(p.cells, p.toMove, m).map((ln) => `${ln.flipped.map(name).join(' ')} (closed by ${name(ln.anchor)})`).join('; ')}`];
  },
  // The side to move has 1–3 discs; some moves let the opponent wipe it out, an edge move doesn't.
  'wipeout-example': async (p) => {
    const l = legalMoves(p);
    const c = count(p.cells);
    const mine = p.toMove === BLACK ? c.black : c.white;
    if (mine > 4 || l.length < 2 || l.length > 6) return null;
    const bad = answerFor(p, { rule: 'wiped' }).squares;
    const ok = l.filter((m) => !bad.includes(m));
    if (bad.length === 0 || ok.length === 0) return null;
    return [`${mine} discs; wiped after: ${bad.map(name).join(' ')}; survive: ${ok.map(name).join(' ')}`];
  },
};

const find = KINDS[kind ?? ''];
if (!find) {
  console.log(`kinds: ${Object.keys(KINDS).join(', ')}`);
  process.exit(1);
}
let found = 0;
for (const b of data.positions) {
  if (found >= Number(n)) break;
  const p = fromEngineBoard(b);
  const facts = await find(p);
  if (facts) {
    show(p, facts);
    found++;
  }
}
if (!found) console.log('none found');
engine.stop();
