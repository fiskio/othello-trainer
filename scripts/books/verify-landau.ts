// Checks the best-move claims Landau makes about his diagrams (claims.json, compiled from the text)
// against the engine. Output: data/private/books/landau/verified.json and report.md.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BLACK, WHITE, count, legalMoves } from '../../src/core/board.ts';
import { fromEngineBoard, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { Engine } from '../../src/server/engine.ts';
import type { LandauPosition } from './interpret-landau.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DIR = path.join(ROOT, 'data/private/books/landau');
const PERFECT_EMPTIES = 22;

/**
 * What Landau says about a diagram: `best` (this is the best move), `better` (this beats `vs`), or
 * `illustration` (a move shown to make a point, not a claim that it's best).
 */
interface Claim { side: 'black' | 'white'; best: string[]; text: string; kind: 'best' | 'better' | 'illustration'; vs?: string }
type Verdict = 'agrees' | 'fine' | 'replaced' | 'dropped';
const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);

async function main() {
  const positions: LandauPosition[] = JSON.parse(readFileSync(path.join(DIR, 'positions.json'), 'utf8'));
  const claims: Record<string, Claim> = JSON.parse(readFileSync(path.join(DIR, 'claims.json'), 'utf8'));
  const engine = new Engine({ binDir: path.join(ROOT, 'engine/egaroucid/bin'), threads: 10 });
  await engine.ready;
  const results: {
    id: string; label: string; claim: string[]; answer: string[]; verdict: Verdict; detail: string; board: string;
    kind: Claim['kind']; claimHolds: boolean | null; // null for illustrations, which claim nothing to check
  }[] = [];
  for (const [id, c] of Object.entries(claims)) {
    const p = positions.find((x) => x.id === id);
    if (!p) throw new Error(`claim for unknown position ${id}`);
    const pos0 = fromEngineBoard(p.board);
    const pos = { cells: pos0.cells, toMove: c.side === 'black' ? BLACK : WHITE } as const;
    const board = toEngineBoard(pos);
    const note = p.toMove && p.toMove !== c.side ? ` (caption read as ${p.toMove} to move)` : '';
    if (legalMoves(pos).length === 0) {
      results.push({ id, label: p.label, claim: c.best, answer: [], verdict: 'dropped', detail: `${c.side} has no legal move on the extracted board${note}`, board, kind: c.kind, claimHolds: null });
      continue;
    }
    const exact = count(pos.cells).empty <= PERFECT_EMPTIES;
    const a = await engine.analyze(board, exact ? 60 : 24);
    const best = a.moves[0]!;
    const value = (m: string) => a.moves.find((x) => x.move === m)?.value;
    const legalClaims = c.best.filter((m) => value(m) !== undefined);
    const second = a.moves[1];
    const clear = !second || best.value - second.value >= 3;
    let verdict: Verdict;
    let detail: string;
    if (legalClaims.length === 0) {
      verdict = clear ? 'replaced' : 'dropped';
      detail = `claimed ${c.best.join('/')} is not legal on the extracted board; best ${best.move} ${fmt(best.value)}${note}`;
    } else {
      const claimBest = Math.max(...legalClaims.map((m) => value(m)!));
      const loss = best.value - claimBest;
      verdict = loss === 0 ? 'agrees' : loss <= 2 ? 'fine' : clear ? 'replaced' : 'dropped';
      detail = `claimed ${c.best.join('/')} ${fmt(claimBest)}, best ${best.move} ${fmt(best.value)}${exact ? ' (exact)' : ' (level 24)'}${loss > 0 ? `; loses ${loss}` : ''}${note}`;
    }
    const answer = verdict === 'agrees' || verdict === 'fine'
      ? a.moves.filter((m) => best.value - m.value <= 2).map((m) => m.move)
      : verdict === 'replaced' ? [best.move] : [];
    // Whether what Landau actually says holds, judged by the kind of statement it is.
    let claimHolds: boolean | null = null;
    if (c.kind === 'best') claimHolds = verdict === 'agrees' || verdict === 'fine';
    if (c.kind === 'better') {
      const mine = Math.max(...c.best.map((m) => value(m) ?? -99));
      const other = value(c.vs!);
      claimHolds = other === undefined ? mine > -99 : mine > other;
      detail += `; vs ${c.vs} ${other === undefined ? 'illegal' : fmt(other)}`;
    }
    detail += c.kind === 'illustration' ? '; an illustration, not a best-move claim' : claimHolds ? '; claim holds' : "; claim doesn't hold";
    results.push({ id, label: p.label, claim: c.best, answer, verdict, detail, board, kind: c.kind, claimHolds });
    console.log(`${p.label.padEnd(14)} ${verdict.padEnd(9)} ${detail}`);
  }
  engine.stop();
  writeFileSync(path.join(DIR, 'verified.json'), JSON.stringify(results, null, 1));
  const tally = Object.entries(results.reduce<Record<string, number>>((t, r) => { t[r.verdict] = (t[r.verdict] ?? 0) + 1; return t; }, {})).map(([k, n]) => `${k} ${n}`).join(', ');
  const checked = results.filter((r) => r.claimHolds !== null);
  const holds = `${checked.filter((r) => r.claimHolds).length} of ${checked.length} claims hold (${results.length - checked.length} illustrations not checked)`;
  writeFileSync(path.join(DIR, 'report.md'), ['# Landau: claims vs engine', '', holds, '', `As puzzles (${results.length}): ${tally}`, '',
    '| Diagram | Kind | Holds | Landau says | Detail |', '|---|---|---|---|---|',
    ...results.filter((r) => r.claimHolds !== true).map((r) => `| ${r.label} | ${r.kind} | ${r.claimHolds === null ? '—' : 'no'} | ${claims[r.id]!.text} | ${r.detail} |`), ''].join('\n'));
  console.log(`\n${holds}\nAs puzzles: ${tally}`);
}

main();
