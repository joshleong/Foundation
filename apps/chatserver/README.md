# ChatForm's server, in Rust, on Vercel

Josh, 2026-11-21: *"Host it on vercel for now. build a rust based server there."* This is ChatForm's server until it
moves to HyperForm: accounts, channels, direct messages, messages and threads, files in messages, link previews,
reactions, pins, read marks, search, the mentions list, who is on which grid, and the live socket, on Postgres. Its
routes and JSON are the Node server's (`apps/server/src/chat.ts`), so ChatForm's client can talk to either. Shared Grids, live Huddles, posted Council seats and explicitly saved reviews run here. Media goes between devices. The desktop runs the local model. Bridges and Slack import stay on Foundation's own server.

## Joining a Foundation meeting

The desktop app uses the signed-in ChatForm account to host a link. `GET /api/meet` returns the current account's ID and display name. A guest opens `/meet/{host}/{room}` and signs in to this ChatForm. Only an authenticated socket listening for that room receives its targeted `meet` events. The server supplies the sender's account ID. A knock includes the verified email and name. A room address grants no grid or media access.

The host presses Admit to negotiate a WebRTC data channel. The two browsers exchange offers, answers and ICE candidates through transient notifications. No ChatForm messages or database rows store them. The guest leaves the chat socket after connection. The data channel carries live huddle signals, typed notes and agent speech. Cameras and microphones use the room's direct mesh. No grid files, old lines or recording endpoints go to the guest. Leaving the host closes the guest connection.

Run `node apps/chatserver/tests/meeting.mjs` from the repository root with disposable loopback servers. Run ChatForm on 26555 with dev login, the @normal.dev allowlist and http://localhost:1437 allowed in CORS. Run Foundation with its client on 1437, dev login and `FOUNDATION_TEST_CHAT_ORIGIN=http://localhost:26555`. This override is for loopback with development login only.

## Keeping a Huddle live during releases

Desktop releases continue on every push to `main`. For this repository’s production ChatForm project, `ignore-build.mjs` checks the entire diff from [the previous successful deployment](https://vercel.com/docs/environment-variables/system-environment-variables#vercel_git_previous_sha). When the only changes are desktop files, local review or voice scripts, docs or server tests, the [Vercel ignore command](https://vercel.com/docs/project-configuration/vercel-json#ignorecommand) returns zero to keep the live server. Server code, settings in Git, unknown paths, unavailable history and a repeat deploy of the same commit all build. Previews keep their existing database guard. Test with `node --test apps/chatserver/tests/ignore-build.test.mjs` from the repository root.

A new Vercel worker waits up to two seconds for its Postgres listener before publishing a Huddle seat or replacing the previous socket. The client can retry a 1013 close. The worker checks access again after waiting. Local servers keep their single-process fallback. The first worker for each version of the SQL schema records its digest in `chat_schema_migrations` in the same transaction as the schema changes. Later workers skip the table changes. See the [startup checks](../../docs/evidence/2026-12-16_huddle-startup/).

## What it is

```
browsers / the Foundation app ──▶ https://<project>.vercel.app   (vercel.json: every path → api/chatform.rs)
                                        │  one axum app on Vercel's Rust runtime (beta), Fluid compute
                                        ├─ HTTP: /auth/*, /api/chat/*, /api/files, /files/:id, /api/whereabouts, /api/me, /api/ws-ticket, /api/health
                                        ├─ socket: /chat (Vercel WebSockets, beta)
                                        ▼
                                  Postgres (Neon, from the Vercel Marketplace)
                                        ├─ LISTEN/NOTIFY: an event written on one instance reaches every instance's sockets
                                        └─ uploaded files' bytes too (a function has no disk)
```

- **Grids** (2026-12-14): the same server keeps and syncs grids, so the app can use it as its Foundation server
  for shared work. Routes, the socket, the rules it keeps, where to plug in and what it leaves out are in
  [`docs/shared-grids.md`](../../docs/shared-grids.md). Code: `src/grids.rs`; tests: `tests/grids.rs`,
  `tests/grids.mjs`. See [Grid meetings](../../docs/grid-meetings.md) for the shared Huddle flow.
- **A socket lives on one instance and closes at the function's time limit** (300 s on Hobby; up to 800 s on Pro,
  set by `maxDuration`). ChatForm's client reconnects and catches up, as after any drop.
- **Live across instances** goes through Postgres `LISTEN/NOTIFY` on a direct connection (`DATABASE_URL_UNPOOLED`;
  Neon's pooled address can't hold a LISTEN). No Redis or other service.
