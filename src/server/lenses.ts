import { LENSES, lensById } from '../core/lenses.ts';
import type { Progress } from './progress.ts';
import type { Lens, LensPosition } from './session.ts';

/**
 * Lens practice (docs/plans/11-shaping.md, B4 and B5): the lenses open one at a time, most valuable at your level
 * first, each once the Foundations unit it builds on is mastered, skipping any not worth practising at your level. Practice mixes the open lenses' deciding positions and
 * decoys, unlabelled. A lens is mastered when you find its move where it decides, and avoid it on decoys, as often as
 * players a band above you do.
 */
export const LENS_PER_SESSION = 10;
/** A lens is admitted at a level if getting its deciding positions right is worth this many discs a move there. */
export const ADMIT = 0.03;
/** Mastery reads your last answers of each kind. */
export const LENS_WINDOW = 20;
const BAND_FLOORS = [0, 1200, 1500, 1800, 2100];

/** The band (0: <1200 … 4: 2100+) of a WOF level. */
export const bandOf = (level: number) => BAND_FLOORS.filter((f) => level >= f).length - 1;

/** A lens position as served: `labelled` for a themed set's position (the idea named), unlabelled otherwise. */
export interface LensItem extends LensPosition { lens: string; labelled: boolean }
type Answer = { lens: string; kind: 'decides' | 'decoy'; ok: boolean; labelled?: boolean };
export interface LensProgress {
  id: string;
  title: string;
  found: { right: number; of: number };
  avoided: { right: number; of: number };
  /** The next band's rates: what mastery asks for. */
  target: { find: number; avoid: number };
  mastered: boolean;
}

export function lensProgress(lens: Lens, answers: Answer[], level: number): LensProgress {
  // Only unlabelled answers show recognition: a named idea gives it away.
  const mine = answers.filter((a) => a.lens === lens.id && !a.labelled);
  const last = (kind: 'decides' | 'decoy') => mine.filter((a) => a.kind === kind).slice(-LENS_WINDOW);
  const d = last('decides'), x = last('decoy');
  const next = Math.min(4, bandOf(level) + 1);
  const target = { find: lens.find[next] ?? 0.9, avoid: lens.reject[next] ?? 0.9 };
  const rate = (xs: { ok: boolean }[]) => xs.filter((a) => a.ok).length / Math.max(1, xs.length);
  return {
    id: lens.id, title: lensById(lens.id)?.title ?? lens.id,
    found: { right: d.filter((a) => a.ok).length, of: d.length },
    avoided: { right: x.filter((a) => a.ok).length, of: x.length },
    target,
    mastered: d.length >= LENS_WINDOW && x.length >= LENS_WINDOW && rate(d) >= target.find && rate(x) >= target.avoid,
  };
}

/**
 * The order lenses open in at `level`: the ones worth practising there, most valuable first (the discs a move that
 * recognising their positions saves at your band), ties in the books' order. Below 1200, mobility is worth 0.89 discs a
 * move and the corner lenses 0.08–0.10: in the books' order the three corner lenses, worth about a tenth of mobility
 * each, would have to be mastered first, five or six weeks at a session a day.
 */
export function lensOrder(lenses: Lens[], level: number): Lens[] {
  const byId = new Map(lenses.map((l) => [l.id, l]));
  const band = bandOf(level);
  const worth = (l: Lens) => l.worth[band] ?? 0;
  return LENSES.map((d) => byId.get(d.id)).filter((l): l is Lens => !!l && worth(l) >= ADMIT && l.positions.length > 0)
    .map((l, i) => ({ l, i })).sort((a, b) => worth(b.l) - worth(a.l) || a.i - b.i).map(({ l }) => l);
}

/**
 * The open lenses, oldest first, after opening the first one, or the next one once the newest is mastered: the next
 * in `lensOrder`. It waits until the Foundations units it builds on are passed (`units`: mastered or done;
 * `foundations`: all of them; without `units`, no waiting), rather than letting a less valuable lens go first.
 * Returns the lens opened now, if any, for its lesson.
 */
