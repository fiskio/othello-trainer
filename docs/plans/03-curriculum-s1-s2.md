# Plan: the S1–S2 curriculum as mastery units

2026-12-07 · Parent: [`../PLAN.md`](../PLAN.md) · Follows the curriculum review of the same day.

## Why
The first curriculum had 7 lessons with 1–3 exercises each. It unlocked the next lesson on reading
the current one, never practised 7 of the concepts it taught, and ran out of new puzzles in about two weeks.

## Shape
- **Unit = one concept**: a short lesson, then practice positions, then a mastery check: **8 of your last 10
  first tries right**. Reviews of anything you've seen keep coming through spaced repetition.
- **One unit at a time.** The next unit's lesson appears in the session after you master the current one.
  If a unit runs out of unseen positions before you master it, it counts as done and its positions keep
  coming back in reviews.
- **New block**: about 60% from the current unit and 40% unseen positions from earlier units
  (interleaving). When few reviews are due, the New block takes the spare minutes.

## Units
Reordered on 2026-12-07 after a review (mobility comes right after corners, as in all three books; C-squares wait
for edges). Ids carry no stage, so units can move between stages without losing progress. Changed again on
2026-12-09 ([plan 07](07-openness-and-edges.md)): quiet moves, measured by openness, replace evaporation in S1;
a new edges unit and the C-squares join S2.

| | # | Unit (id) | Practice (computed unless marked *engine*) |
|---|---|---|---|
| S1 | 1 | How discs flip (`flips`) | Click every disc a move flips |
| | 2 | Passing, the end, and the score (`passing`) | Play a move or pass; pick the final score (empty squares go to the winner) |
| | 3 | Finding every move (`legal-moves`) | Click every legal move (+ Fang's) |
| | 4 | Corners (`corners`) | Take the corner when it's right (*engine*: the corner is within 2 discs of best) (+ book) |
| | 5 | X-squares (`x-squares`) | "After this X-square, could they take the corner?" Yes/No, half and half |
| | 6 | Before you move: what does it give? (`threat-check`) | Click every move that lets the opponent take a corner |
| | 7 | Mobility (`mobility`) | The move leaving the fewest replies (*engine* agrees) (+ book) |
| | 8 | Quiet moves: count the open squares (`quiet`) | Click a move's open squares; the quietest of three, then of all; early positions where the greedy move is ≥6 worse (*engine*) |
| | 9 | Take a corner in 2 (`corner-in-2`) | Rose's "in 2" puzzles + generated ones (exact search) |
| | 10 | Your opening: f5 and the three replies (`opening-f5`) | Good moves in the first plies (*engine* with its opening book) |
| | 11 | Choosing a move: three questions (`checklist`) | Mixed positions: no corner given or X-square, then the quietest (a quiet corner first; late, fewest replies); *engine* agrees ([08](08-choosing-a-move.md)) |
| S2 | 12 | Stable discs (`stability`) | Click every stable disc of the side to move |
| | 13 | Frontier discs and walls (`frontier`) | Click every frontier disc of the side to move |
| | 14 | Perfectly quiet moves (`pqm`) | Find the PQM (*engine* agrees) (+ Fang) |
| | 15 | Poison discs (`poison`) | Click the disc that makes a would-be quiet move loud |
| | 16 | Edges can wait (`edges`) | A loud edge move costs ≥6 and the quietest move inside is good (*engine*) |
| | 17 | C-squares (`c-squares`) | "After it, can they take or force the corner?" (computed, half yes); "is it good?" (*engine*: good ≤1 from best and passes the three questions, bad ≥6 and fails one; 13 bad, 7 good) |
| | 18 | Not getting wiped out (`wipeouts`) | Survive (+ Fang) |
| | 19 | Opening principles (`opening-principles`) | Good moves in plies 5–16 with a clear gap (*engine*) (+ book) |
| | 20 | Regions and the last move (`regions`) | Click every move into an odd region; then best move where the fewest-replies moves tie and parity decides (*exact*, [08](08-choosing-a-move.md)) |
| | 21 | Counting 2–4 empties (`counting`) | Pick the final score after perfect play (*exact*) (+ Fang) |
| | 22 | Take a corner in 3 (`corner-in-3`) | Rose's 81 "in 3" puzzles + generated ones |

Reviews, and earlier units mixed into the New block, don't show the unit's name: recognising which idea
applies is part of the exercise.

## Pieces
1. `src/core/features.ts`: stable discs (a sound lower bound: full lines and stable neighbours),
   frontier discs, empty regions, poison discs.
2. `src/core/practice.ts`: one rule set for lessons and generated practice (answer squares, which squares
   are clickable, the ghost move).
3. `scripts/practice/selfplay.ts`: noisy engine self-play (level 8, softmax over move values) gives
   realistic positions; `scripts/practice/build.ts` turns them into practice items per unit, checks the
   judgment ones at level 18 (exact at ≤14 empties) and writes `data/practice/items.json` (committed:
   engine-made, not from the books, so the app works without the private book bank).
4. Book puzzles get a unit from their task and concepts; Rose's take-a-corner puzzles move from L8
   "corner attack" to a new **reading** concept (in 2 → S1, in 3 → S2).
5. Progress: lessons read, mastered units; mastery recomputed on every answer.
6. UI: one puzzle card handles moves, passes, square sets and multiple choice. The summary shows the path.
7. Skill tree: add threat check, evaporation, reading, and an L10 for practical play (time, tournaments,
   game review), which S6 needs.

## Status (2026-12-07): built
- 600 noisy self-play games (level 8) gave 32,456 positions, 400 passes and 600 finished games.
  `build.ts` made **983 practice items**: 50 for most units; 30 for the f5 opening (its whole tree to
  move 5); 32 + Rose's 81 for take a corner in 3; 21 + Fang's 8 for wipeouts (from extra
  evaporating-vs-greedy games, since engine games rarely get that low). With the books, 143 book
  puzzles join them: 1,126 items across the 21 units.
- Every rule-based item is recomputed by the tests; judgment items keep only clear engine verdicts.
- Lessons: 21, with 19 "try it" steps. The new examples come from generated items, and their claims
  were rechecked at level 21 (margins worded loosely where the engine varies by a disc between runs).
- Simulated learners on the real bank (same planner, mastery and FSRS): right 95% of the time → S1–S2
  in 51 days; 85% → 54 days (a new unit every 2–3 days); 70% → 93 days, with wipeouts ending as "done"
  (ran out of positions) rather than mastered. No unit stalls.
- Open: S3+ units; the S1/S2 gates that need games (corner give-aways, bot levels) wait for game import.