- **Accounts**: Google, with the company's own OAuth client; who may join is `CHATFORM_ALLOWLIST`. Sessions are random
  tokens stored only as SHA-256 hashes, in an HttpOnly cookie for a browser or as a bearer for an app, never in a URL
  (a socket from another origin takes a one-time 30-second ticket). A write or socket signed in by the cookie must come
  from an allowed origin.

## Deploy it (what a person does)

I can't sign in to Vercel, Google or Neon for you; these are the steps, about fifteen minutes.

1. **Vercel project.** <https://vercel.com/new> → import `joshleong/Foundation` → **Root Directory** `apps/chatserver`
   → Framework Preset *Other*. (Or, from a terminal in `apps/chatserver`: `npx vercel login`, then `npx vercel link`.)
2. **Postgres.** In the project: *Storage* → *Create Database* → **Neon** (free plan is plenty) → connect it to the
   project. That sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`. If it was connected with a prefix (the store's
   *Projects* tab shows it, e.g. `NEON_CHAT`, giving `NEON_CHAT_DATABASE_URL`), set `CHATFORM_DATABASE_PREFIX` to that
   prefix: the values are secret, so they can't be copied to the plain names.
3. **Google sign-in.** Google Cloud console, in the company's Workspace: *OAuth consent screen* → **Internal**;
   *Credentials* → *OAuth client ID* → **Web application**, authorized redirect URI
   `https://<project>.vercel.app/auth/google/callback`. A second Workspace (formindustries.co and normallab.co are two)
   can't use an Internal client: make it **External** and let the allowlist be the fence.
4. **Settings** (*Project → Settings → Environment Variables*):

   | Name | Value |
   |---|---|
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from step 3 |
   | `CHATFORM_ALLOWLIST` | `@formindustries.co,@normallab.co` |
   | `CHATFORM_ADMIN_EMAILS` | the admins' addresses, comma-separated |
   | `CHATFORM_PUBLIC_URL` | `https://<project>.vercel.app` (or your own domain); defaults to the production URL Vercel gives |
   | `CHATFORM_CORS_ORIGINS` | `http://localhost:31440` (the Foundation app's window), plus any page that calls it. Without it the app says it can't reach the server |
   | `CHATFORM_TRUSTED_CLIENT_IDS` | optional: the Google client id(s) of Foundation's own sign-in, comma-separated, so being signed in to Foundation signs ChatForm in (see *The sign-in exchange*) |
   | `CHATFORM_PREVIEWS` | optional: `0` turns link previews off |
   | `RESEND_API_KEY`, `REACH_MAIL_FROM` | optional, both or neither: the emails (see *Reaching people*). A Resend key with **full access** and an address on a domain verified there |

5. **Deploy** using a server change on `main` or *Redeploy* on the active server build for environment changes. Open `https://<project>.vercel.app/api/health`: `"database": true`
   and `"listening": true` mean it's up. Then `https://<project>.vercel.app` → *Sign in with Google*.

6. **Point the app at it.** In Foundation: *Settings → General → ChatForm's server* → the address → **Use**. The window
   reloads; open ChatForm and press *Sign in with Google*. The app shows a code, Google opens in the browser, and the
   server's page shows the same code and asks *This is me*. (A build can name the server for everyone with
   `VITE_CHATFORM_SERVER`.)

## Approve a Google account

Sign in to the shared server as an admin and choose **Manage sign-in access** on its home page
(`/admin/access`). Enter one email address and choose **Approve**. Google must verify that exact address
when the person signs in. New accounts join as members. They can edit open grids and participate in
open channels. Restricted grids, private conversations and staff meetings keep their own access checks.
No invitation is sent. Choose **Revoke** and confirm to end the account's sessions across devices.

Domain rules and configured accounts stay in `CHATFORM_ALLOWLIST`. Configure admins with
`CHATFORM_ADMIN_EMAILS` and include their address or domain in `CHATFORM_ALLOWLIST` too. A member added
to the admin list becomes an admin on their next sign-in. Individual approval never grants an admin role
or enables local email-only login.

An admin session can read `GET /api/admin/access` for the list of individually approved addresses
(`{"emails":[...]}`). `POST /api/admin/access` accepts `{"action":"approve","email":"guest@example.org","request_id":"..."}`
or `"action":"revoke"` with `"confirm":true`. Reuse a request ID only to retry the same decision.
Postgres retains the decision, admin ID and timestamp. These changes take effect without redeploying.

