// Turns self-play positions into practice items for each curriculum unit.
// Usage: npx tsx scripts/practice/build.ts [perUnit=50] [--only unit,unit]  (after selfplay.ts) → data/practice/items.json
// With --only, the other units' items are kept from the existing file.
//
// Questions about seeing the board have computed answers. Judgment questions ("a good move") are kept
// only where the engine is clear: level 18 in the midgame, exact with ≤14 empty squares.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BLACK, count, finalScore, flipsFor, initialPosition, isGameOver, legalMoves, legalMovesFor, mustPass, opponent, pass, play, type Position } from '../../src/core/board.ts';
import { isPerfectlyQuiet, levelOf } from '../../src/core/concepts.ts';
import { unitById } from '../../src/core/curriculum.ts';
import { flipLines, openSquares, openness, regions } from '../../src/core/features.ts';
import { checklist, fewest, flipCount, ideaMoves, replies, riskyX } from '../../src/core/ideas.ts';
import { answerFor, type Rule, type Targets } from '../../src/core/practice.ts';
import { fromEngineBoard, parseSquare, squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS, cornerForcingMoves } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';

const args = process.argv.slice(2);
const onlyAt = args.indexOf('--only');
const ONLY = onlyAt >= 0 ? new Set(args[onlyAt + 1]!.split(',')) : null;
const want = (unit: string) => !ONLY || ONLY.has(unit);
const PER_UNIT = Number(args.find((a, i) => /^\d+$/.test(a) && args[i - 1] !== '--only') ?? 50);
const IN = path.resolve('data/practice/positions.json');
const OUT = path.resolve('data/practice/items.json');

export interface Item {
  id: string;
  ref: string;
  board: string;
  task: string;
  prompt: string;
  answer: string[];
  note?: string;
  concepts: string[];
  level: string;
  unit: string;
  input: 'one' | 'set' | 'choice';
  targets?: Targets;
  ghost?: string;
  choices?: string[];
  allowPass?: boolean;
  rule?: Rule; // computed items: tests recompute the answer from this
}

const data = JSON.parse(readFileSync(IN, 'utf8')) as { positions: string[]; passes: string[]; finals: string[] };
let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const shuffle = <T>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [b[i], b[j]] = [b[j]!, b[i]!];
  }
  return b;
};

const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
const evalCache = new Map<string, Map<string, number>>();
/** Every legal move's value for the side to move: exact with ≤14 empties, else level 18. */
async function values(board: string): Promise<Map<string, number>> {
  let v = evalCache.get(board);
  if (!v) {
    const empty = [...board.slice(0, 64)].filter((c) => c === '-').length;
    const a = await engine.analyze(board, empty <= 14 ? 60 : 18);
    v = new Map(a.moves.map((m) => [m.move, m.value]));
    evalCache.set(board, v);
  }
  return v;
}
const bestOf = (v: Map<string, number>) => Math.max(...v.values());
const withinOf = (v: Map<string, number>, tol: number) => [...v].filter(([, x]) => x >= bestOf(v) - tol).map(([m]) => m);
const fmt = (x: number) => (x > 0 ? `+${x}` : `${x}`);
const evalNote = (v: Map<string, number>, show = 5) =>
  `Engine: ${[...v].sort((a, b) => b[1] - a[1]).slice(0, show).map(([m, x]) => `${m} ${fmt(x)}`).join(', ')}${v.size > show ? ', …' : ''}.`;

const side = (p: Position) => (p.toMove === BLACK ? 'Black' : 'White');
const other = (p: Position) => (p.toMove === BLACK ? 'White' : 'Black');
const discs = (p: Position) => 64 - count(p.cells).empty;
const names = (sqs: number[]) => sqs.map(squareName);
const X_CORNER: Record<number, number> = { 9: 0, 14: 7, 49: 56, 54: 63 };
const C_CORNER: Record<number, number> = { 1: 0, 8: 0, 6: 7, 15: 7, 48: 56, 57: 56, 55: 63, 62: 63 };
const isEdge = (sq: number) => (sq >> 3) % 7 === 0 || (sq & 7) % 7 === 0;
const scoreLabel = (b: number, w: number) => (b === w ? `Draw ${b}–${w}` : b > w ? `Black wins ${b}–${w}` : `White wins ${w}–${b}`);

const items: Item[] = [];
const ids = new Set<string>();
function add(unitId: string, board: string, fields: Omit<Item, 'id' | 'ref' | 'board' | 'concepts' | 'level' | 'unit'>, key = '') {
  const unit = unitById(unitId)!;
  const id = `gen:${unitId}:${createHash('sha1').update(board + '|' + key).digest('hex').slice(0, 10)}`;
  if (ids.has(id)) return false;
  ids.add(id);
  items.push({ id, ref: 'Practice', board, concepts: unit.concepts, level: levelOf(unit.concepts[0]!), unit: unitId, ...fields });
  return true;
}
/** An item whose answer comes straight from a rule. */
function addRule(unitId: string, pos: Position, rule: Rule, prompt: string, note?: string) {
  const a = answerFor(pos, rule);
  if (a.squares.length === 0 && !a.pass) return false;
  return add(unitId, toEngineBoard(pos), {
    task: rule.rule, prompt, answer: a.pass ? ['pass'] : names(a.squares), note,
    input: a.all ? 'set' : 'one', targets: a.targets, ghost: a.ghost === undefined ? undefined : squareName(a.ghost),
    allowPass: rule.rule === 'pass-or-move' ? true : undefined, rule,
  }, JSON.stringify(rule));
}

