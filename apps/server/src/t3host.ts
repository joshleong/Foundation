/**
 * Foundation's own T3 instance: the agent harness behind the agents pane.
 *
 * T3 Code's server (upstream pingdotgg/t3code, unmodified) can
 * drive several coding agents from one place: Claude, Codex (OpenAI), Cursor,
 * Grok, OpenCode, Antigravity (Gemini), and more instances of any of them
 * with their own sign-in or endpoint. Foundation runs one of its own, apart
 * from Vision Code's: its own program at a pinned version (t3pin.json,
 * installed by `npm run t3:fetch`; never downloaded when the server starts),
 * its own home (`<data>/t3`), its own port, its own threads. The agents pane
 * reads from it which agents this computer has and what each is working on.
 * A computer without the install falls back to the older T3 Vision Code
 * carries (t3paths.ts: findFoundationT3Cli), and both are spoken to below.
 *
 * Starting it runs a third-party program, so only a person starts or stops
 * it, from their browser (index.ts: requirePerson). A T3 a person left on
 * comes back after Foundation's server restarts (resumeT3IfLeftOn): the same
 * program, by the same person's standing choice, until a person presses Stop.
 * Nothing here starts a thread: listing agents and threads spends nothing.
 *
 * The desktop app runs the same host by itself while its window is signed in
 * to a server on another computer (t3here-cli.ts): that server can't run
 * anything here, and T3's agents, folders and sign-ins are this computer's.
 *
 * It answers on this computer only. Its start line binds 127.0.0.1 and keeps
 * Tailscale Serve off; `--lan`, `t3 serve/up/pair/connect` and T3 Connect are
 * never used; its usage telemetry and its preview tunnel (raw TCP to this
 * computer's ports for a signed-in client) are turned off.
 *
 * The start is Vision's (apps/vision/src-tauri/src/code_host.rs): the program
 * is given one line of JSON on stdin (`--bootstrap-fd 0`) with a port, a home
 * and a one-time token; when `/.well-known/t3/environment` answers, the token
 * is exchanged for a bearer (`POST /oauth/token`), the bearer for a socket
 * ticket (`POST /api/auth/websocket-ticket`), and two streams stay open:
 * `subscribeServerConfig` (the providers, as they come and go) and
 * `orchestration.subscribeShell` (the threads). The bearer lives in this
 * process's memory only.
 *
 * T3's messages are its own contract (packages/contracts in t3code), read
 * defensively: an unknown shape is skipped, never a crash. Two versions of it
 * are spoken, told apart by `orchestrationProtocolVersion` in the environment
 * descriptor (absent: 1):
 *
 *   1 (0.0.44)  the socket wants `orchestrationProtocol=1`; commands go to
 *               `POST /api/orchestration/dispatch` (`project.create`,
 *               `thread.turn.start`, `thread.turn.interrupt`); the shell
 *               stream says `project-upserted`, `thread-upserted`, …; a
 *               thread carries a session, a latest turn and two pending
 *               flags; the built-in agents' settings are `settings.providers`.
 *   2 (0.1.x)   the socket wants `orchestrationProtocol=2` (anything else is
 *               HTTP 426) and that HTTP route is gone: a project is made with
 *               `projects.mutate`, a thread with `orchestration.launchThread`,
 *               and a follow-up or a stop with `orchestration.dispatchCommand`
 *               (`message.dispatch`, `thread.stop`), all on the socket; the
 *               shell stream says `project.updated`, `thread.updated`, …; a
 *               thread carries its run's `status`, the request it waits on,
 *               its branch and worktree; every agent's settings are
 *               `settings.providerInstances`, the built-in ones under their
 *               driver's name.
 *
 * The sign-in (bootstrap line, token exchange, socket ticket, one-time link)
 * and the provider list are the same in both.
 */

import { childOptions, execFileChild, spawnChild, type ChildProcess, type ExecFileOptions, type SpawnOptions } from "./child.ts";
import { CLAUDE_CODE_ENV } from "./rea.ts";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import WebSocket from "ws";
import { config } from "./config.ts";
import { hostedFeatureReason, localFeatureAllowed, requireLocalFeature } from "./localfeatures.ts";
import { openT3Door, type T3Door } from "./t3frame.ts";
import { allowedOrigins } from "./origins.ts";
import { findFoundationT3Cli, ON_PATH, t3Command, type FoundOwnT3 } from "./t3paths.ts";
import pin from "./t3pin.json" with { type: "json" };

/** the T3 version Foundation pins for its own instance (t3pin.json; `npm run t3:fetch` installs it) */
export const T3_PIN: string = pin.version;

/** an agent T3 can run: one configured instance of a provider */
export interface T3Agent {
  /** T3's routing key ("claudeAgent", "codex", or a named instance) */
  id: string;
  /** which kind of agent drives it ("claudeAgent", "codex", "cursor", "grok", "opencode", "antigravity", …) */
  driver: string;
  name: string;
  enabled: boolean;
  installed: boolean;
  version: string | null;
  /** ready: can take work now · sign-in: installed, not signed in · missing: its program isn't on this computer · off: disabled · error */
  state: "ready" | "sign-in" | "missing" | "off" | "error";
  /** the plan or account it's signed in to, when T3 knows */
  account?: string;
  /** why it isn't ready, in T3's words */
  message?: string;
  models: number;
  /** what it can run (at most 40, T3's order) and the one it runs unless told otherwise */
  modelList: Array<{ slug: string; name: string }>;
  model?: string;
  /** cloud: the work goes to a service · local: a model server on this computer */
  where: "cloud" | "local";
  /** added from Foundation (Kimi, DeepSeek): which, and the address it talks to */
  added?: { preset: string; baseUrl: string };
  /** a thread on it can read and write the board (Foundation's tools are on its launch line); else it works in its folder only */
  boardTools: boolean;
}

/** a thread in Foundation's T3: one agent's piece of work */
export interface T3Work {
  id: string;
  title: string;
  project: string;
  /** the agent instance it runs on */
  agent: string;
  model: string;
  /** working: a run is under way · waiting: it needs a person (see waitingFor) · error: its last run failed · idle: at rest */
  state: "working" | "waiting" | "idle" | "error";
  /** when T3 last changed it (ISO): its last activity */
  updatedAt: string;
  /** state "waiting": approval of something it would do (a command, a file change, a permission), or an answer to a question it asked */
  waitingFor?: "approval" | "input";
  /** state "error": why, in T3's words, when it says (T3 0.1 and later) */
  error?: string;
  /** the folder its project works in */
  folder?: string;
  /** the branch it works on, when T3 knows (T3 0.1 and later) */
  branch?: string;
  /** its own worktree, when it has one instead of the project's folder (T3 0.1 and later) */
  worktree?: string;
  /** when it was made (ISO), when T3 says */
  createdAt?: string;
  /** the thread it came from (T3 0.1 lineage): a fork of it, or a subagent its run started. The list nests it there */
  parent?: { id: string; as: "fork" | "subagent" };
  /** the pull request its work is on, the one T3 linked last, as T3 last read it (T3 0.1 and later) */
  pr?: T3PullRequest;
  /** a person pinned it to the top in T3 */
  pinned?: boolean;
  /** T3 counts it settled (done with, kept): the list folds it among the older ones */
  settled?: boolean;
}

/** a pull request a thread is linked to, in T3's words: what the list's merge mark shows */
export interface T3PullRequest {
  number: number;
  url: string;
  /** open · merged · closed (without merging); unknown until T3 has read it */
  state?: "open" | "merged" | "closed";
  draft?: boolean;
  /** its checks: passing · failing · pending */
  checks?: "passing" | "failing" | "pending";
  /** whether it merges cleanly into its base */
  mergeable?: "mergeable" | "conflicting" | "unknown";
}