Run `cargo test --test flow only_an_admin_grants` with a disposable Postgres server as below. To exercise
the page, start a local server on an empty test database with `CHATFORM_DEV_LOGIN=1`,
`CHATFORM_PORT=26556`, `CHATFORM_PUBLIC_URL=http://127.0.0.1:26556`, `CHATFORM_ALLOWLIST=@formindustries.co`
and `CHATFORM_ADMIN_EMAILS=boss@formindustries.co`. Run `node tests/access-browser.mjs` in this directory.

## An app signs in

As Foundation's own desktop sign-in does, like a device (`src/app_signin.rs`):

- `POST /auth/app/begin` → `{ url, poll, code, expiresIn }`: Google's address for the system browser, a secret only the
  app holds, and a code of eight the app shows. Nobody is signed in by beginning.
- Google returns to `/auth/google/callback`. The person is checked as any sign-in is, then lands on this server's own
  page (no script, never framed): *an app is asking to sign in as you, this is its code*, **This is me** / **Not me**.
- `POST /auth/app/poll` (the secret as `Authorization: Bearer`) → `pending` until the press; after *This is me*,
  `{ status: "ok", user, session }` once. The app keeps `session` as its bearer. *Not me*, a refusal or five minutes end it.

`GET /auth/config` says `app` (an app can sign in), `exchange` (the sign-in exchange below is set up) and `features`
(what of ChatForm this server has: `channels`, `direct`, `threads`, `reactions`, `search`, `files`, `pins`,
`previews`, `mentions`, `where`, `reach`); the app leaves the rest out.

## The sign-in exchange

So Foundation's own Google sign-in signs ChatForm in without a second round (`src/exchange.rs`):

- `POST /auth/exchange` with `{ "id_token": "<Google's ID token>" }` → `{ user, session }`; `session` is a bearer,
  exactly as the app sign-in's poll gives one.
- The token is checked as Google's word: its RS256 signature against Google's published keys (kept an hour), `iss`
  is accounts.google.com, `exp` hasn't passed, `aud` is this server's `GOOGLE_CLIENT_ID` or one of
  `CHATFORM_TRUSTED_CLIENT_IDS`, `email_verified` is true; then the allowlist and admin list, as any sign-in.
  Anything else is 401 with a sentence. About ten tries a minute per address (429 after). The token is never logged
  or kept. With no client id to trust the route answers 503 and `exchange` is false.
- The keys' address is Google's own, always, on Vercel; only a local run with dev login and
  `CHATFORM_GOOGLE_STANDIN` reads them from the stand-in (`<stand-in>/certs`).

## Files in messages

As the Node server's (`src/files.rs`):

- `POST /api/files?board=chat&name=<name>`, the raw bytes as the body and their type as `Content-Type` →
  `{ file: { id, name, mime, size, sha256, width, height, uploaded_by, created_at, url: "/files/<id>", … } }`.
  `width`/`height` are there for pictures (a sideways phone photo is turned), so a message can hold their place.
- A message is posted with `files: [ids]` (at most 12; words are optional when there is a file) and carries
  `files: [{ id, name, mime, size, w?, h? }]`.
- `GET /files/<id>` serves the bytes to whoever is signed in and may see them (a bearer or the cookie, as every
  route): `Cache-Control: private`, an ETag (304 when it matches), ranges for video, nosniff and a CSP sandbox. Only a
  fixed list of passive types (pictures, GIFs, video, audio, PDF, plain text, models) is shown in place; anything
  else is a download of opaque bytes.
- `?w=64|256|512|1024|2048` gives a JPEG, PNG or WebP scaled down to that width tier (JPEG, or PNG with alpha),
  made on first ask and kept in Postgres, with the Node server's `x-image-*` headers. A picture no wider than the
  tier, a GIF, or a picture over 64 megapixels (refused before decoding) is served as it is.
- **Kept in Postgres.** Vercel refuses a request over 4.5 MB, and an answer over it, so one request carries at most
  4 MB and a bigger file, up to 256 MB, goes both ways in parts (`src/big_files.rs`):
  `POST /api/files/parts { board, name, mime, size, request_id }` → `{ upload: { id, part, have } }`, then
  `PUT /api/files/parts/<id>/<n>` for each, then `POST /api/files/parts/<id>/finish` → `{ file }`. The same `request_id`
  again resumes. An upload is no file until it is finished; one left unfinished for a day is cleared. `GET /files/<id>`
  of such a file answers a range with at most one part, and without a range 416 and its size. `fileParts` in
  `/api/capabilities` and `/auth/config` says a server does this.
