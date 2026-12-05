/**
 * The Plan grid (2026-12-05, Josh: "build a foundation grid for the plan … bring those in as firstclass live objects
 * … allow me to select these, talk into them as well and provide live feedback"). One system grid, laid out and kept in
 * step with docs/plan.json by the server:
 *
 *   - A section per column, in the plan's order. Every open card is a `plancard` in its column's section, newest
 *     first; Done is folded into one summary card. A card holds only which plan card it draws (`source`): its words
 *     are read live from the file (GET /api/plan), so a pull from GitHub changes every open grid at once.
 *   - `reconcile` runs when the grid opens and when the file changes (watched, debounced). It adds a card for a new
 *     plan card, moves a card whose column changed in the file to the top of that column's section, and touches
 *     nothing else: a person's arrangement inside a section stays, and a card that left the file stays on the grid
 *     (it says so). Its writes carry ORIGIN, never a person's, so nobody's undo takes them back.
 *   - Moving a card to another column by hand is the existing move (plan.ts movePlanCard: an admin, a person).
 *
 * Feedback on a card lives here, in SQLite (`plan_feedback`), not on the board. A person or an agent writes it; who
 * wrote it is the session's; `request_id` replays one row; nothing is deleted; and none of it reaches GitHub.
 *
 * Evidence: the pictures and videos a slice left in `docs/evidence/<date>_<card id>/`, listed and served read-only
 * (only that folder pattern, only image and video types, never outside the evidence folder).
 */

import { EventEmitter } from "node:events";
import { createReadStream, existsSync, lstatSync, readdirSync, realpathSync, watch, type FSWatcher } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EVIDENCE_FILE,
  EVIDENCE_FOLDER,
  PLAN_FEEDBACK_MAX,
  PLAN_FOLDED_COLUMN,
  PLAN_GRID,
  PLAN_SUMMARY,
  boardMaps,
  logActivity,
  planColumnOf,
  planSectionId,
  type GridTracks,
  type PanelDoc,
  type Plan,
  type PlanEvidence,
  type PlanFeedback,
  type SectionDoc,
} from "@foundation/protocol";
import type * as Y from "yjs";
import { db, all, one, run } from "./db.ts";
import { editBoard, ensureBoardRow } from "./boards.ts";
import { HttpError, readJson, sse, type Router } from "./http.ts";
import { isPerson, requirePerson, requireUser } from "./auth.ts";
import { canWrite, requireWriter } from "./roles.ts";
import { requireFileVisible } from "./files.ts";
import { planFile, readPlan } from "./plan.ts";

const ORIGIN = "plangrid";

db.exec(`
create table if not exists plan_feedback (
  id text primary key,
  card text not null,
  by_user text,
  by_agent text,
  by_name text not null,
  text text not null,
  file_id text,
  at integer not null,
  request_id text,
  resolved_at integer,
  resolved_by text
);
create index if not exists plan_feedback_card on plan_feedback(card, at);
`);

// ---------- the grid's shape ----------

/** a plancard at rest (the client's PANEL_SIZE says the same) */
export const PLANCARD_SIZE: [number, number] = [400, 330];
/** the client's flow: gaps between cards, the section's padding and header (store.ts FLOW_GAP, CONTENT_PAD, SECTION_HEADER) */
const GAP = 26;
const PAD = 28;
const HEAD = 42;

const span = (n: number, size: number) => n * size + Math.max(0, n - 1) * GAP + PAD * 2 + 8;

/**
 * The tracks that hold every column at full size: at most five rows of cards (a column framed on its own is then
 * read at about 40 %, not 20 %), and columns as wide as each needs. A full column is long, not tall.
 */
function tracksFor(counts: number[]): GridTracks {
  const [w, h] = PLANCARD_SIZE;
  const most = Math.max(1, ...counts);
  const rows = Math.min(5, Math.max(3, Math.ceil(Math.sqrt((most * w) / h))));
  return { cols: counts.map((n) => span(Math.max(1, Math.ceil(n / rows)), w)), rows: [span(rows, h) + HEAD] };
}

