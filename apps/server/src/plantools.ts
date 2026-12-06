/**
 * The plan on the one tool surface (tools.ts spreads PLAN_TOOLS into TOOLS): agents read Foundation's plan and the
 * feedback people left on its cards, and answer it. They take no board and write none.
 *
 * - read_plan and plan_feedback read only (READ_TOOLS).
 * - answer_plan_feedback writes a row of the server's (plangrid.ts), not a board: runTool still audits it, replays its
 *   request_id, and refuses it for an agent whose person can only view. Its author is the agent the call is (its
 *   actor), never a name the input gives.
 * - No tool moves a card or reaches GitHub: moving is an admin's own press, and sync is a person's (plan.ts).
 */

import { z } from "zod";
import { PLAN_BODY_CUT, PLAN_FEEDBACK_MAX, type PlanCard } from "@foundation/protocol";
import { HttpError } from "./http.ts";
import { readPlan } from "./plan.ts";
import { addFeedback, feedbackOf } from "./plangrid.ts";
import type { BoardTool } from "./tools.ts";

const def = <S extends z.ZodTypeAny>(t: BoardTool<S>): BoardTool => t as unknown as BoardTool;

const shownCard = (c: PlanCard, whole: boolean) => ({
  id: c.id,
  title: c.title,
  column: c.status,
  kind: c.kind,
  milestone: c.milestone,
  area: c.area,
  issue: c.issue ?? null,
  moved_since_sync: !!c.moved,
  body: whole || c.body.length <= PLAN_BODY_CUT ? c.body : `${c.body.slice(0, PLAN_BODY_CUT)}… (cut: read_plan with card: "${c.id}" for all of it)`,
});

export const PLAN_TOOLS: BoardTool[] = [
  def({
    name: "read_plan",
    description:
      "Read Foundation's own plan (docs/plan.json, the cards on GitHub): each card's id, title, column, kind, milestone, area, GitHub issue and body. Filter by column (status) or words (query); name one card to read its whole body. Before working a plan card, read its feedback with plan_feedback. Takes no board.",
    schema: z.object({
      status: z.string().optional().describe("a column id: needs-you, next, doing, review, backlog or done"),
      query: z.string().optional().describe("only cards whose title, body or area has these words, or #issue"),
      card: z.string().optional().describe("one card's id: its whole body"),
    }),
    run: (_ctx, { status, query, card }) => {
      const plan = readPlan();
      if (!plan) throw new HttpError(404, "There's no plan file on this server (docs/plan.json)");
      if (card) {
        const c = plan.cards.find((x) => x.id === card);
        if (!c) throw new HttpError(404, `No card "${card}" on the plan`);
        return shownCard(c, true);
      }
      const q = query?.trim().toLowerCase();
      const cards = plan.cards.filter(
        (c) => (!status || c.status === status) && (!q || `${c.title} ${c.body} ${c.area}`.toLowerCase().includes(q) || `#${c.issue ?? ""}` === q),
      );
      return { columns: plan.columns.map((c) => ({ id: c.id, name: c.name })), count: cards.length, cards: cards.map((c) => shownCard(c, false)) };
    },
  }),
  def({
    name: "plan_feedback",
    description:
      "The open feedback on one card of Foundation's plan: people's first (they outrank the card's body), then agents' answers, oldest first in each. Read it before working the card. Takes no board.",
    schema: z.object({ card: z.string().describe("the plan card's id") }),
    run: (_ctx, { card }) => {
      if (!readPlan()?.cards.some((c) => c.id === card)) throw new HttpError(404, `No card "${card}" on the plan`);
      const open = feedbackOf(card).filter((f) => !f.resolved_at);
      const row = (f: (typeof open)[number]) => ({ id: f.id, by: f.by_name, person: !!f.by_user, at: new Date(f.at).toISOString(), text: f.text, ...(f.file_id ? { voice_note: f.file_id } : {}) });
      return { card, people: open.filter((f) => f.by_user).map(row), agents: open.filter((f) => !f.by_user).map(row) };
    },
  }),
  def({
    name: "answer_plan_feedback",
    description: `Answer the feedback on one card of Foundation's plan: one reply, shown on the card under your name. Say what you did or will do about it. At most ${PLAN_FEEDBACK_MAX} characters. Pass a request_id so a retry doesn't answer twice. Takes no board; it can't move the card or post to GitHub.`,
    schema: z.object({
      card: z.string().describe("the plan card's id"),
      text: z.string().min(1).max(PLAN_FEEDBACK_MAX),
      request_id: z.string().min(1).max(120),
    }),
    run: (ctx, { card, text, request_id }) => {
      // a person pressing a tool themselves writes as themselves; any other caller is the agent it is
      const row = addFeedback({ kind: ctx.person ? "person" : "agent", userId: ctx.userId, name: ctx.actor }, card, { text, request_id });
      return { id: row.id, card, by: row.by_name, at: new Date(row.at).toISOString() };
    },
  }),
];
