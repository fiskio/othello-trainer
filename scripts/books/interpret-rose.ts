// Turns raw boards (boards.json) into positions with a role, side to move, task, and the
// self-checks from the plan. Output: data/private/books/rose/positions.json
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  BLACK, EMPTY, WHITE, flipsFor, legalMovesFor, opponent, type Player,
} from '../../src/core/board.ts';
import { parseSquare, squareName } from '../../src/core/notation.ts';
import type { ExtractedBoard } from './extract-rose.ts';
import { readWords, toLines, lineText } from './text.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DIR = path.join(ROOT, 'data/private/books/rose');
const PDF = path.join(ROOT, 'books/othello-book-Brian-Rose.pdf');

type Kind = 'diagram' | 'exercise' | 'puzzle' | 'answer' | 'transcript' | 'figure';

export type Task =
  | { type: 'illustration' }
  | { type: 'best-move'; accept: 'best' | 'good' }
  | { type: 'best-move-and-score' }
  | { type: 'take-corner'; inMoves: number; corner?: string; orWin?: boolean }
  | { type: 'sequence' }
  | { type: 'transcript' };

export interface Move {
  sq: string;
  player: 'black' | 'white';
}

export interface RosePosition {
  id: string; // "rose:3-19", "rose:ex:7-3", "rose:puzzle:42", "rose:answer:6-1"
  boardId: string; // p020-b2
  page: number;
  label: string | null;
  caption: string[];
  chapter: number | null;
  kind: Kind;
  task: Task;
  toMove: 'black' | 'white' | null;
  /** The position the diagram asks about, in engine format (64 chars + side). */
  board: string;
  /** Moves shown with numbers, replayed from `board`. */
  sequence?: Move[];
  /** For "after the move" diagrams: the position before, and the move that led here. */
  before?: { board: string; move: Move };
  interpretation: 'static' | 'sequence' | 'after-move' | 'unresolved';
  problems: string[];
  /** 'fixed' when a manual correction from overrides.json was applied. */
  review: { status: 'auto' | 'fixed' | 'needs-review'; note?: string };
}

/** Manual corrections, keyed by board id (written by hand or by the review page). */
type Overrides = Record<string, Partial<Pick<ExtractedBoard, 'cells' | 'diamonds' | 'numbers' | 'label' | 'caption'>> & { note: string }>;

const NOT_POSITIONS = new Set(['Diagram 1-1', 'Diagram 1-2']);
const OPENING_TREE_PAGE = 87;
const name = (p: Player) => (p === BLACK ? 'black' : 'white');

function toCells(s: string): Uint8Array {
  return Uint8Array.from(s, (c) => (c === 'X' ? BLACK : c === 'O' ? WHITE : EMPTY));
}

function engineBoard(cells: Uint8Array, toMove: Player | null): string {
  let s = '';
  for (const c of cells) s += c === BLACK ? 'X' : c === WHITE ? 'O' : '-';
  return `${s} ${toMove === WHITE ? 'O' : 'X'}`;
}

function parseToMove(sub: string | undefined): { toMove: Player | null; passes: boolean } {
  if (!sub) return { toMove: null, passes: false };
  if (/^Black (to move|in \d|or win|[a-h][1-8] in)/.test(sub)) return { toMove: BLACK, passes: false };
  if (/^White (to move|in \d|or win|[a-h][1-8] in)/.test(sub)) return { toMove: WHITE, passes: false };
  if (/^White passes/.test(sub)) return { toMove: BLACK, passes: true };
  if (/^Black passes/.test(sub)) return { toMove: WHITE, passes: true };
  return { toMove: null, passes: false };
}

function parsePuzzle(sub: string): Task {
  const m = /^(Black|White)(?: ([a-h][1-8]))?( or win)? in (\d)/.exec(sub);
  if (!m) return { type: 'illustration' };
  return { type: 'take-corner', inMoves: Number(m[4]), corner: m[2], orWin: Boolean(m[3]) };
}

/**
 * Replays numbered moves from `start`, inserting passes where the rules force them. The drawn colour
 * of each numbered disc must be either its mover's colour or its colour at the end of the sequence.
 */
function replay(start: Uint8Array, first: Player, nums: { sq: string; n: number }[], drawn: Uint8Array): Move[] | null {
  let cells = start.slice();
  let player = first;
  const moves: Move[] = [];
  for (const { sq } of nums) {
    const i = parseSquare(sq);
    let flips = flipsFor(cells, player, i);
    if (flips.length === 0 && legalMovesFor(cells, player).length === 0) {
      player = opponent(player); // forced pass
      flips = flipsFor(cells, player, i);
    }
    if (flips.length === 0) return null;
    cells[i] = player;
    for (const f of flips) cells[f] = player;
    moves.push({ sq, player: name(player) });
    player = opponent(player);
  }
  const at = (sq: string) => drawn[parseSquare(sq)];
  const moverStyle = moves.every((m) => at(m.sq) === (m.player === 'black' ? BLACK : WHITE));
  const finalStyle = moves.every((m) => at(m.sq) === cells[parseSquare(m.sq)]);
  return moverStyle || finalStyle ? moves : null;
}

