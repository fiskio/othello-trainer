# Plan: a learning path that tests what it teaches

2026-12-08 · Parent: [`../PLAN.md`](../PLAN.md) · Follows [`05`](05-teaching-loop.md).

## Why
An audit of S1–S2, read as a beginner and measured on the generated questions, found:

1. **Some questions didn't test the idea they teach.** Evaporation and opening principles asked for the
   engine's best move (within 2 discs), usually 2 moves out of about 11. Playing exactly what the lesson
   teaches (flip few discs, play quietly, leave few replies) was accepted only 20–37% of the time, while
   mastery needs 80%. A unit you can't master only ends when all 50 of its questions have been tried, so a
   learner who had understood evaporation would have failed most of it for a week. Regions was partly
   affected (59%), corners slightly (93%: a second corner was sometimes bad).
2. **Wipeouts could be passed by luck**: 68% of moves survived, so clicking anything usually worked.
3. **Mobility and quiet moves were counting chores**: about 10 legal moves each, and in 37 of 50 mobility
   questions (48 of 50 quiet) the answer beat the next move by a single reply or frontier disc.
4. **No progression within a unit**: new questions came in random order, so the first try after a lesson
   could be a 44-disc board with 17 moves.
5. **Lessons tell more than they show**: one or two paragraphs and a single try; opening principles had no
   board. (Next: [`07`](07-lessons.md), not yet written.)
6. **Yes/no units are weak evidence** (X-squares, C-squares): a 70% learner passes 8 of 10 by chance 38% of
   the time. (Not yet addressed.)

## What changed
- **Each unit's idea, as moves** (`src/core/ideas.ts`): the moves a learner who took the unit would pick.
  Corners: any corner. Evaporation: the fewest flips among moves that aren't X-squares and don't hand over
  a corner. Opening principles: the quietest move off the edges. Regions: any move into an odd region.
  Mobility and quiet: the rule's own answer.
- **Questions built so the idea decides** (`scripts/practice/build.ts`): every idea move must be accepted,
  and the tempting alternative must cost (greedy evaporation move ≥6 discs worse; for opening principles,
  a third of the moves ≥6 worse; for regions, an even-region move ≥4 worse, exact, and at most half the
  moves accepted; for corners, every corner accepted and nothing else). A test checks every generated
  question: the idea is always accepted.
- **Wipeouts** are asked as "click every move that would let them wipe you out" (rule `wiped`), like the
  threat check: random clicking can't pass it. ("At most a third survive" left only 5 positions.)
- **Mobility and quiet**: 4–7 legal moves and a clear winner (at least 2 replies or frontier discs better
  than any other move), and 10 easier "which of these three moves…" questions in each, with the three
  moves marked on the board (`targets` can name candidate squares).
- **Easy first** (`ramp` in `src/server/session.ts`): a unit's new questions are sorted by how much they
  ask (choices or moves to weigh, squares to click, how full the board is). Your first try gets the
  easiest; each try after moves the pick 5 percentiles up, to the 80th by your 20th try. Mastery is then
  earned on medium questions, and the hardest come back later in reviews and the mix.

## Status (2026-12-08): built
Measured on the generated questions (`idea ok`: how often following the idea is accepted; `random`: how
often a random click is; legal moves on average):

| Unit | idea ok, before → after | random, before → after | legal moves | answer beats the next move by ≥2 |
|---|---|---|---|---|
| Corners | 93% → 100% | 17% → 16% | 7.1 → 7.4 | |
| Mobility | 100% | 11% → 17% | 10.5 → 6.8 | 26% → 100% of full questions |
| Evaporation | 28% → 100% | 20% → 26% | 10.8 → 8.9 | |
| Quiet moves | 100% | 10% → 16% | 10.7 → 7.0 | 4% → 100% of full questions |
| Wipeouts | – | 68% → ~0 (click every losing move) | 5.5 → 5.2 | |
| Opening principles | 38% → 100% | 19% → 23% | 9.6 → 9.5 | |
| Regions | 59% → 100% | 24% → 31% | 5.0 → 5.2 | |

Random clicks pass a little more often in mobility and quiet because the boards have fewer moves and a
fifth of the questions are three-move comparisons; at 17% a random clicker passes 8 of 10 about once in
30,000. (The comparisons only weigh their three marked moves, which differ by at least 3.)

- Tests: every question accepts its idea; wipeouts can't be guessed and regions accept at most half the
  moves; the easy-to-hard ramp.
- Not yet: richer lessons (next), and yes/no units (X-squares, C-squares).
