// Extracts every board diagram from Rose's book into data/private/books/rose/boards.json,
// with crops of the original diagrams for review. Pages must be rendered first:
//   pdftoppm -r 200 -gray books/othello-book-Brian-Rose.pdf data/private/books/rose/pages/p
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { findBoards, readBoard, readPgm, type Board, type CellReading } from './image.ts';
import { lineText, readWords, toLines, type Word } from './text.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const PDF = path.join(ROOT, 'books/othello-book-Brian-Rose.pdf');
const OUT = path.join(ROOT, 'data/private/books/rose');
const PAGES = path.join(OUT, 'pages');
const CROPS = path.join(OUT, 'crops');
const DPI = 200;
const PX = DPI / 72; // pixels per PDF point

export interface ExtractedBoard {
  id: string; // "p020-b2": page and board index, stable across runs
  page: number;
  label: string | null; // "Diagram 3-19", "Exercise 7-3", "Puzzle 42", or null (answer pages)
  caption: string[]; // the caption lines under the board, label first
  cells: string; // 64 chars, X black / O white / - empty, a1..h8
  numbers: { sq: string; n: number }[]; // move numbers printed on discs
  diamonds: string[]; // discs drawn as diamonds (Rose's mark for "just flipped")
  uncertain: string[]; // squares whose reading was borderline
  crop: string; // file name in crops/
  bbox: { x0: number; y0: number; x1: number; y1: number }; // grid, in PDF points
}

const FILES = 'abcdefgh';

const squareName = (i: number) => `${FILES[i & 7]}${(i >> 3) + 1}`;

/** Squares whose reading sits near a decision threshold. Numbered discs are skipped: their digits shift the centre reading by design. */
function uncertainSquares(cells: CellReading[], numbered: Set<string>): string[] {
  return cells.flatMap((c, i) => {
    const sq = squareName(i);
    if (numbered.has(sq)) return [];
    const borderline = (c.inner > 0.08 && c.inner < 0.7) || (c.cell !== 'black' && c.ring >= 0.025 && c.ring <= 0.04);
    return borderline ? [sq] : [];
  });
}

/** Caption lines: text directly under the grid and centred on it. */
function captionFor(b: Board, words: Word[]): string[] {
  const gx0 = b.x0 / PX, gx1 = b.x1 / PX, gy1 = b.y1 / PX;
  const below = words.filter((w) => {
    const cx = (w.x0 + w.x1) / 2;
    return w.y0 > gy1 && w.y0 < gy1 + 34 && cx > gx0 - 12 && cx < gx1 + 12;
  });
  return toLines(below).map(lineText);
}

/** Move numbers printed on discs inside the grid. */
function numbersIn(b: Board, words: Word[]): { sq: string; n: number }[] {
  const out: { sq: string; n: number }[] = [];
  for (const w of words) {
    if (!/^\d{1,2}$/.test(w.text)) continue;
    const cx = ((w.x0 + w.x1) / 2) * PX;
    const cy = ((w.y0 + w.y1) / 2) * PX;
    if (cx <= b.x0 || cx >= b.x1 || cy <= b.y0 || cy >= b.y1) continue;
    const col = Math.floor(((cx - b.x0) / (b.x1 - b.x0)) * 8);
    const row = Math.floor(((cy - b.y0) / (b.y1 - b.y0)) * 8);
    out.push({ sq: `${FILES[col]}${row + 1}`, n: Number(w.text) });
  }
  return out.sort((a, b) => a.n - b.n);
}

function crop(page: number, b: Board, file: string) {
  // Grid plus coordinates above/left and caption below, at 100 dpi.
  const scale = 100 / DPI;
  const pad = 0.6 * ((b.x1 - b.x0) / 8);
  const x = Math.max(0, Math.round((b.x0 - pad) * scale));
  const y = Math.max(0, Math.round((b.y0 - pad) * scale));
  const w = Math.round((b.x1 - b.x0 + 2 * pad) * scale);
  const h = Math.round((b.y1 - b.y0 + pad + 34 * PX) * scale);
  execFileSync('pdftoppm', [
    '-r', '100', '-f', String(page), '-l', String(page), '-x', String(x), '-y', String(y),
    '-W', String(w), '-H', String(h), '-png', '-singlefile', PDF, path.join(CROPS, file.replace(/\.png$/, '')),
  ]);
}

function main() {
  if (!existsSync(PAGES)) throw new Error(`render pages first into ${PAGES}`);
  mkdirSync(CROPS, { recursive: true });
  const words = readWords(PDF);
  const boards: ExtractedBoard[] = [];
  for (const f of readdirSync(PAGES).filter((f) => f.endsWith('.pgm')).sort()) {
    const page = Number(/p-(\d+)\.pgm/.exec(f)![1]);
    const img = readPgm(path.join(PAGES, f));
    const pageWords = words.filter((w) => w.page === page);
    findBoards(img, { minSize: 200 }).forEach((b, i) => {
      const readings = readBoard(img, b);
      const caption = captionFor(b, pageWords);
      const label = /^(Diagram \d+-\d+b?|Exercise \d+-\d+|Puzzle \d+)/.exec(caption[0] ?? '')?.[1] ?? null;
      const id = `p${String(page).padStart(3, '0')}-b${i + 1}`;
      const file = `${id}.png`;
      if (!existsSync(path.join(CROPS, file))) crop(page, b, file);
      const numbers = numbersIn(b, pageWords);
      boards.push({
        id, page, label, caption,
        cells: readings.map((r) => (r.cell === 'black' ? 'X' : r.cell === 'white' ? 'O' : '-')).join(''),
        numbers,
        diamonds: readings.flatMap((r, k) => (r.diamond ? [squareName(k)] : [])),
        uncertain: uncertainSquares(readings, new Set(numbers.map((n) => n.sq))),
        crop: file,
        bbox: { x0: b.x0 / PX, y0: b.y0 / PX, x1: b.x1 / PX, y1: b.y1 / PX },
      });
    });
  }
  writeFileSync(path.join(OUT, 'boards.json'), JSON.stringify(boards, null, 1));

  // Coverage: which captions in the text have no board, and which boards have no caption.
  const labelled = new Set(boards.map((b) => b.label).filter(Boolean));
  const captionLabels = toLines(words.filter((w) => /^(Diagram|Exercise|Puzzle)$/.test(w.text) || /^\d/.test(w.text)))
    .map(lineText)
    .filter((t) => /^(Diagram \d+-\d+b?|Exercise \d+-\d+|Puzzle \d+)$/.test(t));
  const missing = [...new Set(captionLabels)].filter((l) => !labelled.has(l));
  console.log(`boards: ${boards.length}, labelled: ${labelled.size}, unlabelled: ${boards.filter((b) => !b.label).length}`);
  console.log(`with numbered discs: ${boards.filter((b) => b.numbers.length).length}, with uncertain squares: ${boards.filter((b) => b.uncertain.length).length}`);
  console.log(`captions without a board (${missing.length}): ${missing.join(', ')}`);
}

main();
