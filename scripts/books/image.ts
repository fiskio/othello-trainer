import { readFileSync } from 'node:fs';

/** An 8-bit grayscale image (0 = black, 255 = white). */
export interface Gray {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Reads a binary PGM (P5), the format `pdftoppm -gray` writes. */
export function readPgm(path: string): Gray {
  const buf = readFileSync(path);
  const header: string[] = [];
  let i = 0;
  while (header.length < 4) {
    while (/\s/.test(String.fromCharCode(buf[i]!))) i++;
    if (buf[i] === 0x23) { // comment
      while (buf[i] !== 0x0a) i++;
      continue;
    }
    let tok = '';
    while (!/\s/.test(String.fromCharCode(buf[i]!))) tok += String.fromCharCode(buf[i++]!);
    header.push(tok);
  }
  if (header[0] !== 'P5' || header[3] !== '255') throw new Error(`${path}: not an 8-bit P5 PGM`);
  const width = Number(header[1]);
  const height = Number(header[2]);
  return { width, height, data: buf.subarray(i + 1, i + 1 + width * height) };
}

export const at = (img: Gray, x: number, y: number) => img.data[Math.round(y) * img.width + Math.round(x)]!;

export interface Board {
  x0: number; // outer grid lines, in pixels
  x1: number;
  y0: number;
  y1: number;
  xs: number[]; // the 9 vertical line positions
  ys: number[]; // the 9 horizontal line positions
}

interface Line {
  pos: number; // centre across the line
  from: number;
  to: number;
}

/** Long straight dark lines in one orientation. */
function findLines(img: Gray, horizontal: boolean, minLength: number, dark: number): Line[] {
  const [outer, inner] = horizontal ? [img.height, img.width] : [img.width, img.height];
  const pixel = (o: number, i: number) => (horizontal ? img.data[o * img.width + i]! : img.data[i * img.width + o]!);
  const runs: { o: number; from: number; to: number }[] = [];
  for (let o = 0; o < outer; o++) {
    let start = -1;
    for (let i = 0; i <= inner; i++) {
      const isDark = i < inner && pixel(o, i) < dark;
      if (isDark && start < 0) start = i;
      if (!isDark && start >= 0) {
        if (i - start >= minLength) runs.push({ o, from: start, to: i - 1 });
        start = -1;
      }
    }
  }
  // Merge runs on adjacent rows/columns with the same extent into one (possibly thick) line.
  const lines: Line[] = [];
  const open: { first: number; last: number; from: number; to: number }[] = [];
  const close = (g: (typeof open)[number]) => lines.push({ pos: (g.first + g.last) / 2, from: g.from, to: g.to });
  for (const r of runs) {
    const g = open.find((g) => g.last >= r.o - 1 && Math.abs(g.from - r.from) <= 4 && Math.abs(g.to - r.to) <= 4);
    if (g) {
      g.last = r.o;
    } else {
      open.push({ first: r.o, last: r.o, from: r.from, to: r.to });
    }
    for (let k = open.length - 1; k >= 0; k--) {
      if (open[k]!.last < r.o - 1) close(open.splice(k, 1)[0]!);
    }
  }
  open.forEach(close);
  return lines;
}

/**
 * Picks 9 evenly spaced lines out of a sorted list, if they're there. The spacing comes from the
 * first and last line actually found (`span` is only a guide), so thick borders don't cause drift.
 * With `allowMissing`, up to that many lines may be absent (broken lines in old scans).
 */
function nineEvenly(positions: number[], span: number, allowMissing = 0): number[] | null {
  for (const start of positions) {
    for (const end of positions) {
      if (Math.abs(end - start - span) > span * 0.06) continue;
      const step = (end - start) / 8;
      const picked: number[] = [];
      for (let k = 0; k <= 8; k++) {
        const want = start + k * step;
        const hit = positions.find((p) => Math.abs(p - want) <= Math.max(2, step * 0.08));
        if (hit === undefined) break;
        picked.push(hit);
      }
      if (picked.length === 9) return picked;
    }
  }
  if (allowMissing === 0) return null;
  // Damaged scans: one line may be broken. Step by the median gap between neighbouring lines found.
  const gaps = positions.slice(1).map((p, i) => p - positions[i]!).filter((g) => g > (span / 8) * 0.9 && g < (span / 8) * 1.1).sort((a, b) => a - b);
  const step = gaps[Math.floor(gaps.length / 2)];
  if (step === undefined) return null;
  for (const start of positions) {
    const picked: number[] = [];
    let missing = 0;
    for (let k = 0; k <= 8; k++) {
      const want = start + k * step;
      const hit = positions.find((p) => Math.abs(p - want) <= Math.max(2.5, step * 0.1));
      if (hit === undefined) missing++;
      picked.push(hit ?? want);
    }
    if (missing <= allowMissing) return picked;
  }
  return null;
}

/** Finds every 8x8 board grid on a page. */
export function findBoards(img: Gray, opts: { minSize: number; dark?: number; allowMissingLine?: boolean }): Board[] {
  const dark = opts.dark ?? 150;
  const hLines = findLines(img, true, opts.minSize, dark);
  const vLines = findLines(img, false, opts.minSize, dark);
  const boards: Board[] = [];
  const used = new Set<Line>();
  for (const h of hLines) {
    if (used.has(h)) continue;
    // Horizontal lines spanning the same x-range, starting at this one, may form a board.
    // (Boards stacked in one column share the x-range, so only the 9 lines picked are consumed.)
    const group = hLines.filter(
      (o) => !used.has(o) && o.pos >= h.pos && Math.abs(o.from - h.from) <= 4 && Math.abs(o.to - h.to) <= 4,
    );
    const width = h.to - h.from;
    const ys = nineEvenly(group.map((g) => g.pos).sort((a, b) => a - b), width, opts.allowMissingLine ? 1 : 0);
    if (!ys || ys[0] !== h.pos) continue;
    const verticals = vLines
      .filter((v) => v.pos >= h.from - 4 && v.pos <= h.to + 4 && Math.abs(v.from - ys[0]!) <= 6 && Math.abs(v.to - ys[8]!) <= (opts.allowMissingLine ? 12 : 6))
      .map((v) => v.pos)
      .sort((a, b) => a - b);
    const xs = nineEvenly(verticals, ys[8]! - ys[0]!);
    if (!xs) continue;
    group.filter((g) => ys.includes(g.pos)).forEach((g) => used.add(g));
    if (opts.allowMissingLine) {
      // Lines past the inferred bottom belong to whatever is below (another board in a double diagram).
      group.filter((g) => g.pos <= ys[8]!).forEach((g) => used.add(g));
    }
    boards.push({ x0: xs[0]!, x1: xs[8]!, y0: ys[0]!, y1: ys[8]!, xs, ys });
  }
  return boards.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}

export type Cell = 'black' | 'white' | 'empty';

export interface CellReading {
  cell: Cell;
  inner: number; // share of dark pixels near the centre
  ring: number; // share of dark pixels where a white disc's outline would be
  /** Rose draws a just-flipped disc as a diamond, which covers little of the outer ring. */
  diamond: boolean;
}

/** Classifies one square by sampling its centre disc area and its outline ring. */
export function readCell(img: Gray, b: Board, col: number, row: number, dark = 128): CellReading {
  const cx = (b.xs[col]! + b.xs[col + 1]!) / 2;
  const cy = (b.ys[row]! + b.ys[row + 1]!) / 2;
  const s = Math.min(b.xs[col + 1]! - b.xs[col]!, b.ys[row + 1]! - b.ys[row]!);
  let innerDark = 0, innerN = 0, ringDark = 0, ringN = 0;
  const r = Math.ceil(s / 2);
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx, dy) / s;
      const isDark = at(img, cx + dx, cy + dy) < dark;
      if (d <= 0.28) {
        innerN++;
        if (isDark) innerDark++;
      } else if (d >= 0.34 && d <= 0.46) {
        ringN++;
        if (isDark) ringDark++;
      }
    }
  }
  const inner = innerDark / innerN;
  const ring = ringDark / ringN;
  // An empty square is blank inside the ring; a white disc (or Rose's diamond for a just-flipped
  // white disc) leaves an outline there.
  const cell: Cell = inner > 0.45 ? 'black' : ring > 0.035 || inner > 0.015 ? 'white' : 'empty';
  // Measured on Rose: round black ≈ 0.44 ring, black diamond ≈ 0.06–0.09; round white ≈ 0.20, white diamond ≈ 0.04–0.07.
  const diamond = cell === 'black' ? ring < 0.2 : cell === 'white' ? ring < 0.12 : false;
  return { cell, inner, ring, diamond };
}

