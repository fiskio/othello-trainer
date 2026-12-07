// Turns Fang's extracted boards into positions with tasks and self-checks:
// data/private/books/fang/positions.json
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  BLACK, EMPTY, WHITE, flipsFor, legalMovesFor, opponent, type Player,
} from '../../src/core/board.ts';
import { parseSquare, squareName } from '../../src/core/notation.ts';
import type { FangBoard } from './extract-fang.ts';
import { readPpm, rgbAt } from './image.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DIR = path.join(ROOT, 'data/private/books/fang');

export type FangTask =
  | { type: 'illustration' }
  | { type: 'legal-moves' } // find every legal move
  | { type: 'wipeout' } // play out a forced wipeout
  | { type: 'forced-corner' } // find a move or sequence that forces the opponent to give up a corner
  | { type: 'pqm' } // find the perfectly quiet move
  | { type: 'tempo' } // gain a tempo / find the forced move
  | { type: 'win' } // play and win
  | { type: 'count' } // endgame: find the winning sequence
  | { type: 'worst-moves' } // spot the two worst moves
  | { type: 'transcript' };

export interface FangMove { sq: string; player: 'black' | 'white' }

export interface FangPosition {
  id: string; // "fang:ex:13-1", "fang:answer:22-1", "fang:p018-i2"
  boardId: string;
  page: number;
  caption: string[];
  kind: 'diagram' | 'exercise' | 'answer' | 'transcript';
  task: FangTask;
  toMove: 'black' | 'white' | null;
  board: string; // engine format: position the diagram is about (for answers: the exercise position)
  sequence?: FangMove[]; // answers and transcripts: the numbered moves in order
  ocrAgreement?: string; // how many move numbers the OCR read matched the legal order
  checks: string[]; // passed self-checks, for the report
  notes: string[]; // book errors found and worked around
  problems: string[];
}

const name = (p: Player) => (p === BLACK ? 'black' : 'white');
const toCells = (s: string) => Uint8Array.from(s, (c) => (c === 'X' ? BLACK : c === 'O' ? WHITE : EMPTY));
const engineBoard = (cells: Uint8Array, toMove: Player | null) =>
  `${Array.from(cells, (c) => (c === BLACK ? 'X' : c === WHITE ? 'O' : '-')).join('')} ${toMove === WHITE ? 'O' : 'X'}`;

/** Exercise sets: page of the problems, page of the answers, task. */
const EXERCISES: { page: number; answers: number | null; task: FangTask }[] = [
  { page: 13, answers: null, task: { type: 'legal-moves' } },
  { page: 21, answers: 22, task: { type: 'wipeout' } },
  { page: 35, answers: 36, task: { type: 'forced-corner' } },
  { page: 37, answers: null, task: { type: 'pqm' } },
  { page: 54, answers: 55, task: { type: 'tempo' } },
  { page: 58, answers: 59, task: { type: 'wipeout' } },
  { page: 64, answers: 65, task: { type: 'count' } },
];

