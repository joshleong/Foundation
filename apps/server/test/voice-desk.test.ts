import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { ServerResponse } from "node:http";
import { boardMaps, type DesktopStep, type VoiceChoice, type VoiceRegion } from "@foundation/protocol";
import type { Req } from "../src/http.ts";

process.env.FOUNDATION_DATA_DIR = mkdtempSync(join(tmpdir(), "foundation-voice-"));
process.env.FOUNDATION_SERVICE_TOKEN = "s".repeat(40);
process.env.FOUNDATION_DEV_LOGIN = "0";
process.env.FOUNDATION_PUBLIC_URL = "http://localhost:4410";
process.env.FOUNDATION_DOTENV = "0";
process.env.ANTHROPIC_BASE_URL = "http://127.0.0.1:9";
process.env.FOUNDATION_VENDOR_BASE_OPENAI = "http://127.0.0.1:9/v1";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.FOUNDATION_BEHIND_PROXY;
const { registerVoiceDesk } = await import("../src/voiceDesk.ts");
const { HttpError, Router } = await import("../src/http.ts");
const { config } = await import("../src/config.ts");
const { createSession, revokeSession, upsertUser } = await import("../src/auth.ts");
const { closeBoards, ensureBoardRow, getBoard } = await import("../src/boards.ts");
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
const cropped = "data:image/jpeg;base64,/9j/Y3JvcA==";
const checked = "data:image/jpeg;base64,/9j/Y2hlY2tlZA==";
const region = { x: 10, y: 20, width: 80, height: 42 };
const bounds = { x: 20, y: 40, width: 160, height: 84 };
const step: DesktopStep = { kind: "click", x: 0.5, y: 0.3 };
const key = "synthetic".repeat(5);
const text = "Open the latest quote";

