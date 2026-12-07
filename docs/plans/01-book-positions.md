# Plan: book positions, extracted and engine-verified

Phase 1, step 1 · Draft 2026-12-06 · Parent: [`../PLAN.md`](../PLAN.md)

## Goal
Turn every diagram in the three books into a structured, engine-verified position. That gives a private
bank that the lessons, the puzzle trainer and (later) the mistake explanations all draw on. Each
position carries the book's task and answer, an engine verdict, and concept tags.

Two jobs in one pass:
1. **Check the extraction**: a book answer that's illegal on the extracted board means a misread disc.
2. **Check the books**: Landau (1987), Fang (2003) and Rose (2005, WZebra era) contain answers a
   modern engine will dispute. You should never drill a wrong answer.

## Inventory
| Book | Diagrams | Exercises with answers | Storage format | Extraction |
|---|---|---|---|---|
| Rose | 397 diagrams | 78 chapter exercises (answers pp.143–152) + 99 take-a-corner puzzles (pp.153–160) | Vector drawing; captions, side to move and disc numbers are positioned text | Render at 200 dpi, find the 8×8 grid, sample each square; read captions and numbers from the text layer |
| Fang | 161 board images | ~28 exercises; several answers exist only as images | WZebra screenshots, all 297×297 px | Sample fixed pixel positions; captions from the text layer |
| Landau | 104 board images | No exercise sets; illustrated points with claims, 13 transcripts | 1-bit scans, ~200 px, caption inside the image | Sample the grid (filled circle = black, ring = white); OCR the caption; numbered discs need review |

## Data model (one record per diagram)
```ts
interface BookPosition {
  id: string;                     // "rose:3-19", "rose:ex:7-3", "rose:puzzle:42", "fang:p34:2", "landau:d63"
  source: { book: 'rose' | 'fang' | 'landau'; label: string; page: number; chapter?: string };
  board: string;                  // engine format: 64 chars + side to move
  toMove: 'black' | 'white' | null; // null when the caption doesn't say
  sequence?: { sq: string; n: number }[]; // numbered discs: moves played from `board`, in order
  task: Task;                     // what the diagram asks, see below
  bookAnswer?: { moves: string[]; text: string; score?: string };
  engine?: { level: number; moves: { move: string; value: number }[]; exact: boolean };
  verdict?: 'agrees' | 'fine' | 'disputed' | 'extraction-error' | 'n/a';
  concepts: string[];             // e.g. "x-square", "quiet-move", "tempo", "parity", "stoner-trap"
  review: { status: 'auto' | 'needs-review' | 'confirmed' | 'fixed' | 'dropped'; notes?: string };
}

type Task =
  | { type: 'illustration' }                                    // a diagram in the running text
  | { type: 'best-move'; accept?: 'best' | 'good' }             // "find the best / a good move"
  | { type: 'take-corner'; inMoves: 2 | 3 | 4; corner?: string; orWin?: boolean } // Rose ch15
  | { type: 'pqm' }                                             // Fang: find the perfectly quiet move
  | { type: 'count'; empties: number }                          // endgame counting
  | { type: 'wipeout' } | { type: 'forced-corner' }             // Fang: wipeout / killer sequences
  | { type: 'transcript' };                                     // full game record
```

## Pipeline
1. **Find boards**: render pages, detect each board's 9×9 grid lines (Rose) or take the embedded
   images (Fang, Landau). Save a crop of every original diagram for review.
2. **Read squares**: sample a ring inside each square, not its centre, so numbers printed on discs don't
   confuse the colour: dark = black disc, light with a dark outline = white disc, light = empty.
3. **Read labels**: attach the caption below each board ("Diagram 3-19", "Exercise 7-3", "Puzzle 42",
   "Black to move", "White in 3", "Black a8 in 3") and map any numbers inside the board to squares.
4. **Parse answers**: split Rose's answer section by "Exercise X-Y" / "Puzzle N", and take the move
   from phrases like "should play e1", "plays to b2" or "first move is a6". I check the parsed table
   by hand (≈180 rows). Fang's image-only answers I read visually.
5. **Self-checks** (catch extraction errors before trusting anything):
   - every board has a plausible disc count, and the side to move has a legal move unless the text says "passes";
   - numbered sequences replay legally from the unnumbered discs;
   - consecutive diagrams in the text (3-1 → 3-2 → 3-3) are one legal move apart when the text says so;
   - every book answer is a legal move.
6. **Verify with the engine**, by task type:

| Task | Check | Engine settings |
|---|---|---|
| best-move | Every legal move scored; compare the book's move with the best | Level 24; perfect play at ≤ 24 empties |
| take-corner | Our own small search: can the side to move force a corner (or win) within N moves against every defence? Is the book's first move a solution? List all solutions | Rules code only |
| count | Perfect solve; final score must equal the book's | Level 60 |
| pqm | Count new frontier discs and new opponent moves for every move | Rules code only |
| wipeout / forced-corner | Search for the forcing line; confirm the book's line works | Rules code plus perfect solve |
| illustration | Annotate with the engine's evaluation. Where the caption states one ("White +1.73", "Black wins 42-22"), compare with today's engine | Level 21 |

