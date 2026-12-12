# Othello knowledge base

Distilled from the three books in `books/`. Each concept points back to its source so the
app can pull the original example positions.

| Key | Book | Notes |
|---|---|---|
| **R** | Brian Rose, *Othello: A Minute to Learn... A Lifetime to Master* (2005), 169 pp. | The main text. 397 diagrams, 78 chapter exercises, 99 take-a-corner puzzles; answers start at p.143. Vector diagrams (WZebra). Text extracts cleanly. Uses **f5** as move 1. |
| **L** | Ted Landau, *Othello: Brief & Basic* (rev. 1987/1990), 63 pp. | "21 Points". 92 diagrams, 11 annotated expert transcripts. **The PDF text layer is scrambled (custom font encoding); it must be OCR'd** (tesseract works). Scanned diagrams. Uses **c4** as move 1. |
| **F** | Randy Fang, *Othello: From Beginner to Master*, beginner part only (2003), 65 pp. | Very gentle. ~160 raster WZebra diagrams, ~28 exercises (several answers exist only as images). |

References look like `R 5-20` (Rose diagram 5-20), `R Ex 9-7`, `R P42` (puzzle 42), `L #7 / L D15` (Landau point 7 / diagram 15), `F p.29`.

Notation: columns a–h left→right, rows 1–8 top→bottom; a1 top-left. Black moves first.
Start: white d4 e5, black d5 e4. Transcripts are move strings (`f5d6c3d3c4…`) or a 60-number grid.

---

## Squares and vocabulary

```
   a b c d e f g h
1  . C A B B A C .      . = corner
2  C X . . . . X C      C = C-square (edge, next to corner)
3  A . . . . . . A      A = A-square, B = B-square
4  B . . . . . . B      X = X-square (diagonal to corner)
5  B . . . . . . B      Sweet 16 = c3–f6
6  A . . . . . . A      Main diagonals: a1–h8 "whiteline",
7  C X . . . . X C                      a8–h1 "blackline"
8  . C A B B A C .
```

