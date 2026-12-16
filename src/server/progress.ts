import type { GameRecord } from '../core/trend.ts';
import { createEmptyCard, fsrs, Rating, type Card, type Grade } from 'ts-fsrs';
import { installSync } from './sync.ts';

/** How an answer maps to an FSRS grade: wrong is Again; right is Easy, Good or Hard by speed. */
export function grade(correct: boolean, ms: number, fastMs: number): Grade {
  if (!correct) return Rating.Again;
  if (ms <= fastMs) return Rating.Easy;
  if (ms <= fastMs * 4) return Rating.Good;
  return Rating.Hard;
}

export interface Attempt {
  itemId: string;
  correct: boolean;
  ms: number;
  answer: string;
  fastMs?: number; // what counts as instant for this task; default 8 s
  /** The card this answer reviews, when it isn't the item's own: a fresh position standing in for it. */
  cardId?: string;
}

const scheduler = fsrs({ enable_fuzz: true });

/** The most one answer's time can count for (5 minutes). */
export const ANSWER_CAP_MS = 5 * 60_000;

/** A value bound to a `?` in a query. */
export type SqlValue = string | number | bigint | null | Uint8Array;

/**
 * The part of SQLite the store uses: Node's `DatabaseSync` already is one (progressNode.ts opens a file with it), and
 * the browser wraps SQLite's WebAssembly build in one (src/web/device/sqliteDb.ts).
 */
export interface Db {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: SqlValue[]): { changes: number | bigint };
    get(...params: SqlValue[]): unknown;
    all(...params: SqlValue[]): unknown[];
  };
  close(): void;
}

/** Your training history, in one SQLite database. */
export class Progress {
  constructor(private db: Db) {
    this.db.exec(`
      create table if not exists cards (
        item_id text primary key,
        card text not null,          -- ts-fsrs Card as JSON
        due text not null,           -- ISO time, copied out of the card for querying
        created text not null
      );
      create table if not exists attempts (
        id integer primary key,
        item_id text not null,
        at text not null,
        correct integer not null,
        ms integer not null,
        answer text not null
      );
      create index if not exists attempts_item on attempts (item_id, id);
      create table if not exists lessons (
        lesson_id text primary key,
        completed text not null
      );
      create table if not exists drills (
        id integer primary key,
        kind text not null,
        at text not null,
        correct integer not null,
        total integer not null,
        ms integer not null
      );
      create table if not exists settings (
        key text primary key,
        value text not null
      );
      create table if not exists mastered (
        unit_id text primary key,
        at text not null
      );
      create table if not exists games (
        id text primary key,
        finished text not null,
        color text not null,        -- the learner's colour: 'black' or 'white'
        strength integer not null,  -- the coach bot's strength (1-5)
        moves text not null,
        mine integer not null,
        theirs integer not null
      );
      create table if not exists game_checks (
        id integer primary key,
        game_id text not null,
        ply integer not null,
        at text not null,
        unit_id text not null,
        verdict text not null,      -- 'hit' or 'miss', on the first try
        board text not null,
        move text not null,
        unique (game_id, ply)
      );
      create table if not exists game_reviews (
        game_id text primary key,
        avg_loss real,              -- discs lost per move, by the engine
        review text not null        -- the mistakes found, as JSON
      );
      create table if not exists game_items (
        item_id text primary key,
        at text not null,
        item text not null          -- a Puzzle as JSON: a position you missed in a game
      );
      create table if not exists game_mistakes (
        game_id text not null,      -- every traced mistake of a reviewed game (B8): its kind, idea and loss
        ply integer not null,
        at text not null,
        kind text not null,
        idea text,
        loss real not null,
        primary key (game_id, ply)
      );
      create table if not exists lenses (
        id text primary key,        -- a lens (src/core/lenses.ts), once opened
        opened text not null
      );
      create table if not exists trials (
        board text primary key,     -- a two-choice trial; only the first try is kept
        at text not null,
        picked text not null,
        correct integer not null,
        ms integer not null
      );
      create table if not exists vision (
        id integer primary key,     -- a warm-up "click every legal move": the first try (docs/plans/13-coach-review.md)
        at text not null,
        board text not null,
        picked text not null        -- the squares given, e.g. "c3 d6"
      );
      create table if not exists session_days (
        day text primary key,       -- a day's training on the session's clock (pauses out), as the browser keeps it
        ms integer not null
      );
      create table if not exists judgments (
        board text primary key,     -- a guess-the-move position; only the first try is kept
        at text not null,
        move text not null,
        loss real not null,         -- discs lost against the engine's best move
        ms integer not null
      );
    `);
    // The card an answer reviewed, when a fresh position stood in for it (null: the item's own card).
    const cols = this.db.prepare('pragma table_info(attempts)').all() as { name: string }[];
    if (!cols.some((c) => c.name === 'card_id')) this.db.exec('alter table attempts add column card_id text');
    // The comparison (V9): which arm a lens is trained in.
    if (!(this.db.prepare('pragma table_info(lenses)').all() as { name: string }[]).some((c) => c.name === 'arm')) this.db.exec("alter table lenses add column arm text not null default 'mixed'");
    // Games from elsewhere (V7): where a game was played, and who against.
    const gcols = new Set((this.db.prepare('pragma table_info(games)').all() as { name: string }[]).map((c) => c.name));
    for (const [name, type] of [['source', 'text'], ['opponent', 'text'], ['opponent_rating', 'integer']] as const) {
      if (!gcols.has(name)) this.db.exec(`alter table games add column ${name} ${type}`);
    }
    // Guess-the-move answers keep the reply you expected and the mistake's trace (docs/plans/11-slices.md, V1).
    const jcols = new Set((this.db.prepare('pragma table_info(judgments)').all() as { name: string }[]).map((c) => c.name));
    // Endgames (docs/plans/13-coach-review.md, finding 6) keep whether your count was right: 1, 0, or null (not given).
    // Lens answers (V3) are kept apart from the stream that measures the level: source 'lens', with the lens, whether
    // the position was one it decides or a decoy, and whether the answer got that right.
    for (const [name, type] of [['reply', 'text'], ['predicted', 'integer'], ['kind', 'text'], ['idea', 'text'], ['source', 'text'], ['lens', 'text'], ['lens_kind', 'text'], ['lens_ok', 'integer'], ['lens_labelled', 'integer'], ['counted', 'integer']] as const) {
      if (!jcols.has(name)) this.db.exec(`alter table judgments add column ${name} ${type}`);
    }
    // Keeping devices in step (V6): sequence numbers on local writes, and the other devices' session time. Last, so
    // its triggers see every column above.
    installSync(this.db);
  }

