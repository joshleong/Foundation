# The shared Foundation server: architecture, what it has, and how it goes live

`apps/chatserver` began as ChatForm's server on Vercel and now also shares grids (`docs/shared-grids.md`). This is
the architecture of the team's deployed Vercel server and a plan for other hosts. See the
[server guide](../apps/chatserver/README.md) for its sign-in settings and the individual approvals in review.

**Shared Grid sync (2026-12-17, #404).** Shared Grid history, offline reconciliation and imports with history
and media are described below. The deployment notes do not establish that a running server has them.

## 1. Shape: one portable core, thin provider adapters

**The core** is the `chatserver` library crate: an axum `Router` (`lib.rs` `app`), its state (`state`), and
Postgres through sqlx. It knows nothing of where it runs. Everything it keeps is in Postgres, including file
bytes, because a function has no disk. Instances find each other through Postgres `LISTEN/NOTIFY` (`hub.rs`), so
"more than one instance" is the normal case, not a Vercel case.

**An adapter** is what a host needs around the core:

| Concern | Vercel today | Another host (HyperForm, a tailnet computer) |
|---|---|---|
| Entry | `api/chatform.rs` wraps the router in `vercel_runtime`'s `VercelLayer`; `vercel.json` sends every path to it | the same file's other branch: a plain `axum::serve` |
| Database | Neon Postgres; pooled address for queries, unpooled for `LISTEN` (`config.rs` `database_urls`, with `CHATFORM_DATABASE_PREFIX`) | any Postgres 14+; one address serves both |
| Sockets | end at the function's time limit (300 s Hobby); the app reconnects, possibly to another instance | long-lived; the same reconnect path is simply used less |
| Files | Postgres `bytea`, 256 MiB per file in 4 MiB parts | the same store works with a larger limit or a separate object store |
| Address and sign-in | `CHATFORM_PUBLIC_URL`, else Vercel's production address; Google's callback is `<public url>/auth/google/callback` | `CHATFORM_PUBLIC_URL` |

**What is provider-specific in the core today**, and should move behind the adapter before a second host:

1. `Config.on_vercel` (from `VERCEL`) means three different things: "hosted" (`/auth/config`, capabilities), "dev
   login is impossible here" (`config.rs`), and "use the production address" (`calendar.rs`, `section.rs`,
   `exchange.rs`). They should be three settings (`hosted`, `dev_login_allowed`, `public_url`) that the Vercel
   adapter fills from `VERCEL*` and another host fills from its own. Until then a hosted run off Vercel would have
   dev login available if someone set `CHATFORM_DEV_LOGIN=1`, so this is a security-relevant refactor, not a
   rename: it needs its own tests and review. Not done here.
2. The plain server binds `127.0.0.1` only. A container host needs a bind address setting.
3. Limits that are Vercel's (4 MB a request, the socket lifetime in the `limits` sentence of `/api/server-info`)
   are constants; they should be read from the adapter.

Nothing else in the core names Vercel. The order to do it in: split `on_vercel` (with tests), add the bind
address, then stand the same binary up on a second host against a scratch Postgres and run
`tests/grids.rs`-style checks against it. HyperForm is that second host, later.

## 2. What this server has, and what a Foundation server has that it does not

The app learns this from the server, never from its address: `/api/capabilities` says `grids: "sync"` and
`/auth/config` lists ChatForm's features; the app offers nothing else there (`chat/serverLogic.ts` `chatLimited`,
`chatCan`), and the server list offers a server for grids only on its own word (`server/model.ts`
`companyReachOf`).

