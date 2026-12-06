/**
 * Vision's tools on the one tool surface (tools.ts spreads these into TOOLS, so runTool's request_id replay, viewer
 * refusal and audit row apply as to any tool). An agent reads the kept catalogue (nothing is started for it: formtools.ts
 * keptCatalog), puts a tool card on the grid and sets its
 * values; there is no tool that runs one. Running is a person's press on the card (formtools.ts, the route).
 */

import { z } from "zod";
import {
  appendSection,
  boardMaps,
  CAD_IN_PORT,
  describeToolCatalog,
  NODE_H,
  NODE_W,
  nodeParams,
  nodePorts,
  putNote,
  setTableCells,
  TABLE_PORT,
  TOOL_H,
  TOOL_W,
  toolParams,
  toolPorts,
  uid,
  type LinkDoc,
  type NoteDoc,
  type PanelDoc,
  type PanelKind,
  type Port,
  type TableDoc,
  type ToolDoc,
  type ToolSpec,
} from "@foundation/protocol";
import { editBoard, getBoard } from "./boards.ts";
import { keptCatalog, toolSpec } from "./formtools.ts";
import { HttpError } from "./http.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";

const paramsSchema = z.record(z.union([z.string(), z.number()])).describe("the tool's params by name (describe_form_tools lists them); left out: the tool's own (its preset's) values. An empty string clears one");

interface Helpers {
  addPanel(ctx: ToolCtx, p: { section?: string; panel: PanelKind; name: string; ports?: Array<Omit<Port, "id"> & { id?: string }>; w?: number; h?: number; tool?: ToolDoc }): PanelDoc;
  touch(ctx: ToolCtx, objectId: string | undefined, text: string): void;
}

/** an agent's name on what it set up (a person's own call leaves none: they press Run themselves) */
const setUpBy = (ctx: ToolCtx) => (ctx.person ? {} : { setUpBy: ctx.actor });

export function formToolTools({ addPanel, touch }: Helpers): BoardTool[] {
  return [
    {
      name: "describe_form_tools",
      description:
        "Vision's design tools a person can run from a card on the grid (WoodForm's drawer and cabinet organisers with CAM for the CNC router, ShapeForm's surfboards, the PEO power stage, SystemForm's simulated day, ComputeForm's inference node): each tool's params with their kinds, units and bounds, and its out ports (tables, a 3D model, files). Read it before add_form_tool.",
      schema: z.object({}),
      run: async () => ({
        ...describeToolCatalog(keptCatalog()),
        how: "add_form_tool puts a tool card in a section and set_form_tool sets its values. Nothing runs until a person presses Run on the card: say so, and don't wait for it. Once run, its out ports carry tables (wire one into a table with connect, to_port rows, or into a logic node's in), a model (wire it into a CAD card's model port) and lists of files kept in the grid's files. A record or a one-row table wired into its `params` port sets the fields it names.",
      }),
    },
    {
      name: "add_form_tool",
      description: "Put one of Vision's design tools on the grid as a card (describe_form_tools lists them and their params). It runs nothing: a person presses Run on the card. Tell them so.",
      schema: z.object({ section: z.string().optional(), tool: z.string().max(80), params: paramsSchema.optional(), name: z.string().max(80).optional(), request_id: z.string().optional() }),
      write: true,
      run: async (ctx: ToolCtx, i: { section?: string; tool: string; params?: Record<string, string | number>; name?: string }) => {
        const spec = toolSpec(i.tool);
        const params = toolParams(spec, i.params);
        const card = addPanel(ctx, { section: i.section, panel: "tool", name: i.name?.trim() || spec.name, ports: toolPorts(spec), w: TOOL_W, h: TOOL_H, tool: { id: spec.id, params, ...setUpBy(ctx) } });
        touch(ctx, card.id, `set up ${spec.name}`);
        return { id: card.id, tool: spec.id, params, ports: toolPorts(spec).map((p) => `${p.dir} ${p.name}`), note: "Nothing has run: a person presses Run on the card." };
      },
    },
    {
      name: "set_form_tool",
      description: "Set a Vision tool card's values (merged over what it has; numbers are held to their bounds, a choice must be one of its own; an empty string clears a value back to the tool's own). An ordinary change: a person's ⌘Z takes it back. It runs nothing.",
      schema: z.object({ card: z.string(), params: paramsSchema, request_id: z.string().optional() }),
      write: true,
      run: async (ctx: ToolCtx, i: { card: string; params: Record<string, string | number> }) => {
        const doc0 = boardMaps(getBoard(ctx.boardId).doc).objects.get(i.card);
        if (doc0?.kind !== "panel" || doc0.panel !== "tool" || !doc0.tool) throw new HttpError(404, `no Vision tool card ${i.card} on this board`);
        const spec = toolSpec(doc0.tool.id);
        const out = editBoard(ctx.boardId, "agent", (doc) => {
          const m = boardMaps(doc);
          const o = m.objects.get(i.card) as PanelDoc | undefined;
          if (o?.kind !== "panel" || !o.tool) throw new HttpError(404, `no Vision tool card ${i.card} on this board`);
          const merged: Record<string, unknown> = { ...o.tool.params, ...i.params };
          const tool: ToolDoc = { ...o.tool, params: toolParams(spec, merged), ...setUpBy(ctx) };
          m.objects.set(o.id, { ...o, tool });
          return { id: o.id, name: o.name, tool };
        });
        touch(ctx, out.id, `set “${out.name}”`);
        return { id: out.id, tool: out.tool.id, params: out.tool.params, note: "Nothing has run: a person presses Run on the card." };
      },
    },
    {
      name: "lay_form_tool_examples",
      description:
        "Lay worked examples of Vision's tools wired into the grid, in a \"Workshop\" section: WoodForm's organiser with its cut list wired into a table; ShapeForm's surfboard with its model wired into a CAD card and its facts into a table; SystemForm's day through a logic filter into a table. It runs nothing: each fills when a person presses Run on its tool card. Laid once per board.",
      schema: z.object({ request_id: z.string().optional() }),
      write: true,
      run: async (ctx: ToolCtx) => {
        const specs = ["woodform.organiser", "shapeform.board", "system.day"].map((id) => toolSpec(id));
        const out = layFormToolExamples(ctx.boardId, ctx.actor, specs as [ToolSpec, ToolSpec, ToolSpec]);
        if (!out.already) touch(ctx, undefined, `laid the Vision tool examples (${out.cards.length} cards, ${out.links.length} wires)`);
        return { ...out, note: out.already ? "already laid" : "Nothing has run: a person presses Run on each tool card." };
      },
    },
  ] as unknown as BoardTool[];
}

