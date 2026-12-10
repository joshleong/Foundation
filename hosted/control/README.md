# Control, hosted in a machine

Control (the sibling `Control` checkout, a Rust workspace) runs in a Kiri machine: `controld`
builds and serves there, four of its lists come out as CSV tables, and to-dos written in a
Foundation table go back in through Control's own API. Proven by hand on 2026-12-09 against
Control `518f9eb`, on Kiri 0.2.1 (WSL 2, Windows 11); the log is
`docs/evidence/2026-12-09_hosted-control/run.log`.

## What a person does

1. Press Start on a section's machine with this recipe (the loader's part: a person's press at the
   server's own computer; nothing here starts a machine).
2. Wait about five minutes for setup (below), once per machine.
3. Wire `projects`, `services`, `tools` or `todos` out of the machine into tables. Edit rows of a
   `todos` table (key, title, detail, area, status) and wire it to the machine's `in` port to add a
   to-do in Control or mark one done.
4. Control's own page is at the machine's port (`/`), once Control's web build is in the machine
   (see "The web page").

## The lists

Out (`export.mjs`, reads `GET /api/snapshot` and `GET /api/todos?all=1`):

| List | One row per | Why a table |
|---|---|---|
| `projects` | project in Control's registry (`control.toml`): kind, present, branch, head, dirty, ahead/behind, commits this week, open issues and PRs, CI | the company's repos side by side, to sort by dirty or behind and total the week's commits |
| `services` | local service Control watches (Foundation :4410, Vision Code, FactoryForm, Ollama…): address, up | which of the company's apps answer, as a column to filter on |
| `tools` | harness, model runtime, machine or build tool Control looks for: found, version, how it signs in, the next step | what a computer is missing, with the step to fix each |
| `todos` | to-do in Control, open, done or dismissed, with its key | the one list both sides write |

In (`import.mjs`): `todos.csv` with `key,title,detail,area,status`. Each row adds or rewords the
to-do named by `key` (Control upserts by key) and sets it `open` or `done`. Why this one: it is
the one thing in Control that is a person's own list, has an idempotent key and a route to write it,
and needs no repo, account or key. Rules the importer keeps:

- A row without a key is refused (line and reason printed, exit 1); the rest still apply.
- A row whose words and status already match is left alone: the same file twice changes nothing.
- Words only. A Control to-do can carry a runnable action (a terminal line, a URL, a setup step);
  the importer never sets one, and ignores any other column.
- Nothing is deleted: a row missing from the file leaves its to-do as it is.
- Every to-do it writes says `created_by: foundation` in Control.

Not chosen: runs and plan moves (each makes a git worktree of a checkout the machine does not
have, and a run starts a paid or subscription harness), people (a person's data), brain goals (they
need the person's own transcripts to mean anything).

## The recipe

`hosted.json`, in the loader's shape. **Optional fields this recipe adds** (the loader may ignore
or adopt them):

- `source`: `{ "sibling": "Control", "git": "HEAD", "to": "/src/control" }`. Control's repo is
  private, so the machine cannot clone it: the loader makes `git -C <sibling> archive --format=tar
  --prefix=control/ HEAD` and puts it into the machine at `/src` with the Engine API's
  `PUT /containers/{id}/archive?path=/src` (what `docker cp - machine:/src` does; it works on Kiri
  0.2.1). Never build in the sibling folder.
- `files`: where the recipe's own files go in the machine, `/foundation/recipe` (`export.mjs`,
  `import.mjs`, `forward.mjs`, `hosted.json`), by the same archive route.
- `egress`, `setup_minutes`: what setup needs and how long it took.
- `env`: what the exporter and importer read (they default to these values).

Image `ubuntu:24.04`. The machine needs **node 18+** (Ubuntu's `nodejs` package, installed by
setup) for the exporter, importer and forwarder; no npm packages.

`setup`, in order, each line exactly as run:

1. `apt-get install … build-essential pkg-config libssl-dev ca-certificates curl nodejs` (74 s
   with lines 2 and 3)
2. rustup with no default toolchain
3. `rustup toolchain install` in `/src/control`: Control's `rust-toolchain.toml` picks 1.99.1 (and
   its wasm target, clippy, rustfmt)
4. `cargo build -p controld --locked`: `cargo fetch` 22 s, the build 2 min 46 s (8 cores). The
   cargo registry stays in the machine (`/root/.cargo/registry`, 933 MB), so a rebuild fetches
   nothing.
5. install the `control` binary, make `/var/lib/control` (Control's home: its SQLite store and its
   token) and the in/out folders.

Setup is about 5 minutes and 3.3 GB (registry 0.9, toolchain 0.7, `target` 1.6).

`start`: `control serve --port 7716` in `/src/control` (so it reads `control.toml` there), with
`CONTROL_HOME=/var/lib/control`, then `node forward.mjs 7717 7716`. `controld` binds 127.0.0.1
only (`crates/controld/src/lib.rs`, `listen`), and a port the engine publishes reaches the
container's own interface, not its loopback, so `forward.mjs` passes 7717 to it. Control still
answers only a loopback Host and a token: through the forward, `GET /api/snapshot` unsigned is 401
and a `Host: control.example` is refused ("Control answers on loopback only"). Health:
`GET /api/health` → `{"name":"control","ok":true,"version":"0.1.0"}`, no sign-in.

## What the loader must provide

- **The source and the recipe files** into the machine, as above, before setup.
- **Egress during setup** (apt, rustup, crates.io, `github.com/anomalyco/rune` for the patched
  crates). None after: `controld` serves with no way out.
