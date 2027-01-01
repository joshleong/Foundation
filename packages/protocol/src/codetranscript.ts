/**
 * What was said in a coding session on this computer (2026-12-31, Josh: "when we click on an agent in the city, we are
 * able to load the chat session, and details on that, his chain of thought and what he or she is working on"): its
 * words, its thoughts where its tool keeps them in the open, and each step it took, a page at a time from the end.
 * Read from the tool's own records by the person they belong to, on their computer; never written to a grid.
 */
import type { CodeSession } from "./codesessions.ts";

export interface CodeItem {
  kind: "user" | "assistant" | "reasoning" | "tool" | "error";
  /** the words; for a step, what it was done to */
  text: string;
  /** ms; 0 when the tool doesn't say */
  at: number;
  /** a step's tool, in words */
  tool?: string;
  /** false once a step has failed, true once it is known to have worked */
  ok?: boolean;
}
export interface CodeStep {
  text: string;
  status: "pending" | "active" | "done";
}
export interface CodeTranscript {
  session: CodeSession;
  /** oldest first */
  items: CodeItem[];
  /** ask with this for what came before; null at the beginning */
  before: number | null;
  model?: string;
  /** its own list of steps, as it last stood */
  plan: CodeStep[] | null;
  /** a pull request it opened, the last one */
  pr?: string;
  /** thoughts on this page that its tool keeps sealed: they were had, and can't be read */
  sealed: number;
}

const DONE = new Set(["completed", "complete", "done"]);
const ACTIVE = new Set(["in_progress", "active", "inProgress"]);
/** an agent's list of steps after one more call to the tool it keeps it with; every tool here has one, and they differ only in names */
export function planAfter(plan: CodeStep[] | null, input: unknown): CodeStep[] | null {
  if (!input || typeof input !== "object") return plan;
  const i = input as Record<string, unknown>;
  const list = [i.items, i.todos, i.plan, i.steps].find(Array.isArray) as unknown[] | undefined;
  if (list) {
    const next = list.flatMap((x): CodeStep[] => {
      const o = (x ?? {}) as Record<string, unknown>;
      const text = [o.content, o.step, o.text, o.title].find((t) => typeof t === "string") as string | undefined;
      const s = String(o.status ?? "");
      return text?.trim() ? [{ text: text.trim().slice(0, 200), status: DONE.has(s) ? "done" : ACTIVE.has(s) ? "active" : "pending" }] : [];
    });
    return next.length ? next : plan;
  }
  if (!plan) return null;
  const next = plan.map((s) => ({ ...s }));
  if (i.advance === true) {
    const at = next.findIndex((s) => s.status === "active");
    if (at >= 0) next[at].status = "done";
    const to = next.find((s) => s.status === "pending");
    if (to) to.status = "active";
  }
  if (Array.isArray(i.done)) for (const n of i.done) if (next[Number(n) - 1]) next[Number(n) - 1].status = "done";
  if (typeof i.start === "number" && next[i.start - 1]) next[i.start - 1].status = "active";
  return next;
}