export function readBoard(img: Gray, b: Board): CellReading[] {
  const out: CellReading[] = [];
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) out.push(readCell(img, b, col, row));
  return out;
}

/** An 8-bit RGB image. */
export interface Rgb {
  width: number;
  height: number;
  data: Uint8Array; // r,g,b per pixel
}

/** Reads a binary PPM (P6), the format `pdfimages` writes by default. */
export function readPpm(path: string): Rgb {
  const buf = readFileSync(path);
  const header: string[] = [];
  let i = 0;
  while (header.length < 4) {
    while (/\s/.test(String.fromCharCode(buf[i]!))) i++;
    let tok = '';
    while (!/\s/.test(String.fromCharCode(buf[i]!))) tok += String.fromCharCode(buf[i++]!);
    header.push(tok);
  }
  if (header[0] !== 'P6' || header[3] !== '255') throw new Error(`${path}: not an 8-bit P6 PPM`);
  const width = Number(header[1]);
  const height = Number(header[2]);
  return { width, height, data: buf.subarray(i + 1, i + 1 + width * height * 3) };
}

export const rgbAt = (img: Rgb, x: number, y: number): [number, number, number] => {
  const o = (Math.round(y) * img.width + Math.round(x)) * 3;
  return [img.data[o]!, img.data[o + 1]!, img.data[o + 2]!];
};

