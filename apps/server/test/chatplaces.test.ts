/**
 * A chat file and the grids it is on (src/chatplaces.ts): where one went, for those who can see the grid; where a grid's
 * file was said, for those who can read the message and nobody else; put there once per request_id, never by a viewer.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boardMaps, type ChatChannelView, type ChatFilePlace, type ChatFileSaid, type ChatMessage } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-chatplaces-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@normal.dev";

const auth = await import("../src/auth.ts");
const { Router, HttpError, json } = await import("../src/http.ts");
const chat = await import("../src/chat.ts");
const { placeRoutes } = await import("../src/chatplaces.ts");
const { setMember } = await import("../src/members.ts");
const { setBoardRole } = await import("../src/roles.ts");
const { runTool } = await import("../src/tools.ts");
const { storeFile } = await import("../src/files.ts");
const { closeBoards, createBoardRow, editBoard } = await import("../src/boards.ts");

const ada = auth.upsertUser("ada@normal.dev", "Ada Lovelace");
const kai = auth.upsertUser("kai@normal.dev", "Kai Moreno");
const boss = auth.upsertUser("boss@normal.dev", "Bo Admin");
const cookie = (id: string) => ({ cookie: `foundation_session=${auth.createSession(id)}` });
const AS = { ada: cookie(ada.id), kai: cookie(kai.id), boss: cookie(boss.id), agent: { authorization: `Bearer ${auth.createSession(ada.id, 3600_000, "agent")}` }, nobody: {} };
type Who = keyof typeof AS;

let server: Server;
let base = "";
before(async () => {
  const r = new Router();
  chat.chatRoutes(r);
  placeRoutes(r);
  server = createServer(async (rawReq, res) => {
    const req = rawReq as Parameters<Parameters<typeof r.get>[1]>[0];
    const url = new URL(req.url ?? "/", "http://local");
    req.query = url.searchParams;
    try {
      const m = r.match(req.method ?? "GET", url.pathname);
      if (!m) throw new HttpError(404, "not found");
      req.params = m.params;
      const out = await m.handler(req, res);
      if (!res.headersSent && out !== undefined) json(res, out);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) json(res, { error: (e as Error).message }, status);
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
  closeBoards();
});

async function ask<T = Record<string, unknown>>(who: Who, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(base + path, { method: body === undefined ? "GET" : "POST", headers: { "content-type": "application/json", ...AS[who] }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as T };
}
async function ok<T>(who: Who, path: string, body?: unknown): Promise<T> {
  const r = await ask<T>(who, path, body);
  assert.ok(r.status < 300, `${path} → ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}

const say = (who: Who, channel: string, text: string, files: string[] = []) => ok<{ message: ChatMessage }>(who, `/api/chat/channels/${channel}/messages`, { text, files, request_id: `r${Math.random()}` }).then((r) => r.message);
const make = (who: Who, body: Record<string, unknown>) => ok<{ channel: ChatChannelView }>(who, "/api/chat/channels", body).then((r) => r.channel);
const put = (words: string, name: string, by: string) => storeFile(Buffer.from(words), { name, mime: "application/pdf", boardId: "chat", userId: by });
const went = (who: Who, id: string) => ok<{ places: Record<string, ChatFilePlace[]> }>(who, `/api/chat/file-places?ids=${id}`).then((r) => r.places[id]);
const said = (who: Who, id: string) => ok<{ said: ChatFileSaid[] }>(who, `/api/chat/files/${id}/said`).then((r) => r.said);
const by = (u: { id: string; name: string }, boardId: string) => ({ boardId, actor: u.name, userId: u.id, person: true });

/** a grid with one section, "Bench", whose people are these */
function grid(name: string, people: Array<[{ id: string }, "owner" | "editor" | "viewer"]>): string {
  const id = createBoardRow(name);
  for (const [u, role] of people) {
    setMember(id, u.id, role);
    if (role === "viewer") setBoardRole(boss, id, u.id, "viewer");
  }
  editBoard(id, "test", (doc) => boardMaps(doc).sections.set("bench", { id: "bench", name: "Bench", c0: 0, r0: 0, c1: 0, r1: 0 } as never));
  return id;
}

