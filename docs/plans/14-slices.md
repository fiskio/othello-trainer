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
- **Background:** from V3 on, the Mac computes the stored replies, positions in the order they're served. It isn't a
  slice: it only makes more of the bank instant. The first run finished on 2026-12-16: 27,433 positions, 253,458
  replies, about 32 hours of search. The first positions took 0.1 s a search on 8 threads, but the run averaged
  0.45 s, because the later guess-the-move positions need deeper search.
- **Still open:** B9, whether the Mac's app uses the native engine for deep analysis. Until it's decided, the Mac uses
  the WebAssembly engine like the phone.

## Summary

| # | Slice | Parts | Demo |
|---|-------|-------|------|
| V1 ✅ | Training in the browser, no server | B1, B2, B3 | Stop the Node server. Open the built app on the Mac, do a session and a coached game, reload: everything you did is still there, kept in the browser |
| V2 ✅ | Your progress comes along | B8 | On the Mac's first run, import a copy of `progress.db`: the Progress page shows the same levels, mastered units and history as the old app |
| V3 ✅ | Answers without waiting | B10 | Answer a guess-the-move position: the reply and comparison show at once, with the engine idle. "Play it out" shows its moves one by one; a coached game's review appears when it's ready |
| V4 ✅ | The phone layout | B5 (layout) | On the Pixel, over USB, a whole session and a coached game fit the screen: the board full width, the panels below, every control easy to tap |
| V5 ✅ | Installed, and without a signal | B4, B5 (install), B7 (static host) | On the Pixel, open the app's address, sign in to Cloudflare Access, watch it download, add it to the home screen. In airplane mode, do a full session. Publish a change from the Mac: the phone offers "A new version is ready", and Reload shows it |
| V6 ✅ | Phone and Mac in step | B6, B7 (sync store) | Train on the phone without a signal; when it's back, the status says "Synced". Open the app's address on the Mac: it brings your record over, and the phone's answers are in your history. A card reviewed on one device isn't served on the other |

**After V5 you can train on the phone**: your record is copied over once from the Mac's browser, and you train on
the phone alone until V6. **After V6 the phone and the Mac share it.**

**How changes reach the phone from V5 on.** You give feedback; the change is made, the walkers pass, and it's
published (about a minute). The phone offers "A new version is ready", and Reload shows it. A riskier change goes to
the preview address first, with its own scratch record, so your real one is never touched.

## V1: Training in the browser, no server ✅

The routes, the planner, the progress store and the engine move into the browser. Nothing in training changes yet;
it just runs without the Node server.

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| N1 | api.ts | `getSession()`, `postJudgment()`, … become messages to the training worker | call | → N3 | → U7, U8, U10, U11, U12, U14 |
| N2 | App.tsx | `analyze()`, `analyzeLine()` go to the training worker's `/api/analyze` routes, which share the engine's queue | call | → N3 | → U13 |
| N3 | routes.ts (new) | `makeRoutes()`: `main.ts`'s `routes` without HTTP; the engine's queue and cache in analysis.ts | call | → N4, N5, N7, N8, N9, N13 | → N1, N2 |
| N4 | session.ts, stats.ts | `planSession()`, `progressReport()`, `progressStats()` (moved) | call | → N10 | → N3 |
| N5 | trace.ts, masters.ts | `answerPosition()`, `answerMaster()` (moved) | call | → N6, → N11 | → N3 |
| N6 | trace.ts | `bestReply()` (moved; still searches) | call | → N12 | → N5 |
| N7 | trace.ts | `bestLine()` (moved; still level 16) | call | → N12 | → N3 |
| N8 | coach.ts | `botMove()`, `checkMove()`, `reviewGame()` (moved) | call | → N12, → N11 | → N3 |
| N9 | session.ts | `loadBank()`: fetches the bank files instead of `readFileSync` | call | — | → N4, N5 |
| N10 | session.ts | `withGameItems()` (moved) | call | → N11 | → N4 |
| N11 | progress.ts | `Progress` on SQLite's WebAssembly build in OPFS (stamping rows for sync waits for V6) | call | → S1 | → N4, N5, N8, N10 |
| N12 | engine worker (new) | `values(board, level)` | call | — | → N6, N7, N8 |
| N13 | engine worker (new) | `analyze(board, level)` | call | — | → N3 |
| N14 | engine worker (new) | `eg_init()` | call | — | → N12, N13 |
| S1 | progress database | The 16 tables | — | — | → N4, N5, N8, N10 |

