---
shaping: true
---

# The method: shaping

2026-12-10 · Frame: [11-frame](11-frame.md) · Evidence: [09](09-curriculum-review.md), [10](10-review.md)

## Requirements (R)

| ID | Requirement | Status |
|----|-------------|--------|
| R0 | Take a total beginner to a strong player (about WOF 2150, the British Nationals top three), as fast as possible per minute of training | Core goal |
| R1 | A full session fits in 20 minutes; I can train as much more as I like, and the extra time is used well | Must-have |
| **R2** | **Teaches from my mistakes** | Must-have |
| R2.1 | Every move I make, in practice and in games, is scored, and each mistake's cost in discs is known | Must-have |
| R2.2 | Each mistake is traced to the skill or idea that would have avoided it | Must-have |
| R2.3 | What I'm taught next is chosen from my own mistakes, weighted by what they cost | Must-have |
| R2.4 | A mistake comes back, on fresh positions, until I stop making it | Must-have |
| **R3** | **A progressive, solid curriculum** | Must-have |
| R3.1 | A defined path from zero to strong, where each step builds on earlier ones | Must-have |
| R3.2 | I move on when I've shown mastery, measured, not when I've seen a lesson | Must-have |
| R3.3 | Everything taught is checked by the engine and against strong players' games | Must-have |
| R3.4 | Nothing is taught unless it would save discs on real players' moves at my level | Must-have |
| **R4** | **Trains every skill that separates levels, in proportion to what it is worth at my level** | Must-have |
| R4.1 | Rules and board vision | Must-have |
| R4.2 | Middlegame judgment | Must-have |
| R4.3 | Reading ahead | Must-have |
| R4.4 | Endgame accuracy | Must-have |
| R4.5 | Openings | Must-have |
| **R5** | **Progress is measured, visible, and corrects the method** | Must-have |
| R5.1 | I see my level in each skill: WOF where it can be measured, discs lost per move below that | Must-have |
| R5.2 | The app notices when something isn't working for me, and changes course | Must-have |
| R6 | Real games, against bots in the app or on FlipSight, are part of training and feed R2; nothing requires playing tournaments | Must-have |
| **R7** | **Distinctly better than the books, FlipSight's lessons and puzzles, and chess-style trainers, for reasons we can check** | Must-have |
| R7.1 | Every idea and exercise is admitted only if getting it right saves discs on rated players' moves at my level, and it's trained as telling when it decides, mixed with positions where it misleads | Must-have |
| R7.2 | My level in each skill is read on the WOF scale, so the method's effect per minute of training is measured | Must-have |
| R7.3 | The app compares the method against FlipSight-style themed puzzles on different ideas (doc 09's one-learner design), so that after about 3 months it shows whether B's way cuts my losses faster per minute | Must-have |
| R8 | Ready to use from day one; desktop; Egaroucid; book content stays private; doesn't rebuild what FlipSight does | Must-have |

---

## CURRENT: what the app does today

| Part | Mechanism |
|------|-----------|
| CUR1 | 22 units (S1–S2): lesson, generated practice, mastered at 8 of the last 10 first tries, placement check |
| CUR2 | Spaced reviews (FSRS); a review shows a fresh position for the same unit |
| CUR3 | Guess the move: 8 tournament positions a day, every move's value, the level on the WOF scale |
| CUR4 | Edge drill: 4 questions a day from tournament records |
| CUR5 | Endgame ladder: exact positions from books and self-play, adding two empties after three clean sessions |
| CUR6 | Coached games (up to 3 days in 7): the bot sets up tests of active units; misses become review cards |
| CUR7 | Warm-up vision drills |

## A: Finish the book path

| Part | Mechanism | Flag |
|------|-----------|:----:|
| A1 | CUR1–CUR2, extended with units for S3–S6 (the books' levels L0–L9), each with a lesson, generated practice and a mastery gate | |
| A2 | Endgame ladder (CUR5) | |
| A3 | Coached games testing the units (CUR6) | |
| A4 | Opening repertoire built and drilled with Rose's chapter 11 method | |

## B: A stream of real positions, steered by my mistakes

| Part | Mechanism | Flag |
|------|-----------|:----:|
| B1 | Rules foundation: S1's 11 units as today (lessons, practice, gates, placement) | |
| B2 | Position stream: tournament positions, from any band (their difficulty doesn't depend on it: doc 10 §7). I commit to a move and to the reply I expect, then every move's value shows, with the opponent's best reply to mine and the why in the books' terms. An optional soft clock runs at tournament pace | |
| B3 | Mistake trace, three ways ([spike](11-spike-b3-tracer.md)). For each move losing more than 2 discs: the explainer's idea when it names one (about 40%; it points at the move for corners and perfectly quiet moves, and narrows the choice for the rest); otherwise **judgment** when engine level 1, an evaluation with no search, sees the loss; otherwise **reading**: the refutation is played out 2–3 moves against the engine | |
| B4 | Ideas as lenses ([spike](11-spike-b4-ideas.md)). An idea is taught as recognising the positions it decides, never as a rule: as rules, every idea costs discs from 1500 up. It is admitted with its measured worth per band: L1 corner ideas (mostly endgame), L2 mobility, quiet and perfectly quiet moves, and L7 regions and parity. In the books' order, each opens when the one before is recognised, and comes back when my failures on its positions cost discs. L4–L9 ideas appear only as words in feedback until each has a detector and a measured worth | |
| B5 | Mixed practice of ideas with decoys ([spike](11-spike-b5-targets.md)). Positions from several open ideas, unlabelled: ones each idea decides (its moves average within a disc of best; every other move loses more than 2), and decoys where it misleads (its moves lose more than 2; another move is within a disc). An idea is mastered when I find its move where it decides, and reject it on decoys, as often as the next band does. Supply so far: 143–4,621 deciding and 1,470–20,864 decoys per idea in the middlegame | |
| B6 | Endgame stream: the last 14 empties of rated games, exact values, a depth ladder, scored in discs | |
| B7 | Opening stream: a repertoire from what 2100+ players choose, and positions from the first 8 moves, brought in as openings become where my discs go | |
| B8 | Games: coached games in the app and pasted FlipSight games (against its rated bots); every move goes through B3 | |
| B9 | Planner and level: each day's minutes split by where my discs go now, by phase and by kind (idea, judgment, reading), with a weight for ideas I fail more often than my band. My own mix of mistakes steers only once, after about 500 of them, it predicts my next ones better than my band's does. Longer sessions add more of the stream; level per skill on the tournament curves; a skill whose trend stays flat for weeks changes what's served | |
| B10 | Reviews, capped. A miss is queued on the FSRS schedule only when there is something to teach: a reliable idea (corners, perfectly quiet moves, or a lens I'm learning) or a refutation to read. Other misses are followed by fresh positions of the same kind (B5, B3) instead of cards | |
| B11 | Stages by measured level: the path is the bands from below 1200 to 2100+, per skill. Each stage sets how deep the shown replies go, the endgame's empties, the repertoire's size and which lenses are open. I move up a stage in a skill when my level there reaches the next band | |
| B12 | Two-choice trials: the best move against the move a player at my level or the band above actually played where it lost more than 2 discs (the decisions people like me get wrong), at about 5–10 seconds each, for volume. They're scored but not used for the WOF reading. 12,930 middlegame mistakes so far, about 100,000 once all of 2022–2025 is labelled | |
| B13 | The comparison for R7.3: open ideas are split, and their start is staggered, as in doc 09's one-learner design. Each half is trained either B's way (B5) or as labelled themed puzzles (one idea per set, named). Loss on each idea's positions is tracked against minutes spent, and both halves end up trained | |

## C: Play and review

| Part | Mechanism | Flag |
|------|-----------|:----:|
| C1 | Rules foundation (B1) | |
| C2 | A game most days, against a bot near my level (FlipSight's ladder or the coach bot) | |
| C3 | Review of each game: its biggest mistakes explained, then turned into review cards | |
| C4 | Positions like each mistake drilled straight after the review, via B3's trace and B5's deciding positions | |
| C5 | Level from results against rated bots | |

## D: Learn the engine's patterns

| Part | Mechanism | Flag |
|------|-----------|:----:|
| D1 | Rules foundation (B1) | |
| D2 | Pattern drills: the values of the commonest edge and corner patterns, about 100 of which cover 95% of edges, as flashcards | |
| D3 | Reading drills, graded by depth | |
| D4 | Guess the move as the test (CUR3) | |

---

## Fit check

| Req | Requirement | Status | CURRENT | A | B | C | D |
|-----|-------------|--------|---|---|---|---|---|
| R0 | Take a total beginner to a strong player (about WOF 2150, the British Nationals top three), as fast as possible per minute of training | Core goal | ❌ | ❌ | ✅ | ❌ | ❌ |
| R1 | A full session fits in 20 minutes; I can train as much more as I like, and the extra time is used well | Must-have | ❌ | ✅ | ✅ | ✅ | ✅ |
| R2.1 | Every move I make, in practice and in games, is scored, and each mistake's cost in discs is known | Must-have | ❌ | ❌ | ✅ | ✅ | ❌ |
| R2.2 | Each mistake is traced to the skill or idea that would have avoided it | Must-have | ❌ | ❌ | ✅ | ❌ | ❌ |
| R2.3 | What I'm taught next is chosen from my own mistakes, weighted by what they cost | Must-have | ❌ | ❌ | ✅ | ❌ | ❌ |
| R2.4 | A mistake comes back, on fresh positions, until I stop making it | Must-have | ❌ | ✅ | ✅ | ✅ | ✅ |
| R3.1 | A defined path from zero to strong, where each step builds on earlier ones | Must-have | ❌ | ✅ | ✅ | ❌ | ❌ |
| R3.2 | I move on when I've shown mastery, measured, not when I've seen a lesson | Must-have | ✅ | ✅ | ✅ | ❌ | ✅ |
| R3.3 | Everything taught is checked by the engine and against strong players' games | Must-have | ✅ | ❌ | ✅ | ✅ | ✅ |
| R3.4 | Nothing is taught unless it would save discs on real players' moves at my level | Must-have | ❌ | ❌ | ✅ | ✅ | ❌ |
| R4 | Trains every skill that separates levels, in proportion to what it is worth at my level | Must-have | ❌ | ❌ | ✅ | ❌ | ❌ |
| R4.1 | Rules and board vision | Must-have | ✅ | ✅ | ✅ | ✅ | ✅ |
| R4.2 | Middlegame judgment | Must-have | ✅ | ❌ | ✅ | ✅ | ✅ |
| R4.3 | Reading ahead | Must-have | ❌ | ✅ | ✅ | ❌ | ✅ |
| R4.4 | Endgame accuracy | Must-have | ✅ | ✅ | ✅ | ✅ | ❌ |
| R4.5 | Openings | Must-have | ❌ | ✅ | ✅ | ❌ | ❌ |
| R5.1 | I see my level in each skill: WOF where it can be measured, discs lost per move below that | Must-have | ❌ | ❌ | ✅ | ❌ | ❌ |
| R5.2 | The app notices when something isn't working for me, and changes course | Must-have | ❌ | ❌ | ✅ | ❌ | ❌ |
| R6 | Real games, against bots in the app or on FlipSight, are part of training and feed R2; nothing requires playing tournaments | Must-have | ✅ | ✅ | ✅ | ✅ | ❌ |
| R7.1 | Every idea and exercise is admitted only if getting it right saves discs on rated players' moves at my level, and it's trained as telling when it decides, mixed with positions where it misleads | Must-have | ❌ | ❌ | ✅ | ❌ | ❌ |
| R7.2 | My level in each skill is read on the WOF scale, so the method's effect per minute of training is measured | Must-have | ❌ | ❌ | ✅ | ❌ | ❌ |
| R7.3 | The app compares the method against FlipSight-style themed puzzles on different ideas (doc 09's one-learner design), so that after about 3 months it shows whether B's way cuts my losses faster per minute | Must-have | ❌ | ❌ | ✅ | ❌ | ❌ |
| R8 | Ready to use from day one; desktop; Egaroucid; book content stays private; doesn't rebuild what FlipSight does | Must-have | ✅ | ✅ | ✅ | ✅ | ✅ |

**Notes:**
- **R1.** CURRENT offers only coached games beyond the session; guess the move stops at 8 positions a day.
- **R0.**
  - B addresses every skill at volume.
  - CURRENT and A rest on rules, which plateau near WOF 1100 (doc 09, study 2).
  - C gets few feedback-rich decisions per minute: a game is about 30 of your moves in 10–15 minutes, and one game
    says little (doc 10, §1).
  - D's pattern verdicts measured small for players (doc 10, §3), and it has no endgame or openings.
- **R2.1.** CURRENT and A score unit puzzles as right or wrong, not in discs, and FlipSight games aren't imported. D
  is right or wrong too.
- **R2.2 and R2.3.**
  - B traces every mistake three ways (B3).
  - Among tournament players, a player's mix of mistakes is what their band predicts, so B's steering is mostly by
    level, plus the gaps of ideas not yet learned (B3-Q5).
  - The other shapes have no trace that steers.
- **R2.4.** CURRENT does it only for unit items, not for guess-the-move misses.
- **R3.1.** B's path is its stages by measured level (B11), with lenses opening in the books' order. C has no
  path.
- **R3.2.** C has no mastery gates.
- **R3.3.** A's book ideas beyond S2 aren't checked, and doc 09 found the books' weightings weak.
- **R3.4.** CURRENT teaches the edge drill and S2's rule units, which fail this test. A and D have no such test. C
  passes because it only teaches from mistakes you made.
- **R4.** Only B's planner (B9) splits time by where your discs go.
- **R4.2.** A trains judgment only through rules.
- **R4.3.** CURRENT and C give no feedback on reading.
- **R4.4 and R4.5.** CURRENT has only f5 and the three replies. D has no endgame or openings, and C has no openings.
- **R5.** Only B measures every skill and adjusts.
- **R6.** D has no games.
- **R7**, reworded after a fresh review of B against existing Othello and chess tools.
  - Teaching from your mistakes, theme puzzles, spaced repetition and game review are standard in chess trainers.
  - What the review found nowhere else:
    - content admitted by the discs it saves;
    - ideas trained as recognition against decoys;
    - mistakes split into judgment and reading;
    - a calibrated level per skill.
  - B meets R7.1 through B4 and B5, R7.2 through B9 and B11, and R7.3 through B13.
  - CURRENT measures only the middlegame. D's pattern flashcards were measured to barely change decisions (doc 10
    §3).

**Reading the fit check:** after the spikes and the R7 review, B passes every requirement. It changed on the way:
- ideas are taught as lenses, not rules;
- every mistake is traced three ways;
- the path is set by measured level;
- steering by mistakes is mostly steering by level;
- B5 mixes ideas with decoys; B12 adds fast two-choice trials, and B13 the comparison;
- B2 asks for the expected reply, B10 caps reviews, and positions come from any band.

## Detail B: concrete affordances

How B lands on the current app. **Status:**
- **reused:** as it is today;
- **changed:** exists and changes;
- **new:** doesn't exist yet;
- **retired:** removed from the path.

Slices: [11-slices](11-slices.md).

### Places

| # | Place | Description |
|---|-------|-------------|
| P1 | Train: session | `TrainView` running today's blocks, one item at a time |
| P1.1 | Rules item | S1 lessons, puzzles, vision drills and the placement check |
| P1.2 | Position | Guess the move, with the expected reply, the trace and the refutation |
| P1.3 | Lens practice | Mixed, unlabelled positions of the open ideas, decoys included |
| P1.4 | Two-choice trial | The best move against a real player's mistake |
| P1.5 | Endgame | Last-14 positions from rated games, scored in discs |
| P1.6 | Opening | Positions from the first 8 moves, against a repertoire |
| P1.7 | Review | Cards due: S1 items, missed positions, game positions |
| P2 | Train: done for today | The summary: levels, stages, kinds of mistakes, keep going |
| P3 | Coached game | `CoachView` and its game review |
| P4 | Paste a game | A FlipSight game's moves, pasted in for review |
| P5 | Backend | Server, progress store, engine, practice files |

### UI affordances

| # | Place | Component | Affordance | Control | Wires Out | Returns To | Status |
|---|-------|-----------|------------|---------|-----------|------------|--------|
| U1 | P1 | `TrainView` | session header: block, item count, clock | render | — | — | reused |
| U2 | P1.1 | `LessonItem`, `PuzzleItem`, `VisionDrillItem`, `PlacementRun` | S1 units: lessons, practice, gates | click | → N22 | — | reused; S2 units leave the path, and their lesson text is reused by lenses |
| U3 | P1.2 | `JudgmentItem` | board: pick a move | click | → U4 | — | changed: picking is the first of two steps |
| U4 | P1.2 | `JudgmentItem` | "the reply you expect": click a square, or skip | click | → N2 | — | new |
| U5 | P1.2 | `JudgmentItem` | soft clock at tournament pace, if switched on | render | — | — | new |
| U6 | P1.2 | `JudgmentItem` | every move's value on the board | render | — | — | reused |
| U7 | P1.2 | `JudgmentItem` | verdict: best / close / loses N | render | — | — | reused |
| U8 | P1.2 | `JudgmentItem` | kind: idea, judgment or reading | render | — | — | new |
| U9 | P1.2 | `JudgmentItem` | why, and the edge note | render | — | — | reused |
| U10 | P1.2 | `JudgmentItem` | their best reply to my move, and whether I predicted it | render | — | — | new |
| U11 | P1.2 | `JudgmentItem` | "Play it out": steps through the refutation, for reading mistakes | click | → N4 | — | new |
| U12 | P1 | item components | Next | click | → N1 (next item) | — | reused |
| U13 | P1.3 | `LensLesson` | a newly opened idea: short lesson, positions it decides and positions it misleads | click | → U14 | — | new |
| U14 | P1.3 | `JudgmentItem` (lens mode) | lens position, idea not named (U3–U12 behaviour) | click | → N2 | — | new |
| U15 | P1.3 | `JudgmentItem` (lens mode) | reveal: "decided by fewest replies", or "decoy: the fewest-replies move loses 6 here" | render | — | — | new |
| U16 | P1.3 | `LensProgress` | per open idea: found where it decides, rejected on decoys, against the next band | render | — | — | new |
| U17 | P1.4 | `TrialItem` | board with two marked moves: pick one | click | → N8 | — | new |
| U18 | P1.4 | `TrialItem` | result: both values, one-line why, then auto-advance; count and accuracy | render | — | — | new |
| U19 | P1.5 | `EndgameItem` | board: play the position out | click | → N20 | — | reused |
| U20 | P1.5 | `EndgameItem` | discs lost this position; endgame level | render | — | — | changed: from solved-or-not to discs |
| U21 | P1.6 | `OpeningItem` | an opening position: play your repertoire move | click | → N2 | — | new |
| U22 | P1.6 | `OpeningItem` | values, and what 2100+ players chose | render | — | — | new |
| U23 | P1.7 | `PuzzleItem`, `JudgmentItem` | due cards | click | → N22, → N2 | — | reused |
| U24 | P2 | `Standing` | streak, reviews due | render | — | — | reused |
| U25 | P2 | `SkillLevels` | level per skill (middlegame, endgame, opening): WOF with range, or discs a move below 1300 | render | — | — | changed (was `JudgmentLevel`, middlegame only) |
| U26 | P2 | `SkillLevels` | stage per skill, and the open lenses | render | — | — | new |
| U27 | P2 | `MistakeKinds` | this week's discs lost by kind: idea, judgment, reading | render | — | — | new |
| U28 | P2 | `TrainView` | Keep going | click | → N12 | — | new |
| U29 | P2 | `Comparison` | ideas in each arm (B's way or themed puzzles), loss against minutes | render | — | — | new |
| U30 | P2 | `Path` | S1 units | render | — | — | changed: S2 removed |
| U31 | P2 | `GameTrend` | coached games' trend | render | — | — | reused |
| U32 | P3 | `CoachView` | game against the coach bot | click | → N10 | — | reused |
| U33 | P3 | `CoachView` | game review: biggest mistakes with their kind | render | — | — | changed |
| U34 | P4 | `PasteGame` | moves box | type | — | — | new |
| U35 | P4 | `PasteGame` | my colour; opponent (FlipSight bot and rating) | select | — | — | new |
| U36 | P4 | `PasteGame` | Review | click | → N14 | — | new |
| U37 | P1 | `EdgeDrillItem` | the edge drill | — | — | — | retired: fails R7.1 (doc 10 §3) |

### Code affordances

| # | Place | Component | Affordance | Control | Wires Out | Returns To | Status |
|---|-------|-----------|------------|---------|-----------|------------|--------|
| N1 | P5 | `session.ts` | `planSession()`: blocks for the stream, lenses, trials, endgame, openings; minutes from N19's discs by phase and kind; settings from N11 | call | → N7, → N9, → N10, → N11 | → P1 | changed |
| N2 | P5 | `main.ts` | `POST /api/train/judgment` (any position answer): takes the move, the expected reply and the source | call | → N3, → N6, → N9, → S3 | → U7, U8, U10, U15, U22 | changed |
| N3 | P5 | `trace.ts` | `traceMistake(board, move, values)`: the named idea if reliable, else judgment if level 1 sees it, else reading | call | → N5, → N6 | → N2, → N13 | new |
| N4 | P5 | `trace.ts`, `main.ts` | `bestLine()` behind `POST /api/train/line`: the engine's best line after my move (4 plies; as deep as my stage shows from V5) | call | → N6 | → U11 | new |
| N5 | P5 | `explain.ts`, `edges.ts` | `compareMoves()`, `explainChoice()`, `edgeComparison()` | call | — | → N3, → U9 | reused |
| N6 | P5 | `engine.ts` | `Engine.analyze()` at levels 1, 3 and 16 | call | — | → N2, N3, N4, N13 | reused |
| N7 | P5 | `lenses.ts` | lens picker: deciding and decoy positions of the open ideas, unlabelled; themed sets for ideas in the comparison's other arm | call | — | → N1 | new |
| N8 | P5 | `main.ts` | `POST /api/train/trial`: records a trial | call | → S13 | → U18 | new |
| N9 | P5 | `trace.ts` | review cap: a missed position becomes a card only for a reliable idea, an open lens or a reading mistake | call | → S1 | — | new |
| N10 | P5 | `coach.ts` (server) | coach bot and checks | call | → N6 | → U32 | reused |
| N11 | P5 | `stages.ts` | stage rules: level band → reply depth shown, endgame empties, repertoire size, open lenses | call | — | → N1, → U26 | new |
| N12 | P5 | `main.ts` | `GET /api/train/more`: the next chunk of the stream | call | → N1 | → P1 | new |
| N13 | P5 | `coach.ts` (server) | `reviewGame()`: every move through N3; cards through N9 | call | → N3, → N9, → S4 | → U33 | changed |
| N14 | P5 | `main.ts` | `POST /api/games/import`: parse the moves, store the game with its source and opponent | call | → S4, → N13 | → P3 | new |
| N15 | P5 | `judgment.ts` | `estimate()` per phase, on the opening, middlegame and endgame curves | call | — | → N19 | reused |
| N16 | P5 | `lenses.ts` | lens state: per idea, found and rejected counts; the next idea opens in the books' order once these match the next band | call | → S6 | → U16 | new |
| N17 | P5 | `comparison.ts` | R7.3: split ideas into arms with staggered starts; loss on each idea's positions against minutes | call | → S6 | → U29, → N7 | new |
| N18 | P5 | `session.ts` | own-profile check: after about 500 mistakes, own mix against the band's (log-loss); steers N1 only if it wins | call | → S5 | → N1 | new |
| N19 | P5 | `session.ts` | `progressReport()`: levels per skill (N15), stages (N11), discs by kind | call | → N15, → N11 | → U24–U31 | changed |
| N20 | P5 | `session.ts` | `recordEndgame()`: discs lost per position; ladder by empties | call | → S3, → S5 | → U20 | changed |
| N21 | P5 | `scripts/practice/` | builders: stream pool (all labelled games), lenses (deciding and decoys, from `tracer.ts`), trials (mistakes by band), endgames (last 14, exact), openings (2100+ choices) | run | → S7, S8, S9, S10, S12 | — | changed / new |
| N22 | P5 | `main.ts` | `POST /api/train/attempt`, `/lesson`, `/placement`: S1 units | call | → S1, → S2 | → U2 | reused |

### Data stores

| # | Place | Store | Description | Status |
|---|-------|-------|-------------|--------|
| S1 | P5 | `cards` | FSRS review schedule | reused |
| S2 | P5 | `attempts` | answers to S1 items | reused |
| S3 | P5 | `judgments` | guess-the-move answers, first try per board: time, move, loss, ms; V1 adds the expected reply, whether it was their best, and the mistake's kind and idea. Later slices add a source (lens, endgame, opening) | changed |
| S4 | P5 | `games`, `game_reviews`, `game_items`, `game_mistakes` | games, reviews, missed positions, and every traced mistake; `games` gains a source, an opponent and their rating | changed |
| S5 | P5 | `settings` | endgame empties, coach strength, own-profile flag (the soft clock's switch lives in the browser) | reused |
| S6 | P5 | `lenses` | per lens: when it opened (the arm and start come with V9); found and avoided counts are read from S3's lens answers | new |
| S7 | P5 | `data/practice/judgment.json` | the stream pool, from all labelled games | changed |
| S8 | P5 | `data/practice/lenses.json` | per idea: deciding and decoy positions, and each band's find and reject rates | new |
| S9 | P5 | `data/practice/trials.json` | position, best move, a player's mistake, their band | new |
| S10 | P5 | `data/practice/endgames.json` | last-14 positions of rated games, exact values, and each band's discs lost a move at each number of empties | new |
| S11 | P5 | `src/core/wof-scale.ts` | the per-phase curves | reused |
| S12 | P5 | `data/practice/openings.json` | opening positions (a natural sample, plus the 300 commonest), each with its frequency rank, what 2100+ players chose, and its repertoire move | new |
| S13 | P5 | `trials` | two-choice answers, first try per board: time, the move picked, right or wrong, ms | new |

### Wiring

```mermaid
flowchart TB
subgraph P1["P1: Train: session"]
  U1["U1: header"]
  subgraph P1_2["P1.2: Position"]
    U3["U3: pick move"] --> U4["U4: expected reply"]
    U8["U8: kind"]
    U10["U10: their reply"]
    U11["U11: play it out"]
  end
  subgraph P1_3["P1.3: Lens practice"]
    U13["U13: lens lesson"] --> U14["U14: lens position"]
    U15["U15: decided / decoy"]
    U16["U16: lens mastery"]
  end
  subgraph P1_4["P1.4: Two-choice"]
    U17["U17: pick one of two"]
    U18["U18: result"]
  end
  subgraph P1_5["P1.5: Endgame"]
    U19["U19: play out"]
    U20["U20: discs, level"]
  end
end
subgraph P2["P2: Done for today"]
  U25["U25: level per skill"]
  U26["U26: stages, lenses"]
  U27["U27: discs by kind"]
  U28["U28: Keep going"]
  U29["U29: comparison"]
end
subgraph P3["P3: Coached game"]
  U32["U32: game"]
  U33["U33: review with kinds"]
end
subgraph P4["P4: Paste a game"]
  U36["U36: Review"]
end
subgraph P5["P5: Backend"]
  N1["N1: planSession"]
  N2["N2: POST judgment"]
  N3["N3: traceMistake"]
  N4["N4: refutation line"]
  N6["N6: Engine.analyze"]
  N7["N7: lens picker"]
  N8["N8: POST trial"]
  N9["N9: review cap"]
  N11["N11: stage rules"]
  N12["N12: GET more"]
  N13["N13: reviewGame"]
  N14["N14: POST import"]
  N16["N16: lens state"]
  N17["N17: comparison"]
  N19["N19: progressReport"]
  N20["N20: recordEndgame"]
  S1["S1: cards"]
  S3["S3: answers"]
  S6["S6: lenses"]
  S8["S8: lenses.json"]
  S9["S9: trials.json"]
end
U4 --> N2
U14 --> N2
N2 --> N3
N2 --> N6
N2 --> N9
N2 --> S3
N3 --> N6
N9 --> S1
N2 -.-> U8
N2 -.-> U10
N2 -.-> U15
U11 --> N4
N4 -.-> U11
U17 --> N8
N8 --> S3
N8 -.-> U18
U19 --> N20
N20 --> S3
N20 -.-> U20
N1 --> N7
N1 --> N11
N7 -.-> N1
S8 -.-> N7
S9 -.-> N1
N1 -.-> P1
S3 -.-> N16
N16 --> S6
N16 -.-> U16
N19 -.-> U25
N19 -.-> U26
N19 -.-> U27
N17 -.-> U29
N17 --> S6
U28 --> N12
N12 --> N1
U32 --> N13
U36 --> N14
N14 --> N13
N13 --> N3
N13 -.-> U33
classDef ui fill:#ffb6c1,stroke:#d87093,color:#000
classDef nonui fill:#d3d3d3,stroke:#808080,color:#000
classDef store fill:#e6e6fa,stroke:#9370db,color:#000
class U1,U3,U4,U8,U10,U11,U13,U14,U15,U16,U17,U18,U19,U20,U25,U26,U27,U28,U29,U32,U33,U36 ui
class N1,N2,N3,N4,N6,N7,N8,N9,N11,N12,N13,N14,N16,N17,N19,N20 nonui
class S1,S3,S6,S8,S9 store
```

## Spikes for B (done)
- [**B3: mistake tracer.**](11-spike-b3-tracer.md)
  - The explainer names an idea for 36–46% of middlegame mistakes. The name is reliable for corners and perfectly
    quiet moves, and a narrowing hint otherwise.
  - About half of mistakes are judgment (seen without search), the rest reading.
  - A player's mistake mix is what their band predicts.
- [**B4: idea graph.**](11-spike-b4-ideas.md)
  - As rules, ideas help only players under 1200. As recognition of the positions they decide, L2 mobility,
    quietness and perfectly quiet moves are worth up to a disc a move, and L7 regions as much in the endgame.
  - L4–L9 ideas have no detector yet.
- [**B5: targeted positions.**](11-spike-b5-targets.md) 89–5,325 deciding positions per idea per phase in 1,116
  games; supply isn't a constraint.
