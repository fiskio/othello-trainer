/**
 * Keeping a learner's devices in step (docs/plans/14-slices.md, V6). Each device sends the rows it wrote since its last
 * sync to the sync store (the Worker, src/worker/sync.ts) and fetches the rows the other devices sent, merging them
 * here by each table's rule:
 *   - union: answers, drills, warm-ups and games are all kept;
 *   - earliest: a first try (a lesson, a mastered unit, a lens, a trial, a guess-the-move answer) keeps the first one;
 *   - latest: a card, a setting and a game's review keep the last one written;
 *   - device time: the session clock's time is kept per day and device, and added up.
 *
 * Rows are known by their natural key (an answer by its item and time, a card by its item), so the same row in two
 * copies of a record (an imported copy) counts once. Every local write stamps its row with this device's next sequence
 * number, by triggers; rows merged in get 0, so they aren't sent back.
 */
import type { Db, SqlValue } from './progress.ts';

type Rule = 'union' | 'earliest' | 'latest' | 'device-time';

interface TableSpec {
  table: string;
  key: string[];
  rule: Rule;
  /** For earliest and latest: the column compared. */
  by?: string;
  /** Breaks a tie on `by` (the same millisecond on two devices), so every device keeps the same row. */
  tie?: string;
  /** A local row number (`id integer primary key`), not part of the row's data. */
  localId?: boolean;
}

export const SYNC_TABLES: TableSpec[] = [
  { table: 'attempts', key: ['item_id', 'at'], rule: 'union', localId: true },
  { table: 'drills', key: ['kind', 'at'], rule: 'union', localId: true },
  { table: 'vision', key: ['board', 'at'], rule: 'union', localId: true },
  { table: 'games', key: ['id'], rule: 'union' },
  { table: 'game_checks', key: ['game_id', 'ply'], rule: 'union', localId: true },
  { table: 'game_mistakes', key: ['game_id', 'ply'], rule: 'union' },
  { table: 'game_items', key: ['item_id'], rule: 'union' },
  { table: 'lessons', key: ['lesson_id'], rule: 'earliest', by: 'completed' },
  { table: 'mastered', key: ['unit_id'], rule: 'earliest', by: 'at' },
  { table: 'lenses', key: ['id'], rule: 'earliest', by: 'opened', tie: 'arm' },
  { table: 'trials', key: ['board'], rule: 'earliest', by: 'at', tie: 'picked' },
  { table: 'judgments', key: ['board'], rule: 'earliest', by: 'at', tie: 'move' },
  { table: 'cards', key: ['item_id'], rule: 'latest', by: 'updated', tie: 'card' },
  { table: 'settings', key: ['key'], rule: 'latest', by: 'updated', tie: 'value' },
  { table: 'game_reviews', key: ['game_id'], rule: 'latest', by: 'updated', tie: 'review' },
  { table: 'session_days', key: ['day'], rule: 'device-time' },
];

/** One row as it travels: its table, its key (a JSON array of the key's values), and its columns. */
export interface SyncRow { t: string; k: string; d: Record<string, SqlValue> }
/** A row fetched from the sync store, with the device that sent it. */
export interface PulledRow extends SyncRow { dev: string }

/** The sync store, as the device sees it: a Worker over HTTP, or the handler itself in tests. */
export interface SyncTransport {
  push(device: string, rows: SyncRow[]): Promise<void>;
  /** Rows the other devices sent after `after` (the store's cursor), a page at a time. */
  pull(device: string, after: number): Promise<{ rows: PulledRow[]; next: number; more: boolean; total: number }>;
}

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const columnsOf = (db: Db, table: string) => (db.prepare(`pragma table_info(${table})`).all() as { name: string }[]).map((c) => c.name);