const all = shuffle(data.positions).map((b) => ({ board: b, pos: fromEngineBoard(b) }));
const have = (unit: string) => items.filter((i) => i.unit === unit).length;
async function fill(unit: string, make: (c: { board: string; pos: Position }) => boolean | Promise<boolean>, max = PER_UNIT, tries = 4000) {
  if (!want(unit)) return;
  let n = 0;
  for (const c of all) {
    if (have(unit) >= max || n++ >= tries) break;
    await make(c);
  }
  console.log(`${unit}: ${have(unit)}`);
}

// --- Units (stage order lives in curriculum.ts) ---
await fill('flips', ({ pos }) => {
  if (discs(pos) < 10 || discs(pos) > 44) return false;
  const m = shuffle(legalMoves(pos)).find((sq) => flipLines(pos.cells, pos.toMove, sq).length >= 2);
  if (m === undefined) return false;
  return addRule('flips', pos, { rule: 'flips', move: squareName(m) }, `${side(pos)} plays ${squareName(m)}. Click every disc that flips.`);
});

if (want('passing')) {
  const passes = shuffle(data.passes).map(fromEngineBoard).slice(0, PER_UNIT / 2 - 5);
  for (const pos of passes) addRule('passing', pos, { rule: 'pass-or-move' }, `${side(pos)} to move: play a legal move, or pass if there is none.`, `${side(pos)} has no legal move, so ${side(pos)} must pass and ${other(pos)} moves again.`);
  const playable = all.filter(({ pos }) => discs(pos) >= 50 && legalMoves(pos).length <= 2).slice(0, passes.length);
  for (const { pos } of playable) addRule('passing', pos, { rule: 'pass-or-move' }, `${side(pos)} to move: play a legal move, or pass if there is none.`, `${side(pos)} has a move (${names(legalMoves(pos)).join(', ')}), so passing isn't allowed.`);
  const finals = shuffle(data.finals).map(fromEngineBoard);
  const withEmpty = finals.filter((p) => count(p.cells).empty > 0);
  for (const pos of [...withEmpty, ...finals.filter((p) => count(p.cells).empty === 0)].slice(0, 10)) {
    const c = count(pos.cells);
    const s = finalScore(pos.cells);
    const right = scoreLabel(s.black, s.white);
    const options = new Set([right, scoreLabel(c.black, c.white), scoreLabel(s.white, s.black), scoreLabel(s.black + 2, s.white - 2), scoreLabel(s.black - 2, s.white + 2)]);
    const choices = shuffle([right, ...shuffle([...options].filter((o) => o !== right)).slice(0, 3)]);
    add('passing', toEngineBoard(pos), {
      task: 'final-score', prompt: 'Neither side can move: the game is over. What is the result?', answer: [right], choices, input: 'choice',
      note: c.empty ? `Black has ${c.black} discs and White ${c.white}; the ${c.empty} empty square${c.empty === 1 ? '' : 's'} go to the winner.` : `Count the discs: Black ${c.black}, White ${c.white}.`,
    }, 'final');
  }
  console.log(`passing: ${have('passing')}`);
}

await fill('legal-moves', ({ pos }) => discs(pos) >= 12 && discs(pos) <= 40 && legalMoves(pos).length >= 4 && legalMoves(pos).length <= 14
  && addRule('legal-moves', pos, { rule: 'all-legal' }, `${side(pos)} to move: click every legal move.`));

await fill('corners', async ({ board, pos }) => {
  const legal = legalMoves(pos);
  const corners = legal.filter((m) => CORNERS.includes(m));
  if (corners.length === 0 || legal.length - corners.length < 3) return false;
  const v = await values(board);
  const good = withinOf(v, 2);
  // Taking a corner is the idea: every corner must be accepted, and nothing else.
  if (!good.every((m) => CORNERS.includes(parseSquare(m))) || !corners.every((m) => good.includes(squareName(m)))) return false;
  return add('corners', board, { task: 'best-move', prompt: `${side(pos)} to move: find the best move.`, answer: good, input: 'one', targets: 'legal', note: evalNote(v) });
}, PER_UNIT, 2500);

await fill('stability', ({ pos }) => {
  if (discs(pos) > 54 || !CORNERS.some((c) => pos.cells[c] === pos.toMove)) return false;
  const n = answerFor(pos, { rule: 'stable' }).squares.length;
  return n >= 2 && n <= 14 && addRule('stability', pos, { rule: 'stable' }, `Click every ${side(pos).toLowerCase()} disc that can never be flipped.`);
});

