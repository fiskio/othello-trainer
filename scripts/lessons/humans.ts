// Where do human players lose discs, by rating? Replays WTHOR tournament games, joins players to their
// WOF rating, and scores every move with the engine (level 16; exact with ≤16 empty). Each move counts
// for its player's rating band. Data: data/wthor/ (WTH_<year>.wtb, WTHOR.JOU from ffothello.org;
// joueurs.txt from worldothello.org).
// Usage: npx tsx scripts/lessons/humans.ts [games per band=50] [years=2022,2023,2024,2025]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { EMPTY, count, initialPosition, isLegal, legalMoves, pass, play, type Position } from '../../src/core/board.ts';
import { openness, regions } from '../../src/core/features.ts';
import { givesNewCorner, isEdge, riskyX } from '../../src/core/ideas.ts';
import { squareName, toEngineBoard } from '../../src/core/notation.ts';
import { CORNERS } from '../../src/core/tactics.ts';
import { Engine } from '../../src/server/engine.ts';
import { BANDS, D, label, loadGames } from './wthor.ts';

const [PER = '50', YEARS = '2022,2023,2024,2025'] = process.argv.slice(2);
const { games, available, rnd } = loadGames(Number(PER), YEARS.split(','));
console.error(`games per band available: ${available.map((n, b) => `${label(b)} ${n}`).join(', ')}; analysing ${games.length}`);

const C_CORNER: Record<number, number> = { 1: 0, 8: 0, 6: 7, 15: 7, 48: 56, 57: 56, 55: 63, 62: 63 };
const kind = (p: Position, m: number) =>
  CORNERS.includes(m) ? 'corner' : riskyX(p, m) ? 'X-square (corner empty)' : m in C_CORNER && p.cells[C_CORNER[m]!] === EMPTY ? 'C-square (corner empty)' : isEdge(m) ? 'other edge' : 'inside';
const KINDS = ['inside', 'other edge', 'C-square (corner empty)', 'X-square (corner empty)', 'corner'];
const PH = ['opening (≤26 discs)', 'midgame', 'last 14 empties'];
const phase = (p: Position) => (count(p.cells).empty <= 14 ? 2 : 64 - count(p.cells).empty <= 26 ? 0 : 1);
const EMPTIES = [[1, 6], [7, 10], [11, 14], [15, 20]] as const;

// Engine values are cached, so a rerun with more games only analyses the new ones.
const CACHE = path.join(D, 'analysis-cache.json');
const cache: Record<string, Record<string, number>> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
type Mv = { loss: number; ph: number; kind: string; gave: boolean; loud: boolean; even: boolean; ei: number };
const played: { band: number; mvs: Mv[] }[] = [];
const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: 8 });
const t0 = Date.now();
for (const [gi, g] of games.entries()) {
  let p = initialPosition();
  const mvs: Mv[] = [];
  for (const m of g.moves) {
    if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
    const legal = legalMoves(p);
    if (legal.length > 1) {
      const e = count(p.cells).empty;
      const key = toEngineBoard(p);
      if (!cache[key]) {
        const a = await engine.analyze(key, e <= 16 ? 60 : 16);
        cache[key] = Object.fromEntries(a.moves.map((x) => [x.move, x.value]));
      }
      const v = cache[key]!;
      const best = Math.max(...Object.values(v));
      const odd = new Set(regions(p.cells).filter((r) => r.length % 2 === 1).flat());
      mvs.push({
        loss: Math.max(0, best - (v[squareName(m)] ?? best)),
        ph: phase(p),
        kind: kind(p, m),
        gave: givesNewCorner(p, m),
        loud: e > 14 && openness(p, m) >= Math.min(...legal.map((x) => openness(p, x))) + 3,
        even: e <= 14 && !odd.has(m) && legal.some((x) => odd.has(x)),
        ei: EMPTIES.findIndex(([lo, hi]) => e >= lo && e <= hi),
      });
    }
    p = play(p, m);
  }
  played.push({ band: g.band, mvs });
  if (gi % 10 === 9) {
    writeFileSync(CACHE, JSON.stringify(cache));
    console.error(`${gi + 1} games, ${Math.round((Date.now() - t0) / 1000)} s`);
  }
}
writeFileSync(CACHE, JSON.stringify(cache));
engine.stop();