/** Adds what syncing needs to a record: idempotent, so it runs every time a record opens. */
export function installSync(db: Db) {
  db.exec(`
    create table if not exists sync_state (key text primary key, value text not null);
    insert or ignore into sync_state (key, value) values ('seq', '0'), ('merging', '0');
    create table if not exists session_days_other (
      day text not null, device text not null, ms integer not null, primary key (day, device)
    );
  `);
  for (const spec of SYNC_TABLES) {
    const cols = columnsOf(db, spec.table);
    if (!cols.includes('seq')) db.exec(`alter table ${spec.table} add column seq integer`);
    if (spec.by === 'updated' && !cols.includes('updated')) db.exec(`alter table ${spec.table} add column updated text`);
    const data = cols.filter((c) => c !== 'seq' && c !== 'updated' && !(spec.localId && c === 'id'));
    // A local write (not a merge) takes the next sequence number, and a latest-wins row the time it was written.
    const stamp = `update sync_state set value = cast(value as integer) + 1 where key = 'seq';
      update ${spec.table} set seq = (select cast(value as integer) from sync_state where key = 'seq')${spec.by === 'updated' ? `, updated = ${NOW}` : ''}
      where rowid = new.rowid;`;
    const local = "(select value from sync_state where key = 'merging') = '0'";
    db.exec(`
      create trigger if not exists sync_${spec.table}_insert after insert on ${spec.table} when ${local} begin ${stamp} end;
      create trigger if not exists sync_${spec.table}_update after update of ${data.join(', ')} on ${spec.table} when ${local} begin ${stamp} end;
    `);
  }
}

function state(db: Db, key: string): string | null {
  return (db.prepare('select value from sync_state where key = ?').get(key) as { value: string } | undefined)?.value ?? null;
}
function setState(db: Db, key: string, value: string) {
  db.prepare('insert into sync_state (key, value) values (?, ?) on conflict(key) do update set value = excluded.value').run(key, value);
}

/** A row's data columns (what travels), for a table as it is in this record. */
function dataColumns(db: Db, spec: TableSpec): string[] {
  return columnsOf(db, spec.table).filter((c) => c !== 'seq' && !(spec.localId && c === 'id'));
}

/**
 * The rows this device wrote that it hasn't sent: rows with no sequence number yet (written before syncing existed, or
 * an imported record's) get one now, so they go once. Returns them with the sequence number they're sent up to.
 */
export function unsent(db: Db, device: string): { rows: SyncRow[]; upTo: number } {
  const sent = Number(state(db, 'sent') ?? 0);
  setState(db, 'merging', '1'); // stamping isn't a write of the row's own
  try {
    const next = Number(state(db, 'seq')) + 1;
    let stamped = false;
    for (const spec of SYNC_TABLES) {
      if (db.prepare(`update ${spec.table} set seq = ? where seq is null`).run(next).changes) stamped = true;
    }
    if (stamped) setState(db, 'seq', String(next));
  } finally {
    setState(db, 'merging', '0');
  }
  const upTo = Number(state(db, 'seq'));
  const rows: SyncRow[] = [];
  for (const spec of SYNC_TABLES) {
    const cols = dataColumns(db, spec);
    for (const r of db.prepare(`select ${cols.join(', ')} from ${spec.table} where seq > ? and seq <= ?`).all(sent, upTo) as Record<string, SqlValue>[]) {
      // A day's session time is this device's: its key names the device.
      const key = spec.rule === 'device-time' ? [r.day, device] : spec.key.map((k) => r[k]);
      rows.push({ t: spec.table, k: JSON.stringify(key), d: spec.rule === 'device-time' ? { ...r, device } : r });
    }
  }
  return { rows, upTo };
}

/** How many rows wait to be sent. */
export function waiting(db: Db): number {
  const sent = Number(state(db, 'sent') ?? 0);
  return SYNC_TABLES.reduce((n, spec) => n + (db.prepare(`select count(*) as n from ${spec.table} where seq is null or seq > ?`).get(sent) as { n: number }).n, 0);
}

