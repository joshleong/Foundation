/**
 * The editor's tools as a list, and what can be done to picked shapes as another: joining and cutting their outlines
 * (the drawing engine's work), and setting them out. The bar, the panel and the right-click menu all read these.
 *
 * An action takes the shapes and answers what to write; whoever runs it writes it, as one step.
 */
import { mapOutline, matrixBack, matrixTimes, outlineOf, placeOf, readOutline, through, uid, vectorPlaces, vectorTree, vectorWithin, withOutline, writeOutline, type VectorLoop, type VectorMatrix, type VectorNode } from "@foundation/protocol";
import type { Ask, Outlined } from "./engine/engine";
import { beside, distribute, middleOfPicked, reflect, rotateCopies, topmost, unionOf, type Change } from "./edit";
import { islands, moved, simpler } from "./path";
import { countOf } from "./points";

export type Tool = "pick" | "direct" | "pen" | "curve" | "pencil" | "scissors" | "rect" | "ellipse" | "frame" | "line" | "text" | "image" | "brush" | "rubber" | "area";
export interface ToolItem {
  id: Tool;
  name: string;
  /** what `keys()` prints; a lone letter is pressed alone */
  key: string;
  glyph: string;
  /** what it does, in a line */
  hint?: string;
  /** tools of one family stand under one button */
  family?: "pen";
}
export const TOOLS: ToolItem[] = [
  { id: "pick", name: "Select", key: "V", glyph: "M4 2.5 13 8 8.8 9 6.6 13z" },
  { id: "direct", name: "Points", key: "A", glyph: "M6.5 5 14 9.5 10.5 10.3 8.7 13.5zM2 2h3v3H2z" },
  { id: "pen", name: "Pen", key: "P", glyph: "M3 13l1-4 6.5-6.5 3 3L7 12zM9 4l3 3", family: "pen" },
  { id: "curve", name: "Curvature", key: "shift+C", glyph: "M2.5 12.5C3 5 8 2.5 13 5.5M1.5 11h2.5v2.5H1.5zM6 4h2.5v2.5H6zM12 4h2.5v2.5H12z", family: "pen" },
  { id: "pencil", name: "Pencil", key: "N", glyph: "M9.5 3.5 12.5 6.5 8 11l-3.5.5.5-3.5zM2 14c2-1.5 3.5 1 5.5 0s2.5-1.5 5-.5", family: "pen" },
  { id: "scissors", name: "Scissors", key: "C", glyph: "M5.8 9.7 12 2.5M10.2 9.7 4 2.5M4.5 9.3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM11.5 9.3a2 2 0 1 0 0 4 2 2 0 0 0 0-4z", family: "pen" },
  { id: "brush", name: "Brush", key: "B", glyph: "M13.5 2.5 7.5 8.5M7.2 8a2.4 2.4 0 0 0-3 2.3c0 1.4-.9 2.2-1.9 2.5 2.6 1.2 6.6.6 6.6-2.6A2.4 2.4 0 0 0 7.2 8z" },
  { id: "rubber", name: "Rubber", key: "E", glyph: "M5.5 13h7.5M9.5 3 13 6.5 7.5 12H5L2.8 9.7zM6 6.5 9.5 10" },
  { id: "area", name: "Area", key: "Q", glyph: "M8 3C4.7 3 2.5 4.6 2.5 6.6S4.7 10 8 10s5.5-1.4 5.5-3.4S11.3 3 8 3zM5 9.5c-1.5.6-1.5 2.4 0 2.4s1.3 1.6-.5 1.6" },
  { id: "rect", name: "Rectangle", key: "R", glyph: "M3 4h10v8H3z" },
  { id: "ellipse", name: "Ellipse", key: "O", glyph: "M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3z" },
  { id: "line", name: "Line", key: "L", glyph: "M3 13 13 3" },
  { id: "text", name: "Text", key: "T", glyph: "M3.5 4.5v-1h9v1M8 3.5v9M6.5 12.5h3" },
  { id: "frame", name: "Frame", key: "F", glyph: "M5 2v12M11 2v12M2 5h12M2 11h12" },
  { id: "image", name: "Picture", key: "I", glyph: "M2.5 3.5h11v9h-11zM2.5 11l3.5-3.5 3 3 2-2 2.5 2.5M10.5 6h.01" },
];

