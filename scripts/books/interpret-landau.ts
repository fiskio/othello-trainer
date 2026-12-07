// Labels and checks Landau's diagrams: data/private/books/landau/positions.json
// Diagram numbers come from reading order (page, then position on the page), because OCR of the
// captions inside the 1-bit scans is unreliable; the OCR'd number is kept as a cross-check.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BLACK, EMPTY, WHITE, flipsFor, legalMovesFor, opponent, type Player } from '../../src/core/board.ts';
import { parseSquare } from '../../src/core/notation.ts';
import type { LandauBoard } from './extract-landau.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DIR = path.join(ROOT, 'data/private/books/landau');
const LAST_DIAGRAM = 92; // then the appendix's 11 game transcripts
/** Not positions: the notation diagram, shaded "safe move" regions, "White's 3 choices at move 2". */
const FIGURES = new Set([1, 25, 49]);
/** Double diagrams whose lower grid is the upper one after its numbered moves. (84-A/B are two separate positions.) */
const BEFORE_AFTER = new Set([11, 47, 88]);

export interface LandauMove { sq: string; player: 'black' | 'white'; n: number | null }

export interface LandauPosition {
  id: string; // "landau:15", "landau:11-a", "landau:game:3"
  label: string; // "Diagram 15", "Diagram 11-A", "Game 3"
  boardId: string;
  page: number;
  caption: string; // OCR
  kind: 'diagram' | 'figure' | 'game';
  toMove: 'black' | 'white' | null;
  board: string; // engine format
  sequence?: LandauMove[];
  checks: string[];
  problems: string[];
}

const toCells = (s: string) => Uint8Array.from(s, (c) => (c === 'X' ? BLACK : c === 'O' ? WHITE : EMPTY));
const engineBoard = (cells: Uint8Array, toMove: Player | null) =>
  `${Array.from(cells, (c) => (c === BLACK ? 'X' : c === WHITE ? 'O' : '-')).join('')} ${toMove === WHITE ? 'O' : 'X'}`;
const name = (p: Player) => (p === BLACK ? 'black' : 'white');

/** Image positions on each page, from `pdftohtml -xml` (same per-page order as pdfimages). */
function imagePositions(): Map<string, { top: number; left: number }> {
  const xml = readFileSync(path.join(DIR, 'xml/bb.xml'), 'utf8');
  const out = new Map<string, { top: number; left: number }>();
  let page = 0;
  let n = 0;
  for (const line of xml.split('\n')) {
    const p = /<page number="(\d+)"/.exec(line);
    if (p) {
      page = Number(p[1]);
      n = 0;
    }
    const i = /<image top="(\d+)" left="(\d+)"/.exec(line);
    if (i) out.set(`${page}:${++n}`, { top: Number(i[1]), left: Number(i[2]) });
  }
  return out;
}

/** Orders numbered discs into a legal sequence (mover-coloured discs, passes when forced), preferring OCR'd numbers. */
function orderMoves(start: Uint8Array, drawn: Uint8Array, nums: { sq: string; n: number | null }[]): { seq: LandauMove[]; agree: number } | null {
  const ocr = new Map(nums.map((x) => [x.sq, x.n]));
  const known = nums.map((x) => x.n).filter((n): n is number => n !== null);
  const base = known.length ? Math.min(...known) : 1;
  let best: { seq: LandauMove[]; agree: number } | null = null;
  let explored = 0;
  function dfs(cells: Uint8Array, mover: Player, left: string[], seq: LandauMove[], agree: number) {
    if (++explored > 100000) return;
    if (left.length === 0) {
      if (!best || agree > best.agree) best = { seq, agree };
      return;
    }
    const own = left.filter((sq) => drawn[parseSquare(sq)] === mover && flipsFor(cells, mover, parseSquare(sq)).length > 0);
    if (own.length === 0) {
      if (legalMovesFor(cells, mover).length === 0 && legalMovesFor(cells, opponent(mover)).length > 0) dfs(cells, opponent(mover), left, seq, agree);
      return;
    }
    const want = base + seq.length;
    own.sort((a, b) => Math.abs((ocr.get(a) ?? 99) - want) - Math.abs((ocr.get(b) ?? 99) - want));
    for (const sq of own) {
      const i = parseSquare(sq);
      const next = cells.slice();
      next[i] = mover;
      for (const f of flipsFor(cells, mover, i)) next[f] = mover;
      dfs(next, opponent(mover), left.filter((s) => s !== sq), [...seq, { sq, player: name(mover), n: ocr.get(sq) ?? null }], agree + (ocr.get(sq) === want ? 1 : 0));
    }
  }
  for (const first of [BLACK, WHITE] as Player[]) dfs(start, first, nums.map((x) => x.sq), [], 0);
  return best as { seq: LandauMove[]; agree: number } | null;
}