// Metrics over a set of games; each is shown with a 90% bootstrap interval (games resampled within a band).
type G = (typeof played)[number];
const moves = (gs: G[], f: (m: Mv) => boolean = () => true) => gs.flatMap((g) => g.mvs.filter(f));
const mean = (ms: Mv[]) => (ms.length ? ms.reduce((s, m) => s + m.loss, 0) / ms.length : NaN);
const total = (ms: Mv[]) => ms.reduce((s, m) => s + m.loss, 0);
const shareOf = (gs: G[], f: (m: Mv) => boolean) => (100 * total(moves(gs, f))) / Math.max(1, total(moves(gs)));
type Metric = [string, (gs: G[]) => number, number?];
const SECTIONS: [string, Metric[]][] = [
  ['Discs lost per move (engine)', [
    ['all moves', (gs) => mean(moves(gs))],
    ...PH.map((ph, i): Metric => [ph, (gs) => mean(moves(gs, (m) => m.ph === i))]),
    ['% of moves losing 4+', (gs) => (100 * moves(gs, (m) => m.loss >= 4).length) / moves(gs).length, 0],
  ]],
  ['Discs lost per game, per player, by phase', PH.map((ph, i): Metric => [ph, (gs) => total(moves(gs, (m) => m.ph === i)) / gs.length / 2, 1])],
  ['% of all discs lost, by the square played', KINDS.map((k): Metric => [k, (gs) => shareOf(gs, (m) => m.kind === k), 0])],
  ['Discs lost per move, by the square played', KINDS.map((k): Metric => [k, (gs) => mean(moves(gs, (m) => m.kind === k))])],
  ['% of moves, by the square played', KINDS.map((k): Metric => [k, (gs) => (100 * moves(gs, (m) => m.kind === k).length) / moves(gs).length, 0])],
  ['% of all discs lost, by flag', [
    ['gave a new corner', (gs) => shareOf(gs, (m) => m.gave), 0],
    ['loud: openness ≥ quietest + 3', (gs) => shareOf(gs, (m) => m.loud), 0],
    ['even region when an odd one was legal', (gs) => shareOf(gs, (m) => m.even), 0],
  ]],
  ['Discs lost per move, by flag', [
    ['gave a new corner', (gs) => mean(moves(gs, (m) => m.gave))],
    ['loud: openness ≥ quietest + 3', (gs) => mean(moves(gs, (m) => m.loud))],
    ['even region when an odd one was legal', (gs) => mean(moves(gs, (m) => m.even))],
  ]],
  ['Endgame: discs lost per move by empty squares (how far each band plays perfectly)',
    EMPTIES.map(([lo, hi], i): Metric => [`${lo}–${hi} empty`, (gs) => mean(moves(gs, (m) => m.ei === i))])],
];
const byBand = BANDS.map((_, b) => played.filter((g) => g.band === b));
const boot = byBand.map((gs) => Array.from({ length: 300 }, () => gs.map(() => gs[Math.floor(rnd() * gs.length)]!)));
const q = (xs: number[], f: number) => { const s = xs.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b); return s[Math.floor(f * (s.length - 1))]; };
const fmt = (x: number | undefined, d: number) => (x === undefined || Number.isNaN(x) ? '-' : x.toFixed(d));
const W = 19;
console.log(`WTHOR ${YEARS}: games where both players share a WOF rating band; every move of both players.`);
console.log('Each cell: value (90% interval, games resampled).');
console.log('games'.padEnd(40) + byBand.map((gs, b) => `${label(b)}: ${gs.length}`.padStart(W)).join(''));
for (const [title, metrics] of SECTIONS) {
  console.log(`\n${title}`);
  for (const [name, f, d = 2] of metrics)
    console.log(name.padEnd(40) + byBand.map((gs, b) => {
      if (!gs.length) return '-'.padStart(W);
      const xs = boot[b]!.map(f);
      return `${fmt(f(gs), d)} (${fmt(q(xs, 0.05), d)}–${fmt(q(xs, 0.95), d)})`.padStart(W);
    }).join(''));
}
process.exit(0);
