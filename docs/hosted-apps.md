# Apps in a Foundation section

## Vision desktop

Use Foundation's local server and the native Vision desktop app on the same computer. For the live lists, both builds must support **Share with Foundation**. To try the source builds, run `npm run vision:dev` at the root of Vision and `npm run dev` at the root of Foundation in separate terminals. Open the local Foundation address printed by the server.

1. Open Vision. As a grid editor, right-click the paper in an empty section and choose **Vision tools → Vision desktop**. The connector fills the section. In a section with other cards it joins them.
2. In **Window**, press **Choose window** and select Vision or another native application. Use the app itself to edit. The silent preview stays in this browser and ends on **Stop preview**, changing tabs or closing the view. If a desktop webview lacks a capture picker, use a desktop browser on this computer.
3. In Vision, go to **Settings → Agents → Runs from other apps · AG-UI**. Use your existing AG-UI token or choose **Mint a token** and copy it while it is visible. Replacing a token disconnects other clients. Press **Share with Foundation…** and confirm in Vision. Back in the section, open **Projects** or **Systems**, paste the token and press **Connect**. The private view refreshes every five seconds. **Disconnect** forgets this connection. Anyone on this computer with the AG-UI token can read the shared summaries until sharing stops. Press **Stop sharing** in Vision to stop all readers.
4. **Publish projects**, **Publish systems** or **Publish CAD** puts that list on the corresponding output for everyone who can see the grid, including its agents. Publishing again updates the same output. A wired table follows the published snapshot. Changes in Vision stay private between presses.
5. **CAD → Read Model Library** also works with Vision closed. Choose the latest supported revision of a design and press **Add CAD to grid**. This places a shared, archived copy on the named grid. Publishing the CAD index alone copies no files. The card supports STEP, IGES, STL, OBJ, GLB and 3MF.

For the other direction, **Open in Foundation** on a Vision Lab board sends the sections, notes and links you review. That action uses a Foundation agent token. Keep it separate from the Vision AG-UI token used here.

### Code Mode

Use `read_board` to find the Vision card ID. In `run_code` on that grid, replace the example ID with it.

```js
const card = "pnl_example";
const { rows, why } = await foundation.card_outlets({ card, outlet: "systems" });
if (!rows) return why;
return rows.filter(system => system.components >= 2).map(system => system.title);
```

`foundation.card_outlets({ card })` lists available outputs. Use `projects`, `systems` or `cad` as the outlet. To make a table, call `foundation.pull_outlet({ card, outlet: "systems", request_id: "cooling-table-1" })`. The grid answers these calls from published rows. A tool cannot start capture, connect the native app, choose local bytes or turn sharing on.

### Local contract

Vision serves `GET /foundation` on its existing AG-UI listener, by default `127.0.0.1:4420`. If moving it, set `VISION_AGUI_PORT` for both processes. The listener checks its bearer and returns `{format:"vision-foundation/1", projects, systems}`. Both lists give the newest 500 saved entries with ID, title and modification time. Systems include component and connection counts. No raw documents, local paths or board credentials travel with them.

Foundation's `POST /api/boards/:id/vision/live` takes `{token}` from the local editor. It forwards the bearer only to that loopback endpoint, follows no redirects, limits the response to 2 MiB and retains no token. `GET /api/vision/modelform` reads the existing local Model Library index. `POST /api/boards/:id/vision/cad` takes `{section, design, revision, request_id}`, checks the archived bytes against the library's SHA-256 and replays the same result for that person, grid and request. Only an editor at the server computer can connect or import. The shared Vercel server has no native listener.

### Other Rust applications

The window preview works with any running desktop app the picker offers. For a Rust app with project and system lists, the same connector can read a compatible response from the configured port. Run one source per Foundation server. Keep the listener on loopback and require a deliberate sharing action in the source app. Use a fresh 32-byte random bearer encoded as 64 lowercase hex digits for that app. Keep it out of the grid and URLs. Stop serving summaries on disconnect or token replacement.

```json
{
  "format": "vision-foundation/1",
  "projects": [{ "id": "lab-1", "title": "Workshop", "updatedMs": 1797364800000 }],
  "systems": [{ "id": "plant-1", "title": "Cooling loop", "updatedMs": 1797364920000, "components": 5, "connections": 4 }]
}
```