/** Other boards on the same or previous page: candidates for the position before a numbered move. */
type Neighbours = (b: ExtractedBoard) => ExtractedBoard[];

function interpret(
  b: ExtractedBoard, chapterOf: (page: number) => number | null, answerFor: Map<string, string>, earlier: Neighbours,
): RosePosition | null {
  if (b.label && NOT_POSITIONS.has(b.label)) return null;
  const sub = b.caption[1];
  const { toMove, passes } = parseToMove(sub);
  let kind: Kind;
  let task: Task = { type: 'illustration' };
  let id: string;
  if (b.page === OPENING_TREE_PAGE) {
    kind = 'figure';
    id = `rose:figure:${b.id}`;
  } else if (b.label?.startsWith('Exercise')) {
    kind = 'exercise';
    const n = b.label.slice('Exercise '.length);
    id = `rose:ex:${n}`;
    const ch = Number(n.split('-')[0]);
    task = ch === 13 ? { type: 'best-move-and-score' } : { type: 'best-move', accept: ch === 7 ? 'good' : 'best' };
  } else if (b.label?.startsWith('Puzzle')) {
    kind = 'puzzle';
    id = `rose:puzzle:${b.label.slice('Puzzle '.length)}`;
    task = parsePuzzle(sub ?? '');
  } else if (b.label?.startsWith('Diagram')) {
    kind = 'diagram';
    id = `rose:${b.label.slice('Diagram '.length)}`;
  } else if (answerFor.has(b.id)) {
    kind = 'answer';
    id = `rose:answer:${answerFor.get(b.id)}`;
    task = { type: 'sequence' };
  } else {
    kind = 'transcript';
    id = `rose:game:${b.id}`;
    task = { type: 'transcript' };
  }

  const cells = toCells(b.cells);
  const problems: string[] = [];
  if (b.uncertain.length) problems.push(`uncertain squares: ${b.uncertain.join(' ')}`);
  let board = engineBoard(cells, toMove);
  let interpretation: RosePosition['interpretation'] = 'static';
  let sequence: Move[] | undefined;
  let before: RosePosition['before'];

  if (b.numbers.length > 0) {
    const nums = b.numbers;
    const numbered = new Set(nums.map((x) => x.sq));
    const start = cells.slice();
    for (const sq of numbered) start[parseSquare(sq)] = EMPTY;
    const firstColor = cells[parseSquare(nums[0]!.sq)] === WHITE ? WHITE : BLACK;
    // 1) "After the move": one numbered disc, the discs it flipped drawn as diamonds.
    if (nums.length === 1 && b.diamonds.length > 0) {
      const sq = nums[0]!.sq;
      const mover = cells[parseSquare(sq)] as Player;
      const prior = cells.slice();
      prior[parseSquare(sq)] = EMPTY;
      for (const d of b.diamonds) prior[parseSquare(d)] = opponent(mover);
      const flips = flipsFor(prior, mover, parseSquare(sq)).map(squareName).sort();
      if (flips.join() === [...b.diamonds].sort().join()) {
        interpretation = 'after-move';
        before = { board: engineBoard(prior, mover), move: { sq, player: name(mover) } };
        board = engineBoard(cells, toMove ?? opponent(mover));
      } else {
        problems.push(`after-move check failed: ${sq} flips ${flips.join(' ') || 'nothing'}, diamonds ${b.diamonds.join(' ')}`);
      }
    }
    // 2) Without diamonds: a sequence played from the unnumbered discs (or, for full games, from the standard start).
    const centreOnly = [...start].every((c, i) => c === EMPTY || [27, 28, 35, 36].includes(i));
    const starts: Uint8Array[] = [start];
    if (centreOnly) {
      const std = new Uint8Array(64);
      std[27] = WHITE; std[28] = BLACK; std[35] = BLACK; std[36] = WHITE;
      starts.push(std);
    }
    for (const s of b.diamonds.length > 0 ? [] : starts) {
      for (const first of [toMove ?? firstColor, opponent(toMove ?? firstColor)]) {
        if (sequence) break;
        const moves = replay(s, first, nums, cells);
        if (moves) {
          sequence = moves;
          board = engineBoard(s, first);
          interpretation = 'sequence';
        }
      }
    }
    // 3) One move after an earlier diagram, with the flips drawn as ordinary discs.
    if (interpretation === 'static' && nums.length === 1) {
      const sq = parseSquare(nums[0]!.sq);
      const mover = cells[sq] as Player;
      for (const prev of earlier(b)) {
        const prior = toCells(prev.cells);
        const flips = flipsFor(prior, mover, sq);
        if (flips.length === 0) continue;
        const after = prior.slice();
        after[sq] = mover;
        for (const f of flips) after[f] = mover;
        if (after.every((c, i) => c === cells[i])) {
          interpretation = 'after-move';
          before = { board: engineBoard(prior, mover), move: { sq: nums[0]!.sq, player: name(mover) } };
          board = engineBoard(cells, toMove ?? opponent(mover));
          problems.length = 0;
          break;
        }
      }
    }
    if (interpretation === 'static') {
      interpretation = 'unresolved';
      problems.push(`numbered moves ${nums.map((x) => `${x.n}:${x.sq}`).join(' ')} don't replay legally`);
    }
  } else if (b.diamonds.length > 0 && kind !== 'figure') {
    problems.push(`diamonds without a numbered move: ${b.diamonds.join(' ')}`);
  }

  // The side to move must have a legal move, unless the caption says it passes.
  const finalSide = board.endsWith('O') ? WHITE : BLACK;
  const boardCells = toCells(board.slice(0, 64));
  if ((toMove !== null || kind === 'exercise' || kind === 'puzzle') && interpretation !== 'sequence') {
    if (toMove === null) problems.push('side to move unknown');
    else if (!passes && legalMovesFor(boardCells, finalSide).length === 0) problems.push(`${name(finalSide)} to move has no legal move`);
  }
  const discs = [...boardCells].filter((c) => c !== EMPTY).length;
  if (discs < 4 && interpretation !== 'sequence') problems.push(`only ${discs} discs`);

  return {
    id, boardId: b.id, page: b.page, label: b.label, caption: b.caption, chapter: chapterOf(b.page),
    kind, task, toMove: toMove === null ? null : name(toMove), board, sequence, before, interpretation, problems,
    review: { status: problems.length ? 'needs-review' : 'auto' },
  };
}

