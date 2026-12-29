-- 2026-12-28: a file over one request's size arrives in parts (big_files.rs). An upload becomes a file only when it
-- is finished: chat_files then holds its row (with no bytes of its own) under the upload's id, and its bytes stay
-- here. An upload nobody finished within a day was never a file, and is cleared.
create table if not exists chat_file_uploads (
  id text primary key,
  uploaded_by text not null,
  request_id text not null,
  board_id text,
  name text not null,
  mime text not null,
  size bigint not null,
  created_at bigint not null,
  -- the file it became (another's id when the same person had already put the same bytes in the same place)
  file_id text,
  unique (uploaded_by, request_id)
);
create table if not exists chat_file_parts (
  file_id text not null,
  n integer not null,
  bytes bytea not null,
  primary key (file_id, n)
);
-- kept uncompressed, so a player's small range is cut out of a part without reading all of it
alter table chat_file_parts alter column bytes set storage external;
