/**
 * Reads the coding sessions kept on this computer (protocol codesessions.ts), each tool from its own records:
 *
 *  - **Claude Code**: `~/.claude/projects/<folder>/<session>.jsonl` (the CLI's and the desktop app's) and the desktop
 *    app's records, which hold the title a person sees and whether they archived it;
 *  - **Codex**: `~/.codex/state_*.sqlite`, the threads a person started (not `codex exec` runs, not subagents);
 *  - **Antigravity**: `~/.gemini/antigravity*` conversation_summaries.db;
 *  - **Devin** (its desktop app): `cli/sessions.db`;
 *  - **T3**: the thread stores of T3 Code and Vision Code (`userdata/state.sqlite`), not Foundation's own T3's, whose
 *    threads the menu lists by themselves.
 *
 * Read-only, and defensive: these are other programs' files, not APIs, so a missing or changed one is a note, never a
 * crash. Of a transcript only its first and last 64 KB are looked at, for its folder, branch and title. Nothing is
 * sent anywhere, no program is run, and temporary folders are left out. It imports nothing but Node, the protocol and plain functions:
 * the desktop app runs it by itself (codesessions-cli.ts), whichever server that app is signed in to.
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { open, readdir, readFile, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { scrub } from "./secretwords.ts";
import { t3HomeCandidates } from "./t3paths.ts";
import type { CodeSession, CodeSessions, CodeSource, CodeTool } from "../../../packages/protocol/src/codesessions.ts";

export interface CodeHomes {
  claude: string;
  claudeApp: string;
  codex: string;
  gemini: string;
  devin: string;
  t3: string[];
  /** folders whose sessions are never listed */
  skip: string[];
}
export function codeHomes(env = process.env, home = homedir(), platform = process.platform): CodeHomes {
  const apps = platform === "win32" ? env.APPDATA || join(home, "AppData", "Roaming") : platform === "darwin" ? join(home, "Library", "Application Support") : env.XDG_CONFIG_HOME || join(home, ".config");
  return {
    claude: env.FOUNDATION_CLAUDE_HOME || env.CLAUDE_CONFIG_DIR || join(home, ".claude"),
    claudeApp: join(apps, "Claude", "claude-code-sessions"),
    codex: env.CODEX_HOME || join(home, ".codex"),
    gemini: join(home, ".gemini"),
    devin: join(apps, "Devin", "cli"),
    t3: [...new Set([...t3HomeCandidates({ platform, arch: process.arch, env, home }), join(home, ".t3")])],
    skip: [tmpdir()],
  };
}

const DAY = 86_400_000;
const WORKING_MS = 120_000;
const PIECE = 64 * 1024;
const short = (s: string, n = 90) => {
  const t = scrub(s.replace(/\s+/g, " ").trim());
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const slash = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "");
const under = (p: string, folder: string) => {
  const [a, b] = [slash(p).toLowerCase(), slash(folder).toLowerCase()];
  return a === b || a.startsWith(`${b}/`);
};

const roots = new Map<string, { root: string; worktree?: string }>();
/** the repository a folder belongs to, read from its `.git` (a worktree's is a file that names its repository) */
export function repoOf(cwd: string): { root: string; worktree?: string } {
  const known = roots.get(cwd);
  if (known) return known;
  let found: { root: string; worktree?: string } = { root: cwd };
  const m = /^(.*?)[\\/]\.claude[\\/]worktrees[\\/]([^\\/]+)/.exec(cwd);
  if (m) found = { root: m[1], worktree: m[2] };
  else
    for (let p = cwd; ; ) {
      const g = join(p, ".git");
      if (existsSync(g)) {
        found = { root: p };
        try {
          const to = statSync(g).isFile() ? /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/m.exec(readFileSync(g, "utf8"))?.[1] : undefined;
          if (to) found = { root: resolve(p, to), worktree: basename(p) };
        } catch { /* unreadable: the folder itself */ }
        break;
      }
      const up = dirname(p);
      if (up === p) break;
      p = up;
    }
  roots.set(cwd, found);
  return found;
}

function placed(cwd: string): Pick<CodeSession, "project" | "root" | "folder" | "worktree"> {
  if (!cwd) return { project: "", root: "" };
  const { root, worktree } = repoOf(cwd);
  return { project: basename(root) || root, root, ...(slash(root).toLowerCase() !== slash(cwd).toLowerCase() ? { folder: cwd } : {}), ...(worktree ? { worktree } : {}) };
}