Notes:
- **Two storage back-ends.** `Progress` gets a small database interface. The browser uses SQLite's WebAssembly build;
  the tests keep `node:sqlite`, so the 273 tests still run in Node.
- **Search times until V3.** Answers search on the device: about 2 s at level 16 on the Mac's one thread. The
  multi-threaded build (2.2 times as fast on the Mac) can be used where the page is cross-origin isolated.
- **Bank and ids.** The book bank (`data/private/bank`) is served to the browser like the other bank files, from the
  Mac only. The three SHA-1 ids use a JavaScript SHA-1, so they stay the same.
- **Built (2026-12-14).**
  - `npm run build:device` builds the app with `VITE_DEVICE=1` into `dist-device/` (ignored by git), and copies the
    engine and the bank in; `npm run preview:device` serves it. The normal build and `npm start` are unchanged.
  - The Node server and the worker run the same `routes.ts`. On copies of the real record, the old and new servers
    gave identical sessions, progress, stats, coach state, answers and lines.
  - In Chrome, the device build:
    - plans a session from an empty database in half a second;
    - keeps 12 answers across page loads and a browser restart;
    - shows the analysis board's values in 0.6 s on a midgame position;
    - plays the coach bot's replies;
    - answers a guess-the-move position (4.3 s on the Mac, still searching at level 16).
- **One database, one worker.** Only one worker at a time can open the database's files, and by default a failed
  open deletes the database's storage. So the worker takes a browser lock first, retries while a closing page lets
  go, and opens with `preserveOnInitFailure`, which keeps the storage if an open fails. A second tab waits until the
  first closes.
- **Stamps wait for V6.** Stamping rows with learner, device and sequence moves to V6 with the rest of sync, where
  the merge is designed and tested.

## V2: Your progress comes along ✅

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U15 | FirstRun (new) | While the browser's record is empty, or with `?import`: "Import my progress from a file" | click | → N25 | — |
| N25 | import.ts (new) | `checkProgressDb()`, `replaceProgressDb()`: checks the chosen file in a scratch copy, then its bytes replace S1 | call | → N11 | — |

Notes:
- **The original isn't touched.** The import reads a file you pick (`data/private/progress.db`, or a copy), and the
  browser can't write to it.
- **Checked on the record.** It's tested by comparing `progressReport()` and `progressStats()` from the old server and
  from the browser on the same copy.
- **Syncing waits for V6.** The wire to N15 is a stub until then.
- **Built (2026-12-14).**
  - **Whole file, not rows.** SQLite's browser storage imports a database file as it is, so the browser's record is an
    exact copy, tables and all. Rows are stamped as yours in V6, which stamps existing rows once anyway.
  - **Checked first.** The file goes into a scratch copy first: it must be an SQLite database, pass SQLite's quick
    check, and have the tables of answers and cards. Only then is the record replaced. A wrong file leaves the record
    as it was, with a message saying what's wrong. If writing the new record fails (no space, say), the old bytes are
    put back. If the browser's own record can't be read, the first run still offers the import.
  - **Same counts as the Progress page.** The first run says what it imported in the Progress page's terms: on your
    record, 246 exercises and 1 coached game over 4 days, from 10 to 13 December.
  - **Identical on the record.** On a copy of `progress.db`, the Node server and the browser gave identical
    `progressReport()` and `progressStats()`. In Chrome:
    - the import takes under 0.2 s;
    - the imported record survives a reload, and the first run isn't shown again;
    - `?import` shows what the browser holds and that importing replaces it;
    - a re-import after more training in the browser replaces it;
    - a file that isn't SQLite, or an SQLite database that isn't a training record, is refused, and the record stays.
  - **A second tab.** The first run says so when the record doesn't open within 4 s: only one tab can hold it.

