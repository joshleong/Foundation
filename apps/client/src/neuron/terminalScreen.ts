/**
 * What the node's terminal says (2026-12-30, Josh: "the terminal access to the node or section and make that work in a
 * real way if there is an agent attached to it"): an agent's run as rows of a terminal, and how to bring a screen from
 * the rows it shows to the rows it should show without losing the line a person is typing under them.
 *
 * Pure: NeuronTerminal.tsx writes what this returns into xterm, the tests read it as text.
 */

import type { AgentEvent } from "@foundation/protocol";
import { TOOL_WORDS } from "../state/toolWords";
import type { TrailLane } from "../trail/model";

export type Ink = "plain" | "dim" | "bold" | "agent" | "warn";
export interface Block {
  ink: Ink;
  text: string;
  /** set in by this much, its first row led by `mark` */
  mark?: string;
}
export interface ScreenTurn {
  prompt: string;
  events: AgentEvent[];
  status: "running" | "done" | "error" | "stopped";
}

const CODE: Record<Ink, string> = { plain: "", dim: "2", bold: "1", agent: "35", warn: "33" };
export const ink = (kind: Ink, s: string) => (CODE[kind] && s ? `\x1b[${CODE[kind]}m${s}\x1b[0m` : s);

/** nothing an agent or a card wrote may move the cursor or colour the screen: control characters are dropped */
// eslint-disable-next-line no-control-regex
export const plain = (s: string) => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/\t/g, "  ").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, "");

/** the columns a string takes: wide scripts and emoji are two */
export function widthOf(s: string): number {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    w += c >= 0x1100 && (c <= 0x115f || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe6f) || (c >= 0xff00 && c <= 0xff60) || c >= 0x1f300) ? 2 : 1;
  }
  return w;
}

/** one paragraph, broken at spaces into rows no wider than `cols` */
function wrap(text: string, cols: number): string[] {
  const rows: string[] = [];
  let row = "";
  let w = 0;
  for (const word of text.split(/(?<= )/)) {
    const ww = widthOf(word.trimEnd());
    if (w && w + ww > cols) {
      rows.push(row.trimEnd());
      row = "";
      w = 0;
    }
    if (ww <= cols) {
      row += word;
      w += widthOf(word);
      continue;
    }
    for (const ch of word) {
      const cw = widthOf(ch);
      if (w + cw > cols) {
        rows.push(row);
        row = "";
        w = 0;
      }
      row += ch;
      w += cw;
    }
  }
  rows.push(row.trimEnd());
  return rows;
}

/** blocks as rows of a screen `cols` wide */
export function rowsOf(blocks: Block[], cols: number): string[] {
  return blocks.flatMap((b) => {
    const mark = b.mark ?? "";
    const pad = widthOf(mark);
    const rows = plain(b.text).split("\n").flatMap((p) => wrap(p, Math.max(8, cols - pad)));
    return rows.map((r, i) => ink(b.ink, `${i ? " ".repeat(pad) : mark}${r}`));
  });
}

/** the words the council puts before a line said in a section (Council.tsx tellSeat) are not the person's */
const said = (prompt: string) => prompt.replace(/^In the “[^”]*” section: /, "");

const toolWords = (name: string) => {
  const own = name.replace(/^mcp__\w+?__/, "");
  const said = own.replace(/_/g, " ");
  return TOOL_WORDS[own] ?? said.charAt(0).toUpperCase() + said.slice(1);
};

/** what a call was about, in a few characters: the first plain thing it was given */
const about = (input: unknown): string => {
  if (!input || typeof input !== "object") return "";
  const o = input as Record<string, unknown>;
  const v = ["name", "title", "query", "text", "label", "path", "command"].map((k) => o[k]).find((x) => typeof x === "string" && x) as string | undefined;
  return v ? ` “${v.length > 60 ? `${v.slice(0, 59)}…` : v}”` : "";
};