{
  // "After this X-square, can the opponent take the corner next to it?" Usually yes; the no cases teach
  // when an X-square is (for now) safe. Half and half.
  const tally = { Yes: 0, No: 0 };
  await fill('x-squares', ({ board, pos }) => {
    if (discs(pos) > 44 || legalMoves(pos).some((m) => CORNERS.includes(m))) return false;
    const xs = legalMoves(pos).filter((m) => m in X_CORNER && pos.cells[X_CORNER[m]!] === 0);
    if (xs.length === 0) return false;
    const x = xs[Math.floor(rnd() * xs.length)]!;
    const corner = X_CORNER[x]!;
    const verdict = legalMovesFor(play(pos, x).cells, opponent(pos.toMove)).includes(corner) ? 'Yes' : 'No';
    if (tally[verdict] >= PER_UNIT / 2) return false;
    tally[verdict]++;
    return add('x-squares', board, {
      task: 'x-square', prompt: `${side(pos)} is thinking about ${squareName(x)}, an X-square. After it, could ${other(pos)} take ${squareName(corner)}?`,
      answer: [verdict], choices: ['Yes', 'No'], input: 'choice', ghost: squareName(x),
      note: verdict === 'Yes'
        ? `After ${squareName(x)}, ${other(pos)} can play ${squareName(corner)}: a line from the corner runs through ${side(pos).toLowerCase()} discs to a ${other(pos).toLowerCase()} one.`
        : `Not yet: no line from ${squareName(corner)} runs through ${side(pos).toLowerCase()} discs to a ${other(pos).toLowerCase()} disc. That can change in a move or two, which is why X-squares stay risky.`,
    }, squareName(x));
  });
}

{
  // C-squares next to an empty corner cost 6+ discs about 6 times in 7 (docs/plans/08-choosing-a-move.md).
  // First read the corner (computed, half yes); then judge the move (engine), bad about twice as often as
  // good, only where the three questions and the engine agree: good passes all three, bad fails one.
  const edgeOf = (c: number) => ((c >> 3) % 7 === 0 && [1, 6].includes(c & 7)
    ? Array.from({ length: 8 }, (_, i) => (c & 56) + i)
    : Array.from({ length: 8 }, (_, i) => i * 8 + (c & 7)));
  const risk = (pos: Position, c: number) => {
    const corner = C_CORNER[c]!;
    const after = play(pos, c);
    const opp = opponent(pos.toMove);
    const now = legalMovesFor(after.cells, opp).includes(corner);
    const in2 = now || after.toMove !== opp ? [] : cornerForcingMoves(after, { inMoves: 2, corners: [corner] });
    return { corner, now, in2, edge: legalMovesFor(after.cells, opp).filter((r) => edgeOf(c).includes(r)) };
  };
  const how = (pos: Position, c: number, r: ReturnType<typeof risk>) => (r.now
    ? `After ${squareName(c)}, ${other(pos)} can take ${squareName(r.corner)} straight away.`
    : r.in2.length ? `After ${squareName(c)}, ${other(pos)} can force ${squareName(r.corner)} within two moves, starting with ${names(r.in2).join(' or ')}.`
      : `After ${squareName(c)}, ${other(pos)} can’t take ${squareName(r.corner)} now or force it within two moves${r.edge.length ? `, but can still play on that edge (${names(r.edge).join(', ')})` : ', and has no move on that edge'}.`);
  const tally = { Yes: 0, No: 0, good: 0, bad: 0 };
  const quota = { Yes: 15, No: 15, good: 7, bad: 13 }; // of 50
  await fill('c-squares', async ({ board, pos }) => {
    if (discs(pos) > 48) return false;
    const cs = legalMoves(pos).filter((m) => m in C_CORNER && pos.cells[C_CORNER[m]!] === 0);
    if (cs.length === 0 || legalMoves(pos).length < 4) return false;
    const c = cs[Math.floor(rnd() * cs.length)]!;
    const r = risk(pos, c);
    const threat = r.now || r.in2.length > 0;
    const corner = squareName(r.corner);
    if (rnd() < 0.5) {
      const verdict = threat ? 'Yes' : 'No';
      if (tally[verdict] >= quota[verdict]) return false;
      tally[verdict]++;
      return add('c-squares', board, {
        task: 'c-square-corner', prompt: `${side(pos)} is thinking about ${squareName(c)}, a C-square. After it, could ${other(pos)} take ${corner}, at once or by force within two moves?`,
        answer: [verdict], choices: ['Yes', 'No'], input: 'choice', ghost: squareName(c), note: how(pos, c, r),
      }, `corner:${squareName(c)}`);
    }
    const v = await values(board);
    const x = v.get(squareName(c))!;
    // Only where the three questions and the engine agree: good passes all three, bad fails one.
    const fails = threat || r.edge.length > 0;
    const verdict = x >= bestOf(v) - 1 && !fails ? 'good' : x <= bestOf(v) - 6 && fails ? 'bad' : null;
    if (!verdict || tally[verdict] >= quota[verdict]) return false;
    tally[verdict]++;
    const rated = verdict === 'good' ? `The engine rates ${squareName(c)} ${x === bestOf(v) ? 'the best move' : 'close to the best'} here.` : `${squareName(c)} ${fmt(x)}; the best move is ${fmt(bestOf(v))}.`;
    return add('c-squares', board, {
      task: 'c-square', prompt: `${side(pos)} is thinking about ${squareName(c)}, a C-square. Is it a good move here?`,
      answer: [verdict === 'good' ? 'Good move' : 'Bad move'], choices: ['Good move', 'Bad move'], input: 'choice', ghost: squareName(c),
      note: `${how(pos, c, r)} ${rated} ${evalNote(v)}`,
    }, squareName(c));
  }, PER_UNIT, 32456);
}

