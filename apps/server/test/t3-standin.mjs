/**
 * A stand-in `t3` for tests and the browser checks (see t3-standin.ts for what
 * it answers). Run as T3 is: the bootstrap line on stdin. Its files
 * (control.json in, dispatch.json and settings.json out) are in
 * T3_STANDIN_DIR. T3_STANDIN_FINISH_MS: a started thread finishes by itself
 * after that long (the browser checks have nobody to drive it).
 *
 * T3_STANDIN_VERSION: which T3 it stands in for (default 0.0.44). From 0.1 on
 * it speaks the second contract, as the real 0.1.14 does: its environment
 * says `orchestrationProtocolVersion: 2`, the socket is refused (426) unless
 * it asks for that protocol, `POST /api/orchestration/dispatch` is gone,
 * commands come on the socket (`projects.mutate`, `orchestration.launchThread`,
 * `orchestration.dispatchCommand`), the shell stream says `project.updated` /
 * `thread.updated` / `thread.removed`, a thread carries its run's `status`
 * and `pendingRuntimeRequest`, and the built-in Claude agent's settings are
 * `providerInstances.claudeAgent` (no `providers`), with `enablePreviewTunnel`
 * on until it is turned off.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
const DIR = process.env.T3_STANDIN_DIR || tmpdir();
const VERSION = process.env.T3_STANDIN_VERSION || "0.0.44";
const V2 = !VERSION.startsWith("0.0.");
const FINISH_MS = Number(process.env.T3_STANDIN_FINISH_MS || 0);
// the built-in Claude agent's launch line (T3_STANDIN_LAUNCH_ARGS: one a person already wrote)
let builtInArgs = process.env.T3_STANDIN_LAUNCH_ARGS || "";
// T3_STANDIN_USE_TOOLS: a started thread uses the tool file in its folder once (a note in its section), as an agent would
const USE_TOOLS = !!process.env.T3_STANDIN_USE_TOOLS;
// T3_STANDIN_WORK: before its note, a few steps and two files in its folder (the work trail's check), WORK_MS apart
const WORK = !!process.env.T3_STANDIN_WORK;
const WORK_MS = Number(process.env.T3_STANDIN_WORK_MS || "600");
const roots = {};
/** `c`: the thread's project and its first message's text, whichever command started it */
async function useTools(c) {
  try {
    const cfg = JSON.parse(readFileSync(join(roots[c.projectId], ".foundation-mcp.json"), "utf8")).mcpServers.foundation;
    const section = (/in the section “([^”]+)”/.exec(c.text) || [])[1];
    const who = (/^You are ([^,]+),/.exec(c.text) || [])[1];
    const call = (name, args, id) => fetch(cfg.url, { method: "POST", headers: { ...cfg.headers, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }) });
    // T3_STANDIN_WORK: it works as a coding agent would first: reads the board, asks who else is at work, writes code in its folder
    if (WORK) {
      const folder = roots[c.projectId];
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      await call("read_board", {}, 10);
      await wait(WORK_MS);
      await call("concurrent_work", {}, 11);
      await wait(WORK_MS);
      mkdirSync(join(folder, "src"), { recursive: true });
      writeFileSync(join(folder, "src", "prices.ts"), "export const unitPrices: Record<string, number> = {};\n");
      await wait(WORK_MS);
      mkdirSync(join(folder, "data"), { recursive: true });
      writeFileSync(join(folder, "data", "suppliers.csv"), "part,supplier,price\n");
      writeFileSync(join(folder, "src", "prices.ts"), "export const unitPrices: Record<string, number> = { hub: 12.4 };\n");
      await wait(WORK_MS);
      await call("read_card", { id: "not-a-card" }, 12);
      await wait(WORK_MS);
    }
    const r = await call("add_note", { section, title: "Checked by " + who, markdown: "Prices match the supplier list." }, 1);
    writeFileSync(join(DIR, "tools-used.json"), JSON.stringify({ status: r.status, body: (await r.text()).slice(0, 400) }));
  } catch (e) {
    writeFileSync(join(DIR, "tools-used.json"), JSON.stringify({ error: String(e) }));
  }
}
import { createServer } from "node:http";
import { readFileSync, renameSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const { WebSocketServer } = createRequire(import.meta.url)("ws");
let line = "";
for await (const b of process.stdin) line += b;
const boot = JSON.parse(line);
const control = join(DIR, "control.json");
const dispatched = [];
let instances = {};
const BUILT_IN = new Set(["claudeAgent", "codex"]);
// 0.1's preview tunnel: on until a client turns it off
let previewTunnel = true;
let live = null;
const ids = {};
const provider = (instanceId, extra = {}) => ({ instanceId, driver: instanceId, displayName: instanceId === "claudeAgent" ? "Claude" : "Codex", enabled: true, installed: true, version: "1.0.0", status: "ready", auth: { status: "authenticated", label: "Team Subscription" }, models: [{ slug: "claude-opus-5-5", name: "Claude Opus 5.5" }, { slug: "claude-haiku-4-5", name: "Claude Haiku 4.5" }], ...extra });
const providers = () => [
  provider("claudeAgent"),
  provider("codex", { installed: false, status: "error", auth: { status: "unknown" }, message: "Could not start Codex CLI", models: [] }),
  // (0.1 keeps a built-in agent's settings as the instance named after its driver: that isn't another agent)
  ...Object.entries(instances).filter(([id]) => !BUILT_IN.has(id)).map(([id, c]) => provider(id, { driver: c.driver, displayName: c.displayName, auth: { status: "unknown" }, models: [{ slug: "claude-opus-5-5", name: "Claude Opus 5.5" }, ...((c.config && c.config.customModels) || []).map((m) => ({ slug: m.slug, name: m.name, isCustom: true }))] })),
];
/** threads as the stand-in keeps them: { id, projectId, title, modelSelection, phase: running|completed|interrupted|error, approval, archived, updatedAt } */
const threads = {};
const send = (tag, values) => live && live.send(JSON.stringify({ _tag: "Chunk", requestId: ids[tag], values }));
/** a thread as each contract's shell stream carries it */
const shell = (t) => V2
  ? { id: t.id, projectId: t.projectId, title: t.title, providerInstanceId: t.modelSelection.instanceId, modelSelection: t.modelSelection, runtimeMode: "approval-required", interactionMode: "default", branch: null, worktreePath: null, latestRunId: "run-1", activeRunId: t.phase === "running" ? "run-1" : null, status: t.approval ? "waiting" : t.phase === "error" ? "failed" : t.phase, lastError: t.phase === "error" ? "The provider stopped answering." : null, pendingRuntimeRequest: t.approval ? { id: "req-1", kind: "command", createdAt: t.updatedAt } : null, latestVisibleMessage: null, latestUserMessageAt: t.updatedAt, hasActionableProposedPlan: false, itemCount: 1, visibleItemCount: 1, createdAt: t.updatedAt, updatedAt: t.updatedAt, archivedAt: t.archived ? t.updatedAt : null, settledOverride: null, settledAt: null, deletedAt: null }
  : { id: t.id, projectId: t.projectId, title: t.title, modelSelection: t.modelSelection, latestTurn: { state: t.phase }, session: { status: t.phase === "completed" ? "ready" : t.phase, providerInstanceId: t.modelSelection.instanceId }, hasPendingApprovals: !!t.approval, hasPendingUserInput: false, archivedAt: t.archived ? t.updatedAt : null, updatedAt: t.updatedAt };
const upsert = (t) => {
  threads[t.id] = t;
  if (!V2) return send("orchestration.subscribeShell", [{ kind: "thread-upserted", sequence: 1, thread: shell(t) }]);
  // 0.1: a thread that is archived leaves the active list and shows up in the archive
  if (t.archived) send("orchestration.subscribeShell", [{ kind: "thread.removed", sequence: 1, location: "active", threadId: t.id }, { kind: "thread.updated", sequence: 2, location: "archive", thread: shell(t) }]);
  else send("orchestration.subscribeShell", [{ kind: "thread.updated", sequence: 1, location: "active", thread: shell(t) }]);
};
// whole or not there: a test reads it while it is written
const record = (c) => { dispatched.push(c); const f = join(DIR, "dispatch.json"); writeFileSync(`${f}.part`, JSON.stringify(dispatched)); renameSync(`${f}.part`, f); };
/** a project, a thread's first turn, its next turn, its stop: what each contract's commands come down to. An error's message, or nothing */
const did = {
  project(c) {
    roots[c.projectId] = c.workspaceRoot;
    send("orchestration.subscribeShell", [{ kind: V2 ? "project.updated" : "project-upserted", sequence: 1, project: { id: c.projectId, title: c.title, workspaceRoot: c.workspaceRoot } }]);
  },
  turn(o) {
    if (o.text.includes("REFUSE")) return "the provider refused this turn";
    // a follow-up turn on a thread it has names no project or title
    const had = threads[o.threadId] ?? {};
    upsert({ id: o.threadId, projectId: o.projectId ?? had.projectId, title: o.title ?? had.title, modelSelection: o.modelSelection ?? had.modelSelection, phase: "running", approval: false, archived: false, updatedAt: new Date().toISOString() });
    if (USE_TOOLS && o.first) setTimeout(() => void useTools({ projectId: o.projectId, text: o.text }), 1500);
    // an ask that says "keep going" works until it's stopped (the work trail's check watches it at work)
    if (FINISH_MS && !o.text.includes("keep going")) setTimeout(() => threads[o.threadId] && upsert({ ...threads[o.threadId], phase: "completed" }), FINISH_MS);
  },
  stop(threadId) {
    if (threads[threadId]) upsert({ ...threads[threadId], phase: "interrupted", approval: V2 ? false : threads[threadId].approval });
  },
};
let bearer = null, ticket = null;
const http = createServer(async (req, res) => {
  const json = (code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  if (req.url === "/.well-known/t3/environment") return json(200, V2 ? { environmentId: "env1", label: "STANDIN-PC", platform: { os: "windows", arch: "x64" }, serverVersion: VERSION, orchestrationProtocolVersion: 2, capabilities: { threadStop: true } } : { environmentId: "env1", serverVersion: VERSION });
  // 0.1 answers the socket's address with 426 unless the client asks for its protocol (the real one does so before any sign-in)
  if (V2 && req.url.startsWith("/ws")) return json(426, { code: "orchestration_protocol_incompatible", orchestrationProtocolVersion: 2 });
  let body = ""; for await (const b of req) body += b;
  if (req.url === "/oauth/token") {
    if (new URLSearchParams(body).get("subject_token") !== boot.desktopBootstrapToken) return json(401, {});
    bearer = "bearer-" + Math.random().toString(36).slice(2);
    return json(200, { access_token: bearer });
  }
  if (req.headers.authorization !== "Bearer " + bearer) return json(401, { message: "not signed in" });
  if (req.url === "/api/auth/websocket-ticket") { ticket = "ticket-" + Math.random().toString(36).slice(2); return json(200, { ticket }); }
  if (req.url === "/api/auth/pairing-token") return json(200, { id: "pl1", credential: "cred-" + Math.random().toString(36).slice(2), expiresAt: "2026-11-12T12:00:00Z" });
  // 0.0.44's commands, over HTTP (0.1 has no such route: its commands come on the socket, below)
  if (req.url === "/api/orchestration/dispatch" && !V2) {
    const c = JSON.parse(body);
    record(c);
    let refused;
    if (c.type === "project.create") did.project(c);
    // a follow-up turn on a thread it has carries no bootstrap
    if (c.type === "thread.turn.start") refused = did.turn({ threadId: c.threadId, text: c.message.text, modelSelection: c.modelSelection, projectId: c.bootstrap?.createThread.projectId, title: c.bootstrap?.createThread.title, first: !!c.bootstrap });
    if (c.type === "thread.turn.interrupt") did.stop(c.threadId);
    return refused ? json(400, { message: refused }) : json(200, { sequence: dispatched.length });
  }
  json(404, {});
});
/** 0.1's commands, on the socket: the answer's value, or { refused } */
function command(tag, p) {
  record({ rpc: tag, ...p });
  if (tag === "projects.mutate" && p.type === "project.create") {
    did.project(p);
    return { id: p.projectId, title: p.title, workspaceRoot: p.workspaceRoot };
  }
  if (tag === "orchestration.launchThread") {
    const refused = did.turn({ threadId: p.threadId, text: p.initialMessage.text, modelSelection: p.modelSelection, projectId: p.projectId, title: p.title, first: true });
    return refused ? { refused } : { threadId: p.threadId, resumed: false, sequence: dispatched.length };
  }
  if (tag === "orchestration.dispatchCommand") {
    let refused;
    if (p.type === "message.dispatch") refused = threads[p.threadId] ? did.turn({ threadId: p.threadId, text: p.text, modelSelection: p.modelSelection }) : "no such thread";
    else if (p.type === "thread.stop") did.stop(p.threadId);
    else refused = "unknown command " + p.type;
    return refused ? { refused } : { sequence: dispatched.length };
  }
  return { refused: "unknown method " + tag };
}
const wss = new WebSocketServer({ noServer: true });
http.on("upgrade", (req, sock, head) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname !== "/ws" || u.searchParams.get("wsTicket") !== ticket) return sock.destroy();
  // 0.1 refuses a client that doesn't ask for its protocol
  if (V2 && u.searchParams.get("orchestrationProtocol") !== "2") return sock.end("HTTP/1.1 426 Upgrade Required\r\ncontent-length: 0\r\n\r\n");
  ticket = null;
  wss.handleUpgrade(req, sock, head, (ws) => {
    live = ws;
    ws.on("message", (raw) => {
      const m = JSON.parse(String(raw));
      if (m._tag !== "Request") return;
      const done = (value) => ws.send(JSON.stringify({ _tag: "Exit", requestId: m.id, exit: { _tag: "Success", value } }));
      // what T3 sends back: a sensitive value is redacted
      const shown = () => Object.fromEntries(Object.entries(instances).map(([id, c]) => [id, { ...c, environment: (c.environment || []).map((e) => (e.sensitive ? { name: e.name, value: "", sensitive: true, valueRedacted: true } : e)) }]));
      if (m.tag === "subscribeServerConfig") { ids[m.tag] = m.id; send(m.tag, [{ version: 1, type: "snapshot", config: { providers: providers() } }]); }
      else if (m.tag === "orchestration.subscribeShell") { ids[m.tag] = m.id; send(m.tag, [{ kind: "snapshot", snapshot: V2 ? { schemaVersion: 2, snapshotSequence: 0, threads: [], archivedThreads: [], projects: [] } : { projects: [], threads: [] } }]); }
      // 0.1 has no `providers`: a built-in agent's settings are the instance named after its driver, there once something is set on it
      else if (m.tag === "server.getSettings") done(V2 ? { enablePreviewTunnel: previewTunnel, providerInstances: { ...(builtInArgs ? { claudeAgent: { driver: "claudeAgent", config: { launchArgs: builtInArgs } } } : {}), ...shown() } } : { providers: { claudeAgent: { launchArgs: builtInArgs } }, providerInstances: shown() });
      else if (m.tag === "server.updateSettings") {
        const patch = m.payload.patch;
        if (V2 && patch.providers) return ws.send(JSON.stringify({ _tag: "Exit", requestId: m.id, exit: { _tag: "Failure", cause: { message: "settings have no providers in this version" } } }));
        if (V2 && patch.enablePreviewTunnel !== undefined) { previewTunnel = patch.enablePreviewTunnel; writeFileSync(join(DIR, "tunnel.json"), JSON.stringify({ enablePreviewTunnel: previewTunnel })); }
        if (patch.providers?.claudeAgent?.launchArgs !== undefined) { builtInArgs = patch.providers.claudeAgent.launchArgs; writeFileSync(join(DIR, "builtin.json"), JSON.stringify({ launchArgs: builtInArgs })); }
        if (!patch.providerInstances) return done({ providerInstances: shown() });
        // 0.1: the whole map is replaced, the built-in Claude agent's own entry with it
        if (V2) {
          const own = patch.providerInstances.claudeAgent;
          const args = own?.config?.launchArgs ?? "";
          if (args !== builtInArgs) { builtInArgs = args; writeFileSync(join(DIR, "builtin.json"), JSON.stringify({ launchArgs: builtInArgs })); }
          delete patch.providerInstances.claudeAgent;
        }
        const next = patch.providerInstances;
        // a redacted value sent back means "keep what you have"
        for (const [id, c] of Object.entries(next)) c.environment = (c.environment || []).map((e) => (e.valueRedacted ? (instances[id]?.environment || []).find((x) => x.name === e.name) || e : e));
        instances = next;
        writeFileSync(join(DIR, "settings.json"), JSON.stringify(instances));
        done({ providerInstances: shown() });
        send("subscribeServerConfig", [{ version: 1, type: "providerStatuses", payload: { providers: providers() } }]);
      } else if (m.tag === "server.refreshProviders") done({ providers: providers() });
      else {
        // 0.1's commands; anything else, and everything of the kind on 0.0.44, is refused as T3 refuses it
        const said = V2 ? command(m.tag, m.payload) : { refused: "unknown method " + m.tag };
        if (said.refused) ws.send(JSON.stringify({ _tag: "Exit", requestId: m.id, exit: { _tag: "Failure", cause: { message: said.refused } } }));
        else done(said);
      }
    });
    let seen = "";
    const t = setInterval(() => {
      if (!existsSync(control)) return;
      const text = readFileSync(control, "utf8");
      if (text === seen) return;
      seen = text;
      const c = JSON.parse(text);
      const th = threads[c.id];
      if (!th) return;
      if (c.do === "finish") upsert({ ...th, phase: "completed", approval: false });
      if (c.do === "approve") upsert({ ...th, approval: true });
      if (c.do === "fail") upsert({ ...th, phase: "error" });
      if (c.do === "archive") upsert({ ...th, archived: true });
    }, 40);
    ws.on("close", () => clearInterval(t));
  });
});
http.listen(boot.port, boot.host);
