/**
 * Reads what was said in one coding session on this computer (protocol codetranscript.ts), from the same records as the
 * list of them (codesessions.ts) and under the same rules: other programs' files, opened read-only, nothing run,
 * nothing sent anywhere, nothing kept. Only a session that list shows can be read, so a name in a request is looked up
 * and never made into a path. What looks like a secret is taken out of the words before they leave here.
 *
 * A transcript can be hundreds of megabytes, so it is read from its end, a page at a time.
 */
import { existsSync } from "node:fs";
import { open, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { zstdDecompress } from "node:zlib";
import { planAfter, type CodeItem, type CodeStep, type CodeTranscript } from "../../../packages/protocol/src/codetranscript.ts";
import type { CodeSession } from "../../../packages/protocol/src/codesessions.ts";
import { codeHomes, type CodeHomes } from "./codesessions.ts";
import { scrub } from "./secretwords.ts";

/** a page: this many things said or done, unless this much of the file has gone by first */
const PAGE = 90;
const PIECE = 2 * 1024 * 1024;
const MOST = 24 * 1024 * 1024;
const LONGEST = 8000;
const UNPACKED = 512 * 1024 * 1024;

type Page = Omit<CodeTranscript, "session">;
type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const when = (v: unknown) => (typeof v === "string" ? Date.parse(v) || 0 : 0);
const words = (s: string) => {
  const t = scrub(s.trim());
  return t.length > LONGEST ? `${t.slice(0, LONGEST)}…` : t;
};
/** what a person typed, without what their tool put round it */
const typed = (s: string) => {
  const t = s.replace(/<system-reminder>[\s\S]*?(<\/system-reminder>|$)/g, "").trim();
  return t.startsWith("<") ? "" : t;
};

/** a step in a line: the tool's name in words, and the one thing of its input worth reading */
export function stepOf(name: string, input: unknown): Pick<CodeItem, "tool" | "text"> {
  const i = obj(input);
  const tool = (/^mcp__.+?__(.+)$/.exec(name)?.[1] ?? name).replace(/[_.]+/g, " ").trim();
  const file = [i.file_path, i.path, i.notebook_path].find((v) => typeof v === "string") as string | undefined;
  const said = file ? file.split(/[\\/]/).slice(-3).join("/") : [i.description, i.query, i.pattern, i.title, i.intro, i.summary, i.url, i.command, i.cmd, i.prompt, i.recap].find((v) => typeof v === "string" && v.trim());
  const text = scrub(str(said)).replace(/\s+/g, " ").trim();
  return { tool, text: text.length > 160 ? `${text.slice(0, 159)}…` : text };
}

/** what lines of a transcript add up to, however many tools' lines there are */
class Reading {
  items: CodeItem[] = [];
  plan: CodeStep[] | null = null;
  model: string | undefined;
  pr: string | undefined;
  sealed = 0;
  private open = new Map<string, CodeItem>();
  say(kind: CodeItem["kind"], text: string, at: number) {
    const t = words(text);
    if (t) this.items.push({ kind, text: t, at });
  }
  did(id: string, name: string, input: unknown, at: number, ok?: boolean) {
    this.plan = planAfter(this.plan, /plan|todo/i.test(name) ? input : null)?.map((s) => ({ ...s, text: scrub(s.text) })) ?? null;
    const it: CodeItem = { kind: "tool", ...stepOf(name, input), at, ...(ok === undefined ? {} : { ok }) };
    this.items.push(it);
    if (id) this.open.set(id, it);
  }
  ended(id: string, ok: boolean) {
    const it = this.open.get(id);
    if (it) it.ok = ok;
  }
}

function claudeLine(r: Reading, j: Json) {
  if (j.isSidechain === true || j.isMeta === true || j.isCompactSummary === true) return;
  if (j.type === "pr-link" && /^https:\/\//.test(str(j.prUrl))) return void (r.pr = str(j.prUrl));
  // typed while it was busy: kept as an attachment, among others that are not a person's
  const late = obj(j.attachment);
  if (late.type === "queued_command" && obj(late.origin).kind === "human") {
    const texts = Array.isArray(late.prompt) ? late.prompt.map((p) => str(obj(p).text)) : [str(late.prompt)];
    return void texts.forEach((t) => r.say("user", typed(t), when(j.timestamp)));
  }
  if (j.type !== "user" && j.type !== "assistant") return;
  const at = when(j.timestamp);
  const m = obj(j.message);
  if (j.type === "assistant" && str(m.model) && !str(m.model).startsWith("<")) r.model = str(m.model);
  const parts = typeof m.content === "string" ? [{ type: "text", text: m.content }] : Array.isArray(m.content) ? m.content : [];
  for (const p of parts.map(obj)) {
    if (p.type === "text") r.say(j.type, j.type === "user" ? typed(str(p.text)) : str(p.text), at);
    else if (p.type === "thinking") str(p.thinking).trim() ? r.say("reasoning", str(p.thinking), at) : r.sealed++;
    else if (p.type === "redacted_thinking") r.sealed++;
    else if (p.type === "tool_use") r.did(str(p.id), str(p.name), p.input, at);
    else if (p.type === "tool_result") r.ended(str(p.tool_use_id), p.is_error !== true);
  }
}
function codexLine(r: Reading, j: Json) {
  const at = when(j.timestamp);
  const p = obj(j.payload);
  if (j.type === "turn_context" && str(p.model)) return void (r.model = str(p.model));
  if (j.type === "event_msg" && p.type === "item_completed") {
    const it = obj(p.item);
    const command = Array.isArray(it.command) ? str(it.command.at(-1)) : str(it.command);
    if (it.type === "CommandExecution") r.did("", "command", { command }, at, it.exit_code === 0);
    else if (it.type === "FileChange") for (const f of Object.keys(obj(it.changes))) r.did("", "edit", { path: f }, at, it.status !== "failed");
    return;
  }
  if (j.type !== "response_item") return;
  if (p.type === "message" && (p.role === "user" || p.role === "assistant"))
    for (const c of (Array.isArray(p.content) ? p.content : []).map(obj)) r.say(p.role, p.role === "user" ? (str(c.text).startsWith("# AGENTS.md") ? "" : typed(str(c.text))) : str(c.text), at);
  else if (p.type === "reasoning") {
    const l = (Array.isArray(p.summary) ? p.summary : []).map((s) => str(obj(s).text)).filter(Boolean);
    l.length ? r.say("reasoning", l.join("\n\n"), at) : r.sealed++;
  } else if ((p.type === "function_call" || p.type === "custom_tool_call") && !["exec", "shell", "shell_command", "exec_command", "apply_patch"].includes(str(p.name))) {
    // (a command and a change of files are told by their own events, with how they went)
    let input: unknown = p.input;
    try {
      input = JSON.parse(str(p.arguments) || str(p.input));
    } catch { /* not JSON: a tool that takes plain words */ }
    r.did(str(p.call_id), str(p.name), input, at);
  }
}

/** bytes to read from, a stretch at a time */
interface Source {
  size: number;
  read(from: number, n: number): Promise<Buffer>;
}
async function withFile<T>(file: string, use: (s: Source) => Promise<T>): Promise<T> {
  const fh = await open(file, "r");
  try {
    return await use({
      size: (await fh.stat()).size,
      async read(from, n) {
        const b = Buffer.alloc(n);
        let got = 0;
        while (got < n) {
          const { bytesRead } = await fh.read(b, got, n - got, from + got);
          if (!bytesRead) break;
          got += bytesRead;
        }
        return b.subarray(0, got);
      },
    });
  } finally {
    await fh.close();
  }
}
/** Codex packs the records of threads it hasn't touched for a while */
async function withPacked<T>(file: string, use: (s: Source) => Promise<T>): Promise<T> {
  const all = await promisify(zstdDecompress)(await readFile(file), { maxOutputLength: UNPACKED });
  return use({ size: all.length, read: async (from, n) => all.subarray(from, from + n) });
}

/** a transcript of one JSON object a line, from its end or from where an earlier page began */
async function fromLines(source: Source, line: (r: Reading, j: Json) => void, before?: number): Promise<Page> {
  const end = Math.min(before ?? source.size, source.size);
  let from = end;
  let held = Buffer.alloc(0);
  // twice as far back each time, so that what is read again never outgrows what is new
  for (let piece = PIECE; ; piece *= 2) {
    const n = Math.min(piece, from);
    from -= n;
    held = Buffer.concat([await source.read(from, n), held]);
    // the first line is whole only at the beginning of the file
    const cut = from ? held.indexOf(10) + 1 : 0;
    const r = new Reading();
    if (cut || !from)
      for (const l of held.toString("utf8", cut).split("\n")) {
        if (l[0] !== "{") continue;
        try {
          line(r, obj(JSON.parse(l)));
        } catch { /* half written */ }
      }
    // the last page goes back to what was last asked, so that one can see what it is all for
    const enough = r.items.length >= PAGE && (before !== undefined || r.items.some((i) => i.kind === "user"));
    if (enough || !from || held.length >= MOST)
      // (one line longer than all that is stepped over)
      return { items: r.items, before: from ? from + cut : null, plan: r.plan, sealed: r.sealed, ...(r.model ? { model: r.model } : {}), ...(r.pr ? { pr: r.pr } : {}) };
  }
}

function withDb<T>(file: string, read: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return read(db);
  } finally {
    db.close();
  }
}
const page = (r: Reading, before: number | null): Page => ({ items: r.items, before, plan: r.plan, sealed: r.sealed, ...(r.model ? { model: r.model } : {}) });

async function claudeFile(h: CodeHomes, id: string): Promise<string | null> {
  const dir = join(h.claude, "projects");
  let best: { file: string; size: number } | null = null;
  for (const d of await readdir(dir)) {
    const file = join(dir, d, `${id}.jsonl`);
    if (!existsSync(file)) continue;
    const fh = await open(file, "r");
    const { size } = await fh.stat().finally(() => fh.close());
    if (!best || size > best.size) best = { file, size };
  }
  return best?.file ?? null;
}

function devin(file: string, id: string, before?: number): Page {
  return withDb(file, (db) => {
    const got = db.prepare("select row_id as n, chat_message as said, created_at as at from message_nodes where session_id = ? and row_id < ? order by row_id desc limit ?").all(id, before ?? Number.MAX_SAFE_INTEGER, PAGE) as Array<{ n: number; said: string; at: number }>;
    const r = new Reading();
    for (const row of got.reverse()) {
      let j: Json;
      try {
        j = obj(JSON.parse(row.said));
      } catch {
        continue;
      }
      const meta = obj(j.metadata);
      const at = when(meta.created_at) || (row.at < 1e12 ? row.at * 1000 : row.at);
      if (str(meta.generation_model)) r.model = str(meta.generation_model);
      if (j.role === "user") r.say("user", typed(str(j.content)), at);
      else if (j.role === "assistant") {
        if (j.thinking) str(obj(j.thinking).thinking).trim() ? r.say("reasoning", str(obj(j.thinking).thinking), at) : r.sealed++;
        r.say("assistant", str(j.content), at);
        for (const c of (Array.isArray(j.tool_calls) ? j.tool_calls : []).map(obj)) r.did(str(c.id), str(c.name), c.arguments, at);
      } else if (j.role === "tool") r.ended(str(j.tool_call_id), obj(obj(meta.extensions)["chisel/tool_result_meta"]).success !== false);
    }
    return page(r, got.length === PAGE ? got[0].n : null);
  });
}
/** Antigravity keeps its steps in a form of its own; what it has in the open is what was said, by either */
function antigravity(file: string, id: string, before?: number): Page {
  return withDb(file, (db) => {
    const got = db.prepare("select cast(chunk_index as integer) as n, user_body as asked, agent_body as said, last_step_created_at as at from conversations_fts where conversation_id = ? and cast(chunk_index as integer) >= 0 and cast(chunk_index as integer) < ? order by n desc limit ?").all(id, before ?? 1e9, PAGE) as Array<{ n: number; asked: string | null; said: string | null; at: unknown }>;
    const r = new Reading();
    for (const c of got.reverse()) {
      const at = when(typeof c.at === "string" ? c.at.replace(" ", "T").replace(/(\.\d{3})\d*/, "$1") : c.at);
      r.say("user", typed(c.asked ?? ""), at);
      r.say("assistant", c.said ?? "", at);
    }
    return page(r, got.length === PAGE ? got[0].n : null);
  });
}
function t3(file: string, id: string): Page {
  return withDb(file, (db) => {
    const r = new Reading();
    for (const m of (db.prepare("select role, text, created_at as at from projection_thread_messages where thread_id = ? order by created_at desc limit 400").all(id) as Array<{ role: string; text: string; at: string }>).reverse()) r.say(m.role === "user" ? "user" : m.role === "reasoning" ? "reasoning" : "assistant", m.text, when(m.at));
    const steps = new Map<string, CodeItem>();
    for (const a of (db.prepare("select kind, summary, payload_json as payload, created_at as at from projection_thread_activities where thread_id = ? order by created_at desc limit 1000").all(id) as Array<{ kind: string; summary: string; payload: string; at: string }>).reverse()) {
      let p: Json = {};
      try {
        p = obj(JSON.parse(a.payload));
      } catch { /* its summary will do */ }
      if (a.kind === "runtime.error") r.say("error", str(p.message) || a.summary, when(a.at));
      const call = str(p.toolCallId);
      if (!a.kind.startsWith("tool.") || !call) continue;
      const now = { tool: a.summary.slice(0, 60), text: scrub(str(p.detail)).replace(/\s+/g, " ").slice(0, 160), ...(p.status === "failed" ? { ok: false } : p.status === "completed" ? { ok: true } : {}) };
      const had = steps.get(call);
      if (had) Object.assign(had, now);
      else {
        const it: CodeItem = { kind: "tool", ...now, at: when(a.at) };
        steps.set(call, it);
        r.items.push(it);
      }
    }
    r.items.sort((a, b) => a.at - b.at);
    return page(r, null);
  });
}

/** one page of a session the list shows; null when its record is gone */
export async function readCodeTranscript(s: CodeSession, before?: number, h: CodeHomes = codeHomes()): Promise<CodeTranscript | null> {
  const read = async (): Promise<Page | null> => {
    if (s.tool === "claude") {
      const file = await claudeFile(h, s.id);
      return file ? withFile(file, (f) => fromLines(f, claudeLine, before)) : null;
    }
    if (s.tool === "codex") {
      const files = (await readdir(h.codex)).filter((f) => /^state_\d+\.sqlite$/.test(f)).sort((a, b) => parseInt(b.slice(6), 10) - parseInt(a.slice(6), 10));
      const row = files[0] && withDb(join(h.codex, files[0]), (db) => db.prepare("select rollout_path as file from threads where id = ?").get(s.id) as { file: string | null } | undefined);
      const file = row && row.file;
      if (!file) return null;
      const lines = (f: Source) => fromLines(f, codexLine, before);
      return existsSync(file) ? withFile(file, lines) : existsSync(`${file}.zst`) ? withPacked(`${file}.zst`, lines) : null;
    }
    if (s.tool === "devin") return devin(join(h.devin, "sessions.db"), s.id, before);
    if (s.tool === "antigravity") {
      let last: Page | null = null;
      for (const f of ["antigravity", "antigravity-ide"].map((d) => join(h.gemini, d, "conversation_summaries.db"))) if (existsSync(f) && !last?.items.length) last = antigravity(f, s.id, before);
      return last;
    }
    let last: Page | null = null;
    for (const f of h.t3.map((d) => join(d, "userdata", "state.sqlite"))) if (existsSync(f) && !last?.items.length) last = t3(f, s.id);
    return last;
  };
  const got = await read();
  return got && { session: s, ...got };
}
/** the same, for a session named in a request: one the list doesn't show isn't there */
export async function codeTranscriptOf(named: { tool: string; id: string; before?: number }, listed: readonly CodeSession[]): Promise<CodeTranscript> {
  const s = listed.find((x) => x.tool === named.tool && x.id === named.id);
  const got = s && (await readCodeTranscript(s, Number.isSafeInteger(named.before) && named.before! >= 0 ? named.before : undefined));
  if (!got) throw new Error("That session isn't on this computer any more, or its tool has put its record away.");
  return got;
}
