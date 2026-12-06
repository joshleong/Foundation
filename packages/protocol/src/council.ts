/**
 * A council in dialog (plan *council-dialog*, 2026-12-05). Josh: "Build this methodology into the Agent Council, they
 * should be in dialog with each other". A person's one press starts a session on a council: the lead frames the ask, a
 * challenger attacks its assumptions, the lead revises, the builders do the work on the grid, a reviewer checks it
 * against one proof someone else could run and may send it back once, and the lead consolidates.
 *
 * Pure: the roles, the phases as a table, the state machine over it, who speaks in each, and how a reviewer's verdict,
 * the lead's proof and the objections it rejected are read out of their words. The server (councilsession.ts) drives
 * it; the client draws it.
 */

export type CouncilRole = "lead" | "builder" | "challenger" | "reviewer";
export const COUNCIL_ROLES: CouncilRole[] = ["lead", "challenger", "builder", "reviewer"];

/** each role: its name, what it does in one sentence, and the glyph its chip carries */
export const ROLES: Record<CouncilRole, { label: string; does: string; glyph: string }> = {
  lead: { label: "Lead", does: "Frames the ask, answers the challenge, divides the work and brings it together.", glyph: "◆" },
  challenger: { label: "Challenger", does: "Attacks the plan's assumptions before anything is built; never builds.", glyph: "?" },
  builder: { label: "Builder", does: "Does its part of the work on the grid, and says what it ran and what that showed.", glyph: "▲" },
  reviewer: { label: "Reviewer", does: "Checks the work against the stated proof, scores it and may send it back once.", glyph: "✓" },
};

export const isCouncilRole = (v: unknown): v is CouncilRole => typeof v === "string" && (COUNCIL_ROLES as string[]).includes(v);

export type CouncilPhaseId = "frame" | "challenge" | "revise" | "build" | "review" | "rework" | "consolidate";
export type CouncilSessionState = CouncilPhaseId | "done" | "stopped" | "failed";

/** a seat as a session cast it: fixed when the person pressed Start (what they saw is what runs) */
export interface CouncilCastSeat {
  /** the seat's id on the council (posted.ts) */
  id: string;
  /** the name it goes by */
  name: string;
  provider: string;
  kind?: string;
}

export interface CouncilCast {
  lead: CouncilCastSeat | null;
  challengers: CouncilCastSeat[];
  builders: CouncilCastSeat[];
  reviewer: CouncilCastSeat | null;
}

export interface CouncilVerdict {
  /** 1..5; null when the reviewer's verdict couldn't be read */
  score: number | null;
  sendBack: boolean;
  reasons: string[];
  /** whether the reviewer ran the session's proof, what it showed, and whether it passed */
  proofRun: boolean;
  proofResult?: string;
  proofPassed?: boolean;
}

export type CouncilTurnState = "waiting" | "working" | "answered" | "none" | "skipped" | "failed";

export interface CouncilTurn {
  /** the session it is a turn of */
  session: string;
  n: number;
  phase: CouncilPhaseId;
  role: CouncilRole;
  /** the seat's id ("" for a phase nobody could play) */
  seat: string;
  /** the name the seat goes by */
  name: string;
  provider?: string;
  /** the run it is (agent_runs.id): a turn is tied to its run by id, never by its words or its time */
  runId?: string;
  /** the turns whose words went into its prompt */
  dependsOn: number[];
  state: CouncilTurnState;
  /** its run read beyond the grid, or was given words that had: its words are its person's alone */
  private: boolean;
  text?: string;
  withheld?: string;
  /** why it was skipped, failed or stopped */
  reason?: string;
  verdict?: CouncilVerdict;
  /** the seat's own conversation in this session: only for the person it worked for */
  agentSession?: string;
}

export interface CouncilSession {
  id: string;
  board: string;
  /** the council's place, as its conversation names it: "board" or a section id */
  place: string;
  /** the council line the ask was said as */
  line: string;
  ask: string;
  by: string;
  mine: boolean;
  state: CouncilSessionState;
  /** why it ended, when that isn't plain */
  note?: string;
  cast: CouncilCast;
  turns: CouncilTurn[];
  maxTurns: number;
  reworked: boolean;
  /** the one proof the lead named that someone else could run (withheld with its frame turn) */
  proof?: string;
  /** the objections the lead rejected, kept to the end (withheld with its revise turn) */
  disputed: string[];
  startedAt: number;
  endedAt?: number;
}