## V3: Answers without waiting ✅

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| N23 | scripts/practice/replies.ts (new) | The best reply to every legal move of every bank position: level 16, exact at 14 empties or fewer, native engine, in serve order, kept by position | invoke | → S8, → S7 | — |
| S7 | bank files | `data/practice/*.json`, with the replies beside them in `replies.json`, by position, loaded with the bank | — | — | → N9 |
| S8 | replies by position | `data/practice/replies.jsonl`: the Mac's cache, a line per finished position | — | — | → N23 |
| N6 | trace.ts | `bestReply()`: the stored reply when there is one, otherwise a search | call | → N12 | → N5 |
| N7 | trace.ts | `bestLine()`: the first move stored, the rest at level 12 on the device, each sent as it's found | call | → N12 | → N3 |
| U10 | items.tsx | The played-out line, move by move | render | — | — |
| N8 | coach.ts | `reviewGame()` runs after the game; the result is sent when ready (already so) | call | → N12 | → N3 |
| U12 | CoachView | "Looking over your game…" at the final position, then the biggest mistakes (already so) | render | — | — |

Notes:
- **What's stored.** Guess the move, lenses, openings and master games get stored replies. Endgames are exact and
  quick to search, so they don't need them.
- **Same verdicts as today.** The stored reply is the one the server finds today: the same level, the same argmax.
  A test checks `answerPosition()` gives the same answer with stored replies as with searches.
- **Built (2026-12-14).**
  - **A file of its own.** The replies are in `data/practice/replies.json`, not in each bank file, so rebuilding a pool
    doesn't drop them. It has a version for the rule they were found by: replies found by another rule are left out,
    and a search finds them instead.
  - **How they're found.** As the server's answers find them: Egaroucid native, 8 threads, with its book; level 16,
    exact at 14 empties or fewer; the first of the best moves. Positions in serve order, the pools interleaved (the
    first of each, then the second, …), so a partial run covers what comes next. The cache makes a stopped run carry
    on, and the Node server reloads the file when it changes.
  - **One engine is fastest on this Mac.** `--workers` runs several engines side by side, but on the M4 Air (4 fast
    cores, 6 efficiency cores, 16 GB) two engines on 5 threads each took twice as long as one on 8, and 10 threads
    gained 2% over 8. The default stays one engine on 8 threads.
  - **Repeatable enough.** Searched again, 192 of 194 replies were the same. Of the other two, one was tied with the
    new choice and one a disc behind: 8 threads don't search exactly the same twice, and neither do the server's.
  - **Measured on the device build** (Mac, Chrome, with the precompute running alongside):
    - an answer with stored replies, a mistake with its comparison: 9–12 ms, the stored reply;
    - one without: 0.7 s here, several seconds on positions that need deeper search;
    - "Play it out": the first move at once, the rest one by one at level 12.
  - **The Mac keeps level 16 for lines.** `playOutLevel` is 12 in the device's worker; the Node server keeps 16. Only
    the device's worker can send a line's moves one by one; the Node server sends the whole line.
  - **The review was already after the game.** The coached game's review was already asked for once the game ends,
    with "Looking over your game…" until it comes; nothing changed there.
  - **Tests.** Stored replies give the same answers as searching, with no deep search; a line takes its first move
    from them and the rest at the level asked, one move at a time; replies of another version are left out.

## V4: The phone layout ✅

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| U7 | TrainView, items.tsx, Lenses.tsx, Counting.tsx, … | On a narrow screen: the block's header above the board, the board full width, panels below, controls sized for a thumb; each item opens at the top of the page | render | — | — |
| U11, U12 | CoachView | The same for coached games, with the coach's card right under the board. Training wheels by tap: the first tap on a move shows what it gives (and, on a phone, says so right under "Your move."), a second plays it | render, click | — | — |
| U13 | App | On the phone, the analysis board's levels are 10 and 12, and the engine you play goes up to 12 | render | — | — |
| U14 | ProgressView | Charts and tables that fit a phone; a tap or a slide reads a chart | render | — | — |

