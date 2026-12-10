## B3 Spike: the mistake tracer

[Shaping](11-shaping.md) · Script: `scripts/lessons/tracer.ts`

### Context
Shape B steers teaching by the learner's own mistakes (R2.2, R2.3). That needs each mistake traced to the idea that
would have avoided it. The app's explainer (`compareMoves` in `src/core/explain.ts`) already says why the engine's
move beats yours, but it has never been measured: how many mistakes it names, whether the named idea is really the
reason, and whether reading rather than an idea is often the reason.

### Goal
Learn what share of a player's mistakes can be traced, how trustworthy a trace is, how many mistakes are reading
mistakes, and whether one player's mistakes say something their rating band doesn't.

### Questions

| # | Question |
|---|----------|
| **B3-Q1** | Which detectors exist, and which ideas do they name? |
| **B3-Q2** | On tournament mistakes (more than 2 discs lost), by band and phase, what share of mistakes, and of the discs they lose, does the explainer name an idea for? |
| **B3-Q3** | When it names an idea, does following that idea instead recover the discs? |
| **B3-Q4** | What share of mistakes are reading mistakes: a strong evaluation with no search (engine level 1) doesn't see them, and a short search (level 3) does? |
| **B3-Q5** | Do players in the same band differ in which mistakes they make, stably enough that one learner's mistakes predict their next ones better than their band does? |

### Acceptance
The spike is complete when we can describe:
- what share of a learner's mistakes, and of their discs lost, can be traced, and to which ideas;
- how often a trace points to an idea whose move recovers the discs;
- how mistakes split between ideas, reading and neither;
- how much a learner's own mistake profile adds to their band's.

### Findings
1,116 labelled rated games of 2022–2025: 32,655 middlegame and 12,568 last-14 positions of rated players. A mistake
loses more than 2 discs.

**B3-Q1. Detectors.**
- `compareMoves` (`src/core/explain.ts`) names:
  - corners: the best move takes a corner;
  - threat check, X-squares and C-squares: your move gives a new corner;
  - wipeouts;
  - regions: with 12 or fewer empties, odd against even;
  - perfectly quiet moves;
  - mobility: 3+ more replies left;
  - quiet: openness 2+ higher;
  - corner in 2 or 3, only while that unit is in focus.
- `edgeComparison` (`src/core/edges.ts`) adds edge-structure values; the S1 checklist and unit ideas are in
  `src/core/ideas.ts`; forced corners are in `src/core/tactics.ts`.
- Nothing detects the ideas of L4–L9 beyond edge values (see B4).

**B3-Q2. How many mistakes get a name.**

| Band | Middlegame moves that are mistakes | Named: mistakes / their discs | Last 14: mistakes | Named |
|---|---|---|---|---|
| <1200 | 52% | 46% / 54% | 28% | 43% / 48% |
| 1200–1499 | 44% | 40% / 46% | 27% | 44% / 49% |
| 1500–1799 | 37% | 38% / 42% | 21% | 47% / 49% |
| 1800–2099 | 29% | 36% / 39% | 16% | 47% / 48% |
| 2100+ | 21% | 37% / 39% | 11% | 45% / 46% |

- **Middlegame names:** quiet 15–19% of mistakes, mobility 8–13%, perfectly quiet 7–10%. Corners, X-squares,
  C-squares and edges are 0–3% each.
- **Last 14 names:** corners 8–12%, regions 8–11%, quiet 4–9%, perfectly quiet 5–7%, X-squares 4–6%.

**B3-Q3. Is the name right?** When an idea is named for a mistake, how much following it recovers:

| Idea named | Mistakes | Fixed: its moves average within 2 discs | Recovered by a random move it allows | By its best move |
|---|---|---|---|---|
| Corners | 382 | 91% | 91% | 100% |
| Perfectly quiet | 1,168 | 79% | 77% | 100% |
| Mobility | 1,443 | 58% | 33% | 62% |
| Regions | 257 | 45% | 15% | 100% |
| Threat check | 47 | 40% | 35% | 100% |
| C-squares | 158 | 23% | 5% | 82% |
| Quiet | 2,747 | 18% | −23% | 91% |
| Edge values | 431 | 13% | −33% | 99% |
| X-squares | 290 | 10% | −44% | 87% |

- The names are true: the best move fits the idea, and the best move the idea allows recovers 82–100%.
- But only "corner" and "perfectly quiet" point at the move. The others narrow the choice and leave the rest to
  judgment. Avoiding an X-square at random loses more than the X-square did.

**B3-Q4. Reading.** Middlegame mistakes, 300 a band, revalued by engine level 1 (a strong evaluation with no
search) and level 3 (a 3-move search):

| Band | Level 1 sees it | Only level 3 | Neither | Named mistakes (level 1 / 3 / neither) | Unnamed |
|---|---|---|---|---|---|
| <1200 | 57% | 18% | 26% | 77% / 11% / 12% | 41% / 23% / 37% |
| 1200–1499 | 48% | 23% | 28% | 70% / 18% / 12% | 38% / 26% / 36% |
| 1500–1799 | 47% | 18% | 35% | 66% / 15% / 19% | 34% / 20% / 45% |
| 1800–2099 | 41% | 21% | 38% | 60% / 20% / 19% | 31% / 21% / 47% |
| 2100+ | 44% | 14% | 42% | 63% / 17% / 20% | 31% / 13% / 56% |

- About half of middlegame mistakes are judgment: an evaluation sees them without searching.
- The rest need reading: 14–23% within 3 moves, 26–42% beyond. The deep share grows with level.
- Named mistakes are mostly judgment; unnamed ones are mostly reading.

**B3-Q5. Do players differ?**
- **The mix of mistakes is what a player's band predicts.**
  - Predicting the kind of each mistake in one half of a player's games from the other half does worse than the
    band's profile: 1.243 against 1.209 nats a mistake (91 players with 40+ middlegame mistakes).
  - Players' shares spread 0.9–1.4× what chance gives. Corners are the exception, at 1.8×: a few players have
    corner trouble.
- **How often a player fails an idea's deciding positions, beyond their band's rate, barely carries from one half of
  their games to the other.** Split-half r is 0.28 for quiet (33 players), 0.14 for mobility (75), 0.07 for regions
  (15) and −0.03 for the checklist (93).
- **Caveat:** these players are established. A learner part-way through a curriculum has gaps by construction (ideas
  not yet taught), and those should show strongly.

**What we can now describe.**
- Every mistake can be traced three ways:
  - **an idea**, named for about 40% of mistakes; reliable for corners and perfectly quiet moves, a narrowing hint
    for the rest;
  - **judgment**, where an evaluation sees it without search: about a third of the unnamed mistakes;
  - **reading**, the rest, which grows with level.
- A tournament player's own mistake profile adds little to their band's. Steering by mistakes is mostly steering
  by level, plus the gaps a learner hasn't been taught yet.
