// Verifies Fang's exercises against the rules, the corner search and the engine.
// Answers: data/private/books/fang/answers.json (text answers) plus the replayed answer images.
// Output: data/private/books/fang/verified.json and report.md.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BLACK, count, legalMoves, opponent, type Position } from '../../src/core/board.ts';
import { isPerfectlyQuiet } from '../../src/core/concepts.ts';
import { fromEngineBoard, parseSquare, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { cornerForcingMoves } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';
import type { FangPosition } from './interpret-fang.ts';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DIR = path.join(ROOT, 'data/private/books/fang');
const PERFECT_EMPTIES = 22;

type Verdict = 'agrees' | 'fine' | 'replaced' | 'dropped' | 'unchecked';
interface Verified { id: string; task: string; board: string; book: string; answer: string[]; verdict: Verdict; detail: string }
interface TextAnswer { legal?: string[]; worst?: string[]; moves?: string[]; score?: string; note?: string }

const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);
const sorted = (xs: string[]) => [...xs].sort().join(' ');

const perfectlyQuietMoves = (pos: Position) => legalMoves(pos).filter((m) => isPerfectlyQuiet(pos, m)).map(squareName);

async function main() {
  const positions: FangPosition[] = JSON.parse(readFileSync(path.join(DIR, 'positions.json'), 'utf8'));
  const text: Record<string, TextAnswer> = JSON.parse(readFileSync(path.join(DIR, 'answers.json'), 'utf8'));
  const answerOf = new Map(positions.filter((p) => p.kind === 'answer' && p.sequence).map((p) => [p.id.replace('answer', 'ex'), p]));
  const engine = new Engine({ binDir: path.join(ROOT, 'engine/egaroucid/bin'), threads: 10 });
  await engine.ready;
  const analyse = async (pos: Position) => {
    const exact = count(pos.cells).empty <= PERFECT_EMPTIES;
    const a = await engine.analyze(toEngineBoard(pos), exact ? 60 : 24);
    return { exact, moves: a.moves };
  };

  const results: Verified[] = [];
  for (const p of positions.filter((x) => x.kind === 'exercise')) {
    const pos = fromEngineBoard(p.board);
    const t = text[p.id] ?? {};
    const ans = answerOf.get(p.id);
    const seq = ans?.sequence ?? [];
    const base = { id: p.id, task: p.task.type, board: p.board };
    let v: Verified;
    switch (p.task.type) {
      case 'legal-moves': {
        const actual = legalMoves(pos).map(squareName);
        const ok = sorted(actual) === sorted(t.legal ?? []);
        v = { ...base, book: (t.legal ?? []).join(' '), answer: actual, verdict: ok ? 'agrees' : 'replaced',
          detail: ok ? `${actual.length} legal moves` : `rules give ${sorted(actual)}` };
        break;
      }
      case 'pqm': {
        const sides: Position[] = /BLACK OR WHITE/.test(p.caption.join(' ').toUpperCase()) ? [pos, { cells: pos.cells, toMove: opponent(pos.toMove) }] : [pos];
        const pqms = sides.map(perfectlyQuietMoves);
        // Agrees if the book's move is perfectly quiet for every side it claims; 'fine' if for some.
        const hits = pqms.filter((list) => (t.moves ?? []).some((m) => list.includes(m))).length;
        const verdict: Verdict = hits === pqms.length ? 'agrees' : hits > 0 ? 'fine' : 'replaced';
        v = { ...base, book: (t.moves ?? []).join(' '), answer: [...new Set(pqms.flat())], verdict,
          detail: `perfectly quiet: ${pqms.map((l, i) => `${sides[i]!.toMove === BLACK ? 'Black' : 'White'} ${l.join(' ') || 'none'}`).join('; ')}` };
        break;
      }
      case 'worst-moves': {
        const { moves } = await analyse(pos);
        const worst = moves.slice(-2).map((m) => m.move);
        const ok = sorted(worst) === sorted(t.worst ?? []);
        v = { ...base, book: (t.worst ?? []).join(' '), answer: worst, verdict: ok ? 'agrees' : 'replaced',
          detail: `engine's two worst: ${moves.slice(-2).map((m) => `${m.move} ${fmt(m.value)}`).join(', ')}` };
        break;
      }
      case 'forced-corner': {
        // Fang's "forces the opponent to give you a corner" allows the opponent's forced moves to be X- or C-squares
        // that lose the corner a move or two later, so the capture may come after the book's sequence ends.
        const attacker = pos.toMove === BLACK ? 'black' : 'white';
        const k = seq.filter((m) => m.player === attacker).length;
        const first = seq[0]?.sq ?? '';
        let sols: string[] = [];
        let horizon = k + 1;
        for (; horizon <= k + 3; horizon++) {
          sols = cornerForcingMoves(pos, { inMoves: horizon }).map(squareName);
          if (sols.includes(first)) break;
        }
        horizon = Math.min(horizon, k + 3);
        v = { ...base, book: seq.map((m) => m.sq).join(' '), answer: sols, verdict: sols.includes(first) ? 'agrees' : sols.length ? 'replaced' : 'dropped',
          detail: `forces a corner capture within ${horizon} moves: ${sols.join(' ') || 'nothing'}` };
        break;
      }
      default: {
        // Best-move style: tempo, win, wipeout, count. Judge the book's first move by the engine.
        const first = t.moves?.[0] ?? seq.find((m) => m.player === (pos.toMove === BLACK ? 'black' : 'white'))?.sq;
        const { exact, moves } = await analyse(pos);
        const best = moves[0];
        const book = moves.find((m) => m.move === first);
        if (!best || !first) { v = { ...base, book: first ?? '', answer: [], verdict: 'unchecked', detail: 'no legal move or no answer' }; break; }
        if (!book) {
          v = { ...base, book: first, answer: [best.move], verdict: 'dropped', detail: `book move ${first} not legal for the side to move; best ${best.move} ${fmt(best.value)}` };
          break;
        }
        const loss = best.value - book.value;
        const near = moves.filter((m) => best.value - m.value <= (p.task.type === 'wipeout' ? 0 : 2)).map((m) => m.move);
        const second = moves.find((m) => m.move !== best.move);
        const clear = !second || best.value - second.value >= 3;
        let extra = '';
        if (p.task.type === 'wipeout') extra = book.value === 64 ? '; forced wipeout ✓' : `; NOT a forced wipeout (${fmt(book.value)})`;
        if (t.score) {
          const [, side, a] = /(Black|White) (\d+)/.exec(t.score)!;
          const toMove = pos.toMove === BLACK ? 'Black' : 'White';
          const discs = 32 + (side === toMove ? best.value : -best.value) / 2;
          extra = `; book ${t.score}, engine ${side} ${discs}${Number(a) === discs ? ' ✓' : ' ✗'}`;
        }
        const head = `book ${first} ${fmt(book.value)}, best ${best.move} ${fmt(best.value)}${exact ? ' (exact)' : ' (level 24)'}`;
        const wipeFail = p.task.type === 'wipeout' && book.value !== 64;
        if (loss === 0 && !wipeFail) v = { ...base, book: first, answer: near, verdict: 'agrees', detail: head + extra };
        else if (loss <= 2 && !wipeFail) v = { ...base, book: first, answer: near, verdict: 'fine', detail: head + extra };
        else v = { ...base, book: first, answer: clear ? [best.move] : [], verdict: clear ? 'replaced' : 'dropped', detail: head + extra };
      }
    }
    results.push(v);
    console.log(`${v.id.padEnd(15)} ${v.task.padEnd(13)} ${v.verdict.padEnd(9)} book ${v.book.padEnd(18)} ${v.detail}`);
  }
  engine.stop();
  writeFileSync(path.join(DIR, 'verified.json'), JSON.stringify(results, null, 1));
  const tally = Object.entries(results.reduce<Record<string, number>>((t, r) => { t[r.verdict] = (t[r.verdict] ?? 0) + 1; return t; }, {})).map(([k, n]) => `${k} ${n}`).join(', ');
  writeFileSync(path.join(DIR, 'report.md'), ['# Fang: book answers vs engine', '', `Exercises (${results.length}): ${tally}`, '',
    '| Exercise | Task | Verdict | Detail |', '|---|---|---|---|',
    ...results.filter((r) => r.verdict !== 'agrees').map((r) => `| ${r.id} | ${r.task} | ${r.verdict} | ${r.detail} |`), ''].join('\n'));
  console.log(`\nExercises: ${tally}`);
}

main();
