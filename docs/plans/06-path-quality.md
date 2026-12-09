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
5. **Lessons tell more than they show**: one or two paragraphs and a single try; opening principles,
   counting and corner-in-3 had no board at all. The mobility try asked to count replies for 12 moves, and
   the evaporation and regions tries rejected a move the lesson's own idea points to.
6. **Yes/no units are weak evidence** (X-squares, C-squares): guessing gets half right, so 8 of 10 can be
   reached knowing only 60% of the answers, and someone guessing every answer masters the unit within its
   50 questions about half the time.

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

## Lessons: show, then try (2026-12-08)
Lesson boards can now label moves with a number and ring squares (good green, bad red, look-here amber).
Ten S1–S2 lessons were rewritten as a worked example, then one or two tries, easier first:

| Lesson | Worked example | Tries |
|---|---|---|
| Corners | – | take the corner; then a corner against a move flipping more |
| Before you move | h3 gives h1 although four other moves sit next to a corner | one move gives a corner (6 moves); two do, one by a flip (7) |
| Mobility | replies after each of 5 moves | fewest replies with 4 moves, then 5 (was 12) |
| Evaporation | flips per move; the greedy one 20 worse | the 1-flip move is best (the old try rejected it) |
| Corner in two | f8 opens the a1 diagonal; then each reply labelled a1 | force a corner, 5 replies (was 15) |
| Quiet moves | new frontier per move | 5 moves, then 15 |
| Opening principles | new frontier, edges ringed | first board and try |
| Regions | region size per move | every odd-region move is good (the old try rejected b7) |
| Counting | – | first try: two squares, which wins |
| Corner in three | – | first try: 2 replies to read |

Every claim was computed (`scripts/lessons/facts.ts`, engine level 21 or exact). Tests recompute every
label and every green or red ring (for some, that every qualifying square is ringed), check each try
accepts every move its unit's idea points to, and check the stated answers. Tests of
the coach and explanations now use their own boards (`src/core/test-boards.ts`), so rewriting a lesson
can't change what they test.

Then the rest of S1–S2 (2026-12-09): worked examples for how discs flip (one move, three directions),
finding every move (the diagonal move that's easy to miss, and a square that touches three discs but
isn't a move), stability (a corner line, and an edge disc that isn't stable), frontier (every disc
classified), perfectly quiet moves (the PQM against a one-flip move that gives three new moves), poison
(the disc that spoils a quiet move) and wipeouts (four moves that get you wiped out, two that don't).
Passing gains a second try where there is a move after all. Examples about discs hide the move dots.
Every S1–S2 lesson now has a worked example or at least two tries, except three with a single try: the
f5 opening, counting, and corner in three.

## Yes/no units: 9 of 10 (2026-12-08)
A unit whose questions are mostly two-answer (yes/no, good/bad move) is mastered at 9 of the last 10 first
tries (`MASTERY.passTwoWay`); today that's X-squares and C-squares, book puzzles included. Simulated over a
unit's 50 questions (known: share of answers the learner really knows, guessing the rest):

| Known | Typical unit, 20% guess, 8 of 10 | Yes/no, 8 of 10 (before) | Yes/no, 9 of 10 (now) |
|---|---|---|---|
| 0% | never | 51% master it, 26 tries | 16%, 29 tries |
| 40% | 59%, 26 tries | 98%, 16 tries | 82%, 23 tries |
| 60% | 98%, 18 tries | 100%, 12 tries | 98%, 17 tries |
| 80% | 100%, 11 tries | 100%, 10 tries | 100%, 12 tries |

From 60% known up, a yes/no unit now behaves like a typical one, at about one extra question for a
learner who knows the idea. 18 of 20 would be stricter than every other unit and double the minimum.
Converting to click-every questions wasn't needed: that form of the X-square question is the next unit
(the threat check), and the C-square question is the engine's judgement.

The X-squares lesson now works through the question its practice asks: two X-square moves, one handing
over the corner at once (the diagonal runs to an opponent disc), one safe for now (it runs to an empty
square) but still 21 discs worse.
