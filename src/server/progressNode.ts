import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Progress } from './progress.ts';

/** Your training history in a SQLite file, for Node: the server, scripts and tests. */
export function openProgress(file: string): Progress {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  return new Progress(new DatabaseSync(file));
}
