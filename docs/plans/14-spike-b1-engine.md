## B1 Spike: the engine on the phone

[Shaping](14-shaping.md)

### Context
Shape B runs the engine on the device (R1, R6). Training calls it at:
- level 8, for the coach bot's moves;
- level 12, or exact with 14 or fewer empties, to check each of my moves in a coached game;
- level 16, or exact with 14 or fewer empties, for the opponent's best reply to my answer and for tracing and
  explaining a mistake (the answer's own loss comes from values stored in the bank);
- level 18, for the five worst moves of a finished game (the review);
- up to level 21 on the analysis board.

Today that's Egaroucid's console build, native, with 8 threads on an M4 and the 36 MB evaluation, and the banks'
values come from it. Egaroucid's own web build embeds a small evaluation (about 200 KB) instead, so its values differ.
The full engine already builds for ARM on the Mac (`engine/egaroucid/build-arm`). Emscripten isn't installed.

Where I wait for an answer, about a second feels immediate (R5); a game's review can run while I look at the final
position.

### Goal
Learn how fast the full engine runs on my phone, as WebAssembly and if needed natively, what it costs to download and
hold, and how closely its values agree with the Mac's engine.

### Questions

| # | Question |
|---|----------|
| **B1-Q1** | What changes does the full engine need to compile with Emscripten (the evaluation loaded from a file, no x86 instructions), and to answer "every legal move's value at level n" from a Web Worker? |
| **B1-Q2** | How long does a call take at levels 8, 12, 16, 18 and 21 in the midgame, and exactly at 14, 18 and 22 empties: in Chrome on the Mac and in Chrome on my phone, with one thread and with WebAssembly threads? |
| **B1-Q3** | How large is the download (evaluation, opening book if needed, the engine itself), how much memory does it hold, and how long does the first load take on the phone? |
| **B1-Q4** | On bank positions, how often do the WebAssembly engine's values differ from the Mac's at the same level, by how many discs, and would any coached-game check, best reply or traced mistake change? How does that compare with the Mac's engine against itself at a different thread count? |
| **B1-Q5** | If Q2 is too slow: what does a native shell take (Capacitor, Egaroucid built with the Android NDK, called through a plugin), and how fast is it on the phone? |

### Acceptance
The spike is complete when we can describe, for each route tried, the time per call at every level the app uses on my
phone, the download and memory it needs, and how often and by how much its values differ from the Mac's engine.

### Findings
2026-12-13. Code: `engine/wasm/` (the wrapper `egaroucid_wasm.cpp`, `build.sh`, the Mac benchmark `bench.mts`, and the
phone test page `serve.mts` and `page/`). 59 positions: 48 tournament midgames from the guess-the-move pool (each
level its own, interleaved across the pool) and 14 endgames reached from it. Mac: M4, Chrome and Node 26. Phone:
Pixel 10 (Tensor G5: one 3.8 GHz core, five at 3.05 GHz, two at 2.25 GHz; 11 GB), Android 17, Chrome 159, over USB
with the page on screen.

**B1-Q1. What it takes.** No change to the engine's code:
- **Wrapper:** a 70-line wrapper does what the console's `hint 64` does: book values first, then one search per
  remaining move, best first.
- **Build flags:**
  - the engine's generic variant with WebAssembly SIMD;
  - `HAS_32_BIT_OS`, because the hash-size table overflows a 32-bit `size_t`;
  - the transposition table cut from 2^25 entries (a static array of about 800 MB) to 2^23, by changing one
    constant in a copy of the source.
- **Threads also need:**
  - 4 MB thread stacks;
  - WebAssembly exceptions (the thread pool abandons promises, which aborts without them);
  - cross-origin isolation: COOP/COEP headers on a secure origin (HTTPS, or `localhost`).

**B1-Q2. Speed.** Median / slowest:

| Search | Mac, 1 thread | Mac, 4 threads | Pixel, 1 thread | Pixel, 4 threads |
|---|---|---|---|---|
| Midgame, level 8 | 16 ms / 50 ms | 11 ms / 32 ms | 32 ms / 102 ms | 72 ms / 251 ms |
| Midgame, level 12 | 250 ms / 955 ms | 113 ms / 381 ms | 445 ms / 1.6 s | 566 ms / 1.5 s |
| Midgame, level 16 | 1.9 s / 10.9 s | 820 ms / 5.0 s | 3.8 s / 22.1 s | 3.7 s / 14.8 s |
| Midgame, level 18 | 2.1 s / 7.2 s | 916 ms / 4.0 s | 4.8 s / 24.4 s | 5.2 s / 16.1 s |
| Midgame, level 21 | 7.3 s / 7.4 s | 3.0 s / 3.2 s | 17.9 s / 18.8 s | 15.8 s / 17.0 s |
| Exact, 14 empties | 3 ms / 5 ms | 3 ms / 6 ms | 5 ms / 11 ms | 14 ms / 25 ms |
| Exact, 18 empties | 85 ms / 165 ms | 61 ms / 112 ms | 183 ms / 335 ms | 439 ms / 616 ms |
| Exact, 22 empties | 2.3 s | 981 ms | 4.6 s | 3.6 s |

- On one thread, WebAssembly is 9–20% slower than the native engine on one thread (Mac, every level).
- On one thread, the Pixel is about half as fast as the Mac.
- Threads: on the Mac, 4 threads are 2.2 times as fast as one; on the Pixel they're no faster.
  - On the Pixel, the four threads did run on its fast cores, at 50–80% each.
  - Cause not found. The phone was short of memory (361 MB free, swap nearly full), but a smaller table (2^20) didn't
    help.
- After about 15 minutes of nonstop search the Pixel throttled lightly (thermal status 1). Training searches in short
  bursts.

**B1-Q3. Size and memory.**
- **Engine:** 0.3 MB (one thread) or 0.5 MB (threads).
- **Evaluation:** 36 MB, plus 0.5 MB for move ordering.
- **Opening book:** 31 MB. It gave a value in 1 of the 59 positions, none of them openings.
- **Memory:** 547 MB, or 645 MB with threads. About 250 MB is fixed tables; the transposition table and the book make
  up the rest.
- **Load on the Pixel:** 2.4 s to download over USB, 1.7 s to start.

**B1-Q4. Agreement.**
- On one thread, WebAssembly gives exactly the native engine's values: every move of all 59 positions at every level,
  with and without the book.
- The Pixel's values equal the Mac's in all 59 positions. With the smaller 2^20 table, 3 of 59 changed.
- Threads make values vary, as they do natively. The Mac's native engine at 8 threads against 1:
  - levels 12–21: up to 1–3 discs apart, with the best move never changed in these positions;
  - level 8: up to 6 discs apart, and the best move changed in 5 of 12 positions.
  
  The banks and the server use 8 threads, so the phone's engine on one thread differs from them only as much as the
  server differs from itself on fewer threads.

**B1-Q5. Native shell.** Not tried.

**What it means for training on the Pixel** (one thread):

| Where the engine is used | Level | Searches | Wait on the Pixel |
|---|---|---|---|
| The coach bot's move | 8 | 1 a move | 32 ms (slowest 0.1 s) |
| Checking my move in a coached game | 12, exact ≤14 | 1 a move | 0.45 s (slowest 1.6 s) |
| An answer: the opponent's best reply to it | 16, exact ≤14 | 1 | 3.8 s (slowest 22 s) |
| A mistake: the comparison with the best move, and a decoy's comparison | 16 | 1–2 more | another 4–8 s |
| A finished game's review | 18 | 5 | about 25 s (slowest about 2 min) |
| The analysis board | up to 21 | 1 a position | about 18 s |

Coached games already meet R5. Answers don't: their searches are at level 16, after every answer. But each of those
searches depends only on the bank position and the move played, so the Mac could compute it once when it builds the
banks.