Notes:
- **One layout, chosen by width.** Under 600 px the page is one column. The side panel's cards flow into the page
  (`display: contents`), so the block's header (title, clock, Pause) sits above the board and the coach's card right
  under it. Buttons, pickers, checkboxes' labels and summaries are at least 44 px; the tabs read Train, Game,
  Progress, Analyse, Play.
- **The level cap goes by device, not width.** `phone.ts` tells a phone by its user agent. The engine you play is
  capped too, for the same reason: a level-21 search on the phone's one thread takes seconds a move.
- **No hover, on the Mac too.** Training wheels used to preview the hovered move when your legal moves were dotted.
  Now a first click (or tap) shows what a move gives and a second plays it, as it already did without dots. The
  board's hover disc only follows a mouse. The charts take a tap or a slide, and a lifted finger leaves the value
  showing.
- **How it's tested.** `PHONE=1 node scripts/smoke-train.mjs` and `SESSION=1 PHONE=1 node scripts/smoke-coach.mjs`
  walk a session and a game day on the Pixel's screen: 412 × 915, a touch screen, a phone's user agent
  (`scripts/phone.mjs`). On every screen they look for anything wider than the screen and any control under 44 px,
  and they check that each item opens with its board in view. The training walk then visits Progress (a tap on the
  minutes chart shows the day), Analyse (levels 10 and 12) and Play (up to 12). Midway through the session it opens
  the Game tab once, with the session's board kept behind it, and every screen is checked for an id used twice. The
  device build was walked the same way, from its first run to the analysis board's level-12 values.
- **On the Pixel itself.** Over USB: `adb reverse` serves the device build on the phone's `localhost`, and the walk
  drives the phone's Chrome through its debugging socket (`chrome_devtools_remote_<pid>`; the plain name didn't
  answer). In Chrome the page is 411 × 709. A fresh first run, part of a session, six coached moves with training
  wheels, Progress and Analyse all fit, with no page errors. The analysis board shows level-12 values about 45 ms
  after a move in the opening. The phone has to stay awake: once it dropped to its standby clock, Chrome stopped and
  the walk with it (`adb shell svc power stayon usb` keeps it on while plugged in).
- **Found on the Pixel: boards without discs.** Each board named its disc and wood gradients with fixed ids. Once a
  session had started, its board stayed on the page, hidden, behind the Game tab, and the coached game's board took
  the gradients from the hidden one, which doesn't paint: no discs and no wood, on the Mac too. The headless walks
  had opened coached games directly. Each board now names its own gradients (`useId`).
- **Found on the way.** Chrome's `scrollTo()` now returns a promise. An effect written `() => window.scrollTo(0, 0)`
  hands it to React as a cleanup function, and the session crashed when it started. Effects that scroll use a block
  body.

## V5: Installed, and without a signal ✅

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| N24 | scripts/device/publish.mjs (new) | Builds the app, writes the manifest of files (each with its hash), uploads it all to the address or to the preview | invoke | → N20 | — |
| N28 | scripts/device/assets.mjs (changed) | Splits the engine's two big files into parts under the host's 25 MB limit; the engine worker joins them | invoke | — | — |
| N20 | static host | Static files on Cloudflare Workers behind Cloudflare Access (a login): `othello-trainer.othello-trainer.workers.dev`, and `othello-trainer-preview.…` for the preview (`wrangler.jsonc`) | call | — | → N19 |
| N19 | sw.ts (new) | Installs and updates the files the manifest lists, downloading only what changed; serves them without a signal | call | → S5 | → U1, U6 |
| S5 | offline files | Cache Storage, by version | — | — | → N9, N14, N19 |
| U1 | App (device) | On the first visit: "Getting the trainer ready", MB of the total (about 83 MB) | render | — | — |
| U6 | App (device) | "A new version is ready" and Reload | click | → N19 | — |
| U17 | App (device) | "Sign in again to get updates" when Access's login has lapsed; training carries on from the offline files | click | → P10 | — |
| N27 | App (device) | `navigator.storage.persist()`: the browser keeps the record and the files when space runs low | call | — | — |

