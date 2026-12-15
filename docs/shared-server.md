# The shared Foundation server: architecture, what it has, and how it goes live

`apps/chatserver` began as ChatForm's server on Vercel and now also shares grids (`docs/shared-grids.md`). This is
the plan for making it the team's Foundation server: on Vercel first, movable later. Nothing here has been
deployed. No secret is written here; variables are named, never quoted.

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
| Files | Postgres `bytea`, 4 MB a file (the function's request limit) | the same store works; a larger limit or an object store is an adapter choice |
| Address and sign-in | `CHATFORM_PUBLIC_URL`, else Vercel's production address; Google's callback is `<public url>/auth/google/callback` | `CHATFORM_PUBLIC_URL` |

**What is provider-specific in the core today**, and should move behind the adapter before a second host:

1. `Config.on_vercel` (from `VERCEL`) means three different things: "hosted" (`/auth/config`, capabilities), "dev
   login is impossible here" (`config.rs`), and "use the production address" (`calendar.rs`, `section.rs`,
   `exchange.rs`). They should be three settings (`hosted`, `dev_login_allowed`, `public_url`) that the Vercel
   adapter fills from `VERCEL*` and another host fills from its own. Until then a hosted run off Vercel would have
   dev login available if someone set `CHATFORM_DEV_LOGIN=1`, so this is a security-relevant refactor, not a
   rename: it needs its own tests and review. Not done here.
2. The plain server binds `127.0.0.1` only. A container host needs a bind address setting.
3. Limits that are Vercel's (4 MB uploads, the socket lifetime in the `limits` sentence of `/api/server-info`)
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
| Grids | live Yjs sync across instances, list/create/rename/file, per-grid roles, restricted grids, files ≤ 4 MB, archive/restore, export, an admin's import | sub-grid kinds other than grid and deck, kept grids, the plan grid |
| ChatForm | channels, DMs, threads, reactions, search, files, pins, link previews, mentions, who-is-where | huddles, agents, share/saved/files lists, export, bridges (Slack, WhatsApp) |
| Meetings and live video | what other agents built in `meet.rs`, `section.rs`, `calendar.rs`: a knock page, WebRTC **negotiation** over the existing sockets, section presence across instances, one reviewed calendar invitation. Media goes peer to peer; none passes through or is stored on this server | a media relay (TURN/SFU), recording, transcripts. Their contract is being mapped separately; this branch changes none of those files' behaviour |
| Timeline | nothing | the whole of `docs/timeline.md` (it reads the Node server's audit and transactions) |
| Agents, machines, terminals, browser, Vision, Places, jobs, T3 | nothing, and capabilities say so | all of it: these need a computer, not a function |

**What Vercel can carry**: request/response routes, sockets that reconnect every few minutes, and signalling for
peer-to-peer calls. **What it cannot**: anything that must hold a process or a UDP port (a TURN or SFU media
relay, a terminal, a VM, an agent's long run), or a socket that must not drop. For calls this means two people on
ordinary networks connect directly, and people behind strict firewalls need a relay that lives somewhere else.
That relay, like the machine features, is a reason for the second host, not something to force onto Vercel.

**Timeline on this server** is feasible in the same style as grids (events derived from `grid_updates` and chat
rows, read-only routes, the same visibility checks) but is unbuilt, and its invariants
(`apps/server/test/timeline.test.ts`) would have to be ported as tests first.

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

**What starting this branch does to a database** (`db.rs` `migrate`, run at every cold start, in one transaction,
all `if not exists`): creates `grid_boards`, `grid_updates`, `grid_roles`, `grid_online`, `grid_members`,
`grid_email_roles`; adds `chat_files.board_id` and `chat_messages.updated_at` (both nullable, with one partial
index). Nothing is dropped, rewritten or backfilled, and the code on `main` today ignores all of it, so rolling
the deployment back leaves a working server with some unused tables. The first signed-in request for the grid
list then creates one `company` grid row. Existing ChatForm rows are not touched.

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

1. **A database of its own.** In Neon, make a branch of the Chat database (or an empty database) for previews.
   Add its addresses to the Vercel project under a prefix of their own, say `PREVIEW` (`PREVIEW_DATABASE_URL`,
   `PREVIEW_DATABASE_URL_UNPOOLED`), scoped to **Preview only**. A Neon branch starts as a copy of production's
   data: for a test with made-up data only, use an empty database instead. Then, Preview scope only:
   `CHATFORM_DATABASE_PREFIX=PREVIEW`, `CHATFORM_PREVIEW_ISOLATED=1`.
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
   `/api/capabilities` says `grids: "sync"`. Confirm in Neon that the new tables appeared in the preview
   database and **not** in production's.
5. **Sockets, by hand, two people on two computers** (the automated clients are loopback and dev-login only):
   both open the same trial grid; each sees the other's cursor and edits; leave both open past the function's
   time limit and confirm the grid reconnects by itself with nothing lost and nothing duplicated; edit during
   the reconnect; make one person view-only and confirm their window comes back read-only; restrict the grid and
   confirm the other person's window closes. In ChatForm, confirm a message sent while the other window was
   reconnecting appears there, and that an edit and a reaction made meanwhile do too. Whether two instances were
   really involved shows in the function logs (two instance ids); it cannot be forced.
6. **Cost.** The moving parts that bill: function time (a socket holds a function for its whole life, so two
   people on one grid for an hour is about two function-hours of active time, plus the same for ChatForm's
   socket), Neon compute (kept awake by the `LISTEN` connection and the 20 s heartbeats for as long as any
   instance runs) and Neon storage (grid documents and file bytes). Read the real numbers from the two usage
   pages after the test; no figure here is measured. Hobby limits (300 s sockets, function-hours a month) are the
   first ceiling a team in daily use will meet.
7. **Clean up.** Delete the preview deployment and its branch; delete the Neon preview branch or database;
   remove the Preview-only variables (or leave `CHATFORM_PREVIEW_ISOLATED` unset, which is the safe resting
   state); remove the redirect address from the Google client or delete the test client.

## 5. Order of work from here

1. Review and the isolated preview above. Fix what it finds.
2. Merge to `main`: production takes the additive migration, the desktop app's server list gains the shared
   server, and it is offered for grids once its own health says it serves them.
3. The team switches (Company servers → Form Industries → Use). No grid is moved yet: each person's grids stay
   on their own computer until a person decides which grid goes, under which id (`docs/shared-grids.md`,
   "Blocked until").
4. Split `on_vercel` and add the bind address (§1), then the second host.
5. Meetings and live video: adopt the contract the other agents publish; this server keeps to negotiation and
   presence, and a media relay goes on the second host.
6. Timeline: port the invariants as tests, then the read-only routes.
