---
shaping: true
---

# Training on the phone: shaping

2026-12-13 · Frame: [14-frame](14-frame.md) · Spike: [B1, the engine on the phone](14-spike-b1-engine.md) · Slices: [14-slices](14-slices.md)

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
| B4 | Banks as versioned static files, downloaded on first run and kept for offline use by a service worker; 🟡 the engine's two files over the host's 25 MB limit are split into parts and joined on the device | |
| B5 | Phone interface: home-screen install (manifest and service worker); a narrow-screen layout (board full width, panels below it, controls sized for a thumb); CUR5's saved session and game carry over | |
| B6 | Sync by merging rows. Every row gets a learner id and an id unique across devices. Tables that only grow (attempts, drills, games, game checks, game mistakes, game items, vision) merge as unions; first-try tables (trials, judgments, lessons, mastered, lenses) keep the earliest row; cards, game reviews and settings keep the latest write; session days are kept per day and device and summed. 🟡 Each device writes its new rows to files of its own in the learner's Google Drive (B7), and reads the other devices' new files | |
| B7 | 🟡 No server: the app's files on a static host, and each learner's rows in their own Google Drive (B7-B below) | |
| B8 | 🟡 Migration: on its first run, the Mac's app imports `progress.db` chosen with a file picker (the browser only reads it): checked in a scratch copy, then its bytes become the device's record; its rows are stamped as mine and synced once sync exists | |
| B9 | The Mac runs the same web app. Its engine adapter is B1's, or the native engine through a small local helper for the analysis board's deep searches (decided with B1) | ⚠️ |
| B10 | 🟡 Answers need no search on the device: when the Mac builds the banks, it stores for every legal move of every position the opponent's best reply at level 16 (exact at 14 empties or fewer), as the server searches today, so the trace and comparisons follow without searching. It runs in the background in batches, positions in the order they'll be served, keeping results by position so a rebuilt bank only searches its new ones: 🟡 253,458 moves over 27,433 positions, about 32 hours at 0.45 s a search on 8 threads (the first run, finished 2026-12-16). The device's engine is left with coached games (levels 8 and 12), game reviews (level 18, run after the game and shown when ready, about 25 s), the analysis board (levels 10–12 on the phone), and "Play it out" after an answer: its first move is stored, and the rest (3–7 moves) is searched at level 12 on the phone, about 0.5 s a move, each shown as it comes | |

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

### B7: alternatives for where records and files live

| Alt | Mechanism |
|-----|-----------|
| B7-A | A small server: a sync endpoint storing each learner's rows, a token per device (connected by scanning a QR code from the Mac), and the app's and banks' files, over HTTPS |
| B7-B | 🟡 Google Drive and a static host. The app, engine and banks sit on a free static host, 🟡 static files on Cloudflare Workers (which took over Cloudflare Pages) behind a Cloudflare Access login (GitHub Pages sites are public, and the banks hold book content), at a fixed HTTPS address; the app syncs only from the address it was loaded from. Each learner's rows live in the app's hidden folder in their own Drive (scope `drive.appdata`, listed by Google as non-sensitive: it sees only that folder). Each device writes only its own files (`rows-<device>-<n>.json`), so no two devices write the same file. Devices sign in with Google; a Google Cloud project holds the OAuth client for the app's address, published so the approval doesn't lapse every 7 days as it does in Testing mode |

| Req | Requirement | Status | B7-A | B7-B |
|-----|-------------|--------|:----:|:----:|
| R1 | Training works without a signal; only syncing needs one | Must-have | ✅ | ✅ |
| R3 | My progress is the same on the phone and the Mac after a sync, and nothing done on either is lost | Must-have | ✅ | ✅ |
| R4 | My current progress carries over, and the original is never at risk | Must-have | ✅ | ✅ |
| R6 | The server only keeps records and serves files: no engine, no session planning | Must-have | ✅ | ✅ |
| R7 | Other learners can be added later without a redesign: every record belongs to a learner, and the server's work doesn't grow with training | Must-have | ✅ | ✅ |

