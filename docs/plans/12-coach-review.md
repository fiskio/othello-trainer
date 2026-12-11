# A coach's review of the app

2026-12-11 · Parent: [`../PLAN.md`](../PLAN.md) · Follows [11-shaping](11-shaping.md).

The app was played through twice on scratch databases: as a new player, and as one who has finished S1. Mostly bad
moves were played, to read the feedback on mistakes. It was reviewed the way a strong player and coach would.

## Verdict
- **As a measuring instrument it is strong:**
  - real tournament positions, every move valued in discs;
  - a level on the WOF scale;
  - the habit of naming the reply you expect.
- **As a teacher it is weaker.** It says *that* a move lost 8 discs, and roughly *what kind* of mistake it was. In
  most positions it didn't say *why* in terms you could use at the board next time.
- **Three things that separate 1500 from 2150 are thin:** endgame counting, edges and tempo, and openings as systems.

## Findings, most important first

| # | Finding | Change | Status |
|---|---|---|---|
| 1 | About 60% of mistakes (the trace's own estimate) got only "Judgment" or "Reading" and no reason. The edge panel showed typical edge values (+0.7 discs), a number nobody plays by | Every mistake shows your move and the best one side by side, with a sentence on the difference that matters most (`src/core/compare.ts`, `src/web/train/Compare.tsx`). Typical edge values only show when they back the best move by 2+ discs | Done |
| 2 | Endgames asked for the first move only, which can be guessed at 5 empties; counting wasn't checked; the ladder stops at 14 | You count the final score before the values show, then play it to the end against perfect play (`src/web/train/playOn.ts`). Solved, for the ladder, only when the move, the count and the finish are all perfect | Done, except raising the cap |
| 3 | Openings are single positions with no names. "f6: the best move" followed by "your repertoire move: d6, learn it" reads as a contradiction | Two repertoire lines a session, played from move 1, one as each colour; their moves are drawn as often as 2100+ players choose them; the opening's name shows as you reach it; a missed move becomes a review card (`src/server/openingLines.ts`, `src/web/train/OpeningLine.tsx`). An equally good move is now called that, not a miss | Done, except one sentence per line on its idea, which needs writing by hand |
| 4 | Lenses cover corners, mobility and quiet moves, and parity. Edge fights decide games from about 1600 up: wedges, unbalanced edges, Stoner traps, C-square swindles, free moves, tempo | Two L4 lenses admitted after measuring six candidates (below): free moves, and taking over an edge. The comparison under "Why" names a free move when the best move is one. Then the Stoner trap, at L8; swindles measured too small | Done |
| 5 | On a decoy, "You weren't fooled" showed in green after a move that lost 10 discs | Only a good move (within 2 discs) is praised: "You avoided it, but h2 loses 4 discs too". The lens measurement is unchanged | Done |
| 6 | The student sees the experiment's language: "B's way", "lens", "decoy", "band", "aim 84%", the comparison table | The session ends with a coach's note: what went well, the one thing to work on (what cost the most discs this week, with the check that saves them), and what's next (`src/web/train/CoachNote.tsx`). The levels, lens tables and the comparison fold under "Details". "B's way" is now "mixed practice" | Done |

### Smaller findings
- **Day one** (done): after "Start from the beginning", the warm-up asked for every legal move on a board with about
  20 discs, before the lesson on how discs flip. The warm-up now waits until the three rules units are done, and its
  2 minutes go to the other blocks.
- **The reply you expect** (done) could be skipped. It's now required: change your move if it changes your mind.

- **Coached games** (done) stopped you on every miss, which is right at first. Once S1 is done they're played as in a
  tournament by default:
  - no hints and no training wheels;
  - a 15-minute clock for your moves, which never stops you;
  - what you spotted and missed shown at the end.

  Every check still counts, now as a genuine first try, and a miss still becomes a review card. A checkbox brings
  hints back. Playing both colours equally is still up to you.

- **Master games** (done): each "Keep going" round after S1 opens with the next 8 moves of a whole tournament game
  between two players rated 2300+ (81 games, from the labelled rated games). You guess the winner's moves; after
  each, you see the master's move, every move's value, and your move against theirs side by side. The game carries
  on across rounds. What's kept is how often you matched, and the discs your guesses lost against the master's. None
  of it counts towards a level: these aren't a natural sample of positions.

- **Reading in your head** (done): every third warm-up drill lists a few moves and numbers their squares on the board
  without playing them; you click every legal move in the position they reach, and the board then shows it. The
  depth starts at 2 moves, goes up one after two warm-ups with every one right, down one after a warm-up with none
  right, from 1 to 6.

Still open:
- **From about 1500:** rated games against people, with automatic import.

## Edge and tempo lenses, measured
Candidates were measured as `scripts/practice/lenses.ts` measures the admitted lenses, on the 4,000 labelled rated
games: the positions where the idea decides (its moves within a disc of best on average, every other move more than
2 worse) and where it misleads, and its worth. Worth is the discs a move a band would save by finding the idea's move
wherever it decides. The measuring script reproduced the builder's numbers for mobility and parity exactly.

| Candidate (discs a move) | <1200 | 1200–1499 | 1500–1799 | 1800–2099 | 2100+ | |
|---|---|---|---|---|---|---|
| Free move: they can't play there, it opens nothing for them, gives no corner | 0.37 | 0.25 | 0.15 | 0.11 | 0.07 | admitted |
| … of which with no perfectly quiet move among them | 0.23 | 0.17 | 0.10 | 0.07 | 0.05 | so it isn't PQM again |
| Taking over an edge: flips their discs along an edge, gives no corner | 0.32 | 0.19 | 0.14 | 0.10 | 0.05 | admitted |
| Edge move improving the typical edge value by 2+ | 0.21 | 0.14 | 0.10 | 0.07 | 0.04 | same moves, can't be seen at the board |
| Wedge between two of their edge discs | 0.06 | 0.03 | 0.02 | 0.02 | 0.02 | not admitted |
| Making a balanced edge | 0.02 | 0.03 | 0.01 | 0.01 | 0.01 | not admitted |
| Leaving them no safe move | 0.06 | 0.04 | 0.03 | 0.02 | 0.01 | not admitted |
| *Admitted for comparison: perfectly quiet* | 0.38 | 0.21 | 0.13 | 0.09 | 0.05 | |
| *Regions (endgame)* | 0.19 | 0.13 | 0.10 | 0.07 | 0.04 | |

- **Where they fit.** Both new lenses sit in the books' order at L4, between the L2 lenses (mobility, quiet,
  perfectly quiet) and the L7 ones (regions, parity).
