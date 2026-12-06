# Vision's tools as cards

2026-12-05. Josh: "taking on some of the other tools as well and being able to call on them in primitive nodes of themselves, like woodform to build cabinets and produce CAM for the CNC, the Shapeform in outlining a surfboard project, and the PEO system as well, as well as bringing in some of SystemForm projects being able to visualize them here as primitives, and connect back to the vision app for much more details. ComputeForm is also an interesting project."

Five of Vision's design tools are a card on the grid that a person runs: WoodForm's organiser (a drawer or cabinet, with draft G-code for the CNC router), ShapeForm's surfboard, the PEO power stage, SystemForm's simulated day and ComputeForm's inference node. A card shows the tool's values, one Run, and what came back on typed out ports. Those are ordinary port values and archived files, so a wire into a table fills it through its lens, a wire into a logic node feeds it, and a wire into a CAD card's `model` port shows the model in 3D. **Open in Vision** opens the tool's view in Vision.

The code: `packages/protocol/src/formtools.ts` (the shape), `apps/server/src/formtools.ts` (the catalogue, the run, reading the result), `apps/server/src/formtooltools.ts` (the agents' tools and the worked example), `apps/client/src/panels/ToolView.tsx` (the card), `apps/client/src/lib/formTools.ts` (the catalogue on the device, the menu, the press).

## The shape

- **The catalogue is Vision's.** Vision's runner, `tools/foundation-tool.ts` in Vision's checkout, prints it with `--list` (`vision.foundation-tools/1`): each tool's `id`, `name`, `about`, `params` (`number`, `text` or `choice`, with a unit, a default, bounds and choices) and `outputs` (`table`, `model`, `files` or `json`, each an out port), and the `open` address. The server finds Vision beside Foundation (`scripts/siblings.mjs`: `../Vision`, or `FOUNDATION_SIBLINGS/Vision`), and runs `--list` only for a person's own request: their read of the catalogue at the server's computer (opening a tool card or the menu there) or their Run. What it lists is kept (SQLite, with the runner file's mtime and size, when and who read it); a person's later read starts it again only when that file changed, or 30 s after a listing that failed. Everyone else (an agent's tools, a council turn, the server following a board, a menu on another computer) gets the kept catalogue, never a new read, and before anyone has read it no tools and the reason "Nobody has read Vision's tools on this server yet: open a tool card at the server's computer." With no runner there are no tools, and the reason says Vision isn't on this server's computer.
- **A card** is `panel: "tool"` with `tool: { id, params, setUpBy? }`. `params` holds only the values someone set; a value left out is the tool's own (Vision fills it from the chosen preset, so a default is never written in). Its ports come from the catalogue, each port's id its name: one `params` in port, and one out port per output. Changing a value is an ordinary board change: ⌘Z takes it back. `setUpBy` names the agent that set it up (shown in violet).
- **The `params` port.** A record or a table wired into it sets the fields it names, from its first row, by a param's name or its label (as a lens reads a column). The wire's value wins over the card's, and the card shows that field as the wire's, marked "from the wire".
- **The state** is the board's `toolRuns` map (`ToolRunState`), written by the server alone (it is one of `SERVER_MAPS`): `status` (`idle`, `running`, `ok`, `error`), the tool's `summary` and `metrics`, `error`, who ran it, when and for how long, the `paramsHash` of the values the outputs came from, the values on the `params` wire now (`wired`), and the archived `files` (port, path, file id, kind, bytes).
- **Stale is derived, never stored.** The card works out the values it asks for now (its own, with the wire's over them, `askedParams`); when their hash isn't the `paramsHash` of an `ok` run, it says "These results are for other values" and the out ports keep the last run's values until the next run. The hash is of the values asked, not of what Vision resolved: the client can't know a preset's own values.

## What a run puts on the ports

| Output type | On its port | Notes |
|---|---|---|
| `table` | the table's rows, a header row first | Several tables can name one port (ShapeForm's facts and its stations, the PEO stage's checks and its losses); the first is on the port, the rest are in the archived `project.json`. |
| `model` | `{ fileId, name, mime, bytes, sha256 }` | A CAD card wired from it (its `model` port) shows that file; a new run with new bytes moves the card to the new file. |
| `files` | a list of `{ name, kind, bytes, fileId }` | A table takes it as rows. |
| `json` | the parsed JSON up to 64 KB; past that `{ name, fileId, bytes }` | `project.json` (Foundation's package format) is usually past it. |

Every file is archived in the grid's files (`storeFile`): never deleted, content-addressed, so the same values again give the same file ids. A `.nc`, `.dxf`, `.txt` or `.csv` is kept as text, so it opens as text; the card opens it in place (its first 64 KB, and Download for all of it). An `.svg` opens as a picture drawn by an `<img>`, which runs nothing. A model file has **Show in 3D**, which puts a CAD card in the section wired from the model port.

## Routes and tools

- `GET /api/tools/catalog`: the catalogue, for anyone signed in (`{ tools, reason? }`); a person at the server's computer may start the runner to read it, anyone else gets the kept one.
- `POST /api/boards/:id/tools/:panel/run { request_id? }`: Run. A person only (`requirePerson`: an agent's bearer and the service token are refused), an editor of the grid (`requireWriter`), and only from the server's own computer (`network.ts` `LOCAL_ONLY`; on a hosted server it is off unless host tools are allowed, `requireLocalFeature("vision")`). It answers when the run has ended, with the card's state; a failed run is an `error` state in the answer, not an HTTP error. The same `request_id` from the same person is the first press's run. Audited as `form_tool.run`.
- Agents (`formtooltools.ts`, through `runTool`, so viewers are refused and a `request_id` replays): `describe_form_tools` (a read), `add_form_tool { section?, tool, params?, name?, request_id }`, `set_form_tool { card, params, request_id }` (an empty string clears a value), and `lay_form_tool_examples`. **No tool runs one.** An agent sets a card up and tells the person to press Run; the agents' prompt says so in one line.
- `lay_form_tool_examples` lays a **Workshop** section: WoodForm with its cut list wired into a table; ShapeForm with its board wired into a CAD card and its facts into a table; SystemForm's day through a logic `filter` node (`Solar (kW) > 2`) into a table; and a note saying how they work. It runs nothing: each fills when a person presses Run. Laid once per board.

## A run, step by step

1. The route checks the person, the grid and this computer. The card must be a tool card whose tool the catalogue lists.
2. One run per card at a time (a second press is refused with "already running"), and at most 2 across the server (a third is refused: press again in a moment).
3. The state goes to `running` (with who and when), keeping the last run's summary and files.
4. The runner is started through the one door (`child.ts`) as `node --experimental-strip-types <runner> <id> --params <file> --out <dir>`, with the allow-listed environment only (`childenv.ts` BASE, no extras: none of the server's keys), in Vision's folder. The values go in a temp file and the outputs to a fresh temp folder under the work folder; both are removed when it ends.
5. A deadline (60 s) kills it. Exit 2 is the tool's own sentence about a bad value; exit 1 is its failure.
6. `result.json` is read as untrusted, and refused whole if any of these fail: it parses as `vision.foundation-tool-result/1` for this tool, at most 8 MB; each table and file names a port the tool lists; a table has at most 500 rows and 26 columns (as a table takes); at most 40 files and 64 MB in all; each file's path is relative, plain and inside the folder (no drive, no backslash, no `..`), a plain file (not a link), its size and sha256 what the result says.
7. Refused or failed: the state is `error` with the reason, and nothing else is written. The outputs the card had and its file list stay.
8. Otherwise every file is archived first, then in one write: the card's outputs (replaced whole, so values from two runs are never mixed), the state (`ok`, the summary, figures, files and the hash of the values asked), and any CAD card wired from a model port pointed at the new model.

## What is trusted and what isn't

- **Vision's code runs on this computer** when a person presses Run, as a job does. It is the company's own repository checked out beside Foundation; Foundation doesn't check what it does inside, only what it hands back. It gets no secrets: its environment is the allowlist.
- **What it hands back is untrusted**, as above. A result that breaks any bound writes nothing.
- **The catalogue is parsed and bounded** (40 tools, 40 params each, 200 choices, an http `open` address) before anything uses it.
- **The state can't be forged**: `toolRuns` is a server map, and a write to it from a socket is put back. A card's own fields (`tool`, `outputs`) are the board's like any card's: an editor can change them, as they can any card.
- **Nothing runs on a timer or on a wire's change.** A wire into `params` changes what the next Run asks for and the card's stale line, nothing more.

## Limits and not yet

- One table per port goes on the wire; a tool's second table on the same port (ShapeForm's stations, SystemForm's house circuits, ComputeForm's checks) is only in the archived package.
- The real runner's `--list` took 10 s the first time on this computer (it loads all five tools); the first menu on a fresh page says "Reading Vision's tools…" until it has the list.
- Run waits for the run to end (measured on this computer with the defaults: WoodForm 1.3 s, ShapeForm 1.8 s, PEO 3.2 s, SystemForm 1.0 s, ComputeForm 1.1 s); the card shows "Running" with its seconds meanwhile.
- Vision has no address deeper than its view (`?view=model|circuits|systems`): Open in Vision opens the view, and the tool's tab is the one last open there.

## Tested

- `apps/server/test/formtools.test.ts` (12), against a stand-in runner (`apps/server/test/formtool-standin.mjs`) that speaks the same contract: no runner, no tools and the reason; a run's table filling a wired table through its lens and a logic node, its files archived as text, its model on a wired CAD card, its small JSON on its port; the child's environment holding none of the server's key names; a `params` table setting the width; a wrong sha, a path out of the folder, a 600-row table, a bad value (exit 2) and a failure (exit 1) each writing nothing and keeping the outputs; a hang killed at the deadline, one run per card and two across the server; `toolRuns` put back after a socket write (and a socket's `stale`); stale derived from the card; files kept and the card moved on a re-run; no agent tool reaching a run; a viewer refused; `add_form_tool` replaying its `request_id`; the examples running nothing, then filling when run.
- `apps/server/test/formtools-route.test.ts` (1, the real server over HTTP): an agent's bearer, the service token and an agent's bearer with a person's cookie are refused; a viewer is refused; a person's cookie and their app's bearer run it; the same `request_id` is one run; anyone signed in reads the catalogue.
- `apps/server/test/network.test.ts`: the Run route is in the list of doors that refuse an admin over the LAN.
- `apps/client/e2e/form-tools.spec.ts`: with the stand-in (the default) and with Vision's own runner (`E2E_VISION=1 FOUNDATION_SIBLINGS=<folder Vision is in>`). Evidence is in `docs/evidence/2026-12-05_form-tools-as-nodes/`.
