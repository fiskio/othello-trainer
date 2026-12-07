// Extracts Landau's scanned diagrams into data/private/books/landau/boards.json. The scans are 1-bit
// images (~21px squares) with the caption ("Diagram 3: Black to move") printed inside the image.
// Input, generated first:  pdfimages -p books/Othello-B_and_B.pdf data/private/books/landau/images/l
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { at, findBoards, pgmBuffer, readPbmAsGray, type Board, type Gray } from './image.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DIR = path.join(ROOT, 'data/private/books/landau');
const FILES = 'abcdefgh';

export interface LandauBoard {
  id: string; // "p009-i2-b1": page, image, board within the image
  page: number;
  caption: string; // OCR of the text under the grid
  cells: string; // 64 chars X / O / -
  numbered: { sq: string; n: number | null }[]; // discs with a number printed on them, OCR'd
  uncertain: string[];
  crop: string; // PNG in crops/
}

/** Ink density in three rings: core (r ≤ .15), middle (.18–.30), outer (.33–.45), in square widths. */
function zones(img: Gray, b: Board, col: number, row: number): [number, number, number] {
  const cx = (b.xs[col]! + b.xs[col + 1]!) / 2;
  const cy = (b.ys[row]! + b.ys[row + 1]!) / 2;
  const s = Math.min(b.xs[col + 1]! - b.xs[col]!, b.ys[row + 1]! - b.ys[row]!);
  const bands: [number, number][] = [[0, 0.15], [0.18, 0.3], [0.33, 0.45]];
  const ink = [0, 0, 0];
  const n = [0, 0, 0];
  const r = Math.ceil(s / 2);
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx, dy) / s;
      bands.forEach(([lo, hi], k) => {
        if (d >= lo && d <= hi) {
          n[k]!++;
          if (at(img, cx + dx, cy + dy) < 128) ink[k]!++;
        }
      });
    }
  }
  return [ink[0]! / n[0]!, ink[1]! / n[1]!, ink[2]! / n[2]!];
}

function ocr(buf: Buffer, file: string, psm: string, whitelist?: string): string {
  writeFileSync(file, buf);
  const args = [file, '-', '--psm', psm];
  if (whitelist) args.push('-c', `tessedit_char_whitelist=${whitelist}`);
  return execFileSync('tesseract', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}

function main() {
  const tmp = path.join(DIR, 'ocr');
  const crops = path.join(DIR, 'crops');
  mkdirSync(tmp, { recursive: true });
  mkdirSync(crops, { recursive: true });
  const boards: LandauBoard[] = [];
  const failed: string[] = [];
  for (const f of readdirSync(path.join(DIR, 'images')).filter((x) => x.endsWith('.pbm')).sort()) {
    const [, page, idx] = /l-(\d+)-(\d+)\.pbm/.exec(f)!;
    const img = readPbmAsGray(path.join(DIR, 'images', f));
    const found = findBoards(img, { minSize: Math.floor(img.width * 0.6), allowMissingLine: true });
    if (found.length === 0) {
      failed.push(f);
      continue;
    }
    found.forEach((b, k) => {
      const id = `p${page}-i${Number(idx)}-b${k + 1}`;
      let cells = '';
      const numbered: LandauBoard['numbered'] = [];
      const uncertain: string[] = [];
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const [core, , ring] = zones(img, b, col, row);
          const cell = ring >= 0.5 ? 'X' : ring >= 0.12 ? 'O' : '-';
          cells += cell;
          const sq = `${FILES[col]}${row + 1}`;
          if ((ring > 0.08 && ring < 0.16) || (ring > 0.42 && ring < 0.55)) uncertain.push(sq);
          const hasNumber = (cell === 'X' && core < 0.85) || (cell === 'O' && core > 0.15) || (cell === '-' && core > 0.2);
          if (hasNumber) {
            const s = b.xs[col + 1]! - b.xs[col]!;
            const x0 = Math.round(b.xs[col]! + 2);
            const y0 = Math.round(b.ys[row]! + 2);
            // Digits on a black disc are paper-coloured: invert so the digits are dark for OCR.
            const cellImg = pgmBuffer(img, x0, y0, Math.round(s - 4), Math.round(s - 4), 6);
            if (cell === 'X') for (let i = 15; i < cellImg.length; i++) cellImg[i] = 255 - cellImg[i]!;
            const txt = ocr(cellImg, path.join(tmp, `${id}-${sq}.pgm`), '8', '0123456789');
            const n = Number(txt);
            numbered.push({ sq, n: txt && Number.isInteger(n) && n > 0 && n <= 60 ? n : null });
          }
        }
      }
      // Caption: the strip between this grid and the next one (or the image bottom).
      const next = found[k + 1];
      const top = Math.round(b.y1 + 3);
      const bottom = Math.min(img.height, next ? Math.round(next.y0 - 14) : img.height);
      const caption = bottom - top > 6
        ? ocr(pgmBuffer(img, 0, top, img.width, bottom - top, 3), path.join(tmp, `${id}-caption.pgm`), '7').replace(/\s+/g, ' ')
        : '';
      const cropPgm = path.join(tmp, `${id}-crop.pgm`);
      writeFileSync(cropPgm, pgmBuffer(img, 0, Math.max(0, Math.round(b.y0 - 16)), img.width, Math.min(img.height, bottom + 2) - Math.max(0, Math.round(b.y0 - 16)), 2));
      execFileSync('sips', ['-s', 'format', 'png', cropPgm, '--out', path.join(crops, `${id}.png`)], { stdio: 'ignore' });
      boards.push({ id, page: Number(page), caption, cells, numbered, uncertain, crop: `${id}.png` });
    });
  }
  writeFileSync(path.join(DIR, 'boards.json'), JSON.stringify(boards, null, 1));
  console.log(`boards ${boards.length}; images without a board: ${failed.join(' ') || 'none'}`);
  console.log(`with numbered discs ${boards.filter((b) => b.numbered.length).length}; with uncertain squares ${boards.filter((b) => b.uncertain.length).length}`);
  for (const b of boards) console.log(`${b.id.padEnd(14)} ${b.caption}${b.numbered.length ? `  [${b.numbered.map((x) => `${x.sq}:${x.n ?? '?'}`).join(' ')}]` : ''}${b.uncertain.length ? `  uncertain ${b.uncertain.join(' ')}` : ''}`);
}

main();
