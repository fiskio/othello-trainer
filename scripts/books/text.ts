import { execFileSync } from 'node:child_process';

/** A word on a PDF page, with its box in PDF points (1/72 inch, origin top-left). */
export interface Word {
  page: number;
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Every word of a PDF with its position, via `pdftotext -bbox`. */
export function readWords(pdf: string): Word[] {
  const html = execFileSync('pdftotext', ['-bbox', pdf, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const words: Word[] = [];
  let page = 0;
  for (const line of html.split('\n')) {
    if (line.includes('<page ')) page++;
    const m = /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*)<\/word>/.exec(line);
    if (m) words.push({ page, x0: +m[1]!, y0: +m[2]!, x1: +m[3]!, y1: +m[4]!, text: decode(m[5]!) });
  }
  return words;
}

/** Groups words into lines (similar baseline, small horizontal gaps), each line left to right. */
export function toLines(words: Word[], maxGap = 12): Word[][] {
  const sorted = [...words].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const lines: Word[][] = [];
  for (const w of sorted) {
    const line = lines.find((l) => {
      const last = l[l.length - 1]!;
      return Math.abs(last.y0 - w.y0) < 3 && w.x0 - last.x1 < maxGap && w.x0 >= last.x0;
    });
    if (line) line.push(w);
    else lines.push([w]);
  }
  return lines;
}

export const lineText = (l: Word[]) => l.map((w) => w.text).join(' ');
