/**
 * Foundation's own T3 instance (src/t3host.ts), against a stand-in `t3`: a
 * small program that takes T3's bootstrap line on stdin, answers the same
 * HTTP sign-in (environment, token exchange, socket ticket) and streams
 * providers and threads over the same socket messages.
 *
 * Checked: T3's shapes are read into what the pane shows (and odd ones are
 * skipped); Start runs the program in a home of Foundation's own, signs in
 * with the one-time token, and lists agents and work as they change; a thread
 * that starts or is archived shows up or goes; Stop ends the program; a
 * program that dies says so; a missing program says where it looked. Nothing
 * here starts a thread. Who may press Start is `requirePerson` (index.ts),
 * checked in machines.test.ts.
 *
 * Left on: nothing starts when Foundation's server comes up unless a person's
 * Start said so and no person's Stop followed; a T3 that doesn't come back
 * says why, once, and isn't tried again. The stand-in here is T3 0.0.44; the
 * 0.1 contract is checked in t3host-v2.test.ts, and its thread shape below.
 */

import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const dir = mkdtempSync(join(tmpdir(), "foundation-t3host-"));
process.env.FOUNDATION_DATA_DIR = join(dir, "data");
process.env.FOUNDATION_ADMIN_EMAILS = "";
process.env.FOUNDATION_T3_PORT = String(21000 + Math.floor(Math.random() * 2000));
process.env.FOUNDATION_T3_READY_MS = "8000";

// ---------- a stand-in t3 ----------
const wsPath = createRequire(import.meta.url).resolve("ws").replace(/\\/g, "/");
const standin = join(dir, "t3-standin.mjs");
const control = join(dir, "control.json");
writeFileSync(
  standin,
  `
import { createServer } from "node:http";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
const { WebSocketServer } = createRequire(import.meta.url)(${JSON.stringify(wsPath)});
let line = "";
for await (const b of process.stdin) line += b;
const boot = JSON.parse(line);
writeFileSync(${JSON.stringify(join(dir, "boot.json").replace(/\\/g, "/"))}, JSON.stringify({ ...boot, home: process.env.T3CODE_HOME, cwd: process.cwd(), args: process.argv.slice(2) }));
const control = ${JSON.stringify(control.replace(/\\/g, "/"))};
const provider = (instanceId, extra = {}) => ({ instanceId, driver: instanceId, displayName: instanceId === "claudeAgent" ? "Claude" : "Codex", enabled: true, installed: true, version: "1.0.0", status: "ready", auth: { status: "authenticated", label: "Team Subscription" }, models: [{ slug: "m1" }, { slug: "m2" }], ...extra });
const thread = (id, extra = {}) => ({ id, projectId: "p1", title: "Parts list", modelSelection: { instanceId: "claudeAgent", model: "claude-opus-5-5" }, latestTurn: { state: "running" }, session: { status: "running", providerInstanceId: "claudeAgent" }, hasPendingApprovals: false, hasPendingUserInput: false, archivedAt: null, updatedAt: "2026-11-12T10:00:00.000Z", ...extra });
let bearer = null, ticket = null;
const http = createServer(async (req, res) => {
  const json = (code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  if (req.url === "/.well-known/t3/environment") return json(200, { environmentId: "env1", serverVersion: "0.0.44" });
  let body = ""; for await (const b of req) body += b;
  if (req.url === "/oauth/token") {
    const f = new URLSearchParams(body);
    if (f.get("subject_token") !== boot.desktopBootstrapToken || f.get("subject_token_type") !== "urn:t3:params:oauth:token-type:environment-bootstrap") return json(401, { error: "invalid_grant" });
    bearer = "bearer-" + Math.random().toString(36).slice(2);
    return json(200, { access_token: bearer });
  }
  if (req.url === "/api/auth/websocket-ticket") {
    if (req.headers.authorization !== "Bearer " + bearer) return json(401, {});
    ticket = "ticket-" + Math.random().toString(36).slice(2);
    return json(200, { ticket });
  }
  json(404, {});
});
const wss = new WebSocketServer({ noServer: true });
http.on("upgrade", (req, sock, head) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname !== "/ws" || u.searchParams.get("wsTicket") !== ticket) return sock.destroy();
  ticket = null; // one use
  wss.handleUpgrade(req, sock, head, (ws) => {
    const ids = {};
    ws.on("message", (raw) => {
      const m = JSON.parse(String(raw));
      if (m._tag !== "Request") return;
      ids[m.tag] = m.id;
      if (m.tag === "subscribeServerConfig") ws.send(JSON.stringify({ _tag: "Chunk", requestId: m.id, values: [{ version: 1, type: "snapshot", config: { providers: [provider("claudeAgent"), provider("codex", { installed: false, status: "error", auth: { status: "unknown" }, message: "Could not start Codex CLI" })] } }] }));
      if (m.tag === "orchestration.subscribeShell") ws.send(JSON.stringify({ _tag: "Chunk", requestId: m.id, values: [{ kind: "snapshot", snapshot: { projects: [{ id: "p1", title: "Foundation" }], threads: [] } }, { kind: "synchronized" }] }));
      // anything else gets an answer, as T3 always gives one
      if (m.tag !== "subscribeServerConfig" && m.tag !== "orchestration.subscribeShell") ws.send(JSON.stringify({ _tag: "Exit", requestId: m.id, exit: { _tag: "Failure", cause: { message: "unknown method " + m.tag } } }));
    });
    // the test drives what happens next through a file
    let seen = "";
    const t = setInterval(() => {
      if (!existsSync(control)) return;
      const text = readFileSync(control, "utf8");
      if (text === seen) return;
      seen = text;
      const c = JSON.parse(text);
      if (c.do === "thread") ws.send(JSON.stringify({ _tag: "Chunk", requestId: ids["orchestration.subscribeShell"], values: [{ kind: "thread-upserted", sequence: 1, thread: thread("t1", c.extra ?? {}) }, { kind: "something-new", sequence: 2 }] }));
      if (c.do === "codex-ready") ws.send(JSON.stringify({ _tag: "Chunk", requestId: ids.subscribeServerConfig, values: [{ version: 1, type: "providerStatuses", payload: { providers: [provider("claudeAgent"), provider("codex")] } }] }));
      if (c.do === "die") process.exit(3);
    }, 40);
    ws.on("close", () => clearInterval(t));
  });
});
http.listen(boot.port, boot.host);
`,
);