await fill('threat-check', ({ pos }) => {
  const legal = legalMoves(pos);
  if (legal.length < 6 || legal.some((m) => CORNERS.includes(m))) return false;
  const n = answerFor(pos, { rule: 'gives-corner' }).squares.length;
  return n >= 1 && n <= 3 && addRule('threat-check', pos, { rule: 'gives-corner' }, `${side(pos)} to move: click every move that would let ${other(pos)} take a corner next turn.`);
});

for (const [unit, n] of [['corner-in-2', 2], ['corner-in-3', 3]] as const) {
  await fill(unit, ({ pos }) => {
    const legal = legalMoves(pos);
    if (discs(pos) < 20 || legal.length < 5 || legal.some((m) => CORNERS.includes(m))) return false;
    if (n === 3 && answerFor(pos, { rule: 'corner-in', n: 2 }).squares.length > 0) return false;
    const k = answerFor(pos, { rule: 'corner-in', n }).squares.length;
    return k >= 1 && k <= 2 && addRule(unit, pos, { rule: 'corner-in', n }, `${side(pos)} to move: force a corner within ${n} moves. First move?`);
  }, PER_UNIT, n === 3 ? 1500 : 4000);
}

// Opening tree in f5 orientation, plus White's reply to each first move; good = within 1 disc of best.
if (want('opening-f5')) {
  const start = initialPosition();
  add('opening-f5', toEngineBoard(start), {
    task: 'opening', prompt: 'Black to move: play your opening move.', answer: ['f5'], input: 'one', targets: 'legal',
    note: 'All four first moves are the same move rotated. Playing f5 every time means the same positions keep coming back.',
  });
  const queue: { pos: Position; line: string[] }[] = legalMoves(start).map((m) => ({ pos: play(start, m), line: [squareName(m)] }));
  while (queue.length && have('opening-f5') < 40) {
    const { pos, line } = queue.shift()!;
    const board = toEngineBoard(pos);
    const v = await values(board);
    const good = withinOf(v, 1);
    const n = line.length + 1;
    add('opening-f5', board, {
      task: 'opening', prompt: `After ${line.join(' ')}: play a good move for ${side(pos)} (move ${n}).`, answer: good, input: 'one', targets: 'legal', note: evalNote(v),
    });
    // Go deeper only along f5, and only through good moves (but keep the parallel reply as a line to answer).
    if (line[0] !== 'f5' || line.length >= 5) continue;
    for (const m of legalMoves(pos)) {
      const name = squareName(m);
      if (good.includes(name) || (line.length === 1 && name === 'f4')) queue.push({ pos: play(pos, m), line: [...line, name] });
    }
  }
  console.log(`opening-f5: ${have('opening-f5')}`);
}

/**
 * "Which of these three moves…": the answer and two moves that are clearly worse by `f`, as a gentle
 * start before searching every move. The answer must also be a good move by the engine.
 */
async function compare(unit: string, task: string, f: (pos: Position, m: number) => number, gap: number,
  prompt: (pos: Position, names: string) => string, what: (n: number) => string, max: number) {
  await fill(unit, async ({ board, pos }) => {
    const legal = legalMoves(pos);
    if (discs(pos) < 14 || discs(pos) > 44 || legal.length < 5) return false;
    const a = fewest(legal, (m) => f(pos, m));
    if (a.length !== 1) return false;
    const worse = shuffle(legal.filter((m) => f(pos, m) >= f(pos, a[0]!) + gap)).slice(0, 2);
    if (worse.length < 2) return false;
    const v = await values(board);
    if (v.get(squareName(a[0]!))! < bestOf(v) - 2) return false;
    const three = shuffle([a[0]!, ...worse]);
    const list = `${names(three.slice(0, 2)).join(', ')} or ${squareName(three[2]!)}`;
    // The three moves are marked on the board; click one.
    return add(unit, board, {
      task, prompt: prompt(pos, list), answer: [squareName(a[0]!)], targets: names(three), input: 'one',
      note: three.map((m) => `${squareName(m)} ${what(f(pos, m))}`).join('; ') + '.',
    }, 'compare');
  }, max, 4000);
}

await compare('mobility', 'compare-replies', replies, 3,
  (pos, list) => `${side(pos)} to move: which of ${list} leaves ${other(pos)} the fewest replies?`, (n) => `leaves ${n}`, 10);