export const MIN_TURNS = 3;
export const MAX_TURNS = 12;
export const DEFAULT_TURNS = 8;
export const clampTurns = (v: unknown) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(MAX_TURNS, Math.max(MIN_TURNS, n)) : DEFAULT_TURNS;
};

/** what a phase's prompt is given */
export interface PhaseCtx {
  ask: string;
  /** who is speaking */
  seat: string;
  cast: CouncilCast;
  /** the earlier turns' words, as the server passes them on */
  earlier: Array<{ n: number; phase: CouncilPhaseId; role: CouncilRole; name: string; text: string }>;
  /** the review that sent the work back (a rework) */
  review?: CouncilVerdict;
  proof?: string;
}

/** Josh's method, his words, in his order: what the lead's framing carries */
export const THE_METHOD = [
  "1. Add what a top professional in this field would do here that I'm not asking for.",
  "2. Name the specific methods and tools they would use.",
  "4. Say what, other than you or me, would show the result is right. Then rewrite my prompt to ask for exactly that.",
  "5. You are the intelligent architect, designer and engineer, use sub-agents ... orchestrate them, divide the work for them and their capabilities, drive them to execute and test their jobs well, rate their work to your high standard, ask them to re-work things to your standard ... consolidate their work and bring cohesion and final check.",
  "5A. Use Astra by ChatGPT to challenge your assumptions of what can or cannot be done.",
].join("\n");

const names = (l: CouncilCastSeat[]) => (l.length ? l.map((s) => s.name).join(", ") : "nobody");
const castLine = (c: CouncilCast) => `The council: lead ${c.lead?.name ?? "nobody"}; challenger ${names(c.challengers)}; builders ${names(c.builders)}; reviewer ${c.reviewer?.name ?? "nobody"}.`;

export interface CouncilPhase {
  id: CouncilPhaseId;
  role: CouncilRole;
  label: string;
  /** only build and rework change the grid; every other turn only reads */
  writes: boolean;
  prompt(ctx: PhaseCtx): string;
}

/** the method, as a table: each phase, who plays it, whether it may write, and what it is asked */
export const PHASES: CouncilPhase[] = [
  {
    id: "frame",
    role: "lead",
    label: "Frame",
    writes: false,
    prompt: (c) =>
      [
        "You lead this council. The person's method, in their words:",
        THE_METHOD,
        "Now, for this ask, in this order:",
        "- Restate the goal in one sentence.",
        "- Add what a top professional would do here that wasn't asked for.",
        "- Name the specific methods and tools they would use.",
        "- Name ONE proof that someone other than the people and agents here could run: a test, a command, or a measurement on the grid. Write it on its own line as `Proof: <the proof>`.",
        "- Rewrite the ask to ask for exactly that.",
        `- Divide the work among the builders (${names(c.cast.builders)}) with a gate for each.`,
        "Do not build anything in this turn: it only reads.",
      ].join("\n"),
  },
  {
    id: "challenge",
    role: "challenger",
    label: "Challenge",
    writes: false,
    prompt: () =>
      [
        "You challenge the lead's plan before anything is built. Read the grid first.",
        "- Name the assumptions most likely to be wrong, each with what the code or the grid actually shows.",
        "- Propose the simpler or the stronger shape.",
        "- Rank the risks, worst first. Number each objection (1., 2., …).",
        "Do not build: this turn only reads.",
      ].join("\n"),
  },
  {
    id: "revise",
    role: "lead",
    label: "Revise",
    writes: false,
    prompt: () =>
      [
        "Answer each of the challenger's objections on its own line, as `Accepted: <objection> — <one reason>` or `Rejected: <objection> — <one reason>`.",
        "Then give the final plan: who builds what, the gate for each, and the proof (`Proof: …`) if it changed.",
        "This turn only reads.",
      ].join("\n"),
  },
  {
    id: "build",
    role: "builder",
    label: "Build",
    writes: true,
    prompt: (c) =>
      [
        `Do your part of the lead's plan on the grid with the tools, as ${c.seat}.`,
        c.cast.builders.length > 1 ? `Other builders work at the same time (${names(c.cast.builders.filter((b) => b.name !== c.seat))}): call concurrent_work before you change a card, and leave a card another builder is changing.` : "",
        "You can't call in help in a council turn: the session counts every run.",
        "Then say what you ran and what it showed, and what is not done.",
      ]
        .filter(Boolean)
        .join("\n"),
  },
  {
    id: "review",
    role: "reviewer",
    label: "Review",
    writes: false,
    prompt: (c) =>
      [
        `Review the builders' work against the stated proof${c.proof ? `: ${c.proof}` : " (the lead named none: say so)"}.`,
        "Run the proof if you can with the tools, and say whether you ran it and what it showed.",
        "Name what fails it. Score the work 1 to 5. Send it back (once) only if the proof fails or the work misses the plan.",
        'End with a fenced json block: ```json\n{"score": 1-5, "sendBack": true|false, "reasons": ["…"], "proofRun": true|false, "proofResult": "…", "proofPassed": true|false}\n```',
        "This turn only reads.",
      ].join("\n"),
  },
  {
    id: "rework",
    role: "builder",
    label: "Rework",
    writes: true,
    prompt: (c) =>
      [
        "The reviewer sent the work back. Fix only what the review named:",
        ...(c.review?.reasons.length ? c.review.reasons.map((r) => `- ${r}`) : ["- (the review named nothing readable: check its words below)"]),
        "Call concurrent_work before you change a card. Then say what you changed, what you ran and what it showed.",
      ].join("\n"),
  },
  {
    id: "consolidate",
    role: "lead",
    label: "Consolidate",
    writes: false,
    prompt: (c) =>
      [
        "Bring it together, in three parts: what is now true on the grid; what was checked and how; what is open.",
        `Repeat the proof${c.proof ? ` (${c.proof})` : ""} and whether it was run and passed, as the review said.`,
        "List the objections you rejected that still stand, as `Still disputed: …`.",
        "This turn only reads.",
      ].join("\n"),
  },
];

