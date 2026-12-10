// Which edge-drill questions hold on real boards? Every pair of choices on the 100 commonest edges (an edge move vs
// leaving the edge, or two edge moves) is scored on the training positions (2015–2021, level 10) and on held-out
// ones (2022–2025, level 16). Selection rules are chosen on training and judged on held-out.
// Usage: npx tsx scripts/lessons/drillpick.ts
// EXPORT=src/core/edge-drill-key.ts writes the drill's answer key: the questions whose training record is clear
// (75%+ one way, 30+ cases), each with that record, "leaving the edge" meaning the quietest move off it (LEAVE=quiet
// is the export's default). It is checked on the held-out positions as it's written.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { count, legalMoves } from '../../src/core/board.ts';
import { EDGE_VALUES } from '../../src/core/edge-values.ts';
import { DRILL_EDGES, edgeDrillItems, playEdge } from '../../src/core/edgedrill.ts';
import { EDGES, edgeString, edgeValue } from '../../src/core/edges.ts';
import { openness } from '../../src/core/features.ts';
import { fromEngineBoard, parseSquare, squareName } from '../../src/core/notation.ts';
import { D } from './wthor.ts';

export function load(re: RegExp, withCache: boolean) {
  const values = new Map<string, Record<string, number>>();
  for (const f of readdirSync(D).filter((f) => re.test(f)))
    for (const line of readFileSync(path.join(D, f), 'utf8').split('\n')) {
      if (!line.trim()) continue;
      const r = JSON.parse(line);
      if (r.b) values.set(r.b, r.v); else for (const [b, v] of Object.entries(r.v as Record<string, Record<string, number>>)) values.set(b, v);
    }
  const cache = path.join(D, 'analysis-cache.json');
  if (withCache && existsSync(cache)) for (const [b, v] of Object.entries(JSON.parse(readFileSync(cache, 'utf8')) as Record<string, Record<string, number>>)) values.set(b, v);
  return values;
}

/** A candidate question: two choices on one edge; square null = leave the edge. a is the one the values favour. */
export type Cand = { key: string; before: string; a: number | null; b: number | null; va: number; vb: number };
export function candidates(): Cand[] {
  const out: Cand[] = [];
  for (const { edge: before } of [...EDGE_VALUES.patterns].sort((x, y) => y.seen - x.seen).slice(0, DRILL_EDGES)) {
    const v0 = edgeValue(before)!;
    const opts: { sq: number | null; v: number }[] = [{ sq: null, v: 0 }];
    for (let i = 1; i <= 6; i++) if (before[i] === '-') { const v = edgeValue(playEdge(before, i)); if (v !== null) opts.push({ sq: i, v: Math.round((v - v0) * 10) / 10 }); }
    const palindrome = [...before].reverse().join('') === before;
    const seenPairs = new Set<string>();
    for (let i = 0; i < opts.length; i++) for (let j = i + 1; j < opts.length; j++) {
      const [a, b] = opts[i]!.v >= opts[j]!.v ? [opts[i]!, opts[j]!] : [opts[j]!, opts[i]!];
      // A symmetric edge asks the same question about a square and its mirror: keep one.
      const pair = (x: number | null, y: number | null) => [x ?? -1, y ?? -1].sort().join(',');
      const m = (x: number | null) => (x === null ? null : 7 - x);
      if (palindrome && seenPairs.has(pair(m(a.sq), m(b.sq)))) continue;
      seenPairs.add(pair(a.sq, b.sq));
      out.push({ key: `${before}>${a.sq ?? '-'}|${b.sq ?? '-'}`, before, a: a.sq, b: b.sq, va: a.v, vb: b.v });
    }
  }
  return out;
}

/**
 * Engine margins of choice a over choice b, for every match of each candidate. "Leave the edge" is the best move off
 * it (leave 'best'), or the quietest move off it, ties averaged (leave 'quiet': what S1 teaches a learner to find).
 */
