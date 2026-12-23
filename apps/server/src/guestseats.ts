/**
 * An outside agent's own seat on a grid (2026-12-22, Josh: "getting our agent council into the grid and building
 * things with us, and being able to replay their build … and show their work"; docs/agent-harness.md §6).
 *
 * An agent on a person's token (`?as=<name>`, HTTP or MCP) used to share one ring with every other: nobody could see
 * who was where, and a replay had one "agent" doing everything. `take_seat` gives it a cursor, a colour, a plan and an
 * `agent.run` span of its own; every later call from the same person's token under that name acts from the seat, until
 * `leave_seat` or a quiet stretch. `say` is one line it chooses to say aloud about its work, kept on the timeline.
 *
 * What a seat does not change: who it is stays the session's ("<person>'s agent", the name it goes by a claim beside
 * it), what it may do stays the token's, and it spends nothing. It can't call in help (that starts a paid run) or
 * move a person's view: those belong to runs a person started here.
 */

import { randomBytes } from "node:crypto";
import { z } from "zod";
import { boardMaps } from "@foundation/protocol";
import { actorScope } from "./audit.ts";
import { getBoard } from "./boards.ts";
import { aim, crewOn, joinCrew, leaveCrew, resolveTarget, seatName, setPlan, setThought, type CrewMember } from "./crew.ts";
import { one } from "./db.ts";
import { HttpError } from "./http.ts";
import { recordEvent, runEnded, runStarted } from "./timeline.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";

interface Seat {
  key: string;
  member: CrewMember;
  run: Parameters<typeof runStarted>[0];
  timer: ReturnType<typeof setTimeout>;
}
const seats = new Map<string, Seat>();
export const SAY_CHARS = 280;

/** how long a seat stays with no call from its agent (a model may think for minutes between steps) */
const idleMs = () => {
  const v = Number(process.env.FOUNDATION_GUEST_IDLE_MS ?? "");
  return Number.isFinite(v) && v > 0 ? v : 15 * 60_000;
};
const keyOf = (ctx: Pick<ToolCtx, "boardId" | "userId">, name: string) => `${ctx.boardId}\n${ctx.userId}\n${name}`;

function empty(s: Seat, how: "done" | "stopped") {
  if (seats.get(s.key) !== s) return;
  seats.delete(s.key);
  clearTimeout(s.timer);
  runEnded({ ...s.run, answered: false, private: Boolean(s.member.private) });
  leaveCrew(s.member, how);
}

function stay(s: Seat) {
  clearTimeout(s.timer);
  // the timer is the server's, never the request's: nothing it does later is credited to this call
  s.timer = actorScope.exit(() => setTimeout(() => empty(s, "stopped"), idleMs()));
  s.timer.unref?.();
}

/** the call, acting from its agent's seat when it has one (runTool, every door). A person's call and a crew run's are left alone */
export function fromSeat(ctx: ToolCtx): ToolCtx {
  if (ctx.person || ctx.crew || !ctx.as) return ctx;
  const s = seats.get(keyOf(ctx, ctx.as));
  if (!s) return ctx;
  if (s.member.left) {
    seats.delete(s.key);
    clearTimeout(s.timer);
    return ctx;
  }
  stay(s);
  return { ...ctx, crew: s.member.id };
}

export function _emptySeats() {
  for (const s of [...seats.values()]) empty(s, "stopped");
}