export function openLenses(lenses: Lens[], progress: Progress, level: number, now = new Date(), units?: { passed: Set<string>; foundations: boolean }): { open: string[]; opened: string | null } {
  const byId = new Map(lenses.map((l) => [l.id, l]));
  const admitted = lensOrder(lenses, level);
  const open = progress.openedLenses().map((o) => o.id).filter((id) => byId.has(id));
  const newest = open.at(-1);
  const answers = progress.lensAnswers();
  const ready = newest === undefined || lensProgress(byId.get(newest)!, answers, level).mastered;
  const next = ready ? admitted.find((l) => !open.includes(l.id)) : undefined;
  const after = next && lensById(next.id)?.after;
  if (!next || (units && !(after ? after.every((u) => units.passed.has(u)) : units.foundations))) return { open, opened: null };
  // The comparison (R7.3, B13): lenses alternate between B's way and themed sets as they open, so the arms' starts
  // are staggered, as in doc 09's one-learner design.
  progress.openLens(next.id, now, open.length % 2 === 0 ? 'mixed' : 'themed');
  return { open: [...open, next.id], opened: next.id };
}

/**
 * Today's lens positions: half from the newest lens, the rest from the older ones, those furthest below their target
 * first. Within a lens, in file order (kinds and phases already mixed), skipping positions answered before.
 */
export function pickLensPositions(lenses: Lens[], open: string[], seen: Set<string>, level: number, answers: Answer[], n = LENS_PER_SESSION, arms: Record<string, 'mixed' | 'themed'> = {}): LensItem[] {
  if (!open.length) return [];
  const byId = new Map(lenses.map((l) => [l.id, l]));
  // B's way: deciding positions and decoys alternate, unlabelled, so a session tests both. Themed: positions the idea
  // decides, labelled, and every second an unlabelled probe of either kind, so both arms are measured alike. (Every
  // third, a themed lens needed three times a mixed one's positions to be mastered.)
  const fresh = (id: string): LensItem[] => {
    const ps = byId.get(id)!.positions.filter((p) => !seen.has(p.board));
    const d = ps.filter((p) => p.kind === 'decides'), x = ps.filter((p) => p.kind === 'decoy');
    if (arms[id] !== 'themed') return Array.from({ length: Math.max(d.length, x.length) }, (_, i) => [d[i], x[i]]).flat().filter((p): p is LensPosition => !!p).map((p) => ({ ...p, lens: id, labelled: false }));
    const out: LensItem[] = [];
    let di = 0, xi = 0, probe = 0;
    while (di < d.length) {
      if (out.length % 2 === 1) {
        const p = probe++ % 2 === 0 ? x[xi++] ?? d[di++] : d[di++];
        if (p) out.push({ ...p, lens: id, labelled: false });
      } else out.push({ ...d[di++]!, lens: id, labelled: true });
    }
    return out;
  };
  const newest = open.at(-1)!;
  const gap = (id: string) => { const p = lensProgress(byId.get(id)!, answers, level); return (p.target.find - p.found.right / Math.max(1, p.found.of)) + (p.target.avoid - p.avoided.right / Math.max(1, p.avoided.of)); };
  const older = open.slice(0, -1).sort((a, b) => gap(b) - gap(a));
  const queues = [fresh(newest), ...older.map(fresh)];
  const want = older.length ? Math.ceil(n / 2) : n;
  const out = queues[0]!.slice(0, want);
  // The rest: round-robin over the older lenses.
  for (let i = 0; out.length < n && queues.slice(1).some((q) => q.length); i++) {
    const q = queues[1 + (i % older.length)]!;
    if (q.length) out.push(q.shift()!);
  }
  // Interleave, so the newest lens isn't one block: a stable shuffle by board.
  const key = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 11);
  return out.slice(0, n).sort((a, b) => key(a.board) - key(b.board));
}
