# Othello Trainer

A personal Othello coach, from beginner to World Championship qualifier.
Plan: [`docs/PLAN.md`](docs/PLAN.md). Curriculum distilled from the books: [`docs/othello-knowledge.md`](docs/othello-knowledge.md).

## Setup (macOS, Apple Silicon)
```sh
engine/build.sh   # fetches and builds the Egaroucid engine (needs cmake + clang)
npm install
```

## Run
```sh
npm run dev       # UI on http://127.0.0.1:5173 (hot reload), API server on :8787
# or
npm run build && npm start   # everything on http://127.0.0.1:8787
```

The device build runs the whole trainer in the browser, with no server: the routes, the planner and your progress
(SQLite in WebAssembly, kept in the browser) in one worker, Egaroucid in WebAssembly in another. It's the first step
towards training on a phone (`docs/plans/14-slices.md`). It needs `engine/wasm/build.sh 23 st` once, and keeps its
own progress, separate from `data/private/progress.db`. On its first run it offers to import that file, so it starts
from your history (the browser only reads the file); `?import` offers it again, replacing the browser's record.
```sh
npm run build:device && npm run preview:device   # http://localhost:4173
```

Links open a game directly:
- `?moves=f5d6c3d3c4` loads a transcript (FlipSight / eOthello format), `&ply=3` jumps to a move.
- `?mode=play-black` or `?mode=play-white` starts a game against the engine (or use the
  **Analyse / Play vs engine** switch at the top right).

Keyboard: ← → step through moves, Home / End jump to the start / end.

