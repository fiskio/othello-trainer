# Review: what's built, remeasured on every rated game

2026-12-10 · Parent: [`../PLAN.md`](../PLAN.md) · Follows [09](09-curriculum-review.md).

## Why
Doc 09 set the direction: daily tracks measured on the WOF scale, with judgment built first. Since then three pieces
went in: guess the move, edge values in its feedback, and the edge drill. Before building more, this review:
- refits the WOF scale on far more games, and tests it on individual players;
- checks every answer key the app teaches against tournament positions it wasn't built from;
- asks whether each piece changes decisions players get wrong, not just whether its answers are right;
- remeasures the numbers the plan rests on, and challenges the assumptions behind them (§8).

Figures are from 937 labelled games; labelling continues, and rerunning the scripts named in each section updates
them.

## What's built, and what it rests on
| Piece | What it does | Finding |
|---|---|---|
| S1–S2 units (22) | Rules and concepts: lessons, puzzles, mastery gates, spaced reviews | Sound as basics, worth about WOF 1100 applied perfectly (09, study 2). Practice positions come from engine self-play, not human games |
| Guess the move | 8 middlegame positions a day from tournament games; level on the WOF scale | Scale refitted (§1); level-16 answer key checked (§2); the pool is as hard as players' own positions (§7) |
| Edge values in feedback | The edge before and after, and its typical change | Sound. Near-equal values are now called equal |
| Edge drill | 4 edge questions a day | **First version: 13 of 68 common questions taught the wrong answer.** Rebuilt and now right 84% of the time, **but worth almost nothing to a human player** (§3) |
| Endgame block | Exact positions, a ladder from 4 empties | Not on the WOF scale; positions aren't from human games |
| Coached games | A bot at 5 strengths that adapts to results | Steps of 340–610 points; its phases are out of step; its set-up moves aren't calibrated (§6) |
| Openings | f5 and the three replies | One line deep. A repertoire is worth more the stronger the opposition (§5) |

## 1. The WOF scale, on every rated player
`scripts/lessons/rated.ts`, `scale.ts`, `measure.ts`.
- **Before:** 250 games, 50 per band, both players in the same band: five points. Two halves of those games
  disagreed by about 120 rating points, so the scale itself was uncertain by roughly ±60.
- **Now:**
  - 937 WTHOR games of 2022–2025, every position valued at level 16 (exact in the last 16 empties).
  - Every rated player counts, whoever they played: 1,847 rated player-games, 499 players.
  - Per phase, loss against rating is fitted as a smooth curve: exp of a quadratic, a log-link GLM on each
    player-game's total.
  - Uncertainty comes from resampling players, since one player's games aren't independent.
- **Players are matched to the rating list more carefully.**
  - WTHOR cuts names at 19 characters and writes "v/d" for "van den". That had left 8% of rated player-games
    unmatched, including some of the strongest players.
  - 93 names are listed twice with different ratings, and the last one had won. Names whose ratings differ by 50+
    points are now treated as two people and left unrated.
  - Rated player-games in 2022–2025: 18,701 (was 17,752).

| Middlegame, discs lost per move | 900 | 1100 | 1300 | 1500 | 1700 | 1900 | 2100 | 2300 | 2500 |
|---|---|---|---|---|---|---|---|---|---|
| Fitted curve | 5.55 | 5.07 | 4.46 | 3.79 | 3.10 | 2.45 | 1.87 | 1.37 | 0.97 |
| The scale's own uncertainty (SD, rating points) | 253 | 50 | 29 | 26 | 21 | 14 | 14 | 29 | 50 |

**Against the old five points:**
- Between 1400 and 2000 the old points sit on the new curve: 4.26 at 1393, 3.18 at 1669 and 2.24 at 1960 become
  4.15, 3.21 and 2.27. So doc 09's mid-range conclusions stand. Study 7's "a year of examples plus 3 moves of
  reading" still reads 1890.
- At the ends the old scale was off:
  - the top point (1.49 at 2293) is now 1.39;
  - the bottom one (6.17 at 961) is now 5.42. Players rated 800 to 1200 all lose about 5–6 discs.
