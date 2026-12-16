import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { bankFrom, type Bank, type BankFiles } from './session.ts';

/** The bank from disk, for Node: the book bank's directory and the practice files, each optional. */
export function loadBank(bookDir: string, practiceFile: string, judgmentFile?: string, trialsFile?: string, lensesFile?: string, endgamesFile?: string, openingsFile?: string, mastersFile?: string, repliesFile?: string): Bank {
  const read = <T>(f: string | undefined): T | undefined => (f && existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : undefined);
  const p = path.join(bookDir, 'puzzles.json');
  const d = path.join(bookDir, 'diagrams.json');
  const hasBooks = existsSync(p) && existsSync(d);
  return bankFrom({
    bookPuzzles: hasBooks ? read<BankFiles['bookPuzzles']>(p) : undefined,
    diagrams: hasBooks ? read<BankFiles['diagrams']>(d) : undefined,
    practice: read<BankFiles['practice']>(practiceFile),
    judgment: read<BankFiles['judgment']>(judgmentFile),
    trials: read<BankFiles['trials']>(trialsFile),
    lenses: read<BankFiles['lenses']>(lensesFile),
    endgames: read<BankFiles['endgames']>(endgamesFile),
    openings: read<BankFiles['openings']>(openingsFile),
    masters: read<BankFiles['masters']>(mastersFile),
    replies: read<BankFiles['replies']>(repliesFile),
  });
}
