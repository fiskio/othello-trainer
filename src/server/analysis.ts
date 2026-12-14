import type { Analysis } from './engine.ts';
import type { ValuesFn } from './coach.ts';
import { parseSquare } from '../core/notation.ts';

/** Every legal move's value at a level: Egaroucid's `hint 64`, from the native engine or the WebAssembly one. */
export type AnalyzeFn = (board: string, level: number) => Promise<Analysis>;

/**
 * The engine as the routes use it: one search at a time per engine, a cache of recent analyses, "latest wins" per
 * channel, and the coach's values. Node gives it two native engines (interactive and background); the browser gives it
 * the same WebAssembly engine twice, so everything shares one queue.
 */
export function makeAnalysis(engines: { interactive: AnalyzeFn; background: AnalyzeFn }, cacheLimit = 20000) {
  const cache = new Map<string, Analysis>();
  const remember = (a: Analysis) => {
    if (cache.size >= cacheLimit) cache.delete(cache.keys().next().value!);
    cache.set(`${a.level}|${a.board}`, a);
  };

  // "Latest wins" per channel: when the user steps through a game quickly, queued requests for positions they've
  // already left are dropped instead of searched.
  const tickets = new Map<string, number>();
  const queues = new Map<AnalyzeFn, Promise<unknown>>();
  const exclusive = <T>(engine: AnalyzeFn, fn: () => Promise<T>): Promise<T> => {
    const prev = queues.get(engine) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    queues.set(engine, next);
    return next;
  };
  const nextTicket = (channel: string): number => {
    const t = (tickets.get(channel) ?? 0) + 1;
    tickets.set(channel, t);
    return t;
  };
  const isCurrent = (channel: string, ticket: number) => tickets.get(channel) === ticket;

  async function analyze(which: 'interactive' | 'background', board: string, level: number, channel: string, ticket: number) {
    const hit = cache.get(`${level}|${board}`);
    if (hit) return hit;
    const engine = engines[which];
    return exclusive(engine, async () => {
      if (!isCurrent(channel, ticket)) return null;
      const hitNow = cache.get(`${level}|${board}`);
      if (hitNow) return hitNow;
      const a = await engine(board, level);
      remember(a);
      return a;
    });
  }

  /** For the coach: no "latest wins" dropping, since each answer is needed. */
  const coachValues: ValuesFn = async (board, level) => {
    const a = cache.get(`${level}|${board}`) ?? await exclusive(engines.interactive, async () => {
      const hit = cache.get(`${level}|${board}`);
      if (hit) return hit;
      const fresh = await engines.interactive(board, level);
      remember(fresh);
      return fresh;
    });
    return new Map(a.moves.map((m) => [parseSquare(m.move), m.value]));
  };

  return { analyze, nextTicket, coachValues };
}

export type EngineService = ReturnType<typeof makeAnalysis>;