## What's here
- **Train** (opens by default): today's 20-minute session, at least 6 minutes of it for new units or lenses (the
  curriculum; `CURRICULUM_MINUTES`), the rest split by where your discs go (the shares of
  what you'd gain in the opening and the endgame, and this week's kinds of mistakes; `discShares()` in
  `src/server/session.ts`). Once the Foundations are done it opens with openings: first two lines of your repertoire played from move 1, one as
  each colour, the other side's moves drawn as often as players rated 2100+ choose them and the opening's name shown
  as you reach it (`src/server/openingLines.ts`); then positions from the first 8 moves, your repertoire
  of the commonest ones growing with your level, and what 2100+ players chose (`scripts/practice/openings.ts`). And
  "Keep going" for 10 more minutes of new positions as often as you like; once the Foundations are done each round opens with the
  next 8 moves of a master game, a whole game between two players rated 2300+ where you guess the winner's moves
  and compare (`scripts/practice/masters.ts`, `src/server/masters.ts`; not part of any level). Pause stops a block's clock (switching
  tabs or windows pauses it too, and so do 5 minutes without input, counted from your last; answer times stop with
  it, `src/web/train/clock.ts`). Today's session time goes to the server as one total for the day (when a block ends, and whenever Train or Progress opens), and the Progress page's minutes for a
  day are that time, or the answers' own times (each capped at 5 minutes) where those add up to more. After a reload or a closed tab today's session continues where you left it. Warm-up board-vision drills (once the Foundations are done; every third is read in your head: a few moves listed and numbered on the board but not played, then find every legal move, with a ladder from 2 moves up to 6), spaced-repetition
  review (one card per unit, due the day after you master it, each time on a fresh position from the unit; openings and
  positions from your games keep a card each), the current Foundations unit (a lesson, then practice until you get 8 of the last 10 right, 9 for yes/no questions;
  lenses: the books' ideas, one at a time and the one worth most at your level first (below 1200, mobility at 0.89 discs a
  move, the corner lenses at 0.08–0.10; `lensOrder` in `src/server/lenses.ts`), practised on unlabelled tournament positions
  where the idea decides or misleads, until you judge both as often as players a band above you. Each opens once the
  Foundations unit it builds on is mastered (corners after Corners, mobility after Mobility), taking the earlier units'
  share of New; once the Foundations are done they take all of it. A lens opens with its fuller lessons (`reading` in
  `src/core/lenses.ts`): the unit lessons that left the path, such as stable discs, C-squares, frontier and walls,
  edges and regions, and two readings of our own, Playing defence and Tempo and free moves (`READINGS` in
  `src/core/lessons.ts`); the opening-principles lesson comes before the first openings. On a decoy, the idea's move is set against the best
  one, to show why the idea misleads there. Lenses alternate
  between that way and labelled themed sets, and the summary compares how fast each cuts your losses
  (`src/server/comparison.ts`); `src/server/lenses.ts`,
  built by `scripts/practice/lenses.ts`),
  quick trials (opening with guess the move: 15 two-choice positions, the best move against a real mistake by a
  player at your level or the band above; built by `scripts/practice/trials.ts`), guess the move (once corners and X-squares are done: 8
  middlegame positions from tournament games. You pick a move
  and the reply you expect; then every move's value shows, with their best reply, what kind of mistake it was (an
  idea, judgment or reading; `src/server/trace.ts`), your move and the best one side by side (their moves, their best
  reply, your safe moves after it, open squares, late on the region; `src/core/compare.ts`; game reviews show it too)
  with a sentence on the difference that matters most (two of them from the books, checked on 400 real mistakes: the
  best move was where they wanted to play, after Rose; your move gave them a perfectly quiet reply, after Landau),
  what an edge move does to its edge, and "Play it out" to step through the line that shows a loss. Reading mistakes, and ideas that point at the move, come back as reviews. Your
  first tries give your middlegame level on the WOF scale), and
  endgames from tournament games at your ladder's depth (exact values, built by `scripts/practice/endgames.ts`; your
  first move's discs lost are read against what each band loses at that depth). The endgame ladder starts at one empty
  square and climbs one at a time; each new depth up to 5 opens with a counting lesson stepped through on a real
  position (follow only the discs that change; their best reply; from 4, one refuting reply rules a move out;
  `src/core/endgame.ts`, `src/web/train/Counting.tsx`). You pick the move, then count the discs you finish with after
  it (the score is under the board); then your line and the best one are counted out move by move, and from 4 empty
  squares you can play it to the end. An answer is right when the move is best and the count is right; 8 of your last
  10 right moves you up a square, fewer than half moves you down, then a summary that opens with a coach's note (what went well, the one thing to work on, what's next) above your path and the time trained today (pauses left out, "Keep going" rounds included). A first visit offers a quick check to skip the rules
  units, and every wrong move answer is explained in words. After "click every legal move", a click on any empty square
  says why it is or isn't a move and draws the line it flips (`src/core/vision.ts`); the answer's pattern is named (the
  other side's moves given, moves missed along diagonals), and while your last 10 answers show one it's named before
  each such question and in the coach's note, and the next ones are those richest in diagonal moves
  (`src/server/vision.ts`). About three days a week the session is a
  game day, once the Foundations are done: warm-up, a few reviews, then a coached game and its review. Practice comes from `data/practice/items.json` (generated
  from engine self-play: `npx tsx scripts/practice/selfplay.ts && npx tsx scripts/practice/build.ts`) and,
  if you have the books, the private book bank (`data/private/bank`, built by `scripts/books/`). Guess-the-move
  positions come from `data/practice/judgment.json`, built by `scripts/practice/judgment.ts` from the WTHOR study
  files below. Progress
  lives in `data/private/progress.db`. Lessons (`src/core/lessons.ts`) show a worked example, then tries
  from easy to harder; `scripts/lessons/find.ts` finds teaching positions and `scripts/lessons/facts.ts`
  prints what a lesson may say about one (flips, replies, frontier, corners, engine values); `scripts/lessons/checklist.ts`, `cx.ts`,
  `parity.ts` and `measures.ts` are the studies behind the lessons' claims (see `docs/plans/07-*` and `08-*`).
  The curriculum review (`docs/plans/09-*`) rests on studies of human tournament games: download the WTHOR
  files (`WTH_<year>.wtb`, `WTHOR.JOU` from ffothello.org) and the WOF ratings (`joueurs.txt` from
  worldothello.org) into `data/wthor/`, then run `scripts/lessons/humans.ts` (where players of each rating lose
  discs), `calibrate.ts` (bots, coach strengths and engine levels on the WOF scale), `ladder.ts` (skills in whole
  games), `midgame.ts` (middlegame skills), `label.ts` then `learnability.ts` (judgment learned from examples), and
  `choice.ts` (how a learner's level can be measured), `edgefam.ts` (edge-move families, and checks of the edge
  values). The edge values in `src/core/edge-values.ts` are exported by `learnability.ts` (see the file's note).
  The review (`docs/plans/10-*`) remeasures on every rated game: `rated.ts` values all their positions (sharded,
  restartable), then `scale.ts` fits the WOF scale per phase and checks it on individual players (`EXPORT=` writes
  `src/core/wof-scale.ts`), `phases.ts` (where the discs go; opening coverage), `drillpick.ts` (which edge
  decisions have a clear answer; `EXPORT=` writes the drill's key `src/core/edge-drill-key.ts`), `depth.ts` (level
  16 against a deeper search), and `coachcal.ts` with `coachwof.ts` (the coach bot on the WOF scale). Its
  challenges: `measure.ts` (how precisely moves give a rating: by phase, from whole games, balanced positions),
  `difficulty.ts` (is the guess-the-move pool as hard as each band's own positions?), `challenge.ts` (discs or
  expected score; countries), `holdout.ts` and `drillvalue.ts` (what following the edge drill is worth to players
  and to the rules).
- **Progress**: streak, days trained, exercises and minutes; your level and stage in each skill, with the
  middlegame's history as a chart (WOF with its 90% range, against the 2150 goal and the 1300 floor); minutes a day
  over the last 30 days; where your discs go by skill, your mistakes by kind against your band's typical mix, how often
  you name their best reply, quick-trial accuracy and each lens's progress; and what's unlocked: practice blocks,
  the Foundations and every lens (`src/server/stats.ts`, `src/web/ProgressView.tsx`).
- **Coached game**: a game against a bot that steers towards positions where the units you've practised
  decide the move. When you miss one it stops you before the move is played, gives a hint and lets you
  try again; the positions you missed come back as review cards. Once the Foundations are done, games are played as in a
  tournament by default: no hints and no training wheels, a 15-minute clock for your moves (it never stops you),
  and what you spotted and missed shown only at the end (a checkbox on the start screen turns hints back on). The bot's strength adapts to your
  results. After the game it explains your three biggest mistakes, with each one's kind (idea, judgment, reading),
  and tracks your average loss per move. "Review a game from FlipSight" takes a pasted game (its "Copy Moves")
  and reviews it the same way, without moving the bot.
  Once the legal-moves unit is done there are no dots on your legal moves: you find them, and a click on a square
  that isn't a move says why (a checkbox brings the dots back). With a training wheel on, a first click shows what the
  move gives and a second plays it, since a preview on hover would show which squares are moves.
  Training wheels: hover a move to see the replies it leaves and any corner it gives away. Each is on
  until you master the unit that teaches it (the threat check, mobility); checks they give away don't count.
  Strength trend: the engine's average discs lost per move in each coached game, with a 5-game average and
  one line comparing your last five games with the five before. It's on the Coached game tab, after
  each game, and in the day's summary; a table lists every game.
- `src/core`: Othello rules, transcript parsing, opening names (tested against the engine's perft counts),
  concepts, the curriculum and lessons.
- `src/server`: local API that runs Egaroucid (`/api/analyze`, `/api/analyze-line`) and the trainer
  (`/api/train/*`, `/api/coach/*`).
- `src/web`: the board (classic green/wood style), evaluation of every legal move,
  evaluation bar, move list with mistake annotations (?! ? ??), evaluation graph, play vs engine, training.

`npm test` runs the tests, `npm run typecheck` the type checker, and `npm run smoke` clicks through
a game against the engine in headless Chrome (with `npm run dev` running). `npm run build && npm run
smoke:train` clicks through a whole training session on a throwaway progress database, and `npm run
smoke:coach` plays a whole coached game the same way (`SESSION=1` plays it as a game day inside the
session).

## Licenses
The engine is [Egaroucid](https://github.com/Nyanyan/Egaroucid) (GPL-3.0-or-later), and so is this app.
`books/` and anything extracted from them (`data/private/`) are for personal use only. They're committed because this
repo is private, so it must stay private.