// ---------- what can be done to picked shapes

const shapeId = () => uid("v");

/** the parts of the drawing engine an action asks for */
export interface Engine {
  outline(ask: Omit<Extract<Ask, { op: "outline" }>, "op">): Promise<Outlined>;
  lettersOf(n: VectorNode): Promise<{ node: VectorNode | null; missing: number }>;
}
/** the engine in the page, fetched the first time it is asked for */
export const pageEngine: Engine = {
  outline: async (ask) => (await import("./engine/run")).outline(ask),
  lettersOf: async (n) => (await import("./letters")).lettersOf(n),
};
export interface Outcome extends Change {
  /** the shapes to have picked after it */
  ids: string[];
  /** worth telling the person */
  said?: string;
}
export interface ShapeAction {
  id: string;
  name: string;
  glyph: string;
  /** it asks for a number first: its name, what to offer, and what it may be */
  amount?: { name: string; value(nodes: readonly VectorNode[], picked: readonly string[]): number; min: number; max: number };
  enabled(nodes: readonly VectorNode[], picked: readonly string[]): boolean;
  /** what to write; null when there is nothing to do. An error's message is for the person */
  run(nodes: readonly VectorNode[], picked: readonly string[], with_?: { by?: number; /** what copies go round (their own middle, unset) */ about?: [number, number]; fresh?: () => string; engine?: Engine }): Promise<Outcome | null>;
}

const ONE: VectorMatrix = [1, 0, 0, 1, 0, 0];
type Places = ReturnType<typeof vectorPlaces>;
const inkable = (n: VectorNode) => n.type === "rect" || n.type === "ellipse" || n.type === "path" || n.type === "text";
/** the drawn shapes in a picked one, back to front */
function leavesOf(nodes: readonly VectorNode[], top: VectorNode): VectorNode[] {
  const mine = vectorWithin(nodes, [top.id]);
  const order = drawnOrder(nodes);
  return nodes.filter((n) => mine.has(n.id) && inkable(n) && !n.hidden).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}
/** each shape's place in the order they are drawn, across every group */
function drawnOrder(nodes: readonly VectorNode[]): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (list: ReturnType<typeof vectorTree>) => list.forEach((b) => (out.set(b.node.id, out.size), walk(b.kids)));
  walk(vectorTree(nodes));
  return out;
}
const topsOf = (nodes: readonly VectorNode[], picked: readonly string[]) => {
  const order = drawnOrder(nodes);
  return topmost(nodes, picked).sort((a, b) => order.get(a.id)! - order.get(b.id)!);
};
/** nothing locked, hidden, a frame or a picture among them */
const allInk = (nodes: readonly VectorNode[], picked: readonly string[]) => {
  const mine = vectorWithin(nodes, picked);
  const all = nodes.filter((n) => mine.has(n.id));
  return all.length > 0 && all.every((n) => !n.locked && (inkable(n) || n.type === "group"));
};
const parentAt = (places: Places, n: VectorNode): VectorMatrix => (n.in && places.get(n.in)?.m) || ONE;