export const phaseOf = (id: CouncilPhaseId): CouncilPhase => PHASES.find((p) => p.id === id)!;

/** the first line of every turn's prompt: what the grid's activity and a run's task may show (never an earlier turn's words) */
export function turnHeader(phase: CouncilPhaseId, ask: string) {
  return `Council session · ${phase} · the ask: “${ask.replace(/\s+/g, " ").slice(0, 200)}”`;
}

/** a turn's whole prompt: its header, what the phase asks, the council, then the earlier turns' words */
export function phasePrompt(phase: CouncilPhaseId, ctx: PhaseCtx): string {
  const p = phaseOf(phase);
  const earlier = ctx.earlier.map((t) => `[${t.n} · ${t.phase} · ${t.name}, ${ROLES[t.role].label.toLowerCase()}]\n${t.text.slice(0, 3000)}`).join("\n\n");
  return [
    turnHeader(phase, ctx.ask),
    p.prompt(ctx),
    `You are ${ctx.seat}, the ${ROLES[p.role].label.toLowerCase()} in this turn. ${castLine(ctx.cast)}`,
    `The person's ask, in full:\n${ctx.ask}`,
    earlier ? `<council_so_far>\n${earlier}\n</council_so_far>` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Who plays what (pure). One lead: the seat with the role, else the first seat. Every challenger, every builder (a seat
 * with no role builds), one reviewer. The acting lead plays nothing else.
 */
export function seatsFor<S extends CouncilCastSeat & { role?: CouncilRole }>(seats: S[]): CouncilCast {
  const strip = (s: S): CouncilCastSeat => ({ id: s.id, name: s.name, provider: s.provider, ...(s.kind ? { kind: s.kind } : {}) });
  const lead = seats.find((s) => s.role === "lead") ?? seats[0] ?? null;
  const rest = seats.filter((s) => s !== lead);
  return {
    lead: lead ? strip(lead) : null,
    challengers: rest.filter((s) => s.role === "challenger").map(strip),
    builders: rest.filter((s) => !s.role || s.role === "builder").map(strip),
    reviewer: rest.find((s) => s.role === "reviewer") ? strip(rest.find((s) => s.role === "reviewer")!) : null,
  };
}

/** the seats that speak in a phase */
export function phaseSeats(phase: CouncilPhaseId, cast: CouncilCast): CouncilCastSeat[] {
  const role = phaseOf(phase).role;
  if (role === "lead") return cast.lead ? [cast.lead] : [];
  if (role === "challenger") return cast.challengers;
  if (role === "builder") return cast.builders;
  return cast.reviewer ? [cast.reviewer] : [];
}

/** how many runs a whole session would take on this cast, a rework included */
export function fullRuns(cast: CouncilCast): number {
  const order: CouncilPhaseId[] = ["frame", "challenge", "revise", "build", "review", "rework", "review", "consolidate"];
  return order.reduce((n, p) => n + phaseSeats(p, cast).length, 0);
}

/** the runs a session has started: every turn that wasn't skipped (a failed or stopped run still counts) */
export const runsUsed = (s: Pick<CouncilSession, "turns">) => s.turns.filter((t) => t.state !== "skipped").length;

/** what follows each phase; a review's next depends on its verdict */
const THEN: Record<CouncilPhaseId, (s: Pick<CouncilSession, "turns" | "reworked" | "maxTurns" | "cast">) => CouncilPhaseId> = {
  frame: () => "challenge",
  challenge: () => "revise",
  revise: () => "build",
  build: () => "review",
  review: (s) => {
    const last = [...s.turns].reverse().find((t) => t.phase === "review" && t.verdict);
    // at most one rework, and only when it, its review and the consolidation all still fit the bound
    const room = s.maxTurns - runsUsed(s) >= phaseSeats("rework", s.cast).length + phaseSeats("review", s.cast).length + phaseSeats("consolidate", s.cast).length;
    return last?.verdict?.sendBack && !s.reworked && s.cast.builders.length && room ? "rework" : "consolidate";
  },
  rework: () => "review",
  consolidate: () => "consolidate",
};

/** the state machine: what comes after the session's current phase ("done" after consolidate, or once ended) */
export function nextPhase(s: Pick<CouncilSession, "state" | "turns" | "reworked" | "maxTurns" | "cast">): CouncilSessionState {
  if (s.state === "done" || s.state === "stopped" || s.state === "failed") return s.state;
  if (s.state === "consolidate") return "done";
  return THEN[s.state](s);
}

// ---------- reading what the agents said ----------

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/** the reviewer's verdict, read leniently from the last fenced json block (or the last {…} that has a score) */
export function parseVerdict(text: string): CouncilVerdict {
  const none: CouncilVerdict = { score: null, sendBack: false, reasons: [], proofRun: false };
  const fences = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1]);
  const bare = [...text.matchAll(/\{[^{}]*"score"[^{}]*\}/g)].map((m) => m[0]);
  const raw = fences.at(-1) ?? bare.at(-1);
  if (!raw) return none;
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(raw.trim()) as Record<string, unknown>;
  } catch {
    return none;
  }
  if (!v || typeof v !== "object") return none;
  const n = Math.round(Number(v.score));
  const yes = (x: unknown) => x === true || x === "true" || x === "yes";
  const result = clip(v.proofResult, 400);
  return {
    score: Number.isFinite(n) && n >= 1 && n <= 5 ? n : null,
    sendBack: yes(v.sendBack),
    reasons: (Array.isArray(v.reasons) ? v.reasons : []).map((r) => clip(r, 300)).filter(Boolean).slice(0, 6),
    proofRun: yes(v.proofRun),
    ...(result ? { proofResult: result } : {}),
    ...(v.proofPassed === undefined ? {} : { proofPassed: yes(v.proofPassed) }),
  };
}

/** the proof the lead named: its last `Proof:` line */
export function parseProof(text: string): string | undefined {
  const lines = [...text.matchAll(/^[\s>*_-]*\**proof\**\s*:\**\s*(.+)$/gim)].map((m) => m[1].replace(/\*+$/g, "").trim()).filter(Boolean);
  return lines.at(-1)?.slice(0, 400);
}

/** the objections the lead rejected in its revise turn: each `Rejected: …` line */
export function parseRejected(text: string): string[] {
  return [...text.matchAll(/^[\s>*_-]*\**rejected\**\s*:\**\s*(.+)$/gim)].map((m) => m[1].trim().slice(0, 300)).filter(Boolean).slice(0, 12);
}

/** how the proof stands at the end, in plain words */
export function proofStanding(v: CouncilVerdict | undefined): "run: passed" | "run: failed" | "not run" {
  if (!v?.proofRun) return "not run";
  return v.proofPassed ? "run: passed" : "run: failed";
}
