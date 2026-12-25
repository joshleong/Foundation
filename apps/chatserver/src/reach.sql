-- 2026-12-24: reaching someone who isn't looking (reach.rs)
-- what a person chose, and when their email is next looked at (null: nothing to look at). One look at a time:
-- mail_lease is until when the instance looking has it
create table if not exists reach_people (
  user_id text primary key references users(id) on delete cascade,
  prefs jsonb not null default '{}',
  updated_at bigint not null default 0,
  mail_check bigint,
  mail_lease bigint not null default 0,
  -- when they last pressed "Try it": a device woken in the next minute with nothing waiting says so
  tried_at bigint not null default 0
);
create index if not exists reach_people_check on reach_people(mail_check) where mail_check is not null;
-- a device belongs to the session it was added from, and goes with it
create table if not exists reach_devices (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  session text not null references sessions(token_hash) on delete cascade,
  address text not null unique,
  label text not null,
  created_at bigint not null,
  told_at bigint
);
create index if not exists reach_devices_user on reach_devices(user_id);
-- one message and one person it concerns
create table if not exists reach_queue (
  message_id text not null,
  user_id text not null,
  channel_id text not null,
  seq bigint not null,
  why text not null,
  created_at bigint not null,
  push_at bigint,
  pushed_at bigint,
  mail_at bigint,
  mail_id text,
  read_at bigint,
  primary key (message_id, user_id)
);
alter table reach_queue add column if not exists push_tries integer not null default 0;
create index if not exists reach_queue_push on reach_queue(push_at) where pushed_at is null and read_at is null;
create index if not exists reach_queue_unread on reach_queue(user_id, channel_id) where read_at is null;
create index if not exists reach_queue_user on reach_queue(user_id, created_at);
-- an email handed to the mail service with when to send it, so that it goes even if nothing of this server is running
-- then. Its id is what it is sent with once (Idempotency-Key); provider_id is the service's own, to cancel it by
create table if not exists reach_mails (
  id text primary key,
  user_id text not null,
  huddle boolean not null,
  messages jsonb not null,
  words boolean not null,
  -- a message in it was edited: what it says is no longer what was said
  stale boolean not null default false,
  created_at bigint not null,
  send_at bigint not null,
  tries integer not null default 0,
  provider_id text,
  cancelled_at bigint,
  failed_at bigint
);
create index if not exists reach_mails_user on reach_mails(user_id, send_at);
-- a colleague asked into a huddle by their address, before they have ever signed in
create table if not exists reach_asked (
  user_id text not null,
  request_id text not null,
  email text not null,
  board text not null,
  object text not null,
  at bigint not null,
  sent_at bigint,
  primary key (user_id, request_id)
);
-- the server's own two keys, made once (README: Reaching people)
create table if not exists reach_server (
  key text primary key,
  value text not null
);