The CAD tab always reads Vision’s Model Library. It does not accept file paths from the listener.

## Machine recipes

Josh, 2026-12-09: "building boards attempting to run our other applications on this computer like creation or
control or vision inside VMs inside foundation. pulling out data into primitives and being to input them back in for
projects."

A section can host one of Form Industries' own apps (Creation, Control, Vision, the Data Room) in a machine, from a
recipe in Foundation's own folder. The app's page shows beside the machine; the lists it gives become tables; a table
wired back into it is written into the app's own data.

The shape is `packages/protocol/src/hosted.ts`; the server is `apps/server/src/hostedapps.ts`; the card is
`apps/client/src/panels/MachineHosted.tsx`. The playbook for writing a recipe is jstack's `playbooks/host.md`.

## The recipe

`hosted/<name>/hosted.json`, beside the scripts it names:

```json
{
  "name": "creation",
  "title": "Creation",
  "about": "a sentence for the menu",
  "sibling": "Creation",
  "image": "node:22-bookworm",
  "exclude": ["docs/evidence", "src-tauri"],
  "setup": ["npm ci --no-audit --no-fund"],
  "start": "npx vite --host 0.0.0.0 --port 1420 --strictPort",
  "port": 1420,
  "health": "/",
  "out": [{ "name": "recipes", "file": "recipes.csv", "about": "one row per flow template" }],
  "in": [{ "name": "recipes", "file": "recipes.csv", "about": "names written back by id" }],
  "exporter": "export.mjs",
  "importer": "import.mjs"
}
```

| Field | What it is |
|---|---|
| `name` | The folder's name: lower-case letters, digits and dashes. |
| `title`, `about` | What the VM menu shows. |
| `sibling` | Optional. The checkout copied in, by its folder's name beside Foundation (or under `FOUNDATION_SIBLINGS`). Without it, the recipe's folder is the whole app. |
| `image` | The image the machine is prepared from. |
| `exclude` | Optional. Paths inside the sibling not to copy in. |
| `setup` | Shell lines run once, in order, in `/foundation/app`, when the machine is first prepared. |
| `start` | The shell line that serves the app, run in `/foundation/app` in the background each time the machine starts. |
| `port`, `health` | Where it serves inside the machine, and the path that answers below 400 once it does. |
| `out` | The lists it gives: each a CSV with a header row, written by the exporter under `/foundation/out`. |
| `in` | The lists it takes: each a CSV with a header row, read by the importer from `/foundation/in`. |
| `exporter`, `importer` | Scripts beside `hosted.json` (`.mjs`, `.js`, `.cjs` run by `node`; `.sh` by `sh`). Needed when there are `out` or `in` lists. |
| `page` | Optional. `{ "gives": ["parameters"] }`: the `in` lists the app's own page sends back over the grid. The page card gets an out port of each name, wired into the machine's in port of that name (see The page). |

Inside the machine, the scripts and the start line see:

| Variable | Value |
|---|---|
| `FOUNDATION_APP` | `/foundation/app`: the sibling's copy (or an empty folder) |
| `FOUNDATION_HOSTED` | `/foundation/hosted`: the recipe's own files (plain files in its folder; subfolders such as `sample/` are not copied) |
| `FOUNDATION_OUT` | `/foundation/out` |
| `FOUNDATION_IN` | `/foundation/in` |
| `HOST`, `PORT` | `0.0.0.0` and the recipe's port |

**A recipe is untrusted input.** The server reads each `hosted/*/hosted.json` (a plain file of at most 64 KB) and
checks it (`parseHostedApp`): files are bare names, scripts must be plain files directly in the recipe's folder
(not links), the sibling is a folder's name and must resolve to a direct child of the siblings' folder, `exclude`
paths stay inside the sibling. A recipe that fails is refused by itself, with its reason; the others are still
listed. `GET /api/hosted` gives the list and the refused folders.

**Line endings.** The recipe's files are copied from Foundation's checkout as they are; `.gitattributes` keeps
everything under `hosted/` LF on Windows, so a `.sh` script or a CSV runs the same in the machine.

**What is copied.** The sibling's committed tree (`git archive HEAD`), never its working files: a change that
isn't committed in the sibling is not in the machine. Nothing is written in the sibling's folder.

## Who starts it

