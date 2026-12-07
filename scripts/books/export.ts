// Merges the verified book material into the bank the trainer reads (all private, book-derived):
//   data/private/bank/puzzles.json   drillable positions with checked answers
//   data/private/bank/diagrams.json  illustration positions for lessons
//   data/private/bank/REPORT.md      what was checked and where the books were wrong
// Run after the extract → interpret → verify scripts of each book.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CONCEPTS, levelOf, moveConcepts, type Concept } from '../../src/core/concepts.ts';
import { fromEngineBoard, parseSquare } from '../../src/core/notation.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BOOKS = path.join(ROOT, 'data/private/books');
const OUT = path.join(ROOT, 'data/private/bank');
const read = (p: string) => JSON.parse(readFileSync(path.join(BOOKS, p), 'utf8'));

export interface BankPuzzle {
  id: string;
  ref: string; // "Rose Ex 3-6", "Rose P42", "Fang p37 #3", "Landau D40"
  book: 'rose' | 'fang' | 'landau';
  board: string; // engine format, side to move included
  task: string;
  prompt: string;
  answer: string[]; // accepted answers (moves, or "succeeds"/"fails" for yes/no tasks)
  bookAnswer: string;
  verdict: 'agrees' | 'fine' | 'replaced';
  note?: string; // why the answer differs from the book, when it does
  concepts: Concept[];
  level: keyof typeof CONCEPTS;
  depth?: number; // take-a-corner: moves allowed
}

export interface BankDiagram {
  id: string;
  ref: string;
  book: 'rose' | 'fang' | 'landau';
  board: string;
  caption: string;
  sequence?: string[];
  concepts: Concept[];
}

// Where each book teaches what (see docs/othello-knowledge.md for the source of these ranges).
const ROSE_CHAPTER: Record<number, Concept[]> = {
  1: ['rules'], 2: ['corners', 'stability', 'x-square', 'c-square'], 3: ['mobility', 'frontier', 'quiet-move', 'poison'],
  4: ['openings', 'quiet-move'], 5: ['edges', 'tempo', 'free-move', 'unbalanced-edge', 'pairs', 'anchor'],
  6: ['endgame-technique', 'interior-sweep', 'diagonal-control', 'swindle'], 7: ['defense', 'access'], 8: ['parity'],
  9: ['corner-attack', 'stoner-trap', 'tesuji'], 10: ['swindle', 'tesuji'], 11: ['openings'],
  12: ['shape', 'edges', 'prioritization'], 13: ['counting', 'parity'], 15: ['corner-attack', 'board-vision'], 16: ['prioritization'],
};

function fangConcepts(page: number, task: string): Concept[] {
  const byTask: Record<string, Concept[]> = {
    'legal-moves': ['rules', 'board-vision'], wipeout: ['wipeout', 'endgame-technique'], 'worst-moves': ['x-square', 'c-square'],
    'forced-corner': ['mobility', 'tempo'], pqm: ['perfectly-quiet-move', 'quiet-move'], tempo: ['tempo', 'mobility'], count: ['counting'],
  };
  if (byTask[task]) return byTask[task]!;
  if (page <= 13) return ['rules', 'board-vision'];
  if (page <= 26) return ['corners', 'stability', 'x-square', 'c-square'];
  if (page <= 37) return ['mobility', 'quiet-move', 'frontier'];
  if (page <= 40) return ['anchor', 'wipeout'];
  if (page <= 41) return ['edges', 'frontier'];
  if (page <= 46) return ['openings', 'quiet-move'];
  if (page <= 55) return ['mobility', 'tempo', 'free-move'];
  if (page <= 59) return ['endgame-technique', 'wipeout'];
  return ['counting', 'endgame-technique'];
}

const LANDAU_RANGES: [number, number, Concept[]][] = [
  [2, 4, ['corners', 'stability', 'x-square']], [5, 10, ['mobility', 'frontier', 'quiet-move']], [11, 11, ['mobility', 'tempo']],
  [12, 14, ['c-square', 'corner-attack']], [15, 18, ['unbalanced-edge', 'edges', 'corner-attack']], [19, 24, ['stoner-trap', 'diagonal-control']],
  [25, 30, ['tempo', 'free-move']], [31, 35, ['parity']], [36, 43, ['access', 'poison', 'defense']], [44, 45, ['semi-forcing', 'defense']],
  [46, 48, ['mobility', 'wipeout', 'anchor']], [49, 53, ['openings']], [54, 56, ['perfectly-quiet-move', 'quiet-move', 'openings']],
  [57, 62, ['shape']], [63, 68, ['counting', 'interior-sweep']], [69, 76, ['parity', 'endgame-technique']], [77, 79, ['edges']],
  [80, 86, ['edges', 'tempo', 'unbalanced-edge']], [87, 90, ['prioritization']], [91, 92, ['prioritization']],
];
const landauConcepts = (n: number) => LANDAU_RANGES.find(([lo, hi]) => n >= lo && n <= hi)?.[2] ?? [];