await fill('mobility', async ({ board, pos }) => {
  const legal = legalMoves(pos);
  // Few enough moves to check them all, and a clear winner: at least 2 replies fewer than any other move.
  if (discs(pos) < 14 || discs(pos) > 44 || legal.length < 4 || legal.length > 7) return false;
  const a = answerFor(pos, { rule: 'fewest-replies' }).squares;
  if (a.length > 2) return false;
  if (Math.min(...legal.filter((m) => !a.includes(m)).map((m) => replies(pos, m))) - replies(pos, a[0]!) < 2) return false;
  const v = await values(board);
  if (!a.every((m) => v.get(squareName(m))! >= bestOf(v) - 2)) return false;
  return addRule('mobility', pos, { rule: 'fewest-replies' }, `${side(pos)} to move: which move leaves ${other(pos)} the fewest replies?`,
    `${names(a).join(' or ')} leaves ${legalMovesFor(play(pos, a[0]!).cells, opponent(pos.toMove)).length}. The engine agrees it's a good move. ${evalNote(v)}`);
}, PER_UNIT, 12000);

await fill('frontier', ({ pos }) => {
  if (discs(pos) < 10 || discs(pos) > 30 || [...pos.cells.keys()].some((sq) => isEdge(sq) && pos.cells[sq] !== 0)) return false;
  const n = answerFor(pos, { rule: 'frontier' }).squares.length;
  return n >= 4 && n <= 14 && addRule('frontier', pos, { rule: 'frontier' }, `Click every ${side(pos).toLowerCase()} frontier disc (a disc next to an empty square).`);
});

// Quiet moves, measured by openness. Easiest first: count one move's open squares, then pick the quietest
// of three, then of every move, then early positions where the greedy move costs.
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
await fill('quiet', ({ pos }) => {
  if (have('quiet') >= 14 || discs(pos) < 8 || discs(pos) > 30) return false;
  const m = shuffle(legalMoves(pos)).find((sq) => flipCount(pos, sq) <= 3 && openness(pos, sq) >= 2 && openness(pos, sq) <= 6);
  if (m === undefined) return false;
  const open = openSquares(pos, m);
  return addRule('quiet', pos, { rule: 'open-squares', move: squareName(m) },
    `${side(pos)} plays ${squareName(m)} (shown faded). Click every empty square next to the discs it flips: its openness.`,
    `${squareName(m)} flips ${names(flipsFor(pos.cells, pos.toMove, m)).join(', ')}; the empty squares next to ${flipCount(pos, m) === 1 ? 'it' : 'them'} are ${names(open).join(', ')}: openness ${open.length}.`);
}, 14);
await compare('quiet', 'compare-quiet', openness, 3,
  (pos, list) => `${side(pos)} to move: which of ${list} is the quietest (the fewest empty squares next to the discs it flips)?`,
  (n) => `opens ${n}`, 24);
await fill('quiet', async ({ board, pos }) => {
  const legal = legalMoves(pos);
  // Few enough moves to check them all, and a clear winner: at least 2 open squares fewer than any other.
  if (discs(pos) < 14 || discs(pos) > 44 || legal.length < 4 || legal.length > 7) return false;
  const a = answerFor(pos, { rule: 'quietest' }).squares;
  if (a.length > 2) return false;
  const q = openness(pos, a[0]!);
  if (Math.min(...legal.filter((m) => !a.includes(m)).map((m) => openness(pos, m))) - q < 2) return false;
  const v = await values(board);
  if (!a.every((m) => v.get(squareName(m))! >= bestOf(v) - 2)) return false;
  return addRule('quiet', pos, { rule: 'quietest' }, `${side(pos)} to move: find the quietest move (the fewest empty squares next to the discs it flips).`,
    `${names(a).join(' or ')} opens ${plural(q, 'square')}; the loudest move opens ${Math.max(...legal.map((m) => openness(pos, m)))}. ${evalNote(v)}`);
}, 40, 32456);
await fill('quiet', async ({ board, pos }) => {
  // Early on, the greedy move (most flips) is loud and costs; the quiet one is good. Fewer discs follow.
  if (discs(pos) < 12 || discs(pos) > 26) return false;
  const legal = legalMoves(pos);
  const greedy = legal.reduce((a, b) => (flipCount(pos, b) > flipCount(pos, a) ? b : a));
  const idea = ideaMoves('quiet', pos)!;
  if (flipCount(pos, greedy) < 3 || idea.length > 2 || idea.includes(greedy)) return false;
  const v = await values(board);
  const g = v.get(squareName(greedy))!;
  if (g > bestOf(v) - 6 || !idea.every((m) => v.get(squareName(m))! >= bestOf(v) - 2)) return false;
  return add('quiet', board, {
    task: 'best-move', prompt: `${side(pos)} to move, early in the game: find a good move.`, answer: withinOf(v, 2), input: 'one', targets: 'legal',
    note: `${names(idea).join(' or ')} opens ${plural(openness(pos, idea[0]!), 'square')}; the greedy ${squareName(greedy)} flips ${flipCount(pos, greedy)} and opens ${openness(pos, greedy)}, rated ${fmt(g)} against ${fmt(bestOf(v))} for the best move. ${evalNote(v)}`,
  }, 'greedy');
}, PER_UNIT, 32456);

