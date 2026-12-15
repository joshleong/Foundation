import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendSection, boardMaps } from "@foundation/protocol";
import type { Req } from "../src/http.ts";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-meetings-"));
process.env.FOUNDATION_CLIENT_URL = "https://studio.example.test/?discard=this";
process.env.FOUNDATION_CALENDAR_ORGANIZER = "maya@example.test";
const { Router } = await import("../src/http.ts");
const { createSession, upsertUser } = await import("../src/auth.ts");
const { createBoardRow, editBoard, getBoard, closeBoards } = await import("../src/boards.ts");
const { setMember } = await import("../src/members.ts");
const { meetingRoutes } = await import("../src/meetings.ts");
const { runTool } = await import("../src/tools.ts");
const { attachHuddle } = await import("../src/huddles.ts");
const { run } = await import("../src/db.ts");
const router = new Router();
meetingRoutes(router);
after(() => { closeBoards(); mock.restoreAll(); });

test("a grid meeting is a single draft and one transcript, with a person's exact calendar approval", async () => {
  const maya = upsertUser("maya@example.test", "Maya");
  const eli = upsertUser("eli@example.test", "Eli");
  const outside = upsertUser("other@example.test", "Other");
  const boardId = createBoardRow("Design studio");
  setMember(boardId, maya.id, "owner");
  setMember(boardId, eli.id, "viewer");
  run("update users set role='viewer' where id=?", eli.id);
  const section = editBoard(boardId, "system", (doc) => appendSection(doc, "Design").id);
  const ctx = { boardId, userId: maya.id, actor: "Codex" };
  const data = { section, name: "Fan review", starts_at: "2090-04-01T09:00:00-10:00", duration_minutes: 45,
    attendees: ["eli@example.test", "ELI@example.test"], request_id: "review" };
  const tools = (args: object) => runTool(ctx, "schedule_meeting", args) as Promise<{ id: string; link: string; transcript: string }>;
  await assert.rejects(tools({ ...data, starts_at: "2090-04-01T09:00" }));
  await assert.rejects(runTool({ ...ctx, userId: eli.id }, "schedule_meeting", data));
  const first = await tools(data);
  assert.deepEqual(first, await tools(data));
  const objects = boardMaps(getBoard(boardId).doc).objects;
  assert.equal(objects.size, 2);
  assert.doesNotMatch(JSON.stringify([...objects.values()]), /eli@example/i);
  assert.equal((objects.get(first.transcript) as { transcriptOf: string }).transcriptOf, first.id);
  assert.deepEqual(Object.fromEntries(new URL(first.link).searchParams), { board: boardId, focus: first.id });
  const app = createSession(maya.id, 60000, "app");
  const agent = createSession(maya.id, 60000, "agent");
  const viewer = createSession(eli.id, 60000, "app");
  const outsider = createSession(outside.id, 60000, "app");
  const request = async (token: string, body?: object, suffix = "") => {
    const path = "/api/boards/" + boardId + "/meetings/" + first.id + (body ? "/send" : suffix);
    const route = router.match(body ? "POST" : "GET", path)!;
    const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
      params: route.params, headers: { authorization: "Bearer " + token }, url: path, query: new URLSearchParams(),
    }) as unknown as Req;
    return await route.handler(req, {} as never) as { draft: { revision: string; attendees: string[] }; sentAt: number; session: {lines: {speaker: string; text: string}[]} };
  };
  await assert.rejects(request(agent), { status: 403 });
  await assert.rejects(request(viewer), { status: 403 });
  await assert.rejects(request(outsider), { status: 404 });
  const old = await request(app);
  assert.deepEqual(old.draft.attendees, ["eli@example.test"]);
  const changed = await tools({ ...data, huddle: first.id, request_id: "edit" });
  assert.equal(changed.transcript, first.transcript);
  assert.equal(objects.size, 2);
  let calls = 0;
  for (const k of ["CLIENT_ID", "CLIENT_SECRET", "REFRESH_TOKEN"]) process.env["GOOGLE_CALENDAR_" + k] = "stand-in";
  mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    calls++;
    if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "stand-in" });
    assert.equal(url, "https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all");
    const event = JSON.parse(String(options.body));
    assert.equal(event.location, first.link);
    assert.equal(event.start.dateTime, "2090-04-01T19:00:00.000Z");
    assert.equal(event.end.dateTime, "2090-04-01T19:45:00.000Z");
    assert.deepEqual(event.attendees, [{email: "eli@example.test"}]);
    return Response.json({ id: event.id });
  });
  const body = { request_id: "approve", confirm: true, revision: (await request(app)).draft.revision, link: first.link };
  await assert.rejects(request(agent, body), { status: 403 });
  await assert.rejects(request(viewer, body), { status: 403 });
  await assert.rejects(request(app, { ...body, confirm: false }), { status: 400 });
  await assert.rejects(request(app, { ...body, revision: old.draft.revision }), { status: 409 });
  assert.equal(calls, 0);
  const sent = await request(app, body);
  assert.ok(sent.sentAt);
  assert.deepEqual(await request(app, body), sent);
  assert.equal(calls, 2);
  await assert.rejects(tools({ ...data, huddle: first.id, request_id: "replace" }), { status: 409 });
  const ws = () => Object.assign(new EventEmitter(), { readyState: 1, OPEN: 1, send() {} });
  const a = ws(), b = ws();
  attachHuddle(boardId, first.id, a as never, maya, true);
  attachHuddle(boardId, first.id, b as never, eli, true);
  a.emit("message", JSON.stringify({ t: "line", source: "speech", speaker: "Wrong", text: "Check airflow." }));
  b.emit("message", JSON.stringify({ t: "line", source: "typed", text: "I will test." }));
  a.emit("close");
  b.emit("close");
  const read = await request(viewer, undefined, "/transcript");
  assert.deepEqual(read.session.lines.filter((l) => /airflow|will test/.test(l.text)).map((l) => l.speaker), ["Maya"]);
  await assert.rejects(request(outsider, undefined, "/transcript"), { status: 404 });
});

