# 08 · Choosing a move, corners that can wait, and C-squares

Each unit teaches one idea in positions picked so that idea decides. In a game several apply at once, so
a learner needs an order. This change measures which of the S1–S2 ideas actually help choose a move, in
what order, and corrects two lessons the measurements contradicted.

## How it was measured

- `scripts/lessons/checklist.ts` runs a move checklist, and variants with a step removed, moved or added,
  on sampled positions, and compares each pick with the engine (level 16, exact with ≤14 empty). Tied
  picks are averaged.
- `scripts/lessons/cx.ts` scores every corner, C-square and X-square move next to an empty corner,
  with features of each (corner given now or in two, openness, edge play), and checks whether a passed-up
  corner was still there a move later.
- `scripts/lessons/gaps.ts` looks at middlegame positions where the checklist loses ≥4 discs: what is
  the engine's move doing instead?
- Two position sets: **engine games** (`data/practice/positions.json`, level 8 at temperature 2–4) and
  **beginner-level games** (`selfplay.ts 300 8` → `positions-t8.json`, every move at temperature 8, the
  coached bot at strength 1). Both are gitignored and rebuilt by the scripts.

## Results

Average discs lost per move, and how often the pick is within 2 discs of best (600 positions each):

| Checklist | Beginner-level | Engine games |
|---|---|---|
| **As taught** (below) | **3.8 · 55%** | **4.4 · 53%** |
| Same steps, with openness→replies tie-breaks | 3.6 · 57% | 4.2 · 55% |
| Corner first, then the rest | 3.8 · 55% | 4.3 · 54% |
| Openness alone | 6.5 · 46% | 7.2 · 44% |
| Replies (mobility) alone | 6.7 · 42% | 7.5 · 40% |
| Fewest flips alone | 9.0 · 31% | 9.8 · 28% |
| A random legal move | 10.8 · 23% | 11.2 · 22% |

What each step is worth (full checklist with the step removed):

- **No X-square**: 0.5–1.1 discs a move. **Openness** as the final measure: 1.2–1.3 (replies instead is
  clearly worse early: 5.4–5.8 vs 2.8–3.2 discs in the opening).
- **No corner given**: 0.1–0.3. **Corner handling**: 0.1–0.4 (below).
- **Late, count replies** (≤13 empty): 0–0.5 in the endgame. Replies alone beat openness alone late
  (3.6–5.1 vs 6.3–6.7) but lose early.
- **No gain as general filters**: a C-square step, the odd-region (parity) step, preferring a perfectly
  quiet move, "edges wait" on top of openness, and corner-in-2. Each is ±0.2. They matter in the positions
  their units pick, not as rules for every move. (Parity was slightly *negative* on beginner-level
  positions: a question for the regions unit.)

Corner, C- and X-square moves (≤1 from best = good, ≥6 worse = bad):

| | Moves | Good | Bad |
|---|---|---|---|
| Corner (beginner-level) | 293 | 42% | 37% |
| Corner (engine games) | 172 | 44% | 33% |
| … opening ≥4 more squares than the quietest move | 15% | 16–19% | 58–61% |
| C-square next to an empty corner | 1,438–1,531 | 6–7% | 84–87% |
| … corner at once (45–49% of them) | | 2–4% | 89–93% |
| … corner forced within 2 (11–12%) | | 1–7% | 86–94% |
| … neither, but they can play on that edge (78–86% of the rest) | | 6–8% | 81–86% |
| X-square next to an empty corner | 1,229–1,521 | 4–5% | 90–93% |

When the engine preferred a non-corner move to an available corner (2+ discs better, beginner-level), the
corner was still there to take after that move and the opponent's best reply in **95%** (97 of 102).

