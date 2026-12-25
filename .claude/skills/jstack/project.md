# This project: Foundation

Form Industries' company brain: a shared, zoomable grid where people, apps and agents work on
cards, sections and wires. Josh directs.

## Read first

`CLAUDE.md` (the invariants, and the two lines of the build), `SPEC.md` §3 (status) and §7 (known
issues) for the area, `DESIGN.md` for anything drawn, and the area's doc in `docs/`
(`timeline.md`, `chatform.md`, `server.md`, `hosted-apps.md`, `flowform-transport.md`, …). Those
rules outrank this skill. Where jstack and a rule disagree, the rule wins.

If the work is a plan-board card (`docs/plan.json`), move it to Doing before the first edit, in
the file. Writing the board to GitHub (`npm run plan:push`) waits for Josh's word. The
top card in Next is the default work, unless a SPEC §7 issue is worse.

This project's own chapters are installed beside this file:

- `project/design.md`: the tokens, where each surface is drawn, the rules a design keeps here, and
  how an owner's review becomes a rule.
- `project/playbooks/board.md`: putting work on the plan board as cards another agent can pick up.
- `project/playbooks/host.md`: one of the company's apps in a machine in a section, its data out
  and in.
- `project/playbooks/swarm-stage.md`: a swarm of agents building grids on a stage, filmed and kept,
  and the ground rules for many builders in this repository.

Pick them as you would a core playbook: work for others to pick up is `board`; a company app run
inside a section is `host`; many agents asked for by the owner is `swarm-stage`, with each builder
on `feature`, `design` or `host`.

## Layers

- A board's shape lives once, in `packages/protocol`. The server (`apps/server`) parses at the
  route or the socket and trusts inside. The client (`apps/client`) draws what it is given.
- Two lines live in this tree, and a build is one or the other (`apps/client/src/backend/line.ts`).
  **Foundation** is the default: its own server, the shell in `apps/client/src-tauri`, released by
  every push to `main`. **Foundation Beta** is the flowform-server line: the shell in
  `apps/beta/src-tauri` and the client built with `VITE_BACKEND=flowform` (`--mode beta`), built
  by hand (`desktop-beta.yml`; `docs/flowform-transport.md`). A change to one leaves the other as
  it was: gate on `FLOWFORM`, never on "in the desktop app".
- Tokens live in `packages/ui/src/tokens.css`.

## Rules that bind

- **The invariants in `CLAUDE.md` hold through every step,** and each has its test in
  `apps/server/test`: the board's (one schema, writes name their board, `request_id`, `confirm`,
  archived uploads, hashed session tokens, viewers cannot write, an agent's identity and
  credentials from the seat, `run_code` only in the isolate, sealed model keys, reasoning not
  shared once a run read beyond the grid), `placed.test.ts`, `section-archive.test.ts`,
  `kept-grids.test.ts`, ChatForm's (`chat*.test.ts`), the timeline's (`timeline.test.ts`), the
  network's (`network.test.ts`) and the geocoder's (`geocode.test.ts`). A cleanup that moves a
  write path, a route or a tool keeps its `request_id`, its `confirm`, its viewer check and its
  person-only gate. A test that pins an invariant is never edited to make a change pass.
- **A person's press stays a person's.** Starting a machine, a council session, a paid call or
  anything that leaves Foundation is never done by an agent, a token or a timer, in the product or
  in a builder's hands. Checks use the scripted agent runtime and stand-ins, and spend nothing.
- **The repository is public.** Never commit `.private/`, a token, a sealed key, a person's data
  or anything under `data/`. A commit message, a doc, a plan card or an issue never describes an
  unfixed security gap; an open gap goes in `.private/`. Evidence is public too: read a log before
  committing it and run `npm run check:security` on it.
- **What waits for Josh's word:** a push (a push to `main` is a desktop release), a merge,
  `npm run plan:push` (it writes public GitHub issues), deleting data and messaging anyone. When he
  has said it ("push", "merge into main"), do it without asking again: merge by fast-forward, push,
  and say in one line what was not checked (the packaged app). His word covers the work of that
  request, not the next one.
- **The checkout at `C:\Dev\Foundation` is shared with other sessions.** Work in a worktree of your
  own (`git worktree add ../Foundation-<slice> -b <card-id> main`) and leave another session's
  unsaved edits alone. A worktree an agent is given starts from `origin/main`: its first step is
  `git merge --ff-only main`, and it reports HEAD. Browser checks run on moved ports
  (`E2E_SERVER_PORT`, `E2E_CLIENT_PORT`, `E2E_SLACK_PORT`, `E2E_MESHY_PORT`, `E2E_APP_PORT`,
  `E2E_T3_PORT`).
- Other repositories (`C:\Dev\Creation`, `Control`, `Vision`, the Data Room) are siblings: never
  written from here and never built in place.

## Gates

Run the ones the change touches, in this order, and fix before moving on:

- **Base, every change:** `npm install && npm test && npm run typecheck`. A red build is the
  session. A failing test at the base is reported in one line, not fixed silently.
- **Before a commit:** `npm run check` (it adds `check:security` on the diff).
- **Server:** the route or tool's test in `apps/server/test`, including the invariant tests for the
  area.