/** a conversation with an agent: each line said to it, each step it took, its words, how it ended */
export function turnBlocks(turns: ScreenTurn[]): Block[] {
  const out: Block[] = [];
  for (const t of turns) {
    if (out.length) out.push({ ink: "plain", text: "" });
    out.push({ ink: "bold", mark: "› ", text: said(t.prompt) });
    for (const e of t.events) {
      if (e.type === "text") {
        if (e.text.trim()) out.push({ ink: "plain", text: e.text.trim() });
      } else if (e.type === "tool") out.push({ ink: "dim", mark: "· ", text: `${toolWords(e.name)}${about(e.input)}` });
      else if (e.type === "tool_result" && !e.ok) out.push({ ink: "warn", mark: "  ", text: e.summary });
      else if (e.type === "helper") out.push({ ink: "dim", mark: "· ", text: `called in ${e.name}` });
      else if (e.type === "error") out.push({ ink: "warn", text: e.message });
    }
    if (t.status === "running") out.push({ ink: "agent", text: "working… Ctrl-C stops it" });
    else if (t.status === "stopped") out.push({ ink: "dim", text: "stopped" });
  }
  return out;
}

/** an agent someone else asked, or one that answers in T3: its steps as the server gives them to whoever is reading */
export function laneBlocks(lane: TrailLane): Block[] {
  const out: Block[] = [{ ink: "dim", text: `${lane.name}, asked by ${lane.mine ? "you" : lane.askerName || "someone"}` }];
  if (lane.task) out.push({ ink: "bold", mark: "› ", text: said(lane.task) });
  for (const s of lane.steps) {
    if (s.kind === "said") out.push({ ink: "plain", text: s.summary ?? "" });
    else if (s.kind === "tool") {
      out.push({ ink: s.ok === false ? "warn" : "dim", mark: "· ", text: s.label });
      if (s.ok === false && s.summary) out.push({ ink: "warn", mark: "  ", text: s.summary });
    }
  }
  for (const f of lane.files.slice(-12)) out.push({ ink: "dim", mark: "· ", text: `${f.change} ${f.path}` });
  if (lane.status === "working") out.push({ ink: "agent", text: lane.doing ? `${lane.doing}…` : "working…" });
  else out.push({ ink: "dim", text: lane.status === "done" ? "done" : lane.status === "stopped" ? "stopped" : "it hit an error" });
  if (lane.private && !lane.mine) out.push({ ink: "dim", text: "It read beyond this grid, so what it did there is shown to its asker only." });
  return out;
}

/**
 * The screen under the prompt. Each change is written as the least that turns what is there into what should be: back
 * up to the first row that differs, clear from it, the new rows, then the prompt and the line being typed.
 */
export class Screen {
  private shown: string[] = [];
  /** rows the prompt and its line take now; 0 before the first write */
  private under = 0;

  /** forget what is there (the terminal was cleared or changed width) */
  reset() {
    this.shown = [];
    this.under = 0;
  }

  /** `prompt` is already inked; `promptW` is the columns it and its line take */
  write(rows: string[], prompt: string, promptW: number, size: { cols: number; rows: number }): string {
    let same = 0;
    while (same < this.shown.length && same < rows.length && this.shown[same] === rows[same]) same++;
    const up = this.under ? this.shown.length - same + this.under - 1 : 0;
    // what changed has scrolled off the top, where the cursor can't go: written again whole
    const whole = up >= size.rows;
    const from = whole ? 0 : same;
    const lead = whole ? "\x1b[2J\x1b[3J\x1b[H" : `${this.under ? "\r" : ""}${up ? `\x1b[${up}A` : ""}\x1b[J`;
    this.shown = rows;
    this.under = Math.max(1, Math.ceil(promptW / Math.max(1, size.cols)));
    return `${lead}${rows.slice(from).map((r) => `${r}\r\n`).join("")}${prompt}`;
  }
}

/** a run is this far back at most: a terminal is read from its foot */
export const KEEP_TURNS = 12;

/** the sessions begun in each node's terminal, by node and agent: said to again, the agent goes on with the same conversation */
const KEY = "foundation-neuron-terminal";
const MOST = 60;
type Store = Pick<Storage, "getItem" | "setItem">;
const read = (st: Store): Array<[string, string]> => {
  try {
    const v = JSON.parse(st.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is [string, string] => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string") : [];
  } catch {
    return [];
  }
};
export const keptSession = (key: string, st: Store = localStorage) => read(st).find(([k]) => k === key)?.[1];
export function keepSession(key: string, session: string | null, st: Store = localStorage) {
  const rest = read(st).filter(([k]) => k !== key);
  try {
    st.setItem(KEY, JSON.stringify(session ? [[key, session], ...rest].slice(0, MOST) : rest));
  } catch {
    /* a window that keeps nothing still talks */
  }
}
