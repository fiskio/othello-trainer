---
shaping: true
---

# Training on the phone: shaping

2026-12-13 · Frame: [14-frame](14-frame.md) · Spike: [B1, the engine on the phone](14-spike-b1-engine.md)

## Requirements (R)

| ID | Requirement | Status |
|----|-------------|--------|
| R0 | I can do a full session from my Android phone: every block, coached games included | Core goal |
| R1 | Training works without a signal; only syncing needs one | Must-have |
| R2 | A session or game interrupted on the phone (a call, the app closed) resumes where I left it | Must-have |
| R3 | My progress is the same on the phone and the Mac after a sync, and nothing done on either is lost | Must-have |
| R4 | My current progress carries over, and the original is never at risk | Must-have |
| R5 | The engine on the phone reaches the Mac's verdicts (game checks, best replies, traced mistakes), in about a second or less where I wait for it | Must-have |
| R6 | The server only keeps records and serves files: no engine, no session planning | Must-have |
| R7 | Other learners can be added later without a redesign: every record belongs to a learner, and the server's work doesn't grow with training | Must-have |
| R8 | The phone and the Mac run the same training code | Leaning yes |

---

## CURRENT: what the app is today

| Part | Mechanism |
|------|-----------|
| CUR1 | One Node process (`src/server/main.ts`): `route()` dispatches about 30 API calls over HTTP and serves the built interface from `dist/` |
| CUR2 | Engine: Egaroucid's console build as two child processes (8 and 2 threads) with the 36 MB evaluation. Training calls go through `ValuesFn` (`src/server/coach.ts:14`); the analysis board calls `Engine.analyze` directly |
| CUR3 | Progress: `src/server/progress.ts` on `node:sqlite`, 16 tables in one file (`data/private/progress.db`) |
| CUR4 | Banks: 16 MB of practice JSON (`data/practice/`) and the book bank (`data/private/bank/`), read at start with `readFileSync` |
| CUR5 | Interface: React, laid out for a wide screen (one `@media` rule). An unfinished session and a coached game are already kept in `localStorage` |
| CUR6 | Content pipeline: scripts on the Mac build the banks with the native engine and the game archives |

Node-only code outside the HTTP layer: `node:sqlite` (progress), `readFileSync` (banks), `child_process` (engine), and
`createHash('sha1')` for three kinds of stored ids (`coach.ts`, `trace.ts`, `main.ts`).

## A: The phone as a window onto the current server

| Part | Mechanism | Flag |
|------|-----------|:----:|
| A1 | Phone layout and home-screen install (B5) | |
| A2 | The Mac reachable from the phone over Tailscale, or the server moved to a host | |
| A3 | Engine, sessions and progress stay in the server (CUR1–CUR4) | |

## B: The phone does the work, the server keeps the records

| Part | Mechanism | Flag |
|------|-----------|:----:|
| B1 | 🟡 Engine on the device (B1-A): Egaroucid compiled to WebAssembly (`engine/wasm/`), one thread, in a Web Worker behind `ValuesFn` and an adapter for the analysis board; the evaluation (36 MB) downloaded once and kept. On one thread it gives exactly the native engine's values ([spike](14-spike-b1-engine.md)) | |
| B2 | Training logic on the device: `route()`'s handlers lifted out of the HTTP layer into a module run in a Web Worker; `api.ts` calls it by message instead of `fetch`; banks fetched as files instead of `readFileSync`; SHA-1 ids from a JavaScript SHA-1, so stored ids stay the same | |
| B3 | Progress on the device: `progress.ts` on SQLite's WebAssembly build, kept in the browser's private file system (OPFS). Its SQL is synchronous there too, so the queries stay as they are | |
| B4 | Banks as versioned static files, downloaded on first run and kept for offline use by a service worker | |
| B5 | Phone interface: home-screen install (manifest and service worker); a narrow-screen layout (board full width, panels below it, controls sized for a thumb); CUR5's saved session and game carry over | |
| B6 | Sync by merging rows. Every row gets a learner id and an id unique across devices. Tables that only grow (attempts, drills, games, game checks, game mistakes, game items, vision) merge as unions; first-try tables (trials, judgments, lessons, mastered, lenses) keep the earliest row; cards, game reviews and settings keep the latest write; session days are kept per day and device and summed. A device sends the rows written since its last sync and receives everyone else's | |
| B7 | Small server: a sync endpoint storing rows per learner, a token per device, and the app's and banks' files. Hosted privately while I'm its only learner | |
| B8 | Migration: a script reads a copy of `progress.db`, turns it into rows for my learner id and uploads them; the original is never opened for writing | |
| B9 | The Mac runs the same web app. Its engine adapter is B1's, or the native engine through a small local helper for the analysis board's deep searches (decided with B1) | ⚠️ |
| B10 | 🟡 Answers need no search on the device: when the Mac builds the banks, it stores for every legal move of every position the opponent's best reply at level 16 (exact at 14 empties or fewer), as the server searches today, so the trace and comparisons follow without searching. It runs in the background in batches, positions in the order they'll be served, keeping results by position so a rebuilt bank only searches its new ones: about 196,000 moves for the guess-the-move pool, 30–40 hours in all. The device's engine is left with coached games (levels 8 and 12), game reviews (level 18, run after the game and shown when ready, about 25 s), the analysis board (levels 10–12 on the phone), and "Play it out" after an answer: its first move is stored, and the rest (3–7 moves) is searched at level 12 on the phone, about 0.5 s a move, each shown as it comes | |