- **Interface:** tokens only; the component on `#/design` first; `npm run dev`, open
  http://localhost:1430 (`?rafshim` in a hidden or headless pane), and look in day and in night.
  Then the `design` playbook's look. See "Design".
- **Behaviour across people, layouts or frames:** the matching spec in `apps/client/e2e`
  (`npm run e2e -w @foundation/client -- <spec>`). The suite runs on its own server and data: two
  people, sections moved and split, voice, layouts, the perf trace.
- **A surface that animates:** `PERF_GPU=1 npm run e2e -w @foundation/client -- frames` holds every
  surface to 60 fps on this machine's GPU; add `E2E_BUILD=1` for the production build.
- **The plan:** `npm run plan:check` after any change to `docs/plan.json` (and the plan's test in
  `npm test`).
- **The release path:** a push to `main` builds and releases the Foundation desktop app; Foundation
  Beta is built by hand (`desktop-beta.yml`). Neither runs locally, so a change to how the app is
  bundled or started runs `E2E_BUILD=1` and says the packaged app was not checked.
- **Docs:** SPEC §3 status and §7 say what is now true, in the same change. A new route, tool or
  setting is in the area's doc.

## Driving the app

- **As a person, in a browser:** `npm run dev`, then http://localhost:1430 (`?rafshim` in a hidden
  or headless pane). The design page is `#/design`.
- **As the browser suite:** `npm run e2e -w @foundation/client -- <spec>`, on its own server and
  data; in a shared checkout set the moved ports named under "Rules that bind".
- **As a server test (the cheapest repro for anything the server decides):**
  `node --test --import tsx test/<file>` in `apps/server`. The server's tests are node's own
  runner, not vitest.
- **As an agent calling the tools over HTTP:** start a scratch server with
  `node scripts/swarm-stage.mjs` (`project/playbooks/swarm-stage.md`): its own data folder, a
  grid, a throwaway token and `?as=<name>` on the tools route. Tokens stay in the stage's file and
  never go into a prompt or a commit.
- **Never started by an agent:** a machine, a council session, a paid model call. Use the scripted
  agent runtime and the stand-ins.

## Design

- **The contract:** `DESIGN.md` (it outranks this skill; §5 Card chrome is the standard every card
  keeps; §9 is the checklist for any new interface). Tokens in `packages/ui/src/tokens.css`, shown
  live on `#/design`.
- **The rules a test enforces:** never a hex or `rgba()` in a component
  (`apps/client/test/design.test.ts`; its allow-list may only shrink); the section lines
  (`apps/client/e2e/section-lines.spec.ts`); a table's picks (`apps/client/e2e/table-sheet.spec.ts`,
  `apps/client/test/table-sheet.test.ts`); the way back from an overlay (`e2e/way-back.spec.ts`).
- **Specimen and capture:** the component on `#/design` first, then the running app at
  http://localhost:1430 in day and in night, at 100 % and zoomed out to 50 %; a panel at 260,
  400 and 560 px; close-ups at 2× of every state a pick or a line can be in.
- Roles to tokens, where each surface is drawn, the rules of a design here and how a review becomes
  a rule: `project/design.md`.

## Instruments

For a handoff between modes, use a kept grid. Move one object, switch modes and return to the
first view. Compare IDs, positions and the selection with the original. Check the layout rules
in `packages/protocol/src/layout.ts` and the client cases in `apps/client/test/section-modes.test.ts`.
For collaboration, inspect the same event from a second authorized session. For playback,
seek to it after a later edit and verify the content and view as they were at that time.
Keep local, hosted and recorded evidence separate.

What the `improve` playbook can run here: the e2e suite (`npm run e2e -w @foundation/client`), the
frame run (`PERF_GPU=1 … -- frames`), the raw-colour allow-list in `apps/client/test/design.test.ts`
(a ratchet), `npm run check:security`, `npm run plan:check`, and a swarm on a stage
(`project/playbooks/swarm-stage.md`), whose agents report what the tools could not do.

## Records

- Evidence in `docs/evidence/<date>_<slice>/` (pictures in day and night, logs, films).
- `SPEC.md` §3 and §7 say what is now true.
- The plan board, `docs/plan.json`, mirrored to GitHub issues by `npm run plan:push` and shown in
  the app under Settings → Plan. Columns: `next`, `doing`, `review`, `backlog`, `needs-you`. Move a
  card to Doing when it starts and to Review or Done when it is checked. Prefer finishing a card in
  Review to starting a new one.
- `DESIGN.md`: the owner's review, dated and quoted, in the row for that surface.
- Kept grids in `docs/grids/` (`npm run grid:keep`, `npm run grid:open`).

## Commits

One plain sentence of what changed for a person, as in `git log`, saying how it was checked, by
`writing.md`. Small and ordered: subtraction first. Each commit passes `npm test` and
`npm run typecheck` on its own, and `npm run check` before it is made. Commit only when the person
asked; push and open a PR only when they asked for that (see "Rules that bind").

## The jstack source

`C:\Dev\jstack`. Install with `node install.mjs C:\Dev\Foundation --project foundation`; check with
`--check`. A rule learned here goes to the source: this file, `projects/foundation/…`, or the core
when it holds everywhere. Never edit the installed copy.
