/**
 * Agent accounts (2026-12-12, Josh: "allow the agents to create accounts and let you speak with them in there"),
 * through the scripted runtime (FOUNDATION_AGENT_SCRIPT=1), on real routes with real sessions.
 *
 * Checked: only a person's own session makes one (not a viewer, an agent's bearer or the service token), and a retry
 * makes it once; a name is nobody's yet (an agent here, an account, a person, by name, handle or first name); it is
 * listed with who it is and who made it, @mentionable and DM-able; a mention starts a turn on its runtime whose reply
 * is authored by the account and whose system prompt carries its `about`; an agent's message never starts its turn;
 * only its maker or an admin changes or archives it, archiving needs confirm and keeps its messages; an agent proposes
 * one (chat_propose_account) and only a person in the conversation creates or declines it (never a bearer), a second
 * press answers with how it stands, and a name taken meanwhile is a 409 that leaves the proposal open.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChatAgentAccount, ChatChannelView, ChatMessage } from "@foundation/protocol";
import type { ChatAgentInfo } from "../src/chatagents.ts";

const dir = mkdtempSync(join(tmpdir(), "foundation-chataccounts-"));
process.env.FOUNDATION_DATA_DIR = join(dir, "data");
process.env.FOUNDATION_ADMIN_EMAILS = "boss@formindustries.com";
process.env.FOUNDATION_SERVICE_TOKEN = "s".repeat(40);
process.env.FOUNDATION_AGENT_SCRIPT = "1";
process.env.FOUNDATION_SCRIPT_STEP_MS = "20";
process.env.FOUNDATION_CHAT_FLUSH_MS = "20";
process.env.FOUNDATION_CHAT_PREVIEWS = "0";
process.env.T3CODE_HOME = join(dir, "no-vision");

const auth = await import("../src/auth.ts");
const { run } = await import("../src/db.ts");
const { Router, HttpError, json } = await import("../src/http.ts");
const chat = await import("../src/chat.ts");
const agents = await import("../src/chatagents.ts");
const { runTool } = await import("../src/tools.ts");
const { closeBoards, createBoardRow } = await import("../src/boards.ts");
const { stopT3 } = await import("../src/t3host.ts");

const boss = auth.upsertUser("boss@formindustries.com", "Boss Person");
const ada = auth.upsertUser("ada@formindustries.com", "Ada Lovelace");
const kai = auth.upsertUser("kai@formindustries.com", "Kai Moana");
const cy = auth.upsertUser("cy@formindustries.com", "Cy Twombly");
const vic = auth.upsertUser("vic@formindustries.com", "Vic Viewer");
for (const u of [ada, kai, cy]) run("update users set role = 'member' where id = ?", u.id);
run("update users set role = 'viewer' where id = ?", vic.id);
vic.role = "viewer";
const cookieOf = (id: string) => `foundation_session=${auth.createSession(id)}`;
const C = { boss: cookieOf(boss.id), ada: cookieOf(ada.id), kai: cookieOf(kai.id), cy: cookieOf(cy.id), vic: cookieOf(vic.id) };
const adaAgent = auth.createSession(ada.id, 3600_000, "agent");
const SERVICE = process.env.FOUNDATION_SERVICE_TOKEN!;
const grid = createBoardRow("Accounts grid");

let server: Server;
let base = "";
before(async () => {
  const r = new Router();
  chat.chatRoutes(r);
  agents.chatAgentRoutes(r);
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
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  agents._resetChatAgents();
  stopT3();
  server?.closeAllConnections();
  server?.close();
  closeBoards();
});

type Who = string | { bearer: string; agent?: string };
async function api<T = Record<string, unknown>>(who: Who, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (typeof who === "string") headers.cookie = who;
  else {
    headers.authorization = `Bearer ${who.bearer}`;
    if (who.agent) headers["x-foundation-agent"] = who.agent;
  }
  const res = await fetch(`http://${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch { /* text */ }
  return { status: res.status, body: parsed as T, text };
}
const ok = async <T = Record<string, unknown>>(who: Who, method: string, path: string, body?: unknown) => {
  const r = await api<T>(who, method, path, body);
  assert.ok(r.status < 300, `${method} ${path} → ${r.status} ${r.text}`);
  return r.body;
};
const say = (who: Who, channel: string, text: string, more: Record<string, unknown> = {}) =>
  ok<{ message: ChatMessage }>(who, "POST", `/api/chat/channels/${channel}/messages`, { text, ...more }).then((b) => b.message);
