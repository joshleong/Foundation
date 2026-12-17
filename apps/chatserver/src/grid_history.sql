-- Independent of grid_updates. Folding the live sync log must not discard a scrub point.
-- A revision is one committed edit, including any corrections by the server.
create table if not exists grid_history (
  board_id text not null,
  epoch text not null,
  revision bigint not null,
  at bigint not null,
  checkpoint bytea,
  delta bytea,
  user_id text,
  imported boolean not null default false,
  marks jsonb not null default '[]',
  primary key (board_id, epoch, revision),
  check ((revision=0 and checkpoint is not null and delta is null) or (revision>0 and delta is not null))
);
create index if not exists grid_history_time on grid_history(board_id, epoch, at, revision);
create index if not exists grid_history_seek on grid_history(board_id, epoch, at desc, revision desc) where checkpoint is not null;
