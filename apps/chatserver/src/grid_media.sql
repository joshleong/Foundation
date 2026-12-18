-- Temporary imports have no /files route. An import moves only its own bytes to chat_files
-- in the same transaction that creates the Grid and its membership.
create table if not exists grid_import_media (
  admin_id text not null,
  board_id text not null,
  request_id text not null,
  file_id text not null,
  name text not null,
  mime text not null,
  sha256 text not null,
  width integer,
  height integer,
  bytes bytea not null,
  staged_at bigint not null,
  primary key (admin_id, board_id, request_id, file_id)
);