const side = (board: string) => (board.endsWith('O') ? 'White' : 'Black');

function tagged(board: string, source: Concept[], answer: string[]): { concepts: Concept[]; level: keyof typeof CONCEPTS } {
  const pos = fromEngineBoard(board);
  const fromMove = /^[a-h][1-8]$/.test(answer[0] ?? '') ? moveConcepts(pos, parseSquare(answer[0]!)) : [];
  const concepts = [...new Set([...source, ...fromMove])];
  return { concepts, level: levelOf(source[0] ?? concepts[0] ?? 'board-vision') };
}

function noteFor(verdict: string, detail: string): string | undefined {
  if (verdict === 'agrees') return undefined;
  if (verdict === 'fine') return `The book's move is within 2 discs of the best: ${detail}`;
  return `The book's answer doesn't hold up: ${detail}`;
}

function main() {
  const puzzles: BankPuzzle[] = [];
  const diagrams: BankDiagram[] = [];
  const report: string[] = ['# Book positions: verification report', ''];
  const keep = (v: string) => v === 'agrees' || v === 'fine' || v === 'replaced';

  // --- Rose ---
  const rose = read('rose/verified.json') as { id: string; label: string | null; task: { type: string; inMoves?: number; corner?: string; orWin?: boolean }; board: string; bookMoves: string[]; answer: string[]; verdict: string; detail: string }[];
  for (const v of rose) {
    if (!keep(v.verdict) || v.answer.length === 0) continue;
    const isPuzzle = v.id.includes(':puzzle:');
    const chapter = isPuzzle ? 15 : Number(v.id.split(':')[2]!.split('-')[0]);
    const t = v.task;
    const prompt = t.type === 'take-corner'
      ? `${side(v.board)} ${t.corner ? `takes ${t.corner}` : 'takes a corner'}${t.orWin ? ' (or wins)' : ''} by force within ${t.inMoves} moves. First move?`
      : t.type === 'stoner-check' ? 'White to move: does a Stoner trap starting with b7 work?'
      : t.type === 'best-move-and-score' ? `${side(v.board)} to move: find the best move and the final score.`
      : chapter === 7 ? `${side(v.board)} to move: find a good defensive move.` : `${side(v.board)} to move: find the best move.`;
    const label = isPuzzle ? `Rose P${v.id.split(':')[2]}` : `Rose Ex ${v.id.split(':')[2]}`;
    // Take-a-corner puzzles are reading practice (curriculum units "in 2" in S1, "in 3" in S2); the
    // tactics they use come later, so corner-attack stays a secondary tag.
    const source: Concept[] = t.type === 'take-corner'
      ? ['reading', 'corners', 'corner-attack'] : ROSE_CHAPTER[chapter] ?? [];
    puzzles.push({
      id: v.id, ref: label, book: 'rose', board: v.board, task: t.type, prompt, answer: v.answer, bookAnswer: v.bookMoves.join('/'),
      verdict: v.verdict as BankPuzzle['verdict'], note: noteFor(v.verdict, v.detail), ...tagged(v.board, source, v.answer),
      ...(t.type === 'take-corner' ? { depth: t.inMoves ?? 3, level: (t.inMoves ?? 3) <= 2 ? 'L1' as const : (t.inMoves ?? 3) === 3 ? 'L2' as const : 'L4' as const } : {}),
    });
  }
  for (const p of read('rose/positions.json') as { id: string; label: string | null; kind: string; chapter: number | null; board: string; caption: string[]; sequence?: { sq: string }[] }[]) {
    if (p.kind !== 'diagram' && p.kind !== 'answer') continue;
    diagrams.push({ id: p.id, ref: `Rose ${p.label ?? p.id}`, book: 'rose', board: p.board, caption: p.caption.join(' · '), sequence: p.sequence?.map((m) => m.sq), concepts: ROSE_CHAPTER[p.chapter ?? 0] ?? [] });
  }

  // --- Fang ---
  const fang = read('fang/verified.json') as { id: string; task: string; board: string; book: string; answer: string[]; verdict: string; detail: string }[];
  const FANG_PROMPTS: Record<string, string> = {
    'legal-moves': 'find every legal move', wipeout: 'play out a forced wipeout. First move?', 'worst-moves': 'find the two worst moves',
    'forced-corner': 'force your opponent to give up a corner. First move?', pqm: 'find the perfectly quiet move', tempo: 'find the best move', count: 'find the winning move (count it out)',
  };
  for (const v of fang) {
    if (!keep(v.verdict) || v.answer.length === 0) continue;
    const [page, n] = v.id.split(':')[2]!.split('-');
    puzzles.push({
      id: v.id, ref: `Fang p${page} #${n}`, book: 'fang', board: v.board, task: v.task, prompt: `${side(v.board)} to move: ${FANG_PROMPTS[v.task] ?? 'find the best move'}.`,
      answer: v.answer, bookAnswer: v.book, verdict: v.verdict as BankPuzzle['verdict'], note: noteFor(v.verdict, v.detail),
      ...tagged(v.board, fangConcepts(Number(page), v.task), v.task === 'legal-moves' || v.task === 'worst-moves' ? [] : v.answer),
    });
  }
  for (const p of read('fang/positions.json') as { id: string; kind: string; page: number; board: string; caption: string[]; sequence?: { sq: string }[]; task: { type: string } }[]) {
    if (p.kind !== 'diagram' && p.kind !== 'answer') continue;
    diagrams.push({ id: p.id, ref: `Fang p${p.page}`, book: 'fang', board: p.board, caption: p.caption.join(' · '), sequence: p.sequence?.map((m) => m.sq), concepts: fangConcepts(p.page, p.task.type) });
  }

  // --- Landau ---
  const landau = read('landau/verified.json') as { id: string; label: string; claim: string[]; answer: string[]; verdict: string; detail: string; board: string; claimHolds: boolean | null }[];
  for (const v of landau) {
    if (!keep(v.verdict) || v.answer.length === 0) continue;
    const n = Number(/(\d+)/.exec(v.id)![1]);
    puzzles.push({
      id: v.id, ref: `Landau D${v.label.replace('Diagram ', '')}`, book: 'landau', board: v.board, task: 'best-move',
      prompt: `${side(v.board)} to move: find the best move.`, answer: v.answer, bookAnswer: v.claim.join('/'),
      verdict: v.verdict as BankPuzzle['verdict'], note: noteFor(v.verdict, v.detail), ...tagged(v.board, landauConcepts(n), v.answer),
    });
  }
  for (const p of read('landau/positions.json') as { id: string; label: string; kind: string; board: string; caption: string; sequence?: { sq: string }[] }[]) {
    if (p.kind !== 'diagram') continue;
    diagrams.push({ id: p.id, ref: `Landau D${p.label.replace('Diagram ', '')}`, book: 'landau', board: p.board, caption: p.caption, sequence: p.sequence?.map((m) => m.sq), concepts: landauConcepts(Number(/(\d+)/.exec(p.id)![1])) });
  }

  mkdirSync(OUT, { recursive: true });
  writeFileSync(path.join(OUT, 'puzzles.json'), JSON.stringify(puzzles, null, 1));
  writeFileSync(path.join(OUT, 'diagrams.json'), JSON.stringify(diagrams, null, 1));

  const tally = (rows: { verdict: string }[]) => Object.entries(rows.reduce<Record<string, number>>((t, r) => { t[r.verdict] = (t[r.verdict] ?? 0) + 1; return t; }, {})).map(([k, n]) => `${k} ${n}`).join(', ');
  report.push(
    '| Book | Checked | Result |', '|---|---|---|',
    `| Rose exercises | ${rose.filter((r) => r.id.includes(':ex:')).length} | ${tally(rose.filter((r) => r.id.includes(':ex:')))} |`,
    `| Rose take-a-corner puzzles | ${rose.filter((r) => r.id.includes(':puzzle:')).length} | ${tally(rose.filter((r) => r.id.includes(':puzzle:')))} |`,
    `| Fang exercises | ${fang.length} | ${tally(fang)} |`,
    `| Landau claims | ${landau.filter((r) => r.claimHolds !== null).length} checked | ${landau.filter((r) => r.claimHolds).length} hold, ${landau.filter((r) => r.claimHolds === false).length} don't (${landau.filter((r) => r.claimHolds === null).length} illustrations not checked) |`,
    `| Landau diagrams as puzzles | ${landau.length} | ${tally(landau)} |`, '',
    `Puzzle bank: ${puzzles.length} puzzles (Rose ${puzzles.filter((p) => p.book === 'rose').length}, Fang ${puzzles.filter((p) => p.book === 'fang').length}, Landau ${puzzles.filter((p) => p.book === 'landau').length}); ${diagrams.length} lesson diagrams.`, '',
    'By level:', '', ...Object.keys(CONCEPTS).map((l) => `- ${l}: ${puzzles.filter((p) => p.level === l).length} puzzles`), '',
    '## Where the books and the engine disagree', '',
    '| Position | Verdict | Detail |', '|---|---|---|',
    ...[...rose.map((r) => ({ ref: r.label ?? r.id, ...r })), ...fang.map((r) => ({ ref: r.id, ...r }))]
      .filter((r) => r.verdict !== 'agrees').map((r) => `| ${r.ref} | ${r.verdict} | ${r.detail} |`),
    // For Landau, what matters is whether his statement holds, not whether his move is the very best.
    ...landau.filter((r) => r.claimHolds === false).map((r) => `| Landau ${r.label} | claim doesn't hold | ${r.detail} |`), '',
  );
  writeFileSync(path.join(OUT, 'REPORT.md'), report.join('\n'));
  console.log(report.slice(2, 20).join('\n'));
}

main();