interface Edge {
  /** in the sheet's own space */
  d: string;
  evenodd: boolean;
}
async function edgeOf(n: VectorNode, places: Places, engine: Engine): Promise<Edge> {
  const shape = n.type === "text" ? (await engine.lettersOf(n)).node : n;
  if (!shape) return { d: "", evenodd: false };
  const m = matrixTimes(parentAt(places, n), [...(shape.m ?? [1, 0, 0, 1]), shape.x, shape.y] as VectorMatrix);
  return { d: mapOutline(outlineOf(shape), (x, y) => through(m, x, y)), evenodd: !!shape.evenodd };
}
type Two = "unite" | "cut" | "common" | "apart";
const both = (engine: Engine, how: Two, a: Edge, b: Edge): Promise<Edge> => engine.outline({ do: how, a: a.d, a_evenodd: a.evenodd, b: b.d, b_evenodd: b.evenodd });
/** a group is one shape here: what is in it, together */
async function operand(nodes: readonly VectorNode[], top: VectorNode, places: Places, engine: Engine) {
  const leaves = leavesOf(nodes, top);
  let edge = await edgeOf(leaves[0]!, places, engine);
  for (const n of leaves.slice(1)) edge = await both(engine, "unite", edge, await edgeOf(n, places, engine));
  return { top, leaves, edge };
}
/** smaller than this is a sliver the sums left, not a shape */
const LEAST = 0.01;
/** a new shape with this edge, in a look, standing where `top` stands among its siblings */
function drawnAs(look: VectorNode, top: VectorNode, d: string | VectorLoop[], places: Places, over: Partial<VectorNode>): VectorNode | null {
  const m = places.get(look.id)!.m;
  const back = matrixBack(m);
  const loops = readOutline(mapOutline(typeof d === "string" ? d : writeOutline(d), (x, y) => through(back, x, y)));
  if (!loops?.length) return null;
  const { text: _text, edits: _edits, made: _made, in: _in, ...rest } = look;
  return withOutline({ ...rest, ...(top.in ? { in: top.in } : {}), at: top.at, ...placeOf(matrixTimes(matrixBack(parentAt(places, top)), m)), evenodd: true, ...over }, loops);
}
const gone = (nodes: readonly VectorNode[], tops: readonly VectorNode[], kept: ReadonlySet<string> = new Set()) => [...vectorWithin(nodes, tops.map((n) => n.id))].filter((id) => !kept.has(id));

function pathfinder(id: string, name: string, glyph: string, how: Two): ShapeAction {
  return {
    id, name, glyph,
    enabled: (nodes, picked) => topmost(nodes, picked).length > 1 && allInk(nodes, picked),
    async run(nodes, picked, { engine = pageEngine } = {}) {
      const places = vectorPlaces(nodes);
      const tops = topsOf(nodes, picked).filter((n) => leavesOf(nodes, n).length);
      if (tops.length < 2) return null;
      const all = await Promise.all(tops.map((n) => operand(nodes, n, places, engine)));
      let edge = all[0]!.edge;
      for (const next of all.slice(1)) edge = await both(engine, how, edge, next.edge);
      // Illustrator's rule: what is cut keeps its own look, anything else takes the front one's
      const from = how === "cut" ? all[0]! : all[all.length - 1]!;
      const look = from.leaves[how === "cut" ? 0 : from.leaves.length - 1]!;
      const pieces = islands(readOutline(edge.d) ?? [], LEAST).flat();
      const node = pieces.length ? drawnAs(look, from.top, pieces, places, { id: from.top.id, ...(from.top.name ? { name: from.top.name } : {}) }) : null;
      if (!node) throw new Error(how === "common" ? "Those shapes have no part in common" : "Nothing would be left of those shapes");
      return { put: [node], drop: gone(nodes, tops, new Set([node.id])), ids: [node.id] };
    },
  };
}

