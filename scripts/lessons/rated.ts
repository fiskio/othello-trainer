// Labels every position of rated WTHOR games for the WOF scale: each position with a choice of moves, every legal
// move valued (level 16; exact with 16 or fewer empties, as humans.ts). One JSON line per game:
// {"key": "year:index", "v": {board: {move: value}}}. Boards already valued at level 16 (analysis-cache.json,
// test-*.jsonl) are reused. Games come in a fixed shuffled order of all 2022–2025 games with a rated player, so a
// longer run extends a shorter one; a restarted shard skips the games already in its file.
// Usage: SHARD=0/5 THREADS=2 npx tsx scripts/lessons/rated.ts <games> >> data/wthor/rated-0.jsonl
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { count, initialPosition, isLegal, legalMoves, pass, play } from '../../src/core/board.ts';
import { toEngineBoard } from '../../src/core/notation.ts';
import { Engine } from '../../src/server/engine.ts';
import { D, loadGames, ratedGames, type RatedGame } from './wthor.ts';

export const RATED_YEARS = ['2022', '2023', '2024', '2025'];
const lcg = (s: number) => () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

/**
 * All rated games of 2022–2025 in the order the labelling takes them: first the games earlier studies valued (the
 * 250 same-band sample games of humans.ts, then label.ts's first 400 test games); then 11 games each of 25 players
 * per rating band who played at least 11, so individual players can be checked (scale.ts); then the rest shuffled.
 */
export function ratedOrder() {
  const all = ratedGames(RATED_YEARS);
  const byMoves = new Map(all.map((g) => [g.moves.join(','), g]));
  // label.ts's test order: every game of these years, shuffled with seed 23.
  const every: number[][] = [];
  for (const y of RATED_YEARS) {
    const f = readFileSync(path.join(D, `WTH_${y}.wtb`));
    for (let i = 0; i < f.readUInt32LE(4); i++) every.push([...f.subarray(16 + 68 * i + 8, 16 + 68 * i + 68)].filter((x) => x > 0).map((x) => (Math.floor(x / 10) - 1) * 8 + (x % 10) - 1));
  }
  const r23 = lcg(23);
  for (let i = every.length - 1; i > 0; i--) { const j = Math.floor(r23() * (i + 1)); [every[i], every[j]] = [every[j]!, every[i]!]; }
  const first = [...loadGames(50, RATED_YEARS).games.map((g) => g.moves), ...every.slice(0, 400)]
    .map((m) => byMoves.get(m.join(','))).filter((g) => g !== undefined);
  const head = [...new Set(first)];
  const taken = new Set(head);
  const rest = all.filter((g) => !taken.has(g));
  const r41 = lcg(41);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r41() * (i + 1)); [rest[i], rest[j]] = [rest[j]!, rest[i]!]; }
  // Players with 11+ rated games, 25 per band at random; their games already labelled count towards the 11.
  const games = new Map<string, RatedGame[]>(), rating = new Map<string, number>();
  for (const g of [...head, ...rest]) g.players.forEach((p, s) => { if (g.ratings[s] === null) return; games.set(p, [...(games.get(p) ?? []), g]); rating.set(p, g.ratings[s]!); });
  const r7 = lcg(7);
  const perBand = [[0, 1200], [1200, 1500], [1500, 1800], [1800, 2100], [2100, 9999]].map(([lo, hi]) => {
    const ps = [...games.keys()].filter((p) => games.get(p)!.length >= 11 && rating.get(p)! >= lo! && rating.get(p)! < hi!).sort();
    for (let i = ps.length - 1; i > 0; i--) { const j = Math.floor(r7() * (i + 1)); [ps[i], ps[j]] = [ps[j]!, ps[i]!]; }
    return ps.slice(0, 25);
  });
  // Players taken in turn from each band, so any part of the run is balanced across ratings.
  const targeted: RatedGame[] = [];
  for (let k = 0; k < 25; k++) for (const ps of perBand) {
    const p = ps[k];
    if (!p) continue;
    const gs = games.get(p)!;
    for (const g of [...gs.filter((g) => taken.has(g)), ...gs.filter((g) => !taken.has(g))].slice(0, 11)) if (!taken.has(g)) { taken.add(g); targeted.push(g); }
  }
  return [...head, ...targeted, ...rest.filter((g) => !taken.has(g))];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [GAMES = '2000'] = process.argv.slice(2);
  const [SI, SN] = (process.env.SHARD ?? '0/1').split('/').map(Number) as [number, number];
  const known = new Map<string, Record<string, number>>();
  const cache = path.join(D, 'analysis-cache.json');
  if (existsSync(cache)) for (const [b, v] of Object.entries(JSON.parse(readFileSync(cache, 'utf8')) as Record<string, Record<string, number>>)) known.set(b, v);
  for (const f of readdirSync(D).filter((f) => /^test-.+\.jsonl$/.test(f)))
    for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) { const r = JSON.parse(line); known.set(r.b, r.v); }
  const done = new Set<string>();
  // Games any shard has finished: a restart with a different order or shard count doesn't redo them.
  for (const f of readdirSync(D).filter((f) => /^rated-\d+\.jsonl$/.test(f)))
    for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) if (line.trim()) try { done.add(JSON.parse(line).key); } catch { /* a line cut short by a stop */ }
  const games = ratedOrder().slice(0, Number(GAMES)).filter((g) => !done.has(g.key)).filter((_, i) => i % SN === SI);
  const engine = new Engine({ binDir: path.resolve('engine/egaroucid/bin'), threads: Number(process.env.THREADS ?? 2) });
  const t0 = Date.now();
  let fresh = 0;
  for (const [gi, g] of games.entries()) {
    let p = initialPosition();
    const v: Record<string, Record<string, number>> = {};
    for (const m of g.moves) {
      if (!isLegal(p, m)) { p = pass(p); if (!isLegal(p, m)) break; }
      if (legalMoves(p).length > 1) {
        const b = toEngineBoard(p);
        if (!known.has(b)) {
          const e = count(p.cells).empty;
          const a = await engine.analyze(b, e <= 16 ? 60 : 16);
          known.set(b, Object.fromEntries(a.moves.map((x) => [x.move, x.value])));
          fresh++;
        }
        v[b] = known.get(b)!;
      }
      p = play(p, m);
    }
    console.log(JSON.stringify({ key: g.key, v }));
    if (gi % 20 === 19) console.error(`shard ${SI}: ${gi + 1}/${games.length} games, ${fresh} new positions, ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  engine.stop();
  process.exit(0);
}
