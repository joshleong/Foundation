import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Req } from "../src/http.ts";
import { appendSection } from "@foundation/protocol";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-calendar-"));
process.env.FOUNDATION_CLIENT_URL = process.env.FOUNDATION_PUBLIC_URL = "https://studio.example.test";
process.env.GOOGLE_CALENDAR_CLIENT_ID = "calendar-test";
process.env.GOOGLE_CALENDAR_CLIENT_SECRET = "secret-stand-in";
process.env.FOUNDATION_CALENDAR_ORGANIZER = "";

const { Router } = await import("../src/http.ts");
const { createSession, upsertUser, revokeSession } = await import("../src/auth.ts");
const { createBoardRow, editBoard, closeBoards } = await import("../src/boards.ts");
const { meetingRoutes } = await import("../src/meetings.ts");
const { runTool } = await import("../src/tools.ts");
const { one } = await import("../src/db.ts");
const { config } = await import("../src/config.ts");
const router = new Router();
meetingRoutes(router);
after(() => { closeBoards(); mock.restoreAll(); });

async function call(token: string, path = "/auth/calendar", body?: object) {
  const url = new URL(path, config.publicUrl);
  const method = body ? "POST" : "GET";
  const route = router.match(method, url.pathname)!;
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), {
    method, params: route.params, headers: { authorization: "Bearer " + token }, url: path, query: url.searchParams,
  }) as unknown as Req;
  const res = { writeHead(status: number, headers: { location: string }) {
    assert.equal(status, 303);
    assert.equal(headers.location, "/auth/calendar/return");
  }, end() {} };
  return await route.handler(req, res as never) as { url: string; connected: boolean; revision: string; available: boolean; canSend: boolean; draft: { revision: string }; sentAt: number };
}

