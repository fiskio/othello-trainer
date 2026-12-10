# Curriculum review: what to teach, in what order, and how we'll know it works

2026-12-09 · Parent: [`../PLAN.md`](../PLAN.md) · Follows [07](07-openness-and-edges.md) and [08](08-choosing-a-move.md).

## Why
The goal is the best Othello tutor there is, taking one learner from beginner to the World Othello
Championship. The curriculum came from three English books (Rose 2005, Landau 1987, Fang 2003), and so far it
has been checked in one way: every claim against the engine, and each rule of thumb by how good the moves it
picks are. That tells us what is true. It doesn't tell us:
- what is worth teaching first;
- whether it's what costs a learner games at their level;
- whether a learner who studies it plays better.

This review:
- compares the curriculum with others (a Japanese course, the WOF's Othello Academy, champions' own accounts);
- sets out how every unit will be evaluated from now on;
- reports the first three measurements.

## The target in numbers
- **2026 British Nationals** (the UK's only WOC route; top three qualify): 1 David Hand, 2 Imre Leader,
  3 David Beck. Their WOF ratings on 30 Nov 2026 were 2197, 2102 and 2130. Qualifying means about
  **2100–2200 WOF**. The world's top players are rated 2700–3000.
- Tournament players' WOF ratings run from about 400 to 3000. In WTHOR's 2025 games, most players are
  between 1400 and 2200.
- So the last gate is concrete: a WOF rating around 2150. The plan's earlier gates use bot levels on
  FlipSight's scale. The human-games study below starts to show what a player at each WOF band does differently.

## What other curricula teach
Sources:
- a Japanese step-by-step strategy course ([bassy84.net](https://bassy84.net/othello.site-map.html), beginner →
  advanced in four steps);
- the WOF's [Othello Academy](https://worldothello.org/news/154/episode-21-endgame-techniques-part-1) (Alex
  Koh; 21 episodes, beginner 1–10, intermediate 11–21);
- interviews with champions on worldothello.org ([Takahashi](https://www.worldothello.org/news/128/akihiro-takahashi),
  [Fukuchi](https://worldothello.org/news/130/interview-with-keisuke-fukuchi),
  [Wada](https://worldothello.org/news/141/interview-with-masaki-wada),
  [Cerf](https://www.worldothello.org/news/419/interview-with-jonathan-cerf)).

| Topic | Japanese course | Othello Academy | Here |
|---|---|---|---|
| Don't take many discs; interior flips (中割り *nakawari*) and openness (開放度) | Steps 1–2 | Ep. 4 | S1 quiet moves |
| Corners, X-squares, C-squares | Steps 1–2 | Ep. 3–4 | S1; C-squares S2 |
| Walls: don't build them, make them build them (壁) | Step 2 | – | S2 frontier |
| Answering an edge move (付け手, 切り返し); edge shapes: wing (ウイング), mountain (山), block (ブロック) | Step 2 | Ep. 5–6 (beginner) | S2 "edges can wait" and C-squares; shapes not until S3 |
| Parity; getting the last move (手止まり) | Step 2 | Ep. 10 (beginner); hyper parity ep. 11 | S2 regions; anti/hyper parity S4 |
| Endgame counting | Step 2 | Ep. 8–9 (beginner) | S2: 2–4 empties; the endgame ladder isn't built |
| Named openings (定石: 兎 rabbit, 虎 tiger, 牛 buffalo) | Step 4; other sites say early | Ep. 7 (beginner) | S1 f5 and its replies, S2 principles, repertoire S3 |
| Tempo and free moves (余裕手 *yoyū-te*) | Steps 2–3 | Ep. 12 | S3 |
| Key squares: take it first (先着), remove their good move (消去), spoil it (悪化); seed discs (種石) | Step 3 | Midgame ep. 18–20 | S3 (L5 defense) |
| Named tactics: Stoner, 連打 (*renda*), Boscov, swindles | Step 3 | Ep. 13, 15–17 | S5 tesuji |
| Replaying games (再現), playing and reviewing many games | Step 4 | – | Planned: game review (Phase 2), master games (Phase 4) |

What this shows:
- **The core agrees.** All three put interior, quiet moves first, then corners, walls and parity.
- **Both others teach edge play and endgame counting to beginners**, earlier than we do. Ours tells beginners
  to leave edges alone ("edges can wait") and stops counting at 4 empties.
- **The Japanese vocabulary for edges and key squares is missing here.** That means shapes (wing, mountain,
  block), answering an edge move, and seed discs. Our three defenses (R ch7) are the same ideas as
  先着/消去/悪化 under other names.
- **Champions put playing and reviewing first.**
  - Takahashi played 289 tournament games in 2018: "It is very important to look back on all the winning and
    losing matches."
  - Fukuchi: "practicing steadily and reviewing the game score and book"; study the openings you intend to play.
  - Cerf: today you'd "do your homework, playing against a good computer program."
- **Expertise research** is mostly on chess, so it transfers to Othello only roughly.
  - Hours of serious solitary study predicted rating better than tournament play (Charness et al. 2005;
    [reanalysed by Burgoyne et al. 2019](https://englelab.gatech.edu/articles/2019/Burgoyne_et_al_2019_AJP.pdf)).
  - Deliberate practice accounts for about a third of the variance in chess skill
    ([Hambrick et al. 2014](https://pubmed.ncbi.nlm.nih.gov/24986855/)): necessary, not sufficient.
  - The research says how much study matters, not which study. That part we have to measure.

## Review: what's right and what's weak
Right:
- Every claim and every answer is checked by the engine. Rules that misled were rewritten ([07](07-openness-and-edges.md), [08](08-choosing-a-move.md)).
- The learning design follows the evidence:
  - retrieval practice;
  - spaced reviews (FSRS);
  - interleaving, since reviews don't name the unit;
  - mastery gates;
  - worked examples.
- One move-choice procedure (the checklist) ties the S1–S2 units together.

Weak:
1. **No evidence about the learner.** Nothing measures whether a unit changes how a learner plays.
   - The placement check covers only the rules.
   - Coached games check only units already taught, so there's no "before" for anything else. Once
     training starts, that "before" can't be measured again.
2. **Value measured per move, not per game.** "Within 2 discs of best" on single positions misses how games are
   decided. A rule can look small per move and still win games, or the reverse.
3. **Practice positions are engine-made**: self-play at a temperature, not human games. Humans err in other ways
   (greedy flips, grabbing edges).
4. **The order comes from the books, not from where players lose discs.** We have never asked what costs a
   1500 player the most, and what costs a 1900 one.
5. **Narrow sources**: three English books, 1987–2005. The Japanese school, which produces most world
   champions, appears only through openness.
6. **Mostly lessons and puzzles.** What champions and the books put first isn't built yet:
   - many games, each one reviewed (game import is Phase 2);
   - counting endgames (the endgame ladder is Phase 2);
   - a repertoire (Phase 3);
   - master games (Phase 4).

## How every unit will be evaluated
Six questions, each with a measure, its data, and what we do with the answer.

| # | Question | Measure | Data | Decision |
|---|---|---|---|---|
| 1 | Is it true? | Engine check of every claim and answer | Lessons, items | Fix or drop any claim the engine contradicts (in place since 07) |
| 2 | Is it worth teaching? | Elo a bot gains when the skill is added to what came before | Skill ladder | Order units by gain. A skill that adds little as a rule is taught as patterns (puzzles) or not at all |
| 3 | Is it what costs points at the learner's level? | Share of discs lost by phase and kind of move, per rating band | WTHOR games and WOF ratings; the learner's games | Next units target the biggest losses between the learner's band and the next one up |
| 4 | Can it be learned? | First-try accuracy, time per item, days to mastery, items nearly always missed | Attempts | Rework a unit that takes over two weeks, or an item under 30% |
| 5 | Does it reach games? | Rate of each concept's mistakes in the learner's games, before and after its unit | Coached and imported games, every concept checked on every move | A unit that doesn't lower its mistake rate in games gets reworked |
| 6 | Does it stick? | Accuracy on reviews 30+ days after mastery | Reviews | Falling retention raises the unit's review rate |

The outcome measures sit above all six: discs lost per move by phase, and the learner's rating (online, then WOF once they
play tournaments).

**Question 5 works with one learner.** The design is a *multiple baseline across concepts*, a standard
single-case design:
- From the first game, every concept's mistakes are scored on every move, taught or not.
- If each concept's mistake rate drops only after its own unit, the unit caused it.
- The concepts not yet taught are the controls.

It needs a baseline for each concept before that concept is taught. The calibrated position test and the move
profile (below) give one from the first week.

## First results
Three studies, all scored against the engine's perfect play: level 16, exact with 16 or fewer empty squares.

### 1. Where human players lose discs, by WOF rating
`scripts/lessons/humans.ts`.
- Data: 250 WTHOR tournament games from 2022–2025, 50 per band. Both players are in the same band.
- Every move of both players is scored: about 15,000 moves.
- Players are joined to their WOF rating of 30 Nov 2026. The bands' average ratings are 961, 1393, 1669, 1960 and 2293.
- Intervals are 90%, from resampling games. With 50 games, neighbouring bands never overlap in the overall and per-phase rows. The smaller categories (corner moves, flags) are ±2–4 points.

| Discs lost per game, per player | <1200 | 1200–1499 | 1500–1799 | 1800–2099 | 2100+ |
|---|---|---|---|---|---|
| Opening (to 26 discs) | 47.2 | 26.5 | 19.5 | 11.7 | 6.0 |
| Midgame | 71.7 | 52.2 | 38.5 | 28.1 | 19.4 |
| Last 14 empties | 19.9 | 15.7 | 11.6 | 11.1 | 5.6 |
| Per move, all moves | 4.89 | 3.29 | 2.42 | 1.76 | 1.08 |
| Moves losing 4+ | 43% | 33% | 26% | 18% | 12% |

**Where the discs go.**
- From 1200–1499 to 2100+, a player stops losing 63 discs a game:
  - the midgame accounts for 52%;
  - the opening for 32%;
  - the endgame for 16%.
- The midgame is the largest share at every step (43–56%). The opening is next (28–46%).
- The endgame barely changes between 1500 and 2099. Then it is 28% of the last step, from 1800–2099 to 2100+.

**Edges.** Edge moves other than corners are about 40% of moves but about half of all discs lost, at every level. Per move they cost 1.5–1.8 times as much as moves inside.

| Square played | Share of moves | Share of discs lost | Per move, 1200–1499 | Per move, 2100+ |
|---|---|---|---|---|
| Inside | 49–50% | 35–43% | 2.57 | 0.77 |
| Other edge (A/B) | 31–32% | 37–40% | 4.27 | 1.39 |
| C-square, corner empty | 8–9% | 10–14% | 3.79 | 1.81 |
| X-square, corner empty | 4–5% | 6–8% | 4.96 | 1.62 |
| Corner | 6% | 2–6% | 2.27 | 0.57 |

**What S1–S2 already covers is a small share at every level:**
- moves that give a new corner: 5–6% of discs lost;
- odd/even region choices: 4–7%;
- loud moves (3 or more open squares above the quietest): 29% below 1200, 15–20% above.

**No band plays the endgame perfectly.** Discs lost per move by empty squares:

| Empty squares | <1200 | 1200–1499 | 1500–1799 | 1800–2099 | 2100+ |
|---|---|---|---|---|---|
| 1–6 | 1.71 | 1.25 | 0.77 | 0.59 | 0.27 |
| 7–10 | 3.40 | 2.87 | 1.57 | 2.03 | 0.91 |
| 11–14 | 5.60 | 4.14 | 3.64 | 3.03 | 1.68 |
| 15–20 | 6.38 | 5.28 | 3.68 | 3.29 | 2.09 |

### 2. The curriculum, the coach bot and the engine on the WOF scale
`scripts/lessons/calibrate.ts`.
- Method: on every second position of the same games (about 7,200), each candidate chooses a move and its loss is compared with the players'.
- Conversion: loss per move is turned into a rating by interpolating between the bands' averages.
- Caveat: loss per move is a rough proxy for strength. Bots' errors are spread evenly, while humans' cluster. Above 2300 the conversion is extrapolated.

| Plays like | Discs lost per move | About WOF |
|---|---|---|
| Greedy (flip the most) | 13.8 | far below 900 |
| Corners + greedy | 10.1 | far below 900 |
| **S1 checklist, applied perfectly** | 4.4 | **1100** |
| **S2 (adds parity)**: opening / midgame / last 14 | 3.0 / 5.4 / 5.0 | 1250 / 1170 / under 960 |
| Coach bot strength 1 / 2 / 3 / 4 / 5 (temperature 8 / 5 / 3 / 1.5 / 0.5) | 4.31 / 2.73 / 1.41 / 0.43 / 0.03 | 1120 / 1550 / 2090 / 2600 / perfect |
| Engine level 1 / 3 / 6 | 2.31 / 1.01 / 0.55 | 1700 / 2300 / 2540 |

- **Everything S1–S2 teaches, applied perfectly, is worth about WOF 1100.** From 1200 up, players already lose fewer discs than the rules do.
- **In the last 14 empty squares the rules are worse than every band**: 5.0 against 4.0 for players under 1200. Endgames have to be read, and rules can't do that.
- **The coach bot's steps are too coarse.** They go 1120 → 1550 → 2090 → 2600, which skips the whole range a learner climbs through.
  - Temperatures 8, 6.5, 5, 4.2, 3.6, 3 and 2.5 give about 1120, 1310, 1550, 1730, 1890, 2090 and 2270.
  - The real bot samples from level-8 values, not level 16, so at the stronger settings it is a little weaker than these figures.

### 3. Skill ladder: what skills are worth in whole games
`scripts/lessons/ladder.ts`.
- 1,980 games among bots that know exactly one stage's skills, with engine levels 1 and 3 as anchors.
- Elo is relative to the S1 checklist bot. The last column is the average margin against engine level 3, which plays like about WOF 2300.

| Bot | Elo (90% interval) | Against engine level 3 |
|---|---|---|
| random / quiet only | −413 / −396 | −56 |
| greedy | −222 | −48 |
| corners + greedy | −32 [−79, 2] | −53 |
| S1 checklist | 0 | −46 |
| S2 (+parity) | +23 [−6, 70] | −48 |
| S2 + perfect last 8 / last 14 empties | +55 / +151 | −47 / −45 |
| S2 + perfect first 8 moves | +71 | −47 |
| S2 + book 8 + end 14 | +252 | −34 |
| engine level 1 / 3 | +362 / +733 | −34 / – |

What it shows:
- **Corner safety is nearly all of S1's value in games among weak players.** The quiet-move part adds about 30 Elo there.
- **Quiet moves pay off against strong play.** Against level 3 they save 7 discs, and they halve the loss per move against perfect play. A beginner-against-beginner yardstick would have missed this, which is why the WOF calibration is the yardstick from now on.
- **Against a WOF-2300 opponent, every rule-based bot loses by 45–56 discs.** A perfect opening and endgame bolted on still lose by 34. The difference is made in the midgame.
- **The ladder overstates the endgame.** Rule bots are far worse at endgames than humans, so perfect endgames help them more than they would help a person. Study 1 is the better guide to the endgame's share.

### 4. Edge moves
`scripts/lessons/edges3.ts`, on 800 beginner-level positions. The engine-game half was stopped to free the engine for the studies above.

| Feature | Share good (≤1 from best) | Share bad (≥6) |
|---|---|---|
| Any non-corner edge move | 12% | 71% |
| First disc on an empty edge | 7% | 77% |
| Wedge between two of theirs | 25% | 55% |
| Wedge that is also the quietest move | 41% | 34% |
| Makes a balanced edge | 17% | 70% |
| **Closes the edge to them** (they could play on it before, not after) | **54%** | **21%** |

Starting an edge is rarely right, and closing one to the opponent is the best single signal. Edge judgment is pattern knowledge: it doesn't reduce to a rule. That fits the Japanese course, which teaches edge shapes and how to answer an edge move.

### 5. What a 2150 player needs, phase by phase
Same positions. The phases here are the first 8 moves each (28% of moves), the middlegame (52%) and the last 14
empties (20%). Each phase is scored as discs lost per move. Perfect phases are not a realistic target: no band
plays the endgame perfectly (study 1), so the targets below are what 2100+ players actually achieve.

| Phase | Rules (S2) | <1200 | 1200–1499 | 1500–1799 | 1800–2099 | 2100+ |
|---|---|---|---|---|---|---|
| Opening, first 8 moves | 2.67 | 3.43 | 1.90 | 1.30 | 0.78 | 0.38 |
| Middlegame | 5.03 | 6.17 | 4.26 | 3.18 | 2.24 | 1.49 |
| Last 14 empties | 4.66 | 3.58 | 2.73 | 1.99 | 1.86 | 0.96 |

- **Opening and endgame as good as 2100+ players, with a rules-level middlegame: about WOF 1500.** Openings and
  endgames can't make up for the middlegame.
- **For about 2150**, with that opening and endgame, the middlegame has to lose at most 1.9 discs a move, under
  two-fifths of what the rules lose. For 1900 the figure is 2.9, and for 1700 it is 3.8.
- Earlier versions of this comparison assumed perfect openings and endgames (the ladder bots too). They overstated
  what those two phases can give.

### 6. Which skills move the middlegame
`scripts/lessons/midgame.ts`.
- Each candidate skill is a bot. It is scored on the middlegame positions (after move 8 each, before the last 14
  empties) of the odd-numbered sample games: 3,725 positions.
- Its loss is converted to WOF by interpolating between the players' own middlegame loss per band: 6.17 / 4.26 /
  3.18 / 2.24 / 1.49 for the five bands.
- "Book ideas" are the judgments of the books' early chapters, given a teacher's weights: mobility, a corner worth
  10 moves, an X-square costing 5, a C-square 1, a frontier disc ½.

| Middlegame skill | Discs lost per move | About WOF |
|---|---|---|
| Rules (S2) | 4.93 | 1240 |
| Book ideas, reading 1 / 2 / 3 / 4 moves (every line) | 5.89 / 3.95 / 3.24 / 2.72 | 1020 / 1470 / 1650 / 1810 |
| Book ideas, reading only the 3 best-looking moves, 2 / 3 / 4 deep | 4.19 / 3.68 / 3.40 | 1410 / 1540 / 1610 |
| Best possible weighting of the same countable features, reading 1 / 2 moves | 4.84 / 4.03 | 1260 / 1450 |
| Rules + two edge rules (close an edge when quiet; never start an empty edge) | 4.68 | 1300 |
| Rules + perfect edge knowledge (upper bound) | 1.83 | 2140 |
| Book ideas reading 3 moves + perfect edge knowledge | 1.57 | 2260 |
| Engine level 1 (a strong evaluation, no reading) / level 3 | 2.88 / 1.59 | 1760 / 2250 |
| The players in these games | 3.18 | 1670 |

What it says:
- **The books' ideas deliver the club level they promise, but only with reading.** With 3 moves of reading they
  play the middlegame like WOF 1650. One move ahead, they are no better than the rules. S1–S2 taught the ideas but
  not the reading.
- **Counting has a ceiling.** The best possible weighting of the countable features does no better than a
  teacher's weights. Three moves of reading with counting loses more (3.24) than the engine's evaluation with no
  reading (2.88).
- **Edge judgment is where the room is, and rules don't capture it.** Two rules add almost nothing. Perfect
  knowledge of when an edge move is right is worth about 900 points. That is a generous upper bound: it assumes a
  good edge move is always recognised.
  - *Corrected by study 9.* The same oracle for the non-edge moves is worth about 670 points. Knowing the best move
    whenever it falls in either half of the moves is worth a lot, so edges are worth somewhat more, not uniquely
    more. Players lose 56% of their middlegame discs on edge moves, which are 52% of their moves.

### 7. Can that judgment be learned from examples?
`scripts/lessons/learnability.ts`, with training data from `label.ts`.
- **Learners:** pattern learners like the edge and corner tables of classic Othello programs. Each is trained on N
  middlegame positions, with the engine's value for every move: the feedback a guess-the-move exercise gives.
- **Training data:** 118,000 positions from 4,000 WTHOR games of 2015–2021, labelled at level 10.
- **Test set:** 18,940 positions from 642 games of 2022–2025, at level 16. These are the sample games plus 400
  others, so no test game was used in training.
- **Fitting:** regularisation is chosen on held-out training positions, never on the test set.
- **Intervals:** 90%, from resampling test games. Comparisons are paired, on the same positions.

| Middlegame, no reading: discs lost per move after N positions | 100 | 1,000 | 3,000 | 10,000 | 30,000 | 100,000 |
|---|---|---|---|---|---|---|
| Countable features only | 4.82 | 4.76 | 4.77 | 4.83 | 4.83 | 4.82 (1265) |
| + edge shapes | 4.34 | 3.79 | 3.63 | 3.59 | 3.54 | 3.51 (1585) |
| + edge shapes + corner blocks | 4.74 | 3.79 | 3.53 | 3.41 | 3.35 | 3.29 (1640) |
| + edge-with-X shapes + corner blocks | 4.80 | 3.81 | 3.49 | 3.35 | 3.23 | 3.19 (1665) |

The rules lose 5.09 on these positions (about 1205). Against counting alone, edge shapes from 3,000 positions save
1.14 discs a move [1.07, 1.27], and the richest model from 100,000 saves 1.63 [1.57, 1.76].

- **Counting learns nothing from experience.** Its best weighting is found from 100 examples, so rules were the
  right way to teach it.
- **Shape judgment is learnable, and quickly at first.**
  - 1,000 positions (about a month of daily practice) take the middlegame from about 1205 to about 1510.
  - 3,000 positions take it to about 1550–1590.
  - 10,000 positions (about a year) take it to about 1610–1625.
  - After that it is slow: 100,000 positions give about 1665.
- **Edges are most of it, and there are few of them.** In 118,000 middlegame positions there are 1,155 distinct
  edge shapes, but the 52 most common cover 90% of all edges and 94 cover 95%. A curriculum can teach those by
  name and drill them.
- **Limits.**
  - These learners remember every example and see the value of every move.
  - People forget, which spaced repetition offsets, and usually see feedback on fewer moves.
  - People also generalise through concepts, which tables can't.
  - So the numbers measure how much there is to learn from N examples, not how fast a person learns it.

**Judgment and reading together.** The tables above fit which move is better within a position, the feedback
guess-the-move gives. That leaves a pattern's value across positions undefined, so those learners can't read. Refit
on the engine's value of each position instead, the learners can read, by minimax over every line. Same test
positions:

| Middlegame: discs lost per move (about WOF) | No reading | + their best reply | + 3 moves |
|---|---|---|---|
| Counting features (100,000 positions) | 4.96 (1235) | 3.49 (1590) | 3.13 (1685) |
| Book ideas, teacher's weights | 5.74 (1060) | 3.92 (1480) | 3.32 (1630) |
| Edge-with-X shapes + corner blocks, 3,000 positions | 3.75 (1525) | 3.37 (1620) | 2.76 (1800) |
| Same, 10,000 positions (about a year) | 3.47 (1595) | 2.99 (1730) | 2.47 (1890) |
| Same, 100,000 positions | 3.32 (1635) | 2.61 (1845) | 2.18 (1990) |

- **Judgment and reading add up.** Neither gets past about 1700 alone; together they reach the 1800–2000 range.
- **A year of examples plus 3 moves of reading plays the middlegame like about 1890.**
  - Reading only the best-looking lines, as people do, costs roughly 100 points (study 6), so about 1800.
- **The 2150 target needs about 1.9.** That is more than the best combination here: years of examples, deeper
  reading, or both, which fits a multi-year path.
- **Caveat:** full-width reading over-credits a person, and pattern tables under-credit human abstraction. The
  WOF figures are a guide to the size of each effect, not a forecast for any one learner.

### 8. Can a short test measure a learner's level?
`scripts/lessons/choice.ts`.
- **Data:** the 250 rated sample games, every position's moves valued at level 16. Scales are fitted on the
  even-numbered games and checked on the odd ones.
- **Synthetic test-takers:** N positions drawn from one band's held-out games, with the moves those players
  chose. The error measures what the positions alone contribute.

**Precision.** RMS error in WOF points:

| Phase | 20 positions | 40 | 80 |
|---|---|---|---|
| Opening | ±290 | ±205 | ±150 |
| Middlegame | ±340 | ±260 | ±200 |
| Last 14 empties | ±480 | ±365 | ±290 |

**What did not help:**
- **Other scoring rules.** Discs lost capped at 10, a log of the loss, the share of moves losing 2 or fewer, and a
  one-parameter choice model ("pick a move with probability ∝ e^(β·value)") all came within about 10% of plain
  discs lost.
- **The choice model's own fit.** β rises steadily with rating in every phase, but the model is miscalibrated: where
  it gives the best move 17%, players found it 36% of the time.
- **Choosing "discriminating" positions from engine values.** These were the positions where a bot of about 1550
  loses most more than one of about 2090. They were no better than random positions.

**What we learned instead:**
- **The scale is the larger uncertainty.** The middlegame scale fitted on half the games is about 120 points off
  the other half, whatever N is: 25 games per band don't pin down a band's average loss. More rated games would
  tighten it.
- **Positions from weaker players' games are not harder.** A fixed bot loses the same on every band's positions,
  within 0.1–0.2 discs.
- **Humans don't find hard what a bot finds hard.** Each band was matched to the softmax bot that loses as much on
  its middlegame positions. On subsets, humans lose:
  - 1.4–2.8 times the bot's loss where there are 7 or fewer moves, or where the best move stands out by 6 or more
    discs. That's blunders in "obvious" positions, and the strongest players show it most.
  - 1.1–1.9 times as much late in the middlegame (24 or fewer empties).
  - 0.5–0.9 times as much early in the middlegame (36 or more empties), where strong players know the positions.

  So a test can't be equated through a bot, and a ramp of easy positions would bias any score.

**Design consequence.** A one-off test can't give a usable reading in a 20-minute session. The level instead
comes from the learner's first tries on fresh positions, pooled over weeks:
- served at random, as games serve them;
- scored by discs lost, on the players' own scale.

At 8 a day, 150 positions (about three weeks) give a middlegame level to about ±200 (90%); a few months narrow it
further. The same moves train judgment and measure it.

### 9. Can edge judgment be taught as families of edge moves?
`scripts/lessons/edgefam.ts`.
- **Families:** a family is an edge move described by the edge's pattern seen from the mover (empty, mine or theirs
  on its 8 squares, mirror images merged) and the square played. There are 2,207 in the 118,000 training positions.
  Three richer versions add:
  - the two X-squares;
  - "can they answer on this edge?";
  - a comparison with the other moves: as quiet as the quietest, or leaving the fewest replies.
- **Policy:** the rules, with the verdicts of the K most common families. Play an edge move from a family that is
  usually good; avoid one from a family that is usually bad. The thresholds are chosen on training positions.
- **Test set:** 7,467 middlegame positions of the 2022–2025 rated sample.

| On the test positions | Discs lost per move | About WOF |
|---|---|---|
| Rules (S2) | 5.03 | 1220 |
| Rules + verdicts of the 50 / 100 / all most common edge families | 4.93 / 4.86 / 4.71 | 1240 / 1260 / 1290 |
| Rules + verdicts of all families with X-squares, or with "can they answer?" | 4.53 / 4.46 | 1330 / 1350 |
| Rules + verdicts of all families with "as quiet as the quietest", or "fewest replies" | 4.67 / 4.66 | 1300 / 1305 |
| Rules + perfect edge knowledge | 1.78 | 2165 |
| … only avoiding the rules' bad edge moves | 4.37 | 1365 |
| … only finding the good edge moves the rules miss | 2.84 | 1775 |
| Rules + perfect knowledge of the non-edge moves (control) | 2.47 | 1890 |

- **Edge moves can't be taught as verdicts.** Nearly every family is "usually bad, sometimes best":
  - the 40 most common lose 6–24 discs on average;
  - yet each is within a disc of the best move 1–39% of the time.

  Whether this edge move is right depends on the rest of the board.
- **The oracle's value is in finding good moves, and edges aren't unique.** Avoiding bad edge moves is worth
  little, and never playing an edge move is worth nothing (5.05). See the correction to study 6.

### 10. How many edge patterns does judgment need?
`scripts/lessons/learnability.ts` with `TOPK`.
- **Method:** study 7's learners are trained, then keep only the values of the K most common patterns of each kind.
  All other patterns count as 0, and the countable features keep their weights.
- **Why this works where study 9 didn't:** a move off the edges never changes an edge. So this judgment amounts to
  the value of each edge move's pattern change, weighed against mobility and the rest. Study 9's verdicts skipped
  that weighing.

| Middlegame, no reading (about WOF) | Patterns known: 10 | 25 | 50 | 100 | 200 | all |
|---|---|---|---|---|---|---|
| Edge shapes, 10,000 positions | 4.47 (1345) | 4.17 (1415) | 3.91 (1475) | 3.72 (1520) | 3.60 (1550) | 3.60 (1550) |
| Edge shapes, 100,000 positions | 4.46 (1350) | 4.14 (1420) | 3.92 (1470) | 3.73 (1520) | 3.58 (1555) | 3.52 (1585) |
| Edge-with-X shapes + corner blocks, 100,000 | 4.64 (1305) | 4.16 (1420) | 3.99 (1455) | 3.80 (1505) | 3.60 (1550) | 3.19 (1665) |

Countable features alone lose 4.82 (1265).
- **50–100 edge structures carry most of it.** Knowing the values of the 50 most common gives two-thirds of the
  gain from edge patterns, and the top 100 about four-fifths. That is a list a person can learn.
- **What to teach is values, not verdicts.** Each structure is better or worse for its owner by about so many
  discs, weighed against mobility. This matches how strong players talk about edges: balanced, unbalanced, wings,
  holes. It is what the books' edge chapters describe for a handful of shapes.
- The edge-with-X model needs many more patterns to pay off. Edge shapes alone are the teachable form.

**The values the app uses** (`src/core/edge-values.ts`, exported from the edge model fitted on all 117,972
training positions):
- Each value covers a whole edge: its pattern plus the C-square and edge-disc terms that sit on it.
- Only changes are meaningful. The judgment compares moves within a position, so a structure that no edge move
  can change (such as the opponent's full balanced edge) has an arbitrary number.
- **Checked on the held-out 2022–2025 positions** (`edgefam.ts`):
  - a value exists for 95% of the edge moves available;
  - of two edge moves at least 2 discs apart, the one with the higher value change is the better 72% of the time
    (chance: 50%);
  - used as a rule on top of the rules ("play a change of +4 or more, avoid 0 or less"), they reach only about 1300.

  So they are evidence to weigh, not a rule, as study 9 found.
- **What the same judgment prices the books' ideas at,** in discs:
  - a move of mobility: 0.65;
  - a corner: 5.4;
  - an X-square with its corner empty: −7.0;
  - a C-square with its corner empty: −3.7;
  - a frontier disc: −0.84;
  - a stable disc: 0.65.

## What this means for the curriculum
The studies agree on one picture:
- **Rules** (S1–S2) are learned quickly and are worth about WOF 1100–1200. Corner safety is most of that value.
  The countable judgments the rules teach can't be improved by experience (study 7), so rules were the right way
  to teach them.
- **Openings** are memory. An opening as good as 2100+ players', with a rules-level middlegame, gives about 1500.
- **Endgames** are counting. The realistic target is about 1 disc a move over the last 14 empties, not perfection.
- **The middlegame is half of every step**, and it needs two skills that add up:
  - **judgment** of positions, mostly of edges, learned from examples;
  - **reading** ahead.

  Either alone reaches about 1600–1700. Together: a year of examples (10,000 positions) with 3 moves of reading
  gives about 1890, or about 1800 reading selectively as people do; 100,000 examples give about 1990 (study 7).

So after the S1 basics, the curriculum should be organised around four tracks that run every day, not around a
chain of rule units.

| Track | What it trains | Format | Measured by |
|---|---|---|---|
| Judgment | Middlegame position sense, mostly edges | Guess-the-move on real positions from tournament games (any band: their difficulty is the same, study 8), the engine's value for each move, feedback in the concepts' words; the ~50 most common edge shapes named and drilled as families; misses return by spaced repetition | Middlegame loss on first tries, on the players' scale (study 8) |
| Reading | Seeing 2–4 moves ahead | Puzzles from "take a corner in 2" to 4-move lines; guess-the-move answers that need the opponent's best reply | Puzzle accuracy by depth; middlegame loss |
| Openings | A repertoire | Lines both colours play, from what 2100+ players choose in WTHOR, growing from 6–8 moves to 20 | Opening loss per move |
| Endgame | Counting | A ladder from 4 empties up, exact answers | Loss per move by empties |

Plus games, every one reviewed, which is where the tracks meet.

**The concept units become vocabulary, not gates.** The S2 units and the books' later chapters stay as short
lessons that give names to what the tracks show: stability, walls, poison, parity, tempo, defense, tesuji. They
are brought in when a learner's mistakes call for them, not as prerequisites to unlock the next stage.

**The beginning stays short.** S1's eleven units are the basics a beginner needs before feedback in the judgment
track means anything. The judgment track starts once corners and X-squares are done, within the first weeks. It
uses real positions at random rather than an easy ramp: easy positions would bias its measurement, because humans
blunder most in the "obvious" ones (study 8).

**Time.** The middlegame is half of every step, so judgment and reading should get about half the daily time
after S1. Openings and endgames get about a fifth each, and game review the rest.

## How it gets evaluated
The six questions above stand. Three instruments make them concrete for any learner:
1. **Measured practice.** First tries at fresh positions from WTHOR games, served at random, are scored on the
   players' own scale: discs lost per move by WOF band (study 8). The guess-the-move block does this for the
   middlegame, and the same can be done for openings and endgames.
   - It works from the first weeks and needs no rated games, though a few weeks' positions are needed for a usable
     range.
   - Caveat: the learner has no clock, and the players had one. Positions are not "real" games, so the level is
     checked against the move profile of games.
2. **A move profile for every game played or imported:** loss by phase, kind of square and flag, as in study 1. It
   shows whether a track reaches games.
3. **Experiments inside the curriculum.** One example is edge-shape families: train half, hold the other half back
   for a while, then compare accuracy on unseen positions of both halves, and middlegame loss in games. That tests
   whether guess-the-move actually builds the judgment study 7 says it can, with one learner or many.

## Recommended next steps, in order
1. **Guess the move, measured (done).** Since 2026-12-10, a 5-minute block of 8 fresh middlegame positions from
   WTHOR 2022–2025 games, every move valued at level 16 (`scripts/practice/judgment.ts`, `src/core/judgment.ts`).
   - It opens once corners and X-squares are done, on days without a game.
   - After each answer: every move's value, then why the best move is better, in the units' terms.
   - The progress summary gives the middlegame level over the last 150 positions, with a 90% range.
   - 18,894 positions: about six years at 8 a day.
2. **Next for judgment:**
   - **Edge structures as values (studies 9 and 10).** Done in feedback: when the chosen or the best move is an
     edge move, guess the move shows the edge before and after as a strip of 8 squares, the typical change in its
     value, and one sentence comparing the two moves. When the values point the other way from the engine, the
     sentence says the answer lies elsewhere on the board.
     - **The edge drill (done; rebuilt after [10](10-review.md)):** 4 quick questions at the start of the block
       (`src/core/edgedrill.ts`).
       - Each question is one edge on its own and two choices: an edge move against the quietest move elsewhere,
         or two edge moves on it.
       - First version: the answer was the larger value change. On real boards that was right 72% of the time,
         and only 48% when the values differed by 2–4 discs. Now the answer is the tournament record: 133
         decisions where one choice was better in at least 3 of 4 cases, right 84% of the time on held-out games.
       - But tournament players at every level already make these choices: following the drill saves almost no
         discs, and costs some from 1500 up. Doc 10 plans to serve it only to learners who make its mistakes.
       - Misses come back by spaced repetition on the same edge: the structure's value is what's being learned.
     - A hold-out test of transfer can't work: players choose the drill's worse option in about 1% of decisions,
       so a month holds about six (doc 10, §3).
     - Not as rules: verdicts on edge moves are worth almost nothing.
   - **The move profile of games:** loss per phase per game on the same scale, to check practice against play.
   - **More rated games** to tighten the scale (study 8).
   - **The hold-out experiment:** train half of the edge families first, and compare.
3. **Then the endgame ladder and the opening repertoire.** Both are well defined and have exact answers.
4. **Then the reading track:** puzzles graded by depth.
5. **Recast S2 as vocabulary lessons**, and put the stage gates in WOF terms per phase.
6. **No more rule units.** Japanese ideas (tempo 余裕手, key squares 先着・消去・悪化, seed discs 種石) are checked
   against strong players' games before they become lessons.