7. **Verdicts** (best-move tasks):
   - **agrees**: the book's move is the engine's best.
   - **fine**: within 2 discs of best. Kept, with the engine's choice shown as a note.
   - **disputed**: 3+ discs worse. Kept as a puzzle with the engine's answer only if that answer is clear
     (3+ discs better than every alternative); otherwise kept as an illustration only.
   - **extraction-error**: the answer is illegal on the extracted board, or a self-check failed. The position goes to review.
8. **Review**: I compare each flagged position's crop with its extracted board and fix it. A small
   **review page** in the app (`/review`) shows crop | board | verdict side by side, with
   click-to-edit squares. I use it, you can too if you want, and later we can reuse it to write our own puzzles.
9. **Concept tags**: chapter defaults (Rose ch2 → corners/stability, ch3 → frontier/quiet moves,
   ch5 → edges/tempo, ch8 → parity, ch9–10 → tesuji names), plus automatic tags from the rules code
   (X/C-square move, PQM, corner offer), adjusted in review.
10. **Export** to the puzzle-bank format the Phase 1 trainer reads, plus a **report** of where the books and
    the engine disagree.

## Where things live
| What | Where | In git? |
|---|---|---|
| Extraction, parsing, verification code | `scripts/books/*.ts` | yes |
| Reusable logic: take-a-corner search, frontier/PQM features | `src/core/` (with tests) | yes |
| Extracted positions, crops, report | `data/private/books/` | **no** (book content) |

## Milestones
| # | Deliverable | Done when |
|---|---|---|
| M1 | Rose boards and labels | All 397 diagrams + 78 exercises + 99 puzzles found (counts match the captions in the text); ≥ 97% pass the self-checks; failures listed |
| M2 | Rose answers and verification | Answer table checked; every exercise has a verdict; report written |
| M3 | Review page; Rose flagged items fixed | No Rose position left in `needs-review` |
| M4 | Fang | All 161 images extracted and verified, image-only answers transcribed |
| M5 | Landau | 104 scans extracted; numbered discs and claims reviewed |
| M6 | Concept tags and export | The puzzle bank loads in the app; the Phase 1 trainer can start |

**Order**: M1 → M2 → M3 → M4 → M6, then M5. The puzzle trainer can start on Rose + Fang; Landau adds
mostly illustrations, so it isn't on the critical path.

**Effort**: M1–M2 about one working session, M3 and M4 half a session each, M5 one, M6 half.
Engine compute: ~600 positions × 2–10 s ≈ 30–60 min in the background.

## Status (2026-12-07)
Pipeline per book: `extract-*.ts` → `interpret-*.ts` → `verify-*.ts`, then `export.ts` writes the bank
(`data/private/bank/`: `puzzles.json`, `diagrams.json`, `REPORT.md`).

- **Rose: done.** 595 positions; every caption in the text has a board; 240 "after the move" diagrams verified
  (the move's flips equal the drawn diamonds), 56 sequences replay legally; 3 counting illustrations fixed by
  hand. Exercises (75): 71 agree, 1 within 2 discs (12-3), 2 replaced (3-6, 5-3), 1 dropped (12-2): the book's
  answers for 3-6 and 12-2 play onto occupied squares (checked at 300 dpi). All chapter-13 final scores and all
  9 Stoner-trap verdicts match. Puzzles (99): 94 agree (52, 64, 66 printed mirrored a↔h; 30's caption names
  the wrong side), 2 replaced by the unique forced solution (29 → c1, 59 → b8), 3 dropped (31, 51, 77: no forced
  corner exists on the printed board).
- **Fang: done.** 161 boards; 57 diagrams verified as the captioned move(s) after an earlier diagram; answer
  images replayed in a legal order (OCR of the move numbers as tie-breaker; spot-checked by eye). Exercises (29):
  28 agree, 1 within tolerance (37-3: c6 is perfectly quiet for White only, not for Black). One caption error
  (p9: White plays d2, not Black). The two full championship games need the WTHOR database.
- **Landau: extracted.** 107 boards from 103 scans, labelled by reading order (caption OCR confuses 3/5 and
  6/8); double diagrams 11 and 47 verified by replay; figures 1, 25, 49 excluded; 44 best-move claims compiled
  from the text (`claims.json`) and checked with `verify-landau.ts`. Full game records need WTHOR.
- **Export (M6): done.** `export.ts` → 240 puzzles (Rose 170, Fang 29, Landau 41) and 625 lesson diagrams.
  Landau claims: 34 of 44 confirmed. **Next:** `claims.json` now marks each claim as `best`, `better`
  (with `vs`) or `illustration`; update `verify-landau.ts` to check comparisons as comparisons and skip
  illustrations, re-run it, then re-export. Also tag Rose's "in 2" take-a-corner puzzles as L1 (corners)
  instead of L8, so they reach a beginner early.
- **Review page (M3): not built.** All flagged items were resolved by checking crops directly; build it when
  we write our own puzzles.

## Decisions (2026-12-06)
1. **Disputed answers are dropped as puzzles unless there's a clear replacement**: the engine's best move
   beats every other move by at least 3 discs, so the puzzle still has one unambiguous answer. Dropped
   positions stay in the bank as annotated illustrations, not as drills.
2. **Landau is included**, after Rose and Fang.
3. **Claude reviews** the flagged positions; the review page is available if you want to look.