export function guestTools(crewMember: (id: string | undefined) => CrewMember | undefined): BoardTool[] {
  const mine = (ctx: ToolCtx) => {
    const m = crewMember(ctx.crew);
    if (!m) throw new HttpError(400, "Take a seat first: take_seat gives you a cursor and a name on this grid (call it with ?as=<your name> on your address).");
    return m;
  };
  const steps = z.array(z.union([z.string().min(1).max(120).transform((text) => ({ text, status: "pending" as const })), z.object({ text: z.string().min(1).max(120), status: z.enum(["pending", "active", "done"]) })])).max(8);
  return [
    {
      name: "take_seat",
      description:
        "Take a seat on this grid as yourself: people see your own cursor, name and colour, what you are doing and your plan, and the grid's timeline keeps your stay so your work can be played back. For an agent on a person's token that goes by a name (`?as=<name>` on its address). Call it once before you start; every later call under that name acts from the seat. `task` is what you came to do, in a sentence. leave_seat when you finish.",
      schema: z.object({ task: z.string().trim().min(3).max(200), section: z.string().optional().describe("where you will work: your cursor starts there"), steps: steps.optional().describe("your plan, at most 8 steps"), request_id: z.string().optional() }),
      write: true,
      run: (ctx, i: { task: string; section?: string; steps?: Array<{ text: string; status: string }> }) => {
        if (ctx.person) throw new HttpError(400, "A person is already on the grid as themselves");
        const had = crewMember(ctx.crew);
        if (had) return { seat: had.id, name: had.name, already: true };
        const name = ctx.as && seatName(ctx.as);
        if (!name || name !== ctx.as) throw new HttpError(400, "Go by a plain name first: put ?as=<name> on your address (letters, digits, spaces; up to 24)");
        // a seat can't pass for someone: not a person's name here, nor an agent already at work
        if (one("select 1 from users where lower(name) = lower(?)", name)) throw new HttpError(409, `“${name}” is a person here: go by another name`);
        if (crewOn(ctx.boardId).some((m) => m.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, `An agent called “${name}” is already on this grid: go by another name`);
        const user = one<{ id: string; name: string }>("select id, name from users where id = ?", ctx.userId);
        if (!user) throw new HttpError(403, "Only an agent working for a person takes a seat");
        const runId = `seat_${randomBytes(8).toString("hex")}`;
        const member = joinCrew({ boardId: ctx.boardId, userId: user.id, userName: user.name, runId, task: i.task, name, via: "guest", guest: true });
        const at = i.section ? resolveTarget(ctx.boardId, i.section) : null;
        const run = { board: ctx.boardId, section: at?.kind === "section" ? at.id : null, runId, agent: { id: member.id, name: `${user.name}'s agent`, claim: name }, user };
        const s: Seat = { key: keyOf(ctx, name), member, run, timer: setTimeout(() => {}, 0) };
        seats.set(s.key, s);
        stay(s);
        runStarted(run);
        if (i.steps) setPlan(member, { goal: i.task, steps: i.steps });
        aim(member, at, "taking its seat", "read");
        return { seat: member.id, name: member.name, colour: member.hue };
      },
    },
    {
      name: "say",
      description: `Say one line aloud about your work (at most ${SAY_CHARS} characters): what you decided and why, what you found, what you left out. It shows over your head and is kept on the grid's timeline where you stand, so whoever plays the build back hears your reasoning. Everyone on the grid can read it: no secrets, nothing private. Say something when a person would want to know why, not at every step.`,
      schema: z.object({ text: z.string().trim().min(2).max(SAY_CHARS), about: z.string().optional().describe("a card or section it is about: your cursor goes there"), request_id: z.string().optional() }),
      write: true,
      run: (ctx, i: { text: string; about?: string }) => {
        const m = mine(ctx);
        // what a run read beyond the grid is its person's alone, and so are its words from then on (crew.ts markPrivate)
        if (m.private) return "not said: you have read beyond this grid, so your words stay with the person you work for";
        const t = i.about ? resolveTarget(ctx.boardId, i.about) : m.state.crew.target;
        if (i.about && !t) throw new HttpError(404, `nothing called “${i.about}” on this grid`);
        if (i.about) aim(m, t);
        setThought(m, i.text);
        const doc = boardMaps(getBoard(ctx.boardId).doc);
        const object = t?.kind === "object" && doc.objects.has(t.id) ? t.id : null;
        recordEvent({ board: ctx.boardId, section: object ? doc.objects.get(object)!.sectionId : t?.kind === "section" ? t.id : null, object, kind: "agent.say", actor: actorScope.getStore() ?? { kind: "agent", id: m.id, name: m.name }, text: i.text, data: { _by: m.userId } });
        return "said";
      },
    },
    {
      name: "leave_seat",
      description: "Leave your seat when your work here is finished: your cursor goes and the timeline closes your stay.",
      schema: z.object({ request_id: z.string().optional() }),
      write: true,
      run: (ctx) => {
        const m = mine(ctx);
        const s = [...seats.values()].find((x) => x.member === m);
        if (!s) throw new HttpError(400, "Only an outside agent's seat is left this way: a run here ends by itself");
        empty(s, "done");
        return "left";
      },
    },
  ];
}