// Choosing a move: the S1 checklist in mixed positions. The checklist's moves must be good (within 2 of
// best) and at most half the moves accepted. Kinds come in fixed shares so every question gets practised:
// the quietest move is crossed out, a quiet corner, a loud corner that can wait, late in the game, plain.
{
  const quota: Record<string, number> = { skip: 15, corner: 8, waits: 8, late: 10, plain: 9 };
  const kinds: Record<string, number> = {};
  const why = (pos: Position, m: number) => (riskyX(pos, m) ? 'X-square' : `gives ${names(legalMovesFor(play(pos, m).cells, opponent(pos.toMove)).filter((r) => CORNERS.includes(r) && !legalMovesFor(pos.cells, opponent(pos.toMove)).includes(r))).join('/')}`);
  await fill('checklist', async ({ board, pos }) => {
    const legal = legalMoves(pos);
    if (discs(pos) < 12 || legal.length < 5) return false;
    const c = checklist(pos);
    if (c.moves.length > 2) return false;
    const quietestAll = fewest(legal, (m) => openness(pos, m));
    const loudCorner = c.rest.some((m) => CORNERS.includes(m)) && !c.corners.length;
    const kind = c.corners.length ? 'corner' : c.late ? 'late' : loudCorner ? 'waits' : quietestAll.every((m) => c.crossed.includes(m)) ? 'skip' : 'plain';
    if ((kinds[kind] ?? 0) >= quota[kind]!) return false;
    const v = await values(board);
    const lost = (m: number) => bestOf(v) - v.get(squareName(m))!;
    if (!c.moves.every((m) => lost(m) <= 2)) return false;
    const good = withinOf(v, 2);
    if (good.length * 2 > legal.length) return false;
    // Every accepted move must survive the questions: no crossed-out move the engine happens to like.
    if (c.crossed.some((m) => good.includes(squareName(m)))) return false;
    const crossed = c.crossed.length ? `Cross out ${c.crossed.map((m) => `${squareName(m)} (${why(pos, m)})`).join(', ')}. ` : 'Nothing to cross out. ';
    const pick = names(c.moves).join(' or ');
    const rest = c.corners.length
      ? c.moves.length === 1
        ? `${pick} is a corner and opens ${plural(openness(pos, c.moves[0]!), 'square')}, within two of the quietest move: take it.`
        : `${c.moves.map((m) => `${squareName(m)} (opens ${openness(pos, m)})`).join(' and ')} are corners within two of the quietest move: take one.`
      : c.late
        ? `With ${count(pos.cells).empty} empty squares, count replies: ${pick} leaves ${other(pos)} ${replies(pos, c.moves[0]!)}.`
        : `Of the rest, ${pick} is the quietest (opens ${openness(pos, c.moves[0]!)}).${loudCorner ? ` The corner ${names(c.rest.filter((m) => CORNERS.includes(m))).join('/')} opens more; it can wait.` : ''}`;
    if (!add('checklist', board, {
      task: 'best-move', prompt: `${side(pos)} to move: choose a move with the three questions.`, answer: good, input: 'one', targets: 'legal',
      note: `${crossed}${rest} ${evalNote(v)}`,
    })) return false;
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    return true;
  }, PER_UNIT, 32456);
  if (want('checklist')) console.log(`  checklist kinds: ${JSON.stringify(kinds)}`);
}

// Edges can wait: positions with a loud edge move (not a corner or C-square) that costs at least 6,
// where the quietest move inside is good. Asked first as "which of three", then as "find a good move".
const plainEdge = (sq: number) => isEdge(sq) && !CORNERS.includes(sq) && !(sq in C_CORNER);
async function edgeCase(board: string, pos: Position) {
  const legal = legalMoves(pos);
  if (discs(pos) < 14 || discs(pos) > 44 || legal.length < 5 || legal.some((m) => CORNERS.includes(m))) return null;
  const idea = ideaMoves('edges', pos)!.filter((m) => !isEdge(m));
  const loud = legal.filter((m) => plainEdge(m) && openness(pos, m) >= 3);
  if (idea.length === 0 || idea.length > 2 || loud.length === 0) return null;
  const v = await values(board);
  const lost = (m: number) => bestOf(v) - v.get(squareName(m))!;
  if (!idea.every((m) => lost(m) <= 2)) return null;
  const costly = loud.filter((m) => lost(m) >= 6);
  return costly.length ? { v, idea, costly } : null;
}
const edgeNote = (pos: Position, v: Map<string, number>, idea: number[], costly: number[]) =>
  `Edge moves that cost: ${costly.map((m) => `${squareName(m)} (opens ${openness(pos, m)})`).join(', ')}. ${names(idea).join(' or ')}, inside, opens ${openness(pos, idea[0]!)}. ${evalNote(v)}`;
await fill('edges', async ({ board, pos }) => {
  const c = await edgeCase(board, pos);
  if (!c || c.costly.length < 2 || c.idea.length !== 1) return false;
  const three = shuffle([c.idea[0]!, ...shuffle(c.costly).slice(0, 2)]);
  return add('edges', board, {
    task: 'compare-edge', prompt: `${side(pos)} to move: which is best, ${names(three.slice(0, 2)).join(', ')} or ${squareName(three[2]!)}?`,
    answer: [squareName(c.idea[0]!)], targets: names(three), input: 'one', note: edgeNote(pos, c.v, c.idea, c.costly),
  }, 'compare');
}, 12, 32456);
await fill('edges', async ({ board, pos }) => {
  const c = await edgeCase(board, pos);
  if (!c) return false;
  const good = withinOf(c.v, 2);
  if (good.length * 2 > legalMoves(pos).length) return false; // at most half the moves accepted: not a guess
  return add('edges', board, {
    task: 'best-move', prompt: `${side(pos)} to move: find a good move.`, answer: good, input: 'one', targets: 'legal', note: edgeNote(pos, c.v, c.idea, c.costly),
  });
}, PER_UNIT, 32456);

