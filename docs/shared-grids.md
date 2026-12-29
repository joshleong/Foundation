# Shared grids on the team's server (Vercel)

2026-12-14. The team's ChatForm server (`apps/chatserver`, Rust, on Vercel with Postgres) now shares **grids** too,
so people on different computers can work on one grid before a Foundation server of its own is up. This page is for
whoever builds on it next: what it is, how a client connects, where to plug in, and what it does not do.

**Status on 2026-12-15.** The [live server](https://foundation-chatserver.vercel.app/api/capabilities)
advertises shared grids, live Grid huddles and `gridCouncil: "roster"`. Use Foundation
[v0.3.173](https://github.com/joshleong/Foundation/releases/tag/v0.3.173) or later to edit the roster.

**Shared Grid sync (2026-12-17, #404).** The server keeps Grid edits for replay. The client reconciles offline
edits against the server copy. An admin can bring in a Grid with its retained history and referenced
files. Check the destination's capabilities before relying on any of these changes on a deployed server.

## What it is

```
the Foundation app (bearer) ──▶ chosen shared server                          apps/chatserver
                                   ├─ /auth/*            sign in (Google; the app's device-style flow)
                                   ├─ /api/boards…       list, create, rename, roles, epoch, presence, history
                                   ├─ /sync/:board       the grid's live socket (y-protocols, as Foundation's)
                                   ├─ /api/files, /files a grid's files (256 MiB each, in parts), ChatForm's
                                   ├─ /api/chat…, /chat  ChatForm, as before
                                   ▼
                                 Postgres: grid_boards (one merged Yjs copy per grid), grid_updates (the log since),
                                           grid_roles, grid_members, grid_online, grid_history, chat_files
```

The app uses the same sync protocol as the Node server (`apps/server/src/boards.ts`,
`apps/client/src/sync/board.ts`). When Foundation and ChatForm use the same address, they share a sign-in.

The shared server keeps the Grid, access rules, files and edit history in Postgres. A full Foundation
server also runs the tools and services listed under [What it does not do](#what-it-does-not-do).

## How a client connects

1. `GET /auth/config` → `{ google, app, devLogin, hosted, server: "chatform-rust", … }`.
2. Sign in. The app: `POST /auth/flowform/begin` (an alias of `/auth/app/begin`) → `{ url, poll, code }`; the person
   opens `url`, signs in with Google and presses **This is me** on this server's page if the code matches;
   `POST /auth/flowform/poll` with the poll secret as the bearer → `{ status: "ok", user, session }`. The session
   is the bearer from then on; it never goes in a URL. A local test server takes `POST /auth/dev` instead.
3. `GET /api/capabilities` identifies the shared server by `grids: "sync"`. In this checkout
   `timeline: true` enables [Grid replay](timeline.md#shared-grid-history), `gridHuddleHistory` enables
   saved reviews, and `gridImportHistory` and `gridImportMedia` enable their respective import formats.
4. `GET /api/boards` → `{ boards: [{ id, name, kind, folder, parent, theme, updated_at, role }] }`. The company's
   grid, `company` ("Form Industries"), is always there.
5. When opening a cached Grid the client checks `GET /api/boards/:id/epoch`. A bearer client gets
   a ticket from `POST /api/ws-ticket { path: "/sync/<id>" }` and opens
   `/sync/<id>?ticket=…&epoch=<the epoch this device holds, or empty>`. The socket uses lib0 binary frames.
   - `[0, 0, stateVector]` requests the missing changes. `[0, 1, update]` answers it. `[0, 2, update]` sends a change.
   - `[1, awarenessUpdate]` carries cursors and names.
   - `[2, time]` prompts a fresh timeline read.

   On close, `4001` means access changed or the Grid was archived. `4002` means a different epoch,
   so the client sets the device's copy aside. `1011` means the server could not read or save a change.
6. A file: `POST /api/files?board=<grid>&name=<name>` with the raw bytes → `{ file: { id, url, … } }`; `GET /files/:id`.
   Over 4 MiB, `POST /api/files/parts` and the client's `lib/bigFiles.ts`.

`apps/chatserver/tests/grids.mjs` is a complete client in 150 lines of the app's own libraries; start there.

## Rules it keeps

Each is tested in `apps/chatserver/tests/grids.rs` (real HTTP and sockets, two instances on one database).

- **A viewer can't write a grid**: its socket gets the grid and sends presence; its updates are dropped. A viewer
  can't rename a grid, make one inside it or add a file to it.
- **A new grid's first section is laid by the server**, as Foundation's server lays it (a presentation's three
  slides). The app fills a grid that has no section from what it has on screen; the server never hands it one,
  and never takes one in.
- **A restricted grid stays with its people** (the Node rule, `members.ts`): it is seen only by the people on its
  list (by the address they sign in with) and admins. To anyone else its list entry, routes, socket, export and
  files answer as a grid that isn't there. Restricted is the grid's own mark, so taking the last person off does
  not open it. An admin sets it in the grid's ⓘ pane, under **Who can see it** (`GET`/`POST /api/boards/:id/members { restricted?, add?, remove? }`); every
  window on the grid is then closed and asked again, on every instance, and an open socket is re-checked every
  25 s in case that event was missed. The company's grid is never restricted.
- **A grid's files are the grid's**: whoever may see the grid may open them, and nobody else, the person who
  added them included once they are off the grid. A chat message that carries one does not open it (whole or
  scaled down) to the people who read the message, and someone off the grid cannot put it on a new message.
  Foundation's server has one exception, a card copy passed into chat; this server has no card copies.
- **Nobody gains anything when a grid is brought in**: it keeps its member list, and whoever could only read it
  where it came from only reads it here, by the same address, before they have ever signed in here
  (`grid_email_roles`). An admin's own setting here (`/people`) comes first. Admins are this server's own to name.
  What does not map: Foundation's member kinds on a restricted grid (owner, editor) are both plain members here;
  and someone whose whole account is view-only at home is view-only here on the grids brought in, not on the
  rest of this server (they could make a grid of their own here), because an account's role is this server's.
- **A copy of a grid made again is refused** (the epoch, kept in the document's `meta.epoch` as Foundation does);
  a client that doesn't say which grid it holds only reads.
- **Sockets**: a session never travels in a URL; a socket from another origin takes a one-time 30-second ticket
  for that one grid; the cookie only from this server's own pages.
- **Bringing a grid in** (`POST /api/boards/import`): an admin's own session, a `request_id` (the same request
  again changes nothing), read as untrusted (it must be a Yjs update with at least one section), and never over
  a grid that exists, archived or not. One exception: the `company` grid exactly as this server made it, with
  nothing ever written to it, gives way. Nothing is deleted: a grid is archived, and uploads are kept.
- **Export** gives anyone who can see the Grid its current document as one Yjs update
  (`GET /api/boards/:id/export`). File bytes, history and roles are separate.
- **A grid is archived, never deleted** (`POST /api/boards/:id/archive { confirm: true }`, `/restore`,
  `GET /api/grids/archived`, as `gridarchive.ts`): its row, document and files are kept, its windows close, and
  it comes back with the same epoch and history. The windows close with `4001`. Editors can reconnect
  after restore. Nothing is written into an archived Grid. The company's Grid cannot be archived.
- **What only a server writes is not a socket's to change** (the Node rule, `boards.ts` `SERVER_MAPS`: who put a
  card on the grid, who is in a huddle, what an agent asked to run, and the rest), nor is which grid this is
  (`meta.epoch`). The Yjs wire has no per-map permissions, so a writer's change to one is put back in the same
  transaction, and everyone, the sender included, gets the correction; the rest of what they wrote stays. Writes
  to one grid go one at a time (its row is locked), so the check is against the grid exactly as it stands. This
  server maintains the Huddle roster and Council seats.
- **A grid is read from one moment**: its merged copy and its log come in one statement, so a fold of the log
  into the copy between two reads cannot leave a window, or an export, short of the rows being folded.
- **A change that wasn't kept is never passed over**: if the server cannot keep an update, or cannot read the
  grid a window asks for, the socket closes with `1011` and its close frame goes out before the socket ends. The
  app retries through the [offline reconnect](#on-a-device-offline-copies) path.
- **Only an admin sets a person's role on a grid**; that person's sockets close and come back under it.
- What isn't a Yjs update is never stored; a bad row in the log costs only itself.
- **Who is on a restricted grid is told only to its people** (`whereabouts.rs`): who-is-where goes to each person
  as they may know it, on every instance; a window's claim to be on a grid its person can't see counts for nothing.
- **ChatForm on the same server keeps Foundation's rules for a view-only account** (`chat.ts`): it reads and
  posts only where it is a member, and makes nothing. This server has no route that makes an account view-only;
  that is a person's change in the database until one is designed.
- **A window that comes back asks for what changed since a time** (`?since=<ms>`): messages made since, and older
  ones edited, removed, reacted to or pinned since.
- **A socket lives under the session that opened it and the rights its person has now**: the grid's and
  ChatForm's close at once, on every instance, when that session signs out; and each is asked again every 25 s
  whether or not the window says anything (session ended or expired, the grid no longer visible, a writer made
  view-only, an account's role changed), so a missed event costs at most that long. A ticket carries its session.
- **An instance always tells the others** what was written through it, whether or not its own listener is up; and
  when its listener comes (back) up, its sockets are brought up to date from the database (a grid's get the rows
  they lack, ChatForm's are told to catch up). The second half is not covered by a test.
- **A change is kept only from a socket that is, as it arrives, what it was when it opened**: its session, its
  right to see and write the grid, and the grid's epoch are asked on every write; the epoch again under the row's
  lock. Someone taken off keeps nothing (4001); a window on a grid that was made again keeps nothing in the new
  one (4002). A re-check that gets no answer twice running closes the socket (1011) instead of letting it stand.
- **An instance whose line to the database dropped brings its sockets up to date when it is back**: the drop is
  seen (`try_recv`), each grid is sent whole (rows folded during the gap are in no log), and every socket is
  asked again at once. What remains: a window that only reads, whose closing event was lost while the line stayed
  up, hears others' changes until its next look (25 s at most).
- **A view-only account is in #general only if someone put it there**: listing or coming back does not add it.
- **A window that comes back asks for everything since before it dropped** (not the last ten seconds), holds the
  channel unread until that is here, never merges one channel's answer into another, and reloads the channel when
  more changed than one page holds (`apps/client/src/chat/catchUpLogic.ts`). One catch-up runs at a time; a
  failed one leaves the channel marked as having more; changes are merged only inside the window held; and the
  server's answer includes messages whose thread moved on.
- **A preview checks the database it reached**: it asks the database its name and stops, before migrating, unless
  it is the one named in `CHATFORM_PREVIEW_DATABASE`. A second lock, not proof of isolation (`docs/shared-server.md` §4).
- **A preview deployment does not start on a database nobody said is its own** (`docs/shared-server.md`, §3).

The plan for the server as a whole (portable core, what it lacks, production's binding, an isolated preview) is
`docs/shared-server.md`.

## Where to plug in

| To do this | Look here |
|---|---|
| A new grid route | `apps/chatserver/src/grids.rs`, routed in `src/lib.rs`. Check visibility with `seen_board` or `visible_on` inside the transaction. Check write access before a change. |
| Something that must reach every instance's sockets | `hub::publish(&st, json!({ "t": "grid-…", "board": id, … }))`; handle it in `grids::deliver`. A payload must stay under Postgres's 8000 bytes: send an id and read the row |
| Server-written parts of a grid | See `src/council.rs` for a server edit under the grid row lock. Use the board schema in `packages/protocol`. |
| Grid replay | `src/grid_history.rs` records each committed edit. See [the timeline](timeline.md#shared-grid-history). |
| Meetings and video | Grid Huddles use `src/huddles.rs`. Media travels over WebRTC between browsers. |
| The app's side | `apps/client/src/server/model.ts` (`TEAM_SERVER`, first in the Company servers list), `lib/capabilities.ts` (`grids: "sync"`), `today/Today.tsx` and `server/ServerAbout.tsx` (what the app says on a share-only server) |
| A grid from a computer onto the server | `scripts/seed-chatserver.mjs`, `scripts/grid-history.mjs`, `scripts/grid-media.mjs` and `apps/chatserver/src/grid_media.rs` |
| Tests | `cargo test` in `apps/chatserver` (needs the Postgres in its README); against a local server, `node apps/chatserver/tests/grids.mjs` (the app's own yjs) and `node apps/chatserver/tests/seed.mjs` (the seed script, on made-up data) |

## Shared councils

The existing `agents` map holds a list of `PostedAgent` seats per place. The key is `*` for the grid or
the section ID. A seat can carry an `avatarKey` for a built-in portrait the desktop already ships.
The server advertises `gridCouncil: "roster"` independently of `agents: false`. A desktop can display
seats on an older shared server and explains when editing needs an update.

Open Council on the grid or a section, choose Add, then Add to council. The name and role are optional.
Select a seat to change its role or remove it. Each council holds up to six seats.
On a shared Grid the bottom-right Council includes members from every active section.
The `gridHuddleCouncilSections` capability lets editors invite a named section member
to a different section’s Huddle on this Grid. Invitations and replies recheck the source place,
seat ID, name and destination. Meeting context and writes stay in the destination section.
A provider selection identifies a member. Shared Huddle inference runs on the inviting desktop.

- `GET /api/agents/available` lists choices for the roster. Each has `ready: false`.
- `POST /api/boards/{id}/agents` takes `place`, `request_id`, `agent` (provider key), optional `alias` and `role`.
  The `/role` suffix takes `seat` and `role`. The `/remove` suffix takes `agent` (seat ID) and `confirm: true`.
  Both require the same place and request ID fields.
- The server checks visibility and write access, then saves the Yjs update and request receipt in one
  transaction. The same request returns its saved response. Raw socket edits to this map are refused.

For a browser check, point the dev client at a **scratch** Rust server with dev login for `@example.com`
and `tester@example.com` as an admin. Set `FOUNDATION_CLIENT_PORT` to the local Vite port and run
`node apps/chatserver/tests/council.mjs` from the repo root. Set `COUNCIL_SHOTS` to a folder to check
the design page and capture day and night screenshots using synthetic data.

## What it does not do

The shared server has these limits.

- **Agent runs, the Shiba, tools and MCP, jobs.** Council seats share identities and roles. A model,
  its credentials and its conversations stay on the computer running it.
- **Grid search, note pages, the plan board and kept grids** need a full Foundation server. Its timeline
  also has agent, chat and pointer history beyond the shared Grid's edit history and saved Huddles.
- **Machines, terminals, the built-in browser, hosted apps, Places, T3, Slack and other
  bridges.** Cards for these show as they would on a server that has them turned off.
- **Grid huddles** support live audio, video, screen sharing, portal movement and live notes. See
  [two desktops on the shared server](grid-meetings.md#two-desktops-on-the-shared-server). Private meetings,
  ChatForm channel huddles, server-side call recording and general Grid tools require the full Foundation server. Shared Council members can create notes and review checklists through the local companion.
- **Who placed a card** is not recorded. The server updates live huddles and council seats. Other server-owned maps
  such as a machine's asks are preserved without updates.
- **Files** are kept in Postgres: 256 MiB each, sent and read in 4 MiB parts
  ([how](../apps/chatserver/README.md)). A file brought in with a Grid must still fit in 4 MiB.
- **Pages and apps as tabs, sub-grid cards**: a new space here is a grid or a presentation. Filing a grid inside
  another sets its parent; the card that stands for it on the parent is not drawn by this server.
- **A browser on its own**: the server serves no Foundation page. People use the desktop app.
- **Old clients are not turned away** (`FOUNDATION_MIN_CLIENT` has no counterpart here).

Limits that come from Vercel and Postgres:

- A socket closes at the function's time limit (300 s on Hobby, up to 800 s on Pro). The app retries with
  increasing delays and checks access again before sending pending work.
- Every edit is a database write and a notification, and every cursor move a notification. Fine for a team; a
  grid many people drag on at once will be slower than on a server that holds the grid in memory.
- A grid is read whole from Postgres when a window opens it. Grids of a few megabytes are fine; a very large one
  is slow to open, and one over 3 MiB cannot be brought in over HTTP.

The local council checks use dev login. They do not cover Vercel WebSockets under load, the packaged
desktop app or Google sign-in end to end.

## On a device: offline copies

The server holds the shared copy. IndexedDB keeps a working copy and the original values of records edited
offline, keyed by server, account and Grid, including on the built-in server. Earlier copies named by Grid
ID alone have no verified owner and stay separate. A different Grid version (`epoch`) also gets a separate
copy. Sign-out or clearing site data can lose unsent work.

On reconnect the client rechecks the signed-in account and Grid role. Only an editor of that same Grid
and epoch can send pending work. The client reads the server document first, then compares it with the
original and edited records (`apps/client/src/sync/reconnect.ts`).

- An offline rename and a teammate's resize can both survive. For two edits to the same field, a
  deletion on the server, or conflicting moves, the server wins. A card's position and its section
  move together. Yjs merges note text and shared cell maps.
- The waiting mark clears after the server's reply includes the reconciled update and its deletions.
  Older pending copies without original values cannot reliably merge independent fields.

For local browser checks use a disposable Rust server with dev login for `@normal.dev` and its CORS
allowlist set to the Vite origin. Set `CHATFORM_PORT` and `FOUNDATION_CLIENT_PORT`, then run
`node apps/chatserver/tests/grid-reconnect.mjs` and `node apps/chatserver/tests/grid-history.mjs`
from the repository root. `GRID_HISTORY_SHOTS` chooses a folder for synthetic screenshots.

## Moving a grid here, and back

`scripts/seed-chatserver.mjs`, tested on made-up data (`apps/chatserver/tests/seed.mjs`). **It has been
run once on a real grid against the live server (2026-12-25), on Josh's word for that grid, after a rehearsal on a local
server and without the trial in 1 below. Any other grid still waits for the list under "Blocked until".**
A grid opened from a kept file is refused for its history, which begins before the grid has its epoch.

- **Source**: one grid in a computer's Foundation data folder (`--from`, `--board`). The script takes one
  consistent snapshot with SQLite's `vacuum into` on a read-only connection (everything committed, the `-wal`
  included; nothing of a transaction in flight), checks it whole, and reads that. The server there may be
  running. Its rows and its files are never written (tested while another process writes, with the WAL held).
- **Destination** is the server named by `--to`. The script keeps the Grid ID unless given `--as`.
  Only the untouched `company` placeholder can give way to an import. Repeating a completed request
  leaves the imported Grid unchanged.
- **What goes** includes the document, epoch, membership and viewer restrictions, the retained Grid
  history and files referenced by the current Grid or that history. The script checks structured
  references such as media cards, file panels, table images and voice notes. A pasted URL gives no access.
  Unfinished uploads, missing or archived files, files belonging to another Grid and failed size or SHA-256
  checks stop the transfer.
- **What stays behind** includes local Huddle recordings, private meeting data, chat and agent
  conversations, cursor samples and the local timeline event log. Grid members can read past Grid
  content, including removed cards. Review that history as well as the current Grid before sending.
- **Limits** are 3 MiB for the current Yjs document, 3 MiB and 10,000 updates for the retained history,
  and 4 MiB for the complete JSON request including base64 and the file list. Each file travels separately
  and must fit in 4 MiB. The server allows 32 MiB of generated checkpoints per import. An oversized
  transfer stops with an error.
- **Who**: an admin of the destination, signed in for that run with Google as the app does. The session is held
  in memory and signed out at the end; nothing is written to disk but `--keep`.
- **Preview** without `--confirm` checks the source and prints sizes and counts locally. `--keep <file>`
  writes just the current Yjs document. With `--confirm` the script checks the destination's import
  capabilities before uploading. Files stay private until the Grid, roles, history and files commit together.
- **After**: the source is untouched and still works. It is now a second copy: edits on one do not reach the
  other. People must be told which one to use.
- **Use a separate test server for a trial.** `--as` changes the destination Grid ID. File IDs stay
  the same and cannot be claimed by a second Grid on that server, even after archive. The `company`
  Grid cannot be archived.
- **Reading back** with `--back <file> --to <server> --board <id>` saves only the current Yjs document.
  A same-epoch copy can merge it at the document level. There is no tested way to apply it to a running
  Foundation server. Files, roles and history do not come back.

### Blocked until

1. The server has run on Vercel in a preview with its own database (step 0 below): sockets past one time limit,
   two instances.
2. The return leg exists and is tested: the exported grid applied to a running Foundation server.
3. A person has read this section and said which grid, to which id, and who is told.

## Getting it live

For a new deployment, follow these steps in order.

0. **Try it on Vercel first, away from the team's server.** Local tests run two instances on one Postgres and cut
   sockets off on purpose (`a_window_cut_off_comes_back_on_another_instance_with_nothing_lost`), but they do not
   run Vercel's Rust runtime or its WebSockets (both beta), where a socket ends at the function's time limit and
   the next one may reach another instance. The grid socket uses the same upgrade (`axum` under
   `vercel_runtime`'s layer) and the same Postgres listener (`hub.rs`: one per instance, reconnecting) as
   ChatForm's `/chat`, which runs there today; that is a reason to expect it to work, not proof.
   **Unverified, and no script here can check it yet.** `tests/grids.mjs` and `tests/seed.mjs` reach only a
   server on this computer and sign in with the dev login, which a server on Vercel never offers. The check on a
   preview deployment (with **its own database**, never the team's) is by hand until someone writes one that
   signs in as the app does: two people in the desktop app, each choosing the preview's address in the server
   panel, on one grid for longer than one time limit (over five minutes), editing throughout, then a third
   opening it fresh; every edit must be on all three. A preview's database, its sign-in (a Google client that
   allows its address), its CORS origin and its protection settings are a person's to set.
1. **Deploy the server.** Server changes on `main` deploy to the team’s Vercel project. [Desktop-only changes](../apps/chatserver/README.md#keeping-a-huddle-live-during-releases) can leave the current server running. For environment changes, use *Redeploy* on the active server build. This checkout adds `grid_history` and `grid_import_media` at startup.
2. **Check it**: `https://foundation-chatserver.vercel.app/api/health` says `"serves": ["chat", "grids"]`, and
   `/api/capabilities` reports `timeline`, `gridImportMedia` and `gridImportHistory` as true.
3. **Settings on Vercel**: none new. It uses the Google client, allowlist, admins and CORS origin
   (`http://localhost:31440`, the app's window) that ChatForm already uses there.
4. **Bring the Form Industries grid in** (only once "Blocked until" above is done), once, from the computer that holds the real one, as an admin:
   `node scripts/seed-chatserver.mjs --from <data folder> --to <the server>` to see what would go, then the same
   with `--confirm`. Run the trial on an isolated server with its own database first.
5. **Everyone**: update the app, open the server panel (the pill beside Settings), **Company servers → Form
   Industries → Use**, and sign in with Google. Their own computer's grids stay on their computer's server; switch
   back with the same panel.

The other two routes to one shared server, both a full Foundation server, are in `docs/hosting.md`: on HyperForm,
and on the tailnet (Office and Cloud).
