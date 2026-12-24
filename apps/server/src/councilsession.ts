/**
 * A council in dialog (plan *council-dialog*, 2026-12-05; the shape and the method are protocol `council.ts`). A
 * person's one press starts a session on a council: the server drives its phases through `runAgent`, as a council
 * line does, and keeps each turn tied to its run by id.
 *
 * What holds:
 *  - only a person at their browser who may change the grid starts one (`requirePerson` at the route); no timer, agent,
 *    bearer or service token can; the press is the authorization for at most `maxTurns` runs, and every run the
 *    session starts counts (a failed or stopped one too); a harness it can't count or stop (a T3 thread) is skipped;
 *  - what a seat is and runs on is the server's (the seat's kind and model, as for a council line), never the request's;
 *  - only build and rework turns change the grid: every other turn's run reads only (crew.ts `councilTurn`, refused
 *    in tools.ts `runTool`), and no turn calls in help;
 *  - a turn's words reach others on the grid by the timeline's rule (`answerFor`); a turn given words that were
 *    withheld from the grid is marked private before it starts, so nothing private re-surfaces through a second agent;
 *  - one running session per place; `request_id` replays; it ends on Stop (the starter or an admin), on a failed lead
 *    turn, at its bound, or at its wall-clock cap, and never loops; a server restart stops the sessions it was driving.
 */

import { randomBytes } from "node:crypto";
import {
  GRID_PLACE,
  ROLES,
  boardMaps,
  clampTurns,
  fullRuns,
  nextPhase,
  parseProof,
  parseRejected,
  parseVerdict,
  phaseOf,
  phasePrompt,
  phaseSeats,
  postedAgentsOf,
  runsUsed,
  seatsFor,
  DEFAULT_TURNS,
  type AgentEvent,
  type CouncilCast,
  type CouncilCastSeat,
  type CouncilPhaseId,
  type CouncilSession,
  type CouncilSessionState,
  type CouncilTurn,
  type CouncilTurnState,
  type CouncilVerdict,
  type UserInfo,
} from "@foundation/protocol";
import { all, db, one, run } from "./db.ts";
import { HttpError } from "./http.ts";
import { getBoard } from "./boards.ts";
import { addCouncilLine } from "./council.ts";
import { followRun, startRun, stopRun } from "./agent.ts";
import { seatKind } from "./posted.ts";
import { findSeat } from "./seats.ts";
import { answerFor } from "./timeline.ts";
import { audit } from "./audit.ts";
import { MAX_CREW_PER_BOARD, crewOn } from "./crew.ts";

db.exec(`
create table if not exists council_sessions (
  id text primary key,
  board_id text not null,
  place text not null,
  line_id text not null,
  ask text not null,
  by_user text not null,
  by_name text not null,
  request_id text,
  state text not null,
  note text,
  max_turns integer not null,
  reworked integer not null default 0,
  cast_json text not null,
  proof text,
  proof_turn integer,
  disputed_json text not null default '[]',
  disputed_turn integer,
  started_at integer not null,
  ended_at integer
);
create index if not exists council_sessions_place on council_sessions (board_id, place, started_at);
create unique index if not exists council_sessions_request on council_sessions (board_id, by_user, request_id);
create table if not exists council_turns (
  session_id text not null,
  n integer not null,
  phase text not null,
  role text not null,
  seat_id text not null,
  seat_name text not null,
  provider text,
  run_id text,
  agent_session text,
  depends_json text not null default '[]',
  state text not null,
  private integer not null default 0,
  reason text,
  verdict_json text,
  at integer not null,
  primary key (session_id, n)
);
`);

const ENDED = ["done", "stopped", "failed"];
const isEnded = (s: string) => ENDED.includes(s);

/** the wall-clock cap on one session (FOUNDATION_COUNCIL_MAX_MS; 30 minutes) */
function maxMs() {
  const v = Number(process.env.FOUNDATION_COUNCIL_MAX_MS ?? "1800000");
  return Number.isFinite(v) && v > 0 ? v : 1_800_000;
}

interface SessionRow {
  id: string;
  board_id: string;
  place: string;
  line_id: string;
  ask: string;
  by_user: string;
  by_name: string;
  state: string;
  note: string | null;
  max_turns: number;
  reworked: number;
  cast_json: string;
  proof: string | null;
  proof_turn: number | null;
  disputed_json: string;
  disputed_turn: number | null;
  started_at: number;
  ended_at: number | null;
}

