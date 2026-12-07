/**
 * Creation's flows through its connector (2026-12-07; creationflows.ts, connectors.ts `creation()`,
 * docs/creation-flows.md step 2). Against a stand-in Hub on this computer, with the real connector reader:
 *
 *  - the Hub's Boards become two lists, "Flows" (the main one) and "Latest results"; a card offers both and a
 *    pull puts a flow's rows in a table;
 *  - a Board marked private is left out, and its name is nowhere in what the connector keeps;
 *  - an answer is bounded: Boards, results, a field's length, a kind Foundation doesn't know, a time that isn't;
 *  - a Hub that has no such list, or answers something else, leaves the card live with "unknown" and why;
 *  - with the studio and the Hub both down the card says offline.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-creationflows-"));
process.env.FOUNDATION_WORK_DIR = mkdtempSync(join(tmpdir(), "foundation-creationflows-work-"));
process.env.FOUNDATION_STARTER_DIR = "";

const { closeBoards, editBoard, getBoard, createBoardRow } = await import("../src/boards.ts");
const auth = await import("../src/auth.ts");
const { runTool } = await import("../src/tools.ts");
const { connectorValue, stopFlows } = await import("../src/flows.ts");
const { readConnector } = await import("../src/connectors.ts");
const { tableRows } = await import("../src/machineio.ts");
const { readCreationFlows, CREATION_MAX_FLOWS, CREATION_MAX_RESULTS_PER_FLOW, CREATION_MAX_ANSWER } = await import("../src/creationflows.ts");
const { appendSection, boardMaps, recordLists, uid } = await import("@foundation/protocol");
type PanelDoc = import("@foundation/protocol").PanelDoc;
type TableDoc = import("@foundation/protocol").TableDoc;
type Outlet = import("@foundation/protocol").Outlet;

const SECRET = "Unannounced product";
const boards = [
  {
    project: "Winter lookbook",
    nodes: 7,
    wires: 6,
    lastRun: { at: "2026-12-06T09:00:00.000Z", state: "finished" },
    results: [
      { id: "a_1", name: "Lookbook cover.png", kind: "image", at: "2026-12-06T09:00:00.000Z" },
      { id: "a_2", name: "Teaser.mp4", kind: "video", at: Date.parse("2026-12-06T10:00:00.000Z") },
    ],
  },
  { project: SECRET, private: true, nodes: 3, wires: 2, results: [{ id: "a_9", name: `${SECRET} render.png`, kind: "image", at: "2026-12-06T11:00:00.000Z" }] },
  { project: "Shop sign", nodes: 2, wires: 1 },
];

/** what the stand-in Hub answers for its list of Boards; a test swaps it */
let answer: { status: number; body: string } = { status: 200, body: JSON.stringify({ boards }) };
let hub: Server;

before(async () => {
  hub = createServer((req, res) => {
    if (req.url === "/v1/health") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ version: "9.9" }));
    if (req.url === "/v1/boards") return res.writeHead(answer.status, { "content-type": "application/json" }).end(answer.body);
    res.writeHead(404).end();
  });
  await new Promise<void>((done) => hub.listen(0, "127.0.0.1", done));
  const at = `http://127.0.0.1:${(hub.address() as AddressInfo).port}`;
  process.env.CREATION_HUB_URL = at;
  // the studio's address: nothing listens there, so only the Hub is up
  process.env.CREATION_URL = "http://127.0.0.1:9/";
});
after(async () => {
  hub?.close();
  stopFlows();
  closeBoards();
});

test("the Hub's Boards are two lists, and a private Board is not in them", async () => {
  answer = { status: 200, body: JSON.stringify({ boards }) };
  const state = await readConnector("creation", true);
  assert.equal(state.ok, true);
  assert.match(state.summary, /2 flows/);
  assert.deepEqual(
    recordLists(state.detail).map((l) => l.id),
    ["flows", "latestResults"],
  );
  const main = connectorValue(state);
  assert.deepEqual(main.rows, [
    { project: "Winter lookbook", nodes: 7, wires: 6, lastRun: "2026-12-06T09:00:00.000Z", state: "finished" },
    { project: "Shop sign", nodes: 2, wires: 1, lastRun: "", state: "not run" },
  ]);
  const results = connectorValue(state, "latestResults").rows;
  assert.deepEqual(
    results.map((r) => [r.name, r.kind, r.id]),
    [
      ["Teaser.mp4", "video", "a_2"],
      ["Lookbook cover.png", "image", "a_1"],
    ],
    "newest first, whichever way the Hub wrote the time",
  );
  assert.ok(!JSON.stringify(state).includes(SECRET), "a private Board's name is nowhere in the connector's state");
  assert.deepEqual(
    state.metrics.find((x) => x.label === "Flows left out"),
    { label: "Flows left out", value: "1 marked private", tone: "warn" },
  );
});

