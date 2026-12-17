# Flows: how data moves card to card

2026-11-24. Josh: "test whether disconnecting or connecting actually makes a difference in the flow of information, inform the architecture that is wiring this up."

## What was true before this

A wire (`LinkDoc` in the board's `links` map) joined two ports. Only some ends carried anything.

| Source | Did it put a value on its port? |
|---|---|
| An app in a frame | Yes. Its `foundation:output` postMessage set `outputs[port]` (PanelView's bridge). |
| An agent | Yes, through `send_to_port` and `call_app_tool … to_port`. |
| A machine | Yes. `machineio.ts` polls `/foundation/out`. |
| A pipeline stage, Hermes | Yes, on completion or on an answer. |
| **A connector (BomForm, FactoryForm, Vision, Data Room, Creation)** | **No.** It showed its system's numbers on its card, but nothing wrote its `outputs`. |

| Target | Did it take the value? |
|---|---|
| An app | Yes. The client reads `inputValue` and posts `foundation:input` into the frame. |
| A machine | Yes. Written to `/foundation/in`. |
| A note or table | Only from a machine. `connect` refused any other source. |
| Collections and Foundation's avatars | Yes, by their own server observers. |

So the Form Industries grid's seeded wires (BomForm → FactoryForm, BomForm → Data Room, …) carried nothing, and connecting or disconnecting one changed nothing anywhere.

## What it is now

```
 connector card ──out──▶ table (rows) ──sourceTableId──▶ map
   │ read by the server    │ filled by the server         │ pins from Lat/Lng
   │ only while wired       │ through the table's lens     │ (client, live)
   ▼                        ▼
 outputs.out =            cells = recordsToRows(applyLens(value, table.feed))
 { from, summary,         flows[table] = { status, rows, total, from, error }
   at, rows[] }
```

- **A wire is the only thing that moves data.** With no wire, nothing is copied and no system is read.
- **Connectors emit while wired** (`apps/server/src/flows.ts` `feedConnectors`). A connector card with a wire out of it is read when the wire is made, and every 60 s while it stays wired. The connector cache (`readConnector`, TTL) keeps that to one read per system however many boards wire it. Its main list (the first list of records the system answers: BomForm's cert programs, FactoryForm's stations) goes on its out port as `{ from, summary, at, rows }`.
- **Tables take a wire** into port `rows` (`TABLE_PORT`). The server writes what arrives into the table's cells through the table's lens, `TableDoc.feed`:
  - `filter`: clauses like `itemsOpen > 0; stage ~ test`
  - `columns`: by name, ignoring case and spaces
  - `limit`
  
  The lens is pure and shared: `packages/protocol/src/flows.ts` `applyLens`. A table fed by a table follows it in the same pass.
- **Disconnecting stops the flow.** The table keeps its last rows, its flow state turns `unfed`, the bar on the table says so, and the connector is no longer read. Putting the wire back (a person's ⌘Z, since a wire is an ordinary change in the grid's undo stack) refills the table with what the source says now.
- **State is real and the server's own.** `flows[tableId]` is a server-only board map:
  - `working`: the source is being read
  - `waiting`: wired, and nothing has arrived
  - `ok`: with rows and total
  - `error`: with why (a lens it can't read, or "BomForm is offline — …")
  - `unfed`
  
  Its writes carry the `flows` origin, so no person's undo takes them back and they don't wake the observer.
- **What people see** (client):
  - **The wire's chip**: a peek at the value, or the far card's state from `flows`, a character stage's progress, or a card's `running`/`error` status (`shell/flowWork.ts`). Nothing is shown as "loading" without a real state behind it.
  - **The port's card**: a sample of the value (`shell/flowPeek.tsx`).
  - **The wire's bar**: the sample and Disconnect.
  - **The fed table's lens bar** (`components/TableFeed.tsx`).

## A port per list (2026-11-30)

A connector answers more than one list (BomForm: cert programs, undocumented critical parts, costs, submissions), and an app shown by the built-in browser has tables on its page. Each is an **outlet** (`packages/protocol/src/outlets.ts`, `apps/server/src/outlets.ts`): `card_outlets` lists them, and `pull_outlet` makes a port for one on the card (`Port.outlet` names the list), a table, and the wire between them. `feedConnectors` fills every wired out port of a connector, each with its own list (`connectorValue(state, port.outlet)`); the plain `out` port still carries the main one. A page's port is filled when it is pulled and on `refresh_outlets`, from the tables its live page shows to the person who has it open (`hostbrowser.ts` `readCardTables`). After that it is a flow like any other: the lens, the `flows` state, Disconnect and ⌘Z all apply. The neuron view (SPEC §0.27) is where a person sees and pulls them.

## Logic nodes (2026-12-05)

Josh: "connecting a note to a filter, or a harness that looks for changes in that note, and then propagates it to a table … timers, and outputs, and conditions, and programming level concepts that are visualized that we can share with the agents."

A logic node is one card kind (`panel: "node"`) whose `logic` is `{ op, params, paused?, reset? }`. Everything a node does is one table, `NODE_OPS` in `packages/protocol/src/nodes.ts`: each op's label, glyph, family, one-line about, in and out ports (a port's id is its name: `in`, `when`, `then`, `else`, `tick`, `out`), params (text, number, choice or duration, with defaults and bounds) and a pure `evaluate`. A node's result goes on its `outputs` like any card's, so a table, an app, a machine, a formula reading a port and the neuron view take it unchanged.

| Op | Family | What it does |
|---|---|---|
| split | transform | Text into rows `{ line, n }`, one per line (or per separator): blank lines dropped, a list marker taken off, a task's box as `done`. A note → split → filter `line ~ urgent` keeps only the urgent lines. |
| watch | arrival | Passes its input on only when it changes, as `{ value, at, n }`, after 2 s of quiet by default (typing a line is one change); "at once" is a choice. |
| filter | transform | The table lens's own clauses (`applyLens`): `status = open; qty > 3`. |
| gate | transform | A clause on the input, or on a second input `when`; the input goes out of `then` or `else`, and the other port is cleared. |
| timer | arrival | Ticks every N seconds (at least 10), `{ n, at }`, or re-sends its input. |
| collect | arrival | Keeps each arrival in a list, newest last, up to 200; Clear empties it. |
| merge | transform | Several wires into one input: the latest to change, or their lists joined in the order the wires were made. |
| count | either | Rows in what's there (a transform), or arrivals so far (an arrival op). |
| pick | transform | A path into the value, as a formula reads a port: `lines.qty`. |
| template | transform | A line of text per record: `{name} is {status}`. |

**An arrival is "the value on an input changed".** The same value sent again is not an arrival: the rule `shell/deliveries.ts` uses for a wire's packets (`sameValue`, `arrivalSig`). A known limit: a source that sends the same value twice on purpose (a button pressed twice) is one arrival to a node.

How the server runs them (`apps/server/src/nodes.ts`, called by `flows.ts` `fill`):

- **Once per pass, in wire order.** Nodes are ordered so each comes after the nodes that feed it (Kahn's order; ties by when the card was made), so a chain of any length settles in one pass. A note a node writes counts as a wire: the node that reads that note comes after the one that writes it, and reads its new words in the same pass (a node that writes the note it reads is a loop). The tables they feed are filled after them in the same pass; a node that reads a table filled in that pass reads it once more.
- **A loop is evaluated by no one.** Nodes that feed each other each say "these nodes feed each other in a loop"; a node only downstream of one holds. A pass evaluates at most 500 nodes in at most 250 ms; past that the rest say so.
- **Budgets.** One out port carries at most 200 records and 256 KB; over it the node's state is `error` with the reason and nothing is written.
- **What it writes.** `outputs[port]` only when it differs. A wire from a node to a note writes the note's words. A wire to a section (`to.port` `collect`) makes each change a note card there, up to 50; at 50 the node says "Inbox is full: 50 of 50" and nothing is taken off.
- **What wakes it.** A wire made or taken off, a card changed, a cell typed, and now a note typed in (`noteText` is observed). A timer or a settling watch asks for a time; one unref'd timer for every board wakes the soonest, and only a board the server has open is evaluated. A timer with no wire out never ticks, and a board the server doesn't have open ticks nothing until it is opened.
- **State and memory.** A node's state `{ status: idle | ok | held | error | paused, why, fired, at }` is in the board's `flows` map (server-only). `why` explains a fire as well as a hold: "“Shift notes” changed: 3 lines → 4", "2 of 14 rows pass `status = open`", "next tick at 12:05:10". Its memory (collect's list, a count, each input's last signature, the timer's next tick) is not on the board: it is in SQLite (`node_memory`, by board and card), so no socket reads or writes it and it is kept over a restart. After a restart a timer goes on from its stored next tick and fires one tick if that has passed, never the ticks it missed. Taking the card off forgets its memory (⌘Z brings the card back, empty). Paused, a node evaluates nothing; a change made while it was paused arrives once when it resumes.
- **Wiring.** `connect` lets a note's text, a table's rows or any output into a node's inputs, and a node's outputs into anything that takes a wire, a note or a section. A port a node doesn't have is refused, never made. On the grid a node's open input is drawn backwards: let go over a note or a table and it feeds the node. A node's output let go over a note writes it; over another section, collects there.
- **Tools.** `describe_nodes` (read; made from `NODE_OPS`), `add_node { section?, op, params?, name?, request_id }`, `set_node { card, params?, paused?, reset?, request_id }`. They go through `runTool`: viewers are refused, a request_id replays. `lay_flow_examples` lays two more, left to right in the order they flow: shift notes → split → filter (`line ~ urgent`) → a table that shows only the urgent line, and a timer → count of arrivals → a note.

**What a person sees on a wire.** The client answers "what is on this wire's source end" in one place, `sourceValueOf` (`apps/client/src/state/store.ts`), the way the server's `sourceValue` does: a card's output, a note's words, a table's rows (a formula as what it comes to) or one cell. A wire's sample, its chip, its packets and an input's value all read it, so a wire out of a note shows the note's words and moves when they change, and is still otherwise. A chip never sits on a card at rest: on a wire whose straight run is shorter than the chip and 16 px, the chip shows only while the wire or a port it lands on is pointed at.

Measured on this machine (`nodes.test.ts`): a flow pass over 50 wired, idle nodes takes under 1 ms (0.76 to 0.93 ms over three runs) and writes nothing (the board's state vector is unchanged); a board with no node writes nothing either. The client draws a node from what the server says and runs no animation at rest: the card lights once (520 ms, off under reduced motion) when its fired count goes up.

## A wire's route, and a number on a card (2026-12-06)

Josh: "bringing in the latest designs from creation especially on the flow and input of data." Two of Creation's Board designs (its `docs/BOARD.md` Wires, `docs/DESIGN-LANGUAGE.md` Stepped numbers, at Creation `5f1fe48`) are here, on Foundation's tokens.

- **The dash is the route** (`apps/client/src/shell/wireWay.ts` `wayOf`, DESIGN §5.1 rule 7a). Read from the card a wire leaves: made on this grid, solid; a timer node, long dashes; a connector, machine, app, link, agent, Slack channel or local project, dots. It is the client's reading of the board (the card's kind and a node's op): nothing is stored, the server is not asked, and a card that is gone reads as the grid's own.
- **A number is stepped** (`apps/client/src/components/Stepper.tsx`, DESIGN §5 Stepper). A tool card's number values and a logic node's number params are entered through it. What it writes is what the plain field wrote: the same `updatePanel` of `tool.params` or `logic.params`, a number, or nothing for a tool's own default. The server's bounds (`nodeParams`, the tool runner's) still decide.

Not brought over: Creation's run phases on every card (queued, running, waiting, held, failed, done) and a wire's charged / flowing / delivered states, which belong to a graph that runs on a press, where Foundation's wires carry values as they change; its broadcast route; ports as dots with a ring when empty (Foundation's pill intakes already fill when they hold a value); the slider with a unit; media nodes at two depths.

Tested: `apps/client/test/stepper.test.ts` (6), `test/wire-way.test.ts` (4), `apps/client/e2e/number-route.spec.ts` (3, a real browser: the specimen stepped, typed, cleared and bounded in day and night; the three dashes with no animation; a note, a timer and an app wired on a real grid, each wire with its dash and the timer's tooltip saying *comes on a timer*). Evidence in `docs/evidence/2026-12-06_number-and-route/`.

## Invariants this keeps

- Reading a connector is reading company data the server already reads for the connector card. Nothing new leaves Foundation, nothing spends money, nothing third-party runs.
- Writes name their board. Agents' `disconnect` needs `confirm: true`. Viewers can't write a wire or a lens (both are ordinary board writes).
- The server never rewrites a table nobody wired: only tables with a wire into `rows` are filled.
- `flows` is one of `SERVER_MAPS` (boards.ts): a change to it from a person's socket is put back, so nobody can fake a table's state.
- A connector is read only for a wire into something that reads (a table, an app, a machine, a logic node). The company map's seeded connector-to-connector wires read nothing.
- A logic node's state can't be forged over a socket (`flows` is server-only); its memory is never on the board. A viewer can't add or set one. Nothing a node does calls a model or the network: the ops are pure and read only the board.

## Tested

- `apps/server/test/flows.test.ts` (10 cases):
  - an unwired connector isn't read
  - a wire fills the table through the lens
  - upstream changes flow while wired
  - disconnecting stops them and the connector isn't read
  - re-wiring refills
  - table → table
  - a lens it can't read
  - an offline system, then back online
  - the examples
  - `disconnect` needs confirm
- `apps/client/e2e/flows.spec.ts` (6, a real browser):
  - the port card on top
  - drag a wire onto a table, then set the lens
  - press the wire, Disconnect, emit again (nothing arrives), ⌘Z (it refills), redo
  - the examples with FactoryForm's real stations and BomForm's offline reason
  - day shots
  - `#/design`
  
  Evidence is in `docs/evidence/2026-11-24_flows/`.
- `apps/server/test/nodes.test.ts` (20): each op held and fired, split's lines and markers, watch's 2 s settle; a chain in one pass; a node → note → node chain in one pass, and a node writing the note it reads as a loop; a 501-node board (the 501st says it wasn't run); a timer that doesn't tick for a board that isn't open; merge in wire order; a loop evaluates nothing; budgets; note → split → filter → table with only the urgent line arriving, an edit flowing, the same words moving nothing and a disconnect stopping it; the gate clearing its other branch; a timer on a fake clock (unwired, the 10 s floor, a restart with no backlog); memory off the board and forgotten with the card; a section's 50; the state put back after a socket write; a viewer refused; request_id replay; `connect` to notes, tables and sections; the examples; an idle pass writing nothing; no network.
- `apps/client/e2e/nodes.spec.ts` (6, a real browser): a split and a filter from the section menu's Logic column, laid left to right; note → split → filter → table by dragging ports; the note's wire shows its words on roll-over and keeps its chip off the cards at rest; typing in the note brings only the urgent line to the table (the other line is asserted absent), the note's wire moves while it changes and rests after, nothing is lit at rest; paused, nothing arrives; day; `#/design` day and night. Evidence and a video are in `docs/evidence/2026-12-05_logic-nodes/`.

## Not yet

- **A prompt as a lens.** "Pull out what matters from BomForm" in words would be a model call, and a model call spends money. So it has to run when a person presses it, never on every change, and its answer is written like the filter's. The filter lens is the deterministic half.
- **Prompt → 3D character.** A note or text output wired into a character card's identity, with each paid stage still pressed by a person (`requirePerson` on the stage route). The chip already shows a character's stage generating with its progress.
- **Creation's flows.** Creation's connector card puts nothing on its port. `docs/creation-flows.md` is the proposal for reading its Board's flows as lists, and later as cards (plan: *creation-flows*, Backlog).
- **App inputs need a trusted frame.** A wire can show a source value while delivery is paused. On an unsaved app, **Save to receive** names the wired inputs in its tip. Check the host before confirming. Trust covers that origin and lets the app receive Grid data and request device access. After saving, press the wire count to inspect the connections in Neuron view. The count includes wires with no current value. A loaded, trusted frame receives `foundation:input` while the board is open. [See the Stock count example](evidence/2026-12-16_app-controls/).