/** every leaf of the picked shapes that `which` takes, each made into what `to` says */
async function eachLeaf(nodes: readonly VectorNode[], picked: readonly string[], which: (n: VectorNode) => boolean, to: (n: VectorNode, places: Places) => Promise<{ put: VectorNode[]; ids?: string[] } | null>): Promise<Outcome | null> {
  const places = vectorPlaces(nodes);
  const put: VectorNode[] = [];
  const ids: string[] = [];
  for (const top of topsOf(nodes, picked))
    for (const n of leavesOf(nodes, top)) {
      const got = which(n) ? await to(n, places) : null;
      if (!got) continue;
      put.push(...got.put);
      ids.push(...(got.ids ?? got.put.map((k) => k.id)));
    }
  return put.length ? { put, ids } : null;
}
const someLeaf = (which: (n: VectorNode) => boolean) => (nodes: readonly VectorNode[], picked: readonly string[]) => allInk(nodes, picked) && topmost(nodes, picked).some((n) => leavesOf(nodes, n).some(which));
/** a round number near a share of how large the picked shapes are */
const shareOf = (share: number) => (nodes: readonly VectorNode[], picked: readonly string[]) => {
  const places = vectorPlaces(nodes);
  const box = unionOf(topmost(nodes, picked).flatMap((n) => places.get(n.id)?.box ?? []));
  const v = Math.max(box?.w ?? 0, box?.h ?? 0) * share || 1;
  const ten = 10 ** Math.floor(Math.log10(v));
  return Number((Math.max(1, Math.round(v / ten)) * ten).toPrecision(2));
};
const lined = (n: VectorNode) => n.type !== "text" && !!n.stroke && n.stroke.w > 0;
const wordsOnly = (n: VectorNode) => n.type === "text";