const make = (who: Who, body: Record<string, unknown>) => api<{ account: ChatAgentAccount }>(who, "POST", "/api/chat/agents", body);
const listed = async () => (await ok<{ agents: ChatAgentInfo[] }>(C.ada, "GET", "/api/chat/agents")).agents;
const until = async (what: string, check: () => boolean, ms = 20_000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) assert.fail(`waited ${ms} ms for: ${what}`);
    await new Promise((r) => setTimeout(r, 15));
  }
};
const live = () => agents.turnsFor(ada).filter((t) => t.status !== "done" && t.status !== "stopped" && t.status !== "error");
const settle = (ms = 300) => new Promise((r) => setTimeout(r, ms));
const replies = (channel: string, root: string, name: string) =>
  chat.pageMessages(channel, { root, limit: 200 }).messages.filter((m) => m.id !== root && m.author.kind === "agent" && m.author.name === name);

let general = "";
let torqueReply = "";
const ABOUT = "Torque keeps the fastener specs: it answers with the value, the standard and the source.";

test("only a person's own session makes an account, and a retry makes it once", async () => {
  general = (await ok<{ channels: ChatChannelView[] }>(C.ada, "GET", "/api/chat")).channels.find((c) => c.name === "general")!.id;
  await ok(C.kai, "GET", "/api/chat");
  const body = { name: "Torque", via: "claude", about: ABOUT, request_id: "mk-1" };
  assert.equal((await make(C.vic, body)).status, 403, "a viewer");
  assert.equal((await make({ bearer: adaAgent, agent: "Wren" }, body)).status, 403, "an agent's bearer");
  assert.equal((await make({ bearer: SERVICE }, body)).status, 403, "the service token");
  const first = await make(C.ada, body);
  assert.equal(first.status, 200, first.text);
  assert.deepEqual(
    { name: first.body.account.name, via: first.body.account.via, about: first.body.account.about, createdBy: first.body.account.createdBy, createdByName: first.body.account.createdByName },
    { name: "Torque", via: "claude", about: ABOUT, createdBy: ada.id, createdByName: "Ada Lovelace" },
  );
  const again = await make(C.ada, body);
  assert.equal(again.status, 200);
  assert.equal(again.body.account.createdAt, first.body.account.createdAt, "the same account");
  const t = (await listed()).find((a) => a.name === "Torque")!;
  assert.equal(t.kind, "account");
  assert.equal(t.state, "ready", "as ready as Claude's runtime");
  assert.equal(t.host, "foundation");
  assert.equal(t.about, ABOUT);
  assert.equal(t.createdByName, "Ada Lovelace");
  assert.ok((await ok<{ agents: Array<{ name: string }> }>(C.kai, "GET", "/api/chat")).agents.some((a) => a.name === "Torque"), "@ offers it");
});

test("a name is nobody's yet, and is a name", async () => {
  const tries: Array<[string, number]> = [
    ["torque", 409], // an account, any case
    ["Claude", 409], // an agent this server has
    ["Shiba", 409],
    ["Ada Lovelace", 409], // a person
    ["Kai.Moana", 409], // a person's handle
    ["Cy", 409], // a person's first name (@cy finds Cy)
    ["x", 400],
    ["no@signs!", 400],
    ["here", 400],
    ["a".repeat(41), 400],
  ];
  for (const [name, status] of tries) assert.equal((await make(C.kai, { name, about: "x" })).status, status, name);
  assert.equal((await make(C.kai, { name: "Gauge", via: "t3:nobody", about: "x" })).status, 400, "a runtime this server doesn't have");
  assert.equal((await make(C.kai, { name: "Gauge", about: "x".repeat(2001) })).status, 400);
});