- **Room.** Where Neon says how big the database may grow (`neon.max_cluster_size`), a file that would leave under
  48 MB is refused in words (507), so uploads can't stop grids and messages being saved.
- **Who may open one**: its uploader, and anyone who can read a message, not removed, that carries it. Nobody else,
  admins included. **Archived, never deleted**: no route removes a file, and removing a message keeps its row and
  its files.

## Link previews

When a message is posted or its words change, its first three web links are read in the background for their social
tags (Open Graph, Twitter Card, the page's title and description) and kept on the message as `previews:
[{ url, title?, description?, image?, site }]`; a `message-changed` carries them to its readers. A link straight to a
picture or GIF (by its content type) becomes `{ url, image, site }`. The fetcher (`src/preview.rs`) never reaches a
private, loopback, link-local, CGNAT, multicast or metadata address: http and https only, ports 80 and 443 only,
the name resolved first and every address checked, the connection pinned to what was checked, redirects followed by
hand (three at most, each checked the same way), five seconds, 512 KB, no cookies, and a User-Agent that says only
`ChatForm link preview`.

## Pins and mentions

- `POST /api/chat/messages/<id>/pin` with `{ on }` (a member of the channel) → `{ message }`; the message's `pinned`
  and the channel's `pinned: [ids]` say so, and the channel gets a line, *Ada pinned a message.*
- `GET /api/chat/mentions?limit=<n≤100>&before=<ms>` → `{ mentions: [{ message, channel: { id, name, kind } }] }`,
  newest first: what others said that names this person where they can see it, `@channel` and `@here` where they are
  a member, and everything said to them in a direct message or group.

## Who is where

People on different computers each run their own Foundation server, so this is where they see each other
(`src/whereabouts.rs`):

- A window says which grid it has open on the chat socket: `{ t: "where", board: <id> | null, name: <the grid's
  title> | null }`, again whenever that changes (and after every reconnect: it is kept per socket).
- Everyone signed in gets `{ t: "where", rev, boards: { <id>: { people: [{ id, name, color }], agents: [], name? } } }`
  when the list changes (gathered for 400 ms), and `GET /api/whereabouts` → `{ boards }` says the same. A person is
  on a grid once however many windows, named and coloured by their account.
- A socket's row has a heartbeat from its instance (every 20 s) and stops counting after 60 s, so a dead instance's
  people fade within about a minute.

## Reaching people

Someone who isn't looking is told on the devices they turned on, then by email (`src/reach.rs`; the rules and the words
are `src/reach_rules.rs`, held to the Node server's by `tests/reach.json`). The routes and JSON are the Node server's
(`apps/server/src/reach.ts`), except that no route sets the mail key: here it is the environment's.

- **What tells.** A mention, a direct message, `@channel` in a channel they are in, and a huddle they are asked into (a
  message whose `place` is a huddle on a grid). With a window open they have 45 seconds first; a huddle tells at once.
  Reading stops all of it, and so does muting the conversation. Quiet hours and a pause hold the devices, not the
  email. `@channel` is never emailed.
- **Named in #general** before they ever opened ChatForm, someone is put in it first, so the mention is unread when they
  do (`seat_named`): only an address that may sign in. Everyone is put in #general once (`chat_autojoin`), so leaving
  it lasts.
- **A device** is added by its person's own press, belongs to the session it was added from and goes with it: signing
  out, a session's 30 days or lost access take it off. Only the four browser makers' push services are ever called
  (`push_address_ok`). A push carries no words: the device's service worker asks `/api/chat/reach/waiting`, whose
  `trying` is true for a minute after its person pressed *Try it*.
- **An email** goes for a huddle at once, and for a mention or a direct message still unread after ten minutes: one for
  all of it, at most one an hour. It is handed to Resend when the message is posted, with `scheduled_at`, and
  cancelled when they read it or it is removed, so nothing of this server needs to be running when it goes. A **key that
  may only send can't cancel**: then what is scheduled goes out even though it was read, and the log says so.
  Without the key and the address `mail.state` is `needs-setup` and nothing is emailed; devices are still told.
- **When it runs.** There is no timer: one would keep the database awake. The list is worked after every write to
  ChatForm (`after_writes`; on Vercel the request's instance is kept until that is done, 150 seconds at most) and every
  20 seconds by any instance that holds a socket. Rows are claimed as they are taken, so two instances never tell the
  same thing twice. What this leaves: a push held by quiet hours or a pause goes at the first of either after they
  end, so on a morning when nobody has ChatForm open it waits for the first person who does.
- **The server's two keys** are made on first use and kept in `reach_server`: the VAPID key that signs the wake-ups, and
  the secret in the emails' way out. They are not sealed under an environment secret. Whoever can read that table can
  already read every message; with the VAPID key they could only wake devices, without words, and with the other turn
  someone's emails off. A sealing secret that was changed or lost would silently end every device's subscription.
- Test it with `cargo test --test reach` (a stand-in push and mail service on loopback) and, from the repository root,
  `node --test apps/chatserver/tests/reach-mail.test.mjs`. `FOUNDATION_TEST_REACH_URL` names such a stand-in for a
  local run: loopback only, and only with dev login.

## On a phone

`/m` is ChatForm for a phone's browser, to put on its Home Screen (`src/phone.rs`, `src/phone/`): conversations,
threads, reactions, mentions, pictures and files, a new direct message, and what reaches this phone. Links in notes and
emails open `/m/c/<channel>/<seq>`; signed out, signing in with Google comes back to it (`to`, which can only name one of
this page's own places). On a computer it offers *Open in Foundation* (`foundation://chat/<channel>/<seq>`).

- The page is the same for everyone and holds nothing: it asks `/api/chat` with the browser's own session. Message
  text is built as text nodes and checked addresses, under a CSP that allows only this server. So a link's preview
  shows its words, not its picture, which would tell another server who is reading.
- Hidden, it hangs up its socket, so its person counts as away and their devices are told at once. Shown again, it
  catches up. A message is marked read after half a second in view, by someone looking.
- A photo over 2048 px or 4 MB is made smaller on the phone before it is sent, which also leaves out where it was
  taken. A smaller one goes as it is, with whatever the camera wrote in it.
- Opened from a note or an email, a message has the list under it, so the phone's own Back leads there.
- Two additions to the Node server's routes: `messages?seq=<n>` (the one message a link names, a reply too) and `root` on
  a read mark (a thread read by itself; what else is new in the channel stays new).
- Test it with `node --test apps/chatserver/tests/phone.test.mjs` and, against a local server, `tests/phone-browser.mjs`
  (its first lines say how).

## Run it here

```sh
docker run -d --name chatform-pg -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=chatform -p 127.0.0.1:15432:5432 postgres:17-alpine
DATABASE_URL=postgres://postgres@127.0.0.1:15432/chatform CHATFORM_DEV_LOGIN=1 CHATFORM_ALLOWLIST=@formindustries.co cargo run
cargo test          # unit tests, and the end-to-end ones against that Postgres (they skip without one)
```

Three of the end-to-end tests need no Postgres and always run: the preview fetcher against a stand-in site, the
exchange's refusals against a stand-in Google's keys, and that every route is there and answers only the signed in.

Dev login (`POST /auth/dev`, email alone) answers only with `CHATFORM_DEV_LOGIN=1`, only from this computer, and never
on Vercel.

## Not built yet

- Joining a huddle in a phone's browser: `/grid/huddle/<board>/<huddle>` only opens the desktop app.
- Starring and notify settings, channel topics after creation, archiving, exporting a channel, the threads list,
  agents (and their mentions), huddles, portals and bridges, the Slack import: Foundation's own server only.
- Files: nothing over 256 MB; a phone page, and a grid brought in from another server, still take 4 MB a file; object
  storage would be a better home for much video than Postgres; no text is read out of
  documents for search; CAD summaries and grid files stay on Foundation's own server. Width tiers are made on the
  function itself, and a very large picture's first tier takes a moment and memory.
- Link previews are read in a task that outlives the request. Vercel may pause an instance once it has answered and
  holds no socket, and then a card arrives late or not at all; nothing retries it.
- Who is where shows people only (agents work on Foundation's own server), and every signed-in person sees every
  grid that a window names: there is no per-grid membership here.
- The 2026-11-25 additions (files, previews, pins, mentions, the exchange, who is where) were written with their
  end-to-end tests, but on the day only the unit tests and the three tests that need no Postgres were run: Docker
  would not start on the build machine. Run the whole of the suite against a Postgres before relying on them, and
  none of it has run on Vercel or against Google's real keys.
- The app sign-in is tested against a stand-in Google (`tests/flow.rs`; a local run with dev login can name one
  with `CHATFORM_GOOGLE_STANDIN`, which Vercel never reads).
- While the app's ChatForm is here, its Agents, Inbox and Huddles tabs are hidden.
