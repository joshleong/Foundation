/**
 * The node an agent is working on (2026-12-03, Josh: "when you type into the terminal the agent understands that
 * it is working on the context of this node and its inputs and outputs"). A line typed in a node's terminal in the
 * neuron view names the node (`focus`: a card or a section on the grid, never anything else); the server reads
 * that node off the board and gives the agent its picture: what it is, where it is, its ports, and the wires into
 * and out of it with what each carries now. The request names the node; what is said about it is the board's.
 */

import { AGENT_VIEW_LIMIT, boardMaps, colToName, pilePictures, sectionsInOrder, type AgentGridView, type LinkDoc, type ObjectDoc, type PanelDoc, type SectionDoc } from "@foundation/protocol";
import { z } from "zod";
import { getBoard } from "./boards.ts";
import { sourceValue } from "./machineio.ts";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);

const percent = z.number().int().min(0).max(100);
const index = z.number().int().nonnegative().safe();
export const gridViewSchema: z.ZodType<AgentGridView> = z.object({
  zoom: z.number().int().min(1).max(1000),
  visible: z.array(z.object({ id: z.string().min(1).max(160), x: percent, y: percent }).strict()).max(AGENT_VIEW_LIMIT),
  cells: z.object({ table: z.string().min(1).max(160), c0: index, c1: index, r0: index, r1: index }).strict()
    .refine(g => g.c0 <= g.c1 && g.r0 <= g.r1).optional(),
}).strict();

/** what a value on a port is, in a few words: its summary, or how many rows and which columns */
function peekValue(v: unknown): string {
  if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) return "nothing on it yet";
  // a table's rows: its header row first
  if (Array.isArray(v) && Array.isArray(v[0])) return `${v.length - 1} row${v.length === 2 ? "" : "s"} (${clip((v[0] as unknown[]).slice(0, 10).map(String).join(", "), 140)})`;
  if (typeof v === "string") return clip(JSON.stringify(v), 140);
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  const o = v as { summary?: unknown; rows?: unknown[] };
  const rows = Array.isArray(o.rows) ? o.rows : Array.isArray(v) ? (v as unknown[]) : null;
  const cols = rows?.[0] && typeof rows[0] === "object" ? Object.keys(rows[0] as object).slice(0, 10) : [];
  const parts = [typeof o.summary === "string" ? clip(o.summary, 120) : "", rows ? `${rows.length} row${rows.length === 1 ? "" : "s"}${cols.length ? ` (${cols.join(", ")})` : ""}` : ""].filter(Boolean);
  return parts.join(" · ") || clip(JSON.stringify(v), 140);
}

/** is `focus` a node on this grid an agent may be pointed at: a card, or a section */
export function isFocus(boardId: string, focus: string): boolean {
  const m = boardMaps(getBoard(boardId).doc);
  return m.objects.has(focus) || m.sections.has(focus);
}

