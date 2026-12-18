import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boardMaps, visionPorts, VISION_NATIVE, type PanelDoc } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "native-vision-"));
process.env.FOUNDATION_STARTER_DIR = "";
const { closeBoards, getBoard, editBoard, createBoardRow } = await import("../src/boards.ts");
const { upsertUser } = await import("../src/auth.ts");
const { addPanel, runTool } = await import("../src/tools.ts");
const { feedConnectors, stopFlows } = await import("../src/flows.ts");
const { liveVision } = await import("../src/visionnative.ts");
after(() => { stopFlows(); closeBoards(); });

test("the native reader takes a bounded, verified list only from the local listener", async (t) => {
  const token = "b".repeat(64);
  const safe = { format: "vision-foundation/1", projects: [{ id: "one", title: "Bench" }], systems: [{ id: "two", title: "Water", components: 3 }] };
  let body = JSON.stringify({ ...safe, unrequested: "private" });
  let status = 200;
  let calls = 0;
  const server = createServer((req, res) => {
    calls++;
    assert.equal(req.url, "/foundation");
    assert.equal(req.method, "GET");
    assert.equal(req.headers.authorization, "Bearer " + token);
    res.writeHead(status, { location: "/must-not-follow" }).end(body);
  });
  t.after(() => { server.close(); });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  process.env.VISION_AGUI_PORT = String(address.port);
  await assert.rejects(liveVision({ token, url: "https://example.com" }), /token/);
  await assert.rejects(liveVision({ token: "short" }), /token/);
  assert.equal(calls, 0);
  assert.deepEqual(await liveVision({ token }), safe);
  status = 302;
  await assert.rejects(liveVision({ token }), /Open Vision/);
  assert.equal(calls, 2);
  status = 401;
  body = token;
  await assert.rejects(liveVision({ token }), (e: Error) => /refused/.test(e.message) && !e.message.includes(token));
  status = 200;
  body = JSON.stringify({ ...safe, projects: Array(501).fill(safe.projects[0]) });
  await assert.rejects(liveVision({ token }), /unsupported/);
  body = "a".repeat(2 * 1024 * 1024 + 1);
  await assert.rejects(liveVision({ token }), /Open Vision/);
});

test("Code Mode and a wired table see only published Vision lists, without fetching from the computer", async () => {
  const user = upsertUser("reader@example.test", "Reader");
  const boardId = createBoardRow("Vision");
  const ctx = { boardId, actor: "Test", userId: user.id };
  const card = addPanel(ctx, { name: "Vision", panel: "connector", connector: VISION_NATIVE, ports: visionPorts() });
  const script = async () => runTool(ctx, "run_code", {
    code: `return (await foundation.card_outlets({card:"${card.id}",outlet:"systems"})).rows`,
  }) as Promise<{ result: unknown }>;
  const lists = await runTool(ctx, "card_outlets", { card: card.id });
  assert.match(JSON.stringify(lists), /Publish a list/);
  const systems = [["id", "title", "components"], ["water", "Water", 3]];
  editBoard(boardId, "test", (doc) => boardMaps(doc).objects.set(card.id, { ...card, outputs: { systems } }));
  const expected = [{ id: "water", title: "Water", components: 3 }];
  assert.deepEqual((await script()).result, expected);
  const pull = await runTool(ctx, "pull_outlet", { card: card.id, outlet: "systems", request_id: "sys" }) as { table: string; port: string };
  assert.equal(pull.port, "systems");
  const table = await runTool(ctx, "read_card", { id: pull.table });
  assert.match(JSON.stringify(table), /Water/);
  await feedConnectors(boardId, true);
  await runTool(ctx, "refresh_outlets", { card: card.id });
  const same = boardMaps(getBoard(boardId).doc).objects.get(card.id) as PanelDoc;
  assert.deepEqual(same.outputs, { systems });
});