test("a section is open by default, private drafts restrict the audience and only the organizer can change it", async () => {
  const owner = upsertUser("organizer@example.test", "Organizer");
  const invitee = upsertUser("invited@example.test", "Invited");
  const other = upsertUser("member@example.test", "Grid member");
  const boardId = createBoardRow("Product");
  for (const user of [owner, invitee, other]) setMember(boardId, user.id, "owner");
  const ctx = { boardId, userId: owner.id, actor: "Organizer" };
  const data = { name: "First look", starts_at: "2090-04-02T10:30:00Z", attendees: ["INVITED@example.test"],
    agenda: "Review the prototype together.", request_id: "open-room" };
  const { mayEnterMeeting } = await import("../src/meetingAccess.ts");
  const { meetingInviteRoutes } = await import("../src/meetingInvites.ts");
  meetingInviteRoutes(router);
  const { id } = await runTool(ctx, "schedule_meeting", data) as { id: string };
  assert.ok(mayEnterMeeting(other, boardId, id));
  const revise = (args: object, user = owner) => runTool({ ...ctx, userId: user.id }, "schedule_meeting", {
    ...data, huddle: id, private: true, ...args,
  });
  await assert.rejects(revise({ request_id: "take-over" }, other), { status: 403 });
  await revise({ request_id: "restrict" });
  assert.equal(mayEnterMeeting(other, boardId, id), false);
  assert.ok(mayEnterMeeting(invitee, boardId, id));
  assert.ok(mayEnterMeeting(owner, boardId, id));
  const panel = boardMaps(getBoard(boardId).doc).objects.get(id);
  assert.doesNotMatch(JSON.stringify(panel), /invited@|First look|prototype/i);
  const request = async (user: typeof owner, suffix = "") => {
    const path = "/api/boards/" + boardId + "/meetings/" + id + suffix;
    const route = router.match("GET", path)!;
    const req = Object.assign(Readable.from([]), {
      params: route.params, headers: { authorization: "Bearer " + createSession(user.id, 60000, "app") }, url: path, query: new URLSearchParams(),
    }) as unknown as Req;
    return await route.handler(req, {} as never) as { gridName: string; draft: { agenda: string }; link: string };
  };
  const review = await request(owner);
  assert.equal(review.gridName, "Product");
  assert.equal(review.draft.agenda, data.agenda);
  assert.equal(new URL(review.link).searchParams.get("focus"), id);
  await assert.rejects(request(invitee), { status: 403 });
  await assert.rejects(request(owner, "/invite"), { status: 403 });
  await assert.rejects(request(other, "/transcript"), { status: 403 });
  await assert.rejects(runTool({ ...ctx, userId: other.id }, "huddle_transcript", { huddle: id }), { status: 403 });
  await assert.rejects(revise({ request_id: "reopen", private: false }, other), { status: 403 });
  run("insert into huddle_sessions (id,huddle_id,board_id,started_at,ended_at,people_json) values (?,?,?,?,?,?)",
    "hs_closed_private", id, boardId, 1, 2, "[]");
  await assert.rejects(revise({ request_id: "publish", private: false }), { status: 409 });
  await assert.rejects(revise({ request_id: "more", attendees: [other.email] }), { status: 409 });
});

