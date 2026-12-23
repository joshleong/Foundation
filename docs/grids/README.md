# Kept grids

A grid kept as a file, so it can live in the repository beside the film of the agents that built it, be read in a
diff, and be opened again as a new grid on any Foundation server.

`<name>.grid.json` is a `KeptGrid` (`packages/protocol/src/kept.ts`, format `foundation.kept-grid`, version 1): the
grid's tracks, its sections, its cards (a note with its words, a table with its cells, maps, pictures and sound, and
page, app, file and logic-node panels) and the wires between them; `builtBy`, the names of the people and agents who
worked on it, as labels; `files`, the ids of the archived files its cards show (the bytes stay on the server they came
from); and `left`, what was on the grid and not kept, by kind.

It never holds a token, a key, a conversation's words, an agent's reasoning, the activity log, who placed each card,
seats on a council, or anything the server keeps beside the cards (huddles, flows, machines, Slack). Chats, machines,
agents' seats, huddles and other live cards, and archived sections, are counted in `left` and not kept.

## Keep one, open one

A token is a bearer a person minted (`POST /api/agent/token`, Settings); it is read from the environment only.

```
FOUNDATION_TOKEN=… npm run grid:keep -- <server-url> <board-id> <name>   # writes docs/grids/<name>.grid.json
FOUNDATION_TOKEN=… npm run grid:keep -- <server-url> <board-id> <name> --out <folder> --files   # there instead, with its pictures and files
FOUNDATION_TOKEN=… npm run grid:open -- <server-url> docs/grids/<name>.grid.json [--name "<grid name>"]
```

- Keeping (`GET /api/boards/:id/kept`, the read tool `keep_grid`) reads only, and answers whoever can see the grid,
  a viewer too.
- Opening (`POST /api/grids` `{ grid, name?, request_id }`) always makes a new grid. The file is read as untrusted: a
  malformed card or wire is left out and counted, never the rest. A view-only account is refused. Who placed each
  card there is the server's to say from the session that opened it: a person's own session stamps that person; an
  agent's bearer (as `grid:open` uses) stamps no one. The file's `builtBy` stays a label (`meta.kept` on the grid).
  `grid:open` names its request by the file's contents, so running it twice gives back the same grid while that
  server runs.
- `--files` keeps the bytes of its pictures and files in `<name>.files/` beside it. `grid:open` uploads them first, and
  the server makes them the new grid's own (only files the opener uploaded within the hour and no grid holds). **A
  company's own grid goes to a folder outside this repository** (`--out`): this repository is public.
- Ids are fresh on the opened grid; keeping it again gives the same file apart from ids and when it was kept.

## A swarm, filmed

```
node scripts/swarm-stage.mjs <name> --agents 3 --server-port 5630 --client-port 5650   # leave it running
node scripts/swarm-film.mjs <name> --out docs/evidence/<date>_<slice>                  # in another shell
node scripts/swarm-example.mjs <name>     # or your own agents, one token and one ?as= name each
echo > C:\Dev\foundation-swarm-data\<name>\stop                                          # the film ends
FOUNDATION_TOKEN=<an agent's token from stage.json> npm run grid:keep -- http://127.0.0.1:5630 <name> <name>
node scripts/swarm-stage.mjs <name> --stop
```

The stage spends nothing (no model key, Claude Code or T3 is reachable from it), listens on loopback only, and keeps
its data outside the repository in `C:\Dev\foundation-swarm-data\<name>` (`FOUNDATION_SWARM_DATA` moves it), kept
between runs. `stage.json` there holds the grid's id, the addresses and each agent's token; it is never printed (a
token's last four characters at most) or committed. An agent calls
`POST <server>/api/boards/<grid>/tools/<tool>?as=<its name>` with `Authorization: Bearer <its token>`: its cards say
its name (`createdBy`) and are never stamped as a person.

The film is a headless Chromium at 1280×800 signed in as a watcher who may only view the grid. It frames the whole
grid every 3 s, ends at the `stop` file or `--minutes` (10), and leaves `<name>.webm` with a still in night and in
day. A film over 8 MB is encoded again as VP9 at 15 fps, aiming at 6 MB (at most 600 kbit/s), with the ffmpeg
Playwright installs (or `FFMPEG`).

**A build, filmed afterwards.** `--replay` films "Watch the build" (docs/timeline.md) rather than the live grid, so nothing
has to be recorded while the agents work:

```
node scripts/swarm-film.mjs <name> --replay --minutes 3 --out <folder>          # --day for the light theme
node scripts/swarm-watch.mjs <name> --minutes 1                                 # checks the replay against the live grid
```

It leaves `<name>-replay.mp4` at 1920×1080 and 30 fps (H.264; a `.webm` where ffmpeg has no x264) and a still of the end.
Loading isn't in the film. A minute is about 25 MB, so a film goes outside the repository. `swarm-watch.mjs` plays the
build in a browser and fails if a card came out of order or early, if the end isn't the live grid, or if watching wrote
anything.

| Grid | Built by | Film |
|---|---|---|
| `first-swarm.grid.json` | Ada, Babbage, Curie (`scripts/swarm-example.mjs`, no model) | `docs/evidence/2026-12-09_kept-grids/` |
| `product-bom.grid.json` | Ada, Babbage, Curie, Darwin, Euler (five model agents led by a sixth): a shelter's bill of materials, suppliers, cost roll-up and risks; 6 sections, 38 cards, 11 wires | `docs/evidence/2026-12-09_swarm-product-bom/` |
| `factory-line.grid.json` | the same five names: a 400-a-day line, its stations, takt, bottleneck and the path to 500; 6 sections, 50 cards, 17 wires | `docs/evidence/2026-12-09_swarm-factory-line/` |
| `launch-plan.grid.json` | the same five names: a twelve-week launch, tasks, budget, launch day and risks; 5 sections, 52 cards, 14 wires | `docs/evidence/2026-12-09_swarm-launch-plan/` |
| `foundation-test-plan.grid.json` | the same five names: cases for Foundation's own primitives and a tally that follows them; 6 sections, 71 cards, 18 wires | `docs/evidence/2026-12-09_swarm-foundation-test-plan/` |
| `support-week.grid.json` | the same five names: a week of tickets, tallies, root causes and replies; 5 sections, 54 cards, 17 wires | `docs/evidence/2026-12-09_swarm-support-week/` |

All names and figures in these grids are made up. Each film plays at four times the speed it was recorded at (about
three minutes for twelve), fitted to the whole grid, so it shows the grid growing and not the words on a card. What the
five runs of 2026-12-09 found wrong (a logic node's value not reaching a wired note, wire labels lying over each other,
no tool for an agent to change a table's cells or remove a section) is on the plan board.
