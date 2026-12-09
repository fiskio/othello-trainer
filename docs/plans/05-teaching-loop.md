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
   active in games, if no coached game was finished today, your last session had none, and at most two
   of your last six sessions did: three in any seven sessions. It counts sessions, not calendar days,
   so days off don't turn most sessions into games (with a calendar rule, a five-day week was 60%
   games). It's decided at the day's first plan and kept for the day. In the session the game has
   no time limit, resumes an unfinished game, counts one finished earlier today, and the summary shows
   the result, ideas spotted and missed, and the average loss.
5. **Reviews test the idea, not the board.** A due card is shown as another position from the same
   unit: one with no card of its own and not in today's plan, preferably never answered, otherwise the
   one answered longest ago (at least two weeks back). If there's none, the card's own position comes
   back. The answer reschedules the original card (`attempts.card_id` records which), the stand-in gets
   no card, and it counts as seen, so New won't offer it again. Openings (`opening-f5`), positions from
   your games, and book puzzles outside the curriculum are still shown exactly: there, remembering the
   position is the point, or there's nothing to swap in.

## Status (2026-12-07): built
- Tests: 85 (explainer on lesson positions and a generated threat-check item; placement pass, fail and
  skip; game review with a stand-in engine). `npm run smoke:train` now takes the quick check
  (`SKIP_PLACEMENT=1` starts from the beginning; `ENDGAME_FAIL=1` makes every endgame solve fail, which
  must skip those questions rather than count them wrong); `npm run smoke:coach` checks the review appears.
- If the engine can't solve an endgame question, it's skipped: it doesn't count towards the endgame
  level, and a session where all of them are skipped leaves the level and streak as they were.
- Game days (2026-12-07): a test of the schedule (kept for the day, never right after a game session,
  three in seven sessions, days off not counted, never while nothing is active or the placement check is
  pending). A simulated typical beginner masters the 21 units in about 13 weeks training daily (40
  game days), or 17–18 weeks training five days a week (about 2 games a week).
  `SESSION=1 npm run smoke:coach` plays a game day from the Train tab through to the summary.
- Fresh reviews (2026-12-07): a test with stand-ins, exact repeats, answers rescheduling the original
  card, a stand-in that has its own card or was answered yesterday being skipped, and one rested for
  two weeks being used again. Checked in the browser: two due corners cards were shown as two other
  corners positions, and the answers rescheduled the originals.
- Training wheels (2026-12-09, `src/core/wheels.ts`): in coached games, hovering a move shows the
  opponent's replies after it (small discs in their colour, and a count) and rings any corner it gives
  away. They fade by unit, not by game record: corners stay on until the threat check is mastered in
  training, replies until mobility is, then both are off by default so the games can show whether the
  habit stuck. A checkbox turns either back on (remembered in the browser). While one shows, the coach
  still judges and stops you, but the checks it gives away aren't recorded: corners covers threat-check,
  X- and C-squares; replies covers mobility and perfectly quiet moves. Fading on the game record instead
  would let the wheels inflate the very record that turns them off. Tests: defaults, which checks are
  covered (all real units with game checks), the preview. Checked against the server: the same missed
  h3 was recorded with no wheels or replies showing, and not with corners showing.
- Strength trend (2026-12-09, `src/core/trend.ts`, `src/web/GameTrend.tsx`): discs lost per move in
  each reviewed coached game as a dot, and the 5-game average as a line, which starts at the fifth game
  so it always averages five. The headline compares the last five games with the five before (or the
  games there are, from the sixth). It calls a change of 1 disc or more per move "down" or "up"; less
  is "about the same", because one game's loss swings by a few discs. When the loss isn't falling and
  the bot is stronger than it was, it says so, since a stronger bot can push the loss up. Shown on the
  Coached game start screen, after a game (from the second), and in the day's summary. Hover or arrow
  keys give each game's loss, average, date, result and bot; "Show as a table" lists every game with
  the coach checks spotted. The plot appears from the second game, and the last 40 games are drawn.