test("an @mention of an account is a turn on its runtime, by the account, told who it is", async () => {
  const asked = await say(C.kai, general, "@torque what's the M6 torque?");
  assert.ok(asked.mentions.includes("agent:Torque"));
  await until("a reply", () => replies(general, asked.id, "Torque").length === 1);
  await until("it settles", () => live().length === 0);
  const [reply] = replies(general, asked.id, "Torque");
  torqueReply = reply.id;
  assert.equal(reply.author.kind, "agent");
  assert.equal(reply.author.via, "claude");
  assert.equal(reply.author.forName, "Kai Moana");
  assert.match(reply.text, /\*\*Torque\*\* here/, "the run spoke as the account");
  const info = agents.chatAgents().find((a) => a.name === "Torque")!;
  const system = agents.chatSystem(info, chat.getChannel(general)!, kai, true);
  assert.ok(system.includes(ABOUT), "its about is in the system prompt");
  assert.match(system, /made by Ada Lovelace/);
  assert.ok(!agents.chatSystem(agents.chatAgents().find((a) => a.name === "Claude")!, chat.getChannel(general)!, kai, true).includes("<about>"), "only an account's");
});

test("an agent's message never starts an account's turn", async () => {
  const byAgent = await say({ bearer: adaAgent, agent: "Wren" }, general, "@torque are you there?");
  assert.ok(byAgent.mentions.includes("agent:Torque"));
  await settle();
  assert.equal(live().length, 0);
  assert.equal(replies(general, byAgent.id, "Torque").length, 0);
});

test("a DM with an account, and a conversation with it, are answered", async () => {
  const dm = await ok<{ channel: ChatChannelView }>(C.kai, "POST", "/api/chat/channels", { kind: "dm", members: ["agent:Torque"] });
  const m = await say(C.kai, dm.channel.id, "M8?");
  await until("a DM reply", () => chat.pageMessages(dm.channel.id).messages.some((x) => x.author.name === "Torque" && x.root === null));
  await until("it settles", () => live().length === 0);
  assert.ok(m);
  const conv = await ok<{ channel: ChatChannelView }>(C.kai, "POST", "/api/chat/agents/Torque/open");
  assert.equal(conv.channel.kind, "agent");
  assert.equal(conv.channel.agent?.name, "Torque");
});

test("its maker or an admin changes it; archiving needs confirm and keeps its messages", async () => {
  assert.equal((await api(C.kai, "POST", "/api/chat/agents/Torque/profile", { about: "hijacked" })).status, 403);
  assert.equal((await api({ bearer: adaAgent }, "POST", "/api/chat/agents/Torque/profile", { about: "by my agent" })).status, 403);
  const changed = await ok<{ account: ChatAgentAccount }>(C.ada, "POST", "/api/chat/agents/Torque/profile", { about: "Torque, now with metric and imperial." });
  assert.equal(changed.account.about, "Torque, now with metric and imperial.");
  assert.equal((await api(C.ada, "POST", "/api/chat/agents/Torque/profile", { via: "t3:nobody" })).status, 400);
  await ok(C.boss, "POST", "/api/chat/agents/Torque/profile", { character: "wren" });
  assert.equal((await listed()).find((a) => a.name === "Torque")?.character, "wren");
  assert.equal((await api(C.ada, "POST", "/api/chat/agents/Torque/archive", {})).status, 400, "confirm");
  assert.equal((await api(C.kai, "POST", "/api/chat/agents/Torque/archive", { confirm: true })).status, 403);
  const said = chat.pageMessages(general, { limit: 200 }).messages.length;
  await ok(C.ada, "POST", "/api/chat/agents/Torque/archive", { confirm: true });
  assert.ok(!(await listed()).some((a) => a.name === "Torque"), "no longer listed");
  const asked = await say(C.kai, general, "@torque still there?");
  await settle();
  assert.equal(replies(general, asked.id, "Torque").length, 0, "an archived account doesn't answer");
  assert.ok(said > 0);
  const kept = chat.getMessage(torqueReply)!;
  assert.equal(kept.author.name, "Torque");
  assert.equal(kept.deletedAt, null, "its messages stay");
  assert.match(kept.text, /Torque/);
  assert.equal((await make(C.kai, { name: "Torque", about: "x" })).status, 409, "an archived name is never worn again");
});

