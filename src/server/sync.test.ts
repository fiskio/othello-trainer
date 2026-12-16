import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { Progress } from './progress.ts';
import { syncNow, waiting, type SyncTransport } from './sync.ts';
import { handleSync, type D1Like, type D1Statement } from '../worker/sync.ts';

/** Cloudflare D1's API over Node's SQLite, with the sync store's schema. */
function fakeD1(): D1Like & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec(readFileSync(path.join(import.meta.dirname, '../../migrations/0001_sync.sql'), 'utf8'));
  const statement = (sql: string, values: unknown[] = []): D1Statement => ({
    bind: (...v) => statement(sql, v),
    first: async <T>() => (raw.prepare(sql).get(...(values as never[])) as T | undefined) ?? null,
    all: async <T>() => ({ results: raw.prepare(sql).all(...(values as never[])) as T[] }),
    run: async () => raw.prepare(sql).run(...(values as never[])),
  });
  return { raw, prepare: (sql) => statement(sql), batch: async (s) => Promise.all(s.map((x) => x.run())) };
}

/** The Worker's routes called directly, as `email`. */
function transport(store: D1Like, email = 'me@example.com'): SyncTransport {
  const call = async (req: Request) => {
    const res = await handleSync(req, store, email);
    if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
    return res.json();
  };
  return {
    push: async (device, rows) => { await call(new Request('https://x/sync/push', { method: 'POST', body: JSON.stringify({ device, rows }) })); },
    pull: async (device, after) => call(new Request(`https://x/sync/pull?after=${after}&device=${device}`)),
  };
}

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function device(id: string, file = ':memory:') {
  const db = new DatabaseSync(file);
  return { id, db, p: new Progress(db) };
}
type Device = ReturnType<typeof device>;
const sync = (d: Device, t: SyncTransport) => syncNow(d.db, t, d.id);
const t = (day: number, h = 12, m = 0) => new Date(Date.UTC(2026, 11, day, h, m));

/** A table's rows as data: no local ids or sequence numbers, sorted. */
function dump(d: Device, table: string, drop: string[] = []) {
  const rows = d.db.prepare(`select * from ${table}`).all() as Record<string, unknown>[];
  return rows.map((r) => {
    const o = { ...r };
    for (const k of ['seq', ...drop]) delete o[k];
    return JSON.stringify(o);
  }).sort();
}
const answers = (d: Device) => dump(d, 'attempts', ['id']);

