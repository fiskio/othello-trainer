---
shaping: true
---

# Training on the phone: frame

2026-12-13 · Parent: [`../PLAN.md`](../PLAN.md) (§1: "Android, and maybe iPhone, later from the same codebase") ·
Shaping: [14-shaping](14-shaping.md)

## Source

> i want to explore the idea of having a mobile version of the app too, so that I can train from my android. I think a
> central server to keep track of progress and metadata, and mostly everythin run from the phone (it has a lot of
> processing power and the rare cases where an engine is involved i think could be plenty of compute available.

> in the future we might want to support a large number of users and I don't want the server to be the bottleneck,
> also if the server is mostly for bookkeeping and everything can run from the phone we remove the need for internet
> (except for syncing)

> i am not so worried about the many users yet, but I want to be able to train on the phone, I was just thinking that
> if we build it with multiuser in mind it might be better in the long run, also the book material is not copyrighted
> afaik

---

## Problem
- **Training happens only at the Mac.** The app is one Node process: it plans sessions, keeps progress in SQLite,
  runs Egaroucid as a native child process and serves an interface built for a wide screen (one `@media` rule).
- **A phone could only be a window onto that process.** It would need a signal and the Mac awake.
- **The engine work grows with every learner.** Each guess-the-move answer and each move of a coached game runs a
  search at level 12–16. A server that runs those for everyone is the part that wouldn't scale.

## Outcome
- I can do a full session on my Android phone, anywhere, with or without a signal.
- My progress is the same on the phone and the Mac: what I do on either shows on the other after a sync.
- The server only keeps records and serves files, so adding learners later costs it little and needs no redesign.

## Not now
- Other learners: sign-up, password resets, a Play Store listing, an iPhone version, a privacy policy.
- Clearing the content for other learners. Positions are facts and our lessons are in our own words, but Rose's and
  Landau's books are given away free rather than out of copyright; worth a check before anyone else uses the app.
