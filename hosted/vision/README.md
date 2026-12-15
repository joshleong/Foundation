# Vision · WoodForm, hosted

Vision's WoodForm, from the sibling `Vision` checkout's committed tree, in a machine through Foundation's loader
(`docs/hosted-apps.md`), holding one **WoodForm project**: an organiser for a drawer or a cabinet, cut from sheet on a
3-axis router (Vision's `packages/woodform`, ADR-151). The machine serves **WoodForm's editor** (`editor.mjs`) on the
page card beside it, wired to it both ways; four lists come out as tables; one goes back in.

**2026-12-13, the editor.** Vision's own browser edition used to be the page: in the page card's frame (no origin of
its own) it stopped at its first read of `localStorage`, and it kept its designs in the browser anyway, never the
machine's project. `editor.mjs` is a small page of the recipe's own, served by Node in the machine from the project
file: the organiser drawn from above from Vision's own `partsOf` (each part where WoodForm places it, a tray's pockets
cut in), its outside size, sheets and cutting time, its values as fields and its checks. It writes nothing: an edit is
said to the grid through the frame's bridge as rows of `name,value`, the page card's `parameters` wire carries them
into the machine's `parameters` port, the loader writes them and runs `import.mjs`, and the editor reads the project
again. Run on Kiri 0.2.1 on a scratch server against Vision `310bf4df`: height 130 → 160, then width 640 → 760,
each typed in the editor and drawn again from the machine about 5 s later (`docs/evidence/2026-12-13_woodform-kiri/`).

Run through the loader on 2026-12-10, on Kiri 0.2.1, against Vision `cbc5b6b4`: laid from a section's VM menu as the dev
person, Start pressed, prepared (copy, `npm ci`, the project made) and Serving 63 s later, all four lists pulled into
tables, the `parameters` table wired back into `parameters`, the height changed from 130 to 160 in the table, sent
(`changed: height 130 → 160`), and read back out: `parameters` says 160, the cut list's front and back walls went from
96 to 126 mm wide, and the space check says 596 × 436 × 138 mm outside. `docs/evidence/2026-12-09_hosted-vision/`
(`run.txt`, the pictures, `vision-through-loader.webm`).

| Out | One row per |
|---|---|
| `parameters` | value a person may set: the name, the space (width, depth, height), the clearance, the cutter, each stock's measured thickness and sheet size |
| `cutlist` | kind of part to cut: how many, length, width, thickness, stock, what is cut into it |
| `sheets` | sheet the parts are nested on: stock, how full, its draft G-code programs and their cutting minutes |
| `checks` | check WoodForm makes of the design: ok, warn or fail, in words |

| In | What it does |
|---|---|
| `parameters` | rows of `name,value` (the exported list, edited; `label` and `unit` are ignored) written into the project through WoodForm's own schema |

Every number is Vision's own: the exporter calls `partsOf`, `cutList`, `nestParts`, `sheetPrograms` and `checkDesign`
from Vision's package, as Vision's WoodForm view and its Foundation tool (`tools/foundation-tool/woodform.ts`) do. The
sample in `sample/` is WoodForm's own "Workshop drawer" starting design, nothing private.

## Why WoodForm

A real project type with data worth sorting and totalling (a cut list, sheets and their cutting time, checks); its
project is one small JSON file (`vision.woodform/1`); all of it is plain TypeScript that runs under Node with no GPU,
display, key or network. Ruled out: SolidCraft (a third-party Rust/WebAssembly build from GitHub for a CAD editor whose
data isn't tables), ModelForm's drone package (its CFD pass is heavy), the Archive (`apps/web`: needs Supabase), the
desktop shell (Tauri, a display).

## The recipe

`hosted.json`, in the loader's contract and nothing else:

- `sibling: Vision`, `image: node:22-bookworm` (both scripts need Node ≥ 22.18: Vision's
  `tools/foundation-tool/hooks.ts` uses `module.registerHooks` and Node's own type stripping).
- `exclude`: Vision's committed tree is 6.7 GB, nearly all of it `docs/evidence` and `docs/inbox`; those, `certs`,
  both `src-tauri` folders and the agent and CI folders stay behind, so about 100 MB is copied. The rest of `docs/`
  goes in: Vision's Settings imports `docs/CHANGELOG.md`, `docs/kanban/BOARD.md`, `docs/workbench/*` and
  `docs/floorplan/FLOORPLAN.json` at build time.
- `setup`: `npm ci --workspace @pacific/vision --ignore-scripts` (no install script runs; 27 s here), then
  `/work/project.woodform.json` made from WoodForm's `workshop` starting design if there is none.
- `start`: `node "$FOUNDATION_HOSTED/editor.mjs"` (WoodForm's editor; until 2026-12-13 Vision's Vite dev server).
  `port: 1420`, `health: /`. `page: { gives: ["parameters"] }`: what the editor sends back over the grid.
- `lists.mjs`: the four lists from a design, shared by `export.mjs` and `editor.mjs` so the tables and the page agree.
- The scripts read Vision from `$FOUNDATION_APP` and write and read `$FOUNDATION_OUT` and `$FOUNDATION_IN`, as the
  loader sets them. `VISION_PROJECT` (default `/work/project.woodform.json`) is the only path of their own.

The exporter writes each CSV whole (a temp file, then a rename). The importer keeps every earlier project file under
`/work/history/` (never deleted), writes the new one whole, adds a step to the design's own `trail` ("Values set from a
Foundation table", what changed), and changes nothing when the values are already the project's (so the wire's first
send, the table as pulled, says `changed: []`). A name it doesn't know, a value that isn't a number, or a design
WoodForm's schema refuses is refused whole (exit 2, one sentence; the card shows it), and the project is not touched.

## What it doesn't do

- **(Until 2026-12-13) the page and the tables were two things.** Vision's browser edition keeps WoodForm designs in the browser's own
  storage (`apps/vision/src/woodform/store.ts`), so its page shows Vision, not `/work/project.woodform.json`. Opened in a
  tab at the machine's address it draws (Vision's Lab, `10-app-in-a-tab.png`; the first load was still blank after
  20 s while Vite transformed the app, the next drew); in the page card's frame (no origin of its own) it stayed blank in this run, and why was not looked into.
- **Vite's dev server** serves the page, not a production build. It serves the copied tree only (no `.env`, `certs` or
  `keys` in it), on a port published on 127.0.0.1 only.
- **Off without a key** (none is set): the Archive's cloud, Vision's agents and anything that calls a model, sign-in and
  sync. WoodForm needs none of them.
- **Seen in Vision, not fixed here**: in the Workshop drawer, setting the birch ply's measured thickness from 12 to 11.6
  mm makes the dividers stop 0.8 mm short of the wider usable space; WoodForm's checks then say "3 dividers make 1
  compartment" (was 4) and still `ok`. That is WoodForm's own answer; it may want a warning.
