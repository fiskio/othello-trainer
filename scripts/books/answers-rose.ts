// Parses Rose's "Answers to exercises" section into data/private/books/rose/answers.json.
// Moves are pulled out by phrase patterns, then corrected by hand in answers-manual.json
// (same directory), which wins wherever it has an entry.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');
const PDF = path.join(ROOT, 'books/othello-book-Brian-Rose.pdf');
const DIR = path.join(ROOT, 'data/private/books/rose');

export interface Answer {
  id: string; // "rose:ex:2-1" or "rose:puzzle:42"
  text: string;
  moves: string[]; // accepted first moves, best first
  score?: string; // final score stated by the book, for counting exercises
  /** Rose 9-7..9-15: does a Stoner trap starting with `start` work, and if not, Black's refutation. */
  stoner?: { start: string; succeeds: boolean; refutation?: string };
  note?: string;
  source: 'parsed' | 'manual';
}

const MOVE_PATTERNS = [
  /first move (?:is|should be)(?: to)? ([a-h][1-8])/,
  /(?:should|must|can|could)?\s*(?:play|plays|go|goes|move|moves|take|takes|begin|begins|start|starts)(?: by playing| his attack with| an? [\w-]+ (?:move )?(?:at|to)| the [\w-]+ move(?: at| to)?| to| at| with)?\s+([a-h][1-8])/,
  /\b([a-h][1-8]) is (?:White|Black)'s (?:only winning|best) move/,
  /^([a-h][1-8]) /,
];

function firstMoves(text: string): string[] {
  for (const re of MOVE_PATTERNS) {
    const m = re.exec(text);
    if (m) {
      const alt = new RegExp(`${m[1]} or ([a-h][1-8]) are`).exec(text); // "g6 or c6 are two good choices"
      return alt ? [m[1]!, alt[1]!] : [m[1]!];
    }
  }
  return [];
}

function main() {
  const text = execFileSync('pdftotext', [PDF, '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  // The section heading is the occurrence followed by "Chapter 2"; it is also the running header of every answer page.
  const start = /Answers to exercises\s+Chapter 2\b/.exec(text)?.index ?? -1;
  if (start < 0) throw new Error('answer section not found');
  const end = text.indexOf('Glossary', start);
  const section = text.slice(start, end)
    .split('\n')
    .filter((l) => !/^(Othello: A Minute to Learn|Answers to exercises|Chapter \d+|\d+)$/.test(l.trim()))
    .join(' ')
    .replace(/\s+/g, ' ');
  const parts = section.split(/(?=\b(?:Exercise \d+-\d+|Puzzle \d+) )/).filter((p) => /^(Exercise|Puzzle) /.test(p));
  const manualFile = path.join(DIR, 'answers-manual.json');
  const manual: Record<string, Partial<Answer>> = existsSync(manualFile) ? JSON.parse(readFileSync(manualFile, 'utf8')) : {};
  const answers: Answer[] = parts.map((p) => {
    const m = /^(Exercise (\d+-\d+)|Puzzle (\d+)) (.*)$/.exec(p.trim())!;
    const id = m[2] ? `rose:ex:${m[2]}` : `rose:puzzle:${m[3]}`;
    const body = m[4]!.trim();
    const parsed: Answer = { id, text: body, moves: firstMoves(body), source: 'parsed' };
    return manual[id] ? { ...parsed, ...manual[id], source: 'manual' } : parsed;
  });
  writeFileSync(path.join(DIR, 'answers.json'), JSON.stringify(answers, null, 1));
  console.log(`answers: ${answers.length} (${answers.filter((a) => a.source === 'manual').length} manual)`);
  for (const a of answers) console.log(`${a.id.padEnd(16)} ${(a.moves.join('/') || '—').padEnd(7)} ${a.text.slice(0, 110)}`);
}

main();
