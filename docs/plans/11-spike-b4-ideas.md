## B4 Spike: the idea graph

[Shaping](11-shaping.md) · Script: `scripts/lessons/tracer.ts`

### Context
In shape B, the curriculum is a graph of ideas from the books (S2–S6, the skill tree in
[`../othello-knowledge.md`](../othello-knowledge.md)). An idea is admitted only if it saves discs on real players'
moves at its level (R3.4), and it opens when its prerequisites are mastered (R3.1). Nobody has listed those ideas as
checkable move choices, or measured them that way.

### Goal
Learn which of the books' ideas can be stated as a move choice and checked, what each is worth to players of each
band, and whether those values give the graph an order.

### Questions

| # | Question |
|---|----------|
| **B4-Q1** | Which ideas of the skill tree (L1–L9) can be stated as a move choice a detector can check, and which can't yet? |
| **B4-Q2** | For each checkable idea, how many discs a move does following it save on real players' moves, by band? Following means: where a player's move goes against the idea, they play a move the idea allows instead. |
| **B4-Q3** | What order do the books give the ideas, and do the measured values agree with it (ideas worth most to weaker players come first)? |

### Acceptance
The spike is complete when we can:
- list the ideas that save discs, and at which levels;
- describe the order those values imply against the books' order;
- list the ideas that still have no detector, and what one would need.

### Findings
Same games and positions as [B3](11-spike-b3-tracer.md). "Following an idea" means: where a player's move goes
against it, they play a move it allows instead, either a random one or the best one (the two bounds).

**B4-Q1. Which ideas can be checked.**
- **Checkable now:**
  - L1: take a corner; don't give a corner (threat check); no X-square or C-square next to an empty corner; corner
    in 2.
  - L2: wipeout safety, quiet moves (openness), mobility (fewest replies), perfectly quiet moves, evaporation
    (fewest flips).
  - S1: the checklist.
  - L4: edge-structure values, wedges.
  - L7: parity, regions.
