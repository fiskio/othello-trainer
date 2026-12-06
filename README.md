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

## What's here (Phase 0)
- `src/core`: Othello rules, transcript parsing, opening names (tested against the engine's perft counts).
- `src/server`: local API that runs Egaroucid (`/api/analyze`, `/api/analyze-line`).
- `src/web`: the board (classic green/wood style), evaluation of every legal move,
  evaluation bar, move list with mistake annotations (?! ? ??), evaluation graph, play vs engine.

`npm test` runs the tests, `npm run typecheck` the type checker, and `npm run smoke` clicks through
a game against the engine in headless Chrome (with `npm run dev` running).

## Licenses
The engine is [Egaroucid](https://github.com/Nyanyan/Egaroucid) (GPL-3.0-or-later), and so is this app.
`books/` and anything extracted from them are for personal use only and are gitignored.
