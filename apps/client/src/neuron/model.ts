/**
 * The neuron view's model (2026-11-30, Josh: a meta panel "that puts the vibe coded app or section at the center",
 * the council working on it at the top, "and all the inputs and outputs or potential outputs", for a section and
 * "coincidentally … for a primitive or a grid as well").
 *
 * One subject in the middle: a grid, a section, or a card. Around it, only what is true of the board now:
 *
 *   - inputs: wires that cross into the subject from outside it, one lane each, typed by the port they leave;
 *   - outputs: wires that cross out of it;
 *   - open ports: ports on its cards with nothing wired (what it could take, what it could give);
 *   - systems: where the cards inside reach beyond Foundation (a connector's system, a page's site, a machine);
 *   - inside: how many wires run wholly within it.
 *
 * What a card *could* give (its lists, outlets.ts) is asked of the server by the view, not worked out here.
 * Pure: it reads a snapshot, so the design page and the tests build it without a board.
 */

import { pageInBrowser, type LinkDoc, type Port } from "@foundation/protocol";
import { portAt } from "./carries";
import { centreOf, type CentreObject, type NeuronCentre } from "./centre";

export type NeuronSubject = { kind: "grid" } | { kind: "section"; id: string } | { kind: "card"; id: string };

/** a card as the model needs it (any object on the board): what it is, its ports, and what it holds (centre.ts) */
export interface NeuronObject extends CentreObject {
  sectionId: string;
  via?: string;
  fromMachine?: unknown;
}
export interface NeuronSection {
  id: string;
  name: string;
  parent?: string;
  host?: string;
}
export interface NeuronSnapshot {
  board: string;
  sections: Record<string, NeuronSection>;
  objects: NeuronObject[];
  links: LinkDoc[];
  /** a table's rows as they would leave it (centre.ts tableRowsOf, from the workbook); absent: not known here */
  rowsOf?: (tableId: string) => string[][];
}

/** one end of a lane: a card (or a section standing as a wire's end), and where it sits */
export interface NeuronEnd {
  id: string;
  name: string;
  /** what draws its glyph: a panel kind, or table / note / map / media / section */
  kind: string;
  section?: string;
  sectionId?: string;
}
export interface NeuronLane {
  /** the wire's id */
  id: string;
  dir: "in" | "out";
  /** the type that tints it (DESIGN §5.1.7): the type of the port it leaves, else by what it leaves */
  type: string;
  /** the port on the subject's side, by name */
  port: string;
  /** what the wire says it carries */
  label: string;
  /** the card inside the subject */
  inner: NeuronEnd;
  /** the card outside it */
  outer: NeuronEnd;
  /** what is on it now (a panel's output); undefined: nothing, or its source isn't a panel */
  value?: unknown;
  /** the table it fills, when it ends on one (its state is the server's `flows` word) */
  feeds?: string;
}
export interface NeuronOpenPort {
  card: NeuronEnd;
  port: Port;
}
export interface NeuronSystem {
  card: NeuronEnd;
  how: "connector" | "page" | "frame" | "machine" | "file";
  /** the system's id (a connector), or the site's domain */
  where: string;
  /** it has lists the server can be asked for (card_outlets) */
  outlets: boolean;
  mcp?: string;
}
export interface NeuronModel {
  subject: NeuronSubject;
  board: string;
  title: string;
  /** "a section of 3 cards", "a table", "the grid: 10 sections" */
  what: string;
  cards: NeuronEnd[];
  inputs: NeuronLane[];
  outputs: NeuronLane[];
  openIn: NeuronOpenPort[];
  openOut: NeuronOpenPort[];
  systems: NeuronSystem[];
  inside: number;
  /** a card: itself in small, and what it sends and takes, typed (centre.ts) */
  centre?: NeuronCentre;
  /** the subject isn't on the board (removed meanwhile) */
  missing?: boolean;
}

const hostOfUrl = (url: string | undefined) => {
  try {
    return url ? new URL(url).host : "";
  } catch {
    return "";
  }
};

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** the section and every section nested in it */
export function sectionTree(sections: Record<string, NeuronSection>, id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of Object.values(sections))
      if (s.parent && out.has(s.parent) && !out.has(s.id)) {
        out.add(s.id);
        grew = true;
      }
  }
  return out;
}

const kindOf = (o: NeuronObject) => (o.kind === "panel" ? (o.panel ?? "app") : o.kind);