function fixture() {
  const router = new Router();
  const calls: string[] = [];
  const acted: DesktopStep[] = [];
  const area: (VoiceRegion | undefined)[] = [];
  const model = { choice: step as VoiceChoice, fail: false, expectedKey: key, expectedImage: image };
  const selection = {
    windowId, bounds,
    frame: { title: "Synthetic window", stamp: "frame-stamp", image: cropped, width: bounds.width, height: bounds.height },
  };
  const windows = {
    available: true,
    async list() { calls.push("list"); return [{ id: windowId, title: "Synthetic window" }]; },
    async capture(id: string) {
      assert.equal(id, windowId);
      calls.push("capture");
      return { title: "Synthetic window", stamp: "frame-stamp", image, width: 500, height: 200 };
    },
    async pick() { calls.push("pick"); return selection; },
    async region(id: string, stamp: string, box: VoiceRegion, width: number, height: number) {
      calls.push("region");
      assert.deepEqual([id, stamp, box, width, height], [windowId, "frame-stamp", region, 500, 200]);
      return selection;
    },
    async refresh(id: string, identity: string, box: VoiceRegion) {
      calls.push("refresh");
      assert.deepEqual([id, identity, box], [windowId, "area-identity", bounds]);
      return { ...selection.frame, image: checked, stamp: "fresh-stamp" };
    },
    async act(id: string, stamp: string, action: DesktopStep, box?: VoiceRegion) {
      assert.deepEqual([id, stamp], [windowId, calls.at(-1) === "refresh" ? "fresh-stamp" : "frame-stamp"]);
      area.push(box);
      acted.push(action);
      return box ? "area-identity" : undefined;
    },
  };
  registerVoiceDesk(router, windows, async (provider, secret, input) => {
    assert.equal(secret, model.expectedKey);
    if (input.surface === "window") assert.equal(input.image, model.expectedImage);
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
  return { call, calls, acted, area, model, windows, selection };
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
  for (const path of ["", "/key", "/windows", "/capture", "/pick", "/region", "/preview", "/inspect", "/apply", "/refresh"]) {
    assert.ok(localOnlyRefusal({ method: "POST", headers: {}, socket: { remoteAddress: "192.168.1.9" } } as Req, "/api/boards/company/voice" + path));
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(await call("", {}, otherSession), { jev: false, openai: false, openaiOverride: false, claude: false, screen: true, desktop: true });
});

test("sealed key, explicit removal, no provider substitution, no model body or key in errors or audit", async () => {
  const { call, model, calls } = fixture();
  const set = (value: string) => call("/key", { key: value }, signedIn, "company", "PUT");
  const clear = (confirm: boolean) => call("/key", { confirm }, signedIn, "company", "DELETE");
  await assert.rejects(call("/preview", { provider: "jev", text }), /TypeSafe key/);
  await assert.rejects(call("/preview", { provider: "openai", text }), /OpenAI key/);
  await assert.rejects(set(key + "\r\nbad"), /one line/);
  assert.deepEqual(await set(key), { jev: true, openai: false, openaiOverride: false, claude: false, screen: true, desktop: true });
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

test("a dedicated OpenAI Decisions key is sealed, takes precedence and clears back to the shared key", async () => {
  const { call, model, calls } = fixture();
  const dedicated = "dedicated-decision-stand-in";
  const put = { key: dedicated, provider: "openai", request_id: "dedicated" };
  const clear = (confirm: boolean) => call("/key", { provider: "openai", confirm }, signedIn, "company", "DELETE");
  const preview = () => call("/preview", { provider: "openai", text });
  const agent = { authorization: "Bearer " + createSession(admin.id, 60_000, "agent") };
  await assert.rejects(call("/key", put, agent, "company", "PUT"), /needs a person/);
  assert.equal((await call()).openai, false);
  const saved = await call("/key", put, signedIn, "company", "PUT");
  assert.deepEqual(saved, { jev: false, openai: true, openaiOverride: true, claude: false, screen: true, desktop: true });
  assert.deepEqual(await call("/key", put, signedIn, "company", "PUT"), saved);
  await assert.rejects(call("/key", { ...put, provider: "jev" }, signedIn, "company", "PUT"), /already used/);
  const row = db.prepare("select value, sealed from agent_settings where name='openai_decisions_key'").get();
  assert.equal(row?.sealed, 1);
  assert.notEqual(row?.value, dedicated);
  _forgetAgentSettings();
  assert.equal(stored("openai_decisions_key"), dedicated);
  assert.equal(stored("openai_key"), "");
  store(admin, "openai_key", key, { secret: true });
  model.expectedKey = dedicated;
  model.choice = { kind: "fit" };
  assert.deepEqual(await preview(), { choice: model.choice });
  model.fail = true;
  await assert.rejects(preview(), /voice step failed/);
  model.fail = false;
  await assert.rejects(clear(false), /Confirm/);
  assert.equal((await call()).openaiOverride, true);
  assert.deepEqual(await clear(true), { ...saved, openaiOverride: false });
  assert.equal(stored("openai_decisions_key"), "");
  assert.equal(stored("openai_key"), key);
  model.expectedKey = key;
  assert.deepEqual(await preview(), { choice: model.choice });
  assert.deepEqual(calls, ["openai", "openai", "openai"]);
  const records = JSON.stringify(db.prepare("select * from audit_log").all());
  assert.match(records, /openai\.PUT/);
  assert.equal(records.includes(dedicated), false);
  store(admin, "openai_key", "");
});

test("Claude uses the existing API key only and a window preview still needs a person's approval", async () => {
  const { call, calls, acted } = fixture();
  const provider = "claude";
  await assert.rejects(call("/preview", { provider, text }), /Anthropic API key/);
  await assert.rejects(call("/key", { provider, key }, signedIn, "company", "PUT"), (e) => e instanceof HttpError && e.status === 400);
  store(admin, "api_key", key, { secret: true });
  assert.equal((await call()).claude, true);
  const { frameId } = await call("/capture", { windowId });
  const request = { provider, text, frameId, request_id: "claude-preview" };
  const { approval } = await call("/preview", request);
  assert.equal(typeof approval, "string");
  assert.equal((await call("/preview", request)).approval, approval);
  await assert.rejects(call("/apply", { approval }), /Confirm/);
  assert.deepEqual(acted, []);
  await call("/apply", { approval, confirm: true });
  assert.deepEqual(acted, [step]);
  assert.deepEqual(calls, ["capture", "claude"]);
  store(admin, "api_key", "");
});

test("a crop replaces the original and its approval, only the crop reaches a model and bounds stay server-side", async () => {
  const { call, calls, acted, area, model } = fixture();
  const capture = { windowId, request_id: "wide" };
  const { frameId } = await call("/capture", capture);
  const prior = await call("/preview", { frameId, provider: "local", text: "scroll down" });
  const body = { frameId, region, request_id: "crop" };
  await assert.rejects(call("/region", body, otherSession), /Capture/);
  await assert.rejects(call("/region", body, signedIn, "other"), /Capture/);
  const selected = await call("/region", body);
  assert.deepEqual(await call("/region", body), selected);
  assert.deepEqual(selected, { frameId: selected.frameId, image: cropped, title: "Synthetic window", width: 160, height: 84 });
  assert.notEqual(selected.frameId, frameId);
  await assert.rejects(call("/capture", capture), /Capture/);
  await assert.rejects(call("/apply", { approval: prior.approval, confirm: true }), /Capture/);
  await assert.rejects(call("/preview", { frameId, provider: "local", text }), /Capture/);
  await assert.rejects(call("/region", { frameId: selected.frameId, region }), /original window/);
  store(admin, "openai_key", key, { secret: true });
  model.expectedImage = cropped;
  const { approval } = await call("/preview", { frameId: selected.frameId, provider: "openai", text });
  await assert.rejects(call("/apply", { approval, bounds: region, confirm: true }), /request/);
  assert.deepEqual(acted, []);
  await call("/apply", { approval, confirm: true });
  assert.deepEqual(acted, [step]);
  assert.deepEqual(area, [bounds]);
  assert.deepEqual(calls, ["capture", "region", "openai"]);
  await assert.rejects(call("/region", body), /Capture/);
  store(admin, "openai_key", "");
});

test("a selection cannot exceed the source, recrop, switch windows, or reuse changed pixels", async () => {
  const { call, calls, selection } = fixture();
  const { frameId } = await call("/capture", { windowId });
  for (const patch of [{ x: -1 }, { width: 7 }, { height: 1.5 }, { x: 421 }, { y: 159 }, { windowId }]) {
    await assert.rejects(call("/region", { frameId, region: { ...region, ...patch } }), (e) => e instanceof HttpError && e.status === 400);
  }
  assert.deepEqual(calls, ["capture"]);
  selection.windowId = "99-42";
  await assert.rejects(call("/region", { frameId, region }), /Capture/);
  selection.windowId = windowId;
  selection.frame.stamp = "different";
  await assert.rejects(call("/region", { frameId, region }), /Capture/);
});

test("a desktop pick cannot be forged or repeated and the native box follows the approved step", async () => {
  const { call, calls, area, acted, windows } = fixture();
  const request = { request_id: "choose" };
  await assert.rejects(call("/pick", { ...request, bounds }), /request/);
  const [a, b] = await Promise.all([call("/pick", request), call("/pick", request)]);
  assert.deepEqual(a, b);
  assert.deepEqual(a, { frameId: a.frameId, image: cropped, title: "Synthetic window", width: 160, height: 84 });
  await assert.rejects(call("/region", { frameId: a.frameId, region }), /original window/);
  const { approval } = await call("/preview", { frameId: a.frameId, provider: "local", text: "click 99 0" });
  await call("/apply", { approval, confirm: true });
  assert.deepEqual(area, [bounds]);
  assert.deepEqual(acted, [{ kind: "click", x: 0.99, y: 0 }]);
  await assert.rejects(call("/pick", request), /Capture/);
  const { frameId } = await call("/capture", { windowId });
  windows.pick = async () => { throw new HttpError(409, "Selection cancelled."); };
  await assert.rejects(call("/pick"), /cancelled/);
  await assert.rejects(call("/preview", { frameId, provider: "local", text }), /Capture/);
  assert.deepEqual(calls, ["pick", "capture"]);
});

test("cancelling a replacement keeps the last crop but requires fresh approval, even on retry", async () => {
  const { call, windows, area, acted } = fixture();
  const original = { request_id: "original" };
  const frame = await call("/pick", original);
  const preview = () => call("/preview", { frameId: frame.frameId, provider: "local", text: "click 25 50" });
  const first = await preview();
  let attempts = 0;
  windows.pick = async () => { attempts++; throw new HttpError(409, "Selection cancelled."); };
  const replace = () => call("/pick", { request_id: "replace" });
  await assert.rejects(replace(), /cancelled/);
  await assert.rejects(call("/apply", { approval: first.approval, confirm: true }), /Capture/);
  assert.deepEqual(await call("/pick", original), frame);
  const fresh = await preview();
  assert.notEqual(fresh.approval, first.approval);
  await assert.rejects(replace(), /cancelled/);
  assert.equal(attempts, 1);
  await call("/apply", { approval: fresh.approval, confirm: true });
  assert.deepEqual(acted, [{ kind: "click", x: 0.25, y: 0.5 }]);
  assert.deepEqual(area, [bounds]);
});

test("cancelling a redraw does not extend the original crop's lifetime", async t => {
  const { call, windows } = fixture();
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { frameId } = await call("/capture", { windowId });
  const original = { frameId, region, request_id: "crop" };
  const crop = await call("/region", original);
  now += 110_000;
  windows.pick = async () => { throw new HttpError(409, "Selection cancelled."); };
  await assert.rejects(call("/pick"), /cancelled/);
  assert.deepEqual(await call("/region", original), crop);
  now += 10_000;
  await assert.rejects(call("/region", original), /Capture/);
  await assert.rejects(call("/preview", { frameId: crop.frameId, provider: "local", text: "scroll down" }), /Capture/);
});

test("Check area captures only the approved crop once, with fresh pixels and no reusable approval", async () => {
  const { call, calls, area, acted } = fixture();
  const { frameId } = await call("/capture", { windowId });
  const crop = await call("/region", { frameId, region });
  const preview = { frameId: crop.frameId, provider: "local", text: "click 30 50" };
  const { approval } = await call("/preview", preview);
  const apply = { request_id: "click", approval, confirm: true };
  const result = await call("/apply", apply);
  const { refreshId } = result;
  assert.equal(typeof refreshId, "string");
  assert.deepEqual(result, { ok: true, refreshId });
  assert.deepEqual(await call("/apply", apply), result);
  assert.deepEqual(calls, ["capture", "region"]);
  const request = { request_id: "check", refreshId };
  for (const patch of [{ windowId }, { frameId }, { bounds }, { region }, { image }, { approval }, { refreshId: "bad" }]) {
    await assert.rejects(call("/refresh", { ...request, ...patch }), { status: 400 });
  }
  const [a, b] = await Promise.all([call("/refresh", request), call("/refresh", request)]);
  assert.deepEqual(a, b);
  assert.notEqual(a.frameId, crop.frameId);
  assert.deepEqual(a, { frameId: a.frameId, image: checked, title: "Synthetic window", width: bounds.width, height: bounds.height });
  await assert.rejects(call("/refresh", { refreshId }), /Capture/);
  await assert.rejects(call("/apply", { approval, confirm: true }), /Capture/);
  await assert.rejects(call("/preview", preview), /Capture/);
  await assert.rejects(call("/region", { frameId: a.frameId, region }), /original window/);
  const next = await call("/preview", { ...preview, frameId: a.frameId });
  assert.notEqual(next.approval, approval);
  const again = await call("/apply", { approval: next.approval, confirm: true });
  assert.notEqual(again.refreshId, refreshId);
  await assert.rejects(call("/refresh", request), /Capture/);
  assert.deepEqual(calls, ["capture", "region", "refresh"]);
  assert.deepEqual(area, [bounds, bounds]);
  assert.equal(acted.length, 2);
  const records = JSON.stringify(db.prepare("select * from audit_log").all());
  for (const secret of [refreshId, "area-identity", checked, "fresh-stamp"]) assert.equal(records.includes(String(secret)), false);
});

test("Check area expires and cannot survive another capture, a different scope or screen permission loss", async t => {
  const { call, calls } = fixture();
  const issue = async () => {
    const { frameId } = await call("/pick");
    const { approval } = await call("/preview", { frameId, provider: "local", text: "scroll down" });
    const { refreshId } = await call("/apply", { approval, confirm: true });
    return { refreshId };
  };
  const wrongSession = await issue();
  await assert.rejects(call("/refresh", wrongSession, otherSession), /Capture/);
  await assert.rejects(call("/refresh", wrongSession), /Capture/);
  const wrongBoard = await issue();
  await assert.rejects(call("/refresh", wrongBoard, signedIn, "other"), /Capture/);
  await assert.rejects(call("/refresh", wrongBoard), /Capture/);
  const replaced = await issue();
  await call("/capture", { windowId });
  await assert.rejects(call("/refresh", replaced), /Capture/);
  const revoked = await issue();
  setPref(admin.id, "computer_use", "never");
  try { await assert.rejects(call("/refresh", revoked), /Never/); }
  finally { setPref(admin.id, "computer_use", "ask"); }
  await assert.rejects(call("/refresh", revoked), /Capture/);
  const expired = await issue();
  const then = Date.now() + 60_000;
  t.mock.method(Date, "now", () => then);
  await assert.rejects(call("/refresh", expired), /Capture/);
  assert.equal(calls.includes("refresh"), false);
});

test("a changed window consumes the check, and a failed cropped action offers none", async () => {
  const { call, windows, calls } = fixture();
  const preview = async () => {
    const { frameId } = await call("/pick");
    const { approval } = await call("/preview", { frameId, provider: "local", text: "scroll up" });
    return { approval, confirm: true };
  };
  const { refreshId } = await call("/apply", await preview());
  let attempts = 0;
  windows.refresh = async () => { attempts++; throw new HttpError(409, "The window changed."); };
  const request = { request_id: "changed", refreshId };
  await assert.rejects(call("/refresh", request), /window changed/);
  await assert.rejects(call("/refresh", request), /window changed/);
  await assert.rejects(call("/refresh", { refreshId }), /Capture/);
  assert.equal(attempts, 1);
  windows.act = async () => { throw new HttpError(409, "The window changed."); };
  const failed = await preview();
  await assert.rejects(call("/apply", failed), /window changed/);
  await assert.rejects(call("/apply", failed), /Capture/);
  await assert.rejects(call("/refresh", { refreshId: failed.approval }), /Capture/);
  assert.deepEqual(calls, ["pick", "pick"]);
});

function readers() {
  const agents = boardMaps(getBoard("company").doc).agents;
  const shared = { where: "cloud" as const, service: "stand-in", tools: true, by: admin.id, byName: admin.name, at: 1 };
  agents.set("*", [
    { ...shared, id: "oa", key: "api:openai", name: "Astra", provider: "chatgpt", model: "gpt-seat" },
    { ...shared, id: "ant", key: "claude-api", name: "Claude", provider: "claude", model: "claude-sonnet-5-5" },
    { ...shared, id: "other", key: "claude", name: "Subscription", provider: "claude" },
  ]);
  return agents;
}

test("inspection needs explicit confirmation, one source and the current API seat and key on this grid", async t => {
  const { call, calls } = fixture();
  const agents = readers();
  const send = t.mock.method(globalThis, "fetch", async () => Response.error());
  const body = { provider: "openai", seat: "oa", text, image, confirm: true };
  for (const patch of [
    { confirm: false }, { confirm: undefined }, { image: undefined }, { image: "https://example.test/frame" },
    { key }, { model: "picked-in-request" }, { as: "Astra" }, { provider: "jev" }, { frameId: crypto.randomUUID() },
  ]) await assert.rejects(call("/inspect", { ...body, ...patch }), (e) => e instanceof HttpError && e.status === 400);
  await assert.rejects(call("/inspect", { ...body, provider: "claude" }), /seat changed/);
  await assert.rejects(call("/inspect", { ...body, provider: "claude", seat: "other" }), /seat changed/);
  await assert.rejects(call("/inspect", body, signedIn, "other"), /seat changed/);
  store(admin, "openai_decisions_key", key, { secret: true });
  await assert.rejects(call("/inspect", body), /no API key/);
  store(admin, "openai_decisions_key", "");
  agents.delete("*");
  await assert.rejects(call("/inspect", body), /seat changed/);
  assert.deepEqual(calls, []);
  assert.equal(send.mock.callCount(), 0);
});

test("a private ChatGPT question sends the crop once with the seat's shared key and no tools or history", async t => {
  const { call, acted } = fixture();
  const agents = readers();
  store(admin, "openai_decisions_key", "unused-override", { secret: true });
  store(admin, "openai_key", key, { secret: true });
  const answer = "The total is in column B.";
  const send = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "http://127.0.0.1:9/v1/chat/completions");
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer " + key);
    const data = JSON.parse(String(init.body));
    assert.equal(data.model, "gpt-seat");
    assert.equal(data.store, false);
    assert.equal(data.tools, undefined);
    assert.equal(data.messages.length, 2);
    assert.deepEqual(data.messages[1], { role: "user", content: [
      { type: "image_url", image_url: { url: cropped } }, { type: "text", text },
    ] });
    assert.equal(JSON.stringify(data).includes(image), false);
    return Response.json({ choices: [{ message: { content: "  " + answer + "\n" } }] });
  });
  const { frameId } = await call("/pick");
  const { approval } = await call("/preview", { frameId, text: "click 20 35", provider: "local" });
  const body = { seat: "oa", provider: "openai", text, frameId, confirm: true, request_id: "read" };
  await assert.rejects(call("/inspect", body, otherSession), /Capture/);
  await assert.rejects(call("/inspect", body, signedIn, "other"), /Capture/);
  const before = db.prepare("select count(*) from board_updates").get();
  const [a, b] = await Promise.all([call("/inspect", body), call("/inspect", body)]);
  assert.deepEqual(a, { answer });
  assert.deepEqual(b, a);
  assert.equal(send.mock.callCount(), 1);
  await assert.rejects(call("/inspect", { ...body, text: "Changed" }), /already used/);
  await assert.rejects(call("/apply", { approval, confirm: true }), /Capture/);
  assert.deepEqual(acted, []);
  assert.deepEqual(db.prepare("select count(*) from board_updates").get(), before);
  assert.deepEqual(db.prepare("select * from agent_runs").all(), []);
  const records = db.prepare("select * from audit_log where action='voice.inspect' and target='openai'").all();
  assert.equal(records.length, 1);
  for (const secret of [key, "unused-override", text, answer, frameId, cropped, image, "Astra"]) {
    assert.equal(JSON.stringify(records).includes(String(secret)), false);
  }
  agents.delete("*");
  store(admin, "openai_key", "");
  store(admin, "openai_decisions_key", "");
});

test("a Claude still question returns only text and invalidates an earlier desktop approval", async t => {
  const { call, acted } = fixture();
  const agents = readers();
  store(admin, "api_key", key, { secret: true });
  const answer = "Three entries are visible.";
  const send = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(String(url), "http://127.0.0.1:9/v1/messages");
    assert.equal(init.redirect, "error");
    const headers = new Headers(init.headers);
    assert.equal(headers.get("authorization") || "Bearer " + headers.get("x-api-key"), "Bearer " + key);
    const data = JSON.parse(String(init.body));
    assert.equal(data.model, "claude-sonnet-5-5");
    assert.equal(data.tools, undefined);
    assert.deepEqual(data.messages, [{ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image.split(",")[1] } },
      { type: "text", text },
    ] }]);
    return Response.json({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "private" }, { type: "text", text: answer }] });
  });
  const { frameId } = await call("/pick");
  const { approval } = await call("/preview", { frameId, text: "scroll down", provider: "local" });
  const body = { seat: "ant", provider: "claude", text, image, confirm: true };
  assert.deepEqual(await call("/inspect", body), { answer });
  await assert.rejects(call("/apply", { approval, confirm: true }), /Capture/);
  assert.deepEqual(acted, []);
  send.mock.mockImplementation(async () => new Response(key + text, { status: 503 }));
  await assert.rejects(call("/inspect", body), (e) => e instanceof HttpError && e.status === 502 && !e.message.includes(key) && !e.message.includes(text));
  assert.equal(send.mock.callCount(), 2);
  agents.delete("*");
  store(admin, "api_key", "");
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
    await assert.rejects(call("/pick"), /Never/);
    await assert.rejects(call("/region", { frameId, region }), /Never/);
    await assert.rejects(call("/inspect", { seat: "reader", text, image, confirm: true, provider: "openai" }), /Never/);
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
    await assert.rejects(call("/pick", {}, headers), /needs a person/);
    await assert.rejects(call("/refresh", { refreshId: crypto.randomUUID() }, headers), /needs a person/);
    await assert.rejects(call("/region", { frameId, region }, headers), /needs a person/);
    await assert.rejects(call("/inspect", { seat: "reader", text, frameId, provider: "claude", confirm: true }, headers), /needs a person/);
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