- **Not checkable yet, and what a detector would need:**
  - L4: free moves and tempo (an "extra move" count per region), unbalanced edges and gaps (edge patterns with the
    corner's owner), starting and developing edges (edge-pattern pairs).
  - L5: defence and access: deny, take or poison a square the opponent wants. This needs the opponent's best
    reply, which the engine gives.
  - L6: interior sweep, diagonal control (main-diagonal ownership).
  - L7: anti- and hyper-parity, feeding (region access per side).
  - L8: the tesuji (Stoner traps, swindles), each a pattern with preconditions.
  - L9: shape, hot spots, prioritisation. Probably beyond detectors; that's what judgment practice is for.
- Wipeout safety never applied after move 8 in these games.

**B4-Q2. As rules, the ideas only help the weakest players.** Middlegame discs saved a move (random / best move the
idea allows):

| Idea | <1200 | 1200–1499 | 1500–1799 | 1800–2099 | 2100+ |
|---|---|---|---|---|---|
| S1 checklist | +1.15 / +1.66 | −0.22 / +0.31 | −1.26 / −0.76 | −2.00 / −1.52 | −2.38 / −1.89 |
| Don't give a corner | +0.14 / +0.22 | −0.01 / +0.06 | −0.10 / −0.01 | −0.13 / −0.00 | −0.21 / −0.00 |
| Corner in 2 | +0.08 / +0.12 | −0.06 / −0.00 | −0.24 / −0.14 | −0.34 / −0.18 | −0.45 / −0.26 |
| Within 1 of the quietest | −0.92 / +1.51 | −1.80 / +0.53 | −2.67 / −0.37 | −2.90 / −0.77 | −3.32 / −1.24 |
| No X-square | −0.14 / +0.14 | −0.23 / +0.00 | −0.41 / −0.07 | −0.46 / −0.04 | −0.53 / −0.02 |
| No C-square | −0.84 / +0.13 | −1.10 / −0.00 | −1.32 / −0.18 | −1.39 / −0.30 | −1.27 / −0.31 |
| Edge values (no −4 structures) | −0.01 / +0.14 | −0.01 / +0.08 | −0.08 / +0.02 | −0.16 / +0.00 | −0.16 / −0.02 |
| Take a corner | −0.04 / −0.03 | −0.24 / −0.24 | −0.27 / −0.27 | −0.43 / −0.41 | −0.54 / −0.52 |
| Perfectly quiet | −0.12 / +0.05 | −0.82 / −0.67 | −1.36 / −1.18 | −1.88 / −1.70 | −1.90 / −1.73 |
| Quietest | −1.84 / −0.23 | −3.30 / −1.74 | −4.82 / −3.30 | −5.60 / −4.10 | −6.10 / −4.57 |
| Fewest replies | −1.63 / −0.45 | −3.02 / −1.72 | −4.20 / −2.97 | −5.03 / −3.81 | −5.86 / −4.57 |

- In the last 14 empties no idea gains as a rule in any band, beyond +0.1 at the best-move bound below 1500.
- Parity as a rule costs −0.93 to −2.21 at the random bound.
- So ideas can't be taught as rules past the first stage: it confirms doc 09 at the level of single ideas.

**What getting an idea's deciding positions right is worth.** These are the positions where the idea's moves
average within a disc of best and every other move loses more than 2 (B5). Discs a move, over all of a band's
moves, with how often players get those positions wrong:

| Middlegame | <1200 | 1200–1499 | 1500–1799 | 1800–2099 | 2100+ |
|---|---|---|---|---|---|
| Fewest replies | 1.01 (51%) | 0.66 (43%) | 0.42 (34%) | 0.23 (24%) | 0.14 (18%) |
| Quietest | 0.74 (52%) | 0.48 (44%) | 0.26 (32%) | 0.17 (23%) | 0.10 (18%) |
| Perfectly quiet | 0.47 (53%) | 0.26 (39%) | 0.13 (34%) | 0.08 (22%) | 0.05 (18%) |
| Corner in 2 | 0.12 (47%) | 0.07 (25%) | 0.02 (17%) | 0.03 (18%) | 0.01 (12%) |
| Don't give a corner | 0.07 (18%) | 0.02 (12%) | 0.00 (3%) | 0.01 (10%) | 0.00 (6%) |
| Take a corner | 0.04 (26%) | 0.02 (13%) | 0.03 (25%) | 0.03 (23%) | 0.01 (13%) |

| Last 14 empties | <1200 | 1200–1499 | 1500–1799 | 1800–2099 | 2100+ |
|---|---|---|---|---|---|
| Regions | 0.87 (27%) | 0.55 (23%) | 0.35 (15%) | 0.28 (11%) | 0.18 (7%) |
| Fewest replies | 0.77 (28%) | 0.38 (20%) | 0.31 (15%) | 0.20 (10%) | 0.15 (7%) |
| Quietest | 0.47 (35%) | 0.24 (25%) | 0.18 (19%) | 0.14 (13%) | 0.08 (7%) |
| Take a corner | 0.25 (22%) | 0.23 (21%) | 0.12 (11%) | 0.07 (8%) | 0.07 (7%) |
| Parity | 0.24 (27%) | 0.17 (20%) | 0.05 (6%) | 0.07 (9%) | 0.03 (3%) |
| Don't give a corner | 0.22 (10%) | 0.16 (11%) | 0.11 (8%) | 0.06 (4%) | 0.04 (4%) |
| No C-square | 0.19 (22%) | 0.08 (18%) | 0.04 (9%) | 0.03 (5%) | 0.02 (5%) |
| No X-square | 0.17 (28%) | 0.07 (14%) | 0.03 (8%) | 0.04 (5%) | 0.01 (1%) |

- The values overlap: the same position can be decided by several ideas. For comparison, a band's step is 0.6–1.6
  discs a middlegame move.
- **Recognising when mobility, quietness or a perfectly quiet move decides** is worth about a disc a move below
  1200 and still 0.1–0.2 at 2100+.
- **Corner ideas** matter in the endgame; in the middlegame, tournament players already get them right.
- **Edge values and wedges:** at most 0.08 a move (wedges in the endgame below 1500), and under 0.05 elsewhere.

**B4-Q3. Order.**
- Every idea's worth falls with level, so the books' order holds for what can be measured: L1 (corners, threat
  check) first, then L2 (mobility, quiet, perfectly quiet), then L7 (regions) for the endgame.
- What decides a level is recognition, not the rule: players at 2100+ still fail 18% of the positions mobility
  decides.
- The L4–L9 ideas can't be placed yet. The measured gap they would fill is the unnamed mistakes, most of them
  reading (B3-Q4).

**What we can now describe.**
- **Ideas pass as lenses, not rules:** the positions they decide, practised until they're recognised. The ones with
  measured value are L1 (endgame mostly), L2 (mobility, quiet, perfectly quiet) and L7 (regions, parity).
- **The checklist passes as a rule for beginners only.**
- **L4–L9 ideas need detectors** before they can be admitted. Until then they appear as words in feedback.