/** the node, as the agent is told it: a `<focus>` block, or "" when it isn't on the grid any more */
export function focusBlock(boardId: string, focus: string): string {
  const m = boardMaps(getBoard(boardId).doc);
  const sec = m.sections.get(focus);
  const card = m.objects.get(focus) as ObjectDoc | undefined;
  if (!sec && !card) return "";
  // the cards that make up the node: the card, or every card in the section (and the sections in it)
  const inside = new Set<string>();
  if (card) inside.add(card.id);
  else {
    const secs = new Set([focus]);
    for (let grew = true, guard = 0; grew && guard < 16; guard++) {
      grew = false;
      for (const s of m.sections.values()) if (s.parent && secs.has(s.parent) && !secs.has(s.id)) (secs.add(s.id), (grew = true));
    }
    for (const o of m.objects.values()) if (secs.has(o.sectionId)) inside.add(o.id);
  }
  const nameOf = (id: string) => {
    const o = m.objects.get(id) as ObjectDoc | undefined;
    return o ? `${o.name}${o.sectionId && m.sections.get(o.sectionId) ? ` (in ${m.sections.get(o.sectionId)!.name})` : ""}` : "a card that's gone";
  };
  const portOf = (panel: string, port: string) => (m.objects.get(panel) as PanelDoc | undefined)?.ports?.find((p) => p.id === port);
  // what is at its source end, whatever stands there: an app's output, a note's words, a table's rows
  const valueOf = (l: LinkDoc) => sourceValue(getBoard(boardId).doc, l.from);
  const line = (l: LinkDoc, dir: "in" | "out") => {
    const from = portOf(l.from.panel, l.from.port);
    const to = portOf(l.to.panel, l.to.port);
    const type = from?.type ?? to?.type ?? "json";
    // a table's port isn't on a list of its own: its id is its name ("rows")
    const there = dir === "in" ? `from ${nameOf(l.from.panel)} · ${from?.name ?? l.from.port}` : `to ${nameOf(l.to.panel)} · ${to?.name ?? l.to.port}`;
    const here = dir === "in" ? `into ${nameOf(l.to.panel)} · ${to?.name ?? l.to.port}` : `out of ${nameOf(l.from.panel)} · ${from?.name ?? l.from.port}`;
    return `- [${type}] ${l.label ? `“${clip(l.label, 60)}” ` : ""}${there}, ${here}: ${peekValue(valueOf(l))}`;
  };
  const links = [...m.links.values()];
  const ins = links.filter((l) => inside.has(l.to.panel) && !inside.has(l.from.panel));
  const outs = links.filter((l) => inside.has(l.from.panel) && !inside.has(l.to.panel));
  const within = links.filter((l) => inside.has(l.from.panel) && inside.has(l.to.panel)).length;

  const head: string[] = [];
  if (card) {
    const p = card as PanelDoc;
    const what = card.kind === "panel" ? (p.panel === "connector" ? `connector card (${p.connector})` : `${p.panel} card`) : card.kind;
    head.push(`${/^[aeiou]/i.test(what) ? "an" : "a"} ${what} “${card.name}”${m.sections.get(card.sectionId) ? ` in the section “${m.sections.get(card.sectionId)!.name}”` : ""}`);
    if (p.url) head.push(`its page: ${p.url}`);
    if (p.repo) head.push(`its code: ${p.repo}`);
    const open = (p.ports ?? []).filter((x) => !links.some((l) => (l.from.panel === p.id && l.from.port === x.id) || (l.to.panel === p.id && l.to.port === x.id)));
    if (open.length) head.push(`open ports (nothing wired): ${open.map((x) => `${x.dir} “${x.name}” [${x.type ?? "json"}]`).join(", ")}`);
  } else {
    const cards = [...inside].map((id) => m.objects.get(id) as ObjectDoc).filter(Boolean);
    head.push(`the section “${sec!.name}”, holding ${cards.length} card${cards.length === 1 ? "" : "s"}: ${cards.slice(0, 20).map((c) => `${c.name} (${c.kind === "panel" ? (c as PanelDoc).panel : c.kind})`).join(", ")}${cards.length > 20 ? " …" : ""}`);
    if (within) head.push(`${within} wire${within === 1 ? "" : "s"} run inside it`);
  }
  return [
    `<focus node="${esc(card?.name ?? sec!.name)}" id="${esc(focus)}">`,
    "The person is talking to you from this node's terminal in the neuron view: what they say is about this node, its inputs and its outputs, unless they say otherwise. Work on it, and wire into or out of it through its ports.",
    ...head.map((h) => `It is ${h === head[0] ? h : `— ${h}`}`.replace(/^It is — /, "")),
    `Inputs (${ins.length}):`,
    ...(ins.length ? ins.slice(0, 24).map((l) => line(l, "in")) : ["- none wired"]),
    `Outputs (${outs.length}):`,
    ...(outs.length ? outs.slice(0, 24).map((l) => line(l, "out")) : ["- none wired"]),
    "</focus>",
  ].join("\n");
}

/**
 * Where the person is when they ask (2026-12-10, Josh: "the agent is not reading the context of the board I'm in, and
 * not aware of the stack of images … copy the images over into the next section"). The request names ids only: the
 * section they had open and the cards (or sections) they had picked; each is checked to be on this grid by the route,
 * and everything said about them here is read off the board: names, kinds, a pile's pictures, and the sections on
 * either side in grid order (protocol sectionsInOrder), so "this", "these" and "the next section" have one meaning.
 */
