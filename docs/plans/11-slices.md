---
shaping: true
---

# The method: slices

2026-12-10 · Shaping: [11-shaping](11-shaping.md) (Detail B has the full affordance tables) · Frame: [11-frame](11-frame.md)

Shape B in nine vertical slices. Each ends in something you can see in the app, in build order.
- Affordance IDs (U, N, S) are Detail B's.
- **Wires to later slices** are stubs until those slices land.
- **Background:** labelling the rest of 2022–2025 (one to two days of CPU) feeds S7–S10 as it goes. It isn't a
  slice; it only makes the pools bigger.

## Summary

| # | Slice | Parts | Demo |
|---|-------|-------|------|
| V1 ✅ | Answer, reply and trace | B2, B3, B10 | Pick a move and the reply you expect. See their real reply, whether you predicted it, and the mistake's kind (idea, judgment or reading); step through the refutation of a reading mistake. A judgment miss doesn't become a card |
| V2 ✅ | Two-choice trials | B12 | A "Quick trials" block: 20 real mistakes by players at your level or the band above, 5–10 seconds each, with accuracy |
| V3 ✅ | Lenses with decoys | B4, B5 | After S1, "fewest replies" opens: a short lesson, then mixed unlabelled positions where it decides or misleads; the reveal says which; mastery bars against the next band. The edge drill and S2 units leave the path |
| V4 ✅ | Real endgames, in discs | B6 | The endgame block serves last-14 positions from rated games at your ladder depth, each scored in discs, with an endgame level |
| V5 ✅ | Levels and stages | B9 (level), B11 | The done screen shows your level and stage per skill, the open lenses, and this week's discs by kind |
| V6 ✅ | Planner and keep going | B9 (planner), R1 | Today's minutes follow where your discs go, by phase and kind; "Keep going" serves more for as long as you like |
| V7 ✅ | Games feed the trace | B8 | Paste a FlipSight game (moves, your colour, the bot): the review labels each mistake's kind, and its misses join your reviews. Coached games too |
| V8 ✅ | Openings | B7 | At the openings stage, an opening block: positions from the first 8 moves, your repertoire move, what 2100+ players chose, an opening level |
| V9 ✅ | The comparison | B13, B9 (own profile) | The summary shows which ideas train B's way and which as themed puzzles, and each one's loss against minutes; and whether your own mistakes steer yet |

## V1: Answer, reply and trace ✅

**Built.** `src/server/trace.ts` (with tests) and `JudgmentItem`, checked in the browser and against a scratch database. With answers 5 discs worse than best, 23 mistakes traced to 12 ideas, 7 reading and 4 judgment, and 9 became review cards (7 reading, 2 perfectly quiet moves): about one new card a day at 8 positions.


| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U3 | `JudgmentItem` | board: pick a move | click | → U4 | — |
| U4 | `JudgmentItem` | the reply you expect, or skip | click | → N2 | — |
| U5 | `JudgmentItem` | soft clock, if switched on | render | — | — |
| U8 | `JudgmentItem` | kind: idea, judgment or reading | render | — | — |
| U10 | `JudgmentItem` | their best reply, and whether you predicted it | render | — | — |
| U11 | `JudgmentItem` | Play it out | click | → N4 | — |
| N2 | `main.ts` | `POST /api/train/judgment`, with the expected reply | call | → N3, → N6, → N9, → S3 | → U7, U8, U10 |
| N3 | `trace.ts` | `traceMistake()` | call | → N5, → N6 | → N2 |
| N4 | `trace.ts`, `main.ts` | `bestLine()` behind `POST /api/train/line` | call | → N6 | → U11 |
| N9 | `trace.ts` | review cap | call | → S1 | — |
| S3 | `progress.ts` | `judgments`, gaining the expected reply, whether it was their best, and the mistake's kind and idea (migrated in place) | write | — | → N19 |

## V2: Two-choice trials ✅

**Built.**
- `scripts/practice/trials.ts` builds 8,977 trials from the labelled games (1,121–2,225 per band), leaving out the guess-the-move pool's positions.
- `pickTrials()` and the planner serve 15 a session (2 minutes, taken from New) from players at your level or the band above.
- `TrialItem` moves on by itself after a right answer and shows why after a wrong one.
- Tested, and checked in the browser through a whole session.


| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U17 | `TrialItem` | pick one of two marked moves | click | → N8 | — |
| U18 | `TrialItem` | result, why, auto-advance; count and accuracy | render | — | — |
| N8 | `main.ts` | `POST /api/train/trial` | call | → S13 | → U18 |
| S13 | `progress.ts` | `trials` table | write | — | → N1 |
| N21 | `scripts/practice/trials.ts` | trial builder: mistakes of more than 2 discs, by the mover's band | run | → S9 | — |
| S9 | — | `data/practice/trials.json` | — | — | → N1 |
| N1 | `session.ts` | `planSession()`: a trials block at your band | call | — | → P1 |

## V3: Lenses with decoys ✅

**Built.**
- **Catalogue and positions.** `src/core/lenses.ts` defines 8 lenses in the books' order: take the corner, what your
  move gives, corner in two, fewest replies, quietest, perfectly quiet, and late regions and parity.
  `scripts/practice/lenses.ts` takes 600 deciding and 600 decoy positions for each from the labelled games, with each
  band's find and avoid rates and the worth of recognition.
- **Opening and mastery.** `src/server/lenses.ts` opens them once S1 is done, skipping any worth under 0.03 discs a
  move at your band. (Since 2026-12-13 each opens once the S1 unit it builds on is mastered, corners after Corners,
  mobility after Mobility, taking the earlier units' share of New until S1 is done; on a decoy the idea's move is
  compared with the best, so the reveal shows why it misleads. Since the same day they open most valuable at your band
  first, not in the books' order: below 1200 mobility is worth 0.89 discs a move and the corner lenses 0.08–0.10, and
  in the books' order the three corner lenses stood five or six weeks in front of mobility.) A lens is mastered at the next band's rates over the last 20 positions of each kind. Practice
  mixes half from the newest lens with the older ones, and alternates the two kinds.
- **Screens.** Lens answers are kept apart from the stream that measures the level. The lesson card shows a position
  the lens decides and a decoy; the done screen shows each lens against its aims.
- **Retired.** The edge drill (`EdgeDrill.tsx` removed; its key and scripts are kept as research), and the S2 units
  leave the path.


| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U13 | `LensLesson` | a newly opened idea | click | → U14 | — |
| U14 | `JudgmentItem` (lens mode) | lens position, idea not named | click | → N2 | — |
| U15 | `JudgmentItem` (lens mode) | reveal: decided or decoy | render | — | — |
| U16 | `LensProgress` | found where it decides, rejected on decoys, against the next band | render | — | — |
| N7 | `lenses.ts` | lens picker | call | — | → N1 |
| N16 | `lenses.ts` | lens state; opens the next idea in the books' order | call | → S6 | → U16 |
| N21 | `scripts/practice/lenses.ts` | deciding and decoy positions per idea, with band rates (from `tracer.ts`) | run | → S8 | — |
| S6 | `progress.ts` | `lenses` table | write | — | → N7, → N16 |
| S8 | — | `data/practice/lenses.json` | — | — | → N7 |
| U37 | `EdgeDrillItem` | the edge drill | — | retired | — |
| U30 | `Path` | S1 units only | render | — | — |

## V4: Real endgames, in discs ✅

**Built.**
- **Positions.** `scripts/practice/endgames.ts` takes 13,000 last-14 positions of the labelled games with exact values,
  1,000 per number of empties, leaving out positions used elsewhere. With them come each band's discs lost a move at
  each depth.
- **The block.** It serves three unseen positions within one empty square of the ladder, through the guess-the-move
  item in endgame mode: the expected reply, the kind of mistake, and "Play it out" to the end. Only a perfect move
  counts as solved for the ladder.
- **The level.** `endgameLevel()` reads your last 30 answers near the ladder's depth (15 at least) against what each
  band loses at those depths, interpolating between bands. The endgame curve isn't used, because it mixes all depths.
- **Fallback.** Plain boards solved as you answer remain only when there is no endgame file.
- **Measurement.** Endgame answers are kept apart from the middlegame level.


| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U19 | `EndgameItem` | play the position out | click | → N20 | — |
| U20 | `EndgameItem` | discs lost; endgame level | render | — | — |
| N20 | `session.ts` | `recordEndgame()` in discs | call | → S3, → S5 | → U20 |
| N21 | `scripts/practice/endgames.ts` | last-14 positions of rated games, exact values | run | → S10 | — |
| S10 | — | `data/practice/endgames.json` | — | — | → N1 |

## V5: Levels and stages ✅

**Built.**
- **Stages.** `src/server/stages.ts` has five stages by band. A stage sets how far "Play it out" shows: 4 moves, 6
  from 1500, 8 from 1800. The endgame ladder keeps setting its own depth from results, and lenses are admitted by
  level.
- **The report.** `progressReport()` gives a stage per skill (middlegame from the stream; endgame from
  `endgameLevel()`; openings come with V8), and this week's traced mistakes by kind with the ideas named most.
- **The done screen.** Its "Your level" part now covers the middlegame, endgame and openings, followed by "This
  week's mistakes".


| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U25 | `SkillLevels` | level per skill | render | — | — |
| U26 | `SkillLevels` | stage per skill, open lenses | render | — | — |
| U27 | `MistakeKinds` | this week's discs by kind | render | — | — |
| N11 | `stages.ts` | stage rules | call | — | → N1, → U26 |
| N15 | `judgment.ts` | `estimate()` per phase | call | — | → N19 |
| N19 | `session.ts` | `progressReport()`: levels, stages, kinds | call | → N15, → N11 | → U24–U31 |

## V6: Planner and keep going ✅

**Built.**
- **Disc shares.** `discShares()` gives the endgame's share of the discs a game you'd gain by bringing both skills to
  one band above your best (on the curves, at your level in each: 15 middlegame and 7 endgame moves a game), clamped
  to 15–40%. With it comes this week's share of mistake discs that were ideas, clamped to 30–70%.
- **Allocation.** `allocate()` splits the minutes after warm-up and reviews:
  - the endgame by its share, and only when there are positions to fill it;
  - guess the move a fixed 5, since it measures the level;
  - the rest to new units before S1 (with 2 for trials once open), or after S1 between lenses and trials by the
    ideas share.
  - Block sizes follow the minutes. With no data this reproduces the old split: 4 endgame, 5 guess the move, 9 new.
- **Keep going.** `GET /api/train/more` plans 10 more minutes the same way: no warm-up or reviews, only positions never
  answered, and no new lens opened. The done screen's "Keep going" starts it, and results add to the day's.
- **A flaw the tests caught.** Measuring each skill's gain from one band up at its own level barely moved a lagging
  endgame: the endgame curve is flat at the bottom. The common target fixes it.


| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U1 | `TrainView` | header with today's blocks | render | — | — |
| U28 | `TrainView` | Keep going | click | → N12 | — |
| N1 | `session.ts` | `planSession()`: minutes from discs by phase and kind; stage settings | call | → N7, → N9, → N11 | → P1 |
| N12 | `main.ts` | `GET /api/train/more` | call | → N1 | → P1 |

## V7: Games feed the trace ✅

**Built.**
- **Tracing.** `reviewGame()` traces every mistake of a game: each goes to `game_mistakes`, which this week's kinds
  read too. The three shown carry their kind. A shown mistake becomes a card for a practised unit as before, or when
  the review cap allows it (`positionCard`, "your game").
- **Pasted games.** `POST /api/games/import` takes FlipSight's "Copy Moves" with your colour and opponent:
  - `readGame()` parses and scores it; a game stopped early scores the discs then;
  - it's stored with its source and opponent and reviewed through the same `reviewOnce()` as coached games;
  - it stays out of the coach trend and doesn't move the bot.
- **Screens.** The Coached game tab has "Review a game from FlipSight" (`PasteGame`), and both reviews use the shared
  `MistakeList`.
- **Checked in the browser** with a 2024 tournament game: 13 mistakes traced, its capped misses carded.


| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U33 | `CoachView` | review with kinds | render | — | — |
| U34 | `PasteGame` | moves box | type | — | — |
| U35 | `PasteGame` | colour; opponent bot and rating | select | — | — |
| U36 | `PasteGame` | Review | click | → N14 | — |
| N13 | `coach.ts` (server) | `reviewGame()` through `traceMistake()` and the review cap | call | → N3, → N9, → S4 | → U33 |
| N14 | `main.ts` | `POST /api/games/import` | call | → S4, → N13 | → P3 |
| S4 | `progress.ts` | `games` gains a source and an opponent rating | write | — | → N19 |

## V8: Openings ✅

**Built.**
- **Positions and repertoire.** `scripts/practice/openings.ts` takes one random position from the first 16 plies of
  each labelled game, a natural sample (1,589 positions), with every move valued. For each position: its frequency
  rank over all 9,605 rated games, what 2100+ players chose, and, for the 300 commonest, the repertoire move (2100+
  players' most chosen within 2 discs of best). The starting position is left out: its moves are symmetric.
- **Time.** Openings open after S1 with their own block, first in the session, from their share of the discs you'd
  gain (`discShares().opening`, 10–30%).
- **The repertoire.** Its size follows your opening stage (or your middlegame's): 30, 100, then 300 positions. A
  missed repertoire move (by more than a disc) becomes an exact review card ("your repertoire").
- **Screens.** After each answer: the repertoire move and what 2100+ players chose. The opening level is read on the
  opening curve from these first tries, kept apart from the middlegame level.


| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U21 | `OpeningItem` | play your repertoire move | click | → N2 | — |
| U22 | `OpeningItem` | values; what 2100+ players chose | render | — | — |
| N21 | `scripts/practice/openings.ts` | repertoire from 2100+ choices; opening positions | run | → S12 | — |
| S12 | — | `data/practice/openings.json` | — | — | → N1 |

## V9: The comparison ✅

**Built.**
- **Two arms.** As lenses open they alternate between B's way (unlabelled, mixed with decoys) and themed sets
  (FlipSight's style: positions the idea decides, the theme named), so the starts are staggered.
- **Equal measurement.** Themed sets get an unlabelled probe every second position (every third until 2026-12-12,
  when a themed lens needed three times a mixed one's positions to be mastered). Mastery and the comparison read
  only unlabelled answers.
- **The comparison.** `src/server/comparison.ts` gives each lens's minutes and the fall in discs lost from its first 10
  to its last 10 unlabelled answers per hour, and each arm's mean. It's on the done screen ("Which way of training
  works better for you?").
- **The own-profile check.** After 500 traced mistakes, your later half is predicted from your earlier half's mix of
  kinds (shrunk to your band's) against your band's mix alone, the B3 rates. Until yours predicts better, the
  lenses/trials split uses your band's share of idea mistakes.
- **Fixed on the way.** With 6 review minutes and openings, lenses could get no time; when time is short they now come
  before trials.


| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U29 | `Comparison` | arms, and loss against minutes per idea | render | — | — |
| N17 | `comparison.ts` | arms with staggered starts; per-idea loss against minutes | call | → S6 | → U29, → N7 |
| N18 | `session.ts` | own-profile check after about 500 mistakes | call | → S5 | → N1 |

## Data refresh (2026-12-11)

The labelling run finished at 4,000 rated games of 2022–2025 (was about 1,100).
- **The scale** (`src/core/wof-scale.ts`) is refitted on 7,796 rated player-games and 798 players (was 1,847 and
  499). The middlegame curve barely moved: 4.30 discs a move at 1300 (was 4.46), 1.88 at 2100 (was 1.87). The spread
  between players with the same middlegame fell from about 180 to about 120 points.
- **The pools.** Quick trials grew from 8,977 to 30,175 and opening positions from 1,589 to 1,970. Lenses (1,200
  positions each) and endgames (13,000) were already at their caps: their band rates are now measured on 3.6× the
  games.
- **Unchanged.** The guess-the-move pool comes from its own labelled sample.