test("an agent proposes an account; only a person in the conversation creates or declines it", async () => {
  const room = await ok<{ channel: ChatChannelView }>(C.ada, "POST", "/api/chat/channels", { kind: "private", name: "fixtures", members: [kai.id] });
  const ctx = { boardId: grid, actor: "Wren", userId: ada.id, person: false } as never;
  const proposed = (await runTool(ctx, "chat_propose_account", { channel: "#fixtures", name: "Fixture Finder", about: "Finds fixtures in the store.", request_id: "p-1" })) as { id: string; state: string };
  assert.equal(proposed.state, "proposed");
  const m = chat.getMessage(proposed.id)!;
  assert.equal(m.type, "account");
  assert.equal(m.author.kind, "agent");
  assert.equal(m.author.name, "Wren");
  assert.deepEqual(m.account, { name: "Fixture Finder", via: "claude", about: "Finds fixtures in the store.", state: "proposed" });
  await settle(100);
  assert.equal(live().length, 0, "a proposal starts nothing");
  await assert.rejects(runTool(ctx, "chat_propose_account", { channel: "#fixtures", name: "Claude", about: "x" }), /already an agent/);
  await assert.rejects(runTool({ boardId: grid, actor: "Wren", userId: cy.id, person: false } as never, "chat_propose_account", { channel: "#fixtures", name: "Sneaky", about: "x" }), /no channel/);

  const press = (who: Who, create: boolean) => api<{ message: ChatMessage; account?: ChatAgentAccount }>(who, "POST", `/api/chat/messages/${m.id}/account`, { create, request_id: "r-1" });
  assert.equal((await press({ bearer: adaAgent, agent: "Wren" }, true)).status, 403, "an agent can't press it");
  assert.equal((await press({ bearer: SERVICE }, true)).status, 403);
  assert.equal((await press(C.cy, true)).status, 404, "someone outside the conversation");
  assert.equal(chat.getMessage(m.id)!.account?.state, "proposed");
  const made = await press(C.kai, true);
  assert.equal(made.status, 200, made.text);
  assert.equal(made.body.message.account?.state, "created");
  assert.equal(made.body.message.account?.by, "Kai Moana");
  assert.equal(made.body.account?.proposedBy, "Wren");
  assert.equal(made.body.account?.createdBy, kai.id);
  const twice = await press(C.ada, false);
  assert.equal(twice.status, 200);
  assert.equal(twice.body.message.account?.state, "created", "a second press answers with how it stands");
  assert.ok((await listed()).some((a) => a.name === "Fixture Finder" && a.proposedBy === "Wren"));

  // declined
  const p2 = (await runTool(ctx, "chat_propose_account", { channel: "#fixtures", name: "Bolt Counter", about: "Counts bolts." })) as { id: string };
  const no = await ok<{ message: ChatMessage }>(C.ada, "POST", `/api/chat/messages/${p2.id}/account`, { create: false, request_id: "r-2" });
  assert.equal(no.message.account?.state, "declined");
  assert.ok(!(await listed()).some((a) => a.name === "Bolt Counter"));

  // a name taken meanwhile: 409, and the proposal stays open
  const p3 = (await runTool(ctx, "chat_propose_account", { channel: "#fixtures", name: "Nut Sorter", about: "Sorts nuts." })) as { id: string };
  await ok(C.ada, "POST", "/api/chat/agents", { name: "Nut Sorter", about: "mine first", request_id: "mk-2" });
  assert.equal((await api(C.kai, "POST", `/api/chat/messages/${p3.id}/account`, { create: true, request_id: "r-3" })).status, 409);
  assert.equal(chat.getMessage(p3.id)!.account?.state, "proposed");
});
