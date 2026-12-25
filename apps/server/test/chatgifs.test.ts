/**
 * The GIF shelf (src/chatgifs.ts): only GIFs in conversations this person can read, and ones they kept and may still open;
 * found by name, by what was said with them and by what was said before; the same picture once; never an agent's; and
 * keeping a file they can't open answers like one that isn't there.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChatChannelView, ChatGif, ChatMessage } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-chatgifs-"));
process.env.FOUNDATION_ADMIN_EMAILS = "boss@normal.dev";

const { run } = await import("../src/db.ts");
const auth = await import("../src/auth.ts");
const { Router, HttpError, json } = await import("../src/http.ts");
const chat = await import("../src/chat.ts");
const { gifRoutes, gifScore } = await import("../src/chatgifs.ts");
const { storeFile } = await import("../src/files.ts");
const { closeBoards } = await import("../src/boards.ts");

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
  gifRoutes(r);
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

/** a GIF of one frame; `n` makes its bytes its own */
const gif = (n: number) => Buffer.from([...Buffer.from("GIF89a"), 4, 0, 3, 0, 0xf0, 0, 0, n, n, n, 255, 255, 255, 0x2c, 0, 0, 0, 0, 4, 0, 3, 0, 0, 2, 3, 0x84, 0x8f, 0x05, 0, 0x3b]);
const put = (n: number, name: string, by: string, boardId = "chat") => storeFile(gif(n), { name, mime: "image/gif", boardId, userId: by });
const say = (who: Who, channel: string, text: string, files: string[] = []) => ok<{ message: ChatMessage }>(who, `/api/chat/channels/${channel}/messages`, { text, files, request_id: `r${Math.random()}` }).then((r) => r.message);
const make = (who: Who, body: Record<string, unknown>) => ok<{ channel: ChatChannelView }>(who, "/api/chat/channels", body).then((r) => r.channel);
const shelf = (who: Who, q = "") => ok<{ gifs: ChatGif[] }>(who, `/api/chat/gifs?q=${encodeURIComponent(q)}`).then((r) => r.gifs);
const names = (gs: ChatGif[]) => gs.map((g) => g.file.name);

test("a person's shelf: what they can read, the same picture once, found by its name and the words around it", async () => {
  const room = await make("ada", { name: "printer-room", kind: "open" });
  const secret = await make("ada", { name: "quiet", kind: "private" });
  const dance = await put(1, "dance.gif", ada.id);
  await say("kai", room.id, "the first bracket came off the printer whole");
  await say("ada", room.id, "yes!!", [dance.id]);
  await say("ada", secret.id, "for the birthday", [(await put(2, "cake.gif", ada.id)).id]);
  await say("kai", room.id, "", [(await put(3, "slow-clap.gif", kai.id)).id]);
  // the same picture again, uploaded afresh, under another name
  await say("kai", room.id, "again, again", [(await put(1, "dance again.gif", kai.id)).id]);

  assert.deepEqual(names(await shelf("ada")), ["dance again.gif", "slow-clap.gif", "cake.gif"]);
  assert.deepEqual(names(await shelf("kai")), ["dance again.gif", "slow-clap.gif"], "Kai isn't in #quiet");
  assert.deepEqual(names(await shelf("boss")), ["dance again.gif", "slow-clap.gif"], "nor is an admin");
  assert.deepEqual(await shelf("kai", "birthday"), [], "and its words find nothing for them");

  assert.deepEqual(names(await shelf("ada", "clap")), ["slow-clap.gif"]);
  assert.deepEqual(names(await shelf("kai", "bracket printer")), ["dance again.gif"], "by what was said before it, the first time it was sent");
  assert.deepEqual(await shelf("ada", "bracket cake"), [], "every word has to be there");
  const [found] = await shelf("ada", "birthday");
  assert.equal(found.words, "for the birthday");
  assert.deepEqual([found.from?.channel.name, found.from?.by, found.file.w, found.file.h], ["#quiet", "Ada Lovelace", 4, 3]);
});