const isPlanCard = (o: unknown): o is PanelDoc => !!o && (o as PanelDoc).kind === "panel" && (o as PanelDoc).panel === "plancard";

/**
 * Bring the grid in step with the plan. Pure on the doc: returns what it changed, and changes nothing when the grid
 * already agrees (twice in a row is no change at all).
 */
export function reconcileDoc(doc: Y.Doc, plan: Plan, now = Date.now()): { added: number; moved: number } {
  const m = boardMaps(doc);
  const cols = plan.columns;
  let added = 0;
  let moved = 0;
  // a section for every column (a section is never removed: a column gone from the file leaves its section)
  cols.forEach((col, i) => {
    const id = planSectionId(col.id);
    if (!m.sections.has(id)) m.sections.set(id, { id, name: col.name, c0: i, r0: 0, c1: i, r1: 0 } satisfies SectionDoc);
  });
  const cards = [...m.objects.values()].filter(isPlanCard);
  const bySource = new Map(cards.map((c) => [c.source, c]));
  const top = (sectionId: string) => Math.min(now, ...[...m.objects.values()].filter((o) => o.sectionId === sectionId).map((o) => o.bornAt)) - 1;
  const lay = (id: string, source: string, sectionId: string, bornAt: number, name: string) => {
    const [w, h] = PLANCARD_SIZE;
    m.objects.set(id, { id, kind: "panel", panel: "plancard", source, sectionId, name, x: 0, y: 0, float: false, bornAt, w, h, ports: [] } satisfies PanelDoc);
  };
  // Done folds into one card that sums it up
  if (!bySource.has(PLAN_SUMMARY) && cols.some((c) => c.id === PLAN_FOLDED_COLUMN)) {
    lay("plan-summary", PLAN_SUMMARY, planSectionId(PLAN_FOLDED_COLUMN), now, "Done");
    added++;
  }
  const first = cards.length === 0;
  for (const card of plan.cards) {
    const want = planSectionId(card.status);
    if (!m.sections.has(want)) continue; // a status with no column: left where it is
    const had = bySource.get(card.id);
    if (!had) {
      // a done card that was never on the grid stays in the summary
      if (card.status === PLAN_FOLDED_COLUMN) continue;
      // at the top of its column: in the file's order that lays the newest (the last) first
      lay(`plan-${card.id}`, card.id, want, top(want), card.title.slice(0, 80));
      added++;
      continue;
    }
    // its column changed in the file: it moves to the top of that column's section. A card a person put outside the
    // plan's sections (another section) is theirs and stays
    const at = planColumnOf(had.sectionId);
    const gone = !m.sections.has(had.sectionId);
    if ((at !== null || gone) && had.sectionId !== want) {
      m.objects.set(had.id, { ...had, sectionId: want, float: false, x: 0, y: 0, bornAt: top(want) });
      moved++;
    }
  }
  // the tracks grow to hold what each column has (never shrink: a person may have made one larger)
  const counts = cols.map((c) => [...m.objects.values()].filter((o) => o.sectionId === planSectionId(c.id)).length);
  const need = tracksFor(counts);
  const have = m.grid.get("tracks") as GridTracks | undefined;
  const next: GridTracks = {
    cols: need.cols.map((w, i) => Math.max(w, have?.cols[i] ?? 0)).concat(have?.cols.slice(need.cols.length) ?? []),
    rows: need.rows.map((h, i) => Math.max(h, have?.rows[i] ?? 0)).concat(have?.rows.slice(need.rows.length) ?? []),
  };
  if (!have || JSON.stringify(have) !== JSON.stringify(next)) m.grid.set("tracks", next);
  if (added || moved) logActivity(doc, { who: "Foundation", role: "agent", text: first ? `laid out the plan, a section per column: ${added} cards` : `brought the plan in step: ${[added ? `${added} new` : "", moved ? `${moved} moved` : ""].filter(Boolean).join(", ")}` });
  return { added, moved };
}