export interface T3HostStatus {
  state: "off" | "starting" | "running" | "error";
  /** why it's off or failed, or what it's doing while starting */
  detail?: string;
  port?: number;
  version?: string;
  startedBy?: string;
  since: number;
  agents: T3Agent[];
  work: T3Work[];
  /** the version Foundation pins for its own T3 (t3pin.json). `version` differing from it means another program was found */
  pin: string;
  /** which program is (or was last) started: own (the pinned install) · named (FOUNDATION_T3_CLI or T3_CLI) · fallback (Vision Code's older T3, or `t3` on PATH) */
  source?: "own" | "named" | "fallback";
  /** a person started it and hasn't stopped it: it comes back by itself after Foundation's server restarts */
  leftOn: boolean;
  /** this computer's name as T3 has it: every thread listed here runs on this computer */
  computer?: string;
}

const HOME = () => join(config.dataDir, "t3");
/** what Foundation's T3 gets beyond the allowlist: where the agents it runs keep their sign-ins (why: at the start, below) */
export const T3_ENV = [...CLAUDE_CODE_ENV, "CODEX_HOME"] as const;
const FIRST_PORT = () => {
  const v = Number(process.env.FOUNDATION_T3_PORT ?? "15783");
  return Number.isInteger(v) && v > 0 ? v : 15783;
};
const READY_MS = () => Number(process.env.FOUNDATION_T3_READY_MS ?? "60000") || 60_000;

let status: T3HostStatus = { state: "off", since: Date.now(), agents: [], work: [], pin: T3_PIN, leftOn: false };
let child: ChildProcess | null = null;
let ws: WebSocket | null = null;
let bearer: string | null = null;
let generation = 0;
const projects = new Map<string, { title: string; root?: string }>();
const threads = new Map<string, T3Work>();
let baseUrl: string | null = null;
/** the door T3's page is framed through, while T3 runs (t3frame.ts) */
let door: T3Door | null = null;
function closeDoor() {
  door?.close();
  door = null;
}
let envId: string | null = null;
/** which contract the running T3 speaks (the header says what differs): 1 until its environment descriptor says otherwise */
let protocol = 1;

// ---------- left on: a person's standing choice, kept beside T3's home ----------

/**
 * `<data>/t3/foundation-host.json`: `{ leftOn, by, at }`. Written only by a person's Start (true) and a
 * person's Stop (false), both behind `requirePerson` (index.ts). Read once when Foundation's server has
 * started (resumeT3IfLeftOn). No token, key or address is in it.
 */
const HOST_FILE = () => join(HOME(), "foundation-host.json");
function readLeftOn(): { leftOn: boolean; by?: string } {
  try {
    const j = obj(JSON.parse(readFileSync(HOST_FILE(), "utf8")));
    return { leftOn: j?.leftOn === true, by: str(j?.by) };
  } catch {
    return { leftOn: false }; // no file, or not one Foundation wrote: nothing was left on
  }
}
let leftOnNow: boolean | null = null;
function writeLeftOn(leftOn: boolean, by?: string) {
  leftOnNow = leftOn;
  try {
    mkdirSync(HOME(), { recursive: true });
    writeFileSync(HOST_FILE(), `${JSON.stringify({ leftOn, by, at: new Date().toISOString() }, null, 2)}\n`);
  } catch { /* a home that can't be written: T3 still starts or stops, it just won't come back by itself */ }
}

/** agents added from Foundation: where each runs and what it talks to. No keys: those are T3's */
const added = new Map<string, { preset: string; where: "cloud" | "local"; baseUrl: string; model: string }>();
const ADDED_FILE = () => join(HOME(), "foundation-agents.json");
function loadAdded() {
  added.clear();
  try {
    for (const [id, v] of Object.entries(JSON.parse(readFileSync(ADDED_FILE(), "utf8")) as Record<string, { preset: string; where: "cloud" | "local"; baseUrl: string; model: string }>)) added.set(id, v);
  } catch { /* none yet */ }
}
function saveAdded() {
  mkdirSync(HOME(), { recursive: true });
  writeFileSync(ADDED_FILE(), JSON.stringify(Object.fromEntries(added), null, 2));
}
/** what Foundation knows about an agent beyond what T3 says: where it runs */
function place(a: T3Agent): T3Agent {
  const x = added.get(a.id);
  const boardTools = withTools.has(a.id);
  if (!x) return { ...a, where: "cloud", boardTools };
  const mine = a.modelList.filter((m) => m.slug === x.model);
  return { ...a, where: x.where, model: x.model, models: 1, modelList: mine.length ? mine : [{ slug: x.model, name: x.model }], added: { preset: x.preset, baseUrl: x.baseUrl }, boardTools };
}

/** why an agent can't take work, in a few words */
export function t3AgentWhy(a: T3Agent): string {
  return a.state === "sign-in" ? "it needs signing in on this computer" : a.state === "missing" ? "it isn't installed on this computer" : a.state === "off" ? "it's turned off in T3" : (a.message ?? "it can't start");
}

/** told when a thread changes or goes (null) */
const workSubs = new Set<(id: string, work: T3Work | null) => void>();
export function onT3Work(fn: (id: string, work: T3Work | null) => void) {
  workSubs.add(fn);
  return () => workSubs.delete(fn);
}
const tellWork = (id: string, w: T3Work | null) => workSubs.forEach((f) => {
  try {
    f(id, w);
  } catch { /* a listener's own trouble */ }
});

/** T3's program is up or coming up here (its agents can have a shell on this computer): starting, running, or a child still alive */
export function t3HostRunning(): boolean {
  return status.state === "running" || status.state === "starting" || child !== null;
}

export function t3Host(): T3HostStatus {
  if (!localFeatureAllowed("t3")) {
    return {
      state: "off",
      detail: hostedFeatureReason("t3", "Local T3 agents"),
      since: status.since,
      agents: [],
      work: [],
      pin: T3_PIN,
      leftOn: false,
    };
  }
  leftOnNow ??= readLeftOn().leftOn;
  return { ...status, agents: status.agents, work: [...threads.values()].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)), leftOn: leftOnNow };
}

function set(patch: Partial<T3HostStatus>) {
  const stateChanged = patch.state !== undefined && patch.state !== status.state;
  status = { ...status, ...patch, ...(stateChanged ? { since: Date.now() } : {}) };
}

// ---------- reading T3's shapes ----------

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const obj = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

/** T3's ServerProvider → what the pane shows */
export function agentOf(v: unknown): T3Agent | null {
  const p = obj(v);
  const id = str(p?.instanceId);
  if (!p || !id) return null;
  const auth = obj(p.auth);
  const enabled = p.enabled !== false;
  const installed = p.installed === true;
  const unavailable = p.availability === "unavailable";
  const state: T3Agent["state"] = !enabled || p.status === "disabled"
    ? "off"
    : unavailable || !installed
      ? "missing"
      : auth?.status === "unauthenticated"
        ? "sign-in"
        : p.status === "ready" || p.status === "warning"
          ? "ready"
          : "error";
  return {
    id,
    driver: str(p.driver) ?? id,
    name: str(p.displayName) ?? id,
    enabled,
    installed,
    version: str(p.version) ?? null,
    state,
    account: str(auth?.label) ?? str(auth?.type) ?? str(auth?.email),
    message: str(p.unavailableReason) ?? str(p.message),
    models: Array.isArray(p.models) ? p.models.length : 0,
    modelList: (Array.isArray(p.models) ? p.models : [])
      .map((m) => ({ slug: str(obj(m)?.slug) ?? "", name: str(obj(m)?.name) ?? str(obj(m)?.slug) ?? "" }))
      .filter((m) => m.slug)
      .slice(0, 40),
    where: "cloud",
    boardTools: false,
  };
}

