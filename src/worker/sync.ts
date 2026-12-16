/**
 * The sync store's routes (docs/plans/14-slices.md, V6), on the Worker that serves the app. The learner is whoever
 * Cloudflare Access signed in; their devices send rows (`POST /sync/push`) and fetch the rows the others sent
 * (`GET /sync/pull?after=&device=`). The store only keeps rows: merging is the device's (src/server/sync.ts).
 */

/** The part of Cloudflare D1 used here (the Worker's `env.DB`); tests stand in Node's SQLite. */
export interface D1Like {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown[]>;
}
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

const PAGE = 1000;
const MAX_PUSH = 500; // rows in one push; a device sends bigger records in several
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The learner's opaque id, made on their first sync. */
async function learnerId(db: D1Like, email: string): Promise<string> {
  const found = await db.prepare('select id from learners where email = ?').bind(email).first<{ id: string }>();
  if (found) return found.id;
  const id = crypto.randomUUID();
  await db.prepare('insert or ignore into learners (id, email, joined) values (?, ?, ?)').bind(id, email, new Date().toISOString()).run();
  // Two first syncs at once: whichever insert landed is the id.
  return (await db.prepare('select id from learners where email = ?').bind(email).first<{ id: string }>())!.id;
}

const DEVICE = /^[A-Za-z0-9_-]{6,64}$/;

/** Handles `/sync/*` for the signed-in `email` (null: Access didn't sign the request in). */
export async function handleSync(request: Request, db: D1Like, email: string | null): Promise<Response> {
  if (!email) return json({ error: 'not signed in' }, 403);
  const url = new URL(request.url);
  const learner = await learnerId(db, email.toLowerCase());

  // Lets the app find out there's a sync store here at all (a build served elsewhere has none).
  if (request.method === 'GET' && url.pathname === '/sync/hello') return json({ ok: true });

  if (request.method === 'POST' && url.pathname === '/sync/push') {
    const body = (await request.json().catch(() => null)) as { device?: unknown; rows?: unknown } | null;
    const device = typeof body?.device === 'string' && DEVICE.test(body.device) ? body.device : null;
    if (!device || !Array.isArray(body?.rows)) return json({ error: 'expected { device, rows }' }, 400);
    if (body.rows.length > MAX_PUSH) return json({ error: `at most ${MAX_PUSH} rows a push` }, 413);
    const at = new Date().toISOString();
    const statements: D1Statement[] = [];
    for (const r of body.rows as { t?: unknown; k?: unknown; d?: unknown }[]) {
      if (typeof r?.t !== 'string' || typeof r.k !== 'string' || typeof r.d !== 'object' || r.d === null) return json({ error: 'a row needs t, k and d' }, 400);
      const data = JSON.stringify(r.d);
      const hash = await sha256(`${r.t}\n${r.k}\n${data}`);
      statements.push(db.prepare('insert or ignore into rows (learner, device, tbl, key, data, hash, at) values (?, ?, ?, ?, ?, ?, ?)')
        .bind(learner, device, r.t, r.k, data, hash, at));
    }
    for (let i = 0; i < statements.length; i += 100) await db.batch(statements.slice(i, i + 100));
    return json({ ok: true, rows: statements.length });
  }

  if (request.method === 'GET' && url.pathname === '/sync/pull') {
    const after = Math.max(0, Math.floor(Number(url.searchParams.get('after') ?? 0)) || 0);
    const device = url.searchParams.get('device') ?? '';
    const { results } = await db.prepare(`select seq, device, tbl, key, data from rows
      where learner = ? and seq > ? and device != ? order by seq limit ?`).bind(learner, after, device, PAGE).all<{ seq: number; device: string; tbl: string; key: string; data: string }>();
    const total = (await db.prepare('select count(*) as n from rows where learner = ? and device != ?').bind(learner, device).first<{ n: number }>())?.n ?? 0;
    return json({
      rows: results.map((r) => ({ dev: r.device, t: r.tbl, k: r.key, d: JSON.parse(r.data) })),
      next: results.length ? results[results.length - 1]!.seq : after,
      more: results.length === PAGE,
      total,
    });
  }

  return json({ error: 'not found' }, 404);
}