/** Merges rows from the other devices into this record, each by its table's rule, in one transaction. */
export function mergeRows(db: Db, rows: PulledRow[], device: string) {
  const specs = new Map(SYNC_TABLES.map((s) => [s.table, s]));
  const colsOf = new Map<string, Set<string>>();
  db.exec('begin');
  setState(db, 'merging', '1');
  try {
    for (const row of rows) {
      const spec = specs.get(row.t);
      if (!spec) continue; // a table this version doesn't know
      if (!colsOf.has(spec.table)) colsOf.set(spec.table, new Set(dataColumns(db, spec)));
      const known = colsOf.get(spec.table)!;
      if (spec.rule === 'device-time') {
        const dev = String(row.d.device ?? row.dev);
        if (dev === device) continue;
        db.prepare('insert into session_days_other (day, device, ms) values (?, ?, ?) on conflict(day, device) do update set ms = max(ms, excluded.ms)')
          .run(row.d.day as SqlValue, dev, row.d.ms as SqlValue);
        continue;
      }
      // Columns this record has; a newer device's extra columns wait until this one updates.
      const cols = Object.keys(row.d).filter((c) => known.has(c));
      const values = cols.map((c) => row.d[c] ?? null);
      const list = cols.join(', ');
      const marks = cols.map(() => '?').join(', ');
      const matches = spec.key.map((k) => `${k} = ?`).join(' and ');
      const keyValues = spec.key.map((k) => row.d[k] ?? null);
      if (spec.rule === 'union') {
        db.prepare(`insert into ${spec.table} (${list}, seq) select ${marks}, 0 where not exists (select 1 from ${spec.table} where ${matches})`)
          .run(...values, ...keyValues);
        continue;
      }
      // Earliest or latest: the incoming row replaces the local one when it's earlier (or later) by the rule's column.
      // Compared as (by, tie): the same on every device, so they all keep the same row.
      const pair = (side: string) => `(coalesce(${side}.${spec.by}, ''), coalesce(${side}.${spec.tie ?? spec.by}, ''))`;
      const wins = `${pair('excluded')} ${spec.rule === 'earliest' ? '<' : '>'} ${pair(spec.table)}`;
      const sets = [...cols.filter((c) => !spec.key.includes(c)).map((c) => `${c} = excluded.${c}`), 'seq = 0'].join(', ');
      db.prepare(`insert into ${spec.table} (${list}, seq) values (${marks}, 0) on conflict(${spec.key.join(', ')}) do update set ${sets} where ${wins}`)
        .run(...values);
    }
    setState(db, 'merging', '0');
    db.exec('commit');
  } catch (e) {
    db.exec('rollback');
    setState(db, 'merging', '0');
    throw e;
  }
}

export interface SyncResult { sent: number; received: number; at: string }

/**
 * One sync: send this device's new rows, then fetch and merge the others'. `progress` hears rows received of the total
 * (a new device bringing a whole record over).
 */
export async function syncNow(db: Db, transport: SyncTransport, device: string, progress?: (received: number, total: number) => void): Promise<SyncResult> {
  const { rows, upTo } = unsent(db, device);
  for (let i = 0; i < rows.length; i += 400) await transport.push(device, rows.slice(i, i + 400));
  setState(db, 'sent', String(upTo));
  let after = Number(state(db, 'cursor') ?? 0);
  let received = 0;
  for (;;) {
    const page = await transport.pull(device, after);
    if (page.rows.length) mergeRows(db, page.rows, device);
    received += page.rows.length;
    after = page.next;
    setState(db, 'cursor', String(after));
    progress?.(received, page.total);
    if (!page.more) break;
  }
  const at = new Date().toISOString();
  setState(db, 'last-sync', at);
  return { sent: rows.length, received, at };
}

/** When this record last synced (ISO time), if ever. */
export const lastSync = (db: Db) => state(db, 'last-sync');

/** Whether the copy kept before the first sync has been made (or tried): it's made once. */
export const backedUp = (db: Db) => state(db, 'backed-up') !== null;
export const markBackedUp = (db: Db, how: string) => setState(db, 'backed-up', how);
