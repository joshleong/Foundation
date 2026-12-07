# Creation's flows on Foundation's grid

Status: **a proposal, written 2026-12-06. Josh has not approved it.** It changes no code in Foundation
or in Creation. The card is `creation-flows` in `docs/plan.json` (Backlog).

Josh asked (2026-12-06) for Foundation to start taking in the flow work he did in Creation that
week. This page says what that work is, how it lines up with Foundation's wires, and the order to
build it in.

## What Creation did

Read in Creation's repository (private) at commit `5f1fe48`: `docs/FLOW-ENGINE.md`, `docs/BOARD.md`
and `src/board/graph.ts`.

- Creation's Board is now the one creative flow engine for Creation and Vision (approved by Josh
  2026-12-05). It runs a whole graph in order, caches each node's result, and keeps every result as
  an Archive item with its provenance.
- A converter reads a Vision flow into a Board document. Vision's Detect, Art direction, Direction
  board, Screen recording and Pre-viz ("Stage") are Board nodes. Vision's own flow package is being
  emptied in steps.
- Pictures, films, sounds and 3D models have one player each on a card and one editor each.
- A wire carries an Archive item's id, never its bytes. A Board in a private project is encrypted
  and never leaves the computer it is on.

## What Foundation has

`docs/flows.md`: a wire (`LinkDoc`) joins two ports, the server moves the value, a table takes it
through a lens, logic nodes sit on wires, and each wire says what it carries. A port's type is a
free word (`Port.type`). Creation is a connector card that reads only whether the studio and the
Hub are up (`apps/server/src/connectors.ts`, `creation()`), so its out port carries nothing.

The two overlap in one place. Foundation's logic nodes and Creation's Board both order a graph and
run it. They stay two engines: Foundation's moves records between a company's apps on the server,
for everyone on a grid; Creation's makes media on one person's computer and keeps it in their
Archive. Foundation does not run Creation's nodes, and does not copy its engine.

## How a Board lines up with a grid

| Creation's Board | Foundation's grid | Note |
| --- | --- | --- |
| A project's Board | A section | Named for the project. |
| A node | A card | One card kind for all of them, drawn from the node's name, ports and state. It has no Run on the grid. |
| A port's kinds: `text`, `number`, `image`, `model3d`, `structure`, `any` | `Port.type`: `text`, `number`, `image`, `cad`, `json`, `json` | These have a wire tone already (DESIGN §5.1, rule 7). |
| A port's kinds: `video`, `document` | No type yet | Each needs a type and a tone before a wire can carry it. |
| A wire (`{from, to}` by node and port) | `LinkDoc` | Creation refuses a cycle. |
| A frame | A sub-section, or a title over the cards | Not decided. |
| A value: an Archive item's id and name | A record with the item's name, kind and id | The file stays in Creation. |
| A node's run state | The card's status and the wire's chip | Read from Creation, never set by Foundation. |

## Rules that hold in every step

- A private project's Board is never listed, read or named. Creation decides that, in the Hub,
  from the project's own policy; Foundation does not ask for an exception.
- Foundation reads. A Board is changed and run in Creation, by its owner. A model call, a paid
  service and a publish stay behind Creation's own Approve.
- What Creation answers is untrusted input: parsed at the route, bounded in size, and a bad answer
  writes nothing (the rule Foundation already holds Vision's tool runner to).
- No bytes from an Archive are copied into a board document or into `data/`.

## Order of work

1. **Creation: a list a connector can read.** The Hub answers with the Boards of projects that are
   not private: project name, node and wire counts, the last run's time and state, and the last few
   results by name and kind. Loopback only, like the rest of the Hub. This is a change in
   Creation's repository, and its own rules decide whether it is allowed.
2. **Foundation: Creation's connector says something.** `creation()` reads that list. Its main list
   is the flows, and its outlets are "Flows" and "Latest results" (`outlets.ts`), so a person pulls
   either into a table and the wire, the lens and Disconnect work as they do for BomForm. Proof: a
   server test against a stand-in Hub, and the offline sentence when the Hub is down.
3. **Foundation: a flow as cards.** Open a Creation flow in a section: its nodes as cards and its
   wires as wires, read only, with each node's state on its card. A pure reader in
   `packages/protocol` turns a Board document into cards and links; it is tested on synthetic
   Boards, as Creation's Vision converter is. Shown on `#/design` first.
4. **Both: "Open in Creation".** A card's tray opens the flow in Creation (a `creation://` link is
   step 3 of Creation's own plan for Vision). Results a person picks come back as media cards
   through the upload path every file takes.
5. **The same players.** Creation's picture, film, sound and model players are what a media card
   should show. That is the `shared-ui` card, not this one.

## Where it stands (2026-12-07)

Step 2 is built on the branch `feat/creation-flows-connector`, not merged to `main`.

- Built: `apps/server/src/creationflows.ts` reads the Hub's answer into the two lists, and `creation()` in
  `connectors.ts` asks the Hub at `GET /v1/boards` and puts them in the connector's `detail`.
- The answer it reads: `{ boards: [{ project, nodes, wires, lastRun: { at, state }, results: [{ id, name, kind, at }] }] }`.
  Step 1 has to answer in that shape, or this reader changes with it.
- Checked: `apps/server/test/creationflows.test.ts`, 5 of 5, against a stand-in Hub; the server's typecheck.
- Not run: the whole `npm test`, the client's typecheck, `npm run check`, and the card in the running app.
- Left to do: step 1 in Creation (no Hub answers `/v1/boards` yet, so today the card says
  "Flows: unknown: this Hub doesn't list them yet"); SPEC §3 and §7; the full gates; then the merge to `main`,
  which is a desktop release.

## Not decided

- Whether step 3 is worth building before step 4. If Creation opens in a second, a link may be
  all the grid needs, and steps 1 and 2 already put a flow's results in a table.
- Whether a Creation node may one day run from the grid at the server's computer, as Vision's five
  tools do. This page assumes it may not.
- The types and tones for `video` and `document` wires.