Where the checklist still fails (middlegame, engine games, 116 positions losing ≥4): the engine's move is
a C- or X-square 36% of the time (the checklist's pick 1%), takes away the opponent's best square 28%
(16%), and leaves the opponent's quietest reply louder 26% (9%). Those are S3 material: edges and tempo
(L4), defence and access (L5).

## Changes

- **New S1 unit 11, "Choosing a move: three questions"** (`checklist`, `checklist()` in `ideas.ts`):
  1. Cross out moves that give a corner the opponent couldn't take before, and X-squares next to an empty corner.
  2. Of the rest, the quietest. A corner counts if it opens at most 2 more than the quietest; a louder one can wait.
  3. With 13 or fewer empty squares, the move leaving the fewest replies instead.

  The lesson has a skipped quiet X-square (b2, 31 worse), a corner that waits (a1 17 worse; still there
  after any reply), a late position where replies beat openness (f5, 22 better than the quietest), and
  two tries. Practice: 50 engine-checked positions in fixed shares (15 where the quietest move is
  crossed out, 8 quiet corners, 8 corners that wait, 10 late, 9 plain). The checklist's moves are within
  2 of best, at most half the moves are accepted, and no crossed-out move is.
- **Corners lesson**: "usually beats" → "often beats", and a closing note that a corner usually stays
  available, pointing to the new unit. The practice is unchanged: corners stay the answer where they are.
- **C-squares lesson rewritten.** It claimed C-squares "are often fine" and "usually safe when your own
  discs fill the edge"; the data says 6 in 7 cost 6+ discs (joining your own edge discs: still 68–74%
  bad). New lesson: the three questions (corner now, corner in two, play on that edge), with a quiet
  C-square that gives a1 (46 worse), one that gives no corner but leaves an edge move (15 worse), and a
  good one that closes a corner threat and makes a six-disc edge (best by 20).
- **C-squares practice**: 30 computed "after it, can they take or force the corner?" (half yes), and 20
  judgments (13 bad, 7 good; was 25/25) kept only where the three questions and the engine agree.

## Regions: parity as the tie-break on replies

The checklist study hinted that parity hurt on beginner-level positions, but its endgame sample was small
(72–98 positions). `scripts/lessons/parity.ts` measures it properly: 600 positions per set with 4–14 empty
squares and moves into both odd and even regions, scored against perfect play.

| Rule | Beginner-level | Engine games |
|---|---|---|
| Into an odd region | 7.1 · 47% | 8.6 · 46% |
| Into an even region | 10.4 · 28% | 12.5 · 24% |
| Fewest replies (checklist question 3) | 5.0 · 57% | 6.3 · 53% |
| **Fewest replies, ties broken by parity** | **4.3 · 60%** | **5.6 · 57%** |
| Parity first, then fewest replies | 4.3 · 59% | 5.7 · 58% |
| Odd only if the opponent can also play there | 7.0 · 47% | 8.7 · 44% |
| Late checklist (safe, corner, replies) | 4.9 · 57% | 5.0 · 59% |
| … with parity breaking reply ties | 4.6 · 59% | 4.7 · 62% |
| A random legal move | 9.1 · 36% | 10.9 · 33% |

A best move is in an odd region in 70–73% of these positions. Parity is a real guide, but weaker than
counting replies; the two together beat either. Restricting it to regions the opponent can reach
(anti-parity) adds nothing.

Changes: the regions unit now adds parity to the checklist's third question ("fewest replies; when moves
tie, into an odd region"; `regionMoves()` in `ideas.ts`, used by the practice tests and tries). The lesson
quotes the numbers, notes that its worked example agrees on both counts, and has three tries: click every
move into an odd region (new rule `odd-regions`), the d8 position (all three moves leave 8 replies), and a
new one (a6 and h7 tie on 6 replies; a6 into a three-square region, best by 16). Practice: 20 "click every
move into an odd region", and 30 positions where the fewest-replies moves tie, none is crossed out by the
checklist, every odd one is good and every even one loses 4+ (was: 50 where every odd move was good). The
coach's regions explanation now says whether the replies agreed or tied.

## Next

S3 units from the gaps above: safe C-squares and edge play (L4), and "what does the opponent want?"
(take away their best square, L5).
