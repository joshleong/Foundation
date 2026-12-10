# Vision · WoodForm, hosted in a machine

A Foundation section runs Vision's browser edition in a Kiri machine and holds one **WoodForm project**: an organiser for a drawer or a cabinet, cut from sheet on a 3-axis router (Vision's `packages/woodform`, ADR-151). Four lists come out as tables; one comes back in.

| Out (`/foundation/out`) | One row per |
|---|---|
| `parameters.csv` | value a person may set: the name, the space (width, depth, height), the clearance, the cutter, each stock's measured thickness and sheet size |
| `cutlist.csv` | kind of part to cut: how many, length, width, thickness, stock, what is cut into it |
| `sheets.csv` | sheet the parts are nested on: stock, how full, its draft G-code programs and their cutting minutes |
| `checks.csv` | check WoodForm makes of the design: ok, warn or fail, in words |

| In (`/foundation/in`) | What it does |
|---|---|
| `parameters.csv` | rows of `name,value` (the exported list, edited) written into the project through WoodForm's own schema |

Every number is Vision's own: the exporter calls `partsOf`, `cutList`, `nestParts`, `sheetPrograms` and `checkDesign` from Vision's package, as Vision's WoodForm view and its Foundation tool (`tools/foundation-tool/woodform.ts`) do. The sample in `sample/` is WoodForm's own "Workshop drawer" starting design, nothing private.

## Why WoodForm

It is a real project type with data worth sorting and totalling (a cut list, sheets and their cutting time, checks), its project is one small JSON file (`vision.woodform/1`), and all of it is plain TypeScript that runs under Node with no GPU, display, key or network. Its view also runs in the browser edition, so the machine's port shows it.

