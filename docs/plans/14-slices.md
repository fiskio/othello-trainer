---
shaping: true
---

# Training on the phone: slices

2026-12-13 · Shaping: [14-shaping](14-shaping.md) (Detail B has the full affordance tables) · Frame: [14-frame](14-frame.md)

Shape B in six vertical slices, in build order. Each ends in something you can try.
- Affordance IDs (P, U, N, S) are Detail B's. Existing affordances that only move into the worker are listed in the
  slice that moves them.
- **Wires to later slices** are stubs until those slices land: before V6 nothing syncs, and before V3 answers search
  on the device.
- **Background:** from V3 on, the Mac computes the stored replies (about 196,000 moves for the guess-the-move pool,
  30–40 hours), positions in the order they're served. It isn't a slice: it only makes more of the bank instant.
- **Still open:** B9, whether the Mac's app uses the native engine for deep analysis. Until it's decided, the Mac uses
  the WebAssembly engine like the phone.

## Summary

| # | Slice | Parts | Demo |
|---|-------|-------|------|
| V1 | Training in the browser, no server | B1, B2, B3 | Stop the Node server. Open the built app on the Mac, do a session and a coached game, reload: everything you did is still there, kept in the browser |
| V2 | Your progress comes along | B8 | On the Mac's first run, import a copy of `progress.db`: the Progress page shows the same levels, mastered units and history as the old app |
| V3 | Answers without waiting | B10 | Answer a guess-the-move position: the reply and comparison show at once, with the engine idle. "Play it out" shows its moves one by one; a coached game's review appears when it's ready |
| V4 | The phone layout | B5 (layout) | On the Pixel, over USB, a whole session and a coached game fit the screen: the board full width, the panels below, every control easy to tap |
| V5 | Installed, and without a signal | B4, B5 (install), B7 (static host) | On the Pixel, open the app's address, watch it download, add it to the home screen. In airplane mode, do a full session. Publish a change from the Mac: the phone offers "A new version is ready" |
| V6 | Phone and Mac in step | B6, B7 (Drive) | Train on the phone without a signal; when it's back, the status says "Synced". On the Mac the phone's answers are in your history, and a card reviewed on one device isn't served on the other |

**After V5 you can train on the phone**, with its own progress. **After V6 the phone and the Mac share it.**

## V1: Training in the browser, no server

The routes, the planner, the progress store and the engine move into the browser. Nothing in training changes yet;
it just runs without the Node server.

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| N1 | api.ts | `getSession()`, `postJudgment()`, … become messages to the training worker | call | → N3 | → U7, U8, U10, U11, U12, U14 |
| N2 | App.tsx | `analyze()`, `analyzeLine()` go to the engine worker | call | → N13 | → U13 |
| N3 | routes.ts (new) | `handle(route, body)`: `main.ts`'s `routes` without HTTP | call | → N4, N5, N7, N8, N9 | → N1 |
| N4 | session.ts, stats.ts | `planSession()`, `progressReport()`, `progressStats()` (moved) | call | → N10 | → N3 |
| N5 | trace.ts, masters.ts | `answerPosition()`, `answerMaster()` (moved) | call | → N6, → N11 | → N3 |
| N6 | trace.ts | `bestReply()` (moved; still searches) | call | → N12 | → N5 |
| N7 | trace.ts | `bestLine()` (moved; still level 16) | call | → N12 | → N3 |
| N8 | coach.ts | `botMove()`, `checkMove()`, `reviewGame()` (moved) | call | → N12, → N11 | → N3 |
| N9 | session.ts | `loadBank()`: fetches the bank files instead of `readFileSync` | call | — | → N4, N5 |
| N10 | session.ts | `withGameItems()` (moved) | call | → N11 | → N4 |
| N11 | progress.ts | `Progress` on SQLite's WebAssembly build in OPFS; each row stamped with learner, device, row id and sequence number | call | → S1 | → N4, N5, N8, N10 |
| N12 | engine worker (new) | `values(board, level)` | call | — | → N6, N7, N8 |
| N13 | engine worker (new) | `analyze(board, level)` | call | — | → N2 |
| N14 | engine worker (new) | `eg_init()` | call | — | → N12, N13 |
| S1 | progress database | The 16 tables, stamped | — | — | → N4, N5, N8, N10 |
| S4 | device id | A random id for this device | — | — | → N11 |

Notes:
- **Two storage back-ends.** `Progress` gets a small database interface. The browser uses SQLite's WebAssembly build;
  the tests keep `node:sqlite`, so the 273 tests still run in Node.
- **Search times until V3.** Answers search on the device: about 2 s at level 16 on the Mac's one thread. The
  multi-threaded build (2.2 times as fast on the Mac) can be used where the page is cross-origin isolated.