interface TurnRow {
  session_id: string;
  n: number;
  phase: string;
  role: string;
  seat_id: string;
  seat_name: string;
  provider: string | null;
  run_id: string | null;
  agent_session: string | null;
  depends_json: string;
  state: string;
  private: number;
  reason: string | null;
  verdict_json: string | null;
}

const clean = (s: unknown, max: number) => (typeof s === "string" ? s.trim().slice(0, max) : "");
/** the agents map names the grid's council "*"; its conversation names it "board" */
const seatPlace = (place: string) => (place === "board" ? GRID_PLACE : place);

/** who plays what on a place's council now: what the sheet shows before the press, and what a session is cast with */
export function castOf(boardId: string, place: string): CouncilCast {
  const seats = postedAgentsOf(getBoard(boardId).doc, seatPlace(place))
    .filter((p) => p.id)
    .map((p) => ({ id: p.id!, name: p.alias ?? p.name, provider: p.provider, kind: seatKind(p), ...(p.role ? { role: p.role } : {}) }));
  return seatsFor(seats);
}

/** what a session on this place would be: its cast, and how many runs it may take */
export function sessionPlan(boardId: string, place: string) {
  const cast = castOf(boardId, place);
  return { cast, runs: fullRuns(cast), maxTurns: DEFAULT_TURNS };
}

export interface StartInput {
  place?: unknown;
  ask?: unknown;
  maxTurns?: unknown;
  request_id?: unknown;
}

/** a person starts a session (the route has checked it is a person at a browser who may change the grid) */
export function startSession(boardId: string, user: UserInfo, input: StartInput): CouncilSession {
  const place = clean(input.place, 120) || "board";
  if (place !== "board" && !boardMaps(getBoard(boardId).doc).sections.has(place)) throw new HttpError(404, "No such section on this grid");
  const ask = clean(input.ask, 4000);
  if (!ask) throw new HttpError(400, "Say what the council should work on");
  const requestId = clean(input.request_id, 120) || null;
  if (requestId) {
    const had = one<SessionRow>("select * from council_sessions where board_id = ? and by_user = ? and request_id = ?", boardId, user.id, requestId);
    if (had) return sessionFor(had, user);
  }
  const busy = one<{ id: string }>(`select id from council_sessions where board_id = ? and place = ? and state not in ('done', 'stopped', 'failed')`, boardId, place);
  if (busy) throw new HttpError(409, "A session is already running on this council: stop it, or wait for it to end.");
  const cast = castOf(boardId, place);
  if (!cast.lead) throw new HttpError(400, "Seat at least one agent on this council first: the first seat leads when none has the lead's role.");
  const maxTurns = clampTurns(input.maxTurns ?? DEFAULT_TURNS);
  const line = addCouncilLine(boardId, user, { place, text: ask, to: [], ...(requestId ? { request_id: `session:${requestId}` } : {}) });
  const id = `cs_${randomBytes(8).toString("hex")}`;
  run(
    "insert into council_sessions (id, board_id, place, line_id, ask, by_user, by_name, request_id, state, max_turns, cast_json, started_at) values (?, ?, ?, ?, ?, ?, ?, ?, 'frame', ?, ?, ?)",
    id, boardId, place, line.id, ask, user.id, user.name, requestId, maxTurns, JSON.stringify(cast), Date.now(),
  );
  audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, board_id: boardId, door: "route", action: "council.session.start", target: id, decision: "allowed", approved_by: user.id, result: "ok" });
  void drive(id, user);
  return sessionFor(one<SessionRow>("select * from council_sessions where id = ?", id)!, user);
}

// ---------- the driver ----------

interface Driving {
  stopped: boolean;
  /** the runs at work now: what Stop ends */
  runs: Set<string>;
  user: UserInfo;
  /** the full words of each answered turn, for the turns after it (never served: readers get answerFor) */
  words: Map<number, string>;
  /** each seat's own conversation in this session */
  agentSessions: Map<string, string>;
}
const driving = new Map<string, Driving>();

const loadSession = (id: string) => one<SessionRow>("select * from council_sessions where id = ?", id);
const loadTurns = (id: string) => all<TurnRow>("select * from council_turns where session_id = ? order by n", id);

function setState(id: string, state: CouncilSessionState, note?: string) {
  const end = isEnded(state) ? Date.now() : null;
  run(`update council_sessions set state = ?, note = coalesce(?, note), ended_at = coalesce(?, ended_at) where id = ? and state not in ('done', 'stopped', 'failed')`, state, note ?? null, end, id);
}

