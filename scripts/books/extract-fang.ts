// Extracts Fang's board screenshots (WZebra, 297x297) into data/private/books/fang/boards.json.
// Inputs, generated into data/private/books/fang/ first:
//   pdfimages -p books/beginner-Randy-Fang.pdf data/private/books/fang/images/f   (PPM per board)
//   pdftohtml -xml -q books/beginner-Randy-Fang.pdf data/private/books/fang/xml/fang  (layout + crops)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { readPpm, rgbAt, type Rgb } from './image.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DIR = path.join(ROOT, 'data/private/books/fang');

const FILES = 'abcdefgh';

// WZebra's 297px diagram: the playing area spans pixels 20..276, so squares are 32px.
const ORIGIN = 20;
const SQ = 32;

export interface FangBoard {
  id: string; // "p012-i2"
  page: number;
  above: string[]; // text just above the image (exercise numbers like "1.")
  caption: string[]; // text just below the image
  cells: string; // 64 chars, X / O / -
  numbered: string[]; // discs with a move number drawn on them
  crop: string; // file in xml/
  box: { top: number; left: number; width: number; height: number }; // on the page, pdftohtml units
}

/** Mean brightness and greenness on a ring inside the square, plus contrast at its centre. */
function readSquare(img: Rgb, col: number, row: number) {
  const cx = ORIGIN + col * SQ + SQ / 2;
  const cy = ORIGIN + row * SQ + SQ / 2;
  let ringSum = 0, ringGreen = 0, ringN = 0;
  const centre: number[] = [];
  for (let dy = -12; dy <= 12; dy++) {
    for (let dx = -12; dx <= 12; dx++) {
      const d = Math.hypot(dx, dy);
      const [r, g, b] = rgbAt(img, cx + dx, cy + dy);
      const lum = (r + g + b) / 3;
      if (d >= 8 && d <= 11) {
        ringSum += lum;
        ringGreen += g - (r + b) / 2;
        ringN++;
      } else if (d <= 5) {
        centre.push(lum);
      }
    }
  }
  const lum = ringSum / ringN;
  const green = ringGreen / ringN;
  const cell = green > 30 ? '-' : lum < 110 ? 'X' : 'O';
  // A move number shows up as pixels of the opposite brightness in the middle of a disc.
  const contrasting = centre.filter((v) => (cell === 'X' ? v > 150 : v < 100)).length / centre.length;
  return { cell, numbered: cell !== '-' && contrasting > 0.06 };
}

interface XmlText { page: number; top: number; left: number; width: number; height: number; text: string }
interface XmlImage { page: number; top: number; left: number; width: number; height: number; src: string }

function readLayout(): { texts: XmlText[]; images: XmlImage[] } {
  const xml = readFileSync(path.join(DIR, 'xml/fang.xml'), 'utf8');
  const texts: XmlText[] = [];
  const images: XmlImage[] = [];
  let page = 0;
  const strip = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#34;/g, '"').replace(/&#39;/g, "'");
  for (const line of xml.split('\n')) {
    const p = /<page number="(\d+)"/.exec(line);
    if (p) page = Number(p[1]);
    const t = /<text top="(\d+)" left="(\d+)" width="(\d+)" height="(\d+)"[^>]*>(.*)<\/text>/.exec(line);
    if (t && strip(t[5]!).trim()) texts.push({ page, top: +t[1]!, left: +t[2]!, width: +t[3]!, height: +t[4]!, text: strip(t[5]!) });
    const i = /<image top="(\d+)" left="(\d+)" width="(\d+)" height="(\d+)" src="([^"]+)"/.exec(line);
    if (i) images.push({ page, top: +i[1]!, left: +i[2]!, width: +i[3]!, height: +i[4]!, src: path.basename(i[5]!) });
  }
  return { texts, images };
}

function main() {
  const { texts, images } = readLayout();
  const ppms = readdirSync(path.join(DIR, 'images')).filter((f) => f.endsWith('.ppm')).sort();
  if (ppms.length !== images.length) throw new Error(`${ppms.length} images but ${images.length} in the layout`);
  const boards: FangBoard[] = [];
  images.forEach((im, k) => {
    const ppmPage = Number(/f-(\d+)-/.exec(ppms[k]!)![1]);
    if (ppmPage !== im.page) throw new Error(`image order mismatch at ${ppms[k]} (layout page ${im.page})`);
    const img = readPpm(path.join(DIR, 'images', ppms[k]!));
    let cells = '';
    const numbered: string[] = [];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const s = readSquare(img, col, row);
        cells += s.cell;
        if (s.numbered) numbered.push(`${FILES[col]}${row + 1}`);
      }
    }
    const pageTexts = texts.filter((t) => t.page === im.page);
    // Caption: fragments under the image, grouped into lines with a few pixels' tolerance
    // (small-caps initials sit higher than the rest of their word), then read left to right.
    const overlaps = (t: XmlText) => t.left + t.width > im.left - 20 && t.left < im.left + im.width + 20;
    const under = pageTexts.filter((t) => t.top >= im.top + im.height - 2 && t.top < im.top + im.height + 40 && overlaps(t));
    const lines: XmlText[][] = [];
    for (const t of [...under].sort((a, b) => a.top - b.top)) {
      const line = lines.find((l) => Math.abs(l[0]!.top - t.top) <= 4);
      if (line) line.push(t);
      else lines.push([t]);
    }
    const caption = lines.map((l) => l.sort((a, b) => a.left - b.left).map((t) => t.text).join('').replace(/\s+/g, ' ').trim())
      .filter((c) => c && !/^\d+$/.test(c));
    const above = pageTexts
      .filter((t) => t.top + t.height <= im.top + 4 && t.top > im.top - 30 && t.left < im.left + 40 && t.left + t.width > im.left - 60)
      .map((t) => t.text.trim());
    const index = images.filter((x, j) => x.page === im.page && j <= k).length;
    boards.push({ id: `p${String(im.page).padStart(3, '0')}-i${index}`, page: im.page, above, caption, cells, numbered, crop: im.src, box: im });
  });
  writeFileSync(path.join(DIR, 'boards.json'), JSON.stringify(boards, null, 1));
  console.log(`boards: ${boards.length}, with numbered discs: ${boards.filter((b) => b.numbered.length).length}`);
  for (const b of boards) console.log(`${b.id} [${b.above.join(' ')}] ${b.caption.join(' / ')}${b.numbered.length ? `  (#${b.numbered.length})` : ''}`);
}

main();