export const WORKSHOP_SECTION = "Workshop";

/** the Workshop section: three tools wired into tables, a CAD card and a logic filter. Laid once; runs nothing */
export function layFormToolExamples(boardId: string, actor: string, [wood, shape, day]: [ToolSpec, ToolSpec, ToolSpec]): { section: string; already?: boolean; cards: string[]; links: string[] } {
  return editBoard(boardId, "agent", (doc) => {
    const m = boardMaps(doc);
    const had = [...m.sections.values()].find((s) => s.name === WORKSHOP_SECTION);
    if (had && [...m.objects.values()].some((o) => o.sectionId === had.id)) return { section: had.id, already: true, cards: [], links: [] };
    const sec = had ?? appendSection(doc, WORKSHOP_SECTION);
    const now = Date.now();
    const cards: string[] = [];
    const links: string[] = [];
    let n = 0;
    const base = (name: string) => ({ sectionId: sec.id, name, x: 0, y: 0, float: false, bornAt: now + n++, createdBy: actor });
    const put = <T extends { id: string }>(o: T): T => {
      m.objects.set(o.id, o as never);
      cards.push(o.id);
      return o;
    };
    const tool = (spec: ToolSpec) => put({ ...base(spec.name), id: uid("pnl"), kind: "panel", panel: "tool", w: TOOL_W, h: TOOL_H, ports: toolPorts(spec), tool: { id: spec.id, params: {} } } as PanelDoc);
    const table = (name: string, feed?: TableDoc["feed"]) => {
      const t = put<TableDoc>({ ...base(name), id: uid("tbl"), kind: "table", cols: 6, rows: 12, ...(feed ? { feed } : {}) });
      // its cell map is made with it (never lazily: index.ts tableCellMap)
      setTableCells(doc, t.id, {});
      return t;
    };
    const join = (from: string, fromPort: string, to: string, toPort: string, label?: string) => {
      const l: LinkDoc = { id: uid("lnk"), from: { panel: from, port: fromPort }, to: { panel: to, port: toPort }, ...(label ? { label } : {}), createdBy: actor };
      m.links.set(l.id, l);
      links.push(l.id);
    };
    const tablePort = (spec: ToolSpec, port: string) => {
      if (!spec.outputs.some((o) => o.port === port)) throw new HttpError(409, `${spec.name} has no out port “${port}” in Vision's catalogue now`);
      return port;
    };

    const w = tool(wood);
    const cuts = table(`Cut list · from ${wood.name}`);
    join(w.id, tablePort(wood, "cutList"), cuts.id, TABLE_PORT, "cut list");

    const s = tool(shape);
    const cad = put({ ...base("Surfboard · 3D, from ShapeForm"), id: uid("pnl"), kind: "panel", panel: "file", w: 420, h: 340, mime: "model/stl", ports: [{ id: CAD_IN_PORT, name: CAD_IN_PORT, dir: "in", type: "cad" }] } as PanelDoc);
    join(s.id, tablePort(shape, "board"), cad.id, CAD_IN_PORT, "board");
    const facts = table(`Board facts · from ${shape.name}`, { columns: "What, Value, Unit" });
    join(s.id, tablePort(shape, "facts"), facts.id, TABLE_PORT, "facts");

    const d = tool(day);
    const sunny = put({ ...base("Over 2 kW of sun"), id: uid("pnl"), kind: "panel", panel: "node", w: NODE_W, h: NODE_H, ports: nodePorts("filter"), logic: { op: "filter", params: nodeParams("filter", { where: "Solar (kW) > 2" }) } } as PanelDoc);
    const sunTable = table(`Sunny quarter-hours · from ${day.name}`, { columns: "Hour, Solar (kW), Load (kW), Battery charge (%)" });
    join(d.id, tablePort(day, "day"), sunny.id, "in", "the day");
    join(sunny.id, "out", sunTable.id, TABLE_PORT);

    const how: NoteDoc & { text: string } = {
      ...base("How these work"),
      id: uid("note"),
      kind: "note",
      w: 420,
      h: 300,
      text: [
        "Each card here is one of Vision's design tools. Set its values and press **Run**: it runs on this server's computer and what it made arrives on its ports.",
        "",
        `- **${wood.name} → Cut list**: the parts to cut, wired into a table. Its G-code and sheets are files on the card; a .nc opens as text.`,
        `- **${shape.name} → 3D and facts**: the board's STL in the CAD card, its volume and sizes in the table.`,
        `- **${day.name} → Filter → table**: the day every 15 minutes, filtered to the quarter-hours with more than 2 kW of sun (change the filter's clause to ask another question).`,
        "",
        "Change a value and the card says its results are for other values until the next Run. **Open in Vision** shows the tool with everything it has.",
      ].join("\n"),
    };
    putNote(doc, how);
    cards.push(how.id);
    return { section: sec.id, cards, links };
  });
}