/** a run's statuses (T3 0.1) that mean it is under way; the rest (completed, interrupted, cancelled, rolled_back, idle) are at rest */
const RUN_UNDER_WAY = new Set(["queued", "preparing", "starting", "running", "waiting"]);
const oneOf = <T extends string>(v: unknown, of: readonly T[]): T | undefined => (of.includes(v as T) ? (v as T) : undefined);

/**
 * The pull request a thread's work is on (T3 0.1): of its links, the latest one that isn't a dismissed stack
 * suggestion, with what T3 last read of it; else the one it names for its branch, unread. Malformed: none.
 */
export function prOf(t: Record<string, unknown>): T3PullRequest | undefined {
  const links = (Array.isArray(t.pullRequests) ? t.pullRequests : []).map(obj).filter((l): l is Record<string, unknown> => !!l && typeof l.number === "number" && !!str(l.url) && l.source !== "stack-dismissed");
  const link = links.sort((a, b) => ((str(a.linkedAt) ?? "") < (str(b.linkedAt) ?? "") ? 1 : -1))[0];
  if (link) {
    const snap = obj(link.snapshot);
    const state = oneOf(snap?.state, ["open", "merged", "closed"] as const);
    const checks = oneOf(snap?.checksState, ["passing", "failing", "pending"] as const);
    const mergeable = oneOf(snap?.mergeability, ["mergeable", "conflicting", "unknown"] as const);
    return { number: link.number as number, url: str(link.url)!, ...(state ? { state } : {}), ...(snap?.isDraft === true ? { draft: true } : {}), ...(checks ? { checks } : {}), ...(mergeable ? { mergeable } : {}) };
  }
  const named = obj(t.linkedPullRequest) ?? obj(t.branchPullRequest);
  return named && typeof named.number === "number" && str(named.url) ? { number: named.number, url: str(named.url)! } : undefined;
}

/** a time as T3 sends it: ISO text, or epoch milliseconds */
const when = (v: unknown): string | undefined => str(v) ?? (typeof v === "number" && Number.isFinite(v) ? new Date(v).toISOString() : undefined);

/**
 * T3's thread shell → a piece of work (null: archived, deleted, or not a thread). Both contracts' shells
 * are read here: 0.0.44's (a session, a latest turn, `hasPendingApprovals` / `hasPendingUserInput`) and
 * 0.1's (the run's `status`, `pendingRuntimeRequest`, `lastError`, `branch`, `worktreePath`). A field
 * a version doesn't send is left out, never guessed.
 */
export function workOf(
  v: unknown,
  projectName: (id: string) => string | undefined = (id) => projects.get(id)?.title,
  projectRoot: (id: string) => string | undefined = (id) => projects.get(id)?.root,
): T3Work | null {
  const t = obj(v);
  const id = str(t?.id);
  if (!t || !id || t.archivedAt || t.deletedAt) return null;
  // 0.1: a side chat lives inside its parent's view and a workflow's step inside its run's, never in a list
  const lineage = obj(t.lineage);
  if (lineage?.sideChat === true || lineage?.workflowStep === true) return null;
  const session = obj(t.session);
  const turn = obj(t.latestTurn);
  const sel = obj(t.modelSelection);
  const run = str(t.status);
  // 0.1: the request its run waits on. One the run works past (blocking: false) or that a program answers
  // (dynamic_tool_call) isn't a person's to answer
  const ask = obj(t.pendingRuntimeRequest);
  const askKind = ask && ask.blocking !== false && ask.kind !== "dynamic_tool_call" ? (str(ask.kind) ?? "approval") : undefined;
  const waitingFor: T3Work["waitingFor"] = askKind
    ? askKind === "user_input" || askKind === "mcp-elicitation" || askKind === "auth_refresh"
      ? "input"
      : "approval"
    : t.hasPendingApprovals === true
      ? "approval"
      : t.hasPendingUserInput === true
        ? "input"
        : undefined;
  const failed = run === "failed" || session?.status === "error" || turn?.state === "error";
  const underWay =
    (run !== undefined && RUN_UNDER_WAY.has(run)) || str(t.activityRunStatus) !== undefined || session?.status === "running" || session?.status === "starting" || turn?.state === "running" || t.backgroundLiveness === "working";
  const state: T3Work["state"] = waitingFor ? "waiting" : failed ? "error" : underWay ? "working" : "idle";
  const projectId = str(t.projectId) ?? "";
  const error = state === "error" ? str(t.lastError) : undefined;
  const folder = projectRoot(projectId);
  const branch = str(t.branch);
  const worktree = str(t.worktreePath);
  return {
    id,
    title: str(t.title) ?? "Untitled",
    project: projectName(projectId) ?? "",
    agent: str(session?.providerInstanceId) ?? str(t.providerInstanceId) ?? str(sel?.instanceId) ?? str(sel?.provider) ?? "",
    model: str(sel?.model) ?? "",
    state,
    updatedAt: when(t.updatedAt) ?? "",
    ...(waitingFor ? { waitingFor } : {}),
    ...(error ? { error: error.slice(0, 300) } : {}),
    ...(folder ? { folder } : {}),
    ...(branch ? { branch } : {}),
    ...(worktree ? { worktree } : {}),
    ...extrasOf(t, lineage, id),
  };
}

/** what the list draws beside a thread's state (T3 0.1): when it was made, where it nests, its pull request, pinned, settled */
function extrasOf(t: Record<string, unknown>, lineage: Record<string, unknown> | undefined, id: string): Partial<T3Work> {
  const createdAt = when(t.createdAt);
  const parentId = str(lineage?.parentThreadId);
  const as = oneOf(lineage?.relationshipToParent, ["fork", "subagent"] as const) ?? (parentId ? "fork" : undefined);
  const pr = prOf(t);
  return {
    ...(createdAt ? { createdAt } : {}),
    ...(parentId && parentId !== id && as ? { parent: { id: parentId, as } } : {}),
    ...(pr ? { pr } : {}),
    ...(t.pinnedAt ? { pinned: true } : {}),
    ...(t.settledOverride === "settled" || (t.settledAt && t.settledOverride !== "active") ? { settled: true } : {}),
  };
}

function takeProviders(list: unknown) {
  if (!Array.isArray(list)) return;
  set({ agents: list.map(agentOf).filter((a): a is T3Agent => !!a).map(place) });
}

/** one item of `subscribeServerConfig` */
export function onConfigItem(item: unknown) {
  const e = obj(item);
  if (!e) return;
  if (e.type === "snapshot") takeProviders(obj(e.config)?.providers);
  else if (e.type === "providerStatuses") takeProviders(obj(e.payload)?.providers);
}