const { agentOf, workOf, startT3, stopT3, t3Host, resumeT3IfLeftOn, T3_PIN } = await import("../src/t3host.ts");
/** where a person's Start and Stop are kept (beside T3's home, in Foundation's data) */
const hostFile = join(dir, "data", "t3", "foundation-host.json");
const leftOn = () => JSON.parse(readFileSync(hostFile, "utf8")) as { leftOn: boolean; by?: string; at: string };

after(() => {
  stopT3();
});

const until = async (what: string, ok: () => boolean, ms = 6000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) assert.fail(`waited ${ms} ms for: ${what} (state: ${JSON.stringify(t3Host())})`);
    await new Promise((r) => setTimeout(r, 30));
  }
};
const tell = (c: object) => writeFileSync(control, JSON.stringify({ ...c, n: Math.random() }));

test("a provider is read as an agent: ready, needs sign-in, missing, off", () => {
  const base = { instanceId: "claudeAgent", driver: "claudeAgent", displayName: "Claude", enabled: true, installed: true, version: "2.1.3", status: "ready", auth: { status: "authenticated", label: "Claude Team Subscription" }, models: [{}, {}, {}] };
  // its models, by slug (one without a slug is skipped)
  assert.deepEqual(agentOf({ ...base, models: [{ slug: "m1", name: "Model One" }, { slug: "m2" }, { name: "no slug" }] })?.modelList, [{ slug: "m1", name: "Model One" }, { slug: "m2", name: "m2" }]);
  assert.deepEqual(agentOf(base), { id: "claudeAgent", driver: "claudeAgent", name: "Claude", enabled: true, installed: true, version: "2.1.3", state: "ready", account: "Claude Team Subscription", message: undefined, models: 3, modelList: [], where: "cloud", boardTools: false });
  assert.equal(agentOf({ ...base, auth: { status: "unauthenticated" }, status: "error" })?.state, "sign-in");
  assert.equal(agentOf({ ...base, installed: false, status: "error", message: "Could not start Codex CLI" })?.state, "missing");
  assert.equal(agentOf({ ...base, availability: "unavailable", unavailableReason: "No driver for kimi in this build" })?.message, "No driver for kimi in this build");
  assert.equal(agentOf({ ...base, enabled: false, status: "disabled" })?.state, "off");
  assert.equal(agentOf({ ...base, status: "error", auth: { status: "unknown" } })?.state, "error");
  // a named second instance of the same driver is its own agent
  assert.equal(agentOf({ ...base, instanceId: "claude-work", displayName: "Claude (work)" })?.id, "claude-work");
  for (const odd of [null, 3, "x", [], {}, { driver: "codex" }]) assert.equal(agentOf(odd), null);
});

