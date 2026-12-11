# A coach's second review: from the learner's own record

2026-12-11 · Parent: [`../PLAN.md`](../PLAN.md) · Follows [12-coach-review](12-coach-review.md).

The first review played the app on scratch databases. This one starts from the learner's real record: the first two
sessions (10 and 11 December, 49 answers, 9 endgames), read from a copy.

## What the record showed
In "click every legal move", 2 of 7 positions were right on the first try. The mistakes weren't random:

| | Found | |
|---|---|---|
| Moves that flip along a row or column | 26 of 26 | |
| Moves that flip only along diagonals | 15 of 22 | all 7 misses |
| Squares given that weren't moves | 6 | all the other side's moves, and only when Black was to move |

- About 46% of the legal moves in those positions flip only along diagonals. If the misses were random, all 7 being
  diagonal would happen about 4 times in 1,000.
- Each position took 21–62 seconds. Strong players see every move in a few seconds.
- In the endgame, at 4 empties, 4 of 9 tries lost 6–8 discs. In 3 of those 4 the reply had been predicted
  correctly: one line was read, but the alternatives weren't compared. The count-the-final-score step from the
  first review is aimed at exactly this, so it stays as it is for now.

## Findings, most important first

| # | Finding | Change | Status |
|---|---|---|---|
| 1 | A wrong "click every legal move" got "Missed 3, 2 wrong (green right, amber missed, red wrong)": where, not why. Whose move it is was in words only | A click on any empty square after checking says why it is or isn't a move: the line it flips, drawn on the board, or "c1 is White's move, not Black's: it would flip c2 for White", or "flips nothing", or "isn't next to any White disc". The answer's pattern is named: the other side's moves given, moves missed along diagonals. A disc beside each question shows whose move it is (`src/core/vision.ts`, `src/web/train/Vision.tsx`) | Done |
| 1b | Nothing carried the pattern from one answer to the next | The last 10 answers (unit questions, their reviews and the placement check, from the answers kept with every attempt; warm-up drills, now kept in a `vision` table) are counted by kind of move. While they show diagonals found 15 or more points less often than rows and columns (and below 90%), or the other side's moves given, the focus is named before each such question and as the coach's note's "Work on". New questions, reviews and warm-up boards for "click every legal move" come from the half richest in diagonal-only moves. Once the answers no longer show it, the focus lifts (`src/server/vision.ts`) | Done |
| 2 | Coached games always showed the legal-move dots, so games never practised finding the moves; and the first game waited until an idea was active in games | Once the legal-moves unit is done, no dots: every empty square takes a click, and one that isn't a move says why, with the line drawn when it's the other side's. A game counts those clicks and names them at the end. A checkbox brings the dots back. With a training wheel on, a first click shows what the move gives and a second plays it, since a preview on hover would show which squares are moves. Game days now start once the rules units are done, as plain games (`src/web/coach/CoachView.tsx`, `gameDay` in `src/server/session.ts`) | Done |
| 3 | Reviews go to what's known. The next session had 12 reviews (8 of its 20 minutes), 4 of them on passing, where 14 of 15 answers were right; nearly every answer becomes a card (40 cards from 49 answers) | For the rules, one review per idea per session; a quick right first try makes no card; the minutes go to the weakest skill | Open |
| 4 | Accuracy isn't fluency: the unit passes on 8 of the last 10 whatever the time | Measure time to find every move in the warm-up after the unit, aiming at a few seconds | Open |
| 5 | Endgames at 4 empties: one line read, the alternatives not compared | The count step from the first review addresses this; see whether it works first | Watch |

## Further ahead
- Reviewing a game pasted from FlipSight already exists. Once S1 is done, the coach's note should ask for a few games
  a week against people, pasted in for review.
- The first over-the-board tournament should be a milestone on the Progress page.

## Notes on what changed
- **Diagonal-only** means every line the move flips along is a diagonal. A move flipping along a diagonal and a row
  counts as a row or column move: it can be seen without the diagonal.
- **Why the turn shows twice.** The question already said "Black to move"; the disc beside it, and naming the other
  side's moves when they're given, are what a coach adds when the words were missed.
- **Nothing measured changes.** Unit mastery, the warm-up's accuracy and the levels read the same answers as before;
  the focus only picks which positions come next and what's said about them.