/** one item of `orchestration.subscribeShell` */
export function onShellItem(item: unknown) {
  const e = obj(item);
  if (!e) return;
  const project = (p: unknown) => {
    const o = obj(p);
    const id = str(o?.id);
    if (id) projects.set(id, { title: str(o?.title) ?? "", root: str(o?.workspaceRoot) });
  };
  const thread = (t: unknown) => {
    const id = str(obj(t)?.id);
    if (!id) return;
    const w = workOf(t);
    if (w) threads.set(id, w);
    else threads.delete(id);
    tellWork(id, w);
  };
  const gone = (threadId: unknown) => {
    const id = str(threadId) ?? "";
    threads.delete(id);
    tellWork(id, null);
  };
  // the same five things under each contract's names (0.0.44: project-upserted …; 0.1: project.updated …)
  if (e.kind === "snapshot") {
    const s = obj(e.snapshot);
    projects.clear();
    threads.clear();
    if (Array.isArray(s?.projects)) s.projects.forEach(project);
    if (Array.isArray(s?.threads)) s.threads.forEach(thread); // 0.1 lists archived ones apart (archivedThreads): left out, as before
  } else if (e.kind === "project-upserted" || e.kind === "project.updated") project(e.project);
  else if (e.kind === "project-removed" || e.kind === "project.removed") projects.delete(str(e.projectId) ?? "");
  else if (e.kind === "thread-upserted") thread(e.thread);
  // 0.1 says where a changed thread now lives: one that moved to the archive is gone from the pane
  else if (e.kind === "thread.updated" && e.location === "archive") gone(obj(e.thread)?.id);
  else if (e.kind === "thread.updated") thread(e.thread);
  else if (e.kind === "thread-removed") gone(e.threadId);
  else if (e.kind === "thread.removed" && e.location !== "archive") gone(e.threadId);
}

// ---------- starting and stopping ----------

function portFree(port: number): Promise<boolean> {
  return new Promise((ok) => {
    const s = createServer();
    s.once("error", () => ok(false));
    s.listen(port, "127.0.0.1", () => s.close(() => ok(true)));
  });
}

async function pickPort(): Promise<number> {
  const first = FIRST_PORT();
  for (let p = first; p < first + 20; p++) if (await portFree(p)) return p;
  throw new Error(`No free port for T3 between ${first} and ${first + 19}. Set FOUNDATION_T3_PORT where Foundation's server starts.`);
}

