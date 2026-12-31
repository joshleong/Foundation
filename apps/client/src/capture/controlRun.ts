/** What a run of Control is, and what of it is worth saying aloud. Nothing here talks to the shell (control.ts). */

export type StepKind = "look" | "think" | "say" | "act" | "refused" | "done";
export interface Step {
  /** seconds since it began */
  t: number;
  kind: StepKind;
  /** in plain words already: the engine's scripts say a step (crates/foundation-control/scripts/pace.rhai) */
  text: string;
}
export type ControlWho = "practice" | "claude";
/** nothing is touched, each step is asked, or it works by itself and asks where the rules say to */
export type Hands = "plan" | "each" | "free";
/** a step it may not take without a yes */
export interface Question {
  n: number;
  /** what it would do, with the words it would type */
  what: string;
  why: string;
}
export interface Run {
  id: string;
  /** when it began, in milliseconds */
  at: number;
  task: string;
  who: ControlWho;
  hands: Hands;
  state: "running" | "done" | "stopped" | "failed";
  /** why it failed, or what stopped it */
  why: string | null;
  steps: Step[];
  asks: Question | null;
}

/** `run` in its place among the others, newest first */
export const withRun = (runs: Run[], run: Run): Run[] => [run, ...runs.filter((r) => r.id !== run.id)].sort((a, b) => b.at - a.at);

/** what a run has to say to a person, and which of its words these are: new ones come up over the taskbar */
export function spoken(run: Run): { key: string; text: string; tone: "say" | "done" | "bad" | "ask" } | null {
  if (run.asks) return { key: `ask${run.asks.n}`, text: `${run.asks.what}?`, tone: "ask" };
  if (run.state === "failed") return { key: "end", text: run.why || "Control ended without saying why.", tone: "bad" };
  // stopped by a press of Stop says nothing; stopped by the person's own hands says so
  if (run.state === "stopped") return run.why ? { key: "end", text: run.why, tone: "say" } : null;
  const words = run.steps.filter((s) => s.kind === "say" || s.kind === "done");
  const last = words.at(-1);
  return last ? { key: `${words.length}`, text: last.text, tone: last.kind === "done" ? "done" : "say" } : null;
}