export function whereBlock(boardId: string, section: string | null | undefined, picked: readonly string[] = [], view?: AgentGridView): string {
  const doc = getBoard(boardId).doc;
  const m = boardMaps(doc);
  const order = sectionsInOrder(doc);
  const active = new Map(order.map(s => [s.id, s]));
  const sec = section ? active.get(section) : undefined;
  const lines: string[] = [];
  const named = (s: SectionDoc) => `“${esc(s.name)}” (${esc(s.id)})`;
  if (sec) {
    const i = order.indexOf(sec);
    // the next one is the next of its own grid (a section inside another counts among its siblings), else the next on the page
    const siblings = order.filter((s) => (s.parent ?? "") === (sec.parent ?? ""));
    const j = siblings.indexOf(sec);
    const inside = (s: SectionDoc) => {
      for (let at: SectionDoc | undefined = s, guard = 0; at?.parent && guard < 16; guard++) if ((at = m.sections.get(at.parent))?.id === sec.id) return true;
      return false;
    };
    const next = siblings[j + 1] ?? order.slice(i + 1).find((s) => !inside(s));
    const before = siblings[j - 1] ?? [...order.slice(0, i)].reverse().find((s) => s.id !== sec.parent);
    const held = [...m.objects.values()].filter((o) => o.sectionId === sec.id).length;
    lines.push(`They are in the section ${named(sec)}, ${i + 1} of ${order.length} in grid order, holding ${held} card${held === 1 ? "" : "s"}.`);
    lines.push(next ? `The next section is ${named(next)}.` : "It is the last section: there is no next one (add_section makes one after it).");
    if (before) lines.push(`The section before it is ${named(before)}.`);
  }
  const cards = picked.map((id) => m.objects.get(id) as ObjectDoc | undefined).filter((o): o is ObjectDoc => !!o && active.has(o.sectionId));
  const secs = picked.map((id) => active.get(id)).filter((s): s is SectionDoc => !!s && s.id !== sec?.id);
  if (cards.length) lines.push(`They have picked: ${cards.slice(0, 12).map((o) => `${cardWords(o)} (${esc(o.id)}) in “${esc(active.get(o.sectionId)!.name)}”`).join("; ")}.`);
  if (secs.length) lines.push(`Sections picked with it: ${secs.map(named).join(", ")}.`);
  const cells = view?.cells;
  if (cells) {
    const table = cards.find(o => o.id === cells.table);
    if (table?.kind === "table" && cells.c1 < table.cols && cells.r1 < table.rows) {
      const first = colToName(cells.c0) + (cells.r0 + 1);
      const last = colToName(cells.c1) + (cells.r1 + 1);
      lines.push(`Selected in “${esc(table.name)}”: ${first === last ? first : first + ":" + last}.`);
    }
  }
  if (lines.length) lines.push(`"This", "these", "here" mean ${cards.length || secs.length ? "what they picked" : "this section"} unless they say otherwise.`);
  if (view) {
    const seen = new Set<string>();
    const visible: string[] = [];
    for (const { id, x, y } of view.visible) {
      if (seen.has(id)) continue;
      const area = active.get(id);
      const card = m.objects.get(id) as ObjectDoc | undefined;
      const item = area ?? (card && active.has(card.sectionId) ? card : null);
      if (!item) continue;
      seen.add(id);
      const kind = "kind" in item ? (item.kind === "panel" ? item.panel : item.kind) : "section";
      visible.push(`${x}%,${y}% ${kind} “${esc(clip(item.name, 80))}” (${esc(id)})`);
    }
    lines.push(`Grid at ${view.zoom}% zoom when asked. Visible items (sample, centres across and down): ${visible.join("; ") || "none identified"}.`);
  }
  if (!lines.length) return "";
  return [`<where>`, ...lines, `</where>`].join("\n");
}

/** a card in a few words, as the board has it: a pile's pictures counted and named */
function cardWords(o: ObjectDoc): string {
  if (o.kind === "media") {
    const pics = pilePictures(o);
    if (pics.length > 1) return `the pile “${esc(o.name)}” (a stack of ${pics.length} pictures: ${pics.slice(0, 8).map((p) => `“${esc(p.name)}”`).join(", ")}${pics.length > 8 ? ", …" : ""})`;
    return `the ${o.media} “${esc(o.name)}”`;
  }
  if (o.kind === "panel") return `the ${o.panel} card “${esc(o.name)}”`;
  return `the ${o.kind} “${esc(o.name)}”`;
}