function addTurn(sessionId: string, t: { phase: CouncilPhaseId; seat: CouncilCastSeat | null; state: CouncilTurnState; dependsOn?: number[]; private?: boolean; reason?: string }): number {
  const n = (one<{ n: number }>("select max(n) as n from council_turns where session_id = ?", sessionId)?.n ?? 0) + 1;
  run(
    "insert into council_turns (session_id, n, phase, role, seat_id, seat_name, provider, depends_json, state, private, reason, at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    sessionId, n, t.phase, phaseOf(t.phase).role, t.seat?.id ?? "", t.seat?.name ?? "", t.seat?.provider ?? null, JSON.stringify(t.dependsOn ?? []), t.state, t.private ? 1 : 0, t.reason ?? null, Date.now(),
  );
  return n;
}

/** the session as the state machine reads it: its turns' states and verdicts */
function machineView(s: SessionRow): Pick<CouncilSession, "state" | "turns" | "reworked" | "maxTurns" | "cast"> {
  return {
    state: s.state as CouncilSessionState,
    reworked: Boolean(s.reworked),
    maxTurns: s.max_turns,
    cast: JSON.parse(s.cast_json) as CouncilCast,
    turns: loadTurns(s.id).map((t) => ({ ...turnBase(t), ...(t.verdict_json ? { verdict: JSON.parse(t.verdict_json) as CouncilVerdict } : {}) })),
  };
}

async function drive(id: string, user: UserInfo) {
  const d: Driving = { stopped: false, runs: new Set(), user, words: new Map(), agentSessions: new Map() };
  driving.set(id, d);
  const cap = setTimeout(() => void stopDriving(id, `It ran out of time: a session runs at most ${Math.round(maxMs() / 60_000)} minutes.`), maxMs());
  cap.unref?.();
  try {
    for (let guard = 0; guard < 16 && !d.stopped; guard++) {
      const s = loadSession(id);
      if (!s || isEnded(s.state)) return;
      const phase = s.state as CouncilPhaseId;
      const p = phaseOf(phase);
      const view = machineView(s);
      const seats = phaseSeats(phase, view.cast);
      if (!seats.length) {
        addTurn(id, { phase, seat: null, state: "skipped", reason: `No ${ROLES[p.role].label.toLowerCase()} on this council, so ${p.label.toLowerCase()} was skipped.` });
      } else {
        if (runsUsed(view) + seats.length > s.max_turns) return setState(id, "done", `It ended at its bound of ${s.max_turns} runs, before ${p.label.toLowerCase()}.`);
        // the turn before's cursors stay on the grid a moment after they finish: wait for room for this phase's
        for (let i = 0; i < 40 && !d.stopped && crewOn(s.board_id).filter((m) => !m.guest).length + seats.length > MAX_CREW_PER_BOARD; i++) await new Promise((r) => setTimeout(r, 100));
        await Promise.all(seats.map((seat) => takeTurn(s, d, phase, seat)));
        if (d.stopped) return;
        const mine = loadTurns(id).filter((t) => t.phase === phase && seats.some((x) => x.id === t.seat_id));
        const latest = mine.slice(-seats.length);
        if (p.role === "lead" && !latest.some((t) => t.state === "answered")) return setState(id, "failed", `The lead's ${p.label.toLowerCase()} turn failed${latest[0]?.reason ? `: ${latest[0].reason}` : ""}.`);
        keepWhatWasSaid(s, phase, latest);
      }
      const next = nextPhase(machineView(loadSession(id)!));
      setState(id, next);
    }
  } catch (e) {
    setState(id, "failed", `The session hit an error: ${(e as Error).message}`);
  } finally {
    clearTimeout(cap);
    driving.delete(id);
  }
}

/** the lead's proof (frame, or a changed one in revise), the objections it rejected, and a rework taken */
function keepWhatWasSaid(s: SessionRow, phase: CouncilPhaseId, turns: TurnRow[]) {
  const d = driving.get(s.id);
  const t = turns[0];
  const words = t && d ? (d.words.get(t.n) ?? "") : "";
  if ((phase === "frame" || phase === "revise") && t) {
    const proof = parseProof(words);
    if (proof) run("update council_sessions set proof = ?, proof_turn = ? where id = ?", proof, t.n, s.id);
  }
  if (phase === "revise" && t) run("update council_sessions set disputed_json = ?, disputed_turn = ? where id = ?", JSON.stringify(parseRejected(words)), t.n, s.id);
  if (phase === "rework") run("update council_sessions set reworked = 1 where id = ?", s.id);
}