  /**
   * Records an answer and reschedules its card: the item's own, or with `cardId`, the card it stood in
   * for (the stand-in gets no card of its own). Returns when it's due next. With `schedule` false (a unit's
   * question answered in practice: its unit's card is what's reviewed) no card is made or moved.
   */
  recordAttempt(a: Attempt, now = new Date(), schedule = true): { due: string | null; grade: Grade } {
    const g = grade(a.correct, a.ms, a.fastMs ?? 8000);
    let due: string | null = null;
    if (schedule) {
      const cardId = a.cardId ?? a.itemId;
      const row = this.db.prepare('select card from cards where item_id = ?').get(cardId) as { card: string } | undefined;
      const card: Card = row ? reviveCard(JSON.parse(row.card)) : createEmptyCard(now);
      const next = scheduler.next(card, now, g).card;
      this.db.prepare(`insert into cards (item_id, card, due, created) values (?, ?, ?, ?)
        on conflict(item_id) do update set card = excluded.card, due = excluded.due`)
        .run(cardId, JSON.stringify(next), next.due.toISOString(), now.toISOString());
      due = next.due.toISOString();
    }
    this.db.prepare('insert into attempts (item_id, at, correct, ms, answer, card_id) values (?, ?, ?, ?, ?, ?)')
      .run(a.itemId, now.toISOString(), a.correct ? 1 : 0, Math.round(a.ms), a.answer, a.cardId ?? null);
    return { due, grade: g };
  }

  /** A new card, due at `due`, unless one with this id exists. */
  seedCard(id: string, due: Date, now = new Date()) {
    const card = createEmptyCard(due);
    this.db.prepare('insert or ignore into cards (item_id, card, due, created) values (?, ?, ?, ?)')
      .run(id, JSON.stringify(card), card.due.toISOString(), now.toISOString());
  }

