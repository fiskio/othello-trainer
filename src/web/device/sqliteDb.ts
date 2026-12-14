import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import type { Db, SqlValue } from '../../server/progress.ts';

/**
 * The progress database in the browser: SQLite's WebAssembly build, kept in the origin's private file system (OPFS)
 * through the "SAH pool" file system, which works in a worker without cross-origin isolation. Wrapped as the `Db` the
 * progress store expects (Node's `DatabaseSync` shape). Only in a worker.
 */
export async function openDeviceDb(name = '/progress.db'): Promise<Db> {
  // Only one worker can hold the database's files: a second tab, or the worker of a page being replaced, holds them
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
  const db = new pool.OpfsSAHPoolDb(name);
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
}
