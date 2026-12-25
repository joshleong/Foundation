/**
 * A model on this computer as an agent (vendors.ts `local`; card harness-local-model), over HTTP against the real server
 * in a folder of its own, with a stand-in model server on loopback (no model, nothing spent):
 * - its address is loopback or a private network's number, never a name, a link-local one or one with a sign-in in it;
 * - only an admin, in person, sets or forgets it; it is asked for its models before it is kept; a redirect is not followed;
 * - it isn't offered until it is set, and then answers on a grid and in ChatForm with the same gated tools, and no key sent;
 * - a reasoning model's thinking never reaches the conversation's words;
 * - a reply that isn't one costs that turn and nothing before it.
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer as createHttp } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const serverDir = resolve(import.meta.dirname, "..");
const SERVICE = "s".repeat(40);

const freePort = () =>
  new Promise<number>((ok, fail) => {
    const s = createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => ok(port));
    });
  });

// ---------- the stand-in model server ----------
const seen: Array<{ path: string; auth: string | undefined; body: any }> = [];
let broken = false;
const model = createHttp((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    const body = raw ? JSON.parse(raw) : null;
    seen.push({ path: req.url ?? "", auth: req.headers.authorization, body });
    const send = (status: number, json: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(json));
    };
    if (req.url === "/empty/models") return send(200, { data: [{ id: "nomic-embed-text" }] });
    if (req.url === "/away/models") {
      res.writeHead(302, { location: "/v1/models" });
      return res.end();
    }
    if (req.url === "/v1/models") return send(200, { data: [{ id: "qwen3:8b" }, { id: "llama3.2:3b" }, { id: "nomic-embed-text" }] });
    if (req.url !== "/v1/chat/completions") return send(404, { error: "a page of this server's own" });
    if (broken) {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end('{"choices":[{"mess');
    }
    const last = (body.messages as Array<{ role: string }>).at(-1)!;
    // as some local servers do: no id on the call, and its arguments an object
    if (last.role !== "tool") return send(200, { choices: [{ finish_reason: "tool_calls", message: { content: "", tool_calls: [{ function: { name: "read_board", arguments: {} } }] } }] });
    send(200, { choices: [{ finish_reason: "stop", message: { content: "<think>The person wants a summary, privately.</think>\n\nAll quiet on the grid." } }], usage: { prompt_tokens: 9, completion_tokens: 4 } });
  });
});
await new Promise<void>((ok) => model.listen(0, "127.0.0.1", ok));
const origin = `http://127.0.0.1:${(model.address() as AddressInfo).port}`;

let child: ChildProcess;
let base = "";
let home = "";
const said = { out: "" };

before(async () => {
  home = mkdtempSync(join(tmpdir(), "foundation-local-"));
  const port = await freePort();
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(FOUNDATION_|SLACK_|ANTHROPIC_|GOOGLE_|GITHUB_|MESHY_|T3)/.test(k)) env[k] = v;
  Object.assign(env, {
    FOUNDATION_PORT: String(port),
    FOUNDATION_ROOT: home,
    FOUNDATION_EXIT_WITH_PARENT: "1",
    FOUNDATION_STARTER_DIR: "",
    FOUNDATION_DEV_LOGIN: "1",
    FOUNDATION_ALLOWLIST: "@example.test",
    FOUNDATION_ADMIN_EMAILS: "boss@example.test",
    FOUNDATION_SERVICE_TOKEN: SERVICE,
    FOUNDATION_CLAUDE_CLI: join(home, "no-claude"),
    ANTHROPIC_BASE_URL: "http://127.0.0.1:9",
    T3_CLI: join(home, "no-t3"),
    T3_URL: "http://127.0.0.1:9",
    FACTORYFORM_URL: "http://127.0.0.1:9",
  });
  child = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], { cwd: serverDir, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  child.stdout!.on("data", (d) => (said.out += d));
  child.stderr!.on("data", (d) => (said.out += d));
  base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 1200 && child.exitCode === null; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`the server didn't come up:\n${said.out}`);
});

after(async () => {
  child?.stdin?.end();
  child?.kill();
  await new Promise<void>((ok) => model.close(() => ok()));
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
    /* a stream */
  }
  return { status: res.status, text, json, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
const signIn = async (email: string) => (await call("POST", "/auth/dev", { body: { email, name: email.split("@")[0] } })).cookie;


process.env.FOUNDATION_ROOT = mkdtempSync(join(tmpdir(), "foundation-local-unit-"));
const { localAddress, splitThinking } = await import("../src/vendors.ts");

test("where it may be: this computer or a private network's number, and nothing else", () => {
  for (const [given, kept] of [
    ["http://127.0.0.1:11434/v1/", "http://127.0.0.1:11434/v1"],
    ["http://localhost:1234/v1", "http://localhost:1234/v1"],
    ["http://[::1]:8080/v1", "http://[::1]:8080/v1"],
    ["http://192.168.1.20:11434/v1", "http://192.168.1.20:11434/v1"],
    ["http://172.20.0.2:80/v1", "http://172.20.0.2/v1"],
    ["https://10.1.2.3/v1", "https://10.1.2.3/v1"],
    ["http://[fd12:3456::1]:9/v1", "http://[fd12:3456::1]:9/v1"],
  ])
    assert.equal(localAddress(given), kept);
  for (const no of ["http://8.8.8.8/v1", "http://169.254.169.254/latest", "http://172.32.0.1/v1", "http://0.0.0.0:11434", "http://model.local/v1", "http://127.0.0.1.example.com/v1", "http://localhost.example.com", `http://${"me"}:${"x"}@127.0.0.1/v1`, "http://127.0.0.1/v1?key=x", "http://[fe80::1]/v1", "http://[::ffff:8.8.8.8]/v1", "file:///etc/passwd", "127.0.0.1:11434", "", 7, null])
    assert.equal(localAddress(no), "", String(no));
});

test("thinking left in the words is taken out of them, finished or not", () => {
  assert.deepEqual(splitThinking("<think>hm</think>\nYes."), { thinking: "hm", text: "Yes." });
  assert.deepEqual(splitThinking("<think>cut off mid"), { thinking: "cut off mid", text: "" });
  assert.deepEqual(splitThinking("The <think> tag is HTML-like."), { thinking: "", text: "The <think> tag is HTML-like." });
});

test("only an admin in person says where it is, it is asked before it is kept, and nobody else reads the address", async () => {
  const boss = await signIn("boss@example.test");
  const ada = await signIn("ada@example.test");
  const put = (address: unknown, who: { cookie?: string; bearer?: string } = { cookie: boss }) => call("PUT", "/api/agents/local", { ...who, body: { address } });
  assert.equal((await put(`${origin}/v1`, { cookie: ada })).status, 403);
  assert.ok([401, 403].includes((await put(`${origin}/v1`, { bearer: SERVICE })).status));
  assert.equal(seen.length, 0, "nothing was asked for either of them");
  assert.equal((await put("http://169.254.169.254/latest")).status, 400);
  const wrong = await put(`${origin}/nothing`);
  assert.equal(wrong.status, 502);
  assert.ok(!wrong.text.includes("a page of this server's own"), "what answered there is not repeated");
  assert.equal((await put(`${origin}/away`)).status, 502, "a redirect is not followed");
  assert.equal((await put(`${origin}/empty`)).status, 409, "no chat model");
  assert.equal((await call("GET", "/api/agents/local", { cookie: boss })).json.local.configured, false, "none of those was kept");
  const agents = async () => (await call("GET", "/api/agents/available", { cookie: ada })).json.agents as Array<{ key: string; kind: string; where: string; model?: string; runs: string }>;
  assert.ok(!(await agents()).some((a) => a.key === "local"), "not offered until it is set");

  const ok = await put(`${origin}/v1/`);
  assert.equal(ok.status, 200, ok.text);
  assert.deepEqual(ok.json.local, { configured: true, address: `${origin}/v1`, model: "qwen3:8b" });
  const read = await call("GET", "/api/agents/local", { cookie: ada });
  assert.deepEqual(read.json, { local: { configured: true, model: "qwen3:8b" }, models: ["qwen3:8b", "llama3.2:3b"] });
  const mine = (await agents()).find((a) => a.key === "local")!;
  assert.deepEqual([mine.kind, mine.where, mine.model], ["local-openai", "local", "qwen3:8b"]);
  assert.match(mine.runs, /costs nothing/);
  assert.equal((await call("PUT", "/api/agents/local/model", { cookie: ada, body: { model: "llama3.2:3b" } })).status, 403);
  assert.equal((await call("PUT", "/api/agents/local/model", { cookie: boss, body: { model: "gpt-5" } })).status, 400);
  assert.equal((await call("PUT", "/api/agents/local/model", { cookie: boss, body: { model: "llama3.2:3b" } })).json.local.model, "llama3.2:3b");
});

let seat = "";
test("a seat on it works a grid with the same tools, no key is sent, and a broken reply costs only its own turn", async () => {
  const ada = await signIn("ada@example.test");
  const seated = await call("POST", "/api/boards/company/agents", { cookie: ada, body: { place: "*", agent: "local", model: "qwen3:8b" } });
  assert.equal(seated.status, 200, seated.text);
  seat = seated.json.seat.id;
  const ask = (prompt: string) => call("POST", "/api/agent", { cookie: ada, body: { board: "company", prompt, seat } });
  const first = await ask("what's on the grid?");
  assert.match(first.text, /"type":"tool","name":"read_board"/);
  assert.match(first.text, /"type":"text","text":"All quiet on the grid\."/);
  assert.match(first.text, /"type":"done","runtime":"vendor"/);
  const asks = seen.filter((s) => s.path === "/v1/chat/completions");
  assert.equal(asks.length, 2);
  assert.ok(asks.every((s) => s.auth === undefined && s.body.model === "qwen3:8b"));
  const [call1, answer] = asks[1].body.messages.slice(-2);
  assert.equal(answer.tool_call_id, call1.tool_calls[0].id, "a call that came without an id is given one, and answered by it");
  broken = true;
  assert.match((await ask("and now?")).text, /isn't a reply/);
  broken = false;
  const mark = seen.length;
  assert.match((await ask("once more")).text, /All quiet on the grid/);
  const people = (seen[mark].body.messages as Array<{ role: string; content: string }>).filter((m) => m.role === "user").map((m) => m.content);
  assert.ok(people.some((t) => t.startsWith("what's on the grid?")) && !people.some((t) => t.startsWith("and now?")), "it remembers the good turn, not the broken one");
});

test("in ChatForm it is tagged like anyone, its thinking stays out of its answer, and forgetting it stops its seats", async () => {
  const boss = await signIn("boss@example.test");
  const ada = await signIn("ada@example.test");
  const listed = async () => ((await call("GET", "/api/chat/agents", { cookie: ada })).json.agents as Array<{ name: string; via: string; where: string; state: string }>).find((a) => a.via === "local");
  const agent = (await listed())!;
  assert.deepEqual([agent.name, agent.where, agent.state], ["Local", "this computer", "ready"]);
  const general = ((await call("GET", "/api/chat", { cookie: ada })).json.channels as Array<{ id: string; name: string }>).find((c) => c.name === "general")!;
  const sent = await call("POST", `/api/chat/channels/${general.id}/messages`, { cookie: ada, body: { text: "@local what's on the grid?", request_id: "local-mention-1" } });
  let text = "";
  for (let i = 0; i < 100 && !text.includes("All quiet"); i++) {
    await new Promise((r) => setTimeout(r, 100));
    const page = await call("GET", `/api/chat/channels/${general.id}/messages?root=${sent.json.message.id}`, { cookie: ada });
    text = (page.json.messages as Array<{ text: string; author: { kind: string } }>).find((m) => m.author.kind === "agent")?.text ?? "";
  }
  assert.match(text, /^All quiet on the grid\./);
  assert.ok(!/think|privately/i.test(text), text);
  assert.equal((await call("DELETE", "/api/agents/local", { cookie: boss, body: {} })).status, 400, "needs confirm");
  assert.equal((await call("DELETE", "/api/agents/local", { cookie: boss, body: { confirm: true } })).json.local.configured, false);
  assert.equal(await listed(), undefined);
  const board = await call("POST", "/api/agent", { cookie: ada, body: { board: "company", prompt: "still there?", seat } });
  assert.match(board.text, /none is set up/);
});
