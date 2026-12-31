/** one run of Freefall, and what its lines say: no shell and no page, so it is tested by itself (freefall.ts asks for them) */

export type StepKind = "look" | "think" | "say" | "act" | "refused" | "done";
export interface Step {
  /** seconds since it began */
  t: number;
  kind: StepKind;
  text: string;
}
export type FreefallModel = "practice" | "chatgpt";
export interface Run {
  id: string;
  /** when it began, in milliseconds */
  at: number;
  task: string;
  model: FreefallModel;
  state: "running" | "done" | "stopped" | "failed";
  why: string | null;
  steps: Step[];
}

/** `run` in its place among the others, newest first */
export const withRun = (runs: Run[], run: Run): Run[] => [run, ...runs.filter((r) => r.id !== run.id)].sort((a, b) => b.at - a.at);

const KEYS: Record<string, string> = { return: "Enter", enter: "Enter", esc: "Esc", escape: "Esc", win: "Win", ctrl: "Ctrl", alt: "Alt", shift: "Shift", tab: "Tab" };
const unquoted = (s: string) => s.replace(/^"([\s\S]*)"$/, "$1");

/** one of Freefall's own command lines, said plainly; one not known here is shown as it is written */
export function plainly(line: string): string {
  const [, verb, rest] = /^(\S+)\s*([\s\S]*)$/.exec(line) ?? [];
  const at = /^(-?\d+)\s+(-?\d+)/.exec(rest ?? "");
  const typed = /^(\d+\s+)?\[typed (\d+) chars?: (\w+)\]/.exec(rest ?? "");
  switch (verb) {
    case "move":
      return at ? `Move to ${at[1]}, ${at[2]}` : line;
    case "click":
      return at ? `Click at ${at[1]}, ${at[2]}` : line;
    case "double":
      return at ? `Double-click at ${at[1]}, ${at[2]}` : line;
    case "type":
    case "el_type":
      // what is typed is never in the log, only how long it is and its kind
      return typed ? `Type ${typed[2]} characters${typed[3] === "text" ? "" : ` (${typed[3]})`}` : line;
    case "press":
      return `Press ${rest.split("+").map((k) => KEYS[k.toLowerCase()] ?? (k.length === 1 ? k.toUpperCase() : k)).join(" ")}`;
    case "open":
      return `Open ${unquoted(rest)}`;
    case "menu":
      return `Choose ${unquoted(rest)} in the menu`;
    case "scroll":
      return "Scroll";
    case "wait":
      return "Wait";
    default:
      return line;
  }
}

/** what a run has to say to a person, and how much of it there is: a new one comes up over the taskbar */
export function spoken(run: Run): { count: number; text: string; tone: "say" | "done" | "bad" } | null {
  const words = run.steps.filter((s) => s.kind === "say" || s.kind === "done");
  if (run.state === "failed") return { count: words.length + 1, text: run.why || "Freefall ended without saying why.", tone: "bad" };
  const last = words.at(-1);
  return last ? { count: words.length, text: last.text, tone: last.kind === "done" ? "done" : "say" } : null;
}
