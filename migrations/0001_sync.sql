-- The sync store (docs/plans/14-slices.md, V6): each learner's rows, as their devices send them.
-- A learner is known by the Access login's email; everything else refers to the opaque id.
create table learners (
  id text primary key,
  email text not null unique,
  joined text not null
);

-- One row per version of a record's row: its table, its key in that table, and its columns as JSON. The same
-- version sent twice (a retry, or two copies of a record) is kept once, by its hash.
create table rows (
  seq integer primary key autoincrement,
  learner text not null references learners (id),
  device text not null,
  tbl text not null,
  key text not null,
  data text not null,
  hash text not null,
  at text not null,
  unique (learner, hash)
);
create index rows_by_learner on rows (learner, seq);
