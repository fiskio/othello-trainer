# Plan: openness for quiet moves, and edges in S2

2026-12-09 · Parent: [`../PLAN.md`](../PLAN.md) · Follows [`03-curriculum-s1-s2.md`](03-curriculum-s1-s2.md) and [`06-path-quality.md`](06-path-quality.md).

## Why
A review of the app as a beginner's tutor (taking the view of a national team coach) asked for three
curriculum changes:
1. Teach openness (開放度), the count Japanese clubs use, as the measure of a quiet move.
2. Teach evaporation (fewer discs early) as a result of quiet play, not a rule, because beginners over-apply it.
3. Bring edges forward: after learning corners, beginners lose games by grabbing edges.

Sessions stay at 20 minutes; shorter sessions were considered and dropped.

## The study
`scripts/lessons/measures.ts` compares simple counts with the engine on 300 self-play positions (14–44
discs, engine level 16). The quiet measures are compared among the moves earlier units allow (no
X-square, no corner handed over), in positions with no corner to take. Each row picks the move with
the lowest count and reports how far the engine rates it from the best move.

| Picks the move with the lowest… | Before 27 discs: avg loss | within 2 of best | 27–44 discs: avg loss | within 2 of best |
|---|---|---|---|---|
| openness | **3.0** | **53%** | **5.3** | **38%** |
| new frontier discs (the old `quiet` measure) | 4.5 | 24% | 5.8 | 29% |
| flips (the old `evaporation` idea) | 5.5 | 13% | 6.8 | 19% |
| replies left (mobility) | 5.7 | 28% | 6.0 | 35% |
| any allowed move, at random | 7.8 | 0% | 8.9 | 1% |

**Openness** is the number of empty squares next to the discs a move flips, each counted once. The
placed disc doesn't count. It is the best of the four, clearly so early in the game. "Fewest flips" is
the weakest: as a rule it picks a good move only about one time in eight before 27 discs.

Edge moves (985 on A- and B-squares, 459 on C-squares):

| A- and B-squares | share of bad moves (≥6 worse) | share of good moves (≤1 from best) | bad when flagged |
|---|---|---|---|
| any edge move | 62% of all edge moves are bad | 15% are good | |
| gives a corner now, or lets them force one in two | 10% | 8% | 72% |
| opens 3 or more squares | 80% | 46% | 70% |
| flips 3 or more | 50% | 28% | 76% |
| the quietest move on the board | 6% | 21% | 41% |

On A- and B-squares, corner threats explain few bad edge moves. Most bad edge moves are simply loud and
early. On C-squares the corner threat is the story: 55% of bad C-square moves let the opponent take the
corner now or force it within two moves, and 98% of the C-square moves that do so are bad.

## Changes
- **S1 unit 8 is now "Quiet moves: count the open squares"** (`quiet`, moved from S2 #13; it replaces
  `evaporation`, which is removed). The lesson:
  - defines openness;
  - works an example where d3 opens nothing and the greedy c5 flips three, opens six and is 15 discs worse;
  - has you count one move's open squares, then find the quietest move;
  - shows evaporation as a consequence, with a position where the fewest-flips move (f3, 1 flip,
    openness 4) is 7 discs worse than f4 (2 flips, openness 2).

  The practice runs easiest first:
  - click a move's open squares (14);
  - the quietest of three (10);
  - the quietest move on the board, with the engine agreeing (16);
  - early positions where the greedy move costs ≥6 and the quietest move is good (10).
- **S2 gains "Edges can wait"** (`edges`, after poison discs). An edge disc can still be flipped along the
  edge, and an early edge move usually opens squares. Judge an edge move by its openness, and look for a
  quiet move inside first. The lesson also shows a quiet edge move (e1, openness 0) that is best by 9
  discs, so the rule isn't "never".

  The practice uses positions where a loud edge move (openness ≥3, not a corner or C-square) costs ≥6
  and the quietest move inside is within 2 of best:
  - "which of these three" (12);
  - "find a good move", which accepts every move within 2 (38).
- **C-squares move from S3 to S2**, right after edges. When the opponent can take the corner at once,
  or force it within two moves, the practice notes and the coach now say so, naming the first move.
  This covers the 55% of bad C-square moves where it applies.
- **Coached games**: the `quiet` check uses openness; the `evaporation` check is gone, since early
  greedy moves are loud and the quiet check catches them. A new `edges` check stops a loud edge move
  (openness ≥3, ≥6 worse) when a quiet move inside is within 2 of best. Explanations in words compare
  openness instead of frontier discs and flips.
- **Opening principles** now look for the quiet move by openness, and skip moves that hand over a
  corner.

The order is now:
- **S1:** flips, passing, legal moves, corners, X-squares, threat check, mobility, **quiet moves**,
  corner in 2, the f5 opening.
- **S2:** stability, frontier, PQM, poison, **edges**, **C-squares**, wipeouts, opening principles,
  regions, counting, corner in 3.

## Checks
- Every lesson claim was rechecked at level 21 with `scripts/lessons/facts.ts`, which now prints
  openness and the open squares. Where the engine varies by a disc between runs, the wording is loose
  ("6 to 8 discs worse").
- The tests recompute every openness label and the green and red rings:
  - quiet: green is the quietest move; red is at least 2 open squares louder;
  - edges: green is the quietest move; red is every loud edge move.
- Further tests:
  - openness itself (`features.test.ts`);
  - the quiet and edges game checks on the lesson boards with level-21 values;
  - the openness explanation;
  - the generated items: answers recomputed, and every idea move accepted.
- Existing progress: a mastered `evaporation` stays in the database and is ignored. The real progress
  database predates the unit records, so nothing needs migrating.