**Notes:**
- 🟡 B7-B is chosen: there's no server to write, run or secure, nothing to pay per learner, and each learner's records
  stay in their own Drive.
- What B7-B costs:
  - setting up the Google project once;
  - every learner needs a Google account;
  - 🟡 a login in front of the address (Cloudflare Access, free for up to 50 users), since the banks hold book content;
  - seeing how the method works across learners would need an opt-in.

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

Slices: [14-slices](14-slices.md). Still flagged: B9, the Mac's engine adapter.

---

## Detail B: affordances

What exists today keeps its name; *changed* and *new* say what B does to it. The phone and the Mac run the same web
app (P1–P9); the Node server's `main.ts` stops serving training, and its routes move into the training worker. There's
no server of ours: files come from a static host (P10), records sync through the learner's Google Drive (P11).

### Places

| # | Place | Description |
|---|-------|-------------|
| P1 | Train | `TrainView`: the session's blocks and items, laid out for a phone too (changed) |
| P2 | Coached game | `CoachView`: a game against the coach bot, its checks and its review |
| P3 | Analysis board | `App.tsx`'s analysis mode |
| P4 | Progress | `ProgressView` |
| P5 | First run (new) | Shown until the trainer is on the device: downloading it, signing in to Google, and on the Mac, importing today's progress |
| P6 | App shell | `App.tsx`'s header and navigation, with the sync status (changed) |
| P7 | Training worker (device, new) | The routes, the planner and the progress store, in a Web Worker |
| P8 | Engine worker (device, new) | Egaroucid in WebAssembly, one search at a time |
| P9 | Service worker (device, new) | Keeps the app, the engine and the banks for use without a signal |
| P10 | Static host (new) | The app, the engine and the banks, at a fixed HTTPS address |
| P11 | Google Drive (new) | The app's hidden folder in the learner's Drive: each device's row files |
| P12 | Content build (Mac) | The bank scripts, the precomputed replies (new) and publishing (new) |

### UI affordances

| # | Place | Component | Affordance | Control | Wires Out | Returns To |
|---|-------|-----------|------------|---------|-----------|------------|
| U1 | P5 | FirstRun (new) | Download progress: engine, evaluation, banks, as MB of the total | render | — | — |
| U2 | P5 | FirstRun (new) | "Sign in with Google" | click | → N16 | — |
| U3 | P5 | FirstRun (new) | "Train without syncing" | click | → P1 | — |
| U15 | P5 | FirstRun (new) | 🟡 While the device's record is empty, or with `?import`: "Import my progress from a file" | click | → N25 | — |
| U4 | P6 | App | Train, Coached game, Progress, Analysis | click | → P1, P2, P4, P3 | — |
| U5 | P6 | App (new) | Sync status: "Synced 10:42", "Offline: 23 answers to sync", "Syncing…", "Sign in again" | render, click | → N16 | — |
| U6 | P6 | App (new) | "A new version is ready" and Reload | click | → N19 | — |
| U17 | P6 | App (new) | 🟡 "Sign in again to get updates" when the host's login has lapsed; training carries on offline | click | → P10 | — |
| U7 | P1 | TrainView | The session's blocks and items; on a narrow screen the board is full width and the panels go below it, 🟡 the block's header above the board (changed) | render | — | — |
| U8 | P1 | items.tsx | After an answer: their best reply, the comparison with the best move, why a decoy misleads | render | — | — |
| U9 | P1 | items.tsx | "Play it out" | click | → N1 | — |
| U10 | P1 | items.tsx | The played-out line, each move shown as it's found (changed) | render | — | — |
| U11 | P2 | CoachView | The bot's move, and the check on yours. 🟡 Training wheels by tap, on every device: a first tap shows what a move gives, a second plays it (changed) | render, click | — | — |
| U12 | P2 | CoachView | The game's review: 🟡 "Looking over your game…" at the final position, then the biggest mistakes (already so) | render | — | — |
| U13 | P3 | App | Every move's value on the board; levels 10–12 on the phone, 🟡 and the engine you play up to 12 (changed) | render | — | — |
| U14 | P4 | ProgressView | Levels, charts and history | render | — | — |

