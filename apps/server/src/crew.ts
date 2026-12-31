/**
 * The crew: every agent turn is someone you can see. Each run gets a
 * generated name, a colour and its own presence on the board, a client of
 * the board's awareness like a person's browser, so several agents can work
 * at once and everyone can tell them apart. (Before, every agent on a board
 * shared the server's one presence.)
 *
 * An agent's presence says what it's aiming at (`target`, a card or section
 * id), what it's doing in a few words, who asked, and, when it wants to show
 * the person who asked something, a `guide` for that person's camera. The
 * browsers draw the cursor and glide it to the target; the server only says
 * where. Writes wait a beat after aiming (`travelMs`), so the cursor gets
 * there before the change lands and people can follow the work.
 *
 * Each agent is its own Awareness on its own small Y.Doc (its own clientID),
 * bridged into the board's awareness. The Awareness renews itself every 15 s,
 * so a long turn never times out on anyone's screen, and leaving removes it
 * everywhere: no ghost cursors.
 */

import * as Y from "yjs";
import * as awarenessProtocol from "y-protocols/awareness";
import { CREW_PLAN_STEPS, CREW_THOUGHT_CHARS, boardMaps, findSection, noteTextOf, type CrewAct, type CrewLook, type CrewPlan } from "@foundation/protocol";
import { getBoard } from "./boards.ts";

/** short, unlike anyone's real name: winds, birds, stones, stars */
export const CREW_NAMES = [
  "Wren", "Kestrel", "Basalt", "Mistral", "Quartz", "Heron", "Cobalt", "Zephyr",
  "Lark", "Garnet", "Sirocco", "Tern", "Flint", "Vega", "Plover", "Onyx",
  "Bora", "Finch", "Jasper", "Altair", "Swift", "Mica", "Petrel", "Rigel",
  "Ibis", "Cinder", "Lyra", "Shale", "Merlin", "Talc", "Gannet", "Deneb",
];

