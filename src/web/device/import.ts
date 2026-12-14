/**
 * Your progress comes along (docs/plans/14-slices.md, V2): the browser's record starts as a copy of the Mac app's
 * `progress.db`. The file is read, never written: the browser only gets its bytes.
 */
import { Progress, type Db } from '../../server/progress.ts';
import type { DeviceStore } from './sqliteDb.ts';

/** The training record's file in the device store. */
export const PROGRESS_DB = '/progress.db';
/** Where an imported file is checked before it replaces the record. */
const CHECK_DB = '/import-check.db';

/** What a training record holds, counted as the Progress page counts it (stats.ts, from `activityByType`). */
export interface RecordSummary {
  exercises: number;
  games: number;
  /** Days with an exercise or a game, and the first and last of them (ISO dates; null when there are none). */
  days: number;
  first: string | null;
  last: string | null;
}

export function summarize(progress: Progress): RecordSummary {
  const rows = progress.activityByType('').filter((r) => r.n > 0);
  const days = [...new Set(rows.map((r) => r.day))].sort();
  return {
    exercises: rows.filter((r) => r.type !== 'game').reduce((t, r) => t + r.n, 0),
    games: rows.filter((r) => r.type === 'game').reduce((t, r) => t + r.n, 0),
    days: days.length,
    first: days[0] ?? null,
    last: days.at(-1) ?? null,
  };
}

/**
 * Checks that `bytes` are a training record: an SQLite database, intact, with the tables of answers and review cards.
 * Throws a message for the learner if not; the device's own record is untouched either way.
 */
export async function checkProgressDb(store: DeviceStore, bytes: Uint8Array): Promise<RecordSummary> {
  try {
    await store.importBytes(CHECK_DB, bytes);
  } catch (e) {
    // The store refuses bytes without SQLite's header; anything else (no space, no free file) is the store's failure.
    const why = e instanceof Error ? e.message : String(e);
    throw new Error(/header|sqlite|database/i.test(why)
      ? "That file isn't a training record: it isn't an SQLite database."
      : `That file couldn't be checked: ${why}`);
  }
  let db: Db | undefined;
  try {
    db = store.open(CHECK_DB);
    const check = db.prepare('pragma quick_check').get() as { quick_check: string } | undefined;
    if (check?.quick_check !== 'ok') throw new Error(`That file is damaged (${check?.quick_check ?? 'no answer'}).`);
    const tables = new Set((db.prepare("select name from sqlite_master where type = 'table'").all() as { name: string }[]).map((r) => r.name));
    if (!tables.has('cards') || !tables.has('attempts')) throw new Error("That file isn't a training record: it has no answers or review cards.");
    // Opening it as the progress store brings an older file's tables up to date, as the import will: this is a copy.
    return summarize(new Progress(db));
  } catch (e) {
    throw e instanceof Error && /^That file/.test(e.message) ? e : new Error(`That file couldn't be read: ${e instanceof Error ? e.message : e}`);
  } finally {
    db?.close();
    store.remove(CHECK_DB);
  }
}

/**
 * Replaces the device's record with `bytes` (already checked) and returns it open. The store's tables are brought up
 * to date when the progress store opens it, as the Node server does with an older file.
 */
export async function replaceProgressDb(store: DeviceStore, current: Db, bytes: Uint8Array): Promise<Db> {
  current.close();
  // A failed write leaves the record's file cleared: keep its bytes to put back.
  const old = store.exportBytes(PROGRESS_DB);
  try {
    await store.importBytes(PROGRESS_DB, bytes);
  } catch (e) {
    await store.importBytes(PROGRESS_DB, old).catch(() => undefined);
    throw new Error(`The import failed, and your record was kept: ${e instanceof Error ? e.message : e}`);
  }
  return store.open(PROGRESS_DB);
}