export function score(values: Map<string, Record<string, number>>, cands: Cand[], leave: 'best' | 'quiet' = (process.env.LEAVE as 'quiet') ?? 'best') {
  const by = new Map<string, Cand[]>();
  for (const c of cands) by.set(c.before, [...(by.get(c.before) ?? []), c]);
  const diffs = new Map<string, number[]>(cands.map((c) => [c.key, []]));
  for (const [b, v] of values) {
    const pos = fromEngineBoard(b);
    const e = count(pos.cells).empty;
    if (e < 15 || e > 44) continue;
    const legal = legalMoves(pos).map(squareName);
    if (legal.length < 2 || !legal.every((m) => v[m] !== undefined)) continue;
    for (const edge of EDGES) for (const line of [edge.line, [...edge.line].reverse()]) {
      const cs = by.get(edgeString(pos.cells, line, pos.toMove));
      if (!cs) continue;
      const names = line.map(squareName);
      const off = legal.filter((m) => !names.includes(m));
      let elsewhere: number | undefined;
      if (off.length && leave === 'best') elsewhere = Math.max(...off.map((m) => v[m]!));
      else if (off.length) {
        const op = off.map((m) => openness(pos, parseSquare(m))), min = Math.min(...op);
        const qv = off.filter((_, i) => op[i] === min).map((m) => v[m]!);
        elsewhere = qv.reduce((a, x) => a + x, 0) / qv.length;
      }
      const val = (sq: number | null) => (sq !== null ? v[names[sq]!] : elsewhere);
      for (const c of cs) { const a = val(c.a), o = val(c.b); if (a !== undefined && o !== undefined) diffs.get(c.key)!.push(a - o); }
    }
  }
  return diffs;
}

