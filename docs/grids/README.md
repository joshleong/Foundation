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

| Grid | Built by | Film |
|---|---|---|
| `first-swarm.grid.json` | Ada, Babbage, Curie (`scripts/swarm-example.mjs`, no model) | `docs/evidence/2026-12-09_kept-grids/` |