// ---------- Claude Code ----------

interface Said {
  cwd?: string;
  branch?: string;
  entry?: string;
  title?: string;
  /** the title is one a person gave it: a later one of the tool's doesn't take its place */
  own?: boolean;
  first?: string;
}
/** what a transcript's lines say of the session itself */
export function readClaude(text: string, said: Said = {}): Said {
  let named: string | undefined;
  for (const line of text.split("\n")) {
    if (line[0] !== "{") continue;
    let j: Record<string, unknown>;
    try {
      j = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (j.isSidechain === true) continue;
    if (typeof j.cwd === "string" && !said.cwd) said.cwd = j.cwd;
    if (typeof j.gitBranch === "string" && j.gitBranch && j.gitBranch !== "HEAD") said.branch = j.gitBranch;
    if (typeof j.entrypoint === "string") said.entry = j.entrypoint;
    if (j.type === "custom-title" && typeof j.customTitle === "string") (said.title = short(j.customTitle)), (said.own = true);
    else if (j.type === "ai-title" && typeof j.aiTitle === "string") named = short(j.aiTitle);
    else if (j.type === "agent-name" && typeof j.agentName === "string") named = short(j.agentName);
    else if (j.type === "summary" && typeof j.summary === "string") named ??= short(j.summary);
    else if (j.type === "user" && !said.first && j.isMeta !== true) {
      const c = (j.message as { content?: unknown } | undefined)?.content;
      const t = typeof c === "string" ? c : Array.isArray(c) ? (c.find((x) => x?.type === "text" && typeof x.text === "string" && !x.text.startsWith("<")) as { text?: string } | undefined)?.text : undefined;
      if (t && !t.startsWith("<")) said.first = short(t.replace(/<system-reminder>[\s\S]*?(<\/system-reminder>|$)/g, ""));
    }
  }
  if (!said.own && named) said.title = named;
  return said;
}

/** a few at a time: hundreds of small files, without holding them all open */
async function each<T>(list: T[], work: (x: T) => Promise<void>, wide = 12) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(wide, list.length) }, async () => {
    while (next < list.length) await work(list[next++]);
  }));
}

const heads = new Map<string, { size: number; said: Said }>();
/** `known`: the app's record already says its folder and title, so only the last lines are wanted (the branch) */
async function transcript(file: string, size: number, known: boolean): Promise<Said> {
  const was = heads.get(file);
  if (was?.size === size) return was.said;
  const fh = await open(file, "r");
  try {
    const piece = async (from: number, n: number) => {
      const b = Buffer.alloc(n);
      const { bytesRead } = await fh.read(b, 0, n, from);
      return b.toString("utf8", 0, bytesRead);
    };
    // the head is read once; as a session grows only its last lines can say something new
    const said: Said = known && size > PIECE ? {} : was?.said.cwd && size > PIECE && was.size > PIECE ? { ...was.said } : readClaude(await piece(0, Math.min(size, PIECE)));
    if (size > PIECE) readClaude(await piece(size - PIECE, PIECE), said);
    heads.set(file, { size, said });
    return said;
  } finally {
    await fh.close();
  }
}

interface AppRecord {
  id: string;
  cli: string;
  title: string;
  cwd: string;
  at: number;
  archived: boolean;
  branch?: string;
}
const records = new Map<string, { mtime: number; r: AppRecord | null }>();
/** the desktop app's records, every one (an old one can say a session was put away), by the transcript each one stands for */
async function appRecords(dir: string): Promise<Map<string, AppRecord>> {
  const out = new Map<string, AppRecord>();
  const files = existsSync(dir) ? (await readdir(dir, { recursive: true })).filter((f) => /(^|[\\/])local_[^\\/]*\.json$/.test(f)) : [];
  await each(files, async (f) => {
    const path = join(dir, f);
    try {
      const mtime = (await stat(path)).mtimeMs;
      let had = records.get(path);
      if (had?.mtime !== mtime) {
        const j = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
        const s = (k: string) => (typeof j[k] === "string" ? (j[k] as string) : "");
        const r = s("sessionId") && s("cliSessionId") ? { id: s("sessionId"), cli: s("cliSessionId"), title: short(s("title")), cwd: s("cwd") || s("originCwd"), at: Number(j.lastActivityAt) || 0, archived: j.isArchived === true, ...(s("branch") ? { branch: s("branch") } : {}) } : null;
        records.set(path, (had = { mtime, r }));
      }
      const was = had.r && out.get(had.r.cli);
      if (had.r && (!was || was.at < had.r.at)) out.set(had.r.cli, had.r);
    } catch { /* being written, or changed: the transcript still lists it */ }
  });
  return out;
}