await fill('pqm', async ({ board, pos }) => {
  const legal = legalMoves(pos);
  const q = legal.filter((m) => isPerfectlyQuiet(pos, m));
  if (q.length !== 1 || legal.length < 5) return false;
  const v = await values(board);
  if (v.get(squareName(q[0]!))! < bestOf(v) - 2) return false;
  return addRule('pqm', pos, { rule: 'pqm' }, `${side(pos)} to move: find the perfectly quiet move.`, `${squareName(q[0]!)} flips one disc and gives ${other(pos)} no new move. ${evalNote(v)}`);
}, PER_UNIT, 3000);

await fill('poison', ({ pos }) => {
  if (discs(pos) < 12 || discs(pos) > 44) return false;
  const m = shuffle(legalMoves(pos)).find((sq) => answerFor(pos, { rule: 'poison', move: squareName(sq) }).squares.length === 1);
  if (m === undefined) return false;
  return addRule('poison', pos, { rule: 'poison', move: squareName(m) },
    `${side(pos)}'s ${squareName(m)} (shown faded) would be quiet, but one ${side(pos).toLowerCase()} disc makes it also flip discs next to empty squares. Click that disc.`);
});

/**
 * Wipeouts are asked as "click every move that lets them wipe you out" (like the threat check): random
 * clicking can't pass it. It needs at least one move that loses and one that survives.
 */
const survivalTest = (legal: number, ok: number) => legal >= 2 && ok >= 1 && ok < legal;
const wipeoutPrompt = (pos: Position, mine: number) =>
  `${side(pos)} has ${mine} disc${mine === 1 ? '' : 's'}. Click every move that would let ${other(pos)} wipe you out at once.`;
const wipeoutNote = (pos: Position, legal: number[], ok: number[]) =>
  `${names(legal.filter((m) => !ok.includes(m))).join(', ')} would let ${other(pos)} take every ${side(pos).toLowerCase()} disc at once; ${names(ok).join(', ')} ${ok.length === 1 ? 'is' : 'are'} safe for now.`;

await fill('wipeouts', ({ pos }) => {
  const mine = pos.toMove === BLACK ? count(pos.cells).black : count(pos.cells).white;
  if (mine > 5) return false;
  const legal = legalMoves(pos);
  const ok = answerFor(pos, { rule: 'survive' }).squares;
  if (!survivalTest(legal.length, ok.length)) return false;
  return addRule('wipeouts', pos, { rule: 'wiped' }, wipeoutPrompt(pos, mine), wipeoutNote(pos, legal, ok));
}, PER_UNIT, data.positions.length);

// Self-play rarely gets a side down to a few discs, so play extra rules-only games where one side
// evaporates (fewest flips) against a greedy opponent (most flips), with some random moves.
if (want('wipeouts')) {
  for (let g = 0; g < 200000 && have('wipeouts') < PER_UNIT; g++) {
    let pos = initialPosition();
    const target = rnd() < 0.5 ? 1 : 2;
    for (let ply = 0; ply < 24 && !isGameOver(pos); ply++) {
      if (mustPass(pos)) {
        pos = pass(pos);
        continue;
      }
      const ms = legalMoves(pos);
      const mine = pos.toMove === BLACK ? count(pos.cells).black : count(pos.cells).white;
      if (pos.toMove === target && mine <= 5 && ms.length >= 2) {
        const ok = answerFor(pos, { rule: 'survive' }).squares;
        if (survivalTest(ms.length, ok.length)) {
          addRule('wipeouts', pos, { rule: 'wiped' }, wipeoutPrompt(pos, mine), wipeoutNote(pos, ms, ok));
        }
      }
      const f = (m: number) => flipsFor(pos.cells, pos.toMove, m).length;
      const pick = rnd() < 0.3 ? ms[Math.floor(rnd() * ms.length)]!
        : pos.toMove === target ? ms.reduce((a, b) => (f(b) < f(a) ? b : a)) : ms.reduce((a, b) => (f(b) > f(a) ? b : a));
      pos = play(pos, pick);
    }
  }
  console.log(`wipeouts: ${have('wipeouts')} (with rules-only games)`);
}