/** a wire's end, named and typed by carries.ts: a panel's port, a table's rows or cell, a note's text, a section's */
const portName = (o: NeuronObject | undefined, isSection: boolean, port: string, dir: "in" | "out") => portAt(o?.kind ?? (isSection ? "section" : undefined), port, dir, o?.ports);

export function buildNeuron(snap: NeuronSnapshot, subject: NeuronSubject): NeuronModel {
  const byId = new Map(snap.objects.map((o) => [o.id, o]));
  const secName = (id: string | undefined) => (id ? snap.sections[id]?.name : undefined);
  const end = (id: string): NeuronEnd => {
    const o = byId.get(id);
    if (o) return { id, name: o.name, kind: kindOf(o), section: secName(o.sectionId), sectionId: o.sectionId };
    const s = snap.sections[id];
    if (s) return { id, name: s.name, kind: "section", section: s.name, sectionId: s.id };
    return { id, name: "a card that's gone", kind: "gone" };
  };

  // what is inside the subject: cards, and (for a section) the sections that can stand as a wire's end
  let title = "";
  let insideCards: NeuronObject[] = [];
  let insideSections = new Set<string>();
  let missing = false;
  if (subject.kind === "grid") {
    insideCards = snap.objects;
    insideSections = new Set(Object.keys(snap.sections));
    title = "This grid";
  } else if (subject.kind === "section") {
    const s = snap.sections[subject.id];
    missing = !s;
    title = s?.name ?? "A section that's gone";
    insideSections = s ? sectionTree(snap.sections, s.id) : new Set();
    insideCards = snap.objects.filter((o) => insideSections.has(o.sectionId));
  } else {
    const o = byId.get(subject.id);
    missing = !o;
    title = o?.name ?? "A card that's gone";
    insideCards = o ? [o] : [];
  }
  const inside = new Set<string>([...insideCards.map((o) => o.id), ...(subject.kind === "card" ? [] : insideSections)]);

  const inputs: NeuronLane[] = [];
  const outputs: NeuronLane[] = [];
  let within = 0;
  const wired = new Set<string>();
  for (const l of snap.links) {
    const a = inside.has(l.from.panel);
    const b = inside.has(l.to.panel);
    if (a) wired.add(`${l.from.panel}:${l.from.port}`);
    if (b) wired.add(`${l.to.panel}:${l.to.port}`);
    if (!a && !b) continue;
    if (a && b) {
      within++;
      continue;
    }
    const from = byId.get(l.from.panel);
    const to = byId.get(l.to.panel);
    const src = portName(from, !!snap.sections[l.from.panel], l.from.port, "out");
    const dst = portName(to, !!snap.sections[l.to.panel], l.to.port, "in");
    const lane: NeuronLane = {
      id: l.id,
      dir: a ? "out" : "in",
      type: src.type ?? dst.type ?? "json",
      port: a ? src.name : dst.name,
      label: l.label ?? "",
      inner: end(a ? l.from.panel : l.to.panel),
      outer: end(a ? l.to.panel : l.from.panel),
      value: from?.outputs?.[l.from.port],
      ...(to?.kind === "table" ? { feeds: to.id } : {}),
    };
    (a ? outputs : inputs).push(lane);
  }

  const openIn: NeuronOpenPort[] = [];
  const openOut: NeuronOpenPort[] = [];
  const systems: NeuronSystem[] = [];
  for (const o of insideCards) {
    for (const p of o.ports ?? []) if (!wired.has(`${o.id}:${p.id}`)) (p.dir === "in" ? openIn : openOut).push({ card: end(o.id), port: p });
    if (o.kind !== "panel") continue;
    if (o.panel === "connector" && o.connector) systems.push({ card: end(o.id), how: "connector", where: o.connector, outlets: true });
    else if (o.panel === "file" && /\.(csv|tsv)$/i.test(o.name)) systems.push({ card: end(o.id), how: "file", where: o.name, outlets: true });
    else if (o.panel === "machine") systems.push({ card: end(o.id), how: "machine", where: hostOfUrl(o.url) || "a machine", outlets: false });
    else if ((o.panel === "app" || o.panel === "link") && o.url) {
      const page = pageInBrowser({ panel: o.panel, url: o.url, via: o.via, fromMachine: o.fromMachine });
      systems.push({ card: end(o.id), how: page ? "page" : "frame", where: hostOfUrl(o.url), outlets: page, ...(o.mcp ? { mcp: o.mcp } : {}) });
    }
  }

  const nSec = subject.kind === "grid" ? Object.values(snap.sections).filter((s) => !s.parent).length : insideSections.size - 1;
  const what =
    subject.kind === "grid"
      ? `The grid: ${plural(nSec, "section")}, ${plural(insideCards.length, "card")}`
      : subject.kind === "section"
        ? snap.sections[subject.id]?.host && insideCards.length === 1
          ? `A section filled by ${insideCards[0].name}`
          : `A section of ${plural(insideCards.length, "card")}${nSec > 0 ? ` in ${plural(nSec, "section")} of its own` : ""}`
        : insideCards[0]
          ? `${/^[aeiou]/i.test(kindOf(insideCards[0])) ? "An" : "A"} ${kindOf(insideCards[0])} card${secName(insideCards[0].sectionId) ? ` in ${secName(insideCards[0].sectionId)}` : ""}`
          : "";

  const centre = subject.kind === "card" && insideCards[0] ? centreOf(insideCards[0], { byId, links: snap.links, rowsOf: snap.rowsOf }) : undefined;

  return { subject, board: snap.board, title, what, cards: insideCards.map((o) => end(o.id)), inputs, outputs, openIn, openOut, systems, inside: within, ...(centre ? { centre } : {}), ...(missing ? { missing } : {}) };
}

