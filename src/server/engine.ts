import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

/** One legal move as reported by Egaroucid's `advise` command. */
export interface MoveAdvice {
  move: string;
  /** Predicted final disc difference for the side to move, with best play from both sides. */
  value: number;
  /** Move features computed by the engine (is_flip_inside, is_offer_corner, next_op_n_legal, ...). */
  features: Record<string, unknown>;
}

export interface Analysis {
  board: string;
  level: number;
  bestValue: number;
  moves: MoveAdvice[]; // best first
  ms: number;
}

export interface EngineOptions {
  binDir: string;
  threads: number;
  useBook?: boolean;
}

const END_MARKER = '@website';

/**
 * A long-running Egaroucid for Console process. Commands are serialized; after each one we send
 * `version` and treat its last line as the end of the reply, because the console has no framing.
 */
export class Engine {
  private proc: ChildProcessWithoutNullStreams;
  private buffer = '';
  private waiter: ((text: string) => void) | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  readonly ready: Promise<string>;

  constructor(private opts: EngineOptions) {
    const bin = path.join(opts.binDir, 'egaroucid-arm');
    if (!existsSync(bin)) throw new Error(`engine binary not found at ${bin}; run engine/build.sh`);
    const args = ['-quiet', '-t', String(opts.threads), '-noautopass'];
    if (opts.useBook === false) args.push('-nobook');
    // The binary loads resources/ relative to its working directory.
    this.proc = spawn(bin, args, { cwd: opts.binDir });
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk: string) => this.onData(chunk));
    this.proc.stderr.on('data', () => {}); // startup warnings about optional hash files
    this.proc.on('exit', (code) => {
      this.waiter?.(`[engine exited with code ${code}]`);
    });
    this.ready = this.command('');
  }

  private onData(chunk: string) {
    this.buffer += chunk;
    const end = this.buffer.indexOf(END_MARKER);
    if (end === -1 || !this.waiter) return;
    const lineEnd = this.buffer.indexOf('\n', end);
    if (lineEnd === -1) return;
    const reply = this.buffer.slice(0, end);
    this.buffer = this.buffer.slice(lineEnd + 1);
    const w = this.waiter;
    this.waiter = null;
    w(reply);
  }

  /** Sends one or more newline-separated commands and returns everything printed before the marker. */
  command(cmds: string): Promise<string> {
    const run = () =>
      new Promise<string>((resolve) => {
        this.waiter = (raw) => resolve(stripVersionBlock(raw));
        this.proc.stdin.write(`${cmds ? `${cmds}\n` : ''}version\n`);
      });
    const p = this.chain.then(run, run);
    this.chain = p;
    return p;
  }

  /**
   * Values of every legal move at `level` (Egaroucid levels 1–60; 21 is strong, 60 is perfect play).
   * Uses `hint`, which searches all moves together and is much faster than `advise`.
   */
  async analyze(board: string, level: number): Promise<Analysis> {
    const t0 = performance.now();
    const out = await this.command(`level ${level}\nsetboard ${board}\nhint 64`);
    const moves: MoveAdvice[] = [];
    let depth = '';
    for (const line of out.split('\n')) {
      // |  21|  21@74%|  c5|  +6| 000:00:00.178| 9941783| 55852713|
      const cols = line.split('|').map((c) => c.trim());
      if (cols.length < 5 || !/^[a-h][1-8]$/.test(cols[3] ?? '')) continue;
      depth ||= cols[2]!;
      moves.push({ move: cols[3]!, value: Number(cols[4]), features: { depth: cols[2] } });
    }
    moves.sort((a, b) => b.value - a.value);
    return { board, level, bestValue: moves[0]?.value ?? 0, moves, ms: Math.round(performance.now() - t0) };
  }

  /**
   * Values plus move features (is_flip_inside, is_offer_corner, next_op_n_legal, ...).
   * Always searches at Egaroucid's fixed advice level (21), so it can take 10+ s in the midgame.
   */
  async advise(board: string): Promise<Analysis> {
    const t0 = performance.now();
    const level = 21; // ADVICE_VALUE_LEVEL in src/console/advice.hpp
    const out = await this.command(`setboard ${board}\nadvise`);
    const json = out.split('\n').map((l) => l.replace(/^(> )+/, '')).find((l) => l.startsWith('{'));
    if (!json) throw new Error(`no advise output for ${board}: ${out.slice(0, 200)}`);
    const parsed = JSON.parse(json) as { best_value: number; moves: Array<Record<string, unknown>> };
    const moves = parsed.moves
      .map(({ move, value, board: _board, ...features }) => ({
        move: String(move),
        value: Number(value),
        features,
      }))
      .sort((a, b) => b.value - a.value);
    return { board, level, bestValue: parsed.best_value, moves, ms: Math.round(performance.now() - t0) };
  }

  stop() {
    this.proc.stdin.end('exit\n');
  }
}

function stripVersionBlock(raw: string): string {
  const i = raw.lastIndexOf('Egaroucid for Console');
  return (i === -1 ? raw : raw.slice(0, i)).replace(/(> )+$/, '').trim();
}