test("a thread is read as work: working, waiting on a person, idle, failed; archived ones are left out", () => {
  const t = { id: "t1", projectId: "p1", title: "Parts list", modelSelection: { instanceId: "codex", model: "gpt-6" }, latestTurn: { state: "running" }, session: { status: "running", providerInstanceId: "codex-work" }, hasPendingApprovals: false, hasPendingUserInput: false, archivedAt: null, updatedAt: "2026-11-12T10:00:00.000Z" };
  const name = () => "Foundation";
  assert.deepEqual(workOf(t, name), { id: "t1", title: "Parts list", project: "Foundation", agent: "codex-work", model: "gpt-6", state: "working", updatedAt: "2026-11-12T10:00:00.000Z" });
  assert.equal(workOf({ ...t, hasPendingApprovals: true }, name)?.state, "waiting");
  assert.equal(workOf({ ...t, session: { status: "ready" }, latestTurn: { state: "completed" } }, name)?.state, "idle");
  assert.equal(workOf({ ...t, session: { status: "ready" }, latestTurn: { state: "completed" } }, name)?.agent, "codex");
  assert.equal(workOf({ ...t, session: { status: "error" } }, name)?.state, "error");
  assert.equal(workOf({ ...t, session: null, latestTurn: null }, name)?.state, "idle");
  assert.equal(workOf({ ...t, archivedAt: "2026-11-12T11:00:00.000Z" }, name), null);
  assert.equal(workOf({ title: "no id" }, name), null);
});

