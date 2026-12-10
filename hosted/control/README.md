# Control, hosted

Control's daemon (`controld`, from the sibling `Control` checkout, a Rust workspace) built and served in a machine
through Foundation's loader (`docs/hosted-apps.md`): four of its lists come out as tables, and to-dos written in a
Foundation table go back in through Control's own API.

Run through the loader on 2026-12-10, on Kiri 0.2.1, against Control `518f9eb`: laid from a section's VM menu as the
dev person, Start pressed, the image prepared and Serving in 5 min (5 min 50 s the first time), `todos` and `tools`
pulled into tables (`services` and `projects` too, after the film: Control's registry names services and projects
that aren't public, so neither is in a picture), a to-do typed into the `todos` table and sent, read back out of Control, its status
changed to done in the table, read back done. `docs/evidence/2026-12-09_hosted-control/` (`run.txt`, the pictures,
`control-through-loader.webm`).

## What a person does

1. On a section's foot bar, **VM → Host an app → Control**. The machine card and a page card are laid; nothing runs.
2. **Start Control** on the machine card (a person's press at the server's own computer). The first Start prepares the
   image (about 6 minutes: apt, rustup, Control's pinned toolchain, `cargo build -p controld`); a later Start of the
   same recipe and the same Control commit finds it and serves in seconds.
3. Once it says **Serving**, **Pull into a table** on any of `projects`, `services`, `tools`, `todos`.
4. **Wire a table…** into `todos`. Control starts with no to-dos, so its pulled `todos` table is empty: type the
   header `key,title,detail,area,status` and a row under it (or wire any table with those columns). Each change is sent;
   the table then follows Control's own list, with its ids and times.

## The lists

Out (`export.mjs`, reads `GET /api/snapshot` and `GET /api/todos?all=1`, signed with the token Control keeps in its home
inside the machine):

| List | One row per |
|---|---|
| `projects` | project in Control's registry (`control.toml`): kind, present, branch, head, dirty, ahead/behind, commits this week, open issues and PRs, CI. In the machine no checkout is present, so every project says `present=false` with no git or GitHub columns |
| `services` | local service Control watches: address, up (from the machine, nothing answers: its loopback is its own) |
| `tools` | harness, model runtime, machine or build tool Control looks for: found, version, how it signs in, the next step |
| `todos` | to-do in Control, open, done or dismissed, with its key |

In (`import.mjs`): `todos.csv` with `key,title,detail,area,status`. Each row adds or rewords the to-do named by `key`
(Control upserts by key) and sets it `open` or `done`. A row without a key is refused (its line and why printed, exit
1; the card says so); a row that already matches changes nothing; only words are written (a to-do's runnable action is
never set, other columns are ignored); nothing is deleted; every to-do written says `created_by: foundation`.

Not chosen: runs and plan moves (each makes a git worktree of a checkout the machine does not have, and a run starts a
paid or subscription harness), people (a person's data), brain goals.

## The recipe

`hosted.json`, in the loader's contract and nothing else:

- `sibling: Control`, `image: ubuntu:24.04`, `exclude` Control's `docs/evidence`, `.claude`, `.agents`, `.github`.
- `setup` (in `/foundation/app`, the copy of Control's committed tree, in the builder on the engine's host network):
  apt (`build-essential pkg-config libssl-dev ca-certificates curl nodejs`, Ubuntu's Node 18 for the scripts); rustup
  with no default toolchain; `rustup toolchain install` (Control's `rust-toolchain.toml`: 1.99.1); `cargo build -p
  controld --locked` (3 min of the prepare at 2 CPUs and 2 GB); the `control` binary installed and the build,
  registry and git caches removed, so the image is 1.5 GB.
- `start`: `control serve --port 7716` with `CONTROL_HOME=/var/lib/control`, in the background, its log at
  `$FOUNDATION_HOSTED/controld.log`, then `node $FOUNDATION_HOSTED/forward.mjs 7717 7716`. `controld` binds 127.0.0.1
  only, and the published port reaches the container's own interface, so `forward.mjs` passes 7717 to it byte for
  byte. Control still answers only a loopback Host and its token: through the published port, `/api/health` answers,
  `/api/snapshot` unsigned is 401.
- `port: 7717`, `health: /api/health`.

The exporter and importer read `CONTROL_URL` (default `http://127.0.0.1:7716`) and `CONTROL_HOME` (default
`/var/lib/control`); the loader sets neither, and the defaults are what `start` uses. The token stays in the machine.

`sample/` is real output from the hand run of 2026-12-09: `tools.csv` and `todos.csv` whole, `projects.csv` and
`services.csv` cut to rows that name only public projects and services (Control's registry names private ones; for
the same reason the `projects` and `services` tables were pulled after the film and are in no picture).

## What it doesn't do

- **No page.** `web/dist` is not in Control's git (it is built by `cargo xtask web-build`, wasm-bindgen and the Rune
  interface for wasm: not in this recipe), so `/` answers 404 and the page card beside the machine is blank. The tables
  are the way in. A hand run with a host-built `web/dist` copied in drew Today (`control-web-through-machine-port.jpg`).
- **Off without a key** (none is in the machine): agent runs, T3 threads, GitHub issues, PRs and CI, the AI lab, talk
  and voice, the subscription hub, FactoryForm hosting, firmware, cameras and devices. The lists above need none of them.
- **Never on a host network.** `forward.mjs` binds 0.0.0.0; the loader runs the machine on the engine's bridge with its
  port on 127.0.0.1 only. Only setup runs on the host network, in the builder, and `start` never runs there.
