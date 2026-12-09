/**
 * The Form Industries grid, remade (2026-12-08, Josh: "clean out the Form Industries Grid and remake that to have
 * the actual partform and data connections there").
 *
 * The grid a server seeds on an empty database (seed.ts) is a map of the company's apps as connector cards. This
 * one is the working grid: PartForm itself as the page it is, the parts list wired out of it, FactoryForm's twin
 * under it, and the systems design and programmes live in, each wire one the server really feeds:
 *
 *   PartForm (its page, in the built-in browser)   →  Registered parts (a table, by its `out` port: filled when a
 *                                                     person goes live on the parts page and reads it)
 *                                                  →  BomForm (the Data Room's copy: certification, costs)
 *   Vision → PartForm, Creation → Vision           (connectors, read by the server each minute while wired)
 *   FactoryForm's twin → Stations                  (factorytwin.ts, laid as its own tool lays it)
 *   BomForm, FactoryForm → Airform Data Room
 *
 * Remaking is a person's own confirmed press, by an admin (tools.ts `remake_company_grid`). Nothing is deleted:
 * the grid as it was is kept whole as a grid of its own, "Form Industries, before <date>", with the grids that were
 * inside it, and uploaded files stay in the archive. Nothing here starts a browser, a machine or a model.
 */

import * as Y from "yjs";
import { boardMaps, COMPANY_APPS, putNote, TABLE_PORT, uid, type LinkDoc, type NoteDoc, type PanelDoc, type Port, type SectionDoc, type TableDoc } from "@foundation/protocol";
import { adoptChildGrid, createBoardRow, editBoard, getBoard, listBoards } from "./boards.ts";
import { CONNECTORS } from "./connectors.ts";
import { layFactoryTwin, TWIN_CONNECTOR, TWIN_SECTION } from "./factorytwin.ts";

export const COMPANY_BOARD = "company";
/** the remade layout's mark on the board (meta), so the grid can say which it is */
export const COMPANY_LAYOUT = 2;

const partformUrl = () => {
  const def = COMPANY_APPS.find((a) => a.id === "partform")!;
  return [def.env ?? []].flat().map((k) => process.env[k]).find(Boolean) || def.url!;
};

/** lay the remade grid into an empty board document; returns the cards by name, for the wires made after it */
export function layCompanyGrid(doc: Y.Doc, by: string): { cards: Record<string, PanelDoc>; sections: Record<string, SectionDoc> } {
  const m = boardMaps(doc);
  m.meta.set("name", "Form Industries");
  m.meta.set("layout", COMPANY_LAYOUT);
  m.grid.set("tracks", { cols: [1500, 1240], rows: [900, 820] });

  const section = (name: string, c: number, r: number): SectionDoc => {
    const s: SectionDoc = { id: uid("sec"), name, c0: c, r0: r, c1: c, r1: r };
    m.sections.set(s.id, s);
    return s;
  };
  const partSec = section("PartForm", 0, 0);
  const dataSec = section("Parts and BOM", 1, 0);
  const twinSec = section(TWIN_SECTION, 0, 1);
  const designSec = section("Design and programmes", 1, 1);

  const now = Date.now();
  let n = 0;
  const at = (sec: SectionDoc, name: string) => ({ sectionId: sec.id, name, x: 0, y: 0, float: false, bornAt: now + n++, createdBy: by });
  const port = (name: string, dir: Port["dir"], type: string): Port => ({ id: uid("port"), name, dir, type });
  const cards: Record<string, PanelDoc> = {};

  // PartForm fills its section: the page itself, shown by the server's own browser once a person goes live on it
  const partform: PanelDoc = {
    ...at(partSec, "PartForm"),
    id: uid("pnl"),
    kind: "panel",
    panel: "app",
    url: partformUrl(),
    via: "browser",
    text: "Airform BOM: every part and assembly, from OnShape",
    w: 1200,
    h: 760,
    ports: [port("designs", "in", "cad"), port("out", "out", "json")],
  };
  m.objects.set(partform.id, partform);
  m.sections.set(partSec.id, { ...partSec, host: partform.id });
  cards.partform = partform;

  const connector = (sec: SectionDoc, id: string, ports: Port[]): PanelDoc => {
    const c = CONNECTORS.find((x) => x.id === id)!;
    const p: PanelDoc = { ...at(sec, c.name), id: uid("pnl"), kind: "panel", panel: "connector", connector: id, text: c.role, w: 440, h: 300, ports };
    m.objects.set(p.id, p);
    cards[id] = p;
    return p;
  };
  const wire = (from: PanelDoc, fromPort: string, to: { id: string }, toPort: string, label: string) => {
    const l: LinkDoc = { id: uid("lnk"), from: { panel: from.id, port: from.ports.find((p) => p.name === fromPort)!.id }, to: { panel: to.id, port: toPort }, label, createdBy: by };
    m.links.set(l.id, l);
  };
  const inOf = (p: PanelDoc) => p.ports.find((x) => x.dir === "in")!.id;

  // what PartForm gives: its parts list as rows, and the same to the Data Room's BOM copy
  const parts: TableDoc = { ...at(dataSec, "Registered parts"), id: uid("tbl"), kind: "table", cols: 6, rows: 14, w: 760, h: 380 };
  m.objects.set(parts.id, parts);
  wire(partform, "out", parts, TABLE_PORT, "parts list");
  const bom = connector(dataSec, "bomform", [port("in", "in", "json"), port("out", "out", "json")]);
  wire(partform, "out", bom, inOf(bom), "parts and BOM lines");
  const start: NoteDoc & { text: string } = {
    ...at(dataSec, "Start here"),
    id: uid("note"),
    kind: "note",
    w: 440,
    h: 360,
    text: [
      "## Form Industries",
      "",
      "The company's working grid: PartForm, what it gives, the factory under it, and where design and programmes live.",
      "",
      "- **PartForm** is the real page. Press **Go live** on it (an admin, at this computer), open *Registered parts*, then **Read it again** in its neuron view: the rows land in **Registered parts**.",
      "- **BomForm**, **Vision**, **Creation** and the **Data Room** are read by the server while they are wired. One that is offline says why on its card.",
      "- **FactoryForm twin** follows FactoryForm on this computer: its stations fill their table as the twin has them.",
      "- **In · out** on any section opens its neuron view: what flows in, what it gives, and what it could.",
    ].join("\n"),
  };
  putNote(doc, start);

  // design flows into PartForm; programmes read what BOM and the factory give
  const vision = connector(designSec, "vision", [port("in", "in", "json"), port("out", "out", "cad")]);
  const creation = connector(designSec, "creation", [port("out", "out", "image")]);
  const dataroom = connector(designSec, "dataroom", [port("in", "in", "json")]);
  wire(creation, "out", vision, inOf(vision), "brand and merchandise designs");
  wire(vision, "out", partform, inOf(partform), "designs: parts and assemblies");
  wire(bom, "out", dataroom, inOf(dataroom), "certification progress and costs");

  return { cards, sections: { partform: partSec, data: dataSec, twin: twinSec, design: designSec } };
}

