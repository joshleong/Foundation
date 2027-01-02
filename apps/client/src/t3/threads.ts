/**
 * T3's threads as Foundation lists them (2026-12-07, Josh: "the collapsing of older sessions, the context menu to
 * archive older threads or start new ones, the nesting of threads, the information density, whether it's remote or
 * cloud, the status and the git merge status"). Pure: what the server says of each thread (apps/server/src/t3host.ts
 * T3Work) in, the list's shape out. `T3Threads.tsx` draws it; `#/design` draws it from fixtures.
 *
 *  - Nesting: a fork or a subagent sits under the thread it came from (T3's lineage). One whose parent isn't listed
 *    (archived, or another T3's) stands on its own.
 *  - Folding: pinned threads first; then the recent ones; the older ones (settled in T3, or at rest and untouched for
 *    a day) folded under one line. A thread that is working, waiting or failed is never folded, and neither is a
 *    parent with one of those under it.
 *  - Tone: the Today panel's colour coding (today.css `data-tone`): an agent at work is violet, one waiting on a
 *    person is warn, one that failed is bad, one at rest has none.
 *  - Marks: where it runs (this computer; its model on this computer or in the cloud), its branch or worktree, and
 *    its pull request as a merge mark (open, draft, merged, closed; conflicting, checks failing or pending).
 */

import type { CodeSession } from "@foundation/protocol";

/** apps/server/src/t3host.ts T3PullRequest */
export interface T3PullRequest {
  number: number;
  url: string;
  state?: "open" | "merged" | "closed";
  draft?: boolean;
  checks?: "passing" | "failing" | "pending";
  mergeable?: "mergeable" | "conflicting" | "unknown";
}

/** apps/server/src/t3host.ts T3Work: a thread in Foundation's T3 */
export interface T3Work {
  id: string;
  title: string;
  project: string;
  agent: string;
  model: string;
  state: "working" | "waiting" | "idle" | "error";
  updatedAt: string;
  waitingFor?: "approval" | "input";
  error?: string;
  folder?: string;
  branch?: string;
  worktree?: string;
  createdAt?: string;
  parent?: { id: string; as: "fork" | "subagent" };
  pr?: T3PullRequest;
  pinned?: boolean;
  settled?: boolean;
}

export interface ThreadNode {
  work: T3Work;
  /** forks and subagents, oldest first */
  children: ThreadNode[];
  /** it, or one under it, is working, waiting or failed */
  live: boolean;
}

export interface ThreadList {
  pinned: ThreadNode[];
  recent: ThreadNode[];
  /** folded under one line until opened */
  older: ThreadNode[];
}

/** a thread at rest and untouched this long is an older one */
export const OLDER_AFTER_MS = 24 * 3600_000;

const t = (iso: string | undefined) => Date.parse(iso ?? "") || 0;
const isLive = (w: T3Work) => w.state !== "idle";

export function threadList(work: readonly T3Work[], now = Date.now(), olderAfter = OLDER_AFTER_MS): ThreadList {
  const byId = new Map(work.map((w) => [w.id, w]));
  const kids = new Map<string, T3Work[]>();
  const roots: T3Work[] = [];
  for (const w of work) {
    // a parent that isn't listed, or a loop (a thread under its own child), makes it a root
    const p = w.parent && byId.has(w.parent.id) && !descends(byId, w.parent.id, w.id) ? w.parent.id : null;
    if (p) kids.set(p, [...(kids.get(p) ?? []), w]);
    else roots.push(w);
  }
  const node = (w: T3Work): ThreadNode => {
    const children = (kids.get(w.id) ?? []).sort((a, b) => t(a.createdAt ?? a.updatedAt) - t(b.createdAt ?? b.updatedAt)).map(node);
    return { work: w, children, live: isLive(w) || children.some((c) => c.live) };
  };
  const latest = (n: ThreadNode): number => Math.max(t(n.work.updatedAt), ...n.children.map(latest));
  const nodes = roots.map(node).sort((a, b) => latest(b) - latest(a));
  const out: ThreadList = { pinned: [], recent: [], older: [] };
  for (const n of nodes) {
    if (n.work.pinned) out.pinned.push(n);
    else if (!n.live && (n.work.settled || now - latest(n) > olderAfter)) out.older.push(n);
    else out.recent.push(n);
  }
  return out;
}