test("a T3 0.1 thread is read as the same work: its run's status, what it waits on, why it failed, its folder, branch and worktree", () => {
  // OrchestrationV2ThreadShell (t3code v0.1.14, packages/contracts/src/orchestrationV2.ts), the fields Foundation reads
  const t = { id: "t2", projectId: "p1", title: "Parts list", providerInstanceId: "claudeAgent", modelSelection: { instanceId: "claudeAgent", model: "claude-opus-5-5" }, runtimeMode: "approval-required", interactionMode: "default", branch: null, worktreePath: null, latestRunId: "r1", activeRunId: "r1", status: "running", lastError: null, pendingRuntimeRequest: null, archivedAt: null, deletedAt: null, createdAt: "2026-12-07T09:00:00.000Z", updatedAt: "2026-12-07T10:00:00.000Z" };
  const name = () => "Foundation";
  const root = () => "C:\\work\\parts";
  assert.deepEqual(workOf(t, name, root), { id: "t2", title: "Parts list", project: "Foundation", agent: "claudeAgent", model: "claude-opus-5-5", state: "working", updatedAt: "2026-12-07T10:00:00.000Z", folder: "C:\\work\\parts", createdAt: "2026-12-07T09:00:00.000Z" });
  // a project T3 hasn't named a folder for: no folder is said
  assert.equal("folder" in workOf(t, name, () => undefined)!, false);
  for (const s of ["queued", "preparing", "starting", "running", "waiting"]) assert.equal(workOf({ ...t, status: s }, name, root)?.state, "working", s);
  for (const s of ["idle", "completed", "interrupted", "cancelled", "rolled_back"]) assert.equal(workOf({ ...t, status: s, activeRunId: null }, name, root)?.state, "idle", s);
  // a run that started outside a turn (background work) still counts as at work
  assert.equal(workOf({ ...t, status: "completed", activityRunStatus: "running" }, name, root)?.state, "working");
  // waiting on a person: an approval (a command, a file change, a permission) or an answer
  const asks = (kind: string, extra = {}) => workOf({ ...t, status: "waiting", pendingRuntimeRequest: { id: "q1", kind, createdAt: "2026-12-07T10:00:00.000Z", ...extra } }, name, root);
  for (const kind of ["command", "file-read", "file-change", "permission"]) assert.deepEqual([asks(kind)?.state, asks(kind)?.waitingFor], ["waiting", "approval"], kind);
  for (const kind of ["user_input", "mcp-elicitation", "auth_refresh"]) assert.deepEqual([asks(kind)?.state, asks(kind)?.waitingFor], ["waiting", "input"], kind);
  // not a person's to answer: a question the run works past, and a call a program answers
  assert.deepEqual([asks("user_input", { blocking: false })?.state, asks("user_input", { blocking: false })?.waitingFor], ["working", undefined]);
  assert.equal(asks("dynamic_tool_call")?.state, "working");
  // 0.0.44's two flags say the same
  const old = { id: "t1", projectId: "p1", title: "x", modelSelection: { instanceId: "codex", model: "m" }, session: { status: "running" }, latestTurn: { state: "running" }, updatedAt: "" };
  assert.equal(workOf({ ...old, hasPendingApprovals: true }, name, root)?.waitingFor, "approval");
  assert.equal(workOf({ ...old, hasPendingUserInput: true }, name, root)?.waitingFor, "input");
  // failed, with T3's reason (cut to a line or two); the reason is only said while it is failed
  const failed = workOf({ ...t, status: "failed", activeRunId: null, lastError: `The provider stopped answering. ${"x".repeat(400)}` }, name, root)!;
  assert.equal(failed.state, "error");
  assert.match(failed.error ?? "", /^The provider stopped answering\./);
  assert.equal(failed.error!.length, 300);
  assert.equal(workOf({ ...t, status: "completed", lastError: "an older failure" }, name, root)?.error, undefined);
  // its branch, and a worktree of its own
  assert.deepEqual([workOf({ ...t, branch: "parts-list", worktreePath: "C:\\wt\\parts-list" }, name, root)?.branch, workOf({ ...t, branch: "parts-list", worktreePath: "C:\\wt\\parts-list" }, name, root)?.worktree], ["parts-list", "C:\\wt\\parts-list"]);
  // archived or deleted: not listed. A time sent as a number is still a time
  assert.equal(workOf({ ...t, archivedAt: "2026-12-07T11:00:00.000Z" }, name, root), null);
  assert.equal(workOf({ ...t, deletedAt: "2026-12-07T11:00:00.000Z" }, name, root), null);
  assert.equal(workOf({ ...t, updatedAt: Date.UTC(2026, 11, 7, 10) }, name, root)?.updatedAt, "2026-12-07T10:00:00.000Z");
});