async function takeTurn(s: SessionRow, d: Driving, phase: CouncilPhaseId, cast: CouncilCastSeat) {
  const p = phaseOf(phase);
  // the seat as the server has it now: what it runs as and on is its own, never the request's
  const seat = findSeat(s.board_id, { seat: cast.id });
  if (!seat) return void addTurn(s.id, { phase, seat: cast, state: "skipped", reason: `${cast.name} was taken off the council.` });
  const kind = seatKind(seat);
  if (kind === "t3") return void addTurn(s.id, { phase, seat: cast, state: "skipped", reason: `${cast.name} runs in T3's own thread: the session can't count or stop that run, or read its answer back, so its turn is skipped.` });
  // the earlier turns' words go to this run; if any was withheld from the grid, so is everything this run says
  const turns = loadTurns(s.id);
  const earlier = turns.filter((t) => t.state === "answered" && d.words.has(t.n));
  const fedPrivate = earlier.some((t) => t.private);
  const view = machineView(s);
  const review = [...view.turns].reverse().find((t) => t.phase === "review" && t.verdict)?.verdict;
  const proof = loadSession(s.id)?.proof ?? undefined;
  const prompt = phasePrompt(phase, {
    ask: s.ask,
    seat: cast.name,
    cast: view.cast,
    earlier: earlier.map((t) => ({ n: t.n, phase: t.phase as CouncilPhaseId, role: t.role as CouncilTurn["role"], name: t.seat_name, text: d.words.get(t.n)! })),
    ...(review ? { review } : {}),
    ...(proof ? { proof } : {}),
  });
  const n = addTurn(s.id, { phase, seat: cast, state: "working", dependsOn: earlier.map((t) => t.n), private: fedPrivate });
  if (!d.agentSessions.has(cast.id)) d.agentSessions.set(cast.id, `ses_${randomBytes(6).toString("hex")}`);
  const agentSession = d.agentSessions.get(cast.id)!;
  const section = s.place === "board" ? null : s.place;
  const r = startRun({ boardId: s.board_id, user: d.user, prompt, kind, model: seat.model, session: agentSession, seatId: seat.id, as: seat.alias ?? seat.name, section, council: { reads: !p.writes, private: fedPrivate } });
  run("update council_turns set run_id = ?, agent_session = ? where session_id = ? and n = ?", r.id, agentSession, s.id, n);
  d.runs.add(r.id);
  // a Stop pressed while this run was being started reaches it too
  if (d.stopped) stopRun(r.id, d.user.id);
  await new Promise<void>((done) => {
    if (!followRun(r.id, d.user.id, () => undefined, done)) done();
  });
  d.runs.delete(r.id);
  const text = r.events
    .filter((e): e is Extract<AgentEvent, { type: "text" }> => e.type === "text")
    .map((e) => e.text)
    .join("")
    .trim();
  const error = r.events.find((e): e is Extract<AgentEvent, { type: "error" }> => e.type === "error")?.message;
  const stopped = r.ctrl.signal.aborted;
  const state: CouncilTurnState = stopped ? "none" : error ? "failed" : text ? "answered" : "none";
  if (state === "answered") d.words.set(n, text);
  const verdict = phase === "review" && state === "answered" ? parseVerdict(text) : null;
  run(
    "update council_turns set state = ?, private = ?, reason = ?, verdict_json = ? where session_id = ? and n = ?",
    state, r.private || fedPrivate ? 1 : 0, stopped ? "Stopped." : error ? error.slice(0, 400) : null, verdict ? JSON.stringify(verdict) : null, s.id, n,
  );
}

/** end a session's runs and the session (Stop, or its wall-clock cap) */
function stopDriving(id: string, note: string) {
  const s = loadSession(id);
  if (!s || isEnded(s.state)) return;
  setState(id, "stopped", note);
  const d = driving.get(id);
  if (!d) return;
  d.stopped = true;
  for (const runId of d.runs) stopRun(runId, d.user.id);
}

/** Stop: the person who started it, or an admin */
export function stopSession(boardId: string, id: string, user: UserInfo): CouncilSession {
  const s = one<SessionRow>("select * from council_sessions where id = ? and board_id = ?", id, boardId);
  if (!s) throw new HttpError(404, "No such session on this grid");
  if (s.by_user !== user.id && user.role !== "admin") throw new HttpError(403, "Only the person who started it, or an admin, stops a session.");
  if (!isEnded(s.state)) {
    stopDriving(id, `Stopped by ${user.name}.`);
    audit({ actor_kind: "person", actor_id: user.id, actor_name: user.name, board_id: boardId, door: "route", action: "council.session.stop", target: id, decision: "allowed", result: "ok" });
  }
  return sessionFor(loadSession(id)!, user);
}