/** a council seat's name, as a cursor may wear it: a word or two of letters, at most 24 (anything else: the crew picks one) */
export function seatName(raw: unknown): string | undefined {
  return typeof raw === "string" && /^\p{L}[\p{L}\p{N} '-]{0,23}$/u.test(raw.trim()) ? raw.trim() : undefined;
}

/** how many hues the browsers know (violet mixes on tokens; DESIGN §2) */
export const CREW_HUES = 6;
/** helpers one ask may call in, and agents one board may hold at once */
export const MAX_HELPERS = 2;
export const MAX_CREW_PER_BOARD = 6;

export interface CrewTarget {
  /** a card or section id */
  id: string;
  kind: "object" | "section";
  /** point_at: a cell of a table ("B3"), drawn as a laser on it */
  cell?: string;
  /** point_at: a port of a panel (its id or name) */
  port?: string;
}

export interface CrewGuide {
  /** the person whose camera it is: always the one who asked */
  to: string;
  target: CrewTarget;
  name: string;
  note?: string;
  nonce: number;
}

export interface CrewState {
  user: { name: string; color: string; agent: true };
  crew: {
    id: string;
    /** A public run of this Council seat. A cursor name alone can be recycled. */
    seatId?: string;
    hue: number;
    /** the person who asked */
    asker: string;
    askerName: string;
    /** the agent that called this one in */
    lead?: string;
    leadName?: string;
    task: string;
    /** which agent this is: "claude" (the server's own) or "t3:<id>" (one of this computer's). A council seats it where that agent is assigned */
    via: string;
    doing: string;
    /** the tool step it is on reads or writes the grid (from the tool, set by runTool); null between steps */
    act: CrewAct | null;
    /** what its attention is on (lookOf); null when nothing says */
    look: CrewLook | null;
    /** the huddle seat this run works for (seatpresence.ts): one cursor for both */
    huddleSeat?: string;
    target: CrewTarget | null;
    guide: CrewGuide | null;
    status: "working" | "done" | "stopped" | "error";
    at: number;
    /** its plan (set_plan): the goal and at most 8 steps, the card over its head (docs/agent-harness.md §2) */
    plan: CrewPlan | null;
    /** the latest of its reasoning, at most 200 characters; null between thoughts and once it has finished */
    thought: string | null;
    /** when the run began */
    started: number;
  };
  /** the ring the agent layer draws (as before) */
  focus: string | null;
}

export interface CrewMember {
  id: string;
  name: string;
  hue: number;
  boardId: string;
  userId: string;
  userName: string;
  runId: string;
  lead?: CrewMember;
  helpers: number;
  clientId: number;
  awareness: awarenessProtocol.Awareness;
  doc: Y.Doc;
  state: CrewState;
  left: boolean;
  joinedAt: number;
  /** the plan this agent showed (set_plan): a lead's goes to its helpers */
  plan?: { goal: string; steps: Array<{ text: string; status: string }> };
  /** when its thought last reached the board, and the write waiting to (thoughts are written ≥ 250 ms apart) */
  thoughtAt?: number;
  thoughtTimer?: ReturnType<typeof setTimeout> | null;
  /** it has read beyond the board (PRIVATE_READS): no thought, and no free text of its own, on its presence */
  private?: boolean;
  /** a turn of a council session (councilsession.ts): "reads" refuses every write, and either refuses call_in_help (a helper would be a run outside the session's count) */
  councilTurn?: "reads" | "builds";
  /** an outside agent's seat (guestseats.ts): seen like the crew, trusted like the token it came on */
  guest?: boolean;
  /** sections this agent made, and cards it wrote (with createdBy, the board's word for it) */
  sections: string[];
  made: Set<string>;
  /** a lead's crew: itself, then each helper it called in (kept after they finish, so later ones see their work) */
  team: CrewMember[];
}

const members = new Map<string, CrewMember>();
let seq = 0;

/** long enough to see the cursor set off before the change lands; 520 ms until 2026-12-24, when it was most of a quick ask (Josh: "super fast") */
export function travelMs() {
  const v = Number(process.env.FOUNDATION_CREW_TRAVEL_MS ?? "180");
  return Number.isFinite(v) && v >= 0 ? v : 180;
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function crewOn(boardId: string): CrewMember[] {
  return [...members.values()].filter((m) => m.boardId === boardId && !m.left);
}

export function crewMember(id: string | null | undefined): CrewMember | undefined {
  const m = id ? members.get(id) : undefined;
  return m && !m.left ? m : undefined;
}

/** a name nobody else on this board is using right now, picked from the run id */
function pickName(boardId: string, seed: string) {
  const taken = new Set(crewOn(boardId).map((m) => m.name));
  const start = hash(seed) % CREW_NAMES.length;
  for (let i = 0; i < CREW_NAMES.length; i++) {
    const n = CREW_NAMES[(start + i * 7) % CREW_NAMES.length];
    if (!taken.has(n)) return n;
  }
  return `${CREW_NAMES[start]} ${crewOn(boardId).length + 1}`;
}

/** a name an agent brings with it, told apart when it's already on the board */
function ownName(boardId: string, name: string) {
  const taken = new Set(crewOn(boardId).map((m) => m.name));
  if (!taken.has(name)) return name;
  for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`)) return `${name} ${i}`;
}

/** a colour nobody at work here wears (nor any in `also`) */
export function pickHue(boardId: string, seed: string, also: Iterable<number> = []) {
  const taken = new Set([...crewOn(boardId).map((m) => m.hue), ...also]);
  const start = hash(seed + "/hue") % CREW_HUES;
  for (let i = 0; i < CREW_HUES; i++) if (!taken.has((start + i) % CREW_HUES)) return (start + i) % CREW_HUES;
  return start;
}

/** an agent arrives on the board: a name, a colour and a presence everyone sees */
export function joinCrew(opts: { boardId: string; userId: string; userName: string; runId: string; task: string; lead?: CrewMember;
  seatId?: string; /** the huddle seat it works for (seatpresence.ts), and that seat's colour */ huddleSeat?: string; hue?: number; /** its own name (a T3 agent: "Kimi"); a second one on the board is "Kimi 2" */ name?: string;
  /** the agent's key ("t3:<id>"); the server's own when absent */ via?: string;
  /** an outside agent's seat (guestseats.ts) */ guest?: boolean }): CrewMember {
  if (opts.lead && opts.lead.left) throw new Error("the agent that called for help has finished");
  // outside agents and runs a person started here are counted apart: neither can take the other's places
  if (crewOn(opts.boardId).filter((m) => !!m.guest === !!opts.guest).length >= MAX_CREW_PER_BOARD) throw new Error(`this board already has ${MAX_CREW_PER_BOARD} agents working; wait for one to finish`);
  const board = getBoard(opts.boardId);
  const doc = new Y.Doc();
  const awareness = new awarenessProtocol.Awareness(doc);
  const id = `crew_${(++seq).toString(36)}${hash(opts.runId).toString(36).slice(0, 4)}`;
  const name = opts.name ? ownName(opts.boardId, opts.name) : pickName(opts.boardId, opts.runId);
  const hue = opts.hue ?? pickHue(opts.boardId, opts.runId);
  const m: CrewMember = {
    id,
    name,
    hue,
    boardId: opts.boardId,
    userId: opts.userId,
    userName: opts.userName,
    runId: opts.runId,
    lead: opts.lead,
    helpers: 0,
    clientId: doc.clientID,
    awareness,
    doc,
    left: false,
    joinedAt: Date.now(),
    sections: [],
    made: new Set(),
    team: [],
    ...(opts.guest ? { guest: true } : {}),
    state: {
      user: { name, color: "#6b5bd6", agent: true },
      crew: {
        id,
        ...(opts.seatId ? { seatId: opts.seatId } : {}),
        hue,
        asker: opts.userId,
        askerName: opts.userName,
        lead: opts.lead?.id,
        leadName: opts.lead?.name,
        task: opts.task.slice(0, 200),
        via: opts.via ?? "claude",
        doing: opts.lead ? `called in by ${opts.lead.name}` : "reading the ask",
        act: null,
        look: "thinking",
        ...(opts.huddleSeat ? { huddleSeat: opts.huddleSeat } : {}),
        target: null,
        guide: null,
        status: "working",
        at: Date.now(),
        plan: null,
        thought: null,
        started: Date.now(),
      },
      focus: null,
    },
  };
  // bridge: every change to this agent's presence (and its 15 s renewals) reaches the board
  awareness.on("update", ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }) => {
    const changed = added.concat(updated, removed);
    const update = awarenessProtocol.encodeAwarenessUpdate(awareness, changed);
    awarenessProtocol.applyAwarenessUpdate(board.awareness, update, "crew");
  });
  members.set(id, m);
  // one crew per ask: the lead and every helper it calls in
  const root = opts.lead ? (opts.lead.lead ?? opts.lead) : m;
  root.team.push(m);
  publish(m);
  return m;
}

/**
 * What a crew has done on an ask so far, for any agent on it: the ask, the
 * lead's plan, and each agent's state, what it's doing now, and the sections
 * and cards it made. Helpers read it (crew_work, and their brief) so two of
 * them don't make the same thing.
 */
export function crewWork(m: CrewMember) {
  const root = m.lead ?? m;
  const bm = boardMaps(getBoard(m.boardId).doc);
  const sectionName = (id: string) => bm.sections.get(id)?.name ?? null;
  const objects = [...bm.objects.values()];
  return {
    ask: root.state.crew.task,
    asker: root.userName,
    lead: root.name,
    you: m.name,
    plan: root.plan ?? null,
    crew: root.team.map((t) => ({
      name: t.name,
      role: t === root ? "lead" : "helper",
      working: !t.left,
      ...(t === root ? {} : { task: t.state.crew.task }),
      doing: t.state.crew.doing,
      sections: t.sections.map(sectionName).filter(Boolean),
      made: objects
        .filter((o) => o.createdBy === t.name && (t.made.has(o.id) || o.bornAt >= t.joinedAt))
        .map((o) => ({ id: o.id, kind: o.kind === "panel" ? o.panel : o.kind, name: o.name, section: sectionName(o.sectionId) })),
    })),
  };
}

/** crewWork in words, for a helper's brief */
export function describeCrewWork(m: CrewMember): string {
  const w = crewWork(m);
  const lines: string[] = [];
  if (w.plan) lines.push(`${w.lead}'s plan: ${w.plan.goal}${w.plan.steps.length ? ` (${w.plan.steps.map((s) => `${s.text}: ${s.status}`).join("; ")})` : ""}`);
  for (const c of w.crew) {
    if (c.name === m.name) continue;
    const made = c.made.length ? c.made.map((x) => `${x.kind} “${x.name}”${x.section ? ` in “${x.section}”` : ""}`).join(", ") : "nothing yet";
    lines.push(`${c.name} (${c.role}${c.working ? `, now ${c.doing}` : ", finished"}): made ${made}${c.sections.length ? `; sections ${c.sections.map((x) => `“${x}”`).join(", ")}` : ""}`);
  }
  return lines.join("\n");
}

function publish(m: CrewMember) {
  if (m.left) return;
  // any write carries the latest thought, so one waiting to go has gone
  if (m.thoughtTimer) {
    clearTimeout(m.thoughtTimer);
    m.thoughtTimer = null;
    m.thoughtAt = Date.now();
  }
  m.state.crew.at = Date.now();
  m.awareness.setLocalState({ ...m.state, crew: { ...m.state.crew } });
}

/**
 * Tools that read beyond the board: the asker's chats, DMs and channels, Slack, search across everything, Flowform,
 * huddle transcripts, replays, their Today, files and places, a browser's or a machine's screen, repos. What they
 * return is the asker's, not the grid's: once a run has read any of them (directly, or inside run_code: each inner
 * call goes through runTool, which names its step here), its reasoning may be about that, so its presence carries no
 * `thought` for the rest of the run and no free text of the model's own on its `doing` (docs/agent-harness.md §2).
 * The full reasoning still goes to the asker's own stream and transcript.
 */
export const PRIVATE_READS = new Set([
  "chat_read", "chat_search", "chat_channels", "slack_read", "search", "flowform", "huddle_transcript", "replay_timeline",
  "today", "read_file", "places", "bring_file", "browser_read", "browser_tabs", "browser_downloads", "desktop_screenshot", "find_images",
  "read_repo", "find_repo", "company", "read_collection", "call_app_tool", "app_tools", "card_outlets",
]);

/** steps whose `doing` is the model's own free text (a pointing note), shown as plain words once a run is private */
const FREE_TEXT_STEPS: Record<string, string> = { focus: "pointing it out" };

/**
 * describeStep names the step it described, and the write that follows it at once (runTool: describeStep, then
 * setDoing or travel, with nothing between) takes it: so the crew learns which tool a run is calling, inner calls of
 * run_code included, without being told by every caller.
 */
let describing: string | null = null;

/**
 * What a step has the agent looking at, from the tool and where it is aimed, never from its words. A script is
 * thinking until one of its own calls says otherwise; a read that names nothing on the grid is elsewhere.
 */
export function lookOf(step: string | null, act: CrewAct | null, target: CrewTarget | null): CrewLook | null {
  if (step === "run_code") return "thinking";
  if (act === "write") return "writing";
  if (act !== "read") return null;
  if (step === "read_board") return "surveying";
  if (!target || (step && PRIVATE_READS.has(step))) return "elsewhere";
  return target.kind === "section" ? "scanning" : "reading";
}

function takeStep(m: CrewMember, doing: string, act: CrewAct | null, target: CrewTarget | null, look?: CrewLook): string {
  const step = describing;
  describing = null;
  m.state.crew.act = act;
  m.state.crew.look = look ?? lookOf(step, act, target);
  if (step && PRIVATE_READS.has(step)) markPrivate(m);
  if (step && m.private && FREE_TEXT_STEPS[step]) return FREE_TEXT_STEPS[step];
  return doing;
}

/** told once when a run goes private (timeline.ts keeps it as the run's own fact, so its marks leave the grid) */
const privateListeners = new Set<(m: CrewMember) => void>();
export function onRunPrivate(fn: (m: CrewMember) => void) {
  privateListeners.add(fn);
}

/** from now on this run's presence shows none of its reasoning (PRIVATE_READS) */
export function markPrivate(m: CrewMember) {
  if (m.private) return;
  m.private = true;
  delete m.state.crew.seatId;
  for (const fn of privateListeners) fn(m);
  m.state.crew.thought = null;
  if (m.state.crew.guide) m.state.crew.guide = { ...m.state.crew.guide, note: undefined };
}

/**
 * What an agent said aloud (guestseats.ts `say`): its thought, and the words under its cursor until its next step. A run
 * that has read beyond the grid says nothing here (markPrivate).
 */
export function setSaid(m: CrewMember, text: string) {
  if (m.private) return;
  setThought(m, text);
  m.state.crew.doing = m.state.crew.thought ?? text;
  publish(m);
}

/** what the agent is doing now, in a few words; `act` only for a tool step (runTool), `look` only between steps */
export function setDoing(m: CrewMember, doing: string, act: CrewAct | null = null, look?: CrewLook) {
  m.state.crew.doing = takeStep(m, doing, act, null, look).slice(0, 80);
  publish(m);
}

/** it has gone back to thinking after a step: its cursor says so, its words keep the step they named */
export function lookThinking(m: CrewMember) {
  if (m.left || m.state.crew.look === "thinking") return;
  m.state.crew.look = "thinking";
  publish(m);
}

const STEP_STATUS = new Set(["pending", "active", "done"]);
const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** a plan as the grid carries it: a goal, at most CREW_PLAN_STEPS steps, each pending, active or done */
export function crewPlan(raw: { goal?: unknown; steps?: unknown }): CrewPlan {
  const steps = Array.isArray(raw.steps) ? raw.steps : [];
  return {
    goal: clip(raw.goal, 200),
    steps: steps.slice(0, CREW_PLAN_STEPS).map((s: { text?: unknown; status?: unknown }) => ({
      text: clip(s?.text, 120),
      status: STEP_STATUS.has(String(s?.status)) ? (String(s.status) as CrewPlan["steps"][number]["status"]) : "pending",
    })),
  };
}

/** set_plan: the plan goes on the agent's presence (everyone on the grid sees the card) and to its helpers (crew_work) */
export function setPlan(m: CrewMember, raw: { goal?: unknown; steps?: unknown }) {
  const plan = crewPlan(raw);
  m.plan = { goal: plan.goal, steps: plan.steps };
  m.state.crew.plan = plan;
  publish(m);
}

/** how far apart a run's thoughts reach the board */
export const THOUGHT_MS = 250;

/**
 * The latest of its reasoning (its last CREW_THOUGHT_CHARS characters) on its presence. A model thinks in many
 * small pieces, so the board hears at most one every THOUGHT_MS: a later piece waits and goes with the next write.
 * null clears it.
 */
export function setThought(m: CrewMember, text: string | null) {
  if (m.left) return;
  // a run that has read the asker's own material keeps its reasoning to the asker (PRIVATE_READS)
  if (m.private) text = null;
  const t = text == null ? null : text.replace(/\s+/g, " ").trim().slice(-CREW_THOUGHT_CHARS) || null;
  if (m.state.crew.thought === t) return;
  m.state.crew.thought = t;
  const wait = (m.thoughtAt ?? 0) + THOUGHT_MS - Date.now();
  if (wait <= 0 || t === null) {
    if (m.thoughtTimer) clearTimeout(m.thoughtTimer);
    m.thoughtTimer = null;
    m.thoughtAt = Date.now();
    publish(m);
    return;
  }
  m.thoughtTimer ??= setTimeout(() => {
    m.thoughtTimer = null;
    m.thoughtAt = Date.now();
    publish(m);
  }, wait);
  m.thoughtTimer.unref?.();
}

/** resolve a card id, section id or section name on the board */
export function resolveTarget(boardId: string, ref: string | undefined | null): CrewTarget | null {
  if (!ref) return null;
  const doc = getBoard(boardId).doc;
  const m = boardMaps(doc);
  if (m.objects.has(ref)) return { id: ref, kind: "object" };
  const sec = findSection(doc, ref);
  return sec ? { id: sec.id, kind: "section" } : null;
}

/** aim the cursor at a card or section (null: stay where it is); new words say what it does there (`act`, for a tool step) */
export function aim(m: CrewMember, target: CrewTarget | null, doing?: string, act: CrewAct | null = null) {
  if (target) {
    m.state.crew.target = target;
    m.state.focus = target.kind === "object" ? target.id : null;
  }
  if (doing) {
    m.state.crew.doing = takeStep(m, doing, act, target).slice(0, 80);
  }
  publish(m);
}

/** aim, then give the cursor time to get there before the change lands */
export async function travel(m: CrewMember, target: CrewTarget | null, doing?: string, act: CrewAct | null = null) {
  const moved = target && (m.state.crew.target?.id !== target.id);
  aim(m, target, doing, act);
  const ms = travelMs();
  if (moved && ms > 0) await new Promise((r) => setTimeout(r, ms));
}

/** bring the person who asked to a card or section: their browser moves their camera (or asks first) */
export function guide(m: CrewMember, target: CrewTarget, name: string, note?: string) {
  // a private run's note is the model's own words: the person is brought there without it
  m.state.crew.guide = { to: m.userId, target, name, note: m.private ? undefined : note?.slice(0, 120), nonce: Date.now() + Math.random() };
  aim(m, target, `showing ${m.userName.split(" ")[0]} ${name}`);
}

/** the agent is done: it says so for a moment where it is, then leaves everyone's screen */
export function leaveCrew(m: CrewMember, status: "done" | "stopped" | "error" = "done", lingerMs = 2400) {
  if (m.left) return;
  m.state.crew.status = status;
  m.state.crew.doing = status === "done" ? "done" : status === "stopped" ? "stopped" : "hit a problem";
  m.state.crew.act = null;
  m.state.crew.look = null;
  m.state.crew.guide = null;
  m.state.crew.thought = null;
  publish(m);
  const go = () => {
    if (m.left) return;
    m.left = true;
    m.awareness.setLocalState(null); // removal reaches the board through the bridge
    m.awareness.destroy();
    m.doc.destroy();
    members.delete(m.id);
  };
  if (lingerMs > 0) setTimeout(go, lingerMs).unref?.();
  else go();
}

/** may this agent call in another? (only within the person's ask, and a few at most) */
export function canCallHelp(m: CrewMember): string | null {
  if (m.guest) return "only an agent a person started here can: a helper is a paid run";
  if (m.lead) return "a helper can't call in helpers of its own";
  if (m.helpers >= MAX_HELPERS) return `at most ${MAX_HELPERS} helpers per ask`;
  if (crewOn(m.boardId).length >= MAX_CREW_PER_BOARD) return `this board already has ${MAX_CREW_PER_BOARD} agents working`;
  return null;
}

/** the few words a cursor shows for a tool step */
export function describeStep(name: string, input: Record<string, unknown>, boardId?: string): string {
  describing = name;
  const q = (k: string) => (typeof input[k] === "string" ? String(input[k]).slice(0, 40) : "");
  /** a card's name, not its id (a real model wires by ids) */
  const named = (k: string) => {
    const ref = q(k);
    if (!boardId || !ref) return ref;
    const { doc } = getBoard(boardId);
    const o = boardMaps(doc).objects.get(ref);
    if (!o) return ref;
    // a Text has no name of its own: it goes by its words, and a card with neither by what it is
    const words = o.kind === "note" ? noteTextOf(doc, o).replace(/\s+/g, " ").trim() : "";
    const own = "name" in o && typeof o.name === "string" ? o.name.trim() : "";
    return (own && own !== ref ? own : words || own || ref).slice(0, 40);
  };
  switch (name) {
    case "read_board":
      return "reading the board";
    case "read_card":
      return named("id") ? `reading “${named("id")}”` : "reading a card";
    case "search_tools":
      return "looking for a tool";
    case "run_code":
      return "running a script";
    case "search":
      return `searching “${q("query")}”`;
    case "company":
      return input.connector ? `reading ${q("connector")}` : "reading the company";
    case "add_section":
      return `making section “${q("name")}”`;
    case "rename_section":
      return `renaming to “${q("name")}”`;
    case "swap_sections":
      return "reordering sections";
    case "copy_card":
      return named("id") ? `copying “${named("id")}”${input.section ? ` to ${q("section")}` : ""}` : "copying a card";
    case "add_note":
      return `writing “${q("title")}”`;
    case "add_text":
      return `setting “${q("text")}”`;
    case "add_table":
      return `making table “${q("name")}”`;
    case "add_panel":
      return input.panel === "connector" ? `hooking up ${q("name") || q("connector")}` : `opening ${q("name")}`;
    case "connect":
      return `wiring ${named("from_panel")} → ${named("to_panel")}`;
    case "update_card":
      return input.section ? `moving ${named("id") ? `“${named("id")}”` : "it"} to ${q("section")}` : named("id") ? `changing “${named("id")}”` : "tidying a card";
    case "move_cards":
      return `moving ${Array.isArray(input.ids) ? input.ids.length : "some"} cards to ${q("section")}`;
    case "arrange_section":
      return "arranging the section";
    case "delete_card":
      return named("id") ? `removing “${named("id")}”` : "removing a card";
    case "bring_view":
      return "showing you";
    case "call_in_help":
      return "calling in help";
    case "focus":
      return q("note") || "pointing";
    case "set_plan":
      return "planning";
    case "find_images":
      return `finding images of ${q("query")}`;
    case "lay_out":
      return "laying out a page";
    case "lay_columns":
      return "laying the grid out in columns";
    case "space_sections":
      return "setting the room between sections";
    case "add_chart":
      return `drawing “${q("name")}”`;
    case "size_card":
      return named("id") ? `placing “${named("id")}”` : "placing a card";
    case "cut_out_picture":
      return input.put_back ? "putting a picture's background back" : "taking a picture out of its background";
    case "set_cells":
      return named("table") ? `writing in “${named("table")}”` : "writing in a table";
    case "place_file":
      return `placing a file${input.section ? ` in ${q("section")}` : ""}`;
    case "open_huddle":
      return `opening a huddle${input.name ? ` “${q("name")}”` : ""}`;
    case "say":
      return "speaking";
    case "take_seat":
      return "taking a seat";
    case "write_digest":
      return "writing the daily digest";
    case "crew_work":
      return "checking the crew's work";
    case "concurrent_work":
      return "seeing who else is at work";
    case "machine_run":
      return `asking to run ${q("command")}`;
    case "desktop_screenshot":
      return `looking at ${q("machine")}'s desktop`;
    case "desktop_mouse":
    case "desktop_type":
    case "desktop_key":
      return `using ${q("machine")}'s desktop`;
    case "found_city":
      return `founding “${q("name")}”`;
    case "read_city":
      return `walking round “${named("card")}”`;
    case "build_in_city": {
      const items = Array.isArray(input.items) ? (input.items as Array<{ name?: unknown }>) : [];
      const first = typeof items[0]?.name === "string" ? items[0].name.slice(0, 40) : "";
      return items.length > 1 ? `building “${first}” and ${items.length - 1} more` : `building “${first}”`;
    }
    case "set_city_project":
      return input.project ? `putting “${q("project")}” on the desks` : "clearing a desk";
    case "remember_in_city":
      return "keeping a memory";
    case "keep_custom":
      return input.name ? `proposing “${q("name")}”` : "keeping a custom";
    case "link_cities":
      return `opening a way from ${named("from")} to ${named("to")}`;
    default:
      return name.replace(/_/g, " ");
  }
}

/** which card or section a step is about, before it runs (creations aim at their section) */
export function stepTarget(boardId: string, name: string, input: Record<string, unknown>): CrewTarget | null {
  const s = (k: string) => (typeof input[k] === "string" ? (input[k] as string) : undefined);
  if (name === "connect") return resolveTarget(boardId, s("to_panel"));
  if (name === "bring_view") return null; // the tool aims itself
  if (name.endsWith("_city") || name === "keep_custom" || name === "set_city_project") return resolveTarget(boardId, s("card") ?? s("section") ?? null);
  if (name === "link_cities") return resolveTarget(boardId, s("to"));
  if (name === "machine_run" || name.startsWith("desktop_")) {
    // by card id, or by the machine's name
    const ref = s("machine");
    const card = ref ? [...boardMaps(getBoard(boardId).doc).objects.values()].find((o) => o.kind === "panel" && o.panel === "machine" && (o.id === ref || o.machine?.name === ref.toLowerCase() || o.name.toLowerCase() === ref.toLowerCase())) : undefined;
    return card ? { id: card.id, kind: "object" } : null;
  }
  return resolveTarget(boardId, s("id") ?? s("object_id") ?? s("panel") ?? s("section") ?? null);
}

/** for tests */
export function _resetCrew() {
  for (const m of [...members.values()]) leaveCrew(m, "done", 0);
}