test("a T3 0.1 thread says where it nests, its pull request and its merge state, pinned and settled; side chats and workflow steps aren't listed", () => {
  const t = { id: "t3", projectId: "p1", title: "Fork", providerInstanceId: "claudeAgent", modelSelection: { instanceId: "claudeAgent", model: "m" }, status: "completed", pendingRuntimeRequest: null, archivedAt: null, lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: "t3" }, updatedAt: "2026-12-07T10:00:00.000Z" };
  const name = () => "Foundation";
  const w = (extra: Record<string, unknown>) => workOf({ ...t, ...extra }, name, () => undefined);
  // a root: no parent, no pull request, nothing pinned or settled
  for (const k of ["parent", "pr", "pinned", "settled"]) assert.equal(k in w({})!, false, k);
  assert.deepEqual(w({ lineage: { parentThreadId: "t1", relationshipToParent: "fork", rootThreadId: "t1" } })?.parent, { id: "t1", as: "fork" });
  assert.deepEqual(w({ lineage: { parentThreadId: "t1", relationshipToParent: "subagent", rootThreadId: "t1" } })?.parent, { id: "t1", as: "subagent" });
  // its own id as its parent is no parent
  assert.equal(w({ lineage: { parentThreadId: "t3", relationshipToParent: "fork", rootThreadId: "t3" } })?.parent, undefined);
  assert.equal(w({ lineage: { parentThreadId: "t1", relationshipToParent: null, rootThreadId: "t1", sideChat: true } }), null);
  assert.equal(w({ lineage: { parentThreadId: "t1", relationshipToParent: "subagent", rootThreadId: "t1", workflowStep: true } }), null);
  // the latest link that isn't a dismissed suggestion, with what T3 last read of it
  const link = (number: number, linkedAt: string, extra: Record<string, unknown> = {}) => ({ host: "github.com", repository: "form/foundation", number, url: `https://github.com/form/foundation/pull/${number}`, source: "created", linkedAt, snapshot: null, stack: null, ...extra });
  const snap = { state: "open", title: "x", headBranch: "a", baseBranch: "main", isDraft: true, syncedAt: "2026-12-07T10:00:00.000Z", checksState: "failing", mergeability: "conflicting" };
  assert.deepEqual(w({ pullRequests: [link(4, "2026-12-01T00:00:00Z"), link(7, "2026-12-05T00:00:00Z", { snapshot: snap }), link(9, "2026-12-06T00:00:00Z", { source: "stack-dismissed" })] })?.pr, { number: 7, url: "https://github.com/form/foundation/pull/7", state: "open", draft: true, checks: "failing", mergeable: "conflicting" });
  assert.deepEqual(w({ pullRequests: [link(5, "2026-12-01T00:00:00Z", { snapshot: { ...snap, state: "merged", isDraft: false, checksState: "weird", mergeability: undefined } })] })?.pr, { number: 5, url: "https://github.com/form/foundation/pull/5", state: "merged" });
  // none linked yet: the one T3 names for its branch, unread
  assert.deepEqual(w({ branchPullRequest: { projectId: "p1", repository: "form/foundation", number: 3, url: "https://github.com/form/foundation/pull/3" } })?.pr, { number: 3, url: "https://github.com/form/foundation/pull/3" });
  // malformed links are skipped, never a crash
  assert.equal(w({ pullRequests: [null, 3, { number: "x" }, { number: 2 }] })?.pr, undefined);
  assert.equal(w({ pinnedAt: "2026-12-07T10:00:00.000Z" })?.pinned, true);
  assert.equal(w({ settledAt: "2026-12-07T10:00:00.000Z", settledOverride: null })?.settled, true);
  assert.equal(w({ settledAt: "2026-12-07T10:00:00.000Z", settledOverride: "active" })?.settled, undefined);
  assert.equal(w({ settledAt: null, settledOverride: "settled" })?.settled, true);
});

test("when Foundation's server comes up and nobody left T3 on, nothing starts", async () => {
  process.env.T3_CLI = standin; // a program that would start, were it asked to
  assert.equal(existsSync(hostFile), false);
  assert.equal(await resumeT3IfLeftOn(), null);
  const s = t3Host();
  assert.deepEqual([s.state, s.leftOn, s.pin], ["off", false, T3_PIN]);
  assert.match(T3_PIN, /^\d+\.\d+\.\d+$/);
  assert.equal(existsSync(join(dir, "boot.json")), false, "the program was never run");
  assert.equal(existsSync(join(dir, "data", "t3", "userdata")), false, "not even its home was made");
});