- **The port**: publish container 7717 on the host's 127.0.0.1 (any host port), as machines already
  do. Never run this recipe with host networking: `forward.mjs` binds 0.0.0.0, which on a host
  network (and WSL's mirrored mode) is this computer's LAN.
- **When to run the exporter**: after `start` answers health, then after each importer run, and on
  a person's refresh (the snapshot is cheap: Control measures in the background). Each file is
  written whole and renamed, so a reader never sees half a CSV.
- **When to run the importer**: when a person changes what is wired to the machine's `in` port,
  after `/foundation/in/todos.csv` is written. Exit 1 means a row was refused; its stdout names the
  line and why. Then run the exporter.
- **Nothing secret crosses**: the exporter and importer read Control's token from
  `/var/lib/control/token` inside the machine; it never leaves it and is in no CSV, log or env.

## Proven, with the commands (all in run.log)

Machine 1 (`machine-control-hosted`, `--network host`, see the wall below):

```
$ curl -s -i http://127.0.0.1:7716/api/health          # from the Windows host
HTTP/1.1 200 OK
{"name":"control","ok":true,"version":"0.1.0"}
$ node /foundation/recipe/export.mjs
projects.csv  14 rows
services.csv  5 rows
tools.csv  11 rows
todos.csv  0 rows
$ node /foundation/recipe/import.mjs                   # sample/in-todos.csv
line 2  foundation:hosted-control-1  applied  open
line 3  foundation:hosted-control-2  applied  done
$ node /foundation/recipe/import.mjs                   # the same file again
line 2  foundation:hosted-control-1  unchanged  open
line 3  foundation:hosted-control-2  unchanged  done
$ curl -H "authorization: Bearer …" /api/todos?all=1   # read back from Control
1  foundation:hosted-control-1  open  foundation  Check Control's hosted recipe in a section
2  foundation:hosted-control-2  done  foundation  Wire Control's services list to a section
$ node /foundation/recipe/import.mjs                   # sample/in-todos-2.csv
line 2  foundation:hosted-control-1  applied  done
line 3  foundation:hosted-control-2  applied  done
line 4  -  refused: no key
```

…and the exporter's `todos.csv` carries each change (the reworded title, both done), and Control's
own events show `todo.added` / `todo.done` for each.

Machine 2 (`machine-control-hosted-bridge`): machine 1 committed to an image and run on Kiri's
default bridge with `-p 127.0.0.1:17717:7717`, as Foundation runs machines, started by the recipe's
own `start` line: health 200 through the published port, unsigned snapshot 401, a foreign Host
refused, exporter and importer the same as above.

`sample/` holds real output: `tools.csv` and `todos.csv` whole, `projects.csv` and
`services.csv` cut to rows that name only Control, Foundation, Rune, Vision Code and Ollama
(Control's registry names private projects). `in-todos.csv` and `in-todos-2.csv` are the two files
the importer was given. In the machine no checkout is present, so every project says
`present=false` with no git or GitHub columns, and `services` says what the machine can reach
(on the bridge, nothing: its loopback is its own).

## The web page

`web/dist` is not in Control's git (it is built by `cargo xtask web-build`, which needs
`wasm-bindgen-cli` and builds the Rune interface for wasm: not tried here). With the host's own
built `C:\Dev\Control\web\dist` copied into machine 2, `controld` served it, a person's single-use
sign-in link opened it, and the page drew Today from the machine's snapshot
(`docs/evidence/2026-12-09_hosted-control/control-web-through-machine-port.jpg`). Unproven: the
canvas kept saying "Connecting…" in the bottom bar and a click on Projects did not change page in
the browser pane, and at an 800×600 pane the wasm panicked (`min > max … min = 2.5, max = 0.0`,
`core/src/num/f32.rs`); at 1440×900 it drew. A recipe that wants the page needs a `web-build` step
or the built folder from the loader.

## The walls

1. **Kiri's bridge network has no way out on this computer.** In a bridge machine,
   `apt-get update` failed: `Could not connect to archive.ubuntu.com:80 (185.125.190.82), connection
   timed out` (and every mirror), and `bash -c 'echo > /dev/tcp/1.1.1.1/443'` times out. DNS
   answers; TCP does not. The same image with `--network host` reaches everything. Likely cause, not
   proven: `%USERPROFILE%\.wslconfig` sets `networkingMode=mirrored` (for HomeForm), and Kiri's
   bridge NAT does not work under it. So setup ran in a host-network machine, and the bridge form
   was proven from its committed image. For the loader: a bridge machine's setup fails here until
   that is fixed; a built image (or a setup step with egress) is the way round. Not changed: the
   WSL config is the person's.
2. **Host networking reaches the host's loopback.** In machine 1 Control saw Windows' own
   Foundation (:4410) and Ollama (:11434) as up. That is why the recipe runs on the bridge, and why
   `forward.mjs` must never run on a host network.
3. **`docker cp` from Git Bash** mangles `/src` into `C:/Program Files/Git/src` unless
   `MSYS_NO_PATHCONV=1`; not a Kiri issue, but cost a run.

## Off without a key (every key unset)

No model key, GitHub sign-in or subscription harness is in the machine, so these are off: agent
runs (Claude, Codex: not installed, and they sign in with a subscription), T3 threads, GitHub issues,
PRs and CI (no `gh`), the AI lab and its evals and camera descriptions (no Ollama in the machine),
talk and voice drafting, the subscription hub, FactoryForm hosting, firmware, cameras and devices
(no hardware). The lists above need none of them.
