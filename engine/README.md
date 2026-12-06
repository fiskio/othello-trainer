# Engine

[Egaroucid](https://github.com/Nyanyan/Egaroucid) 7.8.x (GPL-3.0-or-later), run as a child process by the local server.

Build: `engine/build.sh` (clones into `engine/egaroucid/`, which is gitignored).

The binary must run with `engine/egaroucid/bin` as its working directory, because it loads
`resources/eval.egev2`, `resources/book.egbk3` and the hash tables by relative path.

## Measured on Apple M4 (10 threads)
| Task | Time |
|---|---|
| All 14 legal moves, depth 21 (`hint 64`, no book) | 2.8 s |
| `advise` (all moves + move features), depth 21 | 2.7 s |
| Perfect endgame, best 3 moves, 20 / 22 / 24 empties | 1.0 / 1.3 / 3.1 s |
| Search speed | ~55M nodes/s midgame, ~250M nodes/s endgame |

## Commands we use
- `setboard <64 chars><side>`: `X`/`B` black, `O`/`W` white, `-` empty, then the side to move.
- `advise`: one JSON line with every legal move's value plus features (`is_flip_inside`,
  `is_offer_corner`, `is_x`, `is_c`, `next_op_n_legal`, `n_increased_stable_discs`, ...).
- `hint <n>`: table of the best `n` moves (level, depth@probability, move, score, ...).
- `level <n>`: search level 1–60 (see `-linfo`).
- `version`: used as an end-of-output marker after every command.
- `-perft <depth> 1`: reference perft counts for testing our rules code.

Named openings: `bin/resources/openings/english/openings.txt` (board pattern, `0` black,
`1` white, `.` empty, row-major from a1, followed by the name).