1. A person opens a section's foot bar, VM, and picks an app under **Host an app**. The server lays two cards in that
   section (`POST /api/boards/:id/machines/hosted`, a person's own session, at the server's computer, who can write
   the grid; `request_id` makes a repeat lay nothing new): the machine card, which names the recipe
   (`MachineState.hosted`) and has an in port for each `in` list, and a page card that follows the machine's port.
   Nothing starts.
2. The person presses **Start** on the machine card. It is the machines' own Start (`POST …/machines/:panel/start`),
   so it is a person's press at the server's computer, as for any machine. Agents may read the card and propose
   machines; no agent, token, recipe or timer starts one.
3. On the first Start the image is prepared: a builder container from the recipe's image, the recipe's files and the
   sibling's tree copied in, the setup lines run, the result kept as `foundation-hosted-<name>:<key>`. The key is a
   hash of the recipe, its files and the sibling's commit, so a later Start of the same recipe finds the image and
   prepares nothing (the start line, the port and the lists are not in the key: changing them needs no new image).
   The builder runs on the engine's host network (setup fetches dependencies, and Kiri's bridge
   network reaches nothing outside on this computer, SPEC §7) and is removed when it is done.
4. The machine is made from that image like any machine: its own network, its port published on 127.0.0.1 only, the
   same memory, CPU and process caps, nothing mounted from this computer. The start line runs in the background
   (its output in `/foundation/hosted/app.log`), and the card says **Serving** once the health path answers on the
   published port. The page card shows the app from then on; before that it says the app is starting.
5. Stop keeps the disk; Start serves it again. Remove deletes the machine and its disk (with confirm); the prepared
   image stays on the engine for the next Start.

**The page, joined to its machine** (2026-12-13). The two cards are wired when they are laid: the machine's `page` port
into the page card (it carries the page's address, `http://127.0.0.1:<port>`, while the app serves, and nothing
otherwise), and, for each list in the recipe's `page.gives`, the page card's port of that name into the machine's in
port of that name. The page says those rows through the frame's bridge (`{ type: "foundation:output", port, value }`
posted to its parent, rows with a header), the wire carries them, and the machine's in port sends them in as any wired
table's rows are (below). The grid sends nothing into the frame (it has no origin to name), so a page reads what it shows
from its own server in the machine. A pair laid before this, or a wire taken off, is joined again on the next Start; a
list someone wired a table into keeps its table. On the machine card the strip names every list in two columns, Takes on
the left and Gives on the right, and each port's bay sits level with its row.

**The page's frame.** The page card is a frame on the machine's published port, `http://127.0.0.1:<port>`. An address on
this computer that isn't a saved app is framed without an origin of its own (`panels/frameSandbox.ts`), so the app
gets no storage there and its own scripts reach it only if its server answers an opaque origin with CORS. A Vite
dev server needs `--cors` in the start line (Creation's has it); Creation then draws, and says IndexedDB is denied
in that frame, so its projects can't be kept from it. Vision's own browser edition read `localStorage` at start and stopped there in the frame
(and kept its designs in the browser, not the machine's project), so the Vision recipe serves WoodForm's editor instead; Control has no page in its git (`web/dist` is built, not committed), so its frame is blank and its
tables are the way in. For full use, open the port's address in a tab (the address bar on the machine card).

What the card says is the server's (`MachineHosted`: ready, building, starting, serving, error, and what was last
sent in). What runs comes from the recipe on disk, never from the card: a card names a recipe, the server looks it
up. A card whose image isn't its recipe's is refused at Start.

## Data out

Each `out` list is an outlet of the machine card (`card_outlets`, `pull_outlet`, `refresh_outlets`, the same as a
connector's or a page's lists). Reading them runs the exporter in the machine and reads each CSV back. **Pull into a
table** on the card's strip (or `pull_outlet` from an agent) makes the port, the table and the wire; from then on the
table follows the list like any flow. The lists exist only while the machine runs.

## Data in

Each `in` list is an in port on the machine card. **Wire a table…** on the strip wires a table into it (one table per
list; a new one replaces the old wire). While the card is on someone's screen, or the board is open and the port is
wired, its rows are looked at every 2 seconds; when they change they are written as that list's CSV under
`/foundation/in`, the importer runs, and the pulled `out` lists are read again, so what was sent comes back out. The
card says how many rows were sent, when, and what the importer printed.

A table pulled from an `out` list and wired back into the `in` list of the same name is the round trip: change a
cell, the app has it, the list read back has it, and the table agrees with it.

Two things a person meets (SPEC §7): wiring sends the table as it is at once, and the lists read again after it rewrite
the pulled table, so a cell changed in the second or two before that read comes back is lost (change it again); and a
list with a header and no rows (Control's to-dos, at first) pulls into an empty table with no header, so the header
is typed in by hand before a row can be sent.

## The recipes here

| Recipe | App | Out | In |
|---|---|---|---|
| `example` | A stand-in stock list (a tiny node app), the check for the mechanism (`apps/server/test/hosted-apps.test.ts`, `apps/client/e2e/hosted-app.spec.ts`) | `items` | `items` (names and counts by id) |
| `creation` | Creation's dev server (Vite, port 1420), from its committed tree | `recipes` (flow templates, `recipes/catalog.json`), `parameters` (each template's parameters), `models` (`src/model-catalog.json`) | `recipes` (name, description by id), `models` (label, note by id) |
| `control` | Control's daemon (`controld`, port 7717 through `forward.mjs`), built from its committed tree in setup (about 6 minutes the first time) | `projects`, `services`, `tools`, `todos` | `todos` (key, title, detail, area, status; through Control's own API) |
| `vision` | WoodForm's editor (`editor.mjs`, port 1420) over one WoodForm project, computed by Vision's own `packages/woodform`; its page gives `parameters` back over the grid | `parameters`, `cutlist`, `sheets`, `checks` (all computed by Vision's own `packages/woodform`) | `parameters` (name, value; through WoodForm's schema, the old file kept) |