function sideOf(caption: string): Player | null {
  const c = caption.toUpperCase();
  if (/WHITE PASSES/.test(c) && /BLACK PLAYS/.test(c)) return BLACK; // Black moves again
  const m = /(BLACK|WHITE)(?: OR (?:BLACK|WHITE))? TO (?:PLAY|MOVE)/.exec(c);
  if (m) return m[1] === 'BLACK' ? BLACK : WHITE;
  if (/WHITE['’]S FORCED NEXT MOVE/.test(c)) return WHITE;
  return null;
}

/** "BLACK PLAYS H5", "AFTER WHITE PLAYS F4", "BLACK PLAYS H6 – WHITE PLAYS G1": the moves that produced this board. */
function playedMoves(caption: string): { player: Player; sq: string }[] {
  const c = caption.toUpperCase().replace(/\s+/g, ' ');
  if (/^(BEFORE|IF) /.test(c)) return [];
  return [...c.matchAll(/(BLACK|WHITE) PLAYS? ([A-H][1-8])/g)].map((m) => ({ player: m[1] === 'BLACK' ? BLACK : WHITE, sq: m[2]!.toLowerCase() }));
}

/** Applies moves; null if any is illegal. */
function applyMoves(cells: Uint8Array, moves: { player: Player; sq: string }[]): Uint8Array | null {
  let cur = cells;
  for (const m of moves) {
    const i = parseSquare(m.sq);
    const flips = flipsFor(cur, m.player, i);
    if (flips.length === 0) return null;
    cur = cur.slice();
    cur[i] = m.player;
    for (const f of flips) cur[f] = m.player;
  }
  return cur;
}

/** The side that actually moves next: if `side` has no legal move but its opponent does, it passes. */
function nextMover(cells: Uint8Array, side: Player): Player {
  return legalMovesFor(cells, side).length === 0 && legalMovesFor(cells, opponent(side)).length > 0 ? opponent(side) : side;
}

/** Reads move numbers off numbered discs with tesseract ("1" tends to come out as "41"). */
function ocrNumbers(b: FangBoard, ppm: string): Map<string, number> {
  const tmp = path.join(DIR, 'ocr');
  mkdirSync(tmp, { recursive: true });
  const img = readPpm(ppm);
  const out = new Map<string, number>();
  for (const sq of b.numbered) {
    const col = sq.charCodeAt(0) - 97;
    const row = Number(sq[1]) - 1;
    const cx = 20 + col * 32 + 16;
    const cy = 20 + row * 32 + 16;
    const black = b.cells[row * 8 + col] === 'X';
    const scale = 5;
    const half = 11;
    const w = 2 * half * scale;
    const px = Buffer.alloc(w * w);
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        const [r, g, bl] = rgbAt(img, cx - half + x / scale, cy - half + y / scale);
        const lum = (r + g + bl) / 3;
        px[y * w + x] = (black ? lum > 140 : lum < 110) ? 0 : 255;
      }
    }
    const file = path.join(tmp, `${b.id}-${sq}.pgm`);
    writeFileSync(file, Buffer.concat([Buffer.from(`P5\n${w} ${w}\n255\n`), px]));
    const txt = execFileSync('tesseract', [file, '-', '--psm', '8', '-c', 'tessedit_char_whitelist=0123456789'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    let n = Number(txt);
    if (txt === '41') n = 1;
    if (Number.isInteger(n) && n > 0 && n <= 60) out.set(sq, n);
  }
  return out;
}

/**
 * Orders the numbered discs into a legal sequence from `start`. Each numbered disc is drawn in
 * its mover's colour; passes are inserted when the side to move has no legal move. Among all legal
 * orders, returns the one that agrees most with the OCR-read numbers.
 */
function orderMoves(start: Uint8Array, drawn: Uint8Array, squares: string[], ocr: Map<string, number>, first: Player | null) {
  let best: { seq: FangMove[]; agree: number } | null = null;
  let explored = 0;
  const firsts = first ? [first] : [BLACK, WHITE] as Player[];
  function dfs(cells: Uint8Array, mover: Player, left: string[], seq: FangMove[], agree: number) {
    if (++explored > 200000) return;
    if (left.length === 0) {
      if (!best || agree > best.agree) best = { seq, agree };
      return;
    }
    const own = left.filter((sq) => drawn[parseSquare(sq)] === mover && flipsFor(cells, mover, parseSquare(sq)).length > 0);
    if (own.length === 0) {
      // A pass is only allowed when the mover truly has no legal move.
      if (legalMovesFor(cells, mover).length === 0 && legalMovesFor(cells, opponent(mover)).length > 0) {
        dfs(cells, opponent(mover), left, seq, agree);
      }
      return;
    }
    const step = seq.length + 1;
    own.sort((a, b) => Math.abs((ocr.get(a) ?? 99) - step) - Math.abs((ocr.get(b) ?? 99) - step));
    for (const sq of own) {
      const i = parseSquare(sq);
      const next = cells.slice();
      next[i] = mover;
      for (const f of flipsFor(cells, mover, i)) next[f] = mover;
      dfs(next, opponent(mover), left.filter((s) => s !== sq), [...seq, { sq, player: name(mover) }], agree + (ocr.get(sq) === step ? 1 : 0));
    }
  }
  for (const f of firsts) dfs(start, f, squares, [], 0);
  return best as { seq: FangMove[]; agree: number } | null;
}

function main() {
  const boards: FangBoard[] = JSON.parse(readFileSync(path.join(DIR, 'boards.json'), 'utf8'));
  const ppms = readdirSync(path.join(DIR, 'images')).filter((f) => f.endsWith('.ppm')).sort();
  const positions: FangPosition[] = [];
  const exerciseBoard = new Map<string, FangBoard>(); // "21-1" -> board

  boards.forEach((b, k) => {
    const caption = b.caption.join(' ');
    const set = EXERCISES.find((e) => e.page === b.page);
    const answerSet = EXERCISES.find((e) => e.answers === b.page);
    const num = b.page === 55
      ? String(2 + boards.filter((x) => x.page === 55 && boards.indexOf(x) <= k).length)
      : /^(\d)\./.exec(b.above[0] ?? caption)?.[1];
    const checks: string[] = [];
    const notes: string[] = [];
    const problems: string[] = [];
    const cells = toCells(b.cells);
    let toMove = sideOf(caption);
    let kind: FangPosition['kind'] = 'diagram';
    let task: FangTask = { type: 'illustration' };
    let id = `fang:${b.id}`;
    let board = engineBoard(cells, toMove);
    let sequence: FangMove[] | undefined;
    let ocrAgreement: string | undefined;

    if (set && num) {
      kind = 'exercise';
      id = `fang:ex:${b.page}-${num}`;
      task = set.task;
      exerciseBoard.set(`${b.page}-${num}`, b);
      if (set.page === 21 || set.page === 58) toMove ??= set.page === 21 ? WHITE : BLACK;
      if (set.page === 35) toMove ??= BLACK;
      if (set.page === 54 && num === '2') toMove = WHITE;
      board = engineBoard(cells, toMove);
    } else if (b.page === 23 && /WHITE TO PLAY/.test(caption)) {
      kind = 'exercise';
      id = 'fang:ex:23-1';
      task = { type: 'worst-moves' };
    } else if (b.numbered.length > 0) {
      const ex = answerSet && num ? exerciseBoard.get(`${answerSet.page}-${num}`) : undefined;
      kind = ex ? 'answer' : 'transcript';
      id = ex ? `fang:answer:${answerSet!.page}-${num}` : `fang:transcript:${b.id}`;
      task = ex ? answerSet!.task : { type: 'transcript' };
      // Start: the exercise position if known, else the unnumbered discs (or the standard start).
      let start = ex ? toCells(ex.cells) : cells.slice();
      if (!ex) for (const sq of b.numbered) start[parseSquare(sq)] = EMPTY;
      if (!ex && [...start].filter((c) => c !== EMPTY).length <= 4) {
        start = new Uint8Array(64);
        start[27] = WHITE; start[28] = BLACK; start[35] = BLACK; start[36] = WHITE;
      }
      if (ex) {
        // The answer board must be the exercise board plus the numbered discs.
        const extra = [...cells].flatMap((c, i) => (start[i] === EMPTY && c !== EMPTY ? [squareName(i)] : []));
        const changed = [...cells].flatMap((c, i) => (start[i] !== EMPTY && c !== start[i] ? [squareName(i)] : []));
        if (extra.sort().join() !== [...b.numbered].sort().join()) problems.push(`answer adds ${extra.join(' ')} but numbers are on ${b.numbered.join(' ')}`);
        if (changed.length) problems.push(`answer board differs from the exercise at ${changed.join(' ')}`);
      }
      const ocr = ocrNumbers(b, path.join(DIR, 'images', ppms[k]!));
      const exToMove = ex ? sideOf(ex.caption.join(' ')) : null;
      const found = orderMoves(start, cells, b.numbered, ocr, exToMove ?? (set ? null : toMove));
      if (found && !ex && b.numbered.length > 20 && found.agree < b.numbered.length * 0.9) {
        problems.push(`full game: move numbers unreadable (OCR agrees ${found.agree}/${b.numbered.length}); take this game from the WTHOR database`);
      } else if (found) {
        sequence = found.seq;
        ocrAgreement = `${found.agree}/${b.numbered.length}`;
        checks.push(`numbered moves replay legally in mover colours (OCR agrees on ${ocrAgreement})`);
        toMove = sequence[0] ? (sequence[0].player === 'black' ? BLACK : WHITE) : toMove;
      } else {
        problems.push(b.numbered.length > 20 ? 'full game drawn in final colours: take this game from the WTHOR database' : `no legal order of the numbered moves ${b.numbered.join(' ')}`);
      }
      board = engineBoard(start, toMove);
    } else {
      // "X PLAYS sq" diagrams: the caption's move(s) applied to an earlier board must give this one.
      const played = playedMoves(caption);
      if (played.length) {
        const prevs = boards.filter((p) => p !== b && p.page >= b.page - 3 && boards.indexOf(p) < k).reverse();
        const sameBoard = (x: Uint8Array | null) => x !== null && x.every((c, j) => c === cells[j]);
        const match = prevs.find((p) => sameBoard(applyMoves(toCells(p.cells), played)));
        const swapped = played.map((m) => ({ ...m, player: opponent(m.player) }));
        const matchSwapped = match ? undefined : prevs.find((p) => sameBoard(applyMoves(toCells(p.cells), swapped)));
        const desc = played.map((m) => `${name(m.player)} ${m.sq}`).join(', ');
        if (match) checks.push(`${desc} after ${match.id}`);
        else if (matchSwapped) {
          checks.push(`${swapped.map((m) => `${name(m.player)} ${m.sq}`).join(', ')} after ${matchSwapped.id}`);
          notes.push(`caption names the wrong player (the move is ${swapped.map((m) => `${name(m.player)} ${m.sq}`).join(', ')})`);
          played.splice(0, played.length, ...swapped);
        } else {
          // Text often starts a new scenario ("white has just played H7") without a diagram before the move.
          checks.push(`no earlier diagram shows the position before ${desc}`);
        }
        const last = played[played.length - 1]!;
        toMove ??= opponent(last.player);
        board = engineBoard(cells, toMove);
      }
    }
    // A side with no legal move passes, so the other side is to move.
    if (toMove !== null && kind !== 'answer' && kind !== 'transcript') {
      const actual = nextMover(cells, toMove);
      if (actual !== toMove) {
        checks.push(`${name(toMove)} has no move and passes`);
        toMove = actual;
        board = engineBoard(cells, toMove);
      }
    }
    if (toMove !== null && kind !== 'answer' && kind !== 'transcript') {
      const c = toCells(board.slice(0, 64));
      if (legalMovesFor(c, BLACK).length === 0 && legalMovesFor(c, WHITE).length === 0) checks.push('game over');
      else if (legalMovesFor(c, toMove).length === 0) problems.push(`${name(toMove)} to move has no legal move`);
    }
    positions.push({ id, boardId: b.id, page: b.page, caption: b.caption, kind, task, toMove: toMove === null ? null : name(toMove), board, sequence, ocrAgreement, checks, notes, problems });
  });

  writeFileSync(path.join(DIR, 'positions.json'), JSON.stringify(positions, null, 1));
  const count = (f: (p: FangPosition) => boolean) => positions.filter(f).length;
  console.log(`positions ${positions.length}: exercises ${count((p) => p.kind === 'exercise')}, answers ${count((p) => p.kind === 'answer')}, transcripts ${count((p) => p.kind === 'transcript')}, diagrams ${count((p) => p.kind === 'diagram')}`);
  console.log(`diagrams checked as move(s) after an earlier diagram: ${count((p) => p.checks.some((c) => / after p\d/.test(c)))}`);
  console.log(`notes: ${positions.flatMap((p) => p.notes.map((n) => `${p.id}: ${n}`)).join('; ') || 'none'}`);
  for (const p of positions.filter((p) => p.kind === 'answer' || p.kind === 'transcript')) {
    console.log(`${p.id.padEnd(26)} ${p.sequence ? p.sequence.map((m) => m.sq).join(' ') : '—'}  [OCR ${p.ocrAgreement ?? '-'}]`);
  }
  const bad = positions.filter((p) => p.problems.length);
  console.log(`with problems: ${bad.length}`);
  for (const p of bad) console.log(`  ${p.id} (${p.caption.join(' | ')}): ${p.problems.join('; ')}`);
}

main();
