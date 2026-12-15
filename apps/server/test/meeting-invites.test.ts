import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Req } from "../src/http.ts";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-meeting-invites-"));
process.env.FOUNDATION_CLIENT_URL = "https://studio.example.test/?discard=this";
process.env.SLACK_BOT_TOKEN = "stand-in";
process.env.SLACK_API_BASE = "http://127.0.0.1:9";

const { Router } = await import("../src/http.ts");
const { createSession, upsertUser } = await import("../src/auth.ts");
const { createBoardRow, closeBoards } = await import("../src/boards.ts");
const { runTool } = await import("../src/tools.ts");
const { meetingInviteRoutes } = await import("../src/meetingInvites.ts");
const chat = await import("../src/chat.ts");
const { setMember } = await import("../src/members.ts");
const { run } = await import("../src/db.ts");
const router = new Router();
meetingInviteRoutes(router);
after(() => { closeBoards(); mock.restoreAll(); });

const maya = upsertUser("maya@example.test", "Maya");
const eli = upsertUser("eli@example.test", "Eli");
const outside = upsertUser("outside@example.test", "Other");
const boardId = createBoardRow("Studio");
setMember(boardId, maya.id, "owner");
setMember(boardId, eli.id, "viewer");
run("update users set role='viewer' where id=?", eli.id);
const draft = await runTool({ boardId, userId: maya.id, actor: "Agent" }, "schedule_meeting", {
  name: "Test <!channel> @everyone <@U123> https://other.example.test",
  agenda: "Pick a finish. <@team> https://other.example.test/ hidden@example.test",
  attendees: ["hidden@example.test"], starts_at: "2090-04-01T09:00:00-10:00", request_id: "draft",
}) as { id: string; link: string };
const path = "/api/boards/" + boardId + "/meetings/" + draft.id + "/invite";
const person = createSession(maya.id, 60000, "app");
async function invite(body?: object, token = person) {
  const route = router.match(body ? "POST" : "GET", path)!;
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
    params: route.params, headers: { authorization: "Bearer " + token }, url: path, query: new URLSearchParams({ zone: "Pacific/Honolulu" }),
  }) as unknown as Req;
  return await route.handler(req, {} as never) as { text: string; revision: string; sent: boolean };
}

test("only an editor can confirm the exact meeting and privately invite a person once", async () => {
  const { text, revision } = await invite();
  assert.match(text, /9:00 AM/);
  assert.match(text, /Pick a finish/);
  assert.match(text, /Studio  \/  Workspace  \/  Grid access required/);
  assert.ok(text.endsWith(draft.link));
  assert.doesNotMatch(text, /@|<|>|hidden|discard|other\.example/);
  const body = { text, revision, kind: "person", id: eli.id, confirm: true, request_id: "invite" };
  await assert.rejects(invite(body, createSession(maya.id, 60000, "agent")), { status: 403 });
  await assert.rejects(invite(body, createSession(eli.id, 60000, "app")), { status: 403 });
  await assert.rejects(invite(body, createSession(outside.id, 60000, "app")), { status: 404 });
  await assert.rejects(invite({ ...body, confirm: false }), { status: 400 });
  await assert.rejects(invite({ ...body, text: "other" }), { status: 409 });
  const hidden = chat.createChannel(chat.personParty(outside), { kind: "private", name: "private" });
  await assert.rejects(invite({ ...body, kind: "channel", id: hidden.id }), { status: 404 });
  const bridge = chat.createChannel(chat.personParty(maya), { kind: "open", name: "team", origin: { service: "slack", externalId: "C00000" } });
  await assert.rejects(invite({ ...body, kind: "channel", id: bridge.id }), { status: 409 });
  assert.ok((await invite(body)).sent);
  assert.ok((await invite(body)).sent);
  const dm = chat.openDirect([maya, eli].map(chat.personParty));
  assert.equal(chat.canSeeChannel(outside, dm), false);
  const messages = chat.pageMessages(dm.id).messages;
  assert.equal(messages.length, 1);
  assert.equal(messages[0].text, text);
  assert.equal(messages[0].author.id, maya.id);
  assert.deepEqual(messages[0].mentions, []);
  assert.deepEqual(messages[0].place, { board: boardId, object: draft.id, label: "Join meeting" });
});

test("a reviewed Slack post is delivered once and an uncertain outcome is never repeated on retry", async () => {
  const { text, revision } = await invite();
  const body = { text, revision, kind: "slack", id: "C00001", confirm: true, request_id: "slack" };
  let calls = 0;
  mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    if (url.includes("/conversations.info")) return Response.json({ ok: true, channel: { id: body.id, is_member: true } });
    assert.equal(url, process.env.SLACK_API_BASE + "/chat.postMessage");
    assert.equal(JSON.parse(String(options.body)).text, text);
    assert.doesNotMatch(String(options.body), /hidden@example/);
    if (++calls > 1) throw new Error("lost response");
    return Response.json({ ok: true, ts: "1" });
  });
  await assert.rejects(invite({ ...body, text: "@channel" }), { status: 409 });
  await assert.rejects(invite({ ...body, id: "U12345" }), { status: 400 });
  assert.ok((await invite(body)).sent);
  assert.ok((await invite(body)).sent);
  assert.equal(calls, 1);
  const uncertain = { ...body, request_id: "lost" };
  await assert.rejects(invite(uncertain), { status: 502 });
  await assert.rejects(invite(uncertain), { status: 409 });
  assert.equal(calls, 2);
});

test("a Slack teammate must be active, the invitation is from the bot, and retry sends once", async () => {
  const { text, revision } = await invite();
  const body = { text, revision, kind: "slack-person", id: "UABCDE1234", confirm: true, request_id: "person" };
  let posts = 0;
  let active = false;
  mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    if (url.includes("/users.info")) return Response.json({ ok: true, user: { id: body.id, deleted: !active } });
    const message = JSON.parse(String(options.body));
    assert.equal(message.channel, body.id);
    assert.equal(message.text, text);
    assert.equal(message.username, undefined);
    posts++;
    return Response.json({ ok: true, ts: "2" });
  });
  await assert.rejects(invite(body), { status: 409 });
  active = true;
  assert.ok((await invite(body)).sent);
  assert.ok((await invite(body)).sent);
  assert.equal(posts, 1);
});

test("a meeting checks current Slack membership and never makes the bot join a channel", async () => {
  const { text, revision } = await invite();
  const body = { text, revision, kind: "slack", id: "C00002", confirm: true, request_id: "removed" };
  const calls: string[] = [];
  let member = true;
  mock.method(globalThis, "fetch", async (url: string) => {
    const method = new URL(url).pathname.slice(1);
    calls.push(method);
    if (method === "conversations.info") return Response.json({ ok: true, channel: { id: body.id, is_member: member } });
    return Response.json({ ok: false, error: "not_in_channel" });
  });
  const { channelInfo } = await import("../src/slack.ts");
  await channelInfo(body.id);
  member = false;
  await assert.rejects(invite(body), { status: 409 });
  assert.deepEqual(calls, ["conversations.info", "conversations.info"]);
  member = true;
  await assert.rejects(invite(body), { status: 502 });
  assert.deepEqual(calls.slice(2), ["conversations.info", "chat.postMessage"]);
});