All four ran through this loader on Kiri 0.2.1, laid from the menu, started by a press, pulled and sent back: Creation
on 2026-12-09, Control and Vision on 2026-12-10 (each recipe's README and `docs/evidence/2026-12-09_hosted-*`). Neither
Control nor Vision needed anything the contract above doesn't have.

**Where the siblings are.** A sibling is found beside Foundation's own folder. A server run from a git worktree
(`.claude/worktrees/…`) finds none there: set `FOUNDATION_SIBLINGS` to the folder that holds them (`C:\Dev`), or Start
says the app "isn't checked out".

Creation's project data (its projects and Archive items) lives in a browser's IndexedDB or the desktop app's vault,
not in its repository, so a copy of its tree has none. The lists chosen are the data it keeps on disk and its dev
page loads: the flow templates (shown as Templates in its flow workspace), their parameters, and the model catalogue
(Settings → Models). The importer writes only names, descriptions, labels and notes, by id, in place in the file
(the rest of the file keeps its formatting); it never changes an id, a version, a parameter or a graph, and a row
whose id Creation doesn't have is left out. `hosted/creation/sample/` holds what the exporter wrote from Creation at
the commit it was written against.

## Checks

- `apps/server/test/hosted-apps.test.ts`: recipes as untrusted input (malformed JSON, a name that isn't its folder,
  an exporter outside the folder, a missing script, a sibling path, an `exclude` that climbs, a list file with a
  path, a port that isn't a number: each refused alone, the good one still listed); laying one starts nothing and
  only a person at the server's computer who can write the grid may; the route is this-computer-only; then, on a
  stand-in engine whose containers are folders here, the example prepared once, served on a real port, its list
  pulled into a table, a name changed in the table and seen in the app's page and in the list read back, and a second
  Start after Remove preparing nothing.
- `apps/server/test/network.test.ts`: `POST /api/boards/:id/machines/hosted` refuses a signed-in admin over the LAN.
- `apps/client/e2e/hosted-app.spec.ts`: the menu, the laid cards, and (with an engine answering) Start, the page,
  Pull, Wire, a changed name and its way back, in a real browser.
- `apps/server/test/hosted-apps.test.ts` also: `page.gives` naming only an `in` list; the page wired to its machine
  both ways when laid; the page port carrying the address once it serves.
- `apps/client/e2e/woodform-kiri.spec.ts`: Vision · WoodForm laid from the menu, its lists in two columns with each bay
  beside its row and the page bays meeting; then (with an engine answering) Start, the editor drawing the project, a
  height typed in it sent over the wire and drawn again from the machine.