| Area | On this branch | Not here |
|---|---|---|
| Sign-in | Google (browser and the app's code-and-press flow), sessions hashed, one-time socket tickets; grids and ChatForm share the one sign-in | invitations, Flowform sign-in, agent tokens |
| Grids | Yjs sync across instances, offline reconciliation, per-grid roles and restrictions, files up to 256 MiB each, archive/restore, document export, admin import with history and files | kinds beyond grid and deck, kept grids, the plan grid |
| ChatForm | channels, DMs, threads, reactions, search, files, pins, link previews, mentions, who-is-where | huddles, agents, share/saved/files lists, export, bridges (Slack, WhatsApp) |
| Grid huddles | open Grid panels, live roster, camera and mic, screen share, portal positions, Sage and Piper, live notes and deliberately saved reviews | private and guest meetings, media relay, server-side call recordings |
| Team section | ChatForm knock page, WebRTC negotiation, section presence across instances, one reviewed calendar invitation | a media relay (TURN/SFU), recording |
| Timeline | Grid and section edit history, read-only replay and saved Huddles | the full server's chat, agent and pointer history |
| Grid councils | seats, roles and built-in portraits when `gridCouncil` is `"roster"` | model runs, accounts, sessions and tools |
| Machines, terminals, browser, Vision, Places, jobs, T3 | capabilities mark these unavailable | these need a computer |

**What Vercel can carry**: request/response routes, sockets that reconnect every few minutes, and signalling for
peer-to-peer calls. **What it cannot**: anything that must hold a process or a UDP port (a TURN or SFU media
relay, a terminal, a VM, an agent's long run), or a socket that must not drop. For calls this means two people on
ordinary networks connect directly, and people behind strict firewalls need a relay that lives somewhere else.
That relay, like the machine features, is a reason for the second host, not something to force onto Vercel.

Check `timeline` for [Grid replay](timeline.md#shared-grid-history) and `gridHuddleHistory` for saved
reviews. Older servers can provide the latter alone. The [seed command](shared-grids.md#moving-a-grid-here-and-back)
checks `gridImportMedia` and `gridImportHistory` when the source needs them.

## 3. Production as it is bound today

From the Vercel project's own settings, as reported by a person looking at them (values not revealed, none seen
by the author of this file):

- Project `foundation-chatserver`, connected to the repository, root directory `apps/chatserver`. **Production
  tracks `main`.** **Every other pushed branch gets a preview deployment.**
- The Neon "Chat" Postgres variables (address, user, unpooled host, database) are scoped to **both Production and
  Preview**. So a preview deployment of any branch is handed the production database unless something says
  otherwise.
- The server reads `<prefix>_DATABASE_URL` and `<prefix>_DATABASE_URL_UNPOOLED` where `<prefix>` is
  `CHATFORM_DATABASE_PREFIX` (or the plain names without one).

**Startup and migrations.** After any required preview database check, `db.rs` serializes startup with a Postgres advisory lock. The first instance records the exact schema’s SHA-256 in `chat_schema_migrations` and applies its additive SQL in one transaction. If the migration fails, the receipt rolls back with it. Later instances with the same SQL skip the schema work so they can start while a Huddle holds Grid and room locks. The first migration of a new schema can still wait for those locks. Keep the receipts with the corresponding schema when restoring backups. A receipt cannot detect a table removed by hand.

The [deployment rule](../apps/chatserver/README.md#keeping-a-huddle-live-during-releases) can keep production running unchanged for desktop releases. It leaves preview handling intact.

**Consequence**: pushing this branch (or any branch containing it) to GitHub would, with the project as it is,
start a preview that runs that migration on the production database and serves production's conversations at a
preview address. So this branch carries a guard: on a Vercel preview (`VERCEL_ENV=preview`) the function refuses
to start, before it connects to anything, unless the Preview scope says `CHATFORM_PREVIEW_ISOLATED=1` and names a
`CHATFORM_DATABASE_PREFIX` and a `CHATFORM_PUBLIC_URL` (`config.rs` `preview_refusal`, tested). Unverified: that
Vercel hands `VERCEL_ENV` to a Rust function (it hands `VERCEL` and `VERCEL_PROJECT_PRODUCTION_URL`, which the
server already relies on). Until that is seen in a preview's log, treat the guard as a second lock, not the
first: **do not push the branch before step 1 below.** Once merged, the guard also stops other branches'
previews from starting on the production database, which is the intent but is a change for whoever relies on
those previews.

## 4. An isolated preview, step by step

Every step that changes a setting, a credential or a database is a person's, in the Vercel, Neon and Google
consoles. None has been taken.

**What the Neon connection does today (read from its dialog on 2026-12-15, nothing changed; values never seen).**
The Neon resource is connected to this project for Production and Preview. "Create database branch for
deployment" is **off for Preview** and on for Production.

- With Preview off, Neon's documentation says a preview deployment "use[s] the same database variables as other
  environments instead of a dedicated branch". So a preview of any pushed branch is handed production's database.
  This is the case the guard in `config.rs` exists for, and it is why nothing has been pushed.
- Turning Preview branching **on** would not make a preview safe for this test. Neon then makes a branch
  `preview/<git branch>`, copy-on-write **from the resource's default branch**, and injects its addresses at
  deployment time under the same variable names, over the Preview-scoped ones, for that deployment only. Writes
  are isolated, but the branch starts as a copy of whatever the default branch holds: real accounts, messages,
  grids and files if that is where production lives. It is reused by every later deployment of the same git
  branch, and it is deleted only when the last deployment using it is (30 days on Hobby, 180 on Pro, by Vercel's
  retention, not by closing the branch). A copy of real data at a preview address is not an isolated test.
- What the Production box means for this resource is **not stated** in Neon's documentation, which only says to
  leave it unchecked ("production deployments use your production branch"). Not guessed at here. It matters
  because Neon's "default" and "production" branches can differ. To settle it, read-only, in Neon's console:
  the branch list (which is default, which production's addresses point to, whether any `preview/*` exists), and
  in Vercel the deployment's own environment listing (names only) for a production deployment.
- Which variable the server reads: with `CHATFORM_DATABASE_PREFIX=P` it reads `P_DATABASE_URL`, else
  `P_POSTGRES_URL` (and `P_DATABASE_URL_UNPOOLED`, else `P_POSTGRES_URL_NON_POOLING`, for the listener; queries
  and the listener are separate connections); with no prefix, the same names unprefixed. Whether production sets
  a prefix has not been seen. Among several sets of variables present at once, the prefix alone decides.

1. **A database of its own, empty, and checked by the server.** Not a branch of the Chat database. One of, each a
   person's action in Neon: a separate Neon resource for previews, or a new empty database with a name of its
   own (say `chat_preview`) on a non-production branch. Connect its addresses to the Vercel project under a
   prefix of their own, say `PREVIEW`, scoped to **Preview only**. Then, Preview scope only:
   `CHATFORM_DATABASE_PREFIX=PREVIEW`, `CHATFORM_PREVIEW_ISOLATED=1`, and `CHATFORM_PREVIEW_DATABASE=chat_preview`.
   The name is a second lock, **not proof**: before it migrates or serves anything a preview asks the database
   it reached for its name and stops if it is not that one, which catches the plain mistake of production's
   variables under the wrong prefix. It proves nothing about which Neon project, branch or endpoint was reached
   (a branch can hold a database of the same name) or about what the data is. So `CHATFORM_PREVIEW_ISOLATED=1`
   is set only after a person has established, independently and read-only: the Neon project, branch and
   endpoint the `PREVIEW_` addresses point to (the endpoint id in the host differs from production's); that this
   branch is not production's and was not copied from it, or that the database in it was created empty; and that
   it holds no tables before the first deployment. Never on the name alone.
   Better still, remove the Preview scope from the production database's variables, so no preview can ever read
   them; that changes what other branches' previews do, so it is the owner's call.
2. **An address of its own.** Push the work to one named branch (for example `preview-shared-server`); Vercel
   gives a branch a stable address. Set `CHATFORM_PUBLIC_URL` to it, scoped to Preview for that branch. Without
   this, sign-in on the preview comes back to production's address.
3. **Sign-in.** Dev login never answers on Vercel. The choices, both a person's: add the preview's
   `<address>/auth/google/callback` to the Google OAuth client's redirect list (remove it afterwards), or make a
   separate test OAuth client and scope its id and secret to Preview. `CHATFORM_ALLOWLIST` and
   `CHATFORM_ADMIN_EMAILS` for Preview should name only the testers. The app's own origin must be in
   `CHATFORM_CORS_ORIGINS` for Preview if the desktop app is pointed at it.
4. **Check before anyone signs in**: `GET <preview>/api/health` says `"serves": ["chat","grids"]`, and
   `/api/capabilities` says `grids: "sync"`. For this checkout also check `timeline`, `gridImportMedia` and
   `gridImportHistory`. Confirm in Neon that the new tables appeared in the preview
   database and **not** in production's.
5. **Sockets, by hand, two people on two computers** (the automated clients are loopback and dev-login only):
   both open the same trial grid; each sees the other's cursor and edits; leave both open past the function's
   time limit. During a disconnect, rename a card while the other person resizes it. Both edits should
   survive. Try competing renames and verify that the server's name wins. Open the Grid on a fresh
   device and scrub back before the edits. Make one person view-only and confirm their window comes back
   read-only. Restrict the Grid and confirm the other person's window closes. In ChatForm, confirm a message sent while the other window was
   reconnecting appears there, and that an edit and a reaction made meanwhile do too. Whether two instances were
   really involved shows in the function logs (two instance ids); it cannot be forced.
6. **Cost.** The moving parts that bill: function time (a socket holds a function for its whole life, so two
   people on one grid for an hour is about two function-hours of active time, plus the same for ChatForm's
   socket), Neon compute (kept awake by the `LISTEN` connection and the 20 s heartbeats for as long as any
   instance runs) and Neon storage (Grid documents, history, checkpoints and staged or attached files). Read the real numbers from the two usage
   pages after the test; no figure here is measured. Hobby limits (300 s sockets, function-hours a month) are the
   first ceiling a team in daily use will meet.
7. **Clean up.** Delete the preview deployment and its branch; delete the Neon preview branch or database;
   remove the Preview-only variables (or leave `CHATFORM_PREVIEW_ISOLATED` unset, which is the safe resting
   state); remove the redirect address from the Google client or delete the test client.

## 5. Grid writes, imports and meetings

**History.** While holding the Grid row lock, socket, Council and Huddle writers use
`Capture` in `grid_history.rs` around the edit. The first change keeps a baseline. Each committed
change, including any server correction, produces one revision per Grid and epoch. A duplicate
that changes nothing adds no revision. The session or server identifies the writer.

The server folds `grid_updates` into `grid_boards.doc` for live sync. The separate `grid_history` table
keeps ordered deltas, marks and a checkpoint every 256 revisions. It has no automatic expiry.
The read routes check current Grid access. The socket sends a timestamp to prompt a fresh read.
An [offline client](shared-grids.md#on-a-device-offline-copies) reads the server copy before merging
pending work and waits for a reply containing its reconciled changes.

**Imports.** An admin stages each verified file privately through
`POST /api/boards/:id/import-media`. `grid_import_media` keys the bytes by admin, Grid, request and
file ID. `POST /api/boards/import` replays the supplied history and checks the epoch, final document
and referenced file list. It attaches the staged bytes to `chat_files` under their original IDs in the
transaction that creates the Grid, access rules and history. On failure staged bytes stay private for
a retry. The transfer excludes private conversations, meeting archives and local recordings.

**Meetings and portals.** A shared desktop advertises and checks `gridHuddles: "live"` alongside
`grids: "sync"`. The ChatForm team section and a Grid Huddle are separate rooms.

- The desktop uses a one-use ticket for `/huddle/{board}/{panel}`. Access follows the Grid role. Viewers
  can watch. An editor or owner can join, publish tracks, share a screen, move a portal and add notes.
  The server checks the actual card. Private meetings, team-section mirrors, chat cards and transcript
  cards cannot act as open Grid rooms. Imported meeting history remains on the originating server.
- Each socket has its own peer id. A row in `grid_huddles` holds the room's current peers and up to 120
  live lines. The key includes the Grid epoch. The last sender leaving clears the lines. A crashed
  connection ages out as other peers check in or someone next opens the Grid. The server updates the
  protected Yjs roster. Video, audio and negotiation messages stay out of the Grid document.
- On a shared call, a member can invite Sage or Piper to respond to live notes. These helpers recognize
  specific phrases and read back recent lines. They have no general model access, tools or Grid permissions.
  A client can render a voice on its own computer. No speech synthesis requests go to Vercel.
- The database listener delivers ordered notifications to matching sockets across instances. Large WebRTC
  messages travel in parts. The Rust function requests 800 seconds in `vercel.json`. At 235 seconds the
  desktop requests a new one-use ticket while the old socket still carries the call. The server associates a
  random device instance with its authenticated session, Grid, epoch, card and send mode. The new socket
  takes ownership of that seat. Direct WebRTC tracks, shared screen, pinned portal, helpers and notes remain.
  A short unexpected drop has an eight-second server grace period. The desktop stops media if it cannot
  regain authorization within six seconds. Leave and sign-out end participation immediately.
- Direct WebRTC uses the same default STUN service as the full host. Set `FOUNDATION_ICE_SERVERS`
  to a JSON array of RTCIceServer entries to use an external service on restrictive networks.
  Joined clients can read those entries. Only provide credentials intended for distribution to clients.
  The shared server has no media relay or audio/video archive.
- `gridHuddleCouncil` allows the inviter to run a local text model for a posted Grid or section seat.
  The authenticated host returns an answer tied to one named utterance. The server checks the active peer,
  permission, current Council assignment, section and original request again before inserting a Y.Text note.
- `activeGrids` lists currently accessible Grids with live senders. `gridHuddleHistory` enables deliberate
  saves of one device’s notes and agent lines. A saved review is scoped to its Grid epoch and readable
  by that Grid’s current members. Agent speech is regenerated during playback.

## 6. Order of work from here

1. Review and the isolated preview above. Fix what it finds.
2. After deployment, check the server's capabilities and the additive migration before using Grid replay
   or imports with history and media.
3. Switching servers does not transfer any Grid. See [the migration prerequisites](shared-grids.md#blocked-until)
   before bringing a Grid in.
4. Split `on_vercel` and add the bind address (§1), then the second host.
5. Keep call negotiation and presence here. A media relay requires a second host.

## 7. A website and independent organizations (planned)

[The desktop releases](https://github.com/joshleong/Foundation/releases) already carry Windows and Apple silicon installers.
The website can point to those builds while showing a grid, an app in a section, an agent working with a table and a Huddle.
Distinguish features that require **This computer**, such as Vision's window and local library, from shared-server features.

For a first version of [organization setup](https://github.com/joshleong/Foundation/issues/393), give each organization
its own server URL and Postgres database. The website can guide setup without taking possession of the organization’s
credentials. The operator configures Google sign-in and the initial admin on their server. The desktop verifies the
server's capabilities, shows its address and opens sign-in there. The verified admin can then approve individual members.

Check this on a clean install with two independent test organizations. Use the same grid name on each, different members
and one person signed in to both. Switch servers and reconnect. Verify that grids, files, membership and sessions stay
with the issuing server and an approval on one has no effect on the other.
