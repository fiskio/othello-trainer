// Verifies Rose's exercises (engine) and take-a-corner puzzles (exhaustive search) against the
// book's answers. Output: data/private/books/rose/verified.json and report.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BLACK, WHITE, count, isLegal, opponent, type Position } from '../../src/core/board.ts';
import { fromEngineBoard, parseSquare, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { cornerForcingMoves } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';
import type { Answer } from './answers-rose.ts';
import type { RosePosition } from './interpret-rose.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DIR = path.join(ROOT, 'data/private/books/rose');
const PERFECT_EMPTIES = 22; // solve exactly at or below this many empty squares
const MIDGAME_LEVEL = 24;
const CLEAR_MARGIN = 3; // a replacement answer must beat every other move by this many discs

export type Verdict =
  | 'agrees' // the book's move is best (or a forced solution)
  | 'fine' // within 2 discs of best: kept, engine's choice noted
  | 'replaced' // book wrong or unusable; a clear answer exists and replaces it
  | 'dropped' // no clear answer: kept as an illustration, not drilled
  | 'unchecked'; // nothing to check against (no board or no answer)

export interface Verified {
  id: string;
  label: string | null;
  task: RosePosition['task'] | { type: 'stoner-check' };
  board: string;
  bookMoves: string[];
  answer: string[]; // what the trainer accepts
  verdict: Verdict;
  detail: string;
  engine?: { level: number; exact: boolean; moves: { move: string; value: number }[] };
}

const mirror = (sq: string) => squareName((parseSquare(sq) & ~7) | (7 - (parseSquare(sq) & 7)));
const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);

function verifyPuzzle(p: RosePosition, a: Answer | undefined, manual: { toMove?: 'black' | 'white' }): Verified {
  const t = p.task as Extract<RosePosition['task'], { type: 'take-corner' }>;
  let pos: Position = fromEngineBoard(p.board);
  const notes: string[] = [];
  if (manual.toMove && (manual.toMove === 'black' ? BLACK : WHITE) !== pos.toMove) {
    pos = { cells: pos.cells, toMove: opponent(pos.toMove) };
    notes.push(`caption names the wrong side; ${manual.toMove} to move`);
  }
  const goal = { inMoves: t.inMoves, corners: t.corner ? [parseSquare(t.corner)] : undefined, orWin: t.orWin };
  const solutions = cornerForcingMoves(pos, goal).map(squareName);
  const book = a?.moves ?? [];
  const base = { id: p.id, label: p.label, task: p.task, board: toEngineBoard(pos), bookMoves: book };
  if (solutions.length === 0) {
    return { ...base, answer: [], verdict: 'dropped', detail: [...notes, `no forced corner in ${t.inMoves} exists on the printed board`].join('; ') };
  }
  if (book.some((m) => solutions.includes(m))) {
    const others = solutions.filter((s) => !book.includes(s));
    return { ...base, answer: solutions, verdict: 'agrees', detail: [...notes, others.length ? `also solves: ${others.join(' ')}` : 'unique solution'].join('; ') };
  }
  if (book.length && book.every((m) => solutions.includes(mirror(m)))) {
    notes.push(`answer printed mirrored a↔h (${book.join(' ')} → ${book.map(mirror).join(' ')})`);
    return { ...base, answer: solutions, verdict: 'agrees', detail: notes.join('; ') };
  }
  const why = book.length === 0 ? 'no book move' : book.every((m) => !isLegal(pos, parseSquare(m)))
    ? `book move ${book.join('/')} is not legal on the printed board`
    : `book move ${book.join('/')} does not force a corner`;
  return { ...base, answer: solutions, verdict: 'replaced', detail: [...notes, why, `forced solution: ${solutions.join(' ')}`].join('; ') };
}

