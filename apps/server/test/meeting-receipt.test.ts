import { after, test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appendSection, boardMaps } from "@foundation/protocol";
import type { Req } from "../src/http.ts";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-calendar-receipt-"));
process.env.FOUNDATION_CLIENT_URL = "https://studio.example.test";
process.env.FOUNDATION_CALENDAR_ORGANIZER = "owner@example.test";
for (const key of ["CLIENT_ID", "CLIENT_SECRET", "REFRESH_TOKEN"]) process.env["GOOGLE_CALENDAR_" + key] = "fixture";
const { createSession, upsertUser } = await import("../src/auth.ts");
const { createBoardRow, editBoard, getBoard, closeBoards } = await import("../src/boards.ts");
const { setMember } = await import("../src/members.ts");
const { run } = await import("../src/db.ts");
const { Router } = await import("../src/http.ts");
const { meetingRoutes } = await import("../src/meetings.ts");
const { runTool } = await import("../src/tools.ts");
after(closeBoards);

const router = new Router();
meetingRoutes(router);
const guest = upsertUser("guest@example.test", "Guest");
const owner = upsertUser("owner@example.test", "Owner");
const editor = upsertUser("editor@example.test", "Editor");
const other = upsertUser("other@example.test", "Outside");
const viewer = upsertUser("viewer@example.test", "Viewer");
run("update users set role='viewer' where id=?", viewer.id);
const boardId = createBoardRow("Planning");
setMember(boardId, owner.id, "owner");
setMember(boardId, editor.id, "editor");
setMember(boardId, viewer.id, "viewer");
const ctx = { boardId, userId: owner.id, actor: owner.name };
const section = editBoard(boardId, "system", doc => appendSection(doc, "Kickoff").id);
const draft = { name: "Launch", section, starts_at: "2020-06-01T09:00:00-10:00", duration_minutes: 45, attendees: ["guest@example.test"] };
const event = {
  title: draft.name, start: "2020-06-01T19:00:00Z", end: "2020-06-01T19:45:00Z",
  url: "https://www.google.com/calendar/event?eid=YXNkZmdoaWo", organizer: "other-calendar@example.test",
  location: "https://foundation-chatserver.vercel.app/grid/company/meetings",
  guests: [{ email: "guest@example.test", response: "needsAction" }], notified: true,
};
const schedule = (request_id: string, values = {}) =>
  runTool(ctx, "schedule_meeting", { ...draft, ...values, request_id }) as Promise<{ id: string; link: string }>;
async function request(portal: string, suffix = "", data?: object, user = owner, kind: "app" | "agent" = "app") {
  const path = "/api/boards/" + boardId + "/meetings/" + portal + suffix;
  const route = router.match(data ? "POST" : "GET", path)!;
  const req = Object.assign(Readable.from(data ? [Buffer.from(JSON.stringify(data))] : []), {
    params: route.params, headers: { authorization: "Bearer " + createSession(user.id, 60000, kind) }, url: path, query: new URLSearchParams(),
  }) as unknown as Req;
  return await route.handler(req, {} as never) as {
    linked: boolean; receipt?: typeof event; receiptProfiles?: {id:string; name:string; email:string}[]; link: string; sentAt: number | null; canSend: boolean; draft: { revision: string };
  };
}