### Code affordances

| # | Place | Component | Affordance | Control | Wires Out | Returns To |
|---|-------|-----------|------------|---------|-----------|------------|
| N1 | P6 | api.ts | `getSession()`, `postJudgment()`, `getLine()`, `coachBot()`, … (changed: a message to the training worker instead of `fetch`) | call | → N3 | → U7, U8, U10, U11, U12, U14 |
| N2 | P6 | App.tsx | `analyze()`, `analyzeLine()` (changed: to the training worker, whose `/api/analyze` routes share the engine's queue) | call | → N3 | → U13 |
| N3 | P7 | routes.ts (new, lifted from `main.ts`) | `makeRoutes()`: the `routes` table without HTTP; the engine's queue and cache in analysis.ts | call | → N4, N5, N7, N8, N9, N13, N18 | → N1, N2 |
| N4 | P7 | session.ts, stats.ts | `planSession()`, `progressReport()`, `progressStats()` | call | → N10 | → N3 |
| N5 | P7 | trace.ts, masters.ts | `answerPosition()`, `answerMaster()` | call | → N6, → N11 | → N3 |
| N6 | P7 | trace.ts | `bestReply()` (changed: the stored reply when the bank position has one, otherwise a search) | call | → N12 | → N5 |
| N7 | P7 | trace.ts | `bestLine()` (changed: the first move stored, the rest at level 12 🟡 on the device, each sent as it's found) | call | → N12 | → N3 |
| N8 | P7 | coach.ts | `botMove()`, `checkMove()`, `reviewGame()` (🟡 unchanged: the review already runs after the game and is sent when ready) | call | → N12, → N11 | → N3 |
| N9 | P7 | session.ts | `loadBank()` (changed: reads the bank files from S5 instead of `readFileSync`) | call | — | → N4, N5 |
| N10 | P7 | session.ts | `withGameItems()`: the bank plus positions missed in games | call | → N11 | → N4 |
| N11 | P7 | progress.ts | `Progress` (changed: SQLite's WebAssembly build in OPFS; each write stamps the learner, the device, a row id and the device's sequence number) | call | → S1 | → N4, N5, N8, N10 |
| N12 | P8 | engine worker (new) | `values(board, level)`: `eg_values`, queued one at a time | call | — | → N6, N7, N8 |
| N13 | P8 | engine worker (new) | `analyze(board, level)` for the analysis board | call | — | → N3 |
| N14 | P8 | engine worker (new) | `eg_init()`: the evaluation and book from S5 | call | — | → N12, N13 |
| N15 | P7 | sync.ts (new) | `syncNow()`: uploads the rows written since the last sync as a new file of this device's, lists the files added since, downloads the other devices' new ones and merges them; now and then folds this device's own files into one | call | → N21, → N17, → S2 | — |
| N16 | P7 | sync.ts (new) | `signIn()`: Google sign-in for `drive.appdata`; repeated without a prompt before a sync when the hour-long access has run out, with a prompt when Google asks | call | → N15 | — |
| N17 | P7 | sync.ts (new) | `mergeRows()`: unions; the earliest first try; the latest card, setting and game review; time per device | call | → S1 | — |
| N18 | P7 | sync.ts (new) | Sync triggers: the app opens, a block ends, the signal returns, every 15 minutes | observe | → N15 | — |
| N19 | P9 | sw.ts (new) | Install and update: downloads the files the manifest lists (app, engine, evaluation, banks) when they change, and serves them from S5 without a signal | call | → S5 | → U1, U6 |
| N20 | P10 | static host | The app, the engine, the banks and their manifest | call | — | → N19 |
| N21 | P11 | Drive API (Google) | `files.create`, `files.list`, `files.get` in `appDataFolder` | call | → S6 | → N15 |
| N22 | P12 | scripts/practice/*.ts | The bank builds: guess the move, lenses, endgames, openings, masters, trials | invoke | → S7 | — |
| N23 | P12 | scripts/practice/replies.ts (new) | The best reply to every legal move of every bank position: level 16 (exact at 14 empties or fewer), native engine, positions in the order they're served, kept by position | invoke | → S8, → S7 | — |
| N24 | P12 | scripts/device/publish.mjs (new) | Builds the app, writes the manifest of versions, uploads app, engine and banks to the static host 🟡 (its address, or a preview address with a scratch record) | invoke | → N20 | — |
| N28 | P12 | scripts/device/assets.mjs | 🟡 Splits the engine's evaluation and book into parts under the host's 25 MB limit; the engine worker (N14) joins them | invoke | → S7 | — |
| N27 | P6 | App (new) | 🟡 `navigator.storage.persist()`: the browser keeps the record and the offline files when space runs low | call | — | — |
| N25 | P5 | import.ts (new) | 🟡 `checkProgressDb()`, `replaceProgressDb()`: checks the chosen file in a scratch copy (SQLite, intact, with answers and cards), then its bytes replace S1; then syncs | call | → N11, → N15 | — |

### Data stores

| # | Place | Store | Description | Read by |
|---|-------|-------|-------------|---------|
| S1 | P7 | Progress database | SQLite in OPFS: the 16 tables, each row with its learner, device, row id and sequence number | N4, N5, N8, N10, N15 |
| S2 | P7 | Sync state | This device's last file and sequence sent, the files already read, the last sync's time, rows waiting | N15, U5 |
| S3 | P1, P2 | Saved session and game | `localStorage`, as today: an interrupted session or coached game resumes | U7, U11 |
| S4 | P7 | Device id | A random id, naming this device's files | N15 |
| S5 | P9 | Offline files | Cache Storage: the app, the engine, evaluation and book, the banks with their replies, by version | N9, N14, N19 |
| S6 | P11 | Row files | `rows-<device>-<n>.json` in the app folder; each written by one device only | N21 |
| S7 | P12 | Bank files | `data/practice/*.json`, 🟡 with the stored replies beside them in `replies.json` (by position, with the version of the rule that found them) | N24 |
| S8 | P12 | Replies by position | 🟡 `data/practice/replies.jsonl`: the Mac's cache, a line per finished position, so a rebuilt bank only searches its new positions | N23 |

B9 stays open: on the Mac, N12 and N13 may use the native engine through a small local helper instead.

### Wiring

```mermaid
flowchart TB
  subgraph P6["P6: App shell"]
    U4["U4: Train / Coached game / Progress / Analysis"]
    U5["U5: sync status"]
    U6["U6: new version, Reload"]
    U17["U17: sign in again to update"]
    N27["N27: storage.persist"]
    N1["N1: api.ts calls"]
    N2["N2: analyze()"]
  end
  subgraph P5["P5: First run"]
    U1["U1: download progress"]
    U2["U2: Sign in with Google"]
    U3["U3: train without syncing"]
    U15["U15: import progress (Mac, once)"]
    N25["N25: importProgressDb"]
  end
  subgraph P1["P1: Train"]
    U7["U7: blocks and items"]
    U8["U8: reply, comparison, decoy"]
    U9["U9: Play it out"]
    U10["U10: line, move by move"]
  end
  subgraph P2["P2: Coached game"]
    U11["U11: bot move, check"]
    U12["U12: review when ready"]
  end
  subgraph P3["P3: Analysis board"]
    U13["U13: move values"]
  end
  subgraph P4["P4: Progress"]
    U14["U14: levels, charts"]
  end
  subgraph P7["P7: Training worker"]
    N3["N3: handle(route, body)"]
    N4["N4: planSession, reports"]
    N5["N5: answerPosition, answerMaster"]
    N6["N6: bestReply: stored or searched"]
    N7["N7: bestLine: level 12, streamed"]
    N8["N8: botMove, checkMove, reviewGame"]
    N9["N9: loadBank from cache"]
    N10["N10: withGameItems"]
    N11["N11: Progress on SQLite WASM"]
    N15["N15: syncNow"]
    N16["N16: signIn"]
    N17["N17: mergeRows"]
    N18["N18: sync triggers"]
    S1[("S1: progress database")]
    S2[("S2: sync state")]
    S4[("S4: device id")]
  end
  subgraph P8["P8: Engine worker"]
    N12["N12: values(board, level)"]
    N13["N13: analyze"]
    N14["N14: eg_init"]
  end
  subgraph P9["P9: Service worker"]
    N19["N19: install, update, offline"]
    S5[("S5: offline files")]
  end
  subgraph P10["P10: Static host"]
    N20["N20: app, engine, banks, manifest"]
  end
  subgraph P11["P11: Google Drive app folder"]
    N21["N21: Drive API"]
    S6[("S6: row files, one writer each")]
  end
  subgraph P12["P12: Content build, Mac"]
    N22["N22: bank scripts"]
    N23["N23: replies.ts"]
    N24["N24: publish"]
    N28["N28: split big files"]
    S7[("S7: bank files")]
    S8[("S8: replies by position")]
  end
  S3[("S3: saved session and game")]

  U4 --> P1 & P2 & P3 & P4
  U2 --> N16
  U5 --> N16
  U3 --> P1
  U15 --> N25
  N25 --> N11 & N15
  U6 --> N19
  U17 --> P10
  U9 --> N1
  N1 --> N3
  N3 --> N4 & N5 & N7 & N8 & N9 & N18
  N3 -.-> N1
  N7 -.-> N3
  N1 -.-> U7 & U8 & U10 & U11 & U12 & U14
  N4 --> N10
  N10 --> N11
  N5 --> N6 & N11
  N6 --> N12
  N7 --> N12
  N8 --> N12 & N11
  N11 --> S1
  S1 -.-> N4 & N5 & N8 & N15
  N9 -.-> N4 & N5
  N2 --> N3
  N3 --> N13
  N13 -.-> N3
  N3 -.-> N2
  N2 -.-> U13
  N12 -.-> N6 & N7 & N8
  N14 -.-> N12 & N13
  N18 --> N15
  N16 --> N15
  S4 -.-> N15
  N15 --> N21 & N17 & S2
  N17 --> S1
  S2 -.-> U5
  N21 --> S6
  S6 -.-> N21
  N21 -.-> N15
  N19 --> S5
  N19 -.-> U1 & U6
  S5 -.-> N9 & N14
  N20 -.-> N19
  N22 --> S7
  N23 --> S8 & S7
  S8 -.-> N23
  N24 --> N20
  N28 --> S7
  S7 -.-> N24
  S3 -.-> U7 & U11

  classDef ui fill:#ffb6c1,stroke:#d87093,color:#000
  classDef nonui fill:#d3d3d3,stroke:#808080,color:#000
  classDef store fill:#e6e6fa,stroke:#9370db,color:#000
  class U1,U2,U3,U4,U5,U6,U7,U8,U9,U10,U11,U12,U13,U14,U15,U17 ui
  class N1,N2,N3,N4,N5,N6,N7,N8,N9,N10,N11,N12,N13,N14,N15,N16,N17,N18,N19,N20,N21,N22,N23,N24,N25,N27,N28 nonui
  class S1,S2,S3,S4,S5,S6,S7,S8 store
```
