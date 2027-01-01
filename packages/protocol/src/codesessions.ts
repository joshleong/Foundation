/**
 * Coding sessions on this computer (2026-12-24, Josh: "I do so much coding still in Claude Code, I'd like to move some
 * of those sessions over to this panel as well, to keep track … Codex, Claude, Antigravity and Devin"): what the side
 * menu's Sessions lists, from the records each tool keeps on this computer. Read, never written. A row holds what the
 * list shows and nothing of what was said beyond the session's own title.
 */

export const CODE_TOOLS = ["claude", "codex", "antigravity", "devin", "t3"] as const;
export type CodeTool = (typeof CODE_TOOLS)[number];
export const CODE_TOOL_NAME: Record<CodeTool, string> = { claude: "Claude Code", codex: "Codex", antigravity: "Antigravity", devin: "Devin", t3: "T3" };

export interface CodeSession {
  tool: CodeTool;
  /** the tool's own id for it */
  id: string;
  title: string;
  /** the repository it works in (a worktree folds into its repository), or its folder; "" when it names none */
  project: string;
  /** that repository's folder, and the session's own folder when it isn't the same */
  root: string;
  folder?: string;
  worktree?: string;
  branch?: string;
  /** the Claude desktop app's id for it, when it is one of its sessions */
  desktop?: string;
  /** written to in the last two minutes, or the tool says it is running */
  working: boolean;
  /** it is waiting for a person (T3 says so; the others don't) */
  waiting?: boolean;
  /** last activity, ms */
  at: number;
  /** a thread of Foundation's own T3: it opens in T3's page here (never in what a reader of records returns) */
  own?: true;
}

export interface CodeSource {
  tool: CodeTool;
  /** records were found on this computer */
  found: boolean;
  /** why they couldn't be read, in words */
  note?: string;
}

export interface CodeSessions {
  at: number;
  sessions: CodeSession[];
  sources: CodeSource[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The link that opens a session in its own app. Claude and Codex have one for a session. Devin's opens the session's
 * folder, once a person says Yes to Devin's own question. Antigravity (tried on 2.43) only comes forward and stays on
 * what it had open: a bare `antigravity://` would leave that for its first page. T3's brings its app forward. Those
 * three say `exact: false`. Null when there is nothing to open. Built here from checked parts, never taken from a record.
 */
export function codeSessionLink(s: Pick<CodeSession, "tool" | "id" | "desktop" | "folder" | "root">): { url: string; exact: boolean } | null {
  if (s.tool === "claude") {
    if (s.desktop && /^local_[\w-]{1,80}$/.test(s.desktop)) return { url: `claude://code/continue?session=${s.desktop}`, exact: true };
    return UUID.test(s.id) ? { url: `claude://resume?session=${s.id}`, exact: true } : null;
  }
  if (s.tool === "codex") return UUID.test(s.id) ? { url: `codex://threads/${s.id}`, exact: true } : null;
  if (s.tool === "t3") return { url: "t3code://", exact: false };
  const folder = (s.folder || s.root).replace(/\\/g, "/").replace(/^\/+/, "");
  return folder ? { url: `${s.tool}://file/${folder.split("/").map((p, i) => (i === 0 && /^[A-Za-z]:$/.test(p) ? p : encodeURIComponent(p))).join("/")}`, exact: false } : null;
}

/** what to type to carry a session on in a terminal, in its folder; null when the tool has no such command */
export function codeSessionCommand(s: Pick<CodeSession, "tool" | "id">): string | null {
  if (!UUID.test(s.id)) return null;
  return s.tool === "claude" ? `claude --resume ${s.id}` : s.tool === "codex" ? `codex resume ${s.id}` : null;
}

export interface CodeProject {
  key: string;
  name: string;
  root: string;
  sessions: CodeSession[];
  working: number;
  at: number;
}
/** the links the desktop app may open: exactly what `codeSessionLink` makes (src-tauri/src/code_sessions.rs holds the same rule) */
export const CODE_LINK = /^(claude:\/\/(code\/continue\?session=local_[\w-]{1,80}|resume\?session=[0-9a-fA-F-]{36})|codex:\/\/threads\/[0-9a-fA-F-]{36}|t3code:\/\/|(antigravity|devin):\/\/file\/[\w%\/:.~!'()*-]{1,1500})$/;

/** by repository, the most recently worked in first; sessions newest first */
export function byProject(sessions: CodeSession[]): CodeProject[] {
  const out = new Map<string, CodeProject>();
  for (const s of [...sessions].sort((a, b) => b.at - a.at)) {
    const key = s.root.replace(/\\/g, "/").toLowerCase() || "-";
    let p = out.get(key);
    if (!p) out.set(key, (p = { key, name: s.project || "No folder", root: s.root, sessions: [], working: 0, at: s.at }));
    p.sessions.push(s);
    if (s.working) p.working++;
  }
  return [...out.values()];
}