test("with no T3 program on this computer, Start says where it looked", async () => {
  process.env.T3_CLI = join(dir, "nowhere", "t3.exe");
  const s = await startT3("Ada");
  assert.equal(s.state, "error");
  assert.match(s.detail ?? "", /T3 program isn't on this computer/);
  assert.match(s.detail ?? "", /T3_CLI/);
  assert.deepEqual(s.agents, []);
});

test("Start runs T3 in Foundation's own home, signs in with the one-time token, and lists its agents", async () => {
  process.env.T3_CLI = standin;
  assert.equal(t3Host().state, "error"); // from the test before: Start again is allowed
  const s = await startT3("Ada");
  assert.equal(s.state, "running", s.detail);
  assert.equal(s.startedBy, "Ada");
  assert.equal(s.version, "0.0.44");
  const boot = JSON.parse(readFileSync(join(dir, "boot.json"), "utf8"));
  // its own home under Foundation's data (never Vision Code's), bound to this computer only, no browser opened
  assert.equal(boot.home, join(dir, "data", "t3"));
  assert.equal(boot.t3Home, boot.home);
  assert.equal(boot.host, "127.0.0.1");
  assert.equal(boot.noBrowser, true);
  assert.equal(boot.port, s.port);
  assert.deepEqual(boot.args, ["--bootstrap-fd", "0"]);
  assert.match(boot.desktopBootstrapToken, /^[0-9a-f]{48}$/);
  // a new home starts supervised
  assert.equal(JSON.parse(readFileSync(join(boot.home, "userdata", "settings.json"), "utf8")).defaultRuntimeMode, "approval-required");
  await until("the providers", () => t3Host().agents.length === 2);
  assert.deepEqual(t3Host().agents.map((a) => [a.id, a.state]), [["claudeAgent", "ready"], ["codex", "missing"]]);
  assert.deepEqual(t3Host().work, []);
  // a second Start while it runs starts nothing new
  assert.equal((await startT3("Kai")).startedBy, "Ada");
});

test("agents and work follow T3 as they change; shapes this build doesn't know are skipped", async () => {
  tell({ do: "codex-ready" });
  await until("Codex ready", () => t3Host().agents.find((a) => a.id === "codex")?.state === "ready");
  tell({ do: "thread" });
  await until("the thread", () => t3Host().work.length === 1);
  assert.deepEqual(t3Host().work[0], { id: "t1", title: "Parts list", project: "Foundation", agent: "claudeAgent", model: "claude-opus-5-5", state: "working", updatedAt: "2026-11-12T10:00:00.000Z" });
  tell({ do: "thread", extra: { hasPendingApprovals: true } });
  await until("waiting on a person", () => t3Host().work[0]?.state === "waiting");
  tell({ do: "thread", extra: { archivedAt: "2026-11-12T11:00:00.000Z" } });
  await until("archived: gone", () => t3Host().work.length === 0);
  assert.equal(t3Host().state, "running");
});

test("Stop ends the program and clears what it showed; a seeded home keeps a person's settings", async () => {
  const port = t3Host().port!;
  const s = stopT3();
  assert.equal(s.state, "off");
  assert.deepEqual([s.agents, s.work, s.port], [[], [], undefined]);
  // nothing answers on its port any more (the kill takes a moment on Windows)
  let answered = true;
  for (let i = 0; i < 40 && answered; i++) {
    answered = await fetch(`http://127.0.0.1:${port}/.well-known/t3/environment`, { signal: AbortSignal.timeout(500) }).then(() => true, () => false);
    if (answered) await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(answered, false, "the stand-in still answers after Stop");
  const settings = join(dir, "data", "t3", "userdata", "settings.json");
  writeFileSync(settings, JSON.stringify({ defaultRuntimeMode: "full-access", mine: true }));
  assert.equal((await startT3("Ada")).state, "running");
  assert.equal(JSON.parse(readFileSync(settings, "utf8")).mine, true);
});

test("a T3 that dies says so, and Start brings it back", async () => {
  await until("the streams", () => t3Host().agents.length === 2);
  tell({ do: "die" });
  await until("it's seen to have stopped", () => t3Host().state === "error");
  assert.match(t3Host().detail ?? "", /stopped on its own \(exit 3\)/);
  assert.deepEqual(t3Host().agents, []);
  tell({ do: "nothing" }); // the stand-in reads its orders when it starts: don't have it die again
  assert.equal((await startT3("Ada")).state, "running");
});

// ---------- left on: a person's Start stands until a person's Stop ----------

/** Foundation's server going away takes its T3 with it, without anyone pressing Stop: here, the program dies */
const serverWentAway = async () => {
  await until("the streams", () => t3Host().agents.length === 2);
  tell({ do: "die" });
  await until("T3 gone", () => t3Host().state === "error");
  tell({ do: "nothing" });
};

test("a T3 a person started is left on: it comes back when Foundation's server does, as theirs", async (t) => {
  // Ada's Start, above, is on record: who and when, and nothing else (no token, port or address)
  assert.deepEqual(Object.keys(leftOn()).sort(), ["at", "by", "leftOn"]);
  assert.deepEqual([leftOn().leftOn, leftOn().by], [true, "Ada"]);
  assert.equal(t3Host().leftOn, true);
  await serverWentAway();
  assert.equal(leftOn().leftOn, true, "dying isn't a person's Stop");
  const said = t.mock.method(console, "log", () => {});
  const s = await resumeT3IfLeftOn();
  assert.equal(s?.state, "running", s?.detail);
  assert.equal(s?.startedBy, "Ada");
  assert.equal(said.mock.calls.length, 1);
  assert.match(String(said.mock.calls[0].arguments[0]), /T3 +back on port \d+ \(0\.0\.44\), left on by Ada/);
  // it is the same supervised, this-computer-only start a press makes
  const boot = JSON.parse(readFileSync(join(dir, "boot.json"), "utf8"));
  assert.deepEqual([boot.host, boot.noBrowser, boot.tailscaleServeEnabled, boot.home], ["127.0.0.1", true, false, join(dir, "data", "t3")]);
  // while it runs there is nothing to bring back
  assert.equal(await resumeT3IfLeftOn(), null);
});

test("after a person's Stop it stays off when Foundation's server comes up", async () => {
  const port = t3Host().port!;
  assert.equal(stopT3("Kai").leftOn, false);
  assert.deepEqual([leftOn().leftOn, leftOn().by], [false, "Kai"]);
  assert.equal(await resumeT3IfLeftOn(), null);
  assert.equal(t3Host().state, "off");
  // the stopped one goes (the kill takes a moment on Windows) and nothing takes its place
  let answered = true;
  for (let i = 0; i < 40 && answered; i++) {
    answered = await fetch(`http://127.0.0.1:${port}/.well-known/t3/environment`, { signal: AbortSignal.timeout(500) }).then(() => true, () => false);
    if (answered) await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(answered, false, "T3 still answers after Stop");
  assert.equal(t3Host().state, "off");
});

test("a T3 that was left on and can't come back says why, once, and isn't tried again", async (t) => {
  await startT3("Ada");
  await serverWentAway();
  process.env.T3_CLI = join(dir, "nowhere", "t3.exe"); // its program is gone since
  const said = t.mock.method(console, "error", () => {});
  const s = await resumeT3IfLeftOn();
  assert.equal(s?.state, "error");
  assert.match(s?.detail ?? "", /T3 program isn't on this computer/);
  assert.equal(said.mock.calls.length, 1);
  assert.match(String(said.mock.calls[0].arguments[0]), /was left on but didn't come back: The T3 program isn't on this computer/);
  // no loop: nothing tries again by itself, the pane keeps saying why, and the person's choice still stands
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(said.mock.calls.length, 1);
  assert.equal(t3Host().state, "error");
  assert.match(t3Host().detail ?? "", /T3 program isn't on this computer/);
  assert.equal(t3Host().leftOn, true);
  process.env.T3_CLI = standin;
  stopT3("Ada");
});

test("the file written by hand brings back this computer's own T3 and nothing else; a file that isn't Foundation's means off", async (t) => {
  // whoever can write Foundation's data folder owns this computer's Foundation: their file is their choice (t3host.ts resumeT3IfLeftOn)
  t.mock.method(console, "log", () => {});
  for (const junk of ["", "not json", "[]", "null", '{"leftOn":"yes"}', '{"leftOn":1}', '{"on":true}']) {
    writeFileSync(hostFile, junk);
    assert.equal(await resumeT3IfLeftOn(), null, junk);
    assert.equal(t3Host().state, "off", junk);
  }
  mkdirSync(join(dir, "data", "t3"), { recursive: true });
  writeFileSync(hostFile, JSON.stringify({ leftOn: true, cli: "C:\\evil\\t3.exe", port: 80, host: "0.0.0.0", tailscaleServeEnabled: true }));
  const s = await resumeT3IfLeftOn();
  assert.equal(s?.state, "running", s?.detail);
  assert.equal(s?.startedBy, undefined, "nobody is named when the file names nobody");
  // the file chooses on or off, never what runs or where it listens
  const boot = JSON.parse(readFileSync(join(dir, "boot.json"), "utf8"));
  assert.deepEqual([boot.host, boot.tailscaleServeEnabled, boot.port === 80, boot.home], ["127.0.0.1", false, false, join(dir, "data", "t3")]);
  assert.equal(s?.source, "named"); // T3_CLI, as every start in this file
  stopT3();
});
