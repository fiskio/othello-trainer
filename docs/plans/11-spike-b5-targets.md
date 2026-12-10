## B5 Spike: targeted positions

[Shaping](11-shaping.md) · Script: `scripts/lessons/tracer.ts`

### Context
In shape B, after an idea's lesson the learner practises on positions where that idea decides the best move. Mastery
is reached when their loss on those positions matches the next band's (R3.2). That needs enough such positions per
idea, from real games.

### Goal
Learn how many real positions each idea decides, and whether that supports targeted practice.

### Questions

| # | Question |
|---|----------|
| **B5-Q1** | For each idea, how many positions in the labelled tournament games does it decide? Deciding means following it finds a move within a disc of the best on average, and every move against it loses more than 2 discs. |
| **B5-Q2** | How does that compare with what targeted practice uses (about 10 positions a day per idea for a few weeks)? |
| **B5-Q3** | Where could more come from: the rest of 2022–2025, 2015–2021 at engine level 10, or self-play? |

### Acceptance
The spike is complete when we can describe, for each idea, the supply of deciding positions against what practice
would use, and where to get more.

### Findings
**B5-Q1. Positions each idea decides,** in 1,116 labelled games (middlegame / last 14 empties):

| Idea | Middlegame | Last 14 |
|---|---|---|
| S1 checklist | 5,325 | 3,206 |
| Fewest replies | 3,900 | 2,642 |
| Quietest | 3,121 | 1,438 |
| Perfectly quiet | 1,534 | 920 |
| Within 1 of the quietest | 915 | 352 |
| Fewest flips | 741 | 1,377 |
| Corner in 2 | 407 | 1,323 |
| Take a corner | 388 | 1,383 |
| Don't give a corner | 311 | 1,508 |
| Wedge | 259 | 528 |
| No X-square | 120 | 629 |
| No C-square | 118 | 778 |
| Edge values | 89 | 367 |
| Regions | – | 3,135 |
| Parity | – | 1,015 |

**B5-Q2. Supply against use.**
- Targeted practice at about 10 positions a day for three weeks uses about 210 per idea.
- Every idea already has that in at least one phase. The middlegame short ones are the X-square, C-square and
  edge-value ideas (89–120), whose value is small there anyway.

**B5-Q3. More.**
- **The rest of 2022–2025** (about 8,500 games, one to two days of CPU) multiplies these by about 8.6, giving
  every idea 750+ middlegame positions.
- **2015–2021** has level-10 values. Its last 16 empties could be revalued exactly and cheaply.
- **Self-play** is unlimited, but its positions differ from human games.

**What we can now describe.** Supply isn't a constraint. Each idea's practice set is its deciding positions, which
also serve as its mastery test: the learner's failure rate on them against the next band's (B4).

### Addendum: decoys and two-choice trials
These were added after the [R7 review](11-shaping.md). The figures are from 1,300+ labelled games, so the deciding
counts above have grown too.
- **Decoys** are positions where an idea misleads: its moves lose more than 2 discs on average, while another move
  is within a disc of best. Middlegame / last 14 empties:

| Idea | Decides | Misleads (decoys) |
|---|---|---|
| Fewest replies | 4,621 / 3,100 | 20,864 / 3,863 |
| Quietest | 3,685 / 1,676 | 20,410 / 5,033 |
| Perfectly quiet | 1,829 / 1,083 | 7,726 / 1,674 |
| Take a corner | 456 / 1,591 | 1,518 / 2,297 |
| Don't give a corner | 375 / 1,737 | 1,583 / 1,650 |
| No X-square | 143 / 717 | 2,924 / 1,971 |
| No C-square | 143 / 905 | 4,352 / 2,568 |
| Corner in 2 | 491 / 1,530 | 1,470 / 1,209 |
| Regions | – / 3,666 | – / 4,214 |
| Parity | – / 1,187 | – / 2,687 |

- **The main ideas mislead more often than they decide,** up to five times as often for quietness and mobility.
  So a practice set of deciding positions alone would teach the rule, which costs discs. Mixed practice needs the
  decoys, and there are plenty.
- **Two-choice trials** pair the best move with a mistake a rated player actually made. 12,930 middlegame mistakes
  are available so far, about 100,000 once all of 2022–2025 is labelled.