async function claude(h: CodeHomes, since: number, now: number): Promise<CodeSession[] | null> {
  const dir = join(h.claude, "projects");
  if (!existsSync(dir)) return null;
  const app = await appRecords(h.claudeApp);
  const out: CodeSession[] = [];
  await each(
    (await readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory()),
    async (d) => {
      for (const f of await readdir(join(dir, d.name)).catch(() => [] as string[])) {
        if (!f.endsWith(".jsonl")) continue;
        const file = join(dir, d.name, f);
        const id = f.slice(0, -6);
        const st = await stat(file).catch(() => null);
        const r = app.get(id);
        if (!st?.size || st.mtimeMs < since || r?.archived) continue;
        const said = await transcript(file, st.size, !!r?.title && !!r.cwd).catch(() => ({}) as Said);
        // a run another program started (the SDK, a script) is not a session anyone sat at
        if (!r && (!said.cwd || said.entry?.startsWith("sdk"))) continue;
        const title = r?.title || said.title || said.first;
        if (!title) continue;
        const branch = said.branch ?? r?.branch;
        out.push({ tool: "claude", id, title, ...placed(r?.cwd || said.cwd || ""), ...(branch ? { branch } : {}), ...(r ? { desktop: r.id } : {}), working: now - st.mtimeMs < WORKING_MS, at: Math.round(st.mtimeMs) });
      }
    },
  );
  return out;
}

// ---------- the tools that keep a database ----------

function rows<T>(file: string, sql: string, ...args: (string | number)[]): T[] {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare(sql).all(...args) as T[];
  } finally {
    db.close();
  }
}

async function codex(h: CodeHomes, since: number, now: number): Promise<CodeSession[] | null> {
  const files = existsSync(h.codex) ? (await readdir(h.codex)).filter((f) => /^state_\d+\.sqlite$/.test(f)).sort((a, b) => parseInt(b.slice(6), 10) - parseInt(a.slice(6), 10)) : [];
  if (!files[0]) return null;
  const got = rows<{ id: string; title: string | null; cwd: string | null; branch: string | null; at: number; file: string | null }>(
    join(h.codex, files[0]),
    `select id, title, cwd, git_branch as branch, updated_at_ms as at, rollout_path as file from threads
      where archived = 0 and source <> 'exec' and source not like '{%' and (thread_source is null or thread_source = 'user') and updated_at_ms >= ?
      order by updated_at_ms desc limit 200`,
    since,
  );
  // the names Codex shows: a line each time one is named, the last one standing
  const names = new Map<string, string>();
  for (const line of (await readFile(join(h.codex, "session_index.jsonl"), "utf8").catch(() => "")).split("\n")) {
    try {
      const n = JSON.parse(line) as { id?: unknown; thread_name?: unknown };
      if (typeof n.id === "string" && typeof n.thread_name === "string" && n.thread_name.trim()) names.set(n.id, n.thread_name);
    } catch {
      // a blank or half-written line names nothing
    }
  }
  return Promise.all(
    got.map(async (r) => {
      const wrote = r.file ? await stat(r.file).then((s) => s.mtimeMs, () => 0) : 0;
      return { tool: "codex" as const, id: r.id, title: short(names.get(r.id) || r.title || "Untitled"), ...placed((r.cwd ?? "").replace(/^\\\\\?\\/, "")), ...(r.branch ? { branch: r.branch } : {}), working: now - wrote < WORKING_MS, at: r.at };
    }),
  );
}

