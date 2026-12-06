import type { Analysis } from '../server/engine.ts';

export type { Analysis };

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data as T;
}

/** Returns null when a newer request on the same channel superseded this one. */
export async function analyze(board: string, level: number, channel: string): Promise<Analysis | null> {
  const r = await post<Analysis | { stale: true }>('/api/analyze', { board, level, channel });
  return 'stale' in r ? null : r;
}

export async function analyzeLine(boards: string[], level: number): Promise<Analysis[] | null> {
  const r = await post<{ results: Analysis[] } | { stale: true }>('/api/analyze-line', { boards, level, channel: 'line' });
  return 'stale' in r ? null : r.results;
}
