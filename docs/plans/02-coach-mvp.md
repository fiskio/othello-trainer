# Plan: Phase 1, the daily coach

Draft 2026-12-07 · Parent: [`../PLAN.md`](../PLAN.md) · Content: [`01-book-positions.md`](01-book-positions.md)

## Goal
One button, **"Start today's session"**, runs 20 minutes of training end to end, then schedules tomorrow.

| Block | Minutes | What |
|---|---|---|
| Warm-up | 2 | Board-vision drills: find every legal move; which discs flip |
| Review | 8 | Puzzles due today (spaced repetition), mistakes first |
| New | 6 | The next lesson step, then new puzzles on the concepts it unlocked |
| Endgame | 4 | Find the best move with few empty squares, solved exactly by the engine |

## Pieces
1. **Progress storage**: SQLite (`node:sqlite`, no native build), one file `data/private/progress.db`
   (gitignored: it's yours). Tables: `cards` (one per puzzle you've seen: FSRS state, due date),
   `attempts` (every answer: correct, time, move), `lessons` (completed steps), `drills` (vision results).
2. **Scheduling**: FSRS via `ts-fsrs`. A wrong answer is "Again", slow-but-right is "Hard", right is "Good",
   instant is "Easy" (time thresholds per task type).
3. **Puzzle trainer**: the bank's 240 puzzles. Click a move; right answers show what the engine says about
   the alternatives; wrong ones show the answer, the book's explanation note, and the evaluation of your move.
4. **Vision drills**: generated from the 625 book diagrams (real positions, not random ones). Scored on
   accuracy and speed; the difficulty (number of discs, time limit) adapts.
5. **Endgame block**: positions with 4–10 empties, taken from book diagrams or played forward from them with the
   engine, solved exactly (`level 60`). Start at 4 empties; add 2 after three clean sessions.
6. **Lessons for S1–S2** (knowledge-base levels L0–L2): short texts in my own words, the book diagrams
   that show the idea on the board, then 3–5 puzzles. Finishing a lesson unlocks its concepts for new puzzles.
7. **Session planner and summary**: builds the 20 minutes from the above, shows a summary at the end
   (accuracy per block, cards due tomorrow, streak).

## Order
1. Storage, scheduling, bank loading, session API (server).
2. "Train" tab: session flow and the puzzle trainer.
3. Vision drills.
4. Endgame block.
5. Lessons L0–L2.
6. Summary and progress per concept.

**Done when** you can open the app, press Start, go through all four blocks, see a summary, and find
tomorrow's reviews scheduled.

## Status (2026-12-07): all six steps built
- Server: `src/server/progress.ts` (SQLite + FSRS), `src/server/session.ts` (daily plan, endgame ladder,
  progress report), routes `/api/train/{session,attempt,drill,lesson,progress}`.
- UI: the **Train** tab (the app's default) in `src/web/train/`: start screen, the four timed blocks,
  summary with streak, reviews due by tomorrow and puzzles by topic.
- Lessons: 7 lessons (L0–L3 basics) in `src/core/lessons.ts`. The positions were built for the app, not
  taken from the books, so they're shareable. "Try it" answers are computed from the position (legal moves,
  flips, corners, safe moves, fewest replies, perfectly quiet move, wipeout survival) and tested. Every
  exercise was checked with the engine at level 21; where the rule's answer isn't the engine's best
  (taking stable discs on c1: +14 vs d6 +24), the explanation says so.
- Checks: 36 unit tests; `npm run smoke:train` clicks through a whole session in headless Chrome on a
  throwaway database, and the next day's plan brings the missed puzzles back for review.
- Not done yet: puzzle-specific time thresholds (all use 8 s for "Easy"); vision-drill time limits (only
  disc count adapts); endgame positions played forward from diagrams (only book diagrams are used, so the
  ladder tops out where the books run out of positions).