/** a new home starts supervised: a thread's tool calls that change something wait for a person (Vision's default too) */
function seedHome(home: string) {
  const dir = join(home, "userdata");
  mkdirSync(dir, { recursive: true });
  const settings = join(dir, "settings.json");
  if (!existsSync(settings)) writeFileSync(settings, JSON.stringify({ defaultRuntimeMode: "approval-required" }, null, 2));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitReady(base: string, gen: number): Promise<string | undefined> {
  const until = Date.now() + READY_MS();
  while (Date.now() < until) {
    if (gen !== generation) throw new Error("stopped");
    if (!child) throw new Error(status.detail ?? "T3 stopped before it was ready");
    try {
      const r = await fetch(`${base}/.well-known/t3/environment`, { signal: AbortSignal.timeout(1500) });
      if (r.ok) {
        const j = (await r.json()) as { serverVersion?: string; environmentId?: string; label?: string; orchestrationProtocolVersion?: number };
        envId = str(j.environmentId) ?? null;
        // which contract it speaks (0.0.44 doesn't say: 1)
        protocol = Number.isInteger(j.orchestrationProtocolVersion) ? (j.orchestrationProtocolVersion as number) : 1;
        set({ computer: str(j.label) });
        return str(j.serverVersion);
      }
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error(`T3 didn't answer at ${base} within ${Math.round(READY_MS() / 1000)} s`);
}

async function exchange(base: string, token: string): Promise<string> {
  const form = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
    subject_token: token,
    subject_token_type: "urn:t3:params:oauth:token-type:environment-bootstrap",
    requested_token_type: "urn:ietf:params:oauth:token-type:access_token",
    client_label: "Foundation",
    client_device_type: "desktop",
  });
  const r = await fetch(`${base}/oauth/token`, { method: "POST", body: form, signal: AbortSignal.timeout(5000) });
  const body = (await r.json().catch(() => ({}))) as { access_token?: string };
  if (!body.access_token) throw new Error(`T3 refused Foundation's sign-in (HTTP ${r.status})`);
  return body.access_token;
}

async function connect(base: string, gen: number) {
  if (gen !== generation || !bearer) return;
  const r = await fetch(`${base}/api/auth/websocket-ticket`, { method: "POST", headers: { authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(5000) });
  const ticket = ((await r.json().catch(() => ({}))) as { ticket?: string }).ticket;
  if (!ticket) throw new Error(`T3 refused a socket ticket (HTTP ${r.status})`);
  // the socket is refused (HTTP 426) unless it names the contract the server speaks
  const sock = new WebSocket(`${base.replace(/^http/, "ws")}/ws?wsTicket=${encodeURIComponent(ticket)}&orchestrationProtocol=${protocol}&clientSurface=desktop`);
  ws = sock;
  const streams = new Map<string, (item: unknown) => void>([
    ["1", onConfigItem],
    ["2", onShellItem],
  ]);
  const send = (m: unknown) => sock.readyState === WebSocket.OPEN && sock.send(JSON.stringify(m));
  sock.on("open", () => {
    send({ _tag: "Request", id: "1", tag: "subscribeServerConfig", payload: {}, headers: [] });
    send({ _tag: "Request", id: "2", tag: "orchestration.subscribeShell", payload: {}, headers: [] });
  });
  sock.on("message", (data) => {
    let msg: { _tag?: string; requestId?: string; values?: unknown[] };
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    if (msg._tag === "Ping") return void send({ _tag: "Pong" });
    if (msg._tag === "Exit") return onExit(msg as { requestId?: string; exit?: { _tag?: string; value?: unknown } });
    if (msg._tag !== "Chunk" || !msg.requestId) return;
    const take = streams.get(msg.requestId);
    for (const v of msg.values ?? []) {
      try {
        take?.(v);
      } catch { /* a shape this build doesn't know */ }
    }
    send({ _tag: "Ack", requestId: msg.requestId });
  });
  sock.on("error", () => {});
  sock.on("close", () => {
    if (ws === sock) ws = null;
    // T3 still up: the streams come back (a fresh ticket each time)
    if (gen === generation && status.state === "running") setTimeout(() => void connect(base, gen).catch(() => {}), 1500);
  });
}

function killTree(c: ChildProcess) {
  if (c.pid && process.platform === "win32") execFileChild("taskkill", ["/pid", String(c.pid), "/T", "/F"], childOptions<ExecFileOptions>({ extras: [] }, { windowsHide: true }));
  else c.kill();
}

/**
 * A person pressed Start. Resolves once T3 is running (or says why it isn't); a second press while it starts
 * joins the first. The press is also a standing choice: T3 is left on until a person presses Stop, so it
 * comes back after Foundation's server restarts (resumeT3IfLeftOn).
 */
let starting: Promise<T3HostStatus> | null = null;
export async function startT3(by: string): Promise<T3HostStatus> {
  requireLocalFeature("t3", "Local T3 agents");
  writeLeftOn(true, by);
  if (status.state === "running") return t3Host();
  starting ??= run(by).finally(() => (starting = null));
  return starting;
}

/**
 * Once, shortly after Foundation's server has started (index.ts): a T3 that a person left on comes back.
 * It starts only if `<data>/t3/foundation-host.json` says a person left it on, and the only code that writes
 * that is a person's Start and Stop (above and below, behind `requirePerson`), so no agent, tool, route or
 * timer can ask for it: the person's press stands until a person's Stop. What it starts is the same program
 * a press would (findFoundationT3Cli), on this computer only, and never a thread.
 *
 * The file can be edited by hand. Whoever can write Foundation's data folder already owns this computer's
 * Foundation (its database, its sessions, its sealed keys' file), so that is the file-system owner's own
 * choice, as with the watch `resumeLocal` carries on (localdev.ts): it brings back this computer's own T3
 * and nothing else.
 *
 * One try. A T3 that doesn't come back is said once in the server's log and in the pane (`detail`), and is
 * not tried again until a person presses Start. Null when there was nothing to bring back.
 */
export async function resumeT3IfLeftOn(): Promise<T3HostStatus | null> {
  if (!localFeatureAllowed("t3")) return null;
  const left = readLeftOn();
  leftOnNow = left.leftOn;
  if (!left.leftOn || t3HostRunning()) return null;
  starting ??= run(left.by).finally(() => (starting = null));
  const s = await starting;
  if (s.state === "running") console.log(`  T3                 back on port ${s.port} (${s.version ?? "version unknown"}), left on by ${left.by ?? "someone"}`);
  else console.error(`  T3                 was left on but didn't come back: ${s.detail ?? "no reason given"}`);
  return s;
}

/** where Foundation's own T3 program is looked for (t3paths.ts): the checkout's `.tools/t3`, then `<data>/tools/t3` */
const findCli = (): FoundOwnT3 => findFoundationT3Cli({ repo: config.root, data: config.dataDir });
const HOW_TO_GET = "Run `npm run t3:fetch` in Foundation's folder to install its own T3, install Vision Code, or set FOUNDATION_T3_CLI (or T3_CLI) to a t3 program (t3.exe on Windows) where Foundation's server starts.";

async function run(by: string | undefined): Promise<T3HostStatus> {
  const gen = ++generation;
  projects.clear();
  threads.clear();
  protocol = 1;
  set({ state: "starting", detail: "Finding the T3 program", startedBy: by, agents: [], port: undefined, version: undefined, source: undefined, computer: undefined });
  try {
    // Foundation's own T3 program, apart from Vision Code's (which hand-offs use): named, installed at the pin, or the fallback
    const cli = findCli();
    if (!cli.found) throw new Error(`The T3 program isn't on this computer. Looked in: ${cli.tried.join("; ")}. ${HOW_TO_GET}`);
    if (cli.found !== ON_PATH && !existsSync(cli.found)) throw new Error(`The T3 program isn't on this computer at ${cli.found}. ${HOW_TO_GET}`);
    set({ source: cli.source ?? undefined });
    const { cmd, pre } = t3Command(cli.found);
    const home = HOME();
    seedHome(home);
    const port = await pickPort();
    const token = randomBytes(24).toString("hex");
    set({ detail: `Starting T3 on port ${port}`, port });
    // T3 and every agent it runs get the allowlist (child.ts), never the server's keys: a vendor key reaches
    // an agent only through T3's own settings, per agent (addT3Agent: a provider instance's `environment`,
    // marked sensitive, kept by T3). Beyond that: its home (T3CODE_HOME, Foundation's; the port, mode, host
    // and a dev token come only on the bootstrap line, so none of the server's T3CODE_* ride along), and what
    // the agents it starts need to find their own sign-ins when a person moved them: Claude Code's
    // (CLAUDE_CODE_ENV, and Git Bash on Windows) and Codex's (CODEX_HOME). Its home, and its working folder,
    // are still under data/ (`<data>/t3`: T3's database, the added agents' homes and foundation-agents.json).
    // T3CODE_TELEMETRY_ENABLED=false: T3 sends usage analytics to its makers unless told not to (both versions).
    const c = spawnChild(cmd, [...pre, "--bootstrap-fd", "0"], childOptions<SpawnOptions>({ extras: T3_ENV, set: { T3CODE_HOME: home, T3CODE_TELEMETRY_ENABLED: "false" } }, { cwd: home, stdio: ["pipe", "ignore", "pipe"], windowsHide: true }));
    child = c;
    let err = "";
    c.stderr?.on("data", (b: Buffer) => (err = (err + b).slice(-600)));
    c.on("error", (e) => {
      if (child === c) child = null;
      if (gen === generation) set({ state: "error", detail: `The T3 program at ${cli.found} wouldn't start: ${e.message}` });
    });
    c.on("exit", (code) => {
      if (child === c) child = null;
      if (gen !== generation) return;
      ws?.close();
      bearer = null;
      closeDoor();
      // stopped by a person is "off" (stopT3 moved the generation on); anything else is said
      set({ state: "error", detail: `T3 stopped on its own (exit ${code ?? "?"})${err.trim() ? `: ${err.trim().split("\n").pop()}` : ""}`, agents: [] });
      for (const id of [...threads.keys()]) tellWork(id, null);
      threads.clear();
    });
    // The start line (DesktopBackendBootstrap, the same fields in 0.0.44 and 0.1). What keeps it on this computer:
    //   mode "desktop" + host "127.0.0.1"  one listener, on loopback. (0.1 listens on every interface only in mode
    //                                      "web" with --lan / T3CODE_LAN or as an installed service: never here, and
    //                                      none of the server's T3CODE_* reach it, above.)
    //   tailscaleServeEnabled false        it never runs `tailscale serve` to publish itself on the tailnet
    //   noBrowser true                     it opens no window
    // Left out on purpose (0.1's optional fields): desktopAppUpdate (nothing here installs an update for it),
    // otlp*Url (no traces, metrics or logs are exported), desktopBootstrapSecret (one token, for one start).
    c.stdin?.end(`${JSON.stringify({ mode: "desktop", noBrowser: true, port, t3Home: home, host: "127.0.0.1", desktopBootstrapToken: token, tailscaleServeEnabled: false, tailscaleServePort: 443 })}\n`);
    const base = `http://127.0.0.1:${port}`;
    baseUrl = base;
    loadAdded();
    const version = await waitReady(base, gen);
    bearer = await exchange(base, token);
    // the door its page is framed through (t3frame.ts): T3 0.1 refuses every frame, the door lets Foundation's own pages
    closeDoor();
    door = await openT3Door(base, () => [...allowedOrigins()]).catch((e: Error) => (console.warn(`[t3host] T3's page can't be framed: ${e.message}`), null));
    set({ state: "running", detail: undefined, version });
    await connect(base, gen);
    // once the socket answers: the board's tools on each Claude-driven agent (a failure here leaves agents working in their folders)
    // (before Start answers, so the first ask already has them)
    for (let i = 0; i < 40 && gen === generation && ws?.readyState !== WebSocket.OPEN; i++) await sleep(100);
    if (gen === generation) await ensureBoardTools().catch(() => {});
    return t3Host();
  } catch (e) {
    if (gen === generation) {
      if (child) killTree(child);
      child = null;
      bearer = null;
      if (status.state !== "error") set({ state: "error", detail: (e as Error).message });
    }
    return t3Host();
  }
}

/** a person pressed Stop: T3 and the agents it runs end; its threads are kept in its home. It is no longer left on */
export function stopT3(by?: string): T3HostStatus {
  requireLocalFeature("t3", "Local T3 agents");
  writeLeftOn(false, by);
  generation++;
  ws?.close();
  ws = null;
  bearer = null;
  if (child) killTree(child);
  child = null;
  baseUrl = null;
  closeDoor();
  for (const w of waiting.values()) w.fail(new Error("T3 was stopped"));
  waiting.clear();
  projects.clear();
  for (const id of [...threads.keys()]) tellWork(id, null);
  threads.clear();
  set({ state: "off", detail: undefined, agents: [], port: undefined, version: undefined, startedBy: undefined, source: undefined, computer: undefined });
  return t3Host();
}

// ---------- asking T3 for things (a request and its answer, on the same socket) ----------

let rpcSeq = 0;
const waiting = new Map<string, { ok(v: unknown): void; fail(e: Error): void }>();

function describeExit(exit: unknown) {
  const s = JSON.stringify(exit);
  const m = s.match(/"message":"([^"]{1,300})"/) ?? s.match(/"detail":"([^"]{1,300})"/);
  return m ? m[1] : s.slice(0, 300);
}

function onExit(msg: { requestId?: string; exit?: { _tag?: string; value?: unknown } }) {
  const w = msg.requestId ? waiting.get(msg.requestId) : undefined;
  if (!w || !msg.exit) return;
  waiting.delete(msg.requestId!);
  if (msg.exit._tag === "Success") w.ok(msg.exit.value);
  else w.fail(new Error(describeExit(msg.exit)));
}

function rpc(tag: string, payload: unknown, ms = 15_000): Promise<unknown> {
  const sock = ws;
  if (status.state !== "running" || !sock || sock.readyState !== WebSocket.OPEN) return Promise.reject(new Error("T3 isn't running. Start it from the agents pane."));
  const id = `r${++rpcSeq}`;
  return new Promise((ok, fail) => {
    const t = setTimeout(() => (waiting.delete(id), fail(new Error(`T3 didn't answer ${tag}`))), ms);
    waiting.set(id, { ok: (v) => (clearTimeout(t), ok(v)), fail: (e) => (clearTimeout(t), fail(e)) });
    sock.send(JSON.stringify({ _tag: "Request", id, tag, payload, headers: [] }));
  });
}

/**
 * An orchestration command, the same ones T3's own client sends. 0.0.44 takes them over HTTP; 0.1 has no such
 * route and takes them on the socket (`orchestration.dispatchCommand`).
 */
async function dispatch(command: Record<string, unknown>) {
  if (protocol >= 2) return void (await rpc("orchestration.dispatchCommand", command));
  if (status.state !== "running" || !bearer || !baseUrl) throw new Error("T3 isn't running. Start it from the agents pane.");
  const r = await fetch(`${baseUrl}/api/orchestration/dispatch`, { method: "POST", headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" }, body: JSON.stringify(command), signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`T3 refused ${String(command.type)} (HTTP ${r.status}): ${describeExit(await r.json().catch(() => ({})))}`);
}

/**
 * What Foundation asks of T3 about a thread, in each contract's words. Every thread is supervised
 * (`approval-required`), works in its project's own folder (no worktree, no branch) and keeps the title
 * Foundation gave it. On 0.1 the person asking is the author (`createdBy: "user"`), and Foundation is the
 * client they ask through (`creationSource: "web"`).
 */
const SUPERVISED = { runtimeMode: "approval-required", interactionMode: "default" } as const;
const ask = {
  project(projectId: string, title: string, folder: string, at: string) {
    const create = { type: "project.create", commandId: randomUUID(), projectId, title, workspaceRoot: folder, createWorkspaceRootIfMissing: true };
    return protocol >= 2 ? rpc("projects.mutate", create) : dispatch({ ...create, createdAt: at });
  },
  /** a new thread and its first turn, as one command (0.1: nobody sees the thread idle before its run exists) */
  start(o: { threadId: string; projectId: string; title: string; text: string; modelSelection: { instanceId: string; model: string }; at: string }) {
    if (protocol >= 2) {
      return rpc(
        "orchestration.launchThread",
        { commandId: randomUUID(), creationSource: "web", threadId: o.threadId, projectId: o.projectId, title: o.title, generateTitle: false, modelSelection: o.modelSelection, ...SUPERVISED, workspaceStrategy: { type: "root" }, initialMessage: { messageId: randomUUID(), text: o.text, attachments: [] } },
        30_000,
      );
    }
    return dispatch({
      type: "thread.turn.start",
      commandId: randomUUID(),
      threadId: o.threadId,
      message: { messageId: randomUUID(), role: "user", text: o.text, attachments: [] },
      modelSelection: o.modelSelection,
      titleSeed: o.title,
      ...SUPERVISED,
      bootstrap: { createThread: { projectId: o.projectId, title: o.title, modelSelection: o.modelSelection, ...SUPERVISED, branch: null, worktreePath: null, createdAt: o.at } },
      createdAt: o.at,
    });
  },
  /** the next turn on a thread T3 has. 0.1: it runs now when the thread is at rest, and after the run under way otherwise (never steering it) */
  next(o: { threadId: string; text: string; modelSelection: { instanceId: string; model: string }; busy: boolean }) {
    if (protocol >= 2) {
      return dispatch({ type: "message.dispatch", commandId: randomUUID(), createdBy: "user", creationSource: "web", threadId: o.threadId, messageId: randomUUID(), text: o.text, attachments: [], modelSelection: o.modelSelection, dispatchMode: { type: o.busy ? "queue_after_active" : "start_immediately" } });
    }
    return dispatch({ type: "thread.turn.start", commandId: randomUUID(), threadId: o.threadId, message: { messageId: randomUUID(), role: "user", text: o.text, attachments: [] }, modelSelection: o.modelSelection, ...SUPERVISED, createdAt: new Date().toISOString() });
  },
  /** it leaves the list for T3's archive (kept there, whole), or comes back from it. Spends nothing */
  archive(threadId: string, back = false) {
    return dispatch({ type: back ? "thread.unarchive" : "thread.archive", commandId: randomUUID(), threadId });
  },
  /** its agent stops; the thread is kept */
  stop(threadId: string) {
    return dispatch(protocol >= 2 ? { type: "thread.stop", commandId: randomUUID(), threadId } : { type: "thread.turn.interrupt", commandId: randomUUID(), threadId, createdAt: new Date().toISOString() });
  },
};

// ---------- threads: a piece of work for one agent ----------

const normRoot = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

/**
 * Start a thread on a chosen agent, working in `folder`. This runs a model on
 * someone's plan or key, so only a person's press reaches here (index.ts).
 * Supervised: what the agent would change waits for a person, in T3.
 */
export async function startT3Thread(opts: { agent: string; model?: string; title: string; text: string; folder: string; projectTitle: string }): Promise<{ threadId: string; agent: T3Agent; model: string }> {
  const agent = status.agents.find((a) => a.id === opts.agent);
  if (!agent) throw new Error(`T3 has no agent "${opts.agent}".`);
  if (agent.state !== "ready") throw new Error(`${agent.name} can't take work: ${t3AgentWhy(agent)}.`);
  const model = opts.model || agent.model || agent.modelList[0]?.slug;
  if (!model) throw new Error(`${agent.name} has no model to run. Pick one.`);
  mkdirSync(opts.folder, { recursive: true });
  const want = normRoot(opts.folder);
  let projectId = [...projects.entries()].find(([, p]) => p.root && normRoot(p.root) === want)?.[0];
  const at = new Date().toISOString();
  if (!projectId) {
    projectId = randomUUID();
    await ask.project(projectId, opts.projectTitle, opts.folder, at);
    projects.set(projectId, { title: opts.projectTitle, root: opts.folder });
  }
  const threadId = randomUUID();
  const title = opts.title.trim().slice(0, 80) || "Untitled";
  await ask.start({ threadId, projectId, title, text: opts.text, modelSelection: { instanceId: agent.id, model }, at });
  return { threadId, agent, model };
}

/**
 * The next turn on a thread T3 already has: the same command its own client sends for a follow-up
 * message (`ask.next`). Same agent and model as the thread, supervised as the thread was made.
 * Like starting one, it runs a model on someone's plan or key: a person's press only.
 */
export async function continueT3Thread(threadId: string, text: string): Promise<{ threadId: string; agent: T3Agent; model: string }> {
  const w = threads.get(threadId);
  if (!w) throw new Error("This T3 doesn't have that thread (it may be archived, or another T3's): open it in T3 to continue.");
  const agent = status.agents.find((a) => a.id === w.agent);
  if (!agent) throw new Error(`T3 has no agent "${w.agent}" for this thread any more.`);
  if (agent.state !== "ready") throw new Error(`${agent.name} can't take work: ${t3AgentWhy(agent)}.`);
  const model = w.model || agent.model || agent.modelList[0]?.slug;
  if (!model) throw new Error(`${agent.name} has no model to run.`);
  await ask.next({ threadId, text, modelSelection: { instanceId: agent.id, model }, busy: w.state === "working" || w.state === "waiting" });
  return { threadId, agent, model };
}

/**
 * Archive a thread (or bring one back): T3 keeps it whole in its archive, and Foundation's list leaves it out.
 * Nothing runs and nothing is deleted; a person's press only (index.ts), as for everything that changes T3.
 */
export async function archiveT3Thread(threadId: string, back = false) {
  if (!back && !threads.has(threadId)) throw new Error("This T3 doesn't have that thread (it may already be archived).");
  await ask.archive(threadId, back);
  if (!back) {
    threads.delete(threadId);
    tellWork(threadId, null);
  }
}

/** stop a thread's turn (its agent stops; the thread is kept) */
export async function interruptT3Thread(threadId: string) {
  await ask.stop(threadId);
}

/**
 * A one-time link that opens T3's own page for a person (signed in by the
 * link), at a thread when given one: where a supervised thread's approvals
 * are answered and its whole transcript reads. Minted per press; never stored.
 */
export async function t3OpenLink(threadId?: string): Promise<string> {
  if (status.state !== "running" || !bearer || !baseUrl) throw new Error("T3 isn't running. Start it from the agents pane.");
  const r = await fetch(`${baseUrl}/api/auth/pairing-token`, { method: "POST", headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" }, body: JSON.stringify({ label: "Foundation" }), signal: AbortSignal.timeout(5000) });
  const credential = ((await r.json().catch(() => ({}))) as { credential?: string }).credential;
  if (!credential) throw new Error(`T3 refused a link (HTTP ${r.status})`);
  const next = threadId && envId ? `&next=${encodeURIComponent(`/${envId}/${threadId}`)}` : "";
  // through the door when it's open (the frame needs it); T3's own address otherwise (a browser tab doesn't)
  return `${door?.base ?? baseUrl}/pair#token=${encodeURIComponent(credential)}${next}`;
}

// ---------- more agents: Kimi and DeepSeek, in the cloud or on this computer ----------

/**
 * T3 has no Kimi or DeepSeek driver. Both speak Anthropic's API, so each comes
 * in as another instance of T3's Claude agent pointed at their endpoint, with
 * a folder of its own (never this computer's Claude sign-in).
 *
 * cloud: the vendor's own endpoint and a person's API key (kept by T3, marked
 *        sensitive; Foundation never stores it or sends it back).
 * local: a model server on this computer (Ollama's address by default) and a
 *        model that's been pulled there. No key, nothing leaves the computer.
 */
export const T3_PRESETS: Record<string, { name: string; cloud: { baseUrl: string; model: string }; local: { baseUrl: string; model: string } }> = {
  kimi: { name: "Kimi", cloud: { baseUrl: "https://api.moonshot.ai/anthropic", model: "kimi-k3" }, local: { baseUrl: "http://127.0.0.1:11434", model: "" } },
  deepseek: { name: "DeepSeek", cloud: { baseUrl: "https://api.deepseek.com/anthropic", model: "deepseek-v4-pro" }, local: { baseUrl: "http://127.0.0.1:11434", model: "" } },
  // No Claude here (2026-11-24): a Claude API key is Foundation's own `claude-api` agent (agentkinds.ts,
  // PUT /api/agents/claude/key), not a T3 session. A `claude-cloud` instance added before then stays in T3's
  // settings and keeps working, and is shown for what it is: a T3 session (posted.ts runsSentence).
};

export { isClaudeDriven };

const isLoopback = (url: string) => {
  try {
    const h = new URL(url).hostname.replace(/^\[|\]$/g, "");
    return h === "localhost" || h === "127.0.0.1" || h === "::1" || h.endsWith(".localhost");
  } catch {
    return false;
  }
};

export interface AddAgentInput {
  preset: string;
  where: "cloud" | "local";
  /** cloud only: the person's API key for that vendor */
  apiKey?: string;
  /** the model to run; cloud has a default, local needs one that's on this computer */
  model?: string;
  /** another address than the preset's (a region, a different local server) */
  baseUrl?: string;
}

export async function addT3Agent(input: AddAgentInput): Promise<T3Agent[]> {
  requireLocalFeature("t3", "Local T3 agents");
  const preset = T3_PRESETS[input.preset];
  if (!preset) throw new Error(`No such agent to add: ${input.preset}. Known: ${Object.keys(T3_PRESETS).join(", ")}.`);
  if (input.where !== "cloud" && input.where !== "local") throw new Error("Say where it runs: cloud or local.");
  if (input.preset === "claude" && input.where === "local") throw new Error("Claude runs in the cloud: add it with an API key, or sign in with an account.");
  const d = preset[input.where];
  const base = (input.baseUrl ?? d.baseUrl).trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) throw new Error("The address must start with http:// or https://.");
  const model = (input.model ?? d.model).trim();
  if (!model) throw new Error(input.where === "local" ? "Name the model on this computer to run (one your local server has)." : "Name the model to run.");
  const key = (input.apiKey ?? "").trim();
  if (input.where === "local") {
    if (!isLoopback(base)) throw new Error(`A local agent's address must be on this computer (localhost). ${base} isn't.`);
  } else {
    if (isLoopback(base)) throw new Error("A cloud agent's address can't be on this computer. Add it as local.");
    if (!/^https:\/\//i.test(base)) throw new Error("A cloud agent's address must be https.");
    if (!key) throw new Error(`${preset.name}'s cloud needs an API key.`);
  }
  const id = `${input.preset}-${input.where}`;
  const name = input.where === "local" ? `${preset.name} (local)` : preset.name;
  const home = join(HOME(), "claude-homes", id);
  mkdirSync(home, { recursive: true });
  const settings = obj(await rpc("server.getSettings", {}));
  const instances = { ...(obj(settings?.providerInstances) ?? {}) };
  instances[id] = {
    driver: "claudeAgent",
    displayName: name,
    enabled: true,
    environment: [
      { name: "ANTHROPIC_BASE_URL", value: base, sensitive: false },
      // local servers take any token; a cloud key is T3's to keep, marked sensitive. Anthropic's own endpoint
      // takes its key as an API key (x-api-key), the others as a bearer token
      { name: "ANTHROPIC_AUTH_TOKEN", value: input.where === "local" ? "local" : input.preset === "claude" ? "" : key, sensitive: input.where === "cloud" && input.preset !== "claude" },
      { name: "ANTHROPIC_API_KEY", value: input.preset === "claude" ? key : "", sensitive: input.preset === "claude" },
      { name: "ANTHROPIC_MODEL", value: model, sensitive: false },
    ],
    config: { homePath: home, customModels: [{ slug: model, name: `${preset.name} · ${model}` }], launchArgs: BOARD_TOOL_ARGS },
  };
  await rpc("server.updateSettings", { patch: { providerInstances: instances } });
  added.set(id, { preset: input.preset, where: input.where, baseUrl: base, model });
  withTools.add(id);
  saveAdded();
  await rpc("server.refreshProviders", { instanceId: id }).catch(() => {});
  set({ agents: status.agents.map(place) });
  return status.agents;
}

/**
 * Turn on one of T3's own agents that its settings have off (T3 ships Antigravity, Cursor, Grok and OpenCode off):
 * the Add sheet's "Turn it on" step, so signing in through T3 isn't a dead end. Its program still has to be on this
 * computer, and signed in; T3 says so after the refresh.
 */
export async function enableT3Agent(id: string): Promise<T3Agent[]> {
  requireLocalFeature("t3", "Local T3 agents");
  const a = status.agents.find((x) => x.id === id);
  if (!a) throw new Error(`T3 has no agent called ${id}.`);
  const settings = obj(await rpc("server.getSettings", {}));
  const instances = obj(settings?.providerInstances) ?? {};
  const builtIns = obj(settings?.providers);
  if (instances[id] || !builtIns) {
    // an instance of its own, or (0.1) a built-in agent, whose settings are the instance named after its driver
    await rpc("server.updateSettings", { patch: { providerInstances: { ...instances, [id]: { driver: a.driver, ...(obj(instances[id]) ?? {}), enabled: true } } } });
  } else {
    // 0.0.44 keeps the built-in agents' settings apart
    await rpc("server.updateSettings", { patch: { providers: { ...builtIns, [id]: { ...(obj(builtIns[id]) ?? {}), enabled: true } } } });
  }
  await rpc("server.refreshProviders", { instanceId: id }).catch(() => {});
  set({ agents: status.agents.map((x) => (x.id === id ? { ...x, enabled: true, state: x.installed ? x.state : "missing" } : x)) });
  return status.agents;
}

export async function removeT3Agent(id: string): Promise<T3Agent[]> {
  requireLocalFeature("t3", "Local T3 agents");
  if (!added.has(id)) throw new Error("Only agents added from Foundation can be removed here.");
  const settings = obj(await rpc("server.getSettings", {}));
  const instances = { ...(obj(settings?.providerInstances) ?? {}) };
  delete instances[id];
  await rpc("server.updateSettings", { patch: { providerInstances: instances } });
  added.delete(id);
  saveAdded();
  set({ agents: status.agents.filter((a) => a.id !== id) });
  return status.agents;
}

/**
 * An address that is exactly a loopback origin: http(s), localhost / 127.0.0.1 / [::1], an explicit port,
 * and nothing else (no user, path, query or fragment). The origin, or null.
 */
export function loopbackOrigin(base: string): string | null {
  let u: URL;
  try {
    u = new URL(base.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (!["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) return null;
  if (!u.port || u.username || u.password || u.search || u.hash || (u.pathname !== "/" && u.pathname !== "")) return null;
  // what was written is the origin itself (a trailing slash at most): nothing the parser tidied away
  const raw = base.trim().replace(/\/$/, "");
  return raw.toLowerCase() === u.origin.toLowerCase() ? u.origin : null;
}

/** model servers on this computer that a local agent could use (Ollama's address; asked when the form opens) */
export async function localModels(base = T3_PRESETS.kimi.local.baseUrl): Promise<{ baseUrl: string; up: boolean; models: string[] }> {
  requireLocalFeature("t3", "Local T3 agents");
  const origin = loopbackOrigin(base);
  if (!origin) throw new Error("Only a model server on this computer can be asked: an address like http://127.0.0.1:11434 (http or https, localhost, 127.0.0.1 or [::1], a port, and nothing after it).");
  try {
    // the list is asked of that origin's /api/tags and nowhere else (a redirect isn't followed)
    const r = await fetch(`${origin}/api/tags`, { signal: AbortSignal.timeout(1500), redirect: "manual" });
    const j = (await r.json()) as { models?: Array<{ name?: string }> };
    return { baseUrl: base, up: r.ok, models: (j.models ?? []).map((m) => m.name ?? "").filter(Boolean) };
  } catch {
    return { baseUrl: base, up: false, models: [] };
  }
}

// ---------- the board's tools, for agents T3 runs ----------

/** the file an ask's folder holds: Foundation's tool server, bound to that ask's agent, person and board (t3threads.ts) */
export const BOARD_TOOLS_FILE = ".foundation-mcp.json";
/**
 * What a Claude-driven agent is launched with so a thread can reach the
 * board: the tool file in the folder it works in (a relative path: each ask
 * has its own folder, so each thread gets its own pass), the board's tools
 * allowed without an approval each (everything else a supervised thread does
 * still waits for a person), and no other tool servers: this computer's own
 * Claude connectors (mail, docs, trackers) stay out of a board agent's reach.
 */
export const BOARD_TOOL_ARGS = `--mcp-config ${BOARD_TOOLS_FILE} --allowedTools mcp__foundation --strict-mcp-config`;

const isClaudeDriven = (a: { driver: string }) => a.driver === "claudeAgent";
/** agents whose launch line carries the board's tools (asked of T3 at start and after adding one) */
const withTools = new Set<string>();
/** the desktop app's own T3 (t3here-cli.ts) stands beside no server: its agents have no board to reach */
let boardTools = true;
export function withoutBoardTools() {
  boardTools = false;
}

/**
 * Put the board's tools on every Claude-driven agent's launch line. A launch
 * line a person wrote in T3 is theirs: it's left as it is, and that agent
 * works in its folder without the board. With no board to reach, Foundation's
 * own line is taken off again: it names a file only an ask's folder has, and
 * Claude won't start in a folder without it. The next server puts it back.
 */
async function ensureBoardTools() {
  const settings = obj(await rpc("server.getSettings", {}, 5000));
  // T3 0.1's preview tunnel (`/api/preview/tunnel`: raw TCP from a signed-in client to any port on this
  // computer) is on unless told otherwise. Nothing of Foundation's uses it, so Foundation's T3 keeps it off.
  if (settings?.enablePreviewTunnel === true) await rpc("server.updateSettings", { patch: { enablePreviewTunnel: false } }).catch(() => {});
  withTools.clear();
  const instances = { ...(obj(settings?.providerInstances) ?? {}) } as Record<string, Record<string, unknown>>;
  // the built-in Claude agent's settings: 0.0.44 keeps them apart (`providers.claudeAgent`); in 0.1 they are the
  // instance named after its driver, which isn't there until something is set on it
  const apart = obj(settings?.providers);
  if (apart) {
    const args = str(obj(apart.claudeAgent)?.launchArgs) ?? "";
    if (!boardTools) {
      if (args === BOARD_TOOL_ARGS) await rpc("server.updateSettings", { patch: { providers: { claudeAgent: { launchArgs: "" } } } });
    } else if (!args) await rpc("server.updateSettings", { patch: { providers: { claudeAgent: { launchArgs: BOARD_TOOL_ARGS } } } });
    if (boardTools && (!args || args === BOARD_TOOL_ARGS)) withTools.add("claudeAgent");
  } else instances.claudeAgent ??= { driver: "claudeAgent" };
  let changed = false;
  for (const [id, inst] of Object.entries(instances)) {
    if (inst?.driver !== "claudeAgent" || !(added.has(id) || (!apart && id === "claudeAgent"))) continue;
    const cfg = obj(inst.config) ?? {};
    const has = str(cfg.launchArgs) ?? "";
    if (!boardTools) {
      if (has !== BOARD_TOOL_ARGS) continue;
      instances[id] = { ...inst, config: { ...cfg, launchArgs: "" } };
      changed = true;
      continue;
    }
    if (!has) {
      instances[id] = { ...inst, config: { ...cfg, launchArgs: BOARD_TOOL_ARGS } };
      changed = true;
    }
    if (!has || has === BOARD_TOOL_ARGS) withTools.add(id);
  }
  if (changed) await rpc("server.updateSettings", { patch: { providerInstances: instances } });
  set({ agents: status.agents.map(place) });
}

// Foundation going away takes its T3 with it
process.once("exit", () => {
  if (child?.pid) {
    try {
      if (process.platform === "win32") spawnChild("taskkill", ["/pid", String(child.pid), "/T", "/F"], childOptions<SpawnOptions>({ extras: [] }, { windowsHide: true, detached: true, stdio: "ignore" })).unref();
      else child.kill();
    } catch { /* already gone */ }
  }
});