if (import.meta.url === `file://${process.argv[1]}` && process.env.EXPORT) {
  const cands = candidates();
  const train = score(load(/^train-.+\.jsonl$/, false), cands, 'quiet');
  const held = score(load(/^(test|rated)-.+\.jsonl$/, true), cands, 'quiet');
  type Q = { before: string; choices: [number | null, number | null]; better: 0 | 1; n: number; share: number; margin: number };
  const qs: Q[] = [];
  let heldRight = 0, heldN = 0, against = 0, dropped = 0;
  for (const c of cands) {
    const ds = train.get(c.key)!;
    if (ds.length < 30) continue;
    const right = ds.filter((d) => d > 0).length / ds.length, wrong = ds.filter((d) => d < 0).length / ds.length;
    if (right < 0.75 && wrong < 0.75) continue;
    // Choices in the order of the drill's ids: an edge move before leaving; otherwise the higher-valued first.
    const choices: [number | null, number | null] = c.a === null ? [c.b, null] : [c.a, c.b];
    const aWins = right >= 0.75; // c.a, the values' choice, usually better
    // The record has to hold in the later games too, where there are enough of them: a clear record in one period
    // that the next contradicts isn't an answer to teach.
    const h = held.get(c.key)!, hr = h.filter((d) => (aWins ? d > 0 : d < 0)).length;
    if (h.length >= 30 && hr / h.length < 0.65) { dropped++; continue; }
    const betterSq = aWins ? c.a : c.b;
    const mean = ds.reduce((x, d) => x + d, 0) / ds.length;
    qs.push({ before: c.before, choices, better: choices[0] === betterSq ? 0 : 1, n: ds.length, share: Math.round(100 * Math.max(right, wrong)) / 100, margin: Math.round(Math.abs(mean) * 10) / 10 });
    heldRight += hr;
    heldN += h.length;
    if (aWins !== (c.va > c.vb || (c.va === c.vb && c.a !== null))) against++;
  }
  console.log(`dropped as contradicted by 2022–2025 (under 65% of 30+ cases): ${dropped}`);
  console.log(`held-out: the record's answer right in ${Math.round((100 * heldRight) / heldN)}% of ${heldN} cases; questions where the record goes against the values: ${against}`);
  // Commonest decisions first, except that two "leave the edge" answers in a row are followed by the commonest
  // question of another kind, so the drill doesn't teach "always leave it".
  const leaveWins = (q: Q) => q.choices[1] === null && q.better === 1;
  const left = [...qs].sort((a, b) => b.n - a.n);
  const ordered: Q[] = [];
  while (left.length) {
    const run = ordered.length >= 2 && ordered.slice(-2).every(leaveWins);
    const i = run ? Math.max(0, left.findIndex((q) => !leaveWins(q))) : 0;
    ordered.push(left.splice(i, 1)[0]!);
  }
  console.log(`kinds: leave wins ${qs.filter(leaveWins).length}, edge move beats leaving ${qs.filter((q) => q.choices[1] === null && q.better === 0).length}, two edge moves ${qs.filter((q) => q.choices[1] !== null).length}`);
  const about = `Edge decisions whose record in 117,972 tournament middlegame positions (WTHOR 2015–2021, engine level 10) is clear: one choice better in 75%+ of 30+ cases, and not contradicted in 2022–2025 games (level 16; better in 65%+ where 30+ cases; ${dropped} dropped). On those ${heldN} cases the record's answer was right ${Math.round((100 * heldRight) / heldN)}% of the time. choices: squares along the edge, null for the quietest move off it (fewest open squares next to the discs it flips; ties averaged); better: index of the usually better one; n: cases; share: how often it was better; margin: mean discs it gained.`;
  writeFileSync(process.env.EXPORT, `// Generated by scripts/lessons/drillpick.ts (EXPORT=…): do not edit.\nexport const EDGE_DRILL_KEY: {\n  about: string;\n  questions: { before: string; choices: [number | null, number | null]; better: 0 | 1; n: number; share: number; margin: number }[];\n} = {\n  about: ${JSON.stringify(about)},\n  questions: [\n${ordered.map((q) => `    ${JSON.stringify(q)},`).join('\n')}\n  ],\n};\n`);
  console.log(`${ordered.length} questions → ${process.env.EXPORT}`);
  process.exit(0);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cands = candidates();
  const train = score(load(/^train-.+\.jsonl$/, false), cands);
  const held = score(load(/^(test|rated)-.+\.jsonl$/, true), cands);
  const stat = (ds: number[]) => ({ n: ds.length, right: ds.filter((d) => d > 0).length / Math.max(1, ds.length), mean: ds.reduce((s, d) => s + d, 0) / Math.max(1, ds.length) });
  const pct = (x: number) => `${Math.round(100 * x)}%`;
  const current = new Set(edgeDrillItems().map((it) => { const best = it.options[it.answer]!, other = it.options[1 - it.answer]!; return it.id; }));
  console.log(`${cands.length} candidate pairs on the ${DRILL_EDGES} commonest edges.`);
  // Selection rules, each judged on held-out positions (questions weighted equally, and by matches).
  const report = (name: string, chosen: Cand[], answer: (c: Cand) => 1 | -1) => {
    const rows = chosen.map((c) => { const s = stat(held.get(c.key)!.map((d) => d * answer(c))); return s; }).filter((s) => s.n >= 20);
    const all = chosen.flatMap((c) => held.get(c.key)!.map((d) => d * answer(c)));
    const sa = stat(all);
    console.log(`${name.padEnd(58)} ${String(chosen.length).padStart(4)} questions (${rows.length} with 20+ held-out matches): right ${pct(sa.right)} of matches; per question median ${pct(rows.map((r) => r.right).sort((a, b) => a - b)[Math.floor(rows.length / 2)] ?? 0)}, under 50%: ${rows.filter((r) => r.right < 0.5).length}, under 65%: ${rows.filter((r) => r.right < 0.65).length}`);
  };
  const byValue = () => 1 as const;
  const pairKey = (it: { id: string }) => it.id.slice(5);
  const cur = cands.filter((c) => [...current].some((id) => { const [bef, rest] = id.slice(5).split('>'); const [x, y] = rest!.split('|'); return bef === c.before && new Set([x, y]).size === 2 && [`${x}|${y}`, `${y}|${x}`].includes(`${c.a ?? '-'}|${c.b ?? '-'}`); }));
  report('Current drill (value gap ≥ 2, two per edge)', cur, byValue);
  report('All pairs with value gap ≥ 2', cands.filter((c) => c.va - c.vb >= 2), byValue);
  report('All pairs with value gap ≥ 4', cands.filter((c) => c.va - c.vb >= 4), byValue);
  report('All pairs with value gap ≥ 6', cands.filter((c) => c.va - c.vb >= 6), byValue);
  const tr = (c: Cand) => stat(train.get(c.key)!);
  for (const [thr, minN] of [[0.7, 30], [0.75, 30], [0.8, 30], [0.85, 30]] as const) {
    // Answer = what training positions say; kept when they say it clearly.
    const keep = cands.filter((c) => { const s = tr(c); return s.n >= minN && (s.right >= thr || s.right <= 1 - thr - 0.05); });
    report(`Training record ≥ ${pct(thr)} either way (n ≥ ${minN})`, keep, (c) => (tr(c).right >= 0.5 ? 1 : -1));
    const agree = keep.filter((c) => tr(c).right >= 0.5);
    report(`  … and the values agree`, agree, byValue);
  }
  console.log(`\nTraining matches per candidate: median ${[...train.values()].map((d) => d.length).sort((a, b) => a - b)[Math.floor(cands.length / 2)]}; held-out median ${[...held.values()].map((d) => d.length).sort((a, b) => a - b)[Math.floor(cands.length / 2)]}`);
  // How often the training record disagrees with the values' direction, by gap.
  for (const [lo, hi] of [[0, 2], [2, 4], [4, 8], [8, 99]] as const) {
    const cs = cands.filter((c) => c.va - c.vb >= lo && c.va - c.vb < hi && tr(c).n >= 30);
    console.log(`value gap ${lo}–${hi}: ${cs.length} candidates with 30+ training matches; values' choice right in training ${pct(stat(cs.flatMap((c) => train.get(c.key)!)).right)}, held-out ${pct(stat(cs.flatMap((c) => held.get(c.key)!)).right)}`);
  }
  void pairKey;
}