Notes:
- **Your part.** Create a Cloudflare account. Access logs you in with a one-time code by email, and the session
  lasts a month. Its address is the app's address from then on.
- **Why Cloudflare.** The banks hold content from the books, which stays private: GitHub Pages sites are public, so
  the host is Cloudflare with Access in front (free for up to 50 users).
- **Workers, not Pages.** Creating a Pages project now hands over to Workers, which has taken Pages over. On the way,
  the tool rewrote this project for Workers by itself (a Vite plugin, its own config, a build) and then failed, so those
  changes were undone. The app is served as static files on Workers instead, with no server code, configured in
  `wrangler.jsonc`. The publish script refuses an address that answers without the login.
- **The host takes files up to 25 MB.** The evaluation is 36.5 MB and the opening book 31 MB, so both are split into
  parts, locally too, so the engine has one way to load them.
- **The login and the offline files.** The install file (the web app manifest) is fetched with the login's cookie,
  or installing fails. When the login lapses, the app keeps working from its offline files and says it can't update
  until you sign in again.
- **Moving to the phone.** Once V5 is up, your record is copied from Brave's file on the Mac (read only) and imported
  on the phone with V2's import. Until V6, you train on the phone alone.
- **"Train without syncing"** (U3) moves to V6: before sync there's nothing to skip.
- **Built so far (no account needed).**
  - `sw.ts` keeps each version in a cache of its own. A new one copies unchanged files from the old by hash, downloads
    the rest, and waits for Reload.
  - `files.json` lists every file with its size and hash. The offline worker keeps a copy, because the engine reads it
    to find its parts.
  - The version is a hash of the list and of the offline worker's own code.
  - `publish.mjs` builds, checks the 25 MB limit and deploys with `wrangler`.
- **Found on the way.**
  - A worker started by a worker doesn't read the offline files, so offline the engine couldn't load. The page now
    starts the engine's worker itself and hands the training worker a channel to it.
  - Chrome fetches a *module* service worker's script without cookies. Behind Access it got the login's redirect, and
    on the phone the first visit stopped with "this browser can't keep the trainer". The worker is a classic script
    now, and the offline walker runs behind a pretend Access so this can't come back unseen.
- **Live since 2026-12-16.** Published to `othello-trainer.othello-trainer.workers.dev` behind Access (both Workers
  protected; the publish script checks). Installed on the Pixel in Brave. The record was copied from Brave on the Mac
  (read only, checked intact) and imported on the phone with V2's import: the same 6-day streak and levels. Still to
  see on the phone: a session in airplane mode. A published change did arrive as "A new version is ready" (V6, Reload
  on the phone).
- **How it's tested.** `node scripts/smoke-offline.mjs` serves the build itself, so it can stop the server or change
  what it sends. It checks four things:
  - the first visit shows the download's progress, then the trainer;
  - with the server stopped, 8 session items and 2 coached moves work, the engine included;
  - a new version downloads only the changed file, and Reload shows it;
  - a lapsed login asks you to sign in again while training carries on.

  With `PHONE=1` it runs on the Pixel's screen.

## V6: Phone and Mac in step ✅

Records sync through the Worker that serves the app (B7-C), not Google Drive: the login is Access, and each learner's
rows are kept in D1.