export const pathActions: ShapeAction[] = [
  pathfinder("unite", "Unite", "M2.5 2.5h7v4h4v7h-7v-4h-4z", "unite"),
  pathfinder("minus", "Minus front", "M2.5 2.5h7v4h-3v3h-4zM10 11.5h4", "cut"),
  pathfinder("intersect", "Intersect", "M6.5 6.5h3v3h-3zM2.5 5V2.5H5M11 13.5h2.5V11", "common"),
  pathfinder("exclude", "Exclude", "M2.5 2.5h7v7h-7zM6.5 6.5h7v7h-7zM7 9l2-2", "apart"),
  {
    id: "divide", name: "Divide", glyph: "M2.5 2.5H9V5H5v4H2.5zM6.7 6.7h2.6v2.6H6.7zM11 7h2.5v6.5H7V11h4z",
    enabled: (nodes, picked) => topmost(nodes, picked).length > 1 && allInk(nodes, picked),
    async run(nodes, picked, { engine = pageEngine, fresh = shapeId } = {}) {
      const places = vectorPlaces(nodes);
      const tops = topsOf(nodes, picked).filter((n) => leavesOf(nodes, n).length);
      if (tops.length < 2) return null;
      if (tops.length > 60) throw new Error("Divide takes up to 60 shapes at a time");
      const solid = (e: Edge): Edge | null => {
        const loops = islands(readOutline(e.d) ?? [], LEAST).flat();
        return loops.length ? { d: writeOutline(loops), evenodd: true } : null;
      };
      let regions: Array<{ edge: Edge; look: VectorNode; top: VectorNode }> = [];
      for (const top of tops) {
        const s = await operand(nodes, top, places, engine);
        const mine = { look: s.leaves[s.leaves.length - 1]!, top };
        const next: typeof regions = [];
        let rest: Edge | null = s.edge;
        for (const r of regions) {
          const shared = solid(await both(engine, "common", r.edge, s.edge));
          if (!shared) {
            next.push(r);
            continue;
          }
          // a part under two shapes shows the front one
          next.push({ edge: shared, ...mine });
          const apart = solid(await both(engine, "cut", r.edge, s.edge));
          if (apart) next.push({ ...r, edge: apart });
          rest = rest && solid(await both(engine, "cut", rest, r.edge));
        }
        rest = rest && solid(await engine.outline({ do: "plain", a: rest.d, a_evenodd: rest.evenodd }));
        regions = rest ? [...next, { edge: rest, ...mine }] : next;
      }
      const pieces = regions.flatMap((r) => islands(readOutline(r.edge.d) ?? [], LEAST).map((loops) => ({ ...r, loops })));
      const put = pieces.flatMap((p, i) => drawnAs(p.look, p.top, p.loops, places, { id: fresh(), at: beside(nodes, p.top, "front", i, pieces.length) }) ?? []);
      if (!put.length) throw new Error("Those shapes have no inside to divide");
      return { put, drop: gone(nodes, tops), ids: put.map((n) => n.id), said: `${put.length} pieces` };
    },
  },
  {
    id: "offset", name: "Offset path", glyph: "M6 6h4v4H6zM4.5 3h7A1.5 1.5 0 0 1 13 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 11.5v-7A1.5 1.5 0 0 1 4.5 3z",
    amount: { name: "Offset by", value: shareOf(0.05), min: -10_000, max: 10_000 },
    enabled: someLeaf(() => true),
    async run(nodes, picked, { by, engine = pageEngine, fresh = shapeId } = {}) {
      const off = by ?? shareOf(0.05)(nodes, picked);
      if (!off) return null;
      const got = await eachLeaf(nodes, picked, () => true, async (n, places) => {
        const e = await edgeOf(n, places, engine);
        const open = n.type === "path" && (readOutline(e.d) ?? []).every((l) => !l.closed);
        const grown = open ? await engine.outline({ do: "drawn", a: e.d, by: Math.abs(off) * 2, join: "round", cap: "round" }) : await engine.outline({ do: "grow", a: e.d, a_evenodd: e.evenodd, by: off });
        // a larger one goes behind the shape it came from, a smaller one in front: both show
        const node = drawnAs(n, n, grown.d, places, { id: fresh(), at: beside(nodes, n, off > 0 ? "behind" : "front"), ...(n.name ? { name: `${n.name} offset` } : {}) });
        return node && { put: [node] };
      });
      if (!got) throw new Error("Nothing is left that far in");
      return got;
    },
  },
  {
    id: "outline-line", name: "Outline line", glyph: "M2.5 11l8.5-8.5 2.5 2.5L5 13.5z",
    enabled: someLeaf(lined),
    run: (nodes, picked, { engine = pageEngine, fresh = shapeId } = {}) => eachLeaf(nodes, picked, lined, async (n) => {
      const { stroke: s, effects, ...rest } = n;
      const own: Edge = { d: outlineOf(n), evenodd: !!n.evenodd };
      // a line outside a shape with no fill is drawn on its edge (VectorFace)
      const side = s!.align === "outside" && !n.fills ? undefined : s!.align;
      let edge: Edge = await engine.outline({ do: "drawn", a: own.d, by: side ? s!.w * 2 : s!.w, cap: s!.cap, join: s!.join, dash: s!.dash });
      if (side) edge = await both(engine, side === "inside" ? "common" : "cut", edge, own);
      const loops = readOutline(edge.d);
      if (!loops?.length) return null;
      const line = withOutline({ ...rest, fills: s!.paints, evenodd: true }, loops);
      if (!n.fills) return { put: [effects ? { ...line, effects } : line] };
      const { stroke: _stroke, ...filled } = n;
      const id = fresh();
      return { put: [filled, { ...line, id, name: `${n.name ?? "Shape"} line`, at: beside(nodes, n, side === "outside" ? "behind" : "front") }], ids: [n.id, id] };
    }),
  },
  {
    id: "simplify", name: "Simplify", glyph: "M3 11.5C4.5 4 11.5 4 13 11.5M1.5 11.5h3v2h-3zM11.5 11.5h3v2h-3z",
    amount: { name: "Stay within", value: shareOf(0.005), min: 0.01, max: 1000 },
    enabled: someLeaf((n) => n.type === "path"),
    // not the engine's: it takes every bend of a traced line for a corner and keeps them all
    async run(nodes, picked, { by = shareOf(0.005)(nodes, picked) } = {}) {
      let [was, is] = [0, 0];
      const got = await eachLeaf(nodes, picked, (n) => n.type === "path", async (n, places) => {
        const m = places.get(n.id)!.m;
        const loops = readOutline(outlineOf(n));
        if (!loops) return null;
        const few = simpler(moved(loops, m), by);
        const [before, after] = [countOf(loops), countOf(few)];
        was += before;
        is += after;
        return after < before ? { put: [withOutline(n, moved(few, matrixBack(m)))] } : null;
      });
      if (!got) throw new Error("It has no point to spare at that distance");
      return { ...got, ids: [...picked], said: `${was} points are ${is} now` };
    },
  },
  {
    id: "words", name: "Words to outlines", glyph: "M2.5 13.5 6.7 2.5h2.6l4.2 11h-2.4l-1-2.8H5.9l-1 2.8zM6.6 8.6h2.8L8 4.8z",
    enabled: someLeaf(wordsOnly),
    async run(nodes, picked, { engine = pageEngine } = {}) {
      let missing = 0;
      let other = 0;
      const got = await eachLeaf(nodes, picked, wordsOnly, async (n) => {
        const { node, missing: m } = await engine.lettersOf(n);
        missing += m;
        if (n.text!.font && !/^hanken grotesk/i.test(n.text!.font)) other++;
        // the type draws a letter as strokes that lie over each other: here they are one edge, as a person would edit it
        const clean = node && readOutline((await engine.outline({ do: "plain", a: node.d! })).d);
        return clean?.length ? { put: [withOutline({ ...node!, evenodd: true }, clean)] } : null;
      });
      if (!got) throw new Error("None of those letters are in Foundation's own type");
      const said = [...(other ? ["The outlines are Hanken Grotesk: the engine has no other type."] : []), ...(missing ? [`${missing} letter${missing === 1 ? " is" : "s are"} not in it and left out.`] : [])].join(" ");
      return { ...got, ids: [...picked], ...(said ? { said } : {}) };
    },
  },
];
/** the pathfinder needs outlines; these need only places */
const arranged = (id: string, name: string, glyph: string, least: number, to: (nodes: readonly VectorNode[], picked: readonly string[]) => VectorNode[]): ShapeAction => ({
  id, name, glyph,
  enabled: (nodes, picked) => topmost(nodes, picked).length >= least && !nodes.some((n) => picked.includes(n.id) && n.locked),
  run: async (nodes, picked) => {
    const put = to(nodes, picked);
    return put.length ? { put, ids: [...picked] } : null;
  },
});
export const arrangeActions: ShapeAction[] = [
  arranged("reflect-across", "Reflect left to right", "M8 2v12M6 4.5v7L2 11.5zM10 4.5v7l4 0z", 1, (n, p) => reflect(n, p, "across")),
  arranged("reflect-down", "Reflect top to bottom", "M2 8h12M4.5 6h7V2zM4.5 10h7v4z", 1, (n, p) => reflect(n, p, "down")),
  arranged("spread-across", "Even spaces across", "M2.5 3v10M13.5 3v10M6.5 5h3v6h-3z", 3, (n, p) => distribute(n, p, "across")),
  arranged("spread-down", "Even spaces down", "M3 2.5h10M3 13.5h10M5 6.5h6v3H5z", 3, (n, p) => distribute(n, p, "down")),
  {
    id: "rotate-copies", name: "Copies all round", glyph: "M7 2h2v4H7zM7 10h2v4H7zM2 7h4v2H2zM10 7h4v2h-4z",
    amount: { name: "How many", value: () => 6, min: 2, max: 120 },
    enabled: (nodes, picked) => topmost(nodes, picked).length > 0,
    run: async (nodes, picked, { by = 6, about = middleOfPicked(nodes, picked), fresh = shapeId } = {}) => rotateCopies(nodes, picked, Math.round(by), about, fresh),
  },
];