- **Supply.** Each has 600 positions where it decides and 600 where it misleads. It misleads about five times as often
  as it decides for free moves, and two and a half times for edge takeovers, in the middlegame.
- **The rebuild left the existing lenses alone.** Their rates and worth came out unchanged.
- **Wedges are still weak.** This confirms spike B4. Edge *structure* by itself is worth little; taking an edge over,
  and keeping a free move, are what pay.

## Tesuji: the Stoner trap and swindles, measured
Measured the same way, after the edge lenses. The script reproduced the builder's corner-in-2 numbers to within
0.001.

| Candidate (discs a move) | <1200 | 1200–1499 | 1500–1799 | 1800–2099 | 2100+ | |
|---|---|---|---|---|---|---|
| Stoner trap: an X-square next to an empty corner that forces you a corner within 3 of your moves | 0.07 | 0.09 | 0.05 | 0.03 | 0.02 | admitted below 1800 |
| Swindle: into a two-square region whose other square they then can't reach, but you can | 0.03 | 0.01 | 0.01 | 0.01 | 0.01 | not admitted |
| *Corner in 2 (admitted)* | 0.10 | 0.07 | 0.04 | 0.03 | 0.02 | |

- **Players miss the Stoner trap where it decides.** Middlegame players rated 1500–1799 find it 49% of the time;
  2100+ players 76%.
- **It misleads about twelve times as often as it decides.** Players reject it there 96% of the time, so the lens is
  mostly about finding it.
- **Where it sits.** It's the last lens, at L8, after parity.
- **Who gets it.** The lens builder gives it 0.029 at 1800–2099, just under the 0.03 bar, so it opens only for
  players below 1800, by the same per-band rule as every lens.
- **What the detector doesn't check.** It doesn't check that you hold the diagonal, as the book's trap does. It asks
  whether a corner follows whatever they reply, even if they take one too.
- **Swindles are rare and found easily.** In the endgame, players find them 86–93% of the time from 1200 up.

## Keep as it is
- Real positions valued in discs, and the WOF level.
- The reply you expect, and "Play it out".
- Ideas taught as where they decide and where they mislead.
- The rule that nothing gets in unless it saves discs.

## Notes on what changed
- **The side-by-side counts:**
  - the opponent's moves after each move, and how many are safe (open no new corner for you);
  - their best reply;
  - your moves after that reply, and how many are safe;
  - the empty squares each move opens;
  - corners taken or given;
  - from 14 empties down, the size of the region it plays into.

  The rows are counted from the board; only the replies come from the engine.
  - It costs one extra search for the best move's reply: two more searches per mistake shown in a game review.
  - The headline sentence picks the first of these that favours the best move:
    1. you must pass after your move but not after the best;
    2. 2+ more safe moves after the reply;
    3. 2+ fewer safe moves for them;
    4. 2+ fewer open squares;
    5. odd region against even.

    Each is skipped if the reasons above it already said it. When nothing simple favours the best move, it says so.
- **Endgame measurement is unchanged.** The endgame level still reads the first move's loss against the bands, so
  it stays comparable with them. The count and the finish change only what counts as solved for the ladder.