/**
 * Remake the Form Industries grid. The grid as it stands is first kept whole as a new grid (the same document,
 * with the grids that were inside it moved under the copy); then its sections, cards, cells, wires and note words
 * are taken off and the remade layout is laid, with FactoryForm's twin under PartForm.
 */
export function remakeCompanyGrid(by: string): { kept: { id: string; name: string }; sections: number; cards: number; wires: number } {
  const company = getBoard(COMPANY_BOARD);
  const day = new Date().toISOString().slice(0, 10);
  const name = `Form Industries, before ${day}`;
  const keptId = createBoardRow(name);
  const state = Y.encodeStateAsUpdate(company.doc);
  editBoard(keptId, "system", (doc) => {
    Y.applyUpdate(doc, state);
    boardMaps(doc).meta.set("name", name);
  });
  // the grids that were inside it go with the copy, where their sections still stand for them
  for (const b of listBoards()) if (b.parent === COMPANY_BOARD && b.id !== keptId) adoptChildGrid(b.id, keptId);

  const laid = editBoard(COMPANY_BOARD, "agent", (doc) => {
    const m = boardMaps(doc);
    for (const map of [m.links, m.cells, m.noteText, m.objects, m.sections, m.slack] as Array<Y.Map<unknown>>) for (const k of [...map.keys()]) map.delete(k);
    return layCompanyGrid(doc, by);
  });
  // FactoryForm's twin goes into the section kept for it, as its own tool lays it; the factory's run also feeds the Data Room
  layFactoryTwin(COMPANY_BOARD, by);
  editBoard(COMPANY_BOARD, "agent", (doc) => {
    const m = boardMaps(doc);
    const run = [...m.objects.values()].find((o) => o.kind === "panel" && (o as PanelDoc).connector === TWIN_CONNECTOR && (o as PanelDoc).ports.length > 0) as PanelDoc | undefined;
    const dataroom = laid.cards.dataroom;
    if (run) {
      const l: LinkDoc = { id: uid("lnk"), from: { panel: run.id, port: run.ports[0].id }, to: { panel: dataroom.id, port: dataroom.ports[0].id }, label: "builds and stations", createdBy: by };
      m.links.set(l.id, l);
    }
  });
  const m = boardMaps(company.doc);
  return { kept: { id: keptId, name }, sections: m.sections.size, cards: m.objects.size, wires: m.links.size };
}