The writes in `progress.ts` already suit B6: apart from cards, game reviews, settings and session days, every write
either appends a row or inserts one only if it's absent. If the same unit is reviewed on both devices between syncs,
both answers are kept and the card's schedule follows the later one.

### B1: alternatives for the engine

| Alt | Mechanism |
|-----|-----------|
| B1-A | Egaroucid's full engine compiled to WebAssembly with Emscripten, run in a Web Worker; the 36 MB evaluation downloaded once and cached; one thread, or several with WebAssembly threads |
| B1-B | The web app wrapped in a native Android shell (Capacitor); Egaroucid built with the Android NDK and run natively on all cores through a plugin; installed as an APK |
| B1-C | Egaroucid's own web build (`Egaroucid_for_Web.cpp`): ready-made, but with a small built-in evaluation (about 200 KB) instead of the 36 MB one the banks were scored with |

B1-C fails R5: a different evaluation gives different values from the ones the banks and the scoring were built on.
🟡 B1-A is chosen. On the Pixel 10, one thread answers a coached game's checks in 0.45 s (slowest 1.6 s), but a level-16
search takes 3.8 s (slowest 22 s), and threads didn't help there. B10 takes those searches off the device; B1-B
(native) stays the fallback.

---

## Fit check

| Req | Requirement | Status | A | B |
|-----|-------------|--------|:-:|:-:|
| R0 | I can do a full session from my Android phone: every block, coached games included | Core goal | ✅ | ✅ |
| R1 | Training works without a signal; only syncing needs one | Must-have | ❌ | ✅ |
| R2 | A session or game interrupted on the phone (a call, the app closed) resumes where I left it | Must-have | ✅ | ✅ |
| R3 | My progress is the same on the phone and the Mac after a sync, and nothing done on either is lost | Must-have | ✅ | ✅ |
| R4 | My current progress carries over, and the original is never at risk | Must-have | ✅ | ✅ |
| R5 | The engine on the phone reaches the Mac's verdicts (game checks, best replies, traced mistakes), in about a second or less where I wait for it | Must-have | ✅ | ✅ |
| R6 | The server only keeps records and serves files: no engine, no session planning | Must-have | ❌ | ✅ |
| R7 | Other learners can be added later without a redesign: every record belongs to a learner, and the server's work doesn't grow with training | Must-have | ❌ | ✅ |
| R8 | The phone and the Mac run the same training code | Leaning yes | ✅ | ✅ |

**Notes:**
- A fails R1, R6 and R7: the engine and the sessions run in the server, so nothing works without a signal and the
  server's work grows with every learner.
- 🟡 B passes R5 with B10: answers read their searches from the banks; coached games' checks take 0.45 s on the Pixel
  (slowest 1.6 s); a game's review runs after the game and shows when ready.

## Selected: B

Next: a breadboard of B, then the slices. Still flagged: B9, the Mac's engine adapter.