async function verifyExercise(engine: Engine, p: RosePosition, a: Answer | undefined, answerSeq: Map<string, string>): Promise<Verified> {
  const pos = fromEngineBoard(p.board);
  const book = a?.moves.length ? a.moves : answerSeq.has(p.id) ? [answerSeq.get(p.id)!] : [];
  const base = { id: p.id, label: p.label, board: p.board, bookMoves: book };

  if (a?.stoner) {
    // "Can White spring an escape-proof Stoner trap starting with b7?" = after b7, does White
    // force a corner within its next two moves against every defence?
    const works = cornerForcingMoves(pos, { inMoves: 3 }).map(squareName).includes(a.stoner.start);
    const agrees = works === a.stoner.succeeds;
    return {
      ...base, task: { type: 'stoner-check' }, answer: [works ? 'succeeds' : 'fails'],
      verdict: agrees ? 'agrees' : 'replaced',
      detail: `book: trap ${a.stoner.succeeds ? 'succeeds' : `fails (${a.stoner.refutation})`}; search: White ${works ? 'forces' : 'does not force'} a corner in 3 starting with ${a.stoner.start}`,
    };
  }

  const empties = count(pos.cells).empty;
  const exact = empties <= PERFECT_EMPTIES;
  const level = exact ? 60 : MIDGAME_LEVEL;
  const res = await engine.analyze(p.board, level);
  const moves = res.moves.map((m) => ({ move: m.move, value: m.value }));
  const engineInfo = { level, exact, moves };
  if (book.length === 0) return { ...base, task: p.task, answer: [], verdict: 'unchecked', detail: 'no book answer', engine: engineInfo };

  const value = (sq: string) => moves.find((m) => m.move === sq)?.value;
  const illegal = book.filter((m) => value(m) === undefined);
  const best = moves[0]!;
  const second = moves[1];
  const clear = !second || best.value - second.value >= CLEAR_MARGIN;
  if (illegal.length === book.length) {
    return { ...base, task: p.task, answer: clear ? [best.move] : [], verdict: clear ? 'replaced' : 'dropped',
      detail: `book move ${book.join('/')} is not legal here (extraction or book error); best ${best.move} ${fmt(best.value)}`, engine: engineInfo };
  }
  const bookBest = Math.max(...book.map((m) => value(m) ?? -99));
  const loss = best.value - bookBest;
  const near = moves.filter((m) => best.value - m.value <= 2).map((m) => m.move);
  let scoreNote = '';
  if (a?.score) {
    const [, side, discs] = /(Black|White) (\d+)/.exec(a.score) ?? [];
    if (side) {
      const sideToMove = pos.toMove === BLACK ? 'Black' : 'White';
      const engineDiscs = 32 + (side === sideToMove ? best.value : -best.value) / 2;
      scoreNote = `; book score ${a.score}, engine ${side} ${engineDiscs}${Number(discs) === engineDiscs ? ' ✓' : ' ✗'}`;
    }
  }
  const head = `book ${book.join('/')} ${fmt(bookBest)}, best ${best.move} ${fmt(best.value)}${exact ? ' (exact)' : ` (level ${level})`}`;
  if (loss === 0) return { ...base, task: p.task, answer: near, verdict: 'agrees', detail: head + scoreNote, engine: engineInfo };
  if (loss <= 2) return { ...base, task: p.task, answer: near, verdict: 'fine', detail: `${head}; within ${loss}${scoreNote}`, engine: engineInfo };
  return {
    ...base, task: p.task, answer: clear ? [best.move] : [], verdict: clear ? 'replaced' : 'dropped',
    detail: `${head}; book loses ${loss}${clear ? `, ${best.move} is clearly best` : ', no single clear answer'}${scoreNote}`, engine: engineInfo,
  };
}

async function main() {
  const positions: RosePosition[] = JSON.parse(readFileSync(path.join(DIR, 'positions.json'), 'utf8'));
  const answers = new Map<string, Answer>(JSON.parse(readFileSync(path.join(DIR, 'answers.json'), 'utf8')).map((a: Answer) => [a.id, a]));
  const manualFile = path.join(DIR, 'answers-manual.json');
  const manual: Record<string, { toMove?: 'black' | 'white' }> = existsSync(manualFile) ? JSON.parse(readFileSync(manualFile, 'utf8')) : {};
  // Exercise 2-4's answer is the sequence in its answer diagram.
  const answerSeq = new Map(positions.filter((p) => p.kind === 'answer' && p.sequence?.length)
    .map((p) => [`rose:ex:${p.id.split(':')[2]}`, p.sequence![0]!.sq]));

  const seen = new Set<string>();
  const targets = positions.filter((p) => (p.kind === 'exercise' || p.kind === 'puzzle') && !seen.has(p.id) && seen.add(p.id));
  const engine = new Engine({ binDir: path.join(ROOT, 'engine/egaroucid/bin'), threads: 10 });
  await engine.ready;
  const results: Verified[] = [];
  for (const p of targets) {
    const a = answers.get(p.id);
    const v = p.kind === 'puzzle' ? verifyPuzzle(p, a, manual[p.id] ?? {}) : await verifyExercise(engine, p, a, answerSeq);
    results.push(v);
    console.log(`${v.id.padEnd(17)} ${v.verdict.padEnd(9)} ${v.detail}`);
  }
  engine.stop();
  writeFileSync(path.join(DIR, 'verified.json'), JSON.stringify(results, null, 1));

  const tally = (rs: Verified[]) => Object.entries(rs.reduce<Record<string, number>>((t, r) => { t[r.verdict] = (t[r.verdict] ?? 0) + 1; return t; }, {}))
    .map(([k, n]) => `${k} ${n}`).join(', ');
  const ex = results.filter((r) => r.id.includes(':ex:'));
  const pz = results.filter((r) => r.id.includes(':puzzle:'));
  const lines = [
    '# Rose: book answers vs engine', '',
    `Exercises (${ex.length}): ${tally(ex)}`, `Puzzles (${pz.length}): ${tally(pz)}`, '',
    '| Position | Verdict | Detail |', '|---|---|---|',
    ...results.filter((r) => r.verdict !== 'agrees').map((r) => `| ${r.label ?? r.id} | ${r.verdict} | ${r.detail} |`),
  ];
  writeFileSync(path.join(DIR, 'report.md'), `${lines.join('\n')}\n`);
  console.log(`\nExercises: ${tally(ex)}\nPuzzles: ${tally(pz)}`);
}

main();