/**
 * The grid, made if it isn't there, and brought in step with the file. When it already agrees, reconcileDoc sets
 * nothing, so the board gets no update at all.
 */
export function reconcile(): { added: number; moved: number } {
  const plan = readPlan();
  ensureBoardRow(PLAN_GRID.id, PLAN_GRID.name);
  if (!plan) return { added: 0, moved: 0 };
  return editBoard(PLAN_GRID.id, ORIGIN, (doc) => reconcileDoc(doc, plan));
}

/** Open the Plan grid (⌘K, Settings → Plan): made the first time, in step every time, and followed from then on */
export function openPlanGrid(): { id: string; made: boolean } {
  const made = !one("select id from boards where id = ?", PLAN_GRID.id);
  reconcile();
  watchPlan();
  return { id: PLAN_GRID.id, made };
}

// ---------- the file, watched ----------

/** what the plan's readers follow: the file changed, or a card's feedback did */
export const planEvents = new EventEmitter();
planEvents.setMaxListeners(200);

let watcher: FSWatcher | null = null;
let settle: ReturnType<typeof setTimeout> | null = null;
/** how long the file must be quiet before the grid follows it (a sync writes it more than once) */
const SETTLE_MS = 250;

function watchPlan() {
  if (watcher) return;
  const file = planFile();
  if (!existsSync(dirname(file))) return;
  // the directory, not the file: a write is a rename over it (plan.ts writePlan), which a file watch loses
  watcher = watch(dirname(file), (_e, name) => {
    if (name && name.toString() !== basename(file)) return;
    if (settle) clearTimeout(settle);
    settle = setTimeout(() => {
      settle = null;
      try {
        reconcile();
      } catch (e) {
        console.error("plan grid: couldn't follow the file", e);
      }
      planEvents.emit("change", { type: "plan" });
    }, SETTLE_MS);
  });
  watcher.unref();
}

/** stop following the file (tests) */
export function unwatchPlan() {
  watcher?.close();
  watcher = null;
  if (settle) clearTimeout(settle);
  settle = null;
}

// ---------- feedback ----------

/** who is writing: a person (their own session) or an agent (the session's agent, by the name it acts as) */
export type FeedbackAuthor = { kind: "person"; userId: string; name: string } | { kind: "agent"; userId: string; name: string };