test("a file put on a grid from a private conversation: the grid's people see the picture, only the conversation's people see where it was said", async () => {
  const quiet = await make("ada", { name: "quiet", kind: "private" });
  const f = await put("bracket rev C", "bracket rev C.pdf", ada.id);
  const m = await say("ada", quiet.id, "the drawing", [f.id]);
  const shop = grid("Shop floor", [[ada, "owner"], [kai, "viewer"]]);
  assert.deepEqual(await went("ada", f.id), [], "nowhere yet");

  const card = (await runTool(by(ada, shop), "place_file", { file: f.id, section: "bench", request_id: "once" })) as { id: string; file: string };
  const again = (await runTool(by(ada, shop), "place_file", { file: f.id, section: "bench", request_id: "once" })) as { id: string };
  assert.equal(again.id, card.id, "asked twice with one request_id, put there once");
  assert.deepEqual(await went("ada", f.id), [{ board: shop, name: "Shop floor", card: card.id }]);

  // from the card's own file, back to the message
  const [back] = await said("ada", card.file);
  assert.deepEqual([back.message, back.seq, back.channel.name, back.by], [m.id, m.seq, "#quiet", "Ada Lovelace"]);
  assert.deepEqual(await said("kai", card.file), [], "Kai sees the card, and not that it came from #quiet");
  assert.equal((await ask("kai", `/api/chat/files/${f.id}/said`)).status, 404, "nor can they ask about the message's own file");
  assert.deepEqual(await went("kai", f.id), []);
  assert.deepEqual(await said("boss", card.file), [], "nor does an admin, who can see every grid");
});

test("where it went names only grids the person can see, and only while a card shows it", async () => {
  const room = await make("ada", { name: "photos", kind: "open" });
  const f = await put("a photo", "photo.pdf", ada.id);
  await say("ada", room.id, "", [f.id]);
  const mine = grid("Ada's own", [[ada, "owner"]]);
  const both = grid("Both", [[ada, "owner"], [kai, "editor"]]);
  await runTool(by(ada, mine), "place_file", { file: f.id, section: "bench" });
  const shared = (await runTool(by(ada, both), "place_file", { file: f.id, section: "bench" })) as { id: string };
  assert.deepEqual((await went("ada", f.id)).map((p) => p.name).sort(), ["Ada's own", "Both"]);
  assert.deepEqual((await went("kai", f.id)).map((p) => p.name), ["Both"]);

  editBoard(both, "test", (doc) => boardMaps(doc).sections.set("bench", { ...boardMaps(doc).sections.get("bench")!, archived: true }));
  assert.deepEqual(await went("kai", f.id), [], "its section was archived");
  editBoard(both, "test", (doc) => boardMaps(doc).sections.set("bench", { ...boardMaps(doc).sections.get("bench")!, archived: undefined }));
  assert.equal((await went("kai", f.id)).length, 1);
  editBoard(both, "test", (doc) => boardMaps(doc).objects.delete(shared.id));
  assert.deepEqual(await went("kai", f.id), [], "the card was taken away");
});

test("a viewer can't put one there, a stranger can't either, and an agent asks neither question", async () => {
  const room = await make("ada", { name: "open-room", kind: "open" });
  const f = await put("plans", "plans.pdf", ada.id);
  await say("ada", room.id, "", [f.id]);
  const board = grid("Looked at", [[ada, "owner"], [kai, "viewer"]]);
  await assert.rejects(() => runTool(by(kai, board), "place_file", { file: f.id, section: "bench" }), (e: Error & { status?: number }) => e.status === 403);
  assert.deepEqual(await went("ada", f.id), []);
  for (const path of [`/api/chat/file-places?ids=${f.id}`, `/api/chat/files/${f.id}/said`]) {
    assert.equal((await ask("agent", path)).status, 403);
    assert.equal((await ask("nobody", path)).status, 401);
  }
});

test("a removed message is not where it was said", async () => {
  const room = await make("ada", { name: "removed-room", kind: "open" });
  const f = await put("oops", "oops.pdf", ada.id);
  const m = await say("ada", room.id, "wrong one", [f.id]);
  assert.equal((await said("ada", f.id)).length, 1);
  await fetch(`${base}/api/chat/messages/${m.id}`, { method: "DELETE", headers: { "content-type": "application/json", ...AS.ada }, body: JSON.stringify({ confirm: true }) });
  assert.deepEqual(await said("ada", f.id), []);
});
