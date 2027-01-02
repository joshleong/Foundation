/**
 * Drawings on the one tool surface (tools.ts spreads these into TOOLS, so runTool's request_id replay, viewer refusal
 * and audit row apply as to any tool). A drawing's shapes are the board's (protocol vectors.ts), one entry each, so an
 * agent and a person can work on one drawing at once. A picture in it is a file of this grid, never an address.
 */
import { z } from "zod";
import { boardMaps, describeVector, setVectorNodes, vectorArtFrom, vectorFiles, vectorNodeFrom, vectorNodesOf, vectorWithin, VECTOR_NODES_MAX, type PanelDoc, type PanelKind, type VectorArt, type VectorNode } from "@foundation/protocol";
import { editBoard, getBoard } from "./boards.ts";
import { one } from "./db.ts";
import { HttpError } from "./http.ts";
import type { BoardTool, ToolCtx } from "./tools.ts";

interface Helpers {
  addPanel(ctx: ToolCtx, p: { section?: string; panel: PanelKind; name: string; w?: number; h?: number; art?: VectorArt }): PanelDoc;
  touch(ctx: ToolCtx, objectId: string | undefined, text: string): void;
}

const shape = z.record(z.string(), z.unknown());
const SHAPES = [
  "Each shape: { id, type, at, x, y, w, h } and what it needs. type: frame and group hold others (a child says in: <its id>), rect, ellipse, path, text, image. at orders siblings, higher in front. x and y are in the parent's space; m: [a,b,c,d] turns or flips it.",
  "path: d, absolute M L C Q Z only, in the shape's own space from 0,0 to w,h (evenodd for holes). text: { chars, size, font, weight, italic, underline, strike, align: center|right, valign: middle|bottom, line, letter, wrap, fixed (the box keeps its height), runs: [{ n, and what differs of font, weight, italic, underline, strike, size, color }] in order for words of mixed styles }. fills: a list of { kind: \"solid\", color: \"#rrggbb\", a } or { kind: \"linear\"|\"radial\", stops: [{ at: 0..1, color, a }] } or { kind: \"image\", src: \"/files/<id>\", fit: cover|contain }; image needs one of those.",
  "stroke: { paints, w, align: inside|outside, cap, join, dash }. radius rounds a rect or a frame. opacity, effects ([{ kind: \"shadow\", x, y, r, color, a }, { kind: \"blur\", r }]), clip (a frame), mask, name. job (cut, score, engrave, skip): what a laser cutter does with it.",
  "paint is a layer a person painted on and stroke a stroke in it: move, hide, rename or order the layer as any shape, and leave its strokes be.",
  "A group with `made` was drawn by a plugin from the settings in it: its shapes are drawn again from them when a person turns a dial, so change what is around it, or leave it be.",
].join(" ");

function read(ctx: ToolCtx, raw: unknown[]): VectorNode[] {
  const nodes = raw.map((v, i) => {
    const n = vectorNodeFrom(v);
    if (!n) throw new HttpError(400, `Shape ${i + 1} can't be read. ${SHAPES}`);
    return n;
  });
  if (new Set(nodes.map((n) => n.id)).size !== nodes.length) throw new HttpError(400, "Two shapes have the same id");
  for (const f of vectorFiles(nodes)) if (one<{ board_id: string }>("select board_id from files where id = ? and archived_at is null", f)?.board_id !== ctx.boardId) throw new HttpError(404, `No file ${f} on this grid: upload the picture here first`);
  return nodes;
}
function drawingOn(ctx: ToolCtx, id: string): PanelDoc {
  const o = boardMaps(getBoard(ctx.boardId).doc).objects.get(id);
  if (o?.kind !== "panel" || o.panel !== "vector") throw new HttpError(404, `No drawing ${id} on this grid`);
  return o;
}

export function vectorTools({ addPanel, touch }: Helpers): BoardTool[] {
  return [
    {
      name: "add_drawing",
      description: `Make a drawing: a card of editable vector shapes, paths, text and pictures (a logo, a diagram, a label, a picture with words on it). A person can open it and change any shape, so make words text, never outlines. w and h are the drawing's own size, which the shapes are placed in. ${SHAPES}`,
      schema: z.object({ section: z.string().optional(), name: z.string().trim().min(1).max(200), w: z.number().min(1).max(20_000), h: z.number().min(1).max(20_000), mm: z.boolean().optional().describe("one unit is a millimetre: a label, a menu, something to cut"), shapes: z.array(shape).min(1).max(VECTOR_NODES_MAX), request_id: z.string().optional() }),
      write: true,
      run: (ctx: ToolCtx, { section, name, w, h, mm, shapes }: { section?: string; name: string; w: number; h: number; mm?: boolean; shapes: unknown[] }) => {
        const nodes = read(ctx, shapes);
        const k = Math.min(1, 1600 / w, 1200 / h);
        const card = addPanel(ctx, { section, panel: "vector", name, w: Math.max(80, w * k), h: Math.max(60, h * k), art: { w, h, ...(mm ? { mm: true as const } : {}) } });
        editBoard(ctx.boardId, "agent", (doc) => setVectorNodes(doc, card.id, nodes));
        touch(ctx, card.id, `drew “${name}”`);
        return { id: card.id, section: card.sectionId, ...describeVector(nodes) };
      },
    },
    {
      name: "read_drawing",
      description: "Read a drawing's shapes as they are now, back to front, so one can be changed with edit_drawing.",
      schema: z.object({ card: z.string().describe("the drawing's id") }),
      run: (ctx: ToolCtx, { card }: { card: string }) => {
        const o = drawingOn(ctx, card);
        return { id: o.id, name: o.name, art: vectorArtFrom(o.art), shapes: vectorNodesOf(getBoard(ctx.boardId).doc, card) };
      },
    },
    {
      name: "edit_drawing",
      description: `Change a drawing: put writes shapes whole (a new id adds one, an id that is there replaces it: read_drawing first and send back all of its fields), remove takes shapes away with what they hold, and needs confirm: true. Shapes you don't name stay as they are. ${SHAPES}`,
      schema: z.object({ card: z.string().describe("the drawing's id"), put: z.array(shape).max(VECTOR_NODES_MAX).optional(), remove: z.array(z.string().max(80)).max(VECTOR_NODES_MAX).optional(), confirm: z.boolean().optional(), request_id: z.string().optional() }),
      write: true,
      run: (ctx: ToolCtx, { card, put = [], remove = [], confirm }: { card: string; put?: unknown[]; remove?: string[]; confirm?: boolean }) => {
        const o = drawingOn(ctx, card);
        if (remove.length && !confirm) return "nothing changed: taking shapes away needs confirm: true, after checking with the person";
        const nodes = read(ctx, put);
        const after = editBoard(ctx.boardId, "agent", (doc) => {
          const was = vectorNodesOf(doc, card);
          const gone = vectorWithin(was, remove.filter((id) => was.some((n) => n.id === id)));
          const count = new Set([...was.filter((n) => !gone.has(n.id)).map((n) => n.id), ...nodes.map((n) => n.id)]).size;
          if (count > VECTOR_NODES_MAX) throw new HttpError(400, `A drawing holds at most ${VECTOR_NODES_MAX} shapes`);
          setVectorNodes(doc, card, nodes, [...gone]);
          return vectorNodesOf(doc, card);
        });
        touch(ctx, card, `changed the drawing “${o.name}”`);
        return { id: card, ...describeVector(after) };
      },
    },
  ] as unknown as BoardTool[];
}