/** a server that stopped can't go on driving: its sessions' runs are gone (agent.ts settleOrphanRuns) */
export function settleCouncilSessions(): number {
  const now = Date.now();
  const open = all<{ id: string }>(`select id from council_sessions where state not in ('done', 'stopped', 'failed')`);
  for (const s of open) {
    run("update council_sessions set state = 'stopped', note = 'the server restarted', ended_at = ? where id = ?", now, s.id);
    run("update council_turns set state = 'none', reason = 'the server restarted' where session_id = ? and state in ('waiting', 'working')", s.id);
  }
  return open.length;
}

// ---------- reading ----------

function turnBase(t: TurnRow): CouncilTurn {
  return {
    session: t.session_id,
    n: t.n,
    phase: t.phase as CouncilPhaseId,
    role: t.role as CouncilTurn["role"],
    seat: t.seat_id,
    name: t.seat_name,
    ...(t.provider ? { provider: t.provider } : {}),
    ...(t.run_id ? { runId: t.run_id } : {}),
    dependsOn: JSON.parse(t.depends_json) as number[],
    state: t.state as CouncilTurnState,
    private: Boolean(t.private),
    ...(t.reason ? { reason: t.reason } : {}),
  };
}

/** a turn as this reader may have it: its words by answerFor; a withheld review keeps its score, not its reasons */
function turnFor(t: TurnRow, reader: UserInfo, starter: string): CouncilTurn {
  const base = turnBase(t);
  let text: string | undefined;
  let withheld: string | undefined;
  if (t.run_id && t.state === "answered") {
    const a = answerFor(t.run_id, reader);
    text = a.text;
    withheld = a.withheld;
  }
  const hidden = Boolean(withheld) || (base.private && reader.id !== starter);
  let verdict: CouncilVerdict | undefined;
  if (t.verdict_json) {
    const v = JSON.parse(t.verdict_json) as CouncilVerdict;
    verdict = hidden ? { score: v.score, sendBack: v.sendBack, reasons: [], proofRun: v.proofRun, ...(v.proofPassed === undefined ? {} : { proofPassed: v.proofPassed }) } : v;
  }
  return {
    ...base,
    ...(text && !hidden ? { text } : {}),
    ...(hidden ? { withheld: withheld ?? "It was given words only its person reads: only they read its answer" } : {}),
    ...(verdict ? { verdict } : {}),
    // the seat's own conversation opens only for the person it worked for
    ...(t.agent_session && reader.id === starter ? { agentSession: t.agent_session } : {}),
  };
}

function sessionFor(s: SessionRow, reader: UserInfo): CouncilSession {
  const rows = loadTurns(s.id);
  const mine = s.by_user === reader.id;
  // the proof and the rejected objections are the lead's words: withheld with the turn they came from
  const open = (n: number | null) => n === null || mine || !rows.find((t) => t.n === n)?.private;
  return {
    id: s.id,
    board: s.board_id,
    place: s.place,
    line: s.line_id,
    ask: s.ask,
    by: s.by_name,
    mine,
    state: s.state as CouncilSessionState,
    ...(s.note ? { note: s.note } : {}),
    cast: JSON.parse(s.cast_json) as CouncilCast,
    turns: rows.map((t) => turnFor(t, reader, s.by_user)),
    maxTurns: s.max_turns,
    reworked: Boolean(s.reworked),
    ...(s.proof && open(s.proof_turn) ? { proof: s.proof } : {}),
    disputed: open(s.disputed_turn) ? (JSON.parse(s.disputed_json) as string[]) : [],
    startedAt: s.started_at,
    ...(s.ended_at ? { endedAt: s.ended_at } : {}),
  };
}

/** a council's sessions on a grid, oldest first */
export function councilSessions(boardId: string, place: string, reader: UserInfo, limit = 20): CouncilSession[] {
  const rows = all<SessionRow>("select * from council_sessions where board_id = ? and place = ? order by started_at desc limit ?", boardId, place, Math.max(1, Math.min(50, limit)));
  return rows.reverse().map((r) => sessionFor(r, reader));
}

export function councilSession(boardId: string, id: string, reader: UserInfo): CouncilSession {
  const s = one<SessionRow>("select * from council_sessions where id = ? and board_id = ?", id, boardId);
  if (!s) throw new HttpError(404, "No such session on this grid");
  return sessionFor(s, reader);
}