function main() {
  const boards: LandauBoard[] = JSON.parse(readFileSync(path.join(DIR, 'boards.json'), 'utf8'));
  const pos = imagePositions();
  // Per-page image number for each board, from the global pdfimages index.
  const byImage = new Map<string, LandauBoard[]>();
  for (const b of boards) {
    const key = /^(p\d+-i\d+)/.exec(b.id)![1]!;
    byImage.set(key, [...(byImage.get(key) ?? []), b]);
  }
  const images = [...byImage.entries()].map(([key, bs]) => {
    const page = Number(/p(\d+)/.exec(key)![1]);
    const globalIdx = Number(/i(\d+)/.exec(key)![1]);
    const onPage = [...byImage.keys()].filter((k) => Number(/p(\d+)/.exec(k)![1]) === page)
      .map((k) => Number(/i(\d+)/.exec(k)![1])).sort((a, b) => a - b);
    const where = pos.get(`${page}:${onPage.indexOf(globalIdx) + 1}`) ?? { top: 0, left: 0 };
    return { key, page, ...where, boards: bs };
  }).sort((a, b) => a.page - b.page || a.top - b.top || a.left - b.left);

  const positions: LandauPosition[] = [];
  const mismatches: string[] = [];
  images.forEach((im, k) => {
    const diagram = k + 1;
    const isGame = diagram > LAST_DIAGRAM;
    im.boards.forEach((b, j) => {
      const suffix = im.boards.length > 1 ? `-${'AB'[j]}` : '';
      const label = isGame ? `Game ${diagram - LAST_DIAGRAM}` : `Diagram ${diagram}${suffix}`;
      const id = isGame ? `landau:game:${diagram - LAST_DIAGRAM}` : `landau:${diagram}${suffix.toLowerCase()}`;
      const ocrNum = /Diag\w*\s*(\d+)/i.exec(b.caption)?.[1];
      if (!isGame && ocrNum && Number(ocrNum) !== diagram) mismatches.push(`${label} (OCR "${b.caption}")`);
      const side: Player | null = /black to (move|play)/i.test(b.caption) ? BLACK : /white to (move|play)/i.test(b.caption) ? WHITE : null;
      const cells = toCells(b.cells);
      const checks: string[] = [];
      const problems: string[] = [];
      let board = engineBoard(cells, side);
      let sequence: LandauMove[] | undefined;
      if (b.numbered.length > 0 && !FIGURES.has(diagram)) {
        const start = cells.slice();
        for (const x of b.numbered) start[parseSquare(x.sq)] = EMPTY;
        const found = orderMoves(start, cells, b.numbered);
        sequence = found?.seq;
        if (sequence && b.numbered.length > 20 && found!.agree < b.numbered.length * 0.9) {
          // Many legal orders fit a full game's colours; without readable numbers this one may not be the real game.
          problems.push(`full game: OCR agrees on ${found!.agree}/${b.numbered.length} move numbers, so the order is unverified; take it from WTHOR`);
        }
        if (sequence) {
          checks.push(`numbered moves replay legally (OCR agrees ${found!.agree}/${b.numbered.length}): ${sequence.map((m) => m.sq).join(' ')}`);
          board = engineBoard(start, sequence[0]!.player === 'black' ? BLACK : WHITE);
          // Double diagrams: the replay must reach the lower grid.
          const after = BEFORE_AFTER.has(diagram) ? im.boards[j + 1] : undefined;
          if (after) {
            let cur = start.slice();
            for (const m of sequence) {
              const p = m.player === 'black' ? BLACK : WHITE;
              const i = parseSquare(m.sq);
              const flips = flipsFor(cur, p, i);
              cur = cur.slice();
              cur[i] = p;
              for (const f of flips) cur[f] = p;
            }
            const target = toCells(after.cells);
            const diff = [...cur].flatMap((c, i) => (c !== target[i] ? [i] : [])).length;
            if (diff === 0) checks.push('replay reaches the lower diagram exactly');
            else problems.push(`replay differs from the lower diagram on ${diff} squares`);
          }
        } else if (!isGame && !FIGURES.has(diagram)) {
          problems.push(`numbered moves ${b.numbered.map((x) => `${x.sq}:${x.n ?? '?'}`).join(' ')} have no legal order`);
        }
      }
      if (side !== null && !sequence) {
        const c = toCells(board.slice(0, 64));
        if (legalMovesFor(c, side).length === 0) problems.push(`${name(side)} to move has no legal move`);
      }
      positions.push({
        id, label, boardId: b.id, page: b.page, caption: b.caption, kind: isGame ? 'game' : FIGURES.has(diagram) ? 'figure' : 'diagram',
        toMove: side === null ? (sequence ? sequence[0]!.player : null) : name(side), board, sequence, checks, problems,
      });
    });
  });
  // Manual corrections (e.g. a move order the text states explicitly).
  const overridesFile = path.join(DIR, 'overrides.json');
  const overrides: Record<string, { sequence?: string[]; note: string }> = existsSync(overridesFile) ? JSON.parse(readFileSync(overridesFile, 'utf8')) : {};
  for (const [id, o] of Object.entries(overrides)) {
    const p = positions.find((x) => x.id === id);
    if (!p) throw new Error(`override for unknown position ${id}`);
    if (o.sequence) {
      const drawn = toCells(boards.find((b) => b.id === p.boardId)!.cells);
      p.sequence = o.sequence.map((sq) => ({ sq, player: drawn[parseSquare(sq)] === BLACK ? 'black' : 'white', n: null }));
      p.board = `${p.board.slice(0, 64)} ${p.sequence[0]!.player === 'black' ? 'X' : 'O'}`;
      p.toMove = p.sequence[0]!.player;
    }
    p.checks.push(`manual: ${o.note}`);
  }
  writeFileSync(path.join(DIR, 'positions.json'), JSON.stringify(positions, null, 1));
  console.log(`positions ${positions.length}: diagrams ${positions.filter((p) => p.kind === 'diagram').length}, games ${positions.filter((p) => p.kind === 'game').length}`);
  console.log(`side to move read from caption: ${positions.filter((p) => p.kind === 'diagram' && p.toMove).length}`);
  console.log(`OCR'd number differs from reading order (${mismatches.length}): ${mismatches.join('; ')}`);
  for (const p of positions.filter((x) => x.sequence || x.problems.length)) {
    console.log(`${p.label.padEnd(14)} ${p.checks.join('; ')}${p.problems.length ? `  PROBLEM: ${p.problems.join('; ')}` : ''}`);
  }
}

main();