/** `file:///c%3A/Dev/x` as a folder */
function folderOf(uris: string | null): string {
  try {
    const first = (JSON.parse(uris || "[]") as unknown[])[0];
    return typeof first === "string" && first.startsWith("file:") ? fileURLToPath(first).replace(/^[a-z]:/, (d) => d.toUpperCase()).replace(/(?<=.)[\\/]+$/, "") : "";
  } catch {
    return "";
  }
}
async function antigravity(h: CodeHomes, since: number, now: number): Promise<CodeSession[] | null> {
  const files = ["antigravity", "antigravity-ide"].map((d) => join(h.gemini, d, "conversation_summaries.db")).filter((f) => existsSync(f));
  if (!files.length) return null;
  const out = new Map<string, CodeSession>();
  for (const f of files) {
    for (const r of rows<{ id: string; title: string | null; at: string; uris: string | null; status: string | null }>(
      f,
      `select conversation_id as id, title, last_modified_time as at, workspace_uris as uris, status from conversation_summaries
        where coalesce(killed, 0) = 0 and coalesce(parent_conversation_id, '') = '' order by last_modified_time desc limit 200`,
    )) {
      // "2026-12-18 22:24:12.167494+00:00": the fraction is as long as it likes
      const at = Date.parse(r.at.replace(" ", "T").replace(/(\.\d{3})\d*/, "$1")) || 0;
      if (at < since || !r.title || (out.get(r.id)?.at ?? 0) >= at) continue;
      out.set(r.id, { tool: "antigravity", id: r.id, title: short(r.title), ...placed(folderOf(r.uris)), // (it can go on saying "running" for hours after it stopped, so it must also have moved lately)
        working: r.status === "CASCADE_RUN_STATUS_RUNNING" && now - at < 5 * WORKING_MS, at });
    }
  }
  return [...out.values()];
}

async function devin(h: CodeHomes, since: number, now: number): Promise<CodeSession[] | null> {
  const f = join(h.devin, "sessions.db");
  if (!existsSync(f)) return null;
  return rows<{ id: string; title: string | null; cwd: string | null; at: number }>(
    f,
    "select id, title, working_directory as cwd, last_activity_at * 1000 as at from sessions where coalesce(hidden, 0) = 0 and last_activity_at * 1000 >= ? order by last_activity_at desc limit 200",
    since,
  ).map((r) => ({ tool: "devin", id: r.id, title: short(r.title || r.id), ...placed(r.cwd ?? ""), working: now - r.at < WORKING_MS, at: r.at }));
}

async function t3(h: CodeHomes, since: number): Promise<CodeSession[] | null> {
  const files = h.t3.map((d) => join(d, "userdata", "state.sqlite")).filter((f) => existsSync(f));
  if (!files.length) return null;
  const out = new Map<string, CodeSession>();
  for (const f of files) {
    for (const r of rows<{ id: string; title: string; branch: string | null; worktree: string | null; folder: string | null; at: string; pending: number; status: string | null }>(
      f,
      `select t.thread_id as id, t.title, t.branch, t.worktree_path as worktree, p.workspace_root as folder, t.updated_at as at,
              t.pending_approval_count + t.pending_user_input_count as pending, s.status
         from projection_threads t join projection_projects p on p.project_id = t.project_id
         left join projection_thread_sessions s on s.thread_id = t.thread_id
        where t.deleted_at is null and t.archived_at is null order by t.updated_at desc limit 200`,
    )) {
      const at = Date.parse(r.at) || 0;
      if (at < since) continue;
      out.set(r.id, { tool: "t3", id: r.id, title: short(r.title), ...placed(r.worktree || r.folder || ""), ...(r.branch ? { branch: r.branch } : {}), working: r.status === "running" || r.status === "starting", ...(r.pending > 0 ? { waiting: true } : {}), at });
    }
  }
  return [...out.values()];
}

/** every tool's sessions of the last `days`, newest first */
export async function readCodeSessions(h: CodeHomes = codeHomes(), days = 30, now = Date.now()): Promise<CodeSessions> {
  const since = now - days * DAY;
  const read: Record<CodeTool, () => Promise<CodeSession[] | null>> = { claude: () => claude(h, since, now), codex: () => codex(h, since, now), antigravity: () => antigravity(h, since, now), devin: () => devin(h, since, now), t3: () => t3(h, since) };
  const sources: CodeSource[] = [];
  const sessions: CodeSession[] = [];
  for (const tool of Object.keys(read) as CodeTool[]) {
    try {
      const got = await read[tool]();
      sources.push({ tool, found: !!got });
      sessions.push(...(got ?? []).filter((s) => !h.skip.some((d) => under(s.folder ?? s.root, d))));
    } catch (e) {
      sources.push({ tool, found: true, note: `Its records couldn't be read (their format may have changed): ${short((e as Error).message, 140)}` });
    }
  }
  return { at: now, sessions: sessions.sort((a, b) => b.at - a.at), sources };
}