/** a subject as a short key (the view's identity, and its place in session storage) */
export const subjectKey = (s: NeuronSubject) => (s.kind === "grid" ? "grid" : `${s.kind}:${s.id}`);

/**
 * The address another program reaches this grid at: Foundation's own MCP endpoint, with every tool, or in code
 * mode (seven tools, the rest through run_code). It is the grid's: a section has no narrower address of its own yet.
 */
export function mcpAddress(server: string, board: string, mode: "all" | "code" = "all"): string {
  return `${server.replace(/\/$/, "")}/mcp?board=${encodeURIComponent(board)}${mode === "code" ? "&mode=code" : ""}`;
}

/**
 * A blank template (2026-12-08, Josh: "neuron view doesn't have the inputs and outputs visible when the section is
 * blank, but it should show the blank templates, and allow you to select a neuron or primitive in neuron view, or
 * have the agent help you build one"). A side of a section with nothing on it is not left empty: it offers what
 * could stand there, each a primitive the grid already has. Picked, it is made in the section and from then on is
 * an ordinary card (the template is gone, its node is the card's).
 *
 *   in:  what could feed the section: an app or link, a file's rows or model, a company system (a connector);
 *   out: what it could give: a table of rows, a map of what has a place, a note of words.
 *
 * `make` names the primitive, never how it is made: the view holds the grid's own ways of adding one.
 */
export type NeuronMake = "app" | "file" | "connector" | "table" | "map" | "note";
export interface NeuronTemplate {
  id: string;
  side: "in" | "out";
  make: NeuronMake;
  name: string;
  /** the type its road and tag wear (DESIGN §5.1.7) */
  type: string;
  says: string;
}
const TEMPLATES: NeuronTemplate[] = [
  { id: "blank:in:app", side: "in", make: "app", name: "An app or link", type: "json", says: "A live page or app. Its repo, MCP and ports are found from its address." },
  { id: "blank:in:file", side: "in", make: "file", name: "A file", type: "data", says: "A CSV's rows, a CAD model, a PDF or a video, dropped in from this computer." },
  { id: "blank:in:connector", side: "in", make: "connector", name: "A company system", type: "bom", says: "FactoryForm, BomForm, Vision: read where it lives, with the lists it can give." },
  { id: "blank:out:table", side: "out", make: "table", name: "A table", type: "data", says: "Rows other cards can read by a wire, or leave as CSV." },
  { id: "blank:out:map", side: "out", make: "map", name: "A map", type: "geo", says: "What has a place, drawn from a table's rows." },
  { id: "blank:out:note", side: "out", make: "note", name: "A note", type: "text", says: "Words: a brief, a decision, a summary an agent keeps." },
];
/**
 * The templates a subject's empty sides offer: a section's only (a card is one primitive already, and a grid adds by
 * its sections). A side with anything on it (a wire, an open port, a system reached) offers none.
 */
export function blankTemplates(m: NeuronModel): NeuronTemplate[] {
  if (m.subject.kind !== "section" || m.missing) return [];
  const inEmpty = m.inputs.length + m.openIn.length + m.systems.length === 0;
  const outEmpty = m.outputs.length + m.openOut.length === 0 && !m.systems.some((s) => s.outlets) && !m.cards.some((c) => c.kind === "table");
  return TEMPLATES.filter((t) => (t.side === "in" ? inEmpty : outEmpty));
}