- **The scale's own uncertainty is ±14–29 points from 1300 to 2300**, against roughly ±60.
- **The target moves.** Players rated 2150 lose 1.73 discs a middlegame move (doc 09 used about 1.9). Doc 09's best
  modelled path, 100,000 positions with 3 moves of reading, loses 2.18: about 1990.

**Does a player's own middlegame give their rating?** Curves are fitted on half the players and tested on the
other half; 55 players have 150+ middlegame moves.
- **From about 1600 up, yes:** error 85–110 RMS from all of a player's moves.
- **From 1300 to 1599, roughly:** error 182 RMS; 3 of 12 players come out "below 1300".
- **Below 1300, no.** The curve is flat there, and players under 1300 come out about 400 points too high.
- **Ratings spread about 180 points around a level the app would show.** That spread is the openings, the endgame,
  the clock and the rating system, not the measurement.
  - From 150 random moves the error is 238 RMS.
  - A range from the positions alone (the app's old range) covered the real rating 67% of the time. With the spread
    added, 92%.

**More moves, not more phases.** The same players, with the same number of moves:

| Moves read | Error, RMS (rating points) | 90% within |
|---|---|---|
| 60 middlegame moves / 60 from every phase | 252 / 259 | – |
| 150 middlegame moves / 150 from every phase | 216 / 218 | – |
| Every move of 1 game (about 28) | 352 | ±560 |
| Every move of 5 games | 205 | ±330 |
| Every move of 10 games | 188 | ±270 |

- An earlier draft said a game's moves give a rating to ±76. That came from 11 players with 400+ moves each.
- One game says almost nothing. Ten games are about as good as 150 guess-the-move positions.
- Moves from every phase are no better than middlegame moves.

**Ratings are a 2026 snapshot**, so a player who improved since a game is rated too high for it.
- Each year's middlegame against the curve, in rating points: 2022 +23, 2023 +2, 2024 −7, 2025 −6.
- No year is off (every 90% interval spans zero).

**What changed in the app:**
- `src/core/wof-scale.ts` is generated by `scale.ts`, and `judgment.ts` reads levels off its curve. Past the
  fitted ratings, the curve carries on along its slope.
- The 90% range adds the scale's uncertainty, and the summary states the spread (about 180).
- Below 1300 the app shows discs lost per move and "below WOF 1300", with the loss that marks 1300 (4.46).
- Curves for the opening, the endgame and all moves are exported too, for the tracks to come.

## 2. Is level 16 a good answer key?
`scripts/lessons/depth.ts`. Forty guess-the-move positions, revalued at level 21:
- level 16's best move is still best in 93% of them (37 of 40); when it isn't, it loses 2.0 discs;
- a move's loss shifts by 1.2 discs on average, with no bias (−0.1);
- the "good move" verdict (loss ≤ 2) agrees for 97% of the 405 moves.

Good enough as a key and as a yardstick. The players were scored with the same level, so the scale absorbs what
error there is. The feedback now calls the values the engine's estimate.

## 3. The edge drill: right, but is it worth anything?
`scripts/lessons/drillpick.ts`, `holdout.ts`, `drillvalue.ts`.

**Is it right?**
- *Method:* every question is matched on held-out middlegame positions (2022–2025, level 16) where the side to
  move has exactly that edge and both choices can be played. The engine's verdict is compared with the drill's
  answer. The drill was built on 2015–2021 (level 10).
- **The first version** answered by the larger value change. It was right 72% of the time:
  - 48% when the values were 2–4 discs apart;
  - 77% at 4–8 discs apart;
  - 92% at 8+ discs apart.
  - 13 of its 68 common questions were usually wrong.
- **A second trap:** "leaving the edge" meant the best move elsewhere. Almost any single move loses to that, so
  "leave it" won 90% of the time. That would have taught that edge moves are uniquely bad.
- **Rebuilt:**
  - The answer is the tournament record. "Leave the edge" means the quietest move elsewhere.
  - A question is kept when one choice was better in 75%+ of 30+ cases. Since this check, it also has to hold in
    2022–2025, at 65%+ where there are 30+ cases. One question was dropped by that rule: right 79% in training,
    59% later.
  - Now 133 questions, right in 84% of 66,826 held-out cases. Without the 709 boards that also occur in training,
    83%.
  - Every answer agrees with the edge values, so the feedback can say why.

**Is it worth anything?** That depends on whether it changes decisions people get wrong. In the 18,745 pool
positions, each decision a question covers was scored against what the tournament player actually played.

| Kind of question | Decisions a position | Worse choice played by: a random move | S2 rules bot | Players, <1200 … 2100+ |
|---|---|---|---|---|
| "Don't play this edge square" (118 questions) | 2.47 | 9% | 2% | 1% in every band |
| "Play the edge move, not your quietest move elsewhere" (15) | 0.06 | 19% | 42% | 15%, 12%, 18%, 17%, 25% |

| If players followed every answer that applies | <1200 | 1200–1499 | 1500–1799 | 1800–2099 | 2100+ |
|---|---|---|---|---|---|
| Discs saved a middlegame move | 0.03 | 0.01 | −0.03 | −0.13 | −0.30 |
| … from "don't play this edge square" | 0.05 | 0.04 | 0.02 | −0.08 | −0.08 |
| … from "play the edge move" | −0.02 | −0.03 | −0.04 | −0.05 | −0.22 |

- Tournament players at every level already avoid the squares the drill warns against.
- When they choose differently from the drill, they are usually right about that position. Following its answers
  costs discs from 1500 up, and the "play the edge move" answers cost discs at every level.
- For a player who knows only the S1–S2 rules, the drill is worth more: 5.06 → 4.88 discs a middlegame move. That
  is still below 1300, where the scale can't place it.
- For comparison, the step between neighbouring bands is 0.6–1.6 discs a middlegame move.

So the drill is now correct, but it adds little beyond what the rules and ordinary play already give. **A right
answer key isn't enough: content has to change a decision the learner would otherwise get wrong.** The test for
any content from now on is the discs it would save on real players' moves at the learner's level.

The hold-out experiment the first draft proposed can't work. At a 1% base rate, a month of practice holds about 6
such moves.

## 4. Where the discs go
`scripts/lessons/phases.ts`. 1,881 rated player-games; the opening is the first 8 moves each.

| Discs lost per game, per player | <1200 | 1200–1499 | 1500–1799 | 1800–2099 | 2100+ |
|---|---|---|---|---|---|
| Opening | 25.4 | 15.0 | 10.3 | 6.1 | 3.7 |
| Middlegame | 77.4 | 60.9 | 47.2 | 33.2 | 22.9 |
| Last 14 empties | 15.2 | 13.8 | 11.2 | 9.0 | 5.8 |

| Step | Discs a game | Opening | Middlegame | Endgame |
|---|---|---|---|---|
| <1200 → 1200–1499 | 28.3 | 37% | 58% | 5% |
| 1200–1499 → 1500–1799 | 20.9 | 22% | 65% | 12% |
| 1500–1799 → 1800–2099 | 20.5 | 21% | 69% | 10% |
| 1800–2099 → 2100+ | 15.8 | 15% | 65% | 21% |

- **The middlegame is 58–69% of every step**, more than doc 09's 52%: doc 09's opening ran to 26 discs, so part of
  it was middlegame.
- **The opening matters most at the start** (about a third of the first step), **the endgame at the end** (a fifth
  of the last).

## 5. Openings: how far does a repertoire reach?
`phases.ts`; coverage by band on all 9,605 rated games.
- *Method:* positions in the first 8 moves each are ranked by frequency in half the games, and scored on the other
  half. Every game is stored starting f5, so symmetry doesn't split positions.

| Best move known in the N commonest positions | 30 | 100 | 300 |
|---|---|---|---|
| Share of all opening moves covered | 45% | 54% | 62% |
| … of moves by players under 1200 | 35% | 39% | 45% |
| … of moves by players rated 2100+ | 49% | 59% | 67% |
| Opening loss a move, 1500–1799 (none known: 1.29) | 1.14 | 1.03 | 0.93 |
| Opening loss a move, 2100+ (none known: 0.46) | 0.34 | 0.29 | 0.26 |

- **A repertoire reaches further the stronger the opposition.** Beginners and their opponents leave known positions
  early, so a repertoire pays most near the target level.
- Even at 2100+, a third of opening moves are outside the 300 commonest positions, so openings need judgment as
  well as memory.

## 6. The coach bot on the WOF scale
`scripts/lessons/coachcal.ts`, `coachwof.ts`.
- *Method:* the bot's ordinary moves (softmax over level-8 values), scored with level-16 values on 3,044 positions
  of rated games.

| Temperature | Opening | Middlegame | Last 14 | All moves |
|---|---|---|---|---|
| 8 (strength 1) | 670 | 720 | 1190 | 800 |
| 6 | 930 | 1240 | 1590 | 1210 |
| 5 (strength 2) | 1080 | 1450 | 1810 | 1410 |
| 4 | 1260 | 1670 | 2070 | 1630 |
| 3 (strength 3) | 1480 | 1930 | 2380 | 1880 |
| 2 | 1800 | 2220 | 2790 | 2190 |
| 1.5 (strength 4) | 2000 | 2380 | 3000 | 2380 |
| 0.5 (strength 5) | 2460 | 2660 | 3000 | 2720 |

- **Steps of 340–610 points.** A learner who outgrows strength 2 meets a player 470 points stronger.
- **Its phases are out of step.** At strength 2 it opens like 1080, plays the middlegame like 1450 and the endgame
  like 1810.
- **Its set-ups aren't in this table.** Up to 5 times a game the bot gives up to 10 discs (24 for corner units) to
  create a test of a unit. So it plays weaker than the table, by an amount not yet measured.
- Scores at the ends saturate (300 and 3000 mean "off the scale").

## 7. The guess-the-move pool
`scripts/lessons/difficulty.ts`.
- No position repeats, even rotated or reflected, so every first try is fresh.
- **The pool is as hard as players' own positions.** A learner is scored on positions from games of every level,
  but read on a curve fitted on each player's own positions.
  - Measured with fixed policies, the pool is within 2% as hard as each band's own positions from 1200 up, which
    biases a reading by 20 points at most.
  - It is 9% harder than the positions of players under 1200, but that's below the floor.
  - Doc 09 found the same.
- **25% of positions have a second-best move within a disc of the best.** The feedback calls any move within 2
  discs "close", which suits the level-16 key's 1.2-disc noise.

## 8. Assumptions, challenged
`challenge.ts`, `measure.ts`, `difficulty.ts`, `holdout.ts`.

| Assumption | Test | Verdict |
|---|---|---|
| Discs lost is the right currency | Refit with loss in expected score, a logistic with 8 discs ≈ 73% | **Holds.** Discs separate ratings 1.5–6× better per move, most at the low end |
| Lopsided positions blur the measure | Refit on balanced positions only (result within ±12 discs; 60% of moves) | **No.** Same players, same moves: no better (259 against 250 RMS) |
| The pool is as hard as players' own positions | Fixed policies on both (§7) | **Holds** from 1200 up |
| A rating means the same play everywhere | Each country's middlegame against the curve | **Partly not.** Japan +54, Turkey +158, Korea −107, Russia −67 (positive: they play below their rating). Britain −30, with an interval from −189 to +136 (12 players). Faster clocks in some events could explain part; WTHOR can't tell |
| Every phase measures a player better than the middlegame | Same players, same moves (§1) | **No.** The earlier "±76" was a sample of 11 |
| An answer key that's right is worth teaching | Discs players would save by following it (§3) | **No.** The drill is right 84% of the time and worth about nothing |
| Daily time should follow the discs lost | – | **Untested.** What matters is rating gained per minute, which nothing measures yet. Also, game days (up to 3 in 7) have no guess the move, and about half of a coached game's moves are middlegame |
| Reading can wait until after judgment | Doc 09, study 7: each alone stalls near 1700; together, 1890 | **Contradicts the plan's order.** It was last |
| The scale's floor is 1300 | Individual players by band (§1) | **Holds**, but 1300–1599 is only roughly measured |

## Issues, by how much they matter
1. **Reading has no track,** though doc 09 measured it as half of what the middlegame needs.
2. **The edge drill spends a minute a day on mistakes players don't make** (§3).
3. **The coach bot is badly calibrated for a learner,** on up to 3 sessions in 7 (§6).
4. **The endgame block isn't measured** and doesn't use human positions. The labelled games hold exact values for
   every endgame position of 937 rated games, and there's a curve to read them on.
5. **Nothing checks practice against play.** Games can only be read as a trend over 10+ (§1).
6. **The data is thin where it matters for a beginner and for individuals:**
   - 264 labelled player-games under 1300 (1,340 exist in 2022–2025);
   - 55 players for the individual test;
   - one 2026 rating snapshot.
7. **Openings are one line deep** (§5); they matter more later in the path.

**Fixed in this pass:**
- The drill's wrong answers.
- The scale's sample, range, spread and floor.
- Player matching.
- Reviews due counted cards for items the app no longer serves: the drill's dropped questions would have inflated
  "reviews due by tomorrow" forever.
- The answer screen called engine estimates exact.

## Plan
**Step 0: done in this review, not yet committed.**
- The scale refitted, with an honest range, the spread and a floor.
- The edge drill rebuilt on tournament records, and opened after quiet moves.
- Near-equal edge values described as equal.
- Player matching and the due count fixed.
- Docs, README and tests updated.

**1. Reading, inside guess the move first.**
- After an answer, show the opponent's best reply to the move the learner chose, and what it costs. Every position
  becomes a reading exercise at no extra time; the server already runs the engine.
- Then a reading track: puzzles graded by depth (doc 09).
- *Measure:* first-try loss on positions where the best move only shows after the reply (level 1 and level 16
  disagree), against the rest.

**2. The edge drill only for learners who make its mistakes.**
- Count, in the learner's own guess-the-move answers, how often they play a square the drill warns against.
- Serve the drill only while that is well above players' 1% (say 3%+ over 100 decisions).
- Drop the 15 "play the edge move" questions: following them costs discs at every level.
- Its minute goes to guess the move.
- *Measure:* the learner's rate on those decisions, which the drill should bring to about 1%.

**3. Calibrate the coach bot per phase.**
- One temperature per phase, to play each at a target rating: for 1400, about 3.3 in the opening, 5.2 in the
  middlegame and 7 in the endgame.
- Nine strengths from about 800 to 2400, in steps of 200.
- Measure and limit the discs its set-ups give away.
- *Measure:* each strength's loss per phase in self-play against its target; the learner's results should settle
  near even.

**4. The endgame on real positions, measured.**
- Serve the last 14 empties of rated games at the ladder's depth.
- Score discs lost, not just solved or not, and read the level on the endgame curve.

**5. Session time, set by measurement rather than disc shares.**
- Once S1 is done: guess the move 10 minutes (16 positions), endgame 4, reviews and short S2 vocabulary lessons 4,
  warm-up 2. Keep a few positions on game days too.
- Track loss against positions answered, so that later changes rest on the learner's own rate of improvement.

**6. More data.**
- Label the rest of 2022–2025 (8,700 games, one to two days of CPU). That's 5× the data under 1300 and many more
  players for the individual test.
- Ratings at the time of each game. WOF's player pages list each player's rating every June and December, which
  would remove the snapshot problem and make 2015–2021 (12,300 more rated games) usable. This needs WOF's lists
  (ask them), or fetching 1,000–2,500 player pages from their site.

**7. A move profile of coached games, as a trend.** Loss per phase over the last 10+ games, on the curves (±270 at
10 games). This checks that practice reaches play; one game says almost nothing.

**8. Openings:** a repertoire from what 2100+ players choose, growing from 30 to 300 positions, and guess-the-move
positions from the first 8 moves, on the opening curve. It belongs later in the path.

**No more rule units.** New content has to show, on real players' moves at the learner's level, that it saves
discs.