  /** Items due for review, most overdue first (a negative limit means all). */
  due(now = new Date(), limit = 50): string[] {
    return (this.db.prepare('select item_id from cards where due <= ? order by due limit ?').all(now.toISOString(), limit) as { item_id: string }[])
      .map((r) => r.item_id);
  }

  /** Every item ever scheduled or answered. */
  seen(): Set<string> {
    return new Set((this.db.prepare('select item_id from cards union select item_id from attempts').all() as { item_id: string }[]).map((r) => r.item_id));
  }

  /** Items with a card of their own. */
  cardIds(): Set<string> {
    return new Set((this.db.prepare('select item_id from cards').all() as { item_id: string }[]).map((r) => r.item_id));
  }

  /** When each item was last answered (ISO time). */
  lastAnswered(): Map<string, string> {
    const rows = this.db.prepare('select item_id, max(at) as at from attempts group by item_id').all() as { item_id: string; at: string }[];
    return new Map(rows.map((r) => [r.item_id, r.at]));
  }

  /** Whether each card's most recent answer was right, whichever position was shown for it. */
  latest(): Map<string, boolean> {
    const rows = this.db.prepare(`select card, correct from (
        select coalesce(card_id, item_id) as card, correct,
          row_number() over (partition by coalesce(card_id, item_id) order by at desc, id desc) as n
        from attempts) where n = 1`).all() as { card: string; correct: number }[];
    return new Map(rows.map((r) => [r.card, r.correct === 1]));
  }

  /** Cards whose most recent answer was wrong. */
  lastWrong(): Set<string> {
    return new Set([...this.latest()].filter(([, ok]) => !ok).map(([id]) => id));
  }

  /** Days (YYYY-MM-DD, UTC) with any training: answers, drills, lessons or games. */
  activeDays(): Set<string> {
    const rows = this.db.prepare(`select substr(at, 1, 10) as day from attempts
      union select substr(at, 1, 10) from drills
      union select substr(completed, 1, 10) from lessons
      union select substr(finished, 1, 10) from games
      union select substr(at, 1, 10) from judgments`).all() as { day: string }[];
    return new Set(rows.map((r) => r.day));
  }

  /** Days (YYYY-MM-DD, UTC) on which a coached game was finished. */
  gameDays(): Set<string> {
    return new Set((this.db.prepare('select distinct substr(finished, 1, 10) as day from games').all() as { day: string }[]).map((r) => r.day));
  }

  /** The first answer to every item, oldest first (mastery counts only first tries). */
  firstAttempts(): { itemId: string; correct: boolean }[] {
    // By time, not local id: an answer synced from another device gets a later id than ones it came before.
    const rows = this.db.prepare(`select item_id, correct from (
        select item_id, correct, at, id, row_number() over (partition by item_id order by at, id) as n from attempts)
      where n = 1 order by at, id`).all() as { item_id: string; correct: number }[];
    return rows.map((r) => ({ itemId: r.item_id, correct: r.correct === 1 }));
  }

  markMastered(unitId: string, now = new Date()) {
    this.db.prepare('insert or ignore into mastered (unit_id, at) values (?, ?)').run(unitId, now.toISOString());
  }

  /** When each mastered unit was mastered (ISO time). */
  masteredAt(): Map<string, string> {
    return new Map((this.db.prepare('select unit_id, at from mastered').all() as { unit_id: string; at: string }[]).map((r) => [r.unit_id, r.at]));
  }

  mastered(): Set<string> {
    return new Set((this.db.prepare('select unit_id from mastered').all() as { unit_id: string }[]).map((r) => r.unit_id));
  }

  /** A coached game's check on your move, first try only (a repeat for the same ply is ignored). */
  recordCheck(c: { gameId: string; ply: number; unit: string; verdict: 'hit' | 'miss'; board: string; move: string }, now = new Date()) {
    this.db.prepare('insert or ignore into game_checks (game_id, ply, at, unit_id, verdict, board, move) values (?, ?, ?, ?, ?, ?, ?)')
      .run(c.gameId, c.ply, now.toISOString(), c.unit, c.verdict, c.board, c.move);
  }

