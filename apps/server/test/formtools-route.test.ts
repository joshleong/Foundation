/**
 * The Run press over HTTP, against the real server (started as `npm run dev:server` starts it, in a folder of its
 * own) with the stand-in runner (formtool-standin.mjs):
 *
 *  - only a person runs a Vision tool: an agent's bearer and the service token get 403 ("needs a person"), and so
 *    does an agent's bearer sent with a person's cookie; a person's cookie and their app's sign-in bearer run it;
 *  - a viewer of the grid can't run it (nor set its values through the tool door);
 *  - the same request_id is the first press's run, not a second one;
 *  - any signed-in person reads the catalogue.
 * That the route answers only on the server's own computer is network.test.ts's LOCAL_ONLY list.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const serverDir = resolve(import.meta.dirname, "..");
const SERVICE = "s".repeat(40);

const freePort = () =>
  new Promise<number>((ok, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => ok(port));
    });
  });

let child: ChildProcess;
let base = "";
let said = "";

before(async () => {
  const home = mkdtempSync(join(tmpdir(), "foundation-formtools-route-"));
  const library = join(home, "modelform");
  mkdirSync(join(library, "files"), { recursive: true });
  const model = Buffer.from("solid sample\nendsolid sample\n");
  const sha256 = createHash("sha256").update(model).digest("hex");
  writeFileSync(join(library, "files", sha256 + ".stl"), model);
  writeFileSync(join(library, "library.json"), JSON.stringify({
    designs: [{ id: "pump", title: "Pump case" }],
    revisions: ["chosen", "broken", "withdrawn"].map((id, i) => ({
      id, designId: "pump", n: i + 1, name: "case.stl", ext: ".stl", sha256: i === 1 ? "0".repeat(64) : sha256, removed: i === 2,
    })),
  }));
  writeFileSync(join(library, "files", "0".repeat(64) + ".stl"), model);
  const port = await freePort();
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(FOUNDATION_|SLACK_|ANTHROPIC_|GOOGLE_|GITHUB_|MESHY_|T3)/.test(k)) env[k] = v;
  Object.assign(env, {
    FOUNDATION_PORT: String(port),
    FOUNDATION_ROOT: home,
    VISION_MODELFORM_DIR: library,
    FOUNDATION_EXIT_WITH_PARENT: "1",
    FOUNDATION_STARTER_DIR: "",
    FOUNDATION_DEV_LOGIN: "1",
    FOUNDATION_ALLOWLIST: "@example.test",
    FOUNDATION_ADMIN_EMAILS: "boss@example.test",
    FOUNDATION_SERVICE_TOKEN: SERVICE,
    FOUNDATION_CLAUDE_CLI: join(home, "no-claude"),
    FOUNDATION_FORM_TOOL_RUNNER: resolve(import.meta.dirname, "formtool-standin.mjs"),
    ANTHROPIC_API_KEY: "",
    T3_URL: "http://127.0.0.1:9",
    FACTORYFORM_URL: "http://127.0.0.1:9",
  });
  child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: serverDir, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  child.stdout!.on("data", (d) => (said += d));
  child.stderr!.on("data", (d) => (said += d));
  base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 1200 && child.exitCode === null; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return;
    } catch {
      /* not listening yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`the server didn't come up:\n${said}`);
});

after(() => {
  child?.stdin?.end();
  child?.kill();
});

async function call(method: string, path: string, opts: { cookie?: string; bearer?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.cookie) Object.assign(headers, { cookie: opts.cookie, origin: "http://localhost:1430" });
  if (opts.bearer) headers.authorization = `Bearer ${opts.bearer}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${base}${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const text = await res.text();
  let json: Record<string, any> = {};
  try {
    json = JSON.parse(text);
  } catch {
    /* nothing */
  }
  return { status: res.status, text, json, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
const signIn = (email: string, more: Record<string, unknown> = {}) => call("POST", "/auth/dev", { body: { email, name: email.split("@")[0], ...more } });

test("the catalogue over HTTP: an agent's bearer and the service token get the kept one (none yet), never a read of the runner", async () => {
  const ada = (await signIn("ada@example.test")).cookie;
  const agent = (await call("POST", "/api/agent/token", { cookie: ada })).json.token as string;
  for (const [who, bearer] of [["an agent's bearer", agent], ["the service token", SERVICE]] as const) {
    const cat = await call("GET", "/api/tools/catalog", { bearer });
    assert.equal(cat.status, 200, `${who}: ${cat.text}`);
    assert.deepEqual(cat.json.tools, [], who);
    assert.match(cat.json.reason, /^Nobody has read Vision's tools on this server yet/, who);
  }
});

test("Run: a person's press only; a viewer can't; the same request_id is one run; anyone signed in reads the catalogue", async () => {
  const ada = (await signIn("ada@example.test")).cookie;
  const adaApp = (await signIn("ada@example.test", { bearer: true })).json.session as string;
  const boss = (await signIn("boss@example.test")).cookie;
  const vic = (await signIn("vic@example.test")).cookie;
  const vicId = (await call("GET", "/api/me", { cookie: vic })).json.user.id;
  assert.equal((await call("POST", "/api/boards/company/people", { cookie: boss, body: { userId: vicId, role: "viewer" } })).status, 200);
  const agent = (await call("POST", "/api/agent/token", { cookie: ada })).json.token as string;
  assert.ok(ada && adaApp && agent);

  const cat = await call("GET", "/api/tools/catalog", { cookie: vic });
  assert.equal(cat.status, 200, cat.text);
  assert.ok((cat.json.tools as Array<{ id: string }>).some((t) => t.id === "standin.box"));

  // a person puts a card on the grid through the tool door
  const made = await call("POST", "/api/boards/company/tools/add_form_tool", { cookie: ada, body: { tool: "standin.box", params: { width: 420 } } });
  assert.equal(made.status, 200, made.text);
  const card = made.json.result?.id ?? made.json.id;
  assert.ok(card, made.text);
  const run = (who: { cookie?: string; bearer?: string }, rid: string) => call("POST", `/api/boards/company/tools/${card}/run`, { ...who, body: { request_id: rid } });

  for (const [who, bearer] of [["an agent's bearer", agent], ["the service token", SERVICE]] as const) {
    const r = await run({ bearer }, "x");
    assert.equal(r.status, 403, `${who}: ${r.text}`);
    assert.match(r.json.error, /needs a person/, who);
  }
  assert.equal((await run({ bearer: agent, cookie: ada } as never, "x")).status, 403, "an agent's bearer with a person's cookie is still the agent");

  const viewer = await run({ cookie: vic }, "v");
  assert.equal(viewer.status, 403, viewer.text);
  assert.match(viewer.json.error, /View only/);
  const set = await call("POST", "/api/boards/company/tools/set_form_tool", { cookie: vic, body: { card, params: { width: 5 } } });
  assert.equal(set.status, 403, set.text);

  const first = await run({ cookie: ada }, "r1");
  assert.equal(first.status, 200, first.text);
  assert.equal(first.json.run.status, "ok", first.text);
  assert.match(first.json.run.summary, /420 mm wide/);
  const replay = await run({ cookie: ada }, "r1");
  assert.equal(replay.json.run.ranAt, first.json.run.ranAt, "the same request_id: the first run, not a second");
  await new Promise((r) => setTimeout(r, 5));
  const byApp = await run({ bearer: adaApp }, "r2");
  assert.equal(byApp.status, 200, byApp.text);
  assert.ok(byApp.json.run.ranAt > first.json.run.ranAt, "a new request_id is a new run");
});

test("Vision on this computer is a person's choice on a writable grid, and one verified revision makes one card", async () => {
  const cookie = (await signIn("lea@example.test")).cookie;
  const viewer = (await signIn("read@example.test")).cookie;
  const boss = (await signIn("boss@example.test")).cookie;
  const userId = (await call("GET", "/api/me", { cookie: viewer })).json.user.id;
  const board = "/api/boards/company";
  const agent = (await call("POST", "/api/agent/token", { cookie })).json.token as string;
  assert.equal((await call("GET", "/api/vision/modelform", { bearer: agent })).status, 403);
  assert.equal((await call("GET", "/api/vision/modelform", { cookie })).json.designs[0].title, "Pump case");
  assert.equal((await call("POST", board + "/people", { cookie: boss, body: { userId, role: "viewer" } })).status, 200);
  for (const action of ["live", "cad"]) {
    for (const who of [{ bearer: agent }, { bearer: SERVICE }, { cookie: viewer }]) {
      const r = await call("POST", board + "/vision/" + action, { ...who, body: {} });
      assert.equal(r.status, 403, r.text);
    }
  }
  const post = (body: unknown) => call("POST", board + "/vision/cad", { cookie, body });
  const made = await call("POST", board + "/tools/add_section", { cookie, body: { name: "Studio" } });
  const section = made.json.result?.id;
  assert.ok(section, made.text);
  const pick = { section, design: "pump", revision: "chosen" };
  assert.equal((await post(pick)).status, 400);
  assert.equal((await post({ ...pick, section: "missing", request_id: "x" })).status, 409);
  assert.equal((await post({ ...pick, revision: "broken", request_id: "x" })).status, 409);
  assert.equal((await post({ ...pick, revision: "withdrawn", request_id: "x" })).status, 404);
  const twice = () => post({ ...pick, request_id: "one" });
  const [a, b] = await Promise.all([twice(), twice()]);
  assert.equal(a.status, 200, a.text);
  assert.equal(a.json.name, "Pump case r1.stl");
  assert.deepEqual(a.json, b.json);
  assert.deepEqual((await twice()).json, a.json);
  const read = await call("POST", board + "/tools/read_card", { bearer: agent, body: { id: a.json.id } });
  assert.equal(read.json.result?.sectionId, section, read.text);
  assert.equal(read.json.result?.mime, "model/stl");
  assert.ok(read.json.result?.fileId);
});
