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
| 4 | Lenses cover corners, mobility and quiet moves, and parity. Edge fights decide games from about 1600 up: wedges, unbalanced edges, Stoner traps, C-square swindles, free moves, tempo | Lenses for edge structures, each with a detector and decoys; say when a move gives or spends a free move | Open |
| 5 | On a decoy, "You weren't fooled" showed in green after a move that lost 10 discs | Only a good move (within 2 discs) is praised: "You avoided it, but h2 loses 4 discs too". The lens measurement is unchanged | Done |
| 6 | The student sees the experiment's language: "B's way", "lens", "decoy", "band", "aim 84%", the comparison table | The session ends with a coach's note: what went well, the one thing to work on (what cost the most discs this week, with the check that saves them), and what's next (`src/web/train/CoachNote.tsx`). The levels, lens tables and the comparison fold under "Details". "B's way" is now "mixed practice" | Done |

### Smaller findings
- **Day one** (done): after "Start from the beginning", the warm-up asked for every legal move on a board with about
  20 discs, before the lesson on how discs flip. The warm-up now waits until the three rules units are done, and its
  2 minutes go to the other blocks.
- **The reply you expect** (done) could be skipped. It's now required: change your move if it changes your mind.

Still open:
- **Coached games** stop you on every miss, which is right at first. By S2 you need full games with no hints, on a
  clock, both colours equally, reviewed afterwards.
- **Guess the move through whole master games** (PLAN module 8). Single positions lose the story of how a strong
  player sets up parity or tempo.
- **Reading in your head:** show a position, give 2–4 moves as text without updating the board, then ask a question
  about the result.
- **From about 1500:** rated games against people, with automatic import.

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
