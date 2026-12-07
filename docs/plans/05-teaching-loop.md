# Plan: explain, place, review

2026-12-07 · Parent: [`../PLAN.md`](../PLAN.md) · Follows a fresh-eyes review from a beginner's point of view.

## Why
The tutor mostly taught by testing. A beginner who knows the rules spent about five days on the rules units
before the first real idea (corners). Many wrong answers showed only engine numbers, and after a game only
the ideas already taught were commented on.

## What
1. **Every wrong move answer is explained in words** (`src/core/explain.ts`). The right move is compared
   with yours on things computed from the position: a corner taken or handed over (named by the X- or
   C-square that did it), a wipeout, a forced corner, region parity, a perfectly quiet move, the
   opponent's replies, new frontier discs, discs flipped early. Up to two reasons, the current unit's idea
   first, then the engine's numbers. When no simple feature explains it, it says so rather than guessing.
   It also explains C-square questions, wrong endgame moves, and comes with a one-time note on how to count
   before your first endgame.
2. **Placement check on the first visit**: 9 questions, 3 each on flips, passing and the score, and
   finding every move. A unit with at most one wrong answer counts as mastered and stays out of the New
   block's mix. "Start from the beginning" skips the check. It's offered only once.
3. **Game review** after each coached game: every move of yours is rated (level 12, exact with ≤14 empty
   squares), the five worst are re-rated at level 18, and the three worst (at least 4 discs) are
   explained, with the idea named and placed on your path ("you'll learn this in unit 7"). Mistakes about
   an idea you've been taught become review cards. The average loss per move is stored and compared with
   the last game.
4. **Game days**: about three sessions a week are a coached game. Warm-up, at most 6 reviews, then the
   game and its review, with no new material and no endgame block. A day is a game day once some idea is
   active in games, if no coached game was finished today or yesterday and fewer than three in the last
   seven days. It's decided at the day's first plan and kept for the day. In the session the game has
   no time limit, resumes an unfinished game, counts one finished earlier today, and the summary shows
   the result, ideas spotted and missed, and the average loss.

## Status (2026-12-07): built
- Tests: 85 (explainer on lesson positions and a generated threat-check item; placement pass, fail and
  skip; game review with a stand-in engine). `npm run smoke:train` now takes the quick check
  (`SKIP_PLACEMENT=1` starts from the beginning; `ENDGAME_FAIL=1` makes every endgame solve fail, which
  must skip those questions rather than count them wrong); `npm run smoke:coach` checks the review appears.
- If the engine can't solve an endgame question, it's skipped: it doesn't count towards the endgame
  level, and a session where all of them are skipped leaves the level and streak as they were.
- Game days (2026-12-07): a test of the schedule (kept for the day, not after a game yesterday, at most
  three in seven days, never while nothing is active or the placement check is pending).
  `SESSION=1 npm run smoke:coach` plays a game day from the Train tab through to the summary.
- Not yet: reviews of the same idea on fresh positions, optional "what does this move give" overlays,
  and a trend view of average loss over games.