test("only the organizer links the matching outside event, even after it ended, without sending", async t => {
  const network = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected request"); });
  const { id } = await schedule("past");
  const body = { request_id: "import", event };
  await assert.rejects(request(id, "/receipt", body, owner, "agent"), { status: 403 });
  await assert.rejects(request(id, "/receipt", body, other), { status: 404 });
  await assert.rejects(request(id, "/receipt", body, viewer), { status: 403 });
  await assert.rejects(request(id, "/receipt", body, editor), { status: 403 });
  assert.equal((await request(id)).linked, false);
  const result = await request(id, "/receipt", body);
  assert.deepEqual(result, { linked: true, receipt: event });
  assert.deepEqual(await request(id, "/receipt", body), result);
  await assert.rejects(request(id, "/receipt", { ...body, event: { ...event, notified: false } }), { status: 409 });
  const second = await schedule("second");
  await assert.rejects(request(second.id, "/receipt", body), { status: 409 });
  const review = await request(id);
  assert.deepEqual(review.receipt, event);
  assert.equal(review.link, event.location);
  assert.equal(review.canSend, false);
  assert.equal(review.sentAt, null);
  const others = await request(id, "", undefined, editor);
  assert.ok(others.linked && !others.canSend && !("receipt" in others));
  assert.ok(!("receiptProfiles" in others));
  assert.ok(Array.isArray(review.receiptProfiles));
  assert.equal(review.receiptProfiles[0]?.id,guest.id);
  for (const profile of review.receiptProfiles) {
    assert.ok(event.guests.some(g => g.email === profile.email));
    assert.deepEqual(Object.keys(profile).sort(),["email","id","name"]);
  }
  assert.equal(others.draft, null);
  for (const visible of [others, [...boardMaps(getBoard(boardId).doc).objects.values()]])
    assert.doesNotMatch(JSON.stringify(visible), /other-calendar|needsAction|YXNkZmdoaWo|grid\/company\/meetings/);
  await assert.rejects(request(id, "/send", { confirm: true, revision: review.draft.revision, link: review.link, request_id: "resend" }), { status: 409 });
  await assert.rejects(schedule("edit", { huddle: id }), { status: 409 });
  assert.equal(network.mock.callCount(), 0);
});

test("event pages and destinations are exact, the calendar account can differ, private rooms stay private", async () => {
  const { id, link } = await schedule("private", { private: true });
  const receipt = (changes: object) => request(id, "/receipt", { request_id: "strict", event: { ...event, location: link, ...changes } });
  for (const url of [
    "http://calendar.google.com/calendar/event?eid=abc",
    "https://calendar.google.com.attacker.test/calendar/event?eid=abc",
    "https://example@calendar.google.com/calendar/event?eid=abc",
    "https://calendar.google.com/calendar/event?eid=abc&token=hidden",
    "https://calendar.google.com/calendar/event?eid=abc#hidden",
    "https://www.google.com/url?q=elsewhere",
    "https://calendar.google.com/calendar/render?action=TEMPLATE",
  ]) await assert.rejects(receipt({ url }), { status: 400 });
  for (const location of [link + "#other", event.location, "https://example.test"])
    await assert.rejects(receipt({ location }), { status: 400 });
  await assert.rejects(receipt({ start: "2020-06-01T19:00:00" }), { status: 400 });
  await assert.rejects(receipt({ sentAt: 123 }), { status: 400 });
  for (const mismatch of [{ title: "Other" }, { end: event.start }, { guests: [] }, { guests: [...event.guests, ...event.guests] }])
    await assert.rejects(receipt(mismatch), { status: 409 });
  const linked = await receipt({ url: "https://calendar.google.com/calendar/u/0/r/eventedit/ZXhhbXBsZQ", notified: false });
  assert.equal(linked.receipt?.notified, false);
  await assert.rejects(request(id, "", undefined, editor), { status: 403 });
});

test("an in-flight or completed native Google send excludes a competing import", async t => {
  const { id, link } = await schedule("future", { starts_at: "2090-06-01T19:00:00Z" });
  const body = { request_id: "competing", event: { ...event, location: link, start: "2090-06-01T19:00:00Z", end: "2090-06-01T19:45:00Z" } };
  const { draft } = await request(id);
  let started!: () => void;
  let finish!: () => void;
  const posting = new Promise<void>(resolve => { started = resolve; });
  const complete = new Promise<void>(resolve => { finish = resolve; });
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "fixture" });
    started();
    await complete;
    return Response.json({ id: "fixture" });
  });
  const sending = request(id, "/send", { confirm: true, revision: draft.revision, link, request_id: "send" });
  await posting;
  try { await assert.rejects(request(id, "/receipt", body), { status: 409 }); }
  finally { finish(); }
  assert.ok((await sending).sentAt);
  await assert.rejects(request(id, "/receipt", body), { status: 409 });
  assert.equal((await request(id)).linked, false);
});
