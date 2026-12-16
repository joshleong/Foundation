import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { ServerResponse } from "node:http";
import type { DesktopStep, VoiceChoice } from "@foundation/protocol";
import type { Req } from "../src/http.ts";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-voice-"));
process.env.FOUNDATION_SERVICE_TOKEN = "s".repeat(40);
process.env.FOUNDATION_DEV_LOGIN = "0";
process.env.FOUNDATION_PUBLIC_URL = "http://localhost:4410";
delete process.env.FOUNDATION_BEHIND_PROXY;
const { registerVoiceDesk } = await import("../src/voiceDesk.ts");
const { HttpError, Router } = await import("../src/http.ts");
const { config } = await import("../src/config.ts");
const { createSession, revokeSession, upsertUser } = await import("../src/auth.ts");
const { closeBoards, ensureBoardRow } = await import("../src/boards.ts");
const { db } = await import("../src/db.ts");
const { setPref } = await import("../src/prefs.ts");
const { store, stored, _forgetAgentSettings } = await import("../src/agentkinds.ts");
const { localOnlyRefusal } = await import("../src/network.ts");
after(closeBoards);

const admin = upsertUser("admin@example.test", "Ada");
const viewer = upsertUser("visitor@example.test", "Vic");
db.prepare("update users set role='admin' where id = ?").run(admin.id);
db.prepare("update users set role='viewer' where id = ?").run(viewer.id);
ensureBoardRow("company", "Company");
ensureBoardRow("other", "Other");
const signedIn = { cookie: "foundation_session=" + createSession(admin.id) };
const otherSession = { authorization: "Bearer " + createSession(admin.id, 60_000, "app") };
const windowId = "42-7601";
const image = "data:image/jpeg;base64,/9j/c3ludGhldGlj";
const step: DesktopStep = { kind: "click", x: 0.5, y: 0.3 };
const key = "synthetic".repeat(5);
const text = "Open the latest quote";

function fixture() {
  const router = new Router();
  const calls: string[] = [];
  const acted: DesktopStep[] = [];
  const model = { choice: step as VoiceChoice, fail: false };
  const windows = {
    available: true,
    async list() { calls.push("list"); return [{ id: windowId, title: "Synthetic window" }]; },
    async capture(id: string) {
      assert.equal(id, windowId);
      calls.push("capture");
      return { title: "Synthetic window", stamp: "frame-stamp", image, width: 500, height: 200 };
    },
    async act(id: string, stamp: string, action: DesktopStep) {
      assert.deepEqual([id, stamp], [windowId, "frame-stamp"]);
      acted.push(action);
    },
  };
  registerVoiceDesk(router, windows, async (provider, secret, input) => {
    assert.equal(secret, key);
    if (input.surface === "window") assert.equal(input.image, image);
    calls.push(provider);
    if (model.fail) throw new Error(secret + " " + input.text);
    return model.choice;
  });
  let serial = 0;
  async function call(
    path = "", body: Record<string, unknown> = {}, headers: Record<string, string> = signedIn,
    board = "company", method = path ? "POST" : "GET",
  ) {
    const url = "/api/boards/" + board + "/voice" + path;
    const route = router.match(method, url);
    assert.ok(route);
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ request_id: String(++serial), ...body }))]), {
      method, url, params: route.params, query: new URLSearchParams(), headers: { host: "localhost:4410", ...headers }, socket: { remoteAddress: "127.0.0.1" },
    }) as unknown as Req;
    const res = { setHeader(name: string, value: string) { assert.deepEqual([name, value], ["cache-control", "no-store"]); } } as unknown as ServerResponse;
    return await route.handler(req, res) as Record<string, unknown>;
  }
  return { call, calls, acted, model, windows };
}