- **Bank and ids.** The book bank (`data/private/bank`) is served to the browser like the other bank files, from the
  Mac only. The three SHA-1 ids use a JavaScript SHA-1, so they stay the same.

## V2: Your progress comes along

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U15 | FirstRun (new) | "Import my progress from a file" | click | → N25 | — |
| N25 | import.ts (new) | `importProgressDb(file)`: opens the copy read-only, writes its rows into S1 as mine | call | → N11 | — |

Notes:
- **The original isn't touched.** The import reads a file you pick (a copy of `data/private/progress.db`), and the
  browser can't write to it.
- **Checked on the record.** It's tested by comparing `progressReport()` and `progressStats()` from the old server and
  from the browser on the same copy.
- **Syncing waits for V6.** The wire to N15 is a stub until then.

## V3: Answers without waiting

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| N23 | scripts/practice/replies.ts (new) | The best reply to every legal move of every bank position: level 16, exact at 14 empties or fewer, native engine, in serve order, kept by position | invoke | → S8, → S7 | — |
| S7 | bank files | `data/practice/*.json` gain `replies` | — | — | → N9 |
| S8 | replies by position | The Mac's cache | — | — | → N23 |
| N6 | trace.ts | `bestReply()`: the stored reply when there is one, otherwise a search | call | → N12 | → N5 |
| N7 | trace.ts | `bestLine()`: the first move stored, the rest at level 12, each sent as it's found | call | → N12 | → N3 |
| U10 | items.tsx | The played-out line, move by move | render | — | — |
| N8 | coach.ts | `reviewGame()` runs after the game; the result is sent when ready | call | → N12 | → N3 |
| U12 | CoachView | "Reviewing…" at the final position, then the biggest mistakes | render | — | — |

Notes:
- **What's stored.** Guess the move, lenses, openings and master games get stored replies. Endgames are exact and
  quick to search, so they don't need them.
- **Same verdicts as today.** The stored reply is the one the server finds today: the same level, the same argmax.
  A test checks `answerPosition()` gives the same answer with stored replies as with searches.

## V4: The phone layout

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U7 | TrainView, items.tsx, Lenses.tsx, Counting.tsx, … | On a narrow screen: the board full width, panels below, controls sized for a thumb | render | — | — |
| U11, U12 | CoachView | The same for coached games | render | — | — |
| U13 | App | The analysis board's levels capped at 12 on the phone | render | — | — |
| U14 | ProgressView | Charts and tables that fit a phone | render | — | — |

Notes:
- **How it's tested.** Over USB, on `localhost`, as in the engine spike. The page walkers check every block at the
  Pixel's width (412 px).

## V5: Installed, and without a signal

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| N24 | scripts/publish.ts (new) | Builds the app, writes the manifest of versions, uploads app, engine and banks | invoke | → N20 | — |
| N20 | static host | Serves them at a fixed HTTPS address | call | — | → N19 |
| N19 | sw.ts (new) | Installs and updates the files the manifest lists; serves them without a signal | call | → S5 | → U1, U6 |
| S5 | offline files | Cache Storage, by version | — | — | → N9, N14, N19 |
| U1 | FirstRun | Download progress | render | — | — |
| U3 | FirstRun | "Train without syncing" | click | → P1 | — |
| U6 | App | "A new version is ready" and Reload | click | → N19 | — |

Notes:
- **Your part.** Choose the static host and create its account, Cloudflare Pages or GitHub Pages. Its address is the
  app's address from then on.
- **Who can reach it.** Anyone with the address could download the banks. Cloudflare Access can put a login in front
  for free.

## V6: Phone and Mac in step

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U2 | FirstRun | "Sign in with Google" | click | → N16 | — |
| U5 | App | Sync status, and "Sign in again" when Google asks | render, click | → N16 | — |
| N16 | sync.ts (new) | `signIn()`: Google sign-in for `drive.appdata` | call | → N15 | — |
| N15 | sync.ts (new) | `syncNow()`: upload this device's new rows as a file, download and merge the others' | call | → N21, → N17, → S2 | — |
| N17 | sync.ts (new) | `mergeRows()`: unions; earliest first try; latest card, setting and review; time per device | call | → S1 | — |
| N18 | sync.ts (new) | Triggers: app open, end of a block, signal back, every 15 minutes | observe | → N15 | — |
| N21 | Drive API | `files.create`, `files.list`, `files.get` in `appDataFolder` | call | → S6 | → N15 |
| S2 | sync state | Last file and sequence sent, files read, last sync, rows waiting | — | — | → N15, U5 |
| S6 | row files | `rows-<device>-<n>.json`, one writer each | — | — | → N21 |

Notes:
- **Your part.** Create a Google Cloud project with an OAuth client for the app's address, and publish it so the
  approval doesn't lapse every 7 days.
- **Tested before your real record.** The merge rules are tested on two scratch databases that each trained offline,
  with reviews of the same card, before they touch your real record.
