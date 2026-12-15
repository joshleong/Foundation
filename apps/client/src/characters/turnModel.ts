/**
 * A conversation with one agent, as turns (2026-12-09, Josh: "a thoughtfully and typographically constructed
 * conversation … primarily focus on the last conversation and her thinking, being careful to render all of the
 * thinking, assets logic and math that she uses and how she interacts with objects and the history").
 *
 * A turn is one ask and the run that answered it. Its run's events become the steps a person reads, in order and
 * whole: each stretch of thinking, each tool call with everything it was given and what came back, each thing said,
 * and the error it ended on. Nothing is clipped here; the view decides what is folded. Pure, so it can be tested.
 */

import type { AgentEvent } from "@foundation/protocol";
import { READ_ONLY, TOOL_WORDS } from "../state/toolWords";

/** what a tool call does to the grid: only looks, changes it, sets the plan, or runs a script */
export type StepAct = "read" | "write" | "plan" | "script";

export interface PlanLine {
  text: string;
  status: string;
}

export type TurnStep =
  | { kind: "thought"; text: string }
  | {
      kind: "tool";
      name: string;
      /** what it did, in words */
      label: string;
      act: StepAct;
      /** the object it was about, when its arguments name one (a section, a card, a query, a file) */
      target?: string;
      /** everything it was given, for the unfolded view (never request_id or confirm) */
      args: Array<{ key: string; value: string; code?: boolean }>;
      /** set_plan: the plan as it stood after this call */
      plan?: { goal: string; steps: PlanLine[] };
      /** the grid's own files and pictures its arguments or its answer named */
      assets: string[];
      result?: { ok: boolean; summary: string };
    }
  | { kind: "said"; text: string }
  | { kind: "error"; text: string };

const bare = (name: string) => name.replace(/^mcp__\w+__/, "");

export function actOf(name: string): StepAct {
  const n = bare(name);
  if (n === "set_plan") return "plan";
  if (n === "run_code") return "script";
  if (READ_ONLY.has(n) || /^(read_|search|find_|list_|describe_|card_outlets|concurrent_work|app_tools|company|pipeline_status|huddle_transcript)/.test(n)) return "read";
  return "write";
}

const TARGET_KEYS = ["name", "title", "query", "q", "section", "card", "id", "path", "url", "file", "channel", "to", "app"];

function targetOf(input: unknown): string | undefined {
  if (!input || typeof input !== "object") return undefined;
  const o = input as Record<string, unknown>;
  for (const k of TARGET_KEYS) {
    const v = o[k];
    if (typeof v === "string" && v.trim()) return v.trim().replace(/\s+/g, " ").slice(0, 80);
  }
  return undefined;
}

function argsOf(input: unknown): Array<{ key: string; value: string; code?: boolean }> {
  if (!input || typeof input !== "object") return [];
  const out: Array<{ key: string; value: string; code?: boolean }> = [];
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (k === "request_id" || k === "confirm" || v == null) continue;
    if (typeof v === "string") out.push({ key: k, value: v, ...(k === "code" || v.includes("\n") ? { code: true } : {}) });
    else out.push({ key: k, value: JSON.stringify(v, null, 2), code: typeof v === "object" });
  }
  return out;
}

const OWN_FILE_URL = /\/files\/(?:f_[0-9a-f]{16}|ff_[A-Za-z0-9_-]{1,61})/g;

/** the grid's own files a text names (each once, in order) */
export function assetsIn(...texts: string[]): string[] {
  const seen = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(OWN_FILE_URL)) seen.add(m[0]);
  return [...seen];
}

/** a run's events as its steps: a result goes on the call it answers (by name, in call order) */
export function turnSteps(events: AgentEvent[]): TurnStep[] {
  const out: TurnStep[] = [];
  const open: Array<Extract<TurnStep, { kind: "tool" }>> = [];
  for (const e of events) {
    if (e.type === "thinking") {
      const last = out.at(-1);
      if (last?.kind === "thought") last.text += e.text;
      else if (e.text.trim()) out.push({ kind: "thought", text: e.text });
    } else if (e.type === "text") {
      const last = out.at(-1);
      if (last?.kind === "said") last.text += e.text;
      else if (e.text.trim()) out.push({ kind: "said", text: e.text });
    } else if (e.type === "tool") {
      const n = bare(e.name);
      const p = n === "set_plan" ? (e.input as { goal?: unknown; steps?: unknown } | undefined) : undefined;
      const steps = Array.isArray(p?.steps) ? (p!.steps as Array<{ text?: unknown; status?: unknown }>).filter((s) => s && typeof s.text === "string").map((s) => ({ text: String(s.text), status: String(s.status ?? "todo") })) : null;
      const args = argsOf(e.input);
      const step: Extract<TurnStep, { kind: "tool" }> = {
        kind: "tool",
        name: e.name,
        label: TOOL_WORDS[n] ?? n.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()),
        act: actOf(e.name),
        target: steps ? undefined : targetOf(e.input),
        args: steps ? [] : args,
        ...(steps ? { plan: { goal: String(p?.goal ?? ""), steps } } : {}),
        assets: assetsIn(...args.map((a) => a.value)),
      };
      out.push(step);
      open.push(step);
    } else if (e.type === "tool_result") {
      const i = e.name ? open.findIndex((s) => s.name === e.name || s.name.endsWith(`__${e.name}`)) : 0;
      const step = open.splice(i < 0 ? 0 : i, 1)[0];
      if (step) {
        step.result = { ok: e.ok, summary: e.summary };
        for (const a of assetsIn(e.summary)) if (!step.assets.includes(a)) step.assets.push(a);
      }
    } else if (e.type === "error") {
      out.push({ kind: "error", text: e.message });
    }
  }
  return out;
}

/** a turn at a glance: how much it thought, read and changed */
export function turnTally(steps: TurnStep[]): { thoughts: number; reads: number; writes: number; failed: number } {
  const t = { thoughts: 0, reads: 0, writes: 0, failed: 0 };
  for (const s of steps) {
    if (s.kind === "thought") t.thoughts++;
    else if (s.kind === "tool") {
      if (s.act === "read") t.reads++;
      else if (s.act === "write" || s.act === "script") t.writes++;
      if (s.result && !s.result.ok) t.failed++;
    }
  }
  return t;
}

/** an ask as the person wrote it: without the "In the “X” section:" the council puts before it */
export const askText = (prompt: string) => prompt.replace(/^In the “[^”]*” section: /, "");

/** the last thing it said in a run (its answer), if it said anything */
export function answerOf(steps: TurnStep[]): string | null {
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i];
    if (s.kind === "said") return s.text;
  }
  return null;
}