/** `id` is `ancestor` or sits under it, following parents */
function descends(byId: Map<string, T3Work>, id: string, ancestor: string): boolean {
  const seen = new Set<string>();
  for (let at: string | undefined = id; at && !seen.has(at); at = byId.get(at)?.parent?.id) {
    if (at === ancestor) return true;
    seen.add(at);
  }
  return false;
}

/** every thread in these nodes and under them: what "Archive older threads" archives */
export function threadIds(nodes: readonly ThreadNode[]): string[] {
  return nodes.flatMap((n) => [n.work.id, ...threadIds(n.children)]);
}

/** the Today panel's tone for a thread's state (today.css `data-tone`) */
export type ThreadTone = "agent" | "warn" | "bad" | undefined;
export function toneOf(w: Pick<T3Work, "state">): ThreadTone {
  return w.state === "working" ? "agent" : w.state === "waiting" ? "warn" : w.state === "error" ? "bad" : undefined;
}

/** how a thread stands, in a few words */
export function stateWords(w: Pick<T3Work, "state" | "waitingFor">): string {
  if (w.state === "waiting") return w.waitingFor === "input" ? "waiting for your answer" : "waiting for your approval";
  return w.state === "working" ? "working" : w.state === "error" ? "hit a problem" : "at rest";
}

/** a pull request's merge mark: its kind draws the glyph, its issue a small sign beside it */
export interface PrMark {
  kind: "open" | "draft" | "merged" | "closed" | "linked";
  issue?: "conflicting" | "failing" | "pending";
  words: string;
}
export function prMark(pr: T3PullRequest): PrMark {
  const kind: PrMark["kind"] = pr.state === "merged" ? "merged" : pr.state === "closed" ? "closed" : pr.state === "open" ? (pr.draft ? "draft" : "open") : "linked";
  const issue: PrMark["issue"] = kind !== "open" && kind !== "draft" ? undefined : pr.mergeable === "conflicting" ? "conflicting" : pr.checks === "failing" ? "failing" : pr.checks === "pending" ? "pending" : undefined;
  const said = { open: "open", draft: "a draft", merged: "merged", closed: "closed without merging", linked: "linked" }[kind];
  const why = issue === "conflicting" ? ", conflicts with its base" : issue === "failing" ? ", checks failing" : issue === "pending" ? ", checks running" : kind === "open" && pr.checks === "passing" ? ", checks passing" : "";
  return { kind, ...(issue ? { issue } : {}), words: `Pull request #${pr.number}, ${said}${why}` };
}

/** where a thread runs: always this computer (Foundation's T3 answers on loopback only); its model here or in the cloud */
export interface WhereMark {
  model: "cloud" | "local";
  words: string;
}
export function whereMark(agent: { name: string; where: "cloud" | "local" } | undefined, computer?: string): WhereMark {
  const here = computer ? `on ${computer}` : "on this computer";
  const model = agent?.where ?? "cloud";
  return { model, words: model === "local" ? `Runs ${here}, and so does its model` : `Runs ${here}; ${agent?.name ?? "its agent"}'s model answers from the cloud` };
}

/** a short age: "now", "4m", "3h", "2d", "5w" */
export function shortAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - t(iso)) / 1000);
  if (!t(iso)) return "";
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 14) return `${Math.floor(s / 86400)}d`;
  return `${Math.floor(s / (86400 * 7))}w`;
}

const MONTH = 30 * 86_400_000;
/** an ask from a grid has a folder of its own (server t3threads.ts): what it works on is Foundation */
const ASKED = /[\\/]t3-work[\\/]/;
/** the threads as this computer's sessions are listed (protocol codesessions.ts), the last month's: for a town of them (city/sessions.ts) */
export function threadSessions(work: readonly T3Work[], now: number): CodeSession[] {
  return work.flatMap((w): CodeSession[] => {
    const at = Date.parse(w.updatedAt) || 0;
    const busy = w.state === "working" || w.state === "waiting";
    if (!busy && now - at > MONTH) return [];
    const root = (w.folder ?? "").replace(/[\\/]+$/, "");
    const project = ASKED.test(`${root}/`) ? "Foundation" : root.split(/[\\/]/).pop() || w.project;
    const tree = w.worktree?.replace(/[\\/]+$/, "");
    return [{ tool: "t3", id: w.id, title: w.title, project, root, ...(tree && tree !== root ? { folder: tree, worktree: tree.split(/[\\/]/).pop() } : {}), ...(w.branch ? { branch: w.branch } : {}), working: w.state === "working", ...(w.state === "waiting" ? { waiting: true } : {}), at, own: true }];
  });
}
