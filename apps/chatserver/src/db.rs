//! Postgres: the pool, and the tables (migrated once per schema; additive only, so an older instance still running
//! beside a newer one keeps working).

use sqlx::postgres::{PgPool, PgPoolOptions};

pub async fn connect(url: &str) -> Result<PgPool, sqlx::Error> {
    // few connections per instance: a serverless deployment has many instances, and Neon's pooler fans them in
    PgPoolOptions::new().max_connections(5).acquire_timeout(std::time::Duration::from_secs(10)).connect(url).await
}

/// Is the database this pool reached the one named: asked of the database itself, before anything is migrated.
/// A preview deployment names the database made for it (config.rs `preview_database`); one that reached any
/// other (production's, or a branch copied from it, which keeps its name) does not start.
pub async fn must_be_named(db: &PgPool, want: &str) -> Result<(), String> {
    let (is,): (String,) = sqlx::query_as("select current_database()::text").fetch_one(db).await.map_err(|e| e.to_string())?;
    if is == want {
        Ok(())
    } else {
        // neither name is a secret, but only the expected one is said
        Err(format!("this preview reached a database that is not the one named for it ({want}); nothing was migrated or served (docs/shared-server.md)"))
    }
}

pub const SCHEMA: &str = concat!(r#"
create table if not exists users (
  id text primary key,
  email text not null unique,
  name text not null,
  color text not null,
  role text not null default 'member',
  created_at bigint not null
);
alter table users add column if not exists meeting_picture text;
-- An admin's last decision for an address controls its individual grant. Keep earlier requests for retries.
create table if not exists sign_in_decisions (
  id bigserial primary key,
  email text not null,
  approved boolean not null,
  actor text not null references users(id),
  request_id text not null,
  created_at bigint not null,
  unique(actor, request_id)
);
create index if not exists sign_in_decisions_latest on sign_in_decisions(email, id desc);
create table if not exists sessions (
  token_hash text primary key,
  user_id text not null references users(id) on delete cascade,
  kind text not null,
  created_at bigint not null,
  expires_at bigint not null
);
create table if not exists oauth_states (
  state_hash text primary key,
  created_at bigint not null,
  expires_at bigint not null
);
-- 2026-12-24: the place on the phone page a sign-in goes back to (phone.rs is_place)
alter table oauth_states add column if not exists to_place text;
create table if not exists meeting_consents (
  actor text not null references users(id) on delete cascade,
  request_id text not null,
  state_hash text not null unique,
  expires_at bigint not null,
  event jsonb,
  result text not null default 'pending',
  primary key(actor,request_id)
);
create index if not exists meeting_consents_expiry on meeting_consents(expires_at);
create table if not exists ws_tickets (
  ticket_hash text primary key,
  user_id text not null references users(id) on delete cascade,
  path text not null,
  expires_at bigint not null
);
-- 2026-12-15: the session (its hash, as sessions keeps it) a ticket was made with, so the socket it opens ends when
-- that session does
alter table ws_tickets add column if not exists session_hash text;
create table if not exists app_signins (
  state_hash text primary key,
  poll_hash text not null unique,
  code text not null,
  created_at bigint not null,
  expires_at bigint not null,
  used_at bigint,
  result_user_id text,
  result_error text,
  confirm_hash text,
  confirmed_at bigint
);
create table if not exists chat_channels (
  id text primary key,
  kind text not null,
  name text not null default '',
  topic text not null default '',
  purpose text not null default '',
  created_by text not null,
  created_at bigint not null,
  archived_at bigint,
  last_seq bigint not null default 0,
  last_post_at bigint not null,
  last_text text,
  direct_key text unique
);
create unique index if not exists chat_channels_open_name on chat_channels (name) where kind in ('open', 'private') and archived_at is null;
create table if not exists chat_members (
  channel_id text not null references chat_channels(id) on delete cascade,
  user_id text not null references users(id) on delete cascade,
  read_seq bigint not null default 0,
  notify text not null default 'all',
  starred boolean not null default false,
  joined_at bigint not null,
  primary key (channel_id, user_id)
);
create table if not exists chat_messages (
  id text primary key,
  channel_id text not null references chat_channels(id),
  seq bigint not null,
  author_id text not null,
  author_name text not null,
  author_color text,
  type text not null default 'text',
  text text not null,
  root text,
  created_at bigint not null,
  edited_at bigint,
  deleted_at bigint,
  reactions jsonb not null default '[]',
  mentions jsonb not null default '[]',
  request_id text,
  unique (channel_id, seq)
);
create unique index if not exists chat_messages_request on chat_messages (author_id, request_id) where request_id is not null;
create index if not exists chat_messages_root on chat_messages (root) where root is not null;
create table if not exists chat_online (
  conn_id text primary key,
  user_id text not null,
  seen_at bigint not null
);
-- 2026-11-25: files in messages, link previews, pins (new columns have defaults: an older instance still writes rows)
alter table chat_messages add column if not exists files jsonb not null default '[]';
alter table chat_messages add column if not exists previews jsonb;
alter table chat_messages add column if not exists pinned boolean not null default false;
create index if not exists chat_messages_pinned on chat_messages (channel_id) where pinned;
create index if not exists chat_messages_created on chat_messages (created_at desc);
-- 2026-12-15: when a message last changed in any way (edited, removed, reacted to, pinned, its previews read): what
-- a window that was cut off asks for when it comes back (`?since=<ms>`). Null on rows from before: their
-- created_at, edited_at and deleted_at stand in
alter table chat_messages add column if not exists updated_at bigint;
alter table chat_messages add column if not exists place jsonb;
-- 2026-12-24: who has been put in #general, or has left it: once is enough
create table if not exists chat_autojoin (
  user_id text not null references users(id) on delete cascade,
  channel_id text not null,
  primary key (user_id, channel_id)
);
create index if not exists chat_messages_updated on chat_messages (channel_id, updated_at) where updated_at is not null;
-- the bytes of an uploaded file live here (a function has no disk). Archived, never deleted
create table if not exists chat_files (
  id text primary key,
  name text not null,
  mime text not null,
  size bigint not null,
  sha256 text not null,
  uploaded_by text not null,
  created_at bigint not null,
  archived_at bigint,
  width integer,
  height integer,
  bytes bytea not null
);
create index if not exists chat_files_sha on chat_files (sha256, uploaded_by);
-- a file put on a grid names its grid (null: a ChatForm file); anyone signed in who can see the grid opens it
alter table chat_files add column if not exists board_id text;
-- which messages carry which file (who may open /files/:id)
create table if not exists chat_file_uses (
  file_id text not null,
  message_id text not null,
  channel_id text not null,
  primary key (file_id, message_id)
);
-- the width tiers of a picture, made on first ask, by the hash of its bytes (the same picture uploaded twice is scaled once)
create table if not exists chat_file_variants (
  sha256 text not null,
  w integer not null,
  mime text not null,
  width integer not null,
  height integer not null,
  natural_width integer not null,
  natural_height integer not null,
  alpha boolean not null,
  bytes bytea not null,
  primary key (sha256, w)
);
-- which grid the window behind each socket has open (whereabouts.rs). seen_at is the heartbeat of its instance
create table if not exists chat_where (
  conn_id text primary key,
  user_id text not null,
  board text not null,
  name text,
  seen_at bigint not null
);
-- A user has one WebRTC endpoint per section. Expiring presence is separate from saved notes.
create table if not exists section_presence (
  room text not null,
  user_id text not null references users(id) on delete cascade,
  client_id text not null,
  joined_at bigint not null,
  seen_at bigint not null,
  mic boolean not null,
  cam boolean not null,
  portal jsonb,
  primary key (room, user_id),
  unique (room, client_id)
);
create index if not exists section_presence_seen on section_presence(seen_at);
create table if not exists section_notes (
  id bigint generated always as identity primary key,
  room text not null,
  user_id text not null references users(id),
  request_id text not null,
  body text not null,
  created_at bigint not null,
  unique (room, user_id, request_id)
);
create index if not exists section_notes_room on section_notes(room, id desc);
create table if not exists grid_boards (
  id text primary key,
  name text not null,
  kind text not null default 'grid',
  folder text,
  parent text,
  theme text,
  epoch text not null,
  doc bytea not null,
  created_by text,
  request_id text,
  created_at bigint not null,
  updated_at bigint not null,
  archived_at bigint
);
-- Lock the Grid before its Huddles, in the same order as a live call.
-- restricted: only the people in grid_members (and admins) see the grid, however many of them are left
alter table grid_boards add column if not exists restricted boolean not null default false;
-- when someone first wrote to it (null: as the server made it)
alter table grid_boards add column if not exists written_at bigint;
create table if not exists grid_updates (
  seq bigserial primary key,
  board_id text not null,
  conn_id text not null,
  user_id text,
  data bytea not null,
  at bigint not null
);
create index if not exists grid_updates_board on grid_updates(board_id, seq);
-- Receipts outlive compaction of the grid's Yjs updates.
create table if not exists grid_council_requests (
  board_id text not null,
  user_id text not null,
  request_id text not null,
  fingerprint text not null,
  response jsonb not null,
  primary key(board_id, user_id, request_id)
);
create table if not exists grid_roles (
  board_id text not null,
  user_id text not null references users(id) on delete cascade,
  role text not null,
  set_by text,
  set_at bigint not null,
  primary key (board_id, user_id)
);
-- A live Grid huddle only. The last sender leaving clears the transcript, the last socket clears the row.
-- SDP, ICE candidates, camera and microphone media are never written to this table.
create table if not exists grid_huddles (
  board_id text not null,
  epoch text not null,
  portal text not null,
  peers jsonb not null,
  session_id text,
  started_at bigint,
  lines jsonb not null default '[]',
  primary key (board_id, epoch, portal)
);
alter table grid_huddles add column if not exists helpers jsonb not null default '[]';
create table if not exists grid_huddle_history (
  board_id text not null, epoch text not null, session_id text not null,
  saved_by text not null, review jsonb not null, saved_at bigint not null, requests text[] not null,
  primary key(board_id,epoch,session_id,saved_by)
);
create index if not exists grid_huddle_history_recent on grid_huddle_history(board_id,epoch,saved_at desc);
create table if not exists grid_online (
  conn_id text primary key,
  board_id text not null,
  user_id text not null,
  seen_at bigint not null
);
-- a grid with rows here is restricted: only these people (by the address they sign in with) and admins see it
create table if not exists grid_members (
  board_id text not null,
  email text not null,
  added_by text,
  added_at bigint not null,
  primary key (board_id, email)
);
-- a person's role on one grid by the address they sign in with, set when a grid is brought in (they may not have
-- signed in here yet): 'viewer' reads only. An admin's own setting for that person (grid_roles) comes first.
create table if not exists grid_email_roles (
  board_id text not null,
  email text not null,
  role text not null,
  primary key (board_id, email)
);
"#, include_str!("grid_history.sql"), include_str!("grid_media.sql"), include_str!("reach.sql"), include_str!("big_files.sql"));

pub async fn migrate(db: &PgPool) -> Result<(), sqlx::Error> {
    // two instances starting at once mustn't race on the same create
    let mut tx = db.begin().await?;
    sqlx::query("select pg_advisory_xact_lock(4420)").execute(&mut *tx).await?;
    // Even ALTER TABLE ... IF NOT EXISTS locks a live room. The receipt and its schema
    // commit together, so a failed migration can be retried and old builds can coexist.
    sqlx::query("create table if not exists chat_schema_migrations (digest text primary key)").execute(&mut *tx).await?;
    let receipt = sqlx::query("insert into chat_schema_migrations(digest) values ($1) on conflict do nothing")
        .bind(crate::util::hash_token(SCHEMA))
        .execute(&mut *tx)
        .await?;
    if receipt.rows_affected() == 1 {
        sqlx::raw_sql(SCHEMA).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(())
}