- **Stable disc**: can never be flipped. **Frontier disc**: borders an empty square (edge discs usually not counted). **Wall**: connected group of same-color frontier discs. **Interior disc**: fully surrounded.
- **Safe move**: does not concede a corner. **Run out of moves**: no safe moves left.
- **Quiet / loud move**: creates few / many new frontier discs. **Perfectly quiet move (PQM)** (Kling): the only new frontier disc is the one placed. In Fang's version: flips exactly one disc and gives the opponent no new moves.
- **Poison disc**: a disc that turns a would-be quiet move into a loud one. **Poisoned move**: the move it spoils. **Self-poisoning / unpoisoning** (L #11).
- **Free move**: available only to you, can be deferred, and opens no safe reply. **Tempo**: getting one more viable move than the opponent in an area, which hands them the burden of starting play elsewhere ("hand over the move", like *sente*).
- **Pair**: two empties where a move into one is answered in the other. **Swindle**: you get both squares of a pair because the opponent has no legal access to the second one.
- **Access**: you can legally play there. **Semi-forced move**: forced by tactics (usually "or lose a corner"), not by the rules.
- **Edge patterns**: *unbalanced edge / wing* (5 same-color discs including one C-square, both corners empty); *balanced edge* (6 discs b–g, often the best edge); *unbalanced three/four*; *table* (both A-squares); *Boscov* (3-disc pattern); *even-four*; *dual-unbalanced*; *hole* (gap you can't fill but the opponent can wedge); *wedge* (disc between two enemy edge discs). Edges can be *open/closed/secure/resolved* (L #20).
- **Region**: a separate area of empty squares. **Parity**: getting the last move in every or almost every region.
- **Tesuji**: a standard good move in a recurring pattern.

---

## Skill tree

Levels follow roughly R Part I → L 21 points → R Part II. Each level lists principles, the
exceptions the books stress, sources, and drills the app can generate.

### L0 · Rules and board vision
- Legal moves, flips in all 8 directions, no chain reactions, mandatory passes, game end, scoring (in tournaments a wipeout counts 64-0 and empty squares go to the winner). R ch1, F pp.5–12, L rules.
- **Board vision is the core skill of strong players.** "At the highest levels nearly all thinking is visual" (R ch14).
- *Drills*: find all legal moves (F p.12 answers), predict which discs flip, replay a transcript and check the final position (F p.11), blindfold "what does the board look like after these 4 moves".
  *Built (2026-12-11):* the blindfold drill is in the warm-up: after 1–6 listed moves, find every legal move.
- *Observed (2026-12-11, [plan 13](plans/13-coach-review.md)):* a beginner's first answers found every move that flips
  along a row or column (26 of 26), but only 15 of 22 that flip only along diagonals; every square given that wasn't a
  move was the other side's. Feedback now says why each square is or isn't a move, and the diagonal-richest positions
  come next while the gap lasts.

### L1 · Corners and stability
- Corners can't be flipped; build stable discs out from them (R ch2, F "Corners are good", L #1–2).
- An X-square early almost always gives up the corner (R 2-4/2-5). How dangerous a C-square is depends on the rest of the edge: worst when isolated or when the next A-square is empty (R 2-6…2-10, L #6 isolated C-square traps D12–14). C-squares are fine next to your own edge discs (R 2-11…2-13). *Measured (2026-12-09, [plan 08](plans/08-choosing-a-move.md)):* next to an empty corner, 6 C-square moves in 7 cost 6+ discs (X-squares 9 in 10), and joining your own edge discs still leaves 68–74% bad; a C-square needs no corner now or in two and no opponent play on that edge, and even then it is often not best.
- **Exceptions**: a static "square value" table is wrong (L #2); corners lose value late in the game (F p.59, where a1 loses and a2 wins); corner sacrifices are routine for experts. *Measured:* an available corner is within 1 disc of best only 40–44% of the time, and 95% of passed-up corners are still there a move later ("the corner won't run away"); a corner opening 4+ more squares than the quietest move is bad 58–61% of the time.
- Technique: consolidate the area around your corner; when your opponent is helpless, keep them helpless ("simple is best", F p.55, R 6-1…6-3).
- **Threat check** (added 2026-12-07, implied throughout R and L): before every move, ask what it gives the opponent, starting with "can they take a corner?". It's the habit that stops most beginners' losses, and the first step towards defense (L5).
- **Reading** (added 2026-12-07): playing moves in your head, trained with Rose's take-a-corner puzzles (R ch15). "In 2" belongs here, "in 3" in L2; they're filed under L8 only for the tactics they use.
- *Drills*: build stable discs (R Ex 2-3/2-4), wipeout sequences (F pp.20, 57), "is this C-square safe?", "which moves give a corner?".

### L2 · Mobility, frontier, quiet moves (the "secret")
- Win by forcing the opponent into bad moves: leave them few options, all bad (R ch3, L #3–4, F "Greed").
- Flipping many discs early creates walls and runs you out of moves (R 3-1…3-12). **Having to move is bad in Othello**: making it White's turn in R 3-15/3-16 turns +1.7 into −8.8.
- Prefer quiet moves; **if a PQM exists, it is almost always right** (F p.29). Moves that flip only diagonally are often quiet (R Ex 3-2).
- **Openness** (開放度, *kaihōdo*), the measure Japanese players use: the empty squares next to the discs a move flips, each counted once (the placed disc doesn't count). Lower is quieter. On 300 self-play positions it found a move within 2 discs of best far more often than "fewest new frontier discs" or "fewest flips" (53% / 24% / 13% before 27 discs; [plan 07](plans/07-openness-and-edges.md)).
- *Evaporation*: keep a low disc count early (L #4). Taught here as a result of quiet play rather than a rule: "fewest flips" alone is a poor guide (see openness above). *Mobility optimization* counts option quality as well as quantity. *Dynamic square evaluation* (L #3, D7–9: the same f8 move is a disaster, mediocre, or excellent depending on the position).
- Loud moves snowball because poison discs ruin your future quiet moves (R 3-22…3-24).
- *Regional mobility* (L #13 D46): play where the opponent already has the most moves, or where your own moves are scarcest.
- Wipeout safety (*over-evaporation*). Keep an **anchor**, ideally an A-square edge disc (R 5-27…5-30). Fang's priority when low on discs: a stronghold on an edge, then a move that flips in two directions, then a line the opponent can't immediately re-flip (F pp.37–40).
- *Checkerboarding* is the opposite of evaporation: a risky opening tactic (L #13 D47–48).
- *Drills*: find the PQM (F p.36), "which move gives the opponent the fewest new moves", frontier counting, "spot the poison disc".

### L3 · Openings
- Phase boundary: the opening ends when the first edge square is taken (R) or around move 20 (L).
- Move 2 is perpendicular, diagonal, or parallel; parallel is inferior (R 4-1…4-3, L #14). Always play move 1 on the same square so positions repeat (R uses f5).
- Center control and compactness; re-flipping the disc just flipped is often good (F p.44). Quiet in the middle; avoid jutting out (R 4-11…4-13). The "Sweet 16" is a useful default (F) but "not sound advice" as a rule (L #15).
- Kling's theory (L #15): most opening moves either take a PQM, set one up (offense), or deny the opponent's (defense). Never create a PQM for your opponent. *Waiting moves*.
- Named lines in c4 orientation (L #14). Diagonal: c4 c3 d3 c5 d6 f4 f5 → Maruoka (e6 c6 d7) or Tanida (d2 g4 d7); chimney (…d6 e3); Heath (5.b4); 5.f6; 5.b3. Perpendicular: c4 e3 f4 c5 d6 f3 → Inoue (d3 b4/c2), Rose (e6 c3 d3 e2); Mimura (6.e6). R ch16 covers the Tiger (5 moves) in a Seeley–Suekuni WC final. **The app must normalize lines across the 8 board symmetries.**
- **Building an opening book (R ch11)**:
  1. Keep two books: a research book and color-specific cheat sheets you actually memorize. Rose won a World Championship with about 300 lines.
  2. Grow the book from your own games: engine-review your opening mistakes one move at a time.
  3. Principles: choose uncommon openings; choose lines with many good options for you and few for the opponent; never accept a computer eval worse than −4; don't prepare against lines where you're already +4.
  4. For each candidate move weigh: engine eval, frequency (Thor database, recent games only), number of opponent replies better than −2, how often real opponents found a decent reply, and the number of replies played more than 10% of the time.
  5. Test lines by playing them out against yourself.
- Perfect play is a draw. Black has very few drawing lines; White has many (R ch11). (Confirmed since: Othello was weakly solved as a draw in 2023.)
- *Drills*: opening repertoire with spaced repetition (play the line, the app plays opponent replies weighted by frequency), "find the PQM / block the PQM" in opening positions, Rose's defensive sequences (R 7-4…7-12).

### L4 · Edges and tempo
- Edge moves are almost half the game, and **edge mistakes usually decide games** because they lose tempo (R ch5).
- **Free moves are money in the bank**: don't spend them until needed (L D29). Several free moves may have to be taken in order (R 5-3). Don't hand your opponent one (R 5-4…5-6).
- Sacrificing a corner for a tempo can be correct: Tamenori's a5!! (R 5-7…5-9). Double and triple tempo gains exist (L #9, L D84).
- **Unbalanced edges** are targets: attack with an X-square, then wedge (L #7 D15–16). First decide which corner is worth more (R 5-13…5-15, R Ex 5-4). Turn the opponent's edge into an unbalanced one (R 5-16…5-19). As the defender, balance the edge first, or delay taking the offered corner. Taking an unbalanced edge is fine when the opponent can't wedge (L D17–18).
- **Gaps**: a 2-square gap (a pair) is better than a 1-square gap (R 5-20…5-25). The exception is the A-square standoff (R 5-26). Leave pairs untouched until there is a reason to fill them; they can matter for diagonal fights later (R 6-31…6-33).
- **Starting an edge** (L #19): look at what the edge move flips behind it (L D78: c1 flips c2+d2 and closes the edge; h6 keeps access). Taking an edge head-on vs slanted. Answering a slanted entry: "American" (tempo, a3) vs "European" (position, a4).
- **Developing an edge** (L #20 D80–84): tables, holes, Boscov patterns, edge traps (f8 denying d8; b1 for a triple tempo).
- **Resolving an edge**: this usually helps whoever is ahead. Stop the opponent from resolving theirs (L D86: b2!).
- The constant trade-off is **tempo vs position**.
- Edges as shapes (R ch12): good for tempo in the midgame, liabilities later. Adjacent edges beat opposite edges. Losers average more edge discs (Kierulf), partly because desperate players grab edges.
- *Drills*: "gain a tempo" (F p.53), "which edge move", "attack or not attack this wing", free-move spotting, pair recognition.
- *Measured (2026-12-11, [plan 12](plans/12-coach-review.md)):* as lenses on rated games, **free moves** are worth 0.15
  discs a move at 1500–1799 and 0.11 at 1800–2099; **taking over an edge** (an edge move flipping their edge discs,
  giving no corner) 0.14 and 0.10. Wedges, balanced edges and "leave them no safe move" are worth 0.03 or less.

### L5 · Defense and access
- Three defenses (R ch7, L #11): **deny access** (flip the disc they need), **take the square yourself**, **poison it**. Pick by side effects. Even a loud defensive move beats letting the opponent make a great quiet move (R 7-10, 7-12).
- Combine offense and defense in one move (R 7-19…7-21).
- *Semi-forcing moves*: threaten a corner so the forced reply flips what you need (L #12 D44–45). *Sealing off* a region (L D38–39).
- *Drills*: "your opponent threatens X; stop it" (R Ex 7-1…7-6), "what is the opponent's best move here?" (threat detection).

### L6 · Endgame technique
- When winning: keep the opponent out of moves, simplify, and choose the least disruptive flip (F p.55, G3 vs D3).
- **Interior sweep**: build stable interior masses while sacrificing edges or corners. Start next to the edge you own (R 6-4…6-15, L D66–68).
- **Diagonal control** of the main diagonals makes X-squares safe and often wins the race. Late-game access to X-squares matters (R 6-16…6-21). **Breaking a diagonal**: prefer moves that flip along the diagonal, and expect fights back and forth (R 6-22…6-30).
- In close games, start taking discs around 8–10 empties (F p.59). If one sequence gives you all the remaining moves, it is probably best (F p.61).
- "Expect the unexpected" (L #18 D72–76): odd access problems decide endgames.
- *Drills*: sweep to a wipeout, "break the diagonal", "grab the diagonal" (R Ex 6-x).

### L7 · Parity and counting
- **Even number theory**: let the opponent move first into even regions; you want the last move in each region. Play into odd regions (R ch8, L #10). White has parity by default (60 empties) unless there has been an odd number of passes. A 4-square region matters more than a 2-square one. Giving up corners for parity can be right (R 8-10…8-12).
- **Anti-parity**: if the opponent is walled off from an odd region, save it for last (R 8-13…8-18).
- **Hyper parity**: if you can't move into an even region at all, the opponent must open it (R 8-22…8-27).
- **Feeding**: give the opponent a move inside a region to win back parity (R 8-28…8-33, L D70–71).
- Parity is a guide, not a law. In R 8-19…8-21, c1 beats d1. Running the opponent out of moves still comes first. *Measured (2026-12-09, [plan 08](plans/08-choosing-a-move.md)):* with 4–14 empty squares, an odd-region move is within 2 discs of perfect play 46–47% of the time (even: 24–28%); fewest replies alone 53–57%; fewest replies with parity breaking ties 57–60%, the best simple rule.
- **Counting** (R ch13): count your discs by column. Count in one step (skip discs that will be re-flipped) rather than two. Use *disc count* for long sequences and *plus/minus* for 2 empties. Use *cancellation* for nearby gains and losses. *Branching* is minimax: once a line wins you only need to check refutations, and parity tells you which lines to count first. Experts look for lines with no branches.
- With 2 empties, a move that swindles is always better (R Ex 13-3).
- *Drills*: count the last 2/3/4… empties (R Ex 13-1…13-6, F p.63). Play out an endgame perfectly against the engine (Icare / Happy End style, 6–12 empties, stepping up). Parity quizzes ("which region first?").
- *Observed (2026-12-12, [plan 13](plans/13-coach-review.md) finding 6)*: started cold at 3–5 empties, a beginner clicked in 15–40 s without counting and lost 2.9 discs a move. Teach the counting step first (a move gains 1 plus its flips; follow only what changes, from the score), start at one empty square, and ask for the count after the learner's own move so it can always be answered.

### L8 · Tesuji catalog
Corner attacks (R ch9). Each threatens a corner so both defenses are bad. Always check whether the opponent can simply give up the corner.
1. **Force a wall** (R 9-1…9-6).
2. **Make the opponent flip your poison discs** (R 9-7…9-9).
3. **Gain access to a vital square** (R 9-10…9-12).
4. **Diagonal grab** after a corner attack (R 9-13…9-15).
5. **Double corner attack**: attack the corner from both edges instead of taking it (R 9-16…9-21).
6. **Double unbalanced edge**: attack the less valuable corner to win the more valuable one (R 9-22…9-24).
7. **Stoner trap** (R 9-25…9-48, L #8 D19–21). Play an X-square that controls the main diagonal, then attack the far corner along the edge; defending flips the X-square and loses two corners. Preconditions: a suitable enemy edge, the X move controls the diagonal, an enemy disc in the X-square's column, and you keep access to the attack square. Common failures: you lose access to the attack square, or the opponent defends without flipping the X. Avoid tunnel vision; often the quiet move is stronger (R 9-31…9-36). Puzzles: R Ex 9-7…9-15 (Stoner's 1981 set).

Swindles (R ch10):
8. **Corner/C-square swindle**: take the corner without giving access to the C-square. Set it up with a corner attack or by extracting discs (R 10-1…10-9). The reverse order also exists (R 10-10…10-12).
9. **C/A swindle** (R 10-13…10-18).
10. **Boscov swindle** (R 10-19…10-21): moves that flip discs next to the edge invite swindles.
11. **Four-in-the-corner swindle** (R 10-22…10-24): g8!
12. **A/B swindle** (R 10-25…10-30).
13. **Landau maneuver**: give up a corner to own the whole b-column and get a double swindle (R 10-31…10-33, L D88).

Other:
14. **Inviting a wedge** to run up the score (R 10-34…10-36).
15. **Diagonal grab for 3 of 4 in a corner**: wait until the opponent breaks the diagonal before giving the corner back (R 10-37…10-43; also R ch16 move 41).
16. Isolated C-square trap (L #6) and edge traps (L #20).

- *Drills*: pattern recognition ("is a tesuji available?"), "will this Stoner trap work?" (yes/no plus the refutation), and Rose's 99 take-a-corner puzzles (R ch15: "in 2", "in 3", "in 4").
- *Measured (2026-12-11, [plan 12](plans/12-coach-review.md)):* as a lens, an X-square attack that forces a corner
  within 3 (the Stoner trap's result) is worth 0.05 discs a move at 1500–1799 and 0.029 at 1800–2099 (just under the lens bar), and players miss
  it where it decides (1500–1799: found 49% of the time in the middlegame). Swindles (both squares of a pair) are
  worth 0.01, since players already find them.

### L9 · Advanced midgame judgment
- **Good shape vs bad shape** (R ch12). Good-shape moves need little reading. Bad-shape moves must be read out, at least far enough to have an answer to the natural reply (R 12-11…12-19).
- To exploit the opponent's bad shape, imagine playing several moves in a row; pick the start that gives you the most (R 12-1…12-4).
- Learn to spot the **hot spots** each side wants, then find ways to set up your key move (Tamenori f2!, R 12-7…12-10).
- Quick verification: for a good-shape candidate, check that every opponent reply leaves you another good-shape move (R 12-6).
- Landau's patterns (L #16): **sandwich** (the inside player is ahead), **X pattern** (even), **double wall** (a waiting contest), **edge double wall / edge creeping** (Heath opening; all-or-nothing), **checkerboard** (usually loses in the midgame).
- **Prioritization and decisive moves** (L #21): find the single most important issue (e.g. "stop them taking the diagonal") and act on it, sacrifices included. Don't wait for a better moment that never comes (L D87, D90).
- "Everything I've written here is wrong, at least some of the time" (L conclusion). **Principles are a vocabulary for judgment, not an algorithm.**

### L10 · Practical play (added 2026-12-07; not in the books)
What S5–S7 need beyond the books:
- **Time management**: tournament games run on a clock. Bank time in the opening with a known repertoire; spend it at the midgame turning points; keep enough to count the endgame.
- **Tournament practice**: recording your games, handling the clock, playing several rounds in a day. Disc margins matter for tiebreaks, so keep counting when the game is won. When losing, play for the opponent's mistakes (swindles, traps); when winning, simplify (L6).
- **Game review**: engine-review every serious game and turn its mistakes into study (R ch11, ch14).
- **Opening depth**: the ideas behind each opening family, then lines deep enough for your level (S6: 20 moves).
- **Endgame speed**: perfect play from 16–20 empty squares under time pressure.

---

## Practice regimen (what the authors prescribe)
- Play a lot, **both colors equally**, at serious time controls. Avoid a steady diet of 1-minute games (R ch14).
- Count endgames every day, from 2–3 empties upward. It trains the visualization that every phase depends on (R ch13–14).
- Record every game and have an engine review it. Turn the mistakes into study (R ch11, ch14).
- Study expert transcripts by guessing each move before revealing it. Rose recommends all of Tamenori's games, and Takizawa's as Black for defense (R ch14).
- Solve take-a-corner puzzles to train reading (R ch15). Set every diagram up on a board (all three authors).
- Intensive periods (tournaments, multi-day practice) produce jumps in skill (R ch14).

## Where the authors disagree
- Sweet 16: a guideline (F) vs "not sound advice" (L).
- Where the opening ends: when an edge is taken (R) vs around move 20 (L).
- Edges: avoid them early (traditional) vs good for tempo but a later liability (R ch12) vs "neither extreme" (L #19).
- Who is favored: L (1987) says this is debated. R (2005) says it's probably a draw. It is now proven to be a draw.

## Since the books (as of 2026)
- Othello was **weakly solved in 2023: perfect play is a draw** (Hiroki Takizawa, using Edax).
- Strong open-source engines: **Edax**, **Egaroucid** (also has a browser build). Both are GPL-3.0. They give ground-truth move evaluations and perfect endgames at 20–30+ empties.
- Game database: **WTHOR** (French federation, ffothello.org). Free, 100k+ tournament games, Thor format.
- Online play: eOthello, Othello Quest, PlayOK.

## Book material inventory (seeds for the puzzle bank)
| Source | Positions | Answers | Format to extract |
|---|---|---|---|
| R chapters 2–13 | 78 exercises + ~300 illustrative diagrams | Text, pp.143–152 (some as transcripts) | Vector: render, then sample the 8×8 grid |
| R ch15 | 99 take-a-corner puzzles | Text, pp.153–160 | Vector |
| R ch1, ch16 | 9 full transcripts (2003 WC) | n/a | Vector, numbered discs |
| F | ~28 exercises + ~60 illustrative | Text or images | Raster: sample the grid |
| L | 92 diagrams + 13 transcripts | Inline text | Scanned, numbered discs: needs vision plus manual checking |

Every extracted position should be validated by an engine: check the side to move, confirm the book's answer is legal, and flag any disagreement with the engine's best move.
Keep extracted book content private (personal use only).