Ruled out: SolidCraft (`vision:solidcraft --web` builds a third-party Rust/WebAssembly app with cargo and trunk from GitHub: a toolchain, a clone and minutes of build for a CAD editor whose data isn't tables); ModelForm's drone package (`tools/export-foundation-project.ts`: real, but its CFD pass is heavy and its lists are already Vision's Foundation tool); the Archive (`apps/web`: needs Supabase); the desktop shell (Tauri, a display).

## What a person does

1. In a section, choose **Vision** from the hosted apps and press **Start** (at the server's own computer). The machine starts, Vision's code is copied in, setup runs once, and the page opens on the machine's port.
2. Four tables fill from `export.mjs`. Edit a cell of **parameters** (say the height, or the birch ply's measured thickness).
3. The loader writes that table to `/foundation/in/parameters.csv` and runs `import.mjs`, then `export.mjs`: the cut list, sheets and checks change with it.

## The recipe

`hosted.json` follows the loader's shape. **Optional fields added here**: `source` (which of Vision's files to `git archive` from the sibling checkout, where they go in the machine, and where the recipe's own files go) and `env` (the four paths both scripts read). `title` says WoodForm.

- `image`: `node:22-bookworm` (Node 22.24.0, npm 10.9.9). Both scripts need **Node ≥ 22.18**: Vision's `tools/foundation-tool/hooks.ts` uses `module.registerHooks` and Node's own type stripping to load the packages' TypeScript. They print Node's one-line `ExperimentalWarning` on stderr; the answer is the JSON line on stdout.
- `setup[0]`: `npm ci --workspace @pacific/vision --ignore-scripts --no-audit --no-fund` (226 packages, 441 MB, 10 s on this connection). No install script runs.
- `setup[1]`: makes `/work/project.woodform.json` from the `workshop` starting design if there is none.
- `start`: `npx vite --host 0.0.0.0 --port 1420` in `apps/vision` (Vite 7.3.6 ready in 185 ms, about 310 MB resident).
- `exporter` and `importer`: exit 0 and one JSON line; exit 2 and `{ "error": "<a sentence>" }` on a refusal, and nothing is written.

The importer keeps every earlier project file under `/work/history/` (never deleted), writes the new one whole, adds a step to the design's own `trail` ("Values set from a Foundation table", what changed), and changes nothing when the values are already the project's. A name it doesn't know, a value that isn't a number, or a design WoodForm's schema refuses is refused whole.

## What was proven (2026-12-09, Kiri 0.2.1)

The full log is `docs/evidence/2026-12-09_hosted-vision/run.log`; the picture is `woodform-through-machine-port.png` beside it.

- **Vision ran inside a Kiri machine and answered from the host**: `curl http://127.0.0.1:42068/` → `HTTP 200, 647 bytes`, `<title>Vision · Pacific Futures Studio</title>`, 2 s after start. In the browser, through that port, Vision's Model view opened WoodForm and drew the Workshop drawer in 3D ("596 × 436 × 108 mm organiser · 572 × 412 × 96 usable": the same numbers the exporter's `checks.csv` gives).
- **Exporter**: `{"rows":{"parameters":12,"cutlist":9,"sheets":2,"checks":10},"sheets":2,"fail":0,"warn":0}`.
- **Round trip**: `height,160` and `stock.birch-ply-12.thickness,11.6` into `/foundation/in/parameters.csv` → `"changed":[{"name":"height","from":130,"to":160},{"name":"stock.birch-ply-12.thickness","from":12,"to":11.6}]`; the project's hash changed, one file in `history/`, the trail step there. The exporter after it: walls 96 → 126.4 mm wide, every birch part 12 → 11.6 mm, the birch sheet 12 → 9 parts and 27.1 → 23.7 cutting minutes, the space check "596 × 436 × 138 mm outside".
- The same file again: `"changed":[]`, still one history file. `height,-5`: refused ("space.h: Too small"), hash unchanged. `colour,red`: refused with the list of names it has, hash unchanged.
- **Today's `in` port** (`apps/server/src/machineio.ts` writes `/foundation/in` as one file, a table as one line of JSON rows): `[["name","label","value","unit"],["clearance",…,18,"mm"]]` → `"changed":[{"name":"clearance","from":22,"to":18}]`.

Setup from nothing: 35 s on this computer once the install exists (archive 1 s, copy 1 s, node_modules in 3 s, project 1 s, Vite up 2 s); the install itself 10 s. The first page load then takes about 10 s while Vite transforms the app, and opening WoodForm about 8 s more.

## The walls

- **Kiri's machines have no way out on this computer.** DNS answers, but nothing connects (`curl -4 http://1.1.1.1/` times out): Kiri's bridge `172.20.0.0/16` (`kiri0`) has no NAT rule, while Docker Desktop's bridges have theirs (WSL's networking is `mirrored` here). So **`setup[0]` (npm ci) has not run inside the machine.** It ran in the Ubuntu-24.04 WSL distro's own scratch folder (`~/hosted-vision-scratch`, the same Node 22.24.0 linux-x64 checked against nodejs.org's SHASUMS256, the same archive and lockfile), and its `node_modules` were copied into the machine. Everything else ran in the machine. Nothing on this computer's network was changed: a NAT rule for `kiri0` is a person's call (or Kiri's to fix).
- **The page does not read the hosted project.** Vision's browser edition keeps WoodForm designs in the browser's own storage (`apps/vision/src/woodform/store.ts`), so the page shows WoodForm working, but not `/work/project.woodform.json`. The tables are the project's; the page is Vision beside them. Unproven: a design moving between the two.
- **Vite's dev server**, not a production build, serves the page (a `vite build` of the whole app in a 2 GB machine was not tried). It serves the files under `/vision`; that copy holds no `.env`, `certs/` or `keys/` (the archive list names what goes in), and the port is published on 127.0.0.1 only.
- **Off without a key** (none is set, none was used): the Archive's cloud (no `SUPABASE_URL`), Vision's agents and anything that calls a model, sign-in and sync. WoodForm needs none of them.
- **Kiri leaves killed processes as zombies** (seen: `[npm ci] <defunct>` after a kill): the keep-alive loop as PID 1 does not reap them. Known (SPEC §7, plan *kiri-exec-bugs*).
- **Seen in Vision, not fixed here**: in the Workshop drawer, setting the birch ply's measured thickness from 12 to 11.6 mm makes the dividers stop 0.8 mm short of the wider usable space; WoodForm's checks then say "3 dividers make 1 compartment" (was 4) and still `ok`, and the tabs and wedges leave the cut list. That is WoodForm's own answer; it may want a warning.

## What the loader must provide

1. **The source**: `git archive` of `source.archive` from the sibling Vision checkout (never Vision's working folder in place), copied into the machine and unpacked at `source.into` (`docker cp`, the Engine API's `PUT /containers/{id}/archive`, works on Kiri 0.2.1). Then `hosted.json`, `export.mjs` and `import.mjs` into `source.recipe` (`/foundation/hosted`).
2. **A keep-alive command.** `node:22-bookworm` is not one of `machines.ts`'s distros, so it would start with the image's own `node`, which exits at once. Give it the same `KEEP_ALIVE` loop.
3. **A network for `setup[0]`**, or a prepared `node_modules` (see the first wall).
4. **The env** in `env`, and Node's output read as: the last stdout line is JSON; stderr is warnings.
5. **Out as a folder.** `machineio.ts` today reads `/foundation/out` as one file. The exporter writes a folder of four CSVs there (and refuses if `/foundation/out` is a file): each file to its own table. `in` works either way: a folder with `parameters.csv`, or the single file `machineio.ts` writes today (CSV text, or a table's rows as JSON).
6. **The order**: write `in`, run the importer, run the exporter, read `out`. Neither script runs on a timer; a person's change to a table is what starts it.
7. Port 1420, health `/` (200 within about 2 s of start); 2 GB and 2 CPUs were enough.