const feedbackId = () => `fb_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function requireCard(card: string): void {
  const plan = readPlan();
  if (!plan) throw new HttpError(404, "There's no plan file on this server (docs/plan.json)");
  if (!plan.cards.some((c) => c.id === card)) throw new HttpError(404, `No card "${card}" on the plan`);
}

/** a viewer of the Plan grid reads its feedback but can't add to it (a person's or their agent's) */
function requireFeedbackWriter(userId: string) {
  if (userId !== "agent" && !canWrite(userId, PLAN_GRID.id)) throw new HttpError(403, "View only: you can read the plan's feedback but not add to it. An admin can make you a member.");
}

/** a piece of feedback on one card: one row, or the row this request_id already made */
export function addFeedback(by: FeedbackAuthor, card: string, input: { text?: string; file_id?: string | null; request_id?: string }): PlanFeedback {
  requireFeedbackWriter(by.userId);
  requireCard(card);
  const text = (input.text ?? "").trim();
  if (text.length > PLAN_FEEDBACK_MAX) throw new HttpError(400, `Feedback is at most ${PLAN_FEEDBACK_MAX} characters`);
  if (!text && !input.file_id) throw new HttpError(400, "Say something, or record a voice note");
  if (input.file_id) requireFileVisible(by.userId, input.file_id);
  const rid = input.request_id?.slice(0, 120) || null;
  const byUser = by.kind === "person" ? by.userId : null;
  const byAgent = by.kind === "agent" ? by.name : null;
  if (rid) {
    // the same request again (a doubled press, a retried call) is the row it made, never a second
    const again = one<PlanFeedback>("select * from plan_feedback where card = ? and request_id = ? and coalesce(by_user, '') = ? and coalesce(by_agent, '') = ?", card, rid, byUser ?? "", byAgent ?? "");
    if (again) return shown(again);
  }
  const row: PlanFeedback = { id: feedbackId(), card, by_user: byUser, by_agent: byAgent, by_name: by.name.slice(0, 120), text, file_id: input.file_id ?? null, at: Date.now(), resolved_at: null, resolved_by: null };
  run(
    "insert into plan_feedback (id, card, by_user, by_agent, by_name, text, file_id, at, request_id) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    row.id,
    row.card,
    row.by_user,
    row.by_agent,
    row.by_name,
    row.text,
    row.file_id,
    row.at,
    rid,
  );
  planEvents.emit("change", { type: "feedback", card });
  return row;
}

function shown(r: PlanFeedback & { request_id?: unknown }): PlanFeedback {
  const { request_id: _rid, ...rest } = r;
  return rest;
}

/** a card's feedback, oldest first (resolved rows included: nothing is deleted) */
export function feedbackOf(card: string): PlanFeedback[] {
  return all<PlanFeedback>("select * from plan_feedback where card = ? order by at, id", card).map(shown);
}

/** mark a piece of feedback dealt with (a tick); it stays, saying who and when */
export function resolveFeedback(by: FeedbackAuthor, card: string, id: string): PlanFeedback {
  requireFeedbackWriter(by.userId);
  const row = one<PlanFeedback>("select * from plan_feedback where id = ? and card = ?", id, card);
  if (!row) throw new HttpError(404, "No such feedback on that card");
  if (!row.resolved_at) {
    run("update plan_feedback set resolved_at = ?, resolved_by = ? where id = ?", Date.now(), by.name.slice(0, 120), id);
    planEvents.emit("change", { type: "feedback", card });
  }
  return shown(one<PlanFeedback>("select * from plan_feedback where id = ?", id)!);
}

/**
 * Each card's feedback in sum: how many open rows, and whether a person's waits on an answer (a person's open row
 * with no agent's answer after it). The grid draws the count, amber while one waits.
 */
export function feedbackSummary(): Record<string, { open: number; waiting: boolean }> {
  const rows = all<{ card: string; by_user: string | null; at: number; resolved_at: number | null }>("select card, by_user, at, resolved_at from plan_feedback order by at");
  const out: Record<string, { open: number; waiting: boolean; lastAgent: number; lastPerson: number }> = {};
  for (const r of rows) {
    const s = (out[r.card] ??= { open: 0, waiting: false, lastAgent: 0, lastPerson: 0 });
    if (!r.resolved_at) s.open++;
    if (r.by_user) {
      if (!r.resolved_at) s.lastPerson = r.at;
    } else s.lastAgent = r.at;
  }
  return Object.fromEntries(Object.entries(out).map(([k, s]) => [k, { open: s.open, waiting: s.lastPerson > 0 && s.lastPerson >= s.lastAgent }]));
}

// ---------- evidence ----------

export function evidenceRoot(): string {
  return process.env.FOUNDATION_EVIDENCE_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "docs", "evidence");
}

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".webm": "video/webm", ".mp4": "video/mp4" };

/** every card's evidence: the pictures and videos in each `<date>_<card id>` folder, newest folder first */
export function evidenceByCard(): Record<string, PlanEvidence[]> {
  const root = evidenceRoot();
  if (!existsSync(root)) return {};
  const out: Record<string, PlanEvidence[]> = {};
  const folders = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && EVIDENCE_FOLDER.test(d.name))
    .map((d) => d.name)
    .sort()
    .reverse();
  for (const folder of folders) {
    const card = EVIDENCE_FOLDER.exec(folder)![1];
    let names: string[] = [];
    try {
      names = readdirSync(join(root, folder), { withFileTypes: true })
        .filter((f) => f.isFile() && EVIDENCE_FILE.test(f.name))
        .map((f) => f.name)
        .sort();
    } catch {
      continue;
    }
    for (const name of names) (out[card] ??= []).push({ folder, name, kind: /\.(webm|mp4)$/i.test(name) ? "video" : "image" });
  }
  return out;
}

/** the file a request names, if it is one the evidence route may serve: else a 404, whatever the reason */
export function evidenceFile(folder: string, name: string): { path: string; type: string } {
  const no = () => new HttpError(404, "No such evidence");
  if (!EVIDENCE_FOLDER.test(folder) || !EVIDENCE_FILE.test(name) || isAbsolute(folder) || isAbsolute(name)) throw no();
  const type = TYPES[extname(name).toLowerCase()];
  if (!type) throw no();
  const root = evidenceRoot();
  const path = resolve(root, folder, name);
  const rel = relative(root, path);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) throw no();
  try {
    // a link (to anywhere) is not evidence: the folder and the file are each themselves, inside the real folder
    if (lstatSync(join(root, folder)).isSymbolicLink() || !lstatSync(path).isFile()) throw no();
    const real = realpathSync(path);
    const realRoot = realpathSync(root);
    if (!real.startsWith(realRoot + sep)) throw no();
    return { path: real, type };
  } catch {
    throw no();
  }
}

// ---------- routes ----------

/** who a request is, for feedback: a person's own session, else the agent it carries (never a name the body gives) */
function authorOf(req: Parameters<typeof requireUser>[0]): FeedbackAuthor {
  const u = requireUser(req);
  if (isPerson(req)) return { kind: "person", userId: u.id, name: u.name };
  return { kind: "agent", userId: u.id, name: u.id === "agent" ? u.name : `${u.name}'s agent` };
}

