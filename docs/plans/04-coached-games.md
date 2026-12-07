# Plan: coached games

2026-12-07 · Parent: [`../PLAN.md`](../PLAN.md) · Follows the curriculum reorder ([`03`](03-curriculum-s1-s2.md)).

## Why
Drills show you can answer a question when you know which idea it's about. Games show whether you use the
idea unprompted. Until now nothing connected the two. The user's idea: once a concept has been taught
and practised, a bot steers real games into positions where it matters, checks whether you use it, and
if not, gives a hint and lets you redo the move.

## Shape
- **When a unit counts as active**: it has a game check, and it is mastered or done, or it is the
  current unit with its lesson read and at least 4 first tries. (Flips, passing and legal moves have no
  check: the game enforces the rules.)
- **Game checks** (`src/core/coach.ts`): for each unit, a test on the position before your move, using the
  engine's value of every move (level 12; exact with ≤14 empties). A check *applies* only when the
  concept clearly decides: some moves follow it and are within 2 discs of best, and some break it and are
  5–6 discs worse (4 in exact endgames). Your move is then a **hit** (it follows the idea), a **miss** (it
  breaks it), or neither. When several checks apply, misses come first, in order of specificity
  (wipeouts, corners, forced corners, X- and C-squares, the threat check, regions, quiet moves, mobility,
  evaporation, the opening).
- **On a miss**: the move isn't played. The coach names the idea and gives a hint, without the answer.
  You can try again, play your move anyway, or ask to be shown. A second miss shows the answer and why.
- **The bot** (`src/server/coach.ts`): plays like a weaker player (a softmax over level-8 move values),
  and every few moves it sets up a test. It picks an active unit (the current one 3× as often, and units
  you've been missing in games more often), then looks among its own moves for one that leaves you a
  position where that unit's check applies. Corner set-ups may cost it up to 24 discs, the others 10;
  at most 5 set-ups per game and at least 2 of its own moves apart.
- **Strength adapts**: five steps. Win by more than 10 → one step up; lose by more than 20 → one down.
- **What's recorded**: every check result (first try only), every finished game, and each miss as a
  review card (the position, the good moves, the explanation), due at once. Game cards don't count
  towards unit mastery. The path shows each active unit's record in games.
- **Where**: a "Coached game" tab. The training summary suggests a game when you've played fewer than 3
  this week. An unfinished game survives a reload.

## Not yet
- Reopening a mastered unit when it keeps slipping in games (the record is there to decide it).
- Checks for stable discs, frontier, poison discs, opening principles and counting: no clear
  single-move test yet.
- Stage gates that use the game record (no corner give-aways in 10 games).

## Status (2026-12-07): built
- `src/core/coach.ts` (13 checks), `src/server/coach.ts` (bot, judging, review cards, strength), routes
  under `/api/coach/`, the "Coached game" tab (`src/web/coach/CoachView.tsx`), and a suggestion on the
  training summary.
- Checked against a deeper search: on 400 self-play positions, every check was run at level 12 and each
  flagged move re-rated at level 18. 16 of about 3,100 were less than 3 discs worse than the recommended
  move there, mostly mobility and perfectly quiet moves; their threshold went from 5 to 6 discs. Judging
  every check takes 3 ms on average (181 ms at most, the forced-corner search).
- Avoid-type ideas (X- and C-squares, the threat check, evaporation, wipeouts) count a hit only when the
  trap was tempting: a third or more of your moves fall into it (or you have four or fewer), or for
  evaporation, the bad move is the greediest. Otherwise keeping off it says nothing.
- Tests: 14 (checks on lesson positions with their engine values; set-ups, review cards, activation,
  strength). `npm run smoke:coach` plays a whole game with random moves in headless Chrome.