test("a name counts for more than what was said, and that for more than what was around", () => {
  assert.deepEqual([gifScore("clap", { name: "slow-clap.gif", words: "", around: "" }), gifScore("clap", { name: "a.gif", words: "clap!", around: "" }), gifScore("clap", { name: "a.gif", words: "", around: "a clap" }), gifScore("lap", { name: "slow-clap.gif", words: "", around: "" }), gifScore("gif", { name: "a.gif", words: "", around: "" })], [3, 2, 1, 0, 0]);
});

test("kept ones come first, are each person's own, and leave with the message that carried them", async () => {
  const [last, clap] = await shelf("kai");
  assert.equal(clap.kept, false);
  await ok("ada", `/api/chat/gifs/${clap.file.id}/keep`, { on: true });
  assert.deepEqual(names(await shelf("ada")).slice(0, 1), ["slow-clap.gif"]);
  assert.equal((await shelf("ada"))[0].kept, true);
  assert.equal((await shelf("kai")).some((g) => g.kept), false);
  await ok("ada", `/api/chat/gifs/${clap.file.id}/keep`, { on: false });
  assert.equal((await shelf("ada"))[0].file.name, last.file.name);
  await ok("ada", `/api/chat/gifs/${clap.file.id}/keep`, { on: true });
  const gone = await fetch(`${base}/api/chat/messages/${clap.from!.message}`, { method: "DELETE", headers: { "content-type": "application/json", ...AS.kai }, body: JSON.stringify({ confirm: true }) });
  assert.equal(gone.status, 200);
  assert.ok(!names(await shelf("ada")).includes("slow-clap.gif"), "Ada can't open it now, kept or not");
  assert.ok(names(await shelf("kai")).every((n) => n !== "slow-clap.gif"), "a removed message carries nothing");
});

test("one put up straight to the shelf is its uploader's alone until it is sent", async () => {
  const f = await put(9, "mine.gif", ada.id);
  await ok("ada", `/api/chat/gifs/${f.id}/keep`, { on: true });
  const mine = (await shelf("ada", "mine"))[0];
  assert.deepEqual([mine.file.name, mine.from, mine.kept], ["mine.gif", null, true]);
  assert.equal((await ask("kai", `/api/chat/gifs/${f.id}/keep`, { on: true })).status, 404);
  assert.deepEqual(await shelf("kai", "mine"), []);
});

test("a file they can't open can't be kept, whatever it belongs to; nor a picture that isn't a GIF; and an agent has no shelf", async () => {
  run("insert into boards (id, name, created_at, updated_at) values ('sealed', 'Sealed', 0, 0)");
  run("insert into board_members (board_id, user_id, role, added_at) values ('sealed', ?, 'owner', 0)", ada.id);
  const onGrid = await put(20, "plans.gif", ada.id, "sealed");
  assert.equal((await ask("kai", `/api/chat/gifs/${onGrid.id}/keep`, { on: true })).status, 404, "a grid they aren't on");
  assert.equal((await ask("ada", `/api/chat/gifs/${onGrid.id}/keep`, { on: true })).status, 200);
  assert.equal((await ask("ada", "/api/chat/gifs/f_none/keep", { on: true })).status, 404);
  const png = await storeFile(Buffer.from("not a gif"), { name: "x.png", mime: "image/png", boardId: "chat", userId: ada.id });
  assert.equal((await ask("ada", `/api/chat/gifs/${png.id}/keep`, { on: true })).status, 400);
  for (const who of ["agent", "nobody"] as const) {
    assert.ok([401, 403].includes((await ask(who, "/api/chat/gifs")).status), who);
    assert.ok([401, 403].includes((await ask(who, `/api/chat/gifs/${onGrid.id}/keep`, { on: true })).status), who);
  }
});
