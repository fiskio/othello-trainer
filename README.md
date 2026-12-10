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

Links open a game directly:
- `?moves=f5d6c3d3c4` loads a transcript (FlipSight / eOthello format), `&ply=3` jumps to a move.
- `?mode=play-black` or `?mode=play-white` starts a game against the engine (or use the
  **Analyse / Play vs engine** switch at the top right).

Keyboard: ← → step through moves, Home / End jump to the start / end.

## What's here
- **Train** (opens by default): today's 20-minute session. Warm-up board-vision drills, spaced-repetition
  review (on a fresh position for the same idea), the current curriculum unit (a lesson, then practice until you get 8 of the last 10 right, 9 for yes/no questions),
  guess the move (once corners and X-squares are done: 4 edge-shape questions, then 8 middlegame positions from tournament games, every move's
  value shown after you answer, with what an edge move does to its edge; your first tries give your middlegame
  level on the WOF scale), and
  exact endgames, then a summary with your path. A first visit offers a quick check to skip the rules
  units, and every wrong move answer is explained in words. About three days a week the session is a
  game day: warm-up, a few reviews, then a coached game and its review. Practice comes from `data/practice/items.json` (generated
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
- **Coached game**: a game against a bot that steers towards positions where the units you've practised
  decide the move. When you miss one it stops you before the move is played, gives a hint and lets you
  try again; the positions you missed come back as review cards. The bot's strength adapts to your
  results. After the game it explains your three biggest mistakes and tracks your average loss per move.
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
`books/` and anything extracted from them are for personal use only and are gitignored.