| # | Component | Affordance | Control | Wires Out | Returns To |
|---|-----------|------------|---------|-----------|------------|
| N11 | progress.ts | Each local write stamps its row with this device's next sequence number (triggers). Queries that ordered by local id order by time, since merged rows arrive out of order | call | → S1 | — |
| N15 | sync.ts (new) | `syncNow()`: sends the rows written since the last sync in batches, then fetches the rows added since its cursor and merges them | call | → N21, → N17, → N29, → S2 | — |
| N17 | sync.ts (new) | `mergeRows()`: unions by key; the earliest first try; the latest card (by its last review), setting and game review (by when written); time per day and device | call | → S1 | — |
| N18 | sync.ts (new) | Triggers: the app opens, a block ends, the signal returns, every 15 minutes | observe | → N15 | — |
| N29 | sync.ts (new) | Before the first sync, a copy of the record beside it | call | → S1 | — |
| N21 | worker (new) | `POST /sync/push`, `GET /sync/pull?after=`: the learner from `ctx.access.getIdentity()`; each version of a row kept once | call | → S6 | → N15 |
| S2 | sync state | The last sequence number sent, the cursor of rows fetched, the last sync's time, rows waiting | — | — | → N15, U5, U18 |
| S4 | device id | A random id kept in the browser beside the record, not in it | — | — | → N15 |
| S6 | D1 | `learners` (an opaque id, the email, when they joined) and `rows` (learner, device, table, key, the row as JSON, the server's sequence) | — | — | → N21 |
| U5 | App | Sync status: "Synced 10:42", "Offline: 23 answers to sync", "Syncing…", "Sign in again" | render, click | → P10 | — |
| U18 | FirstRun | On a new device: "Bringing your record to this device", rows of the total | render | — | — |

Notes:
- **Your part.** Nothing to set up: the D1 database is made from here. To add a family member, add their email to
  the Access policy.
- **Every row is known by its natural key** (an answer by its item and time, a card by its item, a day's time by day
  and device), so the same row in two copies of a record counts once: the phone's record and the Mac's frozen copy
  share their history up to 15 Dec.
- **Who's syncing.** The Worker reads the login from `ctx.access`. Cloudflare's docs say requests passed on by the
  static-file router don't carry it; the sync routes run in the Worker first. If it's still missing, the Worker checks
  Access's token itself (it needs the application's AUD tag).
- **Tested before your real record.** The merge rules on two scratch records that each train on their own, with the
  Worker's handler on a local SQLite: the same answer in both counts once, a card reviewed on both follows the later
  review. Then the Mac's hosted app pulls the phone's record.
- **Built.**
  - `src/server/sync.ts`: triggers stamp local writes, and `unsent()`, `mergeRows()` and `syncNow()` do the rest.
  - `src/worker/`: the routes, plus `/sync/hello`, which tells the app this address has a sync store. The Mac's local
    preview has none, so it never syncs.
  - On the device: a copy of the record before its first sync, made once. The status line in the header. On a new
    device, the first run brings the record over before training opens.
  - Answers, first tries and game checks are now ordered by time, not by local row number.
- **How it's tested.**
  - `npm run smoke:sync` runs the Worker locally (`wrangler dev`, a fresh local D1, Access's dev login) with two
    browser profiles as two devices. The first trains and syncs; the second brings that record over by itself and
    trains; the first then has its answers.
  - A copy of the real record went through the upgrade and a round trip: the same report, stats and 6-day streak on
    both sides, 595 rows.
- **Found on the way.**
  - On the hosted Worker, `ctx.access` came back empty for the sync routes, even with them running in the Worker
    first, so every sync was refused. The Worker now checks the token Access adds to each request
    (`Cf-Access-Jwt-Assertion`, `src/worker/access.ts`): signature against the team's keys, issuer, the address's
    Access application (pinned in `wrangler.jsonc`) and its times.
  - "Sign in to sync" reloaded the installed app, and the reloaded app's sync waited for good. The copy before the
    first sync is now made once, and a sync that doesn't finish within a minute says so.
- **Live since 2026-12-16; both devices in step on 2026-12-17.** The phone sent its whole record (595 rows, each kept
  once), and the Mac's hosted app brought it over by itself.
- **An evening on the old copy.** On 16 Dec there was an evening's training on the Mac's old local copy
  (`127.0.0.1:4173`), which has no sync store: 59 rows, among them a coached game and 36 minutes. They were added to
  the store from a read-only copy of that record, as device `mac-old-4173`. Each was hashed as the Worker does, and
  the 6 cards changed that evening were stamped with their review time so they win over the older copy. Both devices
  merged them. That copy now says in its header that it doesn't sync, linking to the app's address.
- **Still to see:** a session without a signal, synced when the signal returns.
- **A session or game in progress stays on its device** (S3, `localStorage`). Answers sync, but switching devices
  mid-session starts a new session from the merged record.
- **Cloudflare's login on the Mac expires.** Publishing and checking the store need `npx wrangler login` again when it
  does, or an API token kept in a file outside the project.