test("meeting requests survive concurrent retries and a fresh process with one draft revision", async () => {
  const { spawnSync } = await import("node:child_process");
  const { one } = await import("../src/db.ts");
  const user = upsertUser("retry@example.test", "Retry");
  const board = createBoardRow("Durable scheduling");
  const section = editBoard(board, "system", doc => appendSection(doc, "Review").id);
  const ctx = { boardId: board, userId: user.id, actor: "Builder" };
  const input = { section, name: "Durable review", starts_at: "2090-01-01T09:00:00-10:00", request_id: "durable-review" };
  const schedule = () => runTool(ctx, "schedule_meeting", input);
  const results = await Promise.all([schedule(), schedule(), schedule()]);
  assert.deepEqual(results[1], results[0]);
  assert.deepEqual(results[2], results[0]);
  assert.equal(boardMaps(getBoard(board).doc).objects.size, 2);
  const first = results[0] as { id: string; revision: string };
  const revision = JSON.parse(one<{ draft: string }>("select draft from grid_meetings where board=? and portal=?", board, first.id)!.draft).revision;
  assert.equal(first.revision, revision);
  assert.deepEqual(await schedule(), first);
  closeBoards();
  const script = `const { runTool } = await import(${JSON.stringify(new URL("../src/tools.ts", import.meta.url).href)}); const { closeBoards } = await import(${JSON.stringify(new URL("../src/boards.ts", import.meta.url).href)}); console.log(JSON.stringify(await runTool(${JSON.stringify(ctx)}, "schedule_meeting", ${JSON.stringify(input)}))); closeBoards();`;
  const child = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { encoding: "utf8", timeout: 60000, windowsHide: true });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout.trim()), first);
  assert.equal(boardMaps(getBoard(board).doc).objects.size, 2);
  assert.equal(JSON.parse(one<{ draft: string }>("select draft from grid_meetings where board=? and portal=?", board, first.id)!.draft).revision, revision);
});

test("a lost calendar create response reconciles a matching event without another insert", async () => {
  const user = upsertUser("maya@example.test", "Maya");
  const board = createBoardRow("Calendar reconciliation");
  const section = editBoard(board, "system", doc => appendSection(doc, "Review").id);
  const meeting = await runTool({ boardId: board, userId: user.id, actor: "Builder" }, "schedule_meeting", {
    section, name: "Reconcile review", starts_at: "2090-04-01T09:00:00-10:00", attendees: ["guest@example.test"], request_id: "reconcile",
  }) as { id: string; link: string; revision: string };
  const token = createSession(user.id, 60000, "app");
  const request = async (send = false) => {
    const path = `/api/boards/${board}/meetings/${meeting.id}${send ? "/send" : ""}`;
    const route = router.match(send ? "POST" : "GET", path)!;
    const body = { request_id: "send-reconcile", confirm: true, revision: meeting.revision, link: meeting.link };
    const req = Object.assign(Readable.from(send ? [Buffer.from(JSON.stringify(body))] : []), {
      params: route.params, headers: { authorization: "Bearer " + token }, query: new URLSearchParams(),
    }) as unknown as Req;
    return await route.handler(req, {} as never) as { sentAt: number | null };
  };
  for (const k of ["CLIENT_ID", "CLIENT_SECRET", "REFRESH_TOKEN"]) process.env["GOOGLE_CALENDAR_" + k] = "stand-in";
  let event: any;
  let inserts = 0, posts = 0, gets = 0;
  let mismatch = "";
  mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "stand-in" });
    if (options.method === "POST") {
      posts++;
      const next = JSON.parse(String(options.body));
      if (!event) { event = next; inserts++; throw new Error("response lost after insert"); }
      assert.equal(next.id, event.id);
      return new Response(null, { status: 409 });
    }
    gets++;
    assert.equal(options.method, "GET");
    assert.equal(url, `https://www.googleapis.com/calendar/v3/calendars/primary/events/${event.id}`);
    const copy = structuredClone(event);
    if (mismatch === "summary") copy.summary = "Different review";
    if (mismatch === "start") copy.start.dateTime = "2090-04-02T19:00:00Z";
    if (mismatch === "end") copy.end.dateTime = "2090-04-02T19:30:00Z";
    if (mismatch === "attendees") copy.attendees = [{ email: "other@example.test" }];
    return Response.json(copy);
  });
  await assert.rejects(request(true), { status: 502 });
  assert.equal((await request()).sentAt, null);
  for (const field of ["summary", "start", "end", "attendees"]) {
    mismatch = field;
    await assert.rejects(request(true), { status: 502 });
    assert.equal((await request()).sentAt, null);
  }
  mismatch = "";
  const sent = await request(true);
  assert.ok(sent.sentAt);
  const attempted = posts;
  assert.deepEqual(await request(true), sent);
  assert.equal(posts, attempted);
  assert.equal(inserts, 1);
  assert.equal(gets, 5);
});