test("calendar consent belongs to one live sign-in and one verified account, then only that person can confirm a meeting", async () => {
  const ada = upsertUser("ada@example.test", "Ada");
  const app = createSession(ada.id, 60000, "app");
  const other = createSession(ada.id, 60000, "app");
  const agent = createSession(ada.id, 60000, "agent");
  const kai = createSession(upsertUser("kai@example.test", "Kai").id, 60000, "app");
  const start = "/auth/calendar/begin", finish = "/auth/calendar/complete", disconnect = "/auth/calendar/disconnect";
  const body = { request_id: "request" };
  let events = 0, exchanges = 0, challenge = "", email = ada.email, verified = true;
  const granted = "https://www.googleapis.com/auth/calendar.events.owned";
  let scope = granted;
  mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    assert.equal(opts.redirect, "error");
    if (url === "https://oauth2.googleapis.com/token") {
      const fields = opts.body as URLSearchParams;
      if (fields.get("grant_type") === "authorization_code") {
        exchanges++;
        assert.equal(createHash("sha256").update(fields.get("code_verifier")!).digest("base64url"), challenge);
        assert.equal(fields.get("code"), "code-stand-in");
        return Response.json({ access_token: "access-stand-in", refresh_token: "refresh-stand-in", scope });
      }
      assert.equal(fields.get("refresh_token"), "refresh-stand-in");
      return Response.json({ access_token: "access-stand-in" });
    }
    assert.equal(new Headers(opts.headers).get("authorization"), "Bearer access-stand-in");
    if (url === "https://openidconnect.googleapis.com/v1/userinfo") return Response.json({ email, email_verified: verified });
    assert.equal(url, "https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all");
    events++;
    assert.deepEqual(JSON.parse(String(opts.body)).attendees, []);
    return Response.json({});
  });
  await assert.rejects(call(agent), { status: 403 });
  await assert.rejects(call(agent, start, body), { status: 403 });
  const pub = config.publicUrl;
  config.publicUrl = "http://localhost:4410";
  assert.equal((await call(app)).available, false);
  await assert.rejects(call(app, start, body), { status: 409 });
  config.publicUrl = pub;
  const attempt = async (token: string, id: string, denied = false) => {
    const data = { request_id: id };
    const first = await call(token, start, data);
    assert.deepEqual(await call(token, start, data), first);
    const u = new URL(first.url);
    assert.equal(u.origin, "https://accounts.google.com");
    assert.equal(u.searchParams.get("redirect_uri"), pub + "/auth/calendar/callback");
    assert.equal(u.searchParams.get("scope"), "openid email " + granted);
    assert.equal(first.url.includes(token), false);
    assert.doesNotMatch(first.url, /secret-stand-in/);
    challenge = u.searchParams.get("code_challenge")!;
    assert.deepEqual(await call(token, finish, data), { pending: true });
    const callback = "/auth/calendar/callback?state=" + u.searchParams.get("state") + (denied ? "&error=access_denied" : "&code=code-stand-in");
    await call("", callback);
    await assert.rejects(call("", callback), { status: 409 });
    return data;
  };
  await assert.rejects(call("", "/auth/calendar/callback?state=wrong&code=no"), { status: 409 });
  const expired = await attempt(other, "expired");
  revokeSession(other);
  await assert.rejects(call(other, finish, expired), { status: 401 });
  await assert.rejects(call(app, finish, expired), { status: 409 });
  await assert.rejects(call(app, finish, await attempt(app, "denied", true)), { status: 400 });
  assert.equal(exchanges, 0);
  email = "other@example.test";
  await assert.rejects(call(app, finish, await attempt(app, "wrong")), { status: 403 });
  email = ada.email;
  verified = false;
  await assert.rejects(call(app, finish, await attempt(app, "unverified")), { status: 403 });
  verified = true;
  scope = "openid email";
  await assert.rejects(call(app, finish, await attempt(app, "partial")), { status: 403 });
  assert.equal((await call(app)).connected, false);
  scope = granted;
  const ok = await attempt(app, "ok");
  await assert.rejects(call(kai, finish, ok), { status: 409 });
  await assert.rejects(call(agent, finish, ok), { status: 403 });
  const connected = await call(app, finish, ok);
  assert.deepEqual(await call(app, finish, ok), connected);
  assert.equal(exchanges, 4);
  assert.equal(connected.connected, true);
  assert.equal((await call(kai)).connected, false);
  assert.doesNotMatch(JSON.stringify([connected, one("select * from calendar_links")]), /stand-in/);
  assert.equal(events, 0);
  const boardId = createBoardRow("Meeting");
  const section = editBoard(boardId, "system", (doc) => appendSection(doc, "Studio").id);
  const portal = await runTool({ boardId, userId: ada.id, actor: "Ada" }, "schedule_meeting", {
    section, name: "Design review", starts_at: "2090-01-01T00:00:00Z", request_id: "review",
  }) as { id: string; link: string };
  const path = "/api/boards/" + boardId + "/meetings/" + portal.id;
  const review = await call(app, path);
  assert.equal(review.canSend, true);
  assert.equal((await call(kai, path)).canSend, false);
  const send = { request_id: "send", confirm: true, revision: review.draft.revision, link: portal.link };
  await assert.rejects(call(kai, path + "/send", send), { status: 403 });
  await assert.rejects(call(app, path + "/send", { ...send, confirm: false }), { status: 400 });
  const sent = await call(app, path + "/send", send);
  assert.ok(sent.sentAt);
  assert.deepEqual(await call(app, path + "/send", send), sent);
  assert.equal(events, 1);
  const remove = { request_id: "stop", confirm: true, revision: connected.revision };
  await assert.rejects(call(agent, disconnect, remove), { status: 403 });
  await assert.rejects(call(app, disconnect, { ...remove, confirm: false }), { status: 400 });
  await call(kai, disconnect, remove);
  assert.equal((await call(app)).connected, true);
  assert.equal((await call(app, disconnect, remove)).connected, false);
  assert.equal((await call(app, disconnect, remove)).connected, false);
  assert.equal((await call(app, path)).canSend, false);
});
