import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import type { Db, SqlValue } from '../../server/progress.ts';

/**
 * Where the browser keeps databases: SQLite's WebAssembly build, in the origin's private file system (OPFS) through
 * the "SAH pool" file system, which works in a worker without cross-origin isolation. Only in a worker.
 */
export interface DeviceStore {
  /** Opens a database in the store, wrapped as the `Db` the progress store expects (Node's `DatabaseSync` shape). */
  open(name: string): Db;
  /** Writes a whole database file into the store under `name`. Throws if the bytes aren't an SQLite database. */
  importBytes(name: string, bytes: Uint8Array): Promise<void>;
  /** A database file's bytes, as stored (close it first). */
  exportBytes(name: string): Uint8Array;
  /** Deletes a database file from the store. */
  remove(name: string): void;
}

export async function openDeviceStore(): Promise<DeviceStore> {
  // Only one worker can hold the store's files: a second tab, or the worker of a page being replaced, holds them
  // until it closes. So wait for this lock (released when the holder's worker ends), then retry while files let go.
  await new Promise<void>((acquired) => {
    void navigator.locks.request('othello-trainer-progress', () => {
      acquired();
      return new Promise<never>(() => {}); // held for this worker's life
    });
  });
  const sqlite3 = await sqlite3InitModule();
  let pool: Awaited<ReturnType<typeof sqlite3.installOpfsSAHPoolVfs>> | undefined;
  // preserveOnInitFailure: by default a failed start deletes the pool's storage, and with it the progress.
  // forceReinitIfPreviouslyFailed: try again instead of returning the first failure (missing from the typings).
  const options = { name: 'othello-trainer', preserveOnInitFailure: true, forceReinitIfPreviouslyFailed: true };
  for (let attempt = 0; !pool; attempt++) {
    try {
      pool = await sqlite3.installOpfsSAHPoolVfs(options);
    } catch (e) {
      if (attempt >= 20) throw e;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  const p = pool;
  return {
    open(name) {
      const db = new p.OpfsSAHPoolDb(name);
      const bind = (params: SqlValue[]) => (params.length ? (params as never) : undefined);
      return {
        exec: (sql) => { db.exec(sql); },
        prepare: (sql) => ({
          run: (...params) => {
            db.exec({ sql, bind: bind(params) });
            return { changes: db.changes() };
          },
          get: (...params) => db.selectObject(sql, bind(params)),
          all: (...params) => db.selectObjects(sql, bind(params)),
        }),
        close: () => db.close(),
      };
    },
    // The pool turns a WAL-mode file's header back to rollback mode as it imports: it can't keep a WAL file.
    importBytes: async (name, bytes) => { await p.importDb(name, bytes); },
    exportBytes: (name) => p.exportFile(name),
    remove: (name) => { p.unlink(name); },
  };
}
