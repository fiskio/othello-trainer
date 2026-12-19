# Othello Trainer: plan

Draft v1 · 2026-12-06 · Curriculum source: [`othello-knowledge.md`](othello-knowledge.md)

## 1. Goal and constraints
- **Player**: beginner today. **Target**: qualify for the World Othello Championship (WOC).
- **Time**: 20 minutes a day.
- **Platforms**: **desktop (Mac) first**. Android, and maybe iPhone, later from the same codebase.
- **Engine**: the strongest one available.
- **Player**: UK. Username `fiskio` (FlipSight / eOthello).

How WOC qualification works: each national federation picks its own WOC players. **For the UK, the [British Nationals](https://www.britishothello.org/tournaments/british-nationals-2026) is the only qualification route: the top 3, plus the highest-ranked female and junior players, are offered WOC places.** The British Othello Federation also runs regional tournaments through the year, which are where to start playing over the board. The 2026 WOC was in Helsinki (25–28 Nov); the next cycle is 2027. Getting from beginner to qualifier is a multi-year project. The app's job is to make every minute of training count, and to tell you when you're ready to start playing tournaments.

## 2. What we build: a coach, not another Othello site
[FlipSight](https://othelloclub.com/en/flipsight) (Othelloclub) already covers most of what an Othello site does:
- play against people and rated bots (about 1100–2300);
- analysis that shows an exact evaluation for every legal move;
- 27 lessons with 88 exercises;
- rated puzzles and a timed "Puzzle Sprint";
- game import from eOthello and Othello Quest.

It runs on web, iOS and Android. Its engine, FlipMind, is closed source and has no public API.

**So we don't rebuild FlipSight. We build what it doesn't do:**

| FlipSight / eOthello | This app |
|---|---|
| Where you **play** games, rated | Your **coach**: decides what you train each day |
| Shows the engine's numbers | Explains the **why** in book concepts, e.g. "loud move, gave a free move, lost parity" |
| Puzzles from a shared pool | Your **own mistakes** turned into spaced-repetition cards |
| 27 lessons | A full **beginner → WOC path** (levels L0–L9 from the books) with mastery gates |
| Opening explorer | **Your repertoire**: built with Rose's ch11 method and memorized on a schedule |
| Endgame puzzles | An **endgame counting ladder** that adds empty squares as you improve |

**Board design (you like FlipSight's)**: the classic tournament look.
- A green felt board inside a light wood frame, with coordinates (A–H, 1–8) on the frame.
- Thin dark grid lines and four star points at the c3/f3/c6/f6 corners.
- Glossy black and white discs, with a small marker on the last move played.
- Evaluations drawn as large numbers on the empty legal squares, the best one highlighted.
- A vertical evaluation bar beside the board.
- The move number, last move and **opening name** shown in the frame's footer.

That style is the traditional Othello board, not FlipSight's branding. We don't copy their logo, name or other assets. Reference screenshots go in `docs/ref/`.

**UI patterns we borrow from FlipSight**:
- evaluations drawn on the candidate squares;
- an evaluation graph under the board, clickable to jump to a move;
- "key moments" comparing your move with the best one;
- puzzle sprint and a puzzle rating;
- import by pasting a transcript.

**Workflow**: you play on FlipSight (or eOthello), paste the game into the coach, and the coach turns it into training.

## 3. The daily 20 minutes
| Minutes | Block | Content |
|---|---|---|
| 2 | Warm-up | Board-vision drill: find legal moves, predict flips, picture the board N moves ahead |
| 8 | Review | Due cards: your mistakes, failed puzzles, opening lines (FSRS scheduling) |
| 6 | New | The next lesson step, or new puzzles on the concept you're working on |
| 4 | Endgame | One counting or perfect-finish exercise at your current number of empties |

Plus **2–3 games a week**, on game days or outside the 20 minutes. Rose is clear that you only get better by playing. Every game gets imported and reviewed, and its mistakes feed the Review block. **Coached games** ([plan](plans/04-coached-games.md)) do this inside the app: the bot steers towards what you've learned, stops you when you miss it, and your misses become review cards.

## 4. Mastery ladder
Each stage has gates the app measures. The numbers are **placeholders, to be calibrated** once we have real data (bot scale = FlipSight's).

| Stage | Covers (knowledge base levels) | Gates |
|---|---|---|
| S1 Foundations | L0–L1 plus mobility and quiet moves (openness): rules, board vision, corners, X-squares, threat check, reading in 2, the f5 opening, and a three-question move checklist to finish (11 units, [plan](plans/03-curriculum-s1-s2.md), [changes](plans/07-openness-and-edges.md), [checklist](plans/08-choosing-a-move.md)) | All S1 units mastered · no unforced corner give-aways in 10 straight games · beats ~1100 bots · flip drill ≥95% |
| S2 Mobility | Stable discs, frontier, perfectly quiet moves, poison, edges, C-squares, wipeouts, opening principles, regions, counting, reading in 3 (11 units) | All S2 units mastered · finds the PQM ≥80% · counts 4 empties · beats ~1300 |
| S3 Edges & tempo | L4–L5: edge structures (balanced and unbalanced edges, wedges), tempo, defense | Tempo/edge puzzles ≥70% · counts 6 · repertoire 8 moves deep for both colors · beats ~1500 |
| S4 Endgame & parity | L6–L7: endgame technique, parity, counting | Counts 8–10 · parity puzzles ≥75% · **first tournament** (online, then over the board) |
| S5 Tesuji & judgment | L8–L9: tactics catalog, advanced midgame | Counts 12 · repertoire 15 deep · beats ~1900 · lower average disc loss in the midgame |
| S6 Expert | All of it, plus L10 practical play (time, tournaments, game review) | Counts 14–16 · repertoire 20 deep · plays your national championship |
| S7 WOC | | Qualifies through your federation |

Metrics behind the gates:
- average disc loss per move, measured by the engine, split by game phase;
- how many empty squares you can finish perfectly;
- repertoire coverage;
- puzzle rating (Glicko-2);
- mastery score per concept;
- the highest bot level you beat.

## 5. Modules
1. **Board and analysis**: play, set up positions, see per-move evals and the eval graph, import/export transcripts (`f5d6c3…`).
2. **Lessons**: L0–L9 from the knowledge base, built on the book diagrams, each with exercises.
3. **Tactics trainer**: book exercises first (Rose's 78 exercises and 99 take-a-corner puzzles, Fang's ~28 exercises), then puzzles generated from the WTHOR database.
4. **Vision drills**: generated legal-move, flip, and "picture the board ahead" drills.
5. **Endgame ladder**: count the final score, or play the finish perfectly against the engine. Starts at 4 empties and goes up to 20.
6. **Game review**: finds your mistakes, labels each with a concept, and turns it into a card.
7. **Opening repertoire**: build lines per color (engine eval, frequency in real games, how many good options each side has) and drill them, with the app playing realistic opponent replies.
8. **Master games**: guess-the-move through games by Tamenori, Takizawa and other champions.
9. **Daily session planner and progress**: builds the 20-minute session and tracks the ladder.

## 6. Engine
- **Strongest that exists**: FlipMind (FlipSight's engine). It self-reports a 51–57% score against Egaroucid 7.8.2, but it is closed and has no API.
- **Strongest we can use**: **Egaroucid 7.8.x** (latest release 7.8.4, Oct 2026).
  - GPL-3.0, written in C++.
  - Has a console build that speaks GTP, an experimental C library, and a bundled opening book.
  - Its author reports it beats Edax 4.6 in every test condition.
  - Its official web version uses a *simplified, weaker* engine.
- **Desktop (now)**: the **native** Egaroucid build at full strength, using all CPU cores (Apple M4, 10 cores). It runs as a separate process behind an `Engine` interface in a small local server.
  - We need an eval for every legal move. If the console can't print that directly, we search each child position.
- **Content factory**: the same native engine does the heavy offline work: analysing WTHOR, generating and rating puzzles, validating book positions, building the opening tree.
- **Android (later)**: implement the same `Engine` interface with Egaroucid compiled to WebAssembly. Fallback: Edax compiled to WebAssembly, which FlipSight used to ship, so it's known to work.
- **Our own TypeScript rules core in all cases**: move generation, flips, and the concept detectors. Tested with perft counts checked against the engine.
- **Licensing**: GPL-3.0 means that if we ever distribute the app, its code must be published under the GPL. That's fine. **Content taken from the books stays private** (`data/private/`, committed only because this repo is private) and never goes into a public repo.

## 7. Stack
- TypeScript, Vite, React. SVG board.
- **Desktop shape**: a local web app you start with one command and open in the browser. The UI talks to a small local Node server, which runs the native engine and stores your data. It can be wrapped as a desktop app (Tauri) later if wanted.
- Keep the UI platform-neutral so Android later only means swapping the engine (WebAssembly) and storage.
- Storage: SQLite on the local server, a single file that's easy to back up. Sync between devices comes when we add Android.
- Spaced repetition: FSRS (`ts-fsrs`). Ratings: Glicko-2.
- Optional, later: an LLM writes the coach comments, but it may only phrase facts that the detectors computed.

## 8. Content pipeline
1. **Book positions**:
   - render each page;
   - find the 8×8 grid and read the discs;
   - take the side to move and the answer from the text;
   - check everything with the engine.
   Rose's vector diagrams are fully automatic. Fang's raster images are nearly automatic. Landau's scans need a manual review queue.
2. **WTHOR** (about 130k tournament games since 1977, from the French federation):
   - parse the files and analyse them with the engine;
   - **mine puzzles** where the best move beats the second-best by a clear margin;
   - label them with detectors and rate their difficulty.
3. **Concept detectors**:
   - Static: mobility and frontier change, PQM, X/C-square, corner access, edge pattern type (unbalanced, balanced, wedge available, hole), diagonal control, region parity, stable discs.
   - Search-based: free move, tempo gain, "forces a corner in N", swindle available, Stoner trap works.
   - **A concept label is only shown when the detector is confident; the engine numbers are always shown.**
4. **Opening tree**: WTHOR move frequencies plus engine evals, plus named-opening labels, normalized across the 8 board symmetries.

## 9. Roadmap
**Phase 0: Foundations** (done 2026-12-06)
- 0.1 **Engine** ✅ Egaroucid 7.8 built natively for Apple Silicon (Generic variant; the x86 AVX2 build under Rosetta was far slower). Wrapped as a long-running process. Measurements are in `engine/README.md`.
- 0.2 **Rules core** ✅ Perft to depth 7 matches the engine; transcripts parse and replay; named openings are matched across all 8 symmetries.
- 0.3 **Board UI** ✅ Classic board with evals on squares (quick level 10, then the chosen depth); evaluation bar; move list with `?!` `?` `??` annotations; eval graph; transcript load/copy; links (`?moves=…&ply=…`); play against the engine with verdicts hidden until the game ends.
- Findings that shape later phases:
  - The engine's `advise` command already outputs per-move features (interior-only flips, corner offers, X/C-squares, opponent mobility, stable discs). It's the starting point for the concept detectors, but it always searches at level 21, so it runs on the background engine.
  - `hint` uses Egaroucid's opening book, so opening verdicts reflect book theory (e.g. the parallel opening is −6).

**Phase 1: Coach MVP** (daily sessions start; built 2026-12-07, see [`plans/02-coach-mvp.md`](plans/02-coach-mvp.md))
- Step 1: book positions, extracted and engine-verified. See [`plans/01-book-positions.md`](plans/01-book-positions.md).
- Curriculum S1–S2 as 22 mastery units with generated practice. See [`plans/03-curriculum-s1-s2.md`](plans/03-curriculum-s1-s2.md).
- Coached games: a bot that sets up tests of your active units and checks your moves. See [`plans/04-coached-games.md`](plans/04-coached-games.md).
- Explanations in words, a placement check, and a review of each game's biggest mistakes. See [`plans/05-teaching-loop.md`](plans/05-teaching-loop.md).
- Questions that test what each unit teaches, easy first. See [`plans/06-path-quality.md`](plans/06-path-quality.md).
- Lessons for S1–S2.
- Book puzzles from Rose ch2–5 and Fang.
- Vision drills.
- FSRS reviews.
- The daily session planner.
- *Done when*: a full 20-minute session works start to finish.

**Phase 2: Review loop**
- Game import (paste first; direct eOthello / Othello Quest fetch if feasible).
- Mistake detection, concept labels, cards created automatically.
- Endgame ladder v1.

**Phase 3: Openings**
- Repertoire builder and drill.
- Lessons for S3–S4.

**Phase 4: Puzzle factory**
- Puzzles generated from WTHOR, with puzzle rating and sprint mode.
- Master-game guessing.
- Lessons for S5–S6.

**Phase 5: Mastery and polish**
- Ladder dashboard and gate checks.
- Tournament-readiness report.
- Optional LLM coach.

**Later: Android (maybe iPhone)**
- Engine as WebAssembly, sync between devices, installable app.

## 10. Before the app exists
Train now with what's already out there:
- FlipSight lessons, chapters 1–4.
- Games against its weakest bots.
- Rose chapters 1–3.

Those games become the first imports in Phase 2.

## 11. Risks
- **The engine build on Apple Silicon.** Egaroucid's Mac support is newer than its Windows/Linux support. Fallback: Edax, which is mature on macOS.
- **WebAssembly speed on Android (later).** Measured when we get there; fallbacks are in §6.
- **Wrong concept labels teach the wrong lesson.** Labels only appear when a detector is confident, and the engine numbers are always visible.
- **Lesson writing effort.** Mitigated by reusing the book diagrams and the knowledge base.
- **20 minutes a day leaves little room for games.** Game days are built into the weekly plan.

## 12. Decisions log
- 2026-12-06: country UK (British Nationals route). Username `fiskio`. Board design modelled on FlipSight's classic board. **Desktop only for now**, Android later.