test("a card offers both lists, and a pull puts the flows in a table", async () => {
  answer = { status: 200, body: JSON.stringify({ boards }) };
  await readConnector("creation", true);
  const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
  const board = createBoardRow("Creation flows");
  const person = { boardId: board, actor: "Ada Lovelace", userId: ada.id, person: true };
  const sec = editBoard(board, "test", (doc) => appendSection(doc, "Studio"));
  const card = { id: uid("pnl"), kind: "panel", panel: "connector", connector: "creation", sectionId: sec.id, name: "Creation", x: 0, y: 0, float: false, bornAt: 1, w: 440, h: 300, ports: [{ id: "p_out", name: "out", dir: "out", type: "json" }] } as unknown as PanelDoc;
  editBoard(board, "test", (doc) => boardMaps(doc).objects.set(card.id, card));

  const out = (await runTool(person, "card_outlets", { card: card.id })) as { outlets: Outlet[] };
  assert.deepEqual(
    out.outlets.map((o) => [o.id, o.name, o.rows]),
    [
      ["flows", "Flows", 2],
      ["latestResults", "Latest results", 2],
    ],
  );
  const pulled = (await runTool(person, "pull_outlet", { card: card.id, outlet: "flows" })) as { table: string; rows: number };
  assert.equal(pulled.rows, 2);
  const table = boardMaps(getBoard(board).doc).objects.get(pulled.table) as TableDoc;
  const rows = tableRows(getBoard(board).doc, table);
  assert.ok(JSON.stringify(rows).includes("Winter lookbook") && JSON.stringify(rows).includes("Shop sign"));
  assert.ok(!JSON.stringify(rows).includes(SECRET));
});

test("an answer is bounded", () => {
  const many = Array.from({ length: CREATION_MAX_FLOWS + 3 }, (_, i) => ({ project: `P${i}`, nodes: 1, wires: 0 }));
  const cut = readCreationFlows({ boards: many });
  assert.equal(cut.flows.length, CREATION_MAX_FLOWS);
  assert.deepEqual(cut.left, [`3 past the first ${CREATION_MAX_FLOWS}`]);

  const odd = readCreationFlows({
    boards: [
      {
        project: "x".repeat(900),
        nodes: -4,
        wires: "many",
        lastRun: { at: 12, state: { deep: true } },
        results: [
          ...Array.from({ length: CREATION_MAX_RESULTS_PER_FLOW + 5 }, (_, i) => ({ name: `r${i}`, kind: "image", at: "2026-12-01T00:00:00Z" })),
        ],
      },
      { project: "Kinds", results: [{ name: "a", kind: "<script>", at: "never", bytes: "AAAA", dataUrl: "data:image/png;base64,AAAA" }, { kind: "image" }, "text", null] },
      "not a board",
      { nodes: 2 },
    ],
  });
  assert.equal((odd.flows[0].project as string).length, 200, "a field is cut");
  assert.deepEqual({ ...odd.flows[0], project: "" }, { project: "", nodes: 0, wires: 0, lastRun: "", state: "not run" });
  assert.equal(odd.latestResults.filter((r) => r.project !== "Kinds").length, CREATION_MAX_RESULTS_PER_FLOW);
  const kinds = odd.latestResults.filter((r) => r.project === "Kinds");
  assert.deepEqual(kinds, [{ project: "Kinds", name: "a", kind: "other", at: "", id: "" }], "only the named fields are kept: no bytes, no data URL");
  assert.deepEqual(odd.left, ["2 with no project name"]);

  for (const bad of [null, [], "boards", { boards: "none" }, { flows: [] }]) assert.throws(() => readCreationFlows(bad), /can't read|isn't one/);
});

test("a Hub with no such list, or another answer, leaves the card live and says unknown", async () => {
  const unknown = async () => {
    const s = await readConnector("creation", true);
    assert.equal(s.ok, true, "the Hub is up, so the card is live");
    assert.equal(s.detail, undefined, "no lists");
    assert.doesNotMatch(s.summary, /flow/);
    return String(s.metrics.find((x) => x.label === "Flows")?.value);
  };
  answer = { status: 404, body: "" };
  assert.equal(await unknown(), "unknown: this Hub doesn't list them yet");
  answer = { status: 500, body: "" };
  assert.equal(await unknown(), "unknown: the Hub answered 500");
  answer = { status: 200, body: "<html>" };
  assert.equal(await unknown(), "unknown: the Hub's list isn't JSON");
  answer = { status: 200, body: JSON.stringify({ projects: [] }) };
  assert.match(await unknown(), /^unknown: the Hub's list of flows isn't one/);
  answer = { status: 200, body: JSON.stringify({ boards: [], pad: "x".repeat(CREATION_MAX_ANSWER) }) };
  assert.equal(await unknown(), "unknown: the Hub's list is too long to read");
  // with no lists its plain port carries what it did before: the metrics
  const s = await readConnector("creation", true);
  assert.deepEqual(
    connectorValue(s).rows.map((r) => r.label),
    ["Studio", "Creation Hub", "Flows"],
  );
});

test("the studio and the Hub both down: offline, and why", async () => {
  const was = process.env.CREATION_HUB_URL;
  process.env.CREATION_HUB_URL = "http://127.0.0.1:9";
  try {
    const s = await readConnector("creation", true);
    assert.equal(s.ok, false);
    assert.match(s.summary, /^offline — not running/);
    assert.equal(s.detail, undefined);
  } finally {
    process.env.CREATION_HUB_URL = was;
  }
});