export function planGridRoutes(r: Router) {
  /** each card's feedback in sum, and its evidence: what the grid draws on every card at once */
  r.get("/api/plan/grid", (req) => {
    requireUser(req);
    return { feedback: feedbackSummary(), evidence: evidenceByCard() };
  });
  /** the plan's changes, as they happen: the file, and feedback on a card */
  r.get("/api/plan/events", (req, res) => {
    requireUser(req);
    const send = sse(res);
    const on = (e: unknown) => send(e);
    planEvents.on("change", on);
    const ping = setInterval(() => res.write(": ping\n\n"), 20_000);
    res.on("close", () => {
      clearInterval(ping);
      planEvents.off("change", on);
    });
  });
  r.get("/api/plan/cards/:id/feedback", (req) => {
    requireUser(req);
    requireCard(req.params.id);
    return { feedback: feedbackOf(req.params.id) };
  });
  r.post("/api/plan/cards/:id/feedback", async (req) => {
    const by = authorOf(req);
    if (by.kind === "person") requireWriter(requireUser(req), PLAN_GRID.id);
    const b = await readJson<{ text?: string; file_id?: string; request_id?: string }>(req);
    return { feedback: addFeedback(by, req.params.id, { text: typeof b.text === "string" ? b.text : "", file_id: typeof b.file_id === "string" ? b.file_id : null, request_id: typeof b.request_id === "string" ? b.request_id : undefined }) };
  });
  r.post("/api/plan/cards/:id/feedback/:fid/resolve", (req) => {
    return { feedback: resolveFeedback(authorOf(req), req.params.id, req.params.fid) };
  });
  /** one picture or video of a slice's evidence, for a person signed in here */
  r.get("/api/plan/evidence/:folder/:name", (req, res) => {
    requirePerson(req, "Looking at the plan's evidence");
    const f = evidenceFile(req.params.folder, req.params.name);
    const size = lstatSync(f.path).size;
    res.writeHead(200, { "content-type": f.type, "content-length": size, "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" });
    if (req.method === "HEAD") return void res.end();
    createReadStream(f.path).pipe(res);
  });
}