  /** Each unit's game checks, oldest first. */
  checksByUnit(): Map<string, ('hit' | 'miss')[]> {
    const rows = this.db.prepare('select unit_id, verdict from game_checks order by at, id').all() as { unit_id: string; verdict: 'hit' | 'miss' }[];
    const out = new Map<string, ('hit' | 'miss')[]>();
    for (const r of rows) out.set(r.unit_id, [...(out.get(r.unit_id) ?? []), r.verdict]);
    return out;
  }

  /** A position missed in a game, kept as a review card that is due at once. */
  addGameItem(item: { id: string }, now = new Date()) {
    const fresh = this.db.prepare('insert or ignore into game_items (item_id, at, item) values (?, ?, ?)').run(item.id, now.toISOString(), JSON.stringify(item));
    if (fresh.changes === 0) return;
    const card = createEmptyCard(now);
    this.db.prepare('insert or ignore into cards (item_id, card, due, created) values (?, ?, ?, ?)')
      .run(item.id, JSON.stringify(card), card.due.toISOString(), now.toISOString());
  }

  gameItems<T>(): T[] {
    return (this.db.prepare('select item from game_items order by at').all() as { item: string }[]).map((r) => JSON.parse(r.item) as T);
  }

  /** Records a finished game; false if it was already recorded. */
  /** A finished game: a coached one (source null), or one pasted from elsewhere with its opponent. */
  recordGame(g: { id: string; color: 'black' | 'white'; strength: number; moves: string; mine: number; theirs: number; source?: string; opponent?: string | null; opponentRating?: number | null }, now = new Date()): boolean {
    return this.db.prepare('insert or ignore into games (id, finished, color, strength, moves, mine, theirs, source, opponent, opponent_rating) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(g.id, now.toISOString(), g.color, g.strength, g.moves, g.mine, g.theirs, g.source ?? null, g.opponent ?? null, g.opponentRating ?? null).changes > 0;
  }

  /** A reviewed game's traced mistakes (once per game). */
  addGameMistakes(gameId: string, ms: { ply: number; kind: string; idea: string | null; loss: number }[], now = new Date()) {
    const ins = this.db.prepare('insert or ignore into game_mistakes (game_id, ply, at, kind, idea, loss) values (?, ?, ?, ?, ?, ?)');
    for (const m of ms) ins.run(gameId, m.ply, now.toISOString(), m.kind, m.idea, m.loss);
  }

  saveReview(gameId: string, avgLoss: number | null, review: unknown) {
    this.db.prepare('insert into game_reviews (game_id, avg_loss, review) values (?, ?, ?) on conflict(game_id) do update set avg_loss = excluded.avg_loss, review = excluded.review')
      .run(gameId, avgLoss, JSON.stringify(review));
  }

  review<T>(gameId: string): T | null {
    const row = this.db.prepare('select review from game_reviews where game_id = ?').get(gameId) as { review: string } | undefined;
    return row ? (JSON.parse(row.review) as T) : null;
  }

  /** Reviewed coached games, oldest first: the engine's average loss per move, result, bot and checks. */
  gameHistory(): GameRecord[] {
    return (this.db.prepare(`select g.id, g.finished, g.strength, g.mine, g.theirs, r.avg_loss,
        (select count(*) from game_checks c where c.game_id = g.id and c.verdict = 'hit') as spotted,
        (select count(*) from game_checks c where c.game_id = g.id and c.verdict = 'miss') as missed
      from games g join game_reviews r on r.game_id = g.id
      where r.avg_loss is not null and g.source is null order by g.finished`).all() as {
      id: string; finished: string; strength: number; mine: number; theirs: number; avg_loss: number; spotted: number; missed: number;
    }[]).map((r) => ({
      id: r.id, date: r.finished.slice(0, 10), avgLoss: r.avg_loss, mine: r.mine, theirs: r.theirs, strength: r.strength, spotted: r.spotted, missed: r.missed,
    }));
  }

  /** Average loss per move in reviewed games, oldest first. */
  losses(): { gameId: string; avgLoss: number }[] {
    return (this.db.prepare(`select r.game_id, r.avg_loss from game_reviews r join games g on g.id = r.game_id
      where r.avg_loss is not null order by g.finished`).all() as { game_id: string; avg_loss: number }[])
      .map((r) => ({ gameId: r.game_id, avgLoss: r.avg_loss }));
  }

  /** Your colour in your last `n` games, coached or imported: Rose's "both colours equally". */
  recentColours(n = 10): { black: number; white: number } {
    const rows = this.db.prepare('select color from games order by finished desc limit ?').all(n) as { color: string }[];
    return { black: rows.filter((r) => r.color === 'black').length, white: rows.filter((r) => r.color === 'white').length };
  }

  gamesSince(when: Date): number {
    return (this.db.prepare('select count(*) as n from games where finished >= ?').get(when.toISOString()) as { n: number }).n;
  }

  completeLesson(id: string, now = new Date()) {
    this.db.prepare('insert or ignore into lessons (lesson_id, completed) values (?, ?)').run(id, now.toISOString());
  }

  lessonsDone(): Set<string> {
    return new Set((this.db.prepare('select lesson_id from lessons').all() as { lesson_id: string }[]).map((r) => r.lesson_id));
  }

  recordDrill(kind: string, correct: number, total: number, ms: number, now = new Date()) {
    this.db.prepare('insert into drills (kind, at, correct, total, ms) values (?, ?, ?, ?, ?)')
      .run(kind, now.toISOString(), correct, total, Math.round(ms));
  }

  /**
   * A day's total on the session clock, as the browser has it. Totals only grow through a day, so the larger is kept:
   * sending the same total again changes nothing.
   */
  recordSessionDay(day: string, ms: number) {
    this.db.prepare('insert into session_days (day, ms) values (?, ?) on conflict(day) do update set ms = max(ms, excluded.ms)').run(day, Math.round(ms));
  }

  /** Time on the session clock by day, from `since` (a day, YYYY-MM-DD): this device's and the others' (V6), added up. */
  sessionTimeByDay(since: string): { day: string; ms: number }[] {
    return this.db.prepare(`select day, sum(ms) as ms from (
        select day, ms from session_days union all select day, ms from session_days_other)
      where day >= ? group by day order by day`).all(since) as { day: string; ms: number }[];
  }

  /** A first try at a warm-up "click every legal move". */
  recordVision(board: string, picked: string[], now = new Date()) {
    this.db.prepare('insert into vision (at, board, picked) values (?, ?, ?)').run(now.toISOString(), board, picked.join(' '));
  }

  /** The last `n` warm-up answers to "click every legal move", newest first. */
  visionAnswers(n = 10): { at: string; board: string; picked: string[] }[] {
    return (this.db.prepare('select at, board, picked from vision order by at desc, id desc limit ?').all(n) as { at: string; board: string; picked: string }[])
      .map((r) => ({ at: r.at, board: r.board, picked: r.picked.split(' ').filter(Boolean) }));
  }

  /** The last `n` first tries at any item, newest first. */
  recentAttempts(n: number): { itemId: string; at: string; answer: string }[] {
    return (this.db.prepare('select item_id, at, answer from attempts order by at desc, id desc limit ?').all(n) as { item_id: string; at: string; answer: string }[])
      .map((r) => ({ itemId: r.item_id, at: r.at, answer: r.answer }));
  }

  /** Accuracy of the last `n` drills of a kind, or null if there are none yet. */
  drillAccuracy(kind: string, n = 10): number | null {
    const rows = this.db.prepare('select correct, total from drills where kind = ? order by at desc, id desc limit ?').all(kind, n) as { correct: number; total: number }[];
    const total = rows.reduce((s, r) => s + r.total, 0);
    return total ? rows.reduce((s, r) => s + r.correct, 0) / total : null;
  }

  /** A first try at a guess-the-move position; false if the position was answered before (only the first counts). */
  /**
   * A guess-the-move answer, first try only. With it: the reply you expected (null: skipped), whether it was their
   * best, and a mistake's kind (idea, judgment, reading) and idea.
   */
  recordJudgment(j: { board: string; move: string; loss: number; ms: number; reply?: string | null; predicted?: boolean | null; kind?: string | null; idea?: string | null; lens?: { id: string; kind: 'decides' | 'decoy'; ok: boolean; labelled?: boolean }; endgame?: boolean; opening?: boolean; counted?: boolean | null }, now = new Date()): boolean {
    const bool = (b: boolean | null | undefined) => (b === undefined || b === null ? null : Number(b));
    return this.db.prepare('insert or ignore into judgments (board, at, move, loss, ms, reply, predicted, kind, idea, source, lens, lens_kind, lens_ok, lens_labelled, counted) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(j.board, now.toISOString(), j.move, j.loss, Math.round(j.ms), j.reply ?? null, bool(j.predicted), j.kind ?? null, j.idea ?? null,
        j.lens ? 'lens' : j.endgame ? 'endgame' : j.opening ? 'opening' : null, j.lens?.id ?? null, j.lens?.kind ?? null, bool(j.lens?.ok), j.lens ? Number(!!j.lens.labelled) : null, bool(j.counted)).changes > 0;
  }

  /** Opens a lens (once), in an arm of the comparison: B's way ('mixed') or labelled themed sets ('themed'). */
  openLens(id: string, now = new Date(), arm: 'mixed' | 'themed' = 'mixed') {
    this.db.prepare('insert or ignore into lenses (id, opened, arm) values (?, ?, ?)').run(id, now.toISOString(), arm);
  }

  /** The lenses opened so far, oldest first, with their arm. */
  openedLenses(): { id: string; opened: string; arm: 'mixed' | 'themed' }[] {
    return this.db.prepare('select id, opened, arm from lenses order by opened, rowid').all() as { id: string; opened: string; arm: 'mixed' | 'themed' }[];
  }

  /** Traced mistakes since `since` (an ISO time), in guess the move, lenses, endgames and games: kind, idea and loss. */
  mistakesSince(since: string): { kind: 'idea' | 'judgment' | 'reading'; idea: string | null; loss: number }[] {
    return this.db.prepare(`select kind, idea, loss, at from judgments where kind is not null and at >= ?
      union all select kind, idea, loss, at from game_mistakes where at >= ? order by at`).all(since, since) as { kind: 'idea' | 'judgment' | 'reading'; idea: string | null; loss: number }[];
  }

  /** Guess-the-move stream losses with their time, in order: the middlegame level's history. */
  streamLosses(): { loss: number; at: string }[] {
    return this.db.prepare('select loss, at from judgments where source is null order by at, rowid').all() as { loss: number; at: string }[];
  }

  /**
   * What you've done since `since` (an ISO time), by day and type: exercises answered and the time spent on them.
   * Types: unit practice, guess the move, lenses, endgames, openings, quick trials, warm-up drills (each drill counts
   * its questions). Coached games are counted apart: their length isn't recorded. An answer counts at most
   * ANSWER_CAP_MS: before answer timers stopped with the session's pause, a question left open counted hours.
   */
  activityByType(since: string): { day: string; type: string; n: number; ms: number }[] {
    const cap = ANSWER_CAP_MS;
    return this.db.prepare(`
      select substr(at, 1, 10) as day, 'practice' as type, count(*) as n, sum(min(ms, ${cap})) as ms from attempts where at >= ? group by day
      union all select substr(at, 1, 10), coalesce(source, 'guess'), count(*), sum(min(ms, ${cap})) from judgments where at >= ? group by 1, 2
      union all select substr(at, 1, 10), 'trial', count(*), sum(min(ms, ${cap})) from trials where at >= ? group by 1
      union all select substr(at, 1, 10), 'warm-up', sum(total), sum(ms) from drills where kind != 'endgame' and at >= ? group by 1
      union all select substr(finished, 1, 10), 'game', count(*), 0 from games where finished >= ? group by 1`).all(since, since, since, since, since) as { day: string; type: string; n: number; ms: number }[];
  }

  /** Replies you said you expected in guess the move, and how many were their best. */
  replyPredictions(): { given: number; right: number } {
    return this.db.prepare('select count(*) as given, coalesce(sum(predicted), 0) as right from judgments where reply is not null').get() as { given: number; right: number };
  }

  /** Quick trials answered, and right. */
  trialRecord(): { n: number; right: number } {
    return this.db.prepare('select count(*) as n, coalesce(sum(correct), 0) as right from trials').get() as { n: number; right: number };
  }

  /** Losses on opening positions (a natural sample), in order: the opening level's reading. */
  openingLosses(): number[] {
    return (this.db.prepare("select loss from judgments where source = 'opening' order by at, rowid").all() as { loss: number }[]).map((r) => r.loss);
  }

  /** Answers to endgame positions in order, with the empties left and whether your count was right (null: not given). */
  endgameAnswers(): { board: string; loss: number; empties: number; at: string; counted: boolean | null }[] {
    return (this.db.prepare("select board, loss, at, counted from judgments where source = 'endgame' order by at, rowid").all() as { board: string; loss: number; at: string; counted: number | null }[])
      .map((r) => ({ ...r, counted: r.counted === null ? null : r.counted === 1, empties: [...r.board.slice(0, 64)].filter((c) => c === '-').length }));
  }

  /** Answers to lens positions in order: which lens, a deciding position or a decoy, and whether it was got right. */
  lensAnswers(): { lens: string; kind: 'decides' | 'decoy'; ok: boolean; labelled: boolean; loss: number; ms: number; at: string }[] {
    return (this.db.prepare("select lens, lens_kind as kind, lens_ok as ok, lens_labelled as labelled, loss, ms, at from judgments where source = 'lens' order by at, rowid").all() as { lens: string; kind: 'decides' | 'decoy'; ok: number; labelled: number | null; loss: number; ms: number; at: string }[])
      .map((r) => ({ ...r, ok: r.ok === 1, labelled: r.labelled === 1 }));
  }

  /** A two-choice trial's answer, first try only. */
  recordTrial(t: { board: string; picked: string; correct: boolean; ms: number }, now = new Date()): boolean {
    return this.db.prepare('insert or ignore into trials (board, at, picked, correct, ms) values (?, ?, ?, ?, ?)')
      .run(t.board, now.toISOString(), t.picked, Number(t.correct), Math.round(t.ms)).changes > 0;
  }

  /** Trials answered before `date` (YYYY-MM-DD), so a day's plan stays the same as you answer. */
  trialsBefore(date: string): Set<string> {
    return new Set((this.db.prepare('select board from trials where at < ?').all(date) as { board: string }[]).map((r) => r.board));
  }

  trialCount(): number {
    return (this.db.prepare('select count(*) as n from trials').get() as { n: number }).n;
  }

  /** Guess-the-move answers in order, with their trace: what V5's levels and kinds read. */
  judgments(): { board: string; at: string; move: string; loss: number; reply: string | null; predicted: boolean | null; kind: string | null; idea: string | null }[] {
    return (this.db.prepare('select board, at, move, loss, reply, predicted, kind, idea from judgments order by at').all() as { board: string; at: string; move: string; loss: number; reply: string | null; predicted: number | null; kind: string | null; idea: string | null }[])
      .map((r) => ({ ...r, predicted: r.predicted === null ? null : r.predicted === 1 }));
  }

  /** Guess-the-move positions answered before `date` (YYYY-MM-DD, UTC). */
  judgedBefore(date: string): Set<string> {
    return new Set((this.db.prepare('select board from judgments where at < ?').all(date) as { board: string }[]).map((r) => r.board));
  }

  /** Discs lost on each guess-the-move position, oldest first. */
  /** Losses on the guess-the-move stream, the natural sample the level is read from (lens positions are chosen, so they don't count). */
  judgmentLosses(): number[] {
    return (this.db.prepare('select loss from judgments where source is null order by at, rowid').all() as { loss: number }[]).map((r) => r.loss);
  }

  getSetting(key: string): string | null {
    return (this.db.prepare('select value from settings where key = ?').get(key) as { value: string } | undefined)?.value ?? null;
  }

  setSetting(key: string, value: string) {
    this.db.prepare('insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value').run(key, value);
  }

  /** Answers per day for the last `days` days, for the streak and summary. */
  activity(days = 30): { day: string; attempts: number; correct: number }[] {
    return this.db.prepare(`select substr(at, 1, 10) as day, count(*) as attempts, sum(correct) as correct
      from attempts where at >= ? group by day order by day`).all(new Date(Date.now() - days * 864e5).toISOString()) as { day: string; attempts: number; correct: number }[];
  }

  close() {
    this.db.close();
  }
}

/** JSON turns the card's dates into strings; ts-fsrs needs Date objects back. */
function reviveCard(raw: Card): Card {
  return { ...raw, due: new Date(raw.due), last_review: raw.last_review ? new Date(raw.last_review) : undefined };
}