/**
 * Reads a binary PBM (P4), the format `pdfimages` writes for 1-bit scans, as grayscale with ink dark.
 * Stencil masks can come out with either polarity, so the majority value is taken to be paper.
 */
export function readPbmAsGray(path: string): Gray {
  const buf = readFileSync(path);
  const header: string[] = [];
  let i = 0;
  while (header.length < 3) {
    while (/\s/.test(String.fromCharCode(buf[i]!))) i++;
    if (buf[i] === 0x23) {
      while (buf[i] !== 0x0a) i++;
      continue;
    }
    let tok = '';
    while (!/\s/.test(String.fromCharCode(buf[i]!))) tok += String.fromCharCode(buf[i++]!);
    header.push(tok);
  }
  if (header[0] !== 'P4') throw new Error(`${path}: not a P4 PBM`);
  const width = Number(header[1]);
  const height = Number(header[2]);
  const rowBytes = Math.ceil(width / 8);
  const bits = buf.subarray(i + 1);
  const data = new Uint8Array(width * height);
  let ones = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const bit = (bits[y * rowBytes + (x >> 3)]! >> (7 - (x & 7))) & 1;
      data[y * width + x] = bit;
      ones += bit;
    }
  }
  const inkBit = ones > width * height / 2 ? 0 : 1;
  for (let k = 0; k < data.length; k++) data[k] = data[k] === inkBit ? 0 : 255;
  return { width, height, data };
}

/** Writes a grayscale image as a PGM (for OCR and review crops). */
export function pgmBuffer(img: Gray, x0 = 0, y0 = 0, w = img.width, h = img.height, scale = 1): Buffer {
  const W = w * scale;
  const H = h * scale;
  const px = Buffer.alloc(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px[y * W + x] = img.data[(y0 + Math.floor(y / scale)) * img.width + x0 + Math.floor(x / scale)]!;
  return Buffer.concat([Buffer.from(`P5\n${W} ${H}\n255\n`), px]);
}