function main() {
  const overridesFile = path.join(DIR, 'overrides.json');
  const overrides: Overrides = existsSync(overridesFile) ? JSON.parse(readFileSync(overridesFile, 'utf8')) : {};
  const boards: ExtractedBoard[] = JSON.parse(readFileSync(path.join(DIR, 'boards.json'), 'utf8')).map((b: ExtractedBoard) => {
    const o = overrides[b.id];
    return o ? { ...b, ...o, uncertain: [] } : b;
  });
  const words = readWords(PDF);

  // Chapter of each page, from the running "Chapter N" headings.
  const chapterStarts = toLines(words).filter((l) => /^Chapter \d+$/.test(lineText(l)) && l[0]!.page > 8)
    .map((l) => ({ page: l[0]!.page, ch: Number(lineText(l).split(' ')[1]) }));
  const answersStart = words.find((w, i) => w.text === 'Answers' && words[i + 1]?.text === 'to' && w.page > 140)?.page ?? 1e9;
  const chapterOf = (page: number) => (page >= answersStart ? null : chapterStarts.filter((c) => c.page <= page).at(-1)?.ch ?? null);

  // Answer-page diagrams belong to the nearest "Exercise X-Y" heading above them on the same page.
  const answerFor = new Map<string, string>();
  for (const b of boards.filter((x) => !x.label && x.page >= answersStart)) {
    const heads = words.filter((w, i) => w.page === b.page && w.text === 'Exercise' && /^\d+-\d+$/.test(words[i + 1]?.text ?? '')
      && w.y0 <= b.bbox.y1);
    const head = heads.sort((a, z) => z.y0 - a.y0)[0];
    if (head) answerFor.set(b.id, words[words.indexOf(head) + 1]!.text);
  }

  // Diagrams aren't always laid out in reading order, so consider the whole page and the one before.
  const earlier: Neighbours = (b) =>
    boards.filter((x) => x !== b && (x.page === b.page || x.page === b.page - 1));
  const positions = boards.map((b) => {
    const p = interpret(b, chapterOf, answerFor, earlier);
    if (p && overrides[b.id]) p.review = { status: p.problems.length ? 'needs-review' : 'fixed', note: overrides[b.id]!.note };
    return p;
  }).filter((p): p is RosePosition => p !== null);
  writeFileSync(path.join(DIR, 'positions.json'), JSON.stringify(positions, null, 1));

  const by = (k: keyof RosePosition) => Object.entries(positions.reduce<Record<string, number>>((acc, p) => {
    const v = String(p[k]); acc[v] = (acc[v] ?? 0) + 1; return acc;
  }, {})).map(([v, n]) => `${v} ${n}`).join(', ');
  console.log(`positions: ${positions.length}`);
  console.log(`kinds: ${by('kind')}`);
  console.log(`interpretation: ${by('interpretation')}`);
  console.log(`review: ${Object.entries(positions.reduce<Record<string, number>>((a, p) => { a[p.review.status] = (a[p.review.status] ?? 0) + 1; return a; }, {})).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  console.log(`answer diagrams: ${[...answerFor.entries()].map(([b, e]) => `${b}→${e}`).join(' ')}`);
  const bad = positions.filter((p) => p.problems.length);
  console.log(`with problems: ${bad.length}`);
  for (const p of bad) console.log(`  ${p.id} (${p.boardId}) ${p.problems.join('; ')}`);
}

main();