test("only a local admin's person session on an active grid reaches any voice controls", async () => {
  const { call, calls } = fixture();
  const cases: Record<string, string>[] = [
    {}, { cookie: "foundation_session=" + createSession(viewer.id) }, { authorization: "Bearer " + createSession(admin.id, 60_000, "agent") },
    { authorization: "Bearer " + process.env.FOUNDATION_SERVICE_TOKEN }, { ...signedIn, "x-forwarded-for": "127.0.0.1" }, { ...signedIn, host: "192.168.1.8" },
  ];
  for (const headers of cases) {
    await assert.rejects(call("/windows", {}, headers), (e) => e instanceof HttpError && [401, 403].includes(e.status));
  }
  await assert.rejects(call("", {}, signedIn, "missing"), /active grid/);
  for (const path of ["", "/key", "/windows", "/capture", "/preview", "/apply"]) {
    assert.ok(localOnlyRefusal({ method: "POST", headers: {}, socket: { remoteAddress: "192.168.1.9" } } as Req, "/api/boards/company/voice" + path));
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(await call("", {}, otherSession), { jev: false, openai: false, screen: true, desktop: true });
});

test("sealed key, explicit removal, no provider substitution, no model body or key in errors or audit", async () => {
  const { call, model, calls } = fixture();
  const set = (value: string) => call("/key", { key: value }, signedIn, "company", "PUT");
  const clear = (confirm: boolean) => call("/key", { confirm }, signedIn, "company", "DELETE");
  await assert.rejects(call("/preview", { provider: "jev", text }), /TypeSafe key/);
  await assert.rejects(call("/preview", { provider: "openai", text }), /OpenAI key/);
  await assert.rejects(set(key + "\r\nbad"), /one line/);
  assert.deepEqual(await set(key), { jev: true, openai: false, screen: true, desktop: true });
  const saved = db.prepare("select value, sealed from agent_settings where name='jev_key'").get();
  assert.equal(saved?.sealed, 1);
  assert.notEqual(saved?.value, key);
  _forgetAgentSettings();
  assert.equal(stored("jev_key"), key);
  model.fail = true;
  const request = { request_id: "preview", provider: "jev", text, targets: ["Document"], image };
  await assert.rejects(call("/preview", request), /voice step failed/);
  await assert.rejects(call("/preview", request), /voice step failed/);
  assert.deepEqual(calls, ["jev"]);
  await assert.rejects(clear(false), /Confirm/);
  assert.equal((await clear(true)).jev, false);
  const records = JSON.stringify(db.prepare("select * from audit_log").all());
  for (const privateText of [key, text, image]) assert.equal(records.includes(privateText), false);
});

test("one fresh frame, one explicit approval, one execution even on concurrent retries", async () => {
  const { call, calls, acted } = fixture();
  store(admin, "openai_key", key, { secret: true });
  const { frameId, stamp } = await call("/capture", { windowId });
  assert.equal(stamp, undefined);
  const request = { request_id: "preview", provider: "openai", text, frameId };
  const [a, b] = await Promise.all([call("/preview", request), call("/preview", request)]);
  assert.deepEqual(a, b);
  assert.deepEqual(a.choice, step);
  assert.equal(typeof a.approval, "string");
  assert.deepEqual(calls, ["capture", "openai"]);
  await assert.rejects(call("/preview", { ...request, text: "Another request" }), /already used/);
  const apply = { request_id: "apply", approval: a.approval, confirm: true };
  await assert.rejects(call("/apply", { ...apply, confirm: false }), /Confirm/);
  await assert.rejects(call("/apply", { ...apply, action: step }), /request/);
  await assert.rejects(call("/apply", apply, otherSession), /Capture/);
  await assert.rejects(call("/apply", apply, signedIn, "other"), /Capture/);
  assert.deepEqual(acted, []);
  assert.deepEqual(await Promise.all([call("/apply", apply), call("/apply", apply)]), [{ ok: true }, { ok: true }]);
  await assert.rejects(call("/apply", { ...apply, request_id: "again" }), /Capture/);
  assert.deepEqual(acted, [step]);
  const records = JSON.stringify(db.prepare("select * from audit_log").all());
  for (const hidden of [a.approval, frameId, windowId, "Synthetic window", text, image]) assert.equal(records.includes(String(hidden)), false);
});

test("capture, decision and approval expire or become invalid when replaced or revoked", async (t) => {
  const { call, acted, model } = fixture();
  store(admin, "openai_key", key, { secret: true });
  const now = Date.now();
  const preview = (frameId: unknown) => call("/preview", { provider: "openai", frameId, text });
  const apply = (approval: unknown) => call("/apply", { approval, confirm: true });
  const { frameId } = await call("/capture", { windowId });
  await assert.rejects(call("/preview", { frameId, image, provider: "openai", text }), /request/);
  const { approval } = await preview(frameId);
  model.choice = { kind: "risky" };
  assert.equal((await preview(frameId)).approval, undefined);
  await assert.rejects(apply(approval), /Capture/);
  model.choice = step;
  const stale = await preview(frameId);
  t.mock.method(Date, "now", () => now + 40_000);
  await assert.rejects(apply(stale.approval), /Capture/);
  const last = await preview(frameId);
  setPref(admin.id, "computer_use", "never");
  try {
    assert.equal((await call()).screen, false);
    await assert.rejects(call("/windows"), /Never/);
    await assert.rejects(apply(last.approval), /Never/);
    await assert.rejects(call("/preview", { provider: "openai", text, image }), /Never/);
  } finally {
    setPref(admin.id, "computer_use", "ask");
  }
  await assert.rejects(preview(frameId), /Capture/);
  const newer = await call("/capture", { windowId });
  t.mock.method(Date, "now", () => now + 180_000);
  await assert.rejects(preview(newer.frameId), /Capture/);
  assert.deepEqual(acted, []);
});

test("local preview reads only the chosen frame and applies the approved literal once", async () => {
  const { call, calls, acted, windows } = fixture();
  const grid = await call("/preview", { provider: "local", text: "Find Orders", targets: ["Tools", "Orders"] });
  assert.deepEqual(grid, { choice: { kind: "focus", index: 1 } });
  assert.deepEqual(await call("/windows"), { windows: [{ id: windowId, title: "Synthetic window" }] });
  const capture = { request_id: "shot", windowId };
  const frame = await call("/capture", capture);
  assert.deepEqual(await call("/capture", capture), frame);
  const preview = (text: string) => call("/preview", { provider: "local", text, frameId: frame.frameId });
  assert.deepEqual(await preview("delete everything"), { choice: { kind: "risky" } });
  assert.deepEqual(await preview("click 125 99"), { choice: { kind: "unclear" } });
  const { approval, choice } = await preview("type Quote 124");
  assert.deepEqual(acted, []);
  assert.deepEqual(choice, { kind: "type", text: "Quote 124" });
  await call("/apply", { approval, confirm: true });
  assert.deepEqual(acted, [choice]);
  await assert.rejects(call("/capture", capture), /Capture/);
  windows.available = false;
  assert.equal((await call()).desktop, false);
  await assert.rejects(call("/windows"), /Windows/);
  assert.deepEqual(calls, ["list", "capture"]);
});

test("malformed, oversized and mixed-surface requests never reach a model or window", async () => {
  const { call, calls, acted } = fixture();
  store(admin, "openai_key", key, { secret: true });
  for (const patch of [
    { request_id: "" }, { text: "" }, { text: "x".repeat(1001) }, { provider: "other" }, { key }, { targets: Array(51).fill("x") },
    { targets: ["x".repeat(161)] }, { image: "https://example.test" }, { image: image + "a".repeat(2 * 1024 * 1024) },
    { frameId: "invalid" }, { windowId }, { step }, { confirm: true },
  ]) {
    await assert.rejects(call("/preview", { provider: "openai", text, ...patch }), (e) => e instanceof HttpError && e.status === 400);
  }
  await assert.rejects(call("/capture", { windowId: "anything" }), /request/);
  await assert.rejects(call("/apply", { step, confirm: true }), /request/);
  assert.deepEqual(calls, []);
  assert.deepEqual(acted, []);
});

test("an agent, another session and a revoked person cannot use the person's preview", async () => {
  const { call, calls, acted } = fixture();
  const token = createSession(admin.id);
  const person = { cookie: "foundation_session=" + token };
  const capture = { windowId };
  const { frameId } = await call("/capture", capture, person);
  const preview = { provider: "local", text: "click 50 20", frameId };
  const { approval } = await call("/preview", preview, person);
  const apply = { approval, confirm: true };
  const agent = createSession(admin.id, 60_000, "agent");
  const agentHeaders: Record<string, string>[] = [{ authorization: "Bearer " + agent }, { cookie: "foundation_session=" + agent }];
  for (const headers of agentHeaders) {
    await assert.rejects(call("", {}, headers), /needs a person/);
    await assert.rejects(call("/key", { key }, headers, "company", "PUT"), /needs a person/);
    await assert.rejects(call("/key", { confirm: true }, headers, "company", "DELETE"), /needs a person/);
    await assert.rejects(call("/capture", capture, headers), /needs a person/);
    await assert.rejects(call("/preview", preview, headers), /needs a person/);
    await assert.rejects(call("/apply", apply, headers), /needs a person/);
  }
  revokeSession(token);
  await assert.rejects(call("/apply", apply, person), /sign in/);
  await assert.rejects(call("/preview", preview, otherSession), /Capture/);
  assert.deepEqual(calls, ["capture"]);
  assert.deepEqual(acted, []);
});

test("a new image invalidates its predecessor, and a failed native check consumes approval", async () => {
  const { call, windows, acted } = fixture();
  const { frameId } = await call("/capture", { windowId });
  const preview = { provider: "local", text: "scroll up", frameId };
  const first = await call("/preview", preview);
  const latest = await call("/capture", { windowId });
  await assert.rejects(call("/apply", { approval: first.approval, confirm: true }), /Capture/);
  await assert.rejects(call("/preview", preview), /Capture/);
  const { approval } = await call("/preview", { ...preview, frameId: latest.frameId });
  let attempts = 0;
  windows.act = async () => { attempts++; throw new HttpError(409, "The window changed."); };
  const body = { approval, request_id: "apply", confirm: true };
  await assert.rejects(call("/apply", body), /window changed/);
  await assert.rejects(call("/apply", body), /window changed/);
  await assert.rejects(call("/apply", { ...body, request_id: "new" }), /Capture/);
  assert.equal(attempts, 1);
  assert.deepEqual(acted, []);
});

test("a hosted server or email-only dev login disables voice controls even for a local admin", async () => {
  const { call, calls } = fixture();
  const { publicUrl, devLogin } = config;
  try {
    Object.assign(config, { publicUrl: "https://example.test" });
    await assert.rejects(call(), /local server/);
    await assert.rejects(call("/capture", { windowId }), /local server/);
    Object.assign(config, { publicUrl, devLogin: true });
    await assert.rejects(call(), /dev login/);
    await assert.rejects(call("/preview", { provider: "openai", text }), /dev login/);
    await assert.rejects(call("/windows"), /dev login/);
  } finally {
    Object.assign(config, { publicUrl, devLogin });
  }
  assert.deepEqual(calls, []);
});