await fill('opening-principles', async ({ board, pos }) => {
  const legal = legalMoves(pos);
  if (discs(pos) < 9 || discs(pos) > 20 || legal.length < 5) return false;
  // The idea: the quietest move in the middle. Every such move must be accepted, and at least a third
  // of the moves must be clearly bad, so the principles matter.
  const idea = ideaMoves('opening-principles', pos)!;
  if (idea.length > 2) return false;
  const v = await values(board);
  if (!idea.every((m) => v.get(squareName(m))! >= bestOf(v) - 2)) return false;
  if ([...v.values()].filter((x) => x <= bestOf(v) - 6).length < legal.length / 3) return false;
  const q = openness(pos, idea[0]!);
  return add('opening-principles', board, {
    task: 'best-move', prompt: `${side(pos)} to move in the opening: find a good move.`, answer: withinOf(v, 2), input: 'one', targets: 'legal',
    note: `${names(idea).join(' or ')}: quiet (opens ${q} square${q === 1 ? '' : 's'}) and in the middle. ${evalNote(v)}`,
  });
}, PER_UNIT, 32456);

// Regions: first see them (click every move into an odd region), then use parity as the tie-break on the
// checklist's third question: the moves leaving the fewest replies tie (none crossed out by the checklist),
// the odd-region ones are good, and every even-region one loses at least 4 with perfect play.
await fill('regions', ({ pos }) => {
  const empty = count(pos.cells).empty;
  if (have('regions') >= 20 || empty < 6 || empty > 14 || regions(pos.cells).length < 2) return false;
  const legal = legalMoves(pos);
  const odd = answerFor(pos, { rule: 'odd-regions' }).squares;
  if (legal.length < 3 || odd.length === 0 || odd.length === legal.length) return false;
  const desc = regions(pos.cells).map((r) => `${names(r).join(' ')} (${r.length})`).join('; ');
  return addRule('regions', pos, { rule: 'odd-regions' }, `${side(pos)} to move: click every move into an odd region.`, `Regions: ${desc}.`);
}, 20, data.positions.length);
await fill('regions', async ({ board, pos }) => {
  const empty = count(pos.cells).empty;
  if (empty < 5 || empty > 14) return false;
  const rs = regions(pos.cells);
  const size = (m: number) => rs.find((r) => r.includes(m))!.length;
  const legal = legalMoves(pos);
  const tie = fewest(legal, (m) => replies(pos, m));
  const odd = tie.filter((m) => size(m) % 2 === 1);
  const even = tie.filter((m) => size(m) % 2 === 0);
  if (legal.length < 3 || odd.length === 0 || even.length === 0 || tie.some((m) => checklist(pos).crossed.includes(m))) return false;
  const v = await values(board);
  const lost = (m: number) => bestOf(v) - v.get(squareName(m))!;
  if (!odd.every((m) => lost(m) <= 2) || !even.every((m) => lost(m) >= 4)) return false;
  if (withinOf(v, 2).length * 2 > legal.length) return false; // at most half the moves accepted: not a guess
  const n = replies(pos, tie[0]!);
  const into = (ms: number[]) => ms.map((m) => `${squareName(m)} (region of ${size(m)})`).join(', ');
  return add('regions', board, {
    task: 'best-move', prompt: `${side(pos)} to move: find a good move.`, answer: withinOf(v, 2), input: 'one', targets: 'legal',
    note: `${names(tie).join(', ')} each leave ${other(pos)} ${n} ${n === 1 ? 'reply' : 'replies'}, so the regions decide: odd ${into(odd)}, even ${into(even)}. Perfect play: ${evalNote(v, 8).slice(8)}`,
  }, 'tie');
}, PER_UNIT, data.positions.length);

await fill('counting', async ({ board, pos }) => {
  const empty = count(pos.cells).empty;
  if (empty < 2 || empty > 4 || legalMoves(pos).length < 2) return false;
  const v = await values(board);
  const best = bestOf(v);
  if (best % 2 !== 0) throw new Error(`odd final margin ${best} for ${board}`);
  const label = (diff: number) => {
    const mover = (64 + diff) / 2;
    return pos.toMove === BLACK ? scoreLabel(mover, 64 - mover) : scoreLabel(64 - mover, mover);
  };
  const right = label(best);
  const choices = shuffle([right, ...shuffle([best + 2, best - 2, best + 4, best - 4, -best].filter((d) => d !== best && Math.abs(d) <= 64).map(label).filter((l, i, a) => l !== right && a.indexOf(l) === i)).slice(0, 3)]);
  return add('counting', board, {
    task: 'count', prompt: `${side(pos)} to move with ${empty} empty squares. With perfect play from both sides, what's the result?`,
    answer: [right], choices, input: 'choice', note: `Best is ${[...v].filter(([, x]) => x === best).map(([m]) => m).join(' or ')}. ${evalNote(v)}`,
  });
}, PER_UNIT, data.positions.length);

engine.stop();

// Plain positions for the warm-up and endgame blocks when the book bank isn't there.
const byDiscs = (lo: number, hi: number, n: number) => all.filter(({ pos }) => discs(pos) >= lo && discs(pos) <= hi).slice(0, n).map((c) => c.board);
let boards = [...byDiscs(10, 44, 300), ...byDiscs(50, 60, 200)];
if (ONLY) {
  const old = JSON.parse(readFileSync(OUT, 'utf8')) as { items: Item[]; boards: string[] };
  items.unshift(...old.items.filter((i) => !want(i.unit)));
  boards = old.boards;
}

writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString().slice(0, 10), positions: data.positions.length, items, boards }, null, 0));
console.log(`wrote ${OUT}: ${items.length} items, ${boards.length} boards`);