describe('sync', () => {
  it('brings a whole record to an empty device', async () => {
    const store = fakeD1();
    const net = transport(store);
    const a = device('phone-1');
    a.p.recordAttempt({ itemId: 'x1', correct: false, ms: 4000, answer: 'c4' }, t(10));
    a.p.recordAttempt({ itemId: 'x2', correct: true, ms: 2000, answer: 'd3' }, t(11));
    a.p.recordJudgment({ board: 'B1', move: 'f5', loss: 2, ms: 9000 }, t(11));
    a.p.completeLesson('flips', t(10));
    a.p.markMastered('flips', t(11));
    a.p.setSetting('coach-strength', '3');
    a.p.recordSessionDay('2026-12-11', 600_000);
    a.p.recordGame({ id: 'g1', color: 'black', strength: 2, moves: 'f5d6', mine: 40, theirs: 24 }, t(11));
    a.p.recordCheck({ gameId: 'g1', ply: 4, unit: 'corners', verdict: 'hit', board: 'B2', move: 'a1' }, t(11));
    a.p.saveReview('g1', 3.5, { mistakes: [] });
    expect(waiting(a.db)).toBeGreaterThan(0);
    const first = await sync(a, net);
    expect(first.sent).toBeGreaterThan(8);
    expect(waiting(a.db)).toBe(0);

    const b = device('mac-one');
    const got = await sync(b, net);
    expect(got.received).toBe(first.sent);
    expect(answers(b)).toEqual(answers(a));
    for (const table of ['judgments', 'lessons', 'mastered', 'settings', 'games', 'game_reviews', 'cards']) expect(dump(b, table), table).toEqual(dump(a, table));
    expect(dump(b, 'game_checks', ['id'])).toEqual(dump(a, 'game_checks', ['id']));
    // The phone's session time is the phone's: on the Mac it's another device's, and still counts.
    expect(b.p.sessionTimeByDay('2026-12-01')).toEqual(a.p.sessionTimeByDay('2026-12-01'));
    // Nothing merged in is sent back.
    expect(waiting(b.db)).toBe(0);
    expect((await sync(b, net)).sent).toBe(0);
  });

  it('merges two devices that trained apart, each table by its rule', async () => {
    const net = transport(fakeD1());
    const a = device('phone-1');
    const b = device('mac-one');
    // The same position, answered first on the Mac, later on the phone: the Mac's first try counts.
    b.p.recordJudgment({ board: 'B1', move: 'c4', loss: 6, ms: 5000 }, t(12, 9));
    a.p.recordJudgment({ board: 'B1', move: 'f5', loss: 0, ms: 5000 }, t(12, 18));
    // A unit's lesson done on both: the earlier one stays.
    a.p.completeLesson('corners', t(12, 8));
    b.p.completeLesson('corners', t(12, 20));
    // The same card reviewed on both: the later review (the phone's, written last) decides its schedule.
    b.p.recordAttempt({ itemId: 'x1', correct: false, ms: 3000, answer: 'a1' }, t(12, 9));
    a.p.recordAttempt({ itemId: 'x1', correct: true, ms: 3000, answer: 'b2' }, t(12, 18));
    // Time on both, the same day: it adds up.
    a.p.recordSessionDay('2026-12-12', 10 * 60_000);
    b.p.recordSessionDay('2026-12-12', 5 * 60_000);
    // A setting changed on both: the last write wins.
    b.p.setSetting('reading-plies', '2');
    await new Promise((r) => setTimeout(r, 5));
    a.p.setSetting('reading-plies', '3');

    await sync(a, net);
    await sync(b, net);
    await sync(a, net);

    for (const d of [a, b]) {
      expect(d.p.judgments().map((j) => j.move)).toEqual(['c4']);
      expect([...d.p.lessonsDone()]).toEqual(['corners']);
      expect(dump(d, 'lessons')).toEqual([JSON.stringify({ lesson_id: 'corners', completed: t(12, 8).toISOString() })]);
      expect(answers(d)).toHaveLength(2);
      // The first try at x1 is the Mac's (09:00), though it reached the phone after the phone's own answer.
      expect(d.p.firstAttempts()).toEqual([{ itemId: 'x1', correct: false }]);
      // The card follows the later review: the phone's right answer.
      expect(d.p.latest().get('x1')).toBe(true);
      expect(d.p.sessionTimeByDay('2026-12-12')).toEqual([{ day: '2026-12-12', ms: 15 * 60_000 }]);
      expect(d.p.getSetting('reading-plies')).toBe('3');
    }
    expect(dump(a, 'cards')).toEqual(dump(b, 'cards'));
  });

  it('counts the same answers once when a copy of a record syncs too', async () => {
    const store = fakeD1();
    const net = transport(store);
    const dir = mkdtempSync(path.join(tmpdir(), 'sync-copy-'));
    dirs.push(dir);
    const a = device('mac-one', path.join(dir, 'a.db'));
    for (let i = 0; i < 5; i++) a.p.recordAttempt({ itemId: `x${i}`, correct: i % 2 === 0, ms: 3000, answer: 'c4' }, t(10, 10 + i));
    a.p.recordJudgment({ board: 'B9', move: 'f5', loss: 1, ms: 9000 }, t(10));
    // The phone imports a copy of the Mac's record (V5), then both sync.
    a.db.exec(`vacuum into '${path.join(dir, 'copy.db')}'`);
    const c = device('phone-1', path.join(dir, 'copy.db'));
    c.p.recordAttempt({ itemId: 'y1', correct: true, ms: 3000, answer: 'd3' }, t(16));
    await sync(c, net);
    await sync(a, net);
    await sync(c, net);
    expect(answers(a)).toHaveLength(6);
    expect(answers(c)).toEqual(answers(a));
    expect(dump(a, 'judgments')).toEqual(dump(c, 'judgments'));
    // The store kept each answer once, whichever device sent it.
    const stored = store.raw.prepare("select count(*) as n from rows where tbl = 'attempts'").get() as { n: number };
    expect(stored.n).toBe(6);
  });

  it('keeps each learner to their own rows', async () => {
    const store = fakeD1();
    const mine = device('phone-1');
    mine.p.recordAttempt({ itemId: 'x1', correct: true, ms: 3000, answer: 'c4' }, t(12));
    await sync(mine, transport(store, 'me@example.com'));
    const other = device('phone-2');
    expect((await sync(other, transport(store, 'sister@example.com'))).received).toBe(0);
    expect(answers(other)).toEqual([]);
  });

  it('refuses requests Access didn’t sign in, and malformed pushes', async () => {
    const store = fakeD1();
    expect((await handleSync(new Request('https://x/sync/pull'), store, null)).status).toBe(403);
    const push = (body: unknown) => handleSync(new Request('https://x/sync/push', { method: 'POST', body: JSON.stringify(body) }), store, 'me@example.com');
    expect((await push({ device: 'x', rows: [] })).status).toBe(400); // a device id too short
    expect((await push({ device: 'phone-1', rows: [{ t: 'attempts' }] })).status).toBe(400);
    expect((await push({ device: 'phone-1', rows: Array.from({ length: 501 }, () => ({ t: 'a', k: '[]', d: {} })) })).status).toBe(413);
  });
});
