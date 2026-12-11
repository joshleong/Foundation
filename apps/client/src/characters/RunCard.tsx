/**
 * The run card (2026-11-24, Josh): a small paper card that shows a run is alive from the first moment, then its plan (the goal and the steps, the active one breathing, the done ones ticked:
 * Claude Code's todo list) and under it the latest of its reasoning in dim italics. Everyone on the grid sees the same
 * card: it reads the crew member's awareness (`CrewPresence.plan`, `thought`, `started`; docs/agent-harness.md §2).
 *
 * - `pending`: the person pressed send and the agent hasn't joined yet: dots, "Starting".
 * - working, no plan yet (or an older server that never sends one): dots, and what it says it's doing.
 * - done: a ✓ chip; stopped and an error stay a chip.
 *
 * Two sizes of the one card: `full` (the agent's pane: every step, the thought in full, how long it has run) and `row`
 * (the agents panel's "at work" rows). Over a figure on the council the run is its thoughts instead (ThoughtChain.tsx).
 */

import { useEffect, useState, type CSSProperties } from "react";
import type { CrewPlan } from "@foundation/protocol";
import "./council.css";

export interface RunState {
  status: "pending" | "idle" | "working" | "done" | "stopped" | "error";
  doing?: string;
  plan?: CrewPlan | null;
  thought?: string;
  started?: number;
  /** 0–5: the crew colour */
  hue?: number;
}

/** how long a done run keeps its ✓ over a figure (the cursor's) */
export const RUN_DONE_MS = 2400;

const since = (t: number) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};

function Dots() {
  return (
    <span className="run-dots" aria-hidden>
      <i />
      <i />
      <i />
    </span>
  );
}

export function RunCard({ run, variant, onOpen, label }: { run: RunState; variant: "full" | "row"; onOpen?: () => void; label?: string }) {
  // the full card counts how long it has run
  const [, tick] = useState(0);
  useEffect(() => {
    if (variant !== "full" || !run.started || run.status !== "working") return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [variant, run.started, run.status]);

  if (run.status === "idle") return null;

  const style = run.hue !== undefined ? ({ ["--crew" as string]: `var(--color-crew-${run.hue % 6})` } as CSSProperties) : undefined;
  const Tag = onOpen ? "button" : "div";
  const common = {
    className: `run-card is-${variant} is-${run.status}${run.plan ? " has-plan" : ""}`,
    style,
    "data-run-card": run.status,
    ...(onOpen ? { type: "button" as const, onClick: onOpen, "aria-label": label ?? "What it's doing: open its details", "data-tip": "Open its details" } : {}),
  };

  // a chip: a run that's over, or one with nothing to show yet
  if (run.status === "done" || run.status === "stopped" || run.status === "error") {
    return (
      <Tag {...common} className={`${common.className} is-chip`}>
        <span className="run-chip-mark" aria-hidden>
          {run.status === "done" ? "✓" : run.status === "stopped" ? "■" : "!"}
        </span>
        <span className="run-chip-text">{run.status === "done" ? "Done" : run.status === "stopped" ? "Stopped" : "Hit a problem"}</span>
      </Tag>
    );
  }
  if (run.status === "pending" || !run.plan) {
    const words = run.status === "pending" ? "Starting" : run.doing || "Working";
    return (
      <Tag {...common}>
        <span className="run-wait">
          <Dots />
          {words && <span className="run-wait-text">{words}</span>}
        </span>
        {run.thought && <p className="run-thought">{run.thought}</p>}
      </Tag>
    );
  }

  const plan = run.plan;
  const done = plan.steps.filter((s) => s.status === "done").length;
  return (
    <Tag {...common}>
      <span className="run-head">
        <span className="run-goal">{plan.goal || "The plan"}</span>
        <span className="run-count" aria-label={`${done} of ${plan.steps.length} steps done`}>
          {done}/{plan.steps.length}
        </span>
      </span>
      {variant === "full" && run.started && <span className="run-since">running for {since(run.started)}</span>}
      <ol className="run-steps">
        {plan.steps.map((s, n) => (
          <li key={n} className={`run-step is-${s.status}`} data-run-step={s.status}>
            <span className="run-step-mark" aria-hidden>
              {s.status === "done" ? "✓" : ""}
            </span>
            <span className="run-step-text">{s.text}</span>
          </li>
        ))}
      </ol>
      {run.thought && <p className="run-thought">{run.thought}</p>}
    </Tag>
  );
}
