/**
 * A drawing on the grid (2026-12-28, Josh: "add new primitives like vector format primitives that we can use to edit the
 * logos and the images with text"): a "vector" card, and the shapes in it.
 *
 * A drawing is a tree of nodes: frames and groups hold the rest; rectangles, ellipses, paths, text and pictures are
 * drawn. A paint layer holds the strokes painted on it (paint.ts). Each node is one entry of the card's own map in the board's `vectors` root (card id → node id → VectorNode),
 * as a table's cells are: two people editing two shapes both keep their work, an undo takes back only your own step,
 * and moving the card never sends its drawing again. The card's `art` says the drawing's own size; the card's `w` and
 * `h` are how large it stands on the grid.
 *
 * A node's place is in its parent's space: `x`, `y`, and `m` for anything but upright. A path's `d` is in its own space.
 *
 * Every editor's device writes the board document, so a node is read as untrusted: `vectorNodeFrom` rebuilds it from the
 * fields named here, a malformed one is not there, and nothing but these fields ever reaches an SVG.
 */
import * as Y from "yjs";
import { paintSizeFrom, paintStrokeFrom, type PaintSize, type PaintStroke } from "./paint.ts";
import { isMadeArt, vectorMadeFrom, type MadeValue, type VectorMade } from "./plugins.ts";

export const VECTOR_TYPES = ["frame", "group", "rect", "ellipse", "path", "text", "image", "paint", "stroke"] as const;
export type VectorType = (typeof VECTOR_TYPES)[number];

/** how a shape mixes with what lies under it in its drawing; unset, it covers it */
export const VECTOR_BLENDS = ["multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity"] as const;
export type VectorBlend = (typeof VECTOR_BLENDS)[number];

export type VectorMatrix = [number, number, number, number, number, number];
export interface VectorStop {
  /** 0..1 along the gradient */
  at: number;
  /** #rrggbb */
  color: string;
  a?: number;
}
export type VectorPaint =
  | { kind: "solid"; color: string; a?: number }
  /** `m` takes the gradient's own unit square (left to right; for a radial, a circle in it) to the node's box, 0..1 */
  | { kind: "linear" | "radial"; stops: VectorStop[]; m?: VectorMatrix; a?: number }
  /** a picture as a fill; `m` (fit "crop") takes the whole picture's unit square to the node's box, 0..1 */
  | { kind: "image"; src: string; fit: "cover" | "contain" | "crop"; m?: VectorMatrix; a?: number };

export interface VectorStroke {
  paints: VectorPaint[];
  w: number;
  align?: "inside" | "outside";
  cap?: "round" | "square";
  join?: "round" | "bevel";
  dash?: number[];
}
export type VectorEffect = { kind: "shadow"; x: number; y: number; r: number; color: string; a: number } | { kind: "blur"; r: number };

/** how a stretch of a text's characters differs from the rest: `n` characters, in order from the start */
export interface VectorRun {
  n: number;
  font?: string;
  weight?: number;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  size?: number;
  color?: string;
}
export interface VectorText {
  chars: string;
  /** a font family's name; the app's own face stands in where a device has none by that name */
  font?: string;
  size: number;
  weight?: number;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  /** px; unset, each line is as tall as its own largest letters need */
  line?: number;
  letter?: number;
  align?: "center" | "right";
  valign?: "middle" | "bottom";
  /** the words wrap at the node's width; unset, only a new line breaks them */
  wrap?: boolean;
  /**
   * Whether the box keeps its height whatever the words need (a label in the middle of its button); false, the box is
   * as tall as its lines. Unset, a drawing older than this: told from whether the lines fill the box (client text.ts).
   */
  fixed?: boolean;
  /**
   * Where the program it came from broke the lines (character indexes; none, it broke none), so an imported paragraph
   * keeps its shape in whatever font this device has. A paragraph that is typed in is broken again, the others are not;
   * a change of type or of width breaks them all again.
   */
  breaks?: number[];
  runs?: VectorRun[];
}

export interface VectorNode {
  id: string;
  type: VectorType;
  /** the frame or group it is in; unset, the drawing itself */
  in?: string;
  /** its place among its siblings: higher is in front */
  at: number;
  name?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** turned, flipped or slanted: the linear part [a b c d] of its matrix (x' = a·x + c·y); unset, upright */
  m?: [number, number, number, number];
  opacity?: number;
  blend?: VectorBlend;
  hidden?: boolean;
  locked?: boolean;
  /** cuts its later siblings to its own outline, and is not drawn itself */
  mask?: boolean;
  /** a frame cuts what it holds to its edge */
  clip?: boolean;
  fills?: VectorPaint[];
  stroke?: VectorStroke;
  effects?: VectorEffect[];
  /** corners: one radius, or top left, top right, bottom right, bottom left */
  radius?: number | [number, number, number, number];
  /** a path's outline, in SVG's own words (M L C Q Z, absolute) */
  d?: string;
  evenodd?: boolean;
  text?: VectorText;
  /** a paint layer's own size in pixels: it is drawn to fill the node's box */
  paint?: PaintSize;
  /** a stroke painted on the layer it is in */
  ink?: PaintStroke;
  /** what a laser does with it (vector/laser.ts); unset, its look says: a line is scored, a fill engraved */
  job?: VectorJob;
  /** in a group a plugin made: the dial a double press on it opens */
  edits?: string;
  /** a group a plugin made, and how its dials stood (plugins.ts): it is picked whole and drawn again when they turn */
  made?: VectorMade;
}
export const VECTOR_JOBS = ["cut", "score", "engrave", "skip"] as const;
export type VectorJob = (typeof VECTOR_JOBS)[number];
/** the colour each job has in a laser's file: how the cutters' own programs tell one from another */
export const LASER_INKS: Record<Exclude<VectorJob, "skip">, string> = { engrave: "#000000", score: "#0000ff", cut: "#ff0000" };

/** the drawing's own size and what lies behind it (a "vector" card's `art`) */
export interface VectorArt {
  w: number;
  h: number;
  /** one unit is a millimetre: it prints and is cut at its real size */
  mm?: true;
  /** what the drawing stands on (a bag, a bottle: a "stand" plugin), and whether the card shows it so on the grid */
  on?: VectorMade & { shown?: true };
}

/** the card a new drawing makes */
export const VECTOR_ART: VectorArt = { w: 640, h: 400 };
export const VECTOR_INK = "#201e19";
export const VECTOR_FILL = "#c9cdd3";
/** the colours the editor offers first */
export const VECTOR_SWATCHES = ["#201e19", "#ffffff", "#c9cdd3", "#325bb4", "#2f7d4f", "#d9a441", "#c8452f", "#7a5cc0"] as const;

/** the most shapes one drawing holds, and the most characters one outline or text has */
export const VECTOR_NODES_MAX = 4000;
export const VECTOR_PATH_CHARS = 400_000;
export const VECTOR_TEXT_CHARS = 20_000;
/** the most characters a whole drawing is, as JSON */
export const VECTOR_CHARS_MAX = 4_000_000;
const DEPTH_MAX = 40;

// ---------- reading ----------

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e7;
const nums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(num);
const ID = /^[\w:.-]{1,80}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const share = (v: unknown) => (num(v) && v >= 0 && v < 1 ? v : undefined);
/** one of our own archived files: a drawing never reaches out to another address */
const FILE_SRC = /^\/files\/[\w.-]{1,120}$/;
/** letters and numbers only, so an outline can't carry anything else */
const PATH = /^[MLCQZ\d\s,.eE+-]*$/;
const FONT = /^[\p{L}\p{N} ._-]{1,80}$/u;

function tidy<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
}

export function vectorPaintFrom(v: unknown): VectorPaint | null {
  if (!isRec(v)) return null;
  const a = share(v.a);
  if (v.kind === "solid") return typeof v.color === "string" && COLOR.test(v.color) ? tidy({ kind: "solid" as const, color: v.color.toLowerCase(), a }) : null;
  const m = nums(v.m, 6) ? (v.m as VectorMatrix) : undefined;
  if (v.kind === "linear" || v.kind === "radial") {
    if (!Array.isArray(v.stops) || v.stops.length < 1 || v.stops.length > 32) return null;
    const stops: VectorStop[] = [];
    for (const s of v.stops) {
      if (!isRec(s) || !num(s.at) || typeof s.color !== "string" || !COLOR.test(s.color)) return null;
      stops.push(tidy({ at: Math.min(1, Math.max(0, s.at)), color: s.color.toLowerCase(), a: share(s.a) }));
    }
    return tidy<VectorPaint>({ kind: v.kind, stops, m, a });
  }
  if (v.kind === "image") {
    if (typeof v.src !== "string" || !FILE_SRC.test(v.src)) return null;
    const fit = v.fit === "contain" || v.fit === "crop" ? v.fit : "cover";
    return tidy<VectorPaint>({ kind: "image" as const, src: v.src, fit, m: fit === "crop" ? m : undefined, a });
  }
  return null;
}
const paintsFrom = (v: unknown) => (Array.isArray(v) ? v.slice(0, 16).map(vectorPaintFrom).filter((p): p is VectorPaint => !!p) : []);

function strokeFrom(v: unknown): VectorStroke | undefined {
  if (!isRec(v) || !num(v.w) || v.w <= 0) return undefined;
  const paints = paintsFrom(v.paints);
  if (!paints.length) return undefined;
  const dash = Array.isArray(v.dash) && v.dash.length > 0 && v.dash.length <= 8 && v.dash.every((n) => num(n) && n >= 0) && v.dash.some((n) => n > 0) ? (v.dash as number[]) : undefined;
  return tidy<VectorStroke>({ paints, w: v.w, align: v.align === "inside" || v.align === "outside" ? v.align : undefined, cap: v.cap === "round" || v.cap === "square" ? v.cap : undefined, join: v.join === "round" || v.join === "bevel" ? v.join : undefined, dash });
}

function effectsFrom(v: unknown): VectorEffect[] {
  if (!Array.isArray(v)) return [];
  const out: VectorEffect[] = [];
  for (const e of v.slice(0, 8)) {
    if (!isRec(e) || !num(e.r) || e.r < 0 || e.r > 2000) continue;
    if (e.kind === "blur") out.push({ kind: "blur", r: e.r });
    else if (e.kind === "shadow" && num(e.x) && num(e.y) && typeof e.color === "string" && COLOR.test(e.color)) out.push({ kind: "shadow", x: e.x, y: e.y, r: e.r, color: e.color.toLowerCase(), a: share(e.a) ?? 1 });
  }
  return out;
}

function textFrom(v: unknown): VectorText | null {
  if (!isRec(v) || typeof v.chars !== "string" || v.chars.length > VECTOR_TEXT_CHARS || !num(v.size) || v.size <= 0) return null;
  const weight = (w: unknown) => (num(w) && w >= 100 && w <= 1000 ? Math.round(w) : undefined);
  const yes = (b: unknown) => (typeof b === "boolean" ? b : undefined);
  const runs: VectorRun[] = [];
  if (Array.isArray(v.runs))
    for (const r of v.runs.slice(0, 500)) {
      if (!isRec(r) || !num(r.n) || r.n < 1) break;
      runs.push(tidy({ n: Math.round(r.n), font: typeof r.font === "string" && FONT.test(r.font) ? r.font : undefined, weight: weight(r.weight), italic: yes(r.italic), underline: yes(r.underline), strike: yes(r.strike), size: num(r.size) && r.size > 0 ? r.size : undefined, color: typeof r.color === "string" && COLOR.test(r.color) ? r.color.toLowerCase() : undefined }));
    }
  const breaks = Array.isArray(v.breaks) && v.breaks.length <= 2000 && v.breaks.every((n, i, all) => num(n) && Number.isInteger(n) && n > 0 && (i === 0 || n > (all[i - 1] as number))) ? (v.breaks as number[]) : undefined;
  return tidy<VectorText>({
    chars: v.chars,
    font: typeof v.font === "string" && FONT.test(v.font) ? v.font : undefined,
    size: v.size,
    weight: weight(v.weight),
    italic: v.italic === true || undefined,
    underline: v.underline === true || undefined,
    strike: v.strike === true || undefined,
    line: num(v.line) && v.line > 0 ? v.line : undefined,
    letter: num(v.letter) && v.letter !== 0 ? v.letter : undefined,
    align: v.align === "center" || v.align === "right" ? v.align : undefined,
    valign: v.valign === "middle" || v.valign === "bottom" ? v.valign : undefined,
    wrap: v.wrap === true || undefined,
    fixed: yes(v.fixed),
    breaks: breaks?.length || v.wrap === true ? breaks : undefined,
    runs: runs.length ? runs : undefined,
  });
}

/** one shape from untrusted data, or null */
export function vectorNodeFrom(v: unknown): VectorNode | null {
  if (!isRec(v) || typeof v.id !== "string" || !ID.test(v.id) || !(VECTOR_TYPES as readonly unknown[]).includes(v.type)) return null;
  const type = v.type as VectorType;
  if (!num(v.x) || !num(v.y) || !num(v.w) || !num(v.h) || v.w < 0 || v.h < 0) return null;
  const text = type === "text" ? textFrom(v.text) : undefined;
  if (text === null) return null;
  if (type === "path" && (typeof v.d !== "string" || v.d.length > VECTOR_PATH_CHARS || !PATH.test(v.d))) return null;
  const paint = type === "paint" ? paintSizeFrom(v.paint) : undefined;
  const ink = type === "stroke" ? paintStrokeFrom(v.ink) : undefined;
  if (paint === null || ink === null) return null;
  // a layer's only fill is the picture its paint starts from
  const fills = type === "stroke" ? [] : paintsFrom(v.fills).filter((f) => type !== "paint" || f.kind === "image").slice(0, type === "paint" ? 1 : 16);
  if (type === "image" && fills[0]?.kind !== "image") return null;
  const effects = effectsFrom(v.effects);
  const radius = num(v.radius) && v.radius > 0 ? v.radius : nums(v.radius, 4) && v.radius.every((r) => r >= 0) ? (v.radius as [number, number, number, number]) : undefined;
  return tidy<VectorNode>({
    id: v.id,
    type,
    in: typeof v.in === "string" && ID.test(v.in) && v.in !== v.id ? v.in : undefined,
    at: num(v.at) ? v.at : 0,
    name: typeof v.name === "string" && v.name ? v.name.slice(0, 200) : undefined,
    x: v.x,
    y: v.y,
    w: v.w,
    h: v.h,
    m: nums(v.m, 4) && Math.abs(v.m[0]! * v.m[3]! - v.m[1]! * v.m[2]!) > 1e-9 ? (v.m as [number, number, number, number]) : undefined,
    opacity: share(v.opacity),
    blend: (VECTOR_BLENDS as readonly unknown[]).includes(v.blend) ? (v.blend as VectorBlend) : undefined,
    hidden: v.hidden === true || undefined,
    locked: v.locked === true || undefined,
    mask: v.mask === true || undefined,
    clip: type === "frame" && v.clip === true ? true : undefined,
    fills: fills.length ? fills : undefined,
    stroke: type === "paint" || type === "stroke" ? undefined : strokeFrom(v.stroke),
    effects: effects.length ? effects : undefined,
    radius: type === "rect" || type === "frame" || type === "image" || type === "paint" ? radius : undefined,
    d: type === "path" ? (v.d as string) : undefined,
    evenodd: type === "path" && v.evenodd === true ? true : undefined,
    text: text ?? undefined,
    paint,
    ink,
    job: VECTOR_JOBS.find((j) => j === v.job),
    edits: typeof v.edits === "string" && /^[\w.]{1,80}$/.test(v.edits) ? v.edits : undefined,
    made: type === "group" ? vectorMadeFrom(v.made, handed) : undefined,
  });
}

/** shapes given to a plugin are shapes, never something a plugin made in turn: a drawing in a drawing in a drawing ends here */
const handed = (v: unknown) => (Array.isArray(v) ? vectorNodesFrom(v.map((n) => (isRec(n) ? { ...n, made: undefined } : n))) : []);

/** a list of shapes from untrusted data: malformed ones and repeats left out, at most a drawing's worth */
export function vectorNodesFrom(v: unknown): VectorNode[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: VectorNode[] = [];
  let chars = 0;
  for (const raw of v) {
    if (out.length >= VECTOR_NODES_MAX) break;
    const n = vectorNodeFrom(raw);
    if (!n || seen.has(n.id)) continue;
    chars += (n.d?.length ?? 0) + (n.text?.chars.length ?? 0) + (n.ink?.pts.length ?? 0) + (n.made ? JSON.stringify(n.made).length : 0) + 200;
    if (chars > VECTOR_CHARS_MAX) break;
    seen.add(n.id);
    out.push(n);
  }
  return out;
}

export function vectorArtFrom(v: unknown): VectorArt {
  if (!isRec(v) || !num(v.w) || !num(v.h) || v.w <= 0 || v.h <= 0) return VECTOR_ART;
  const on = vectorMadeFrom(v.on, handed);
  return tidy<VectorArt>({ w: v.w, h: v.h, mm: v.mm === true || undefined, on: on && tidy<NonNullable<VectorArt["on"]>>({ ...on, shown: (isRec(v.on) && v.on.shown === true) || undefined }) });
}

// ---------- the board's map ----------

export type VectorShapes = Y.Map<VectorNode>;
const MAP = "vectors";
export const vectorsRoot = (doc: Y.Doc) => doc.getMap<VectorShapes>(MAP);

/** a card's own map, made with the card (as a table's cells are: two people making it at once would lose one) */
export function vectorMap(doc: Y.Doc, card: string): VectorShapes {
  const root = vectorsRoot(doc);
  const was = root.get(card);
  if (was instanceof Y.Map) return was;
  const made: VectorShapes = new Y.Map();
  root.set(card, made);
  return made;
}

/** a card's shapes, read as untrusted, back to front */
export function vectorNodesOf(doc: Y.Doc, card: string): VectorNode[] {
  const m = vectorsRoot(doc).get(card);
  if (!(m instanceof Y.Map)) return [];
  const all: unknown[] = [];
  for (const [id, v] of m.entries()) if (isRec(v) && v.id === id) all.push(v);
  return vectorNodesFrom(all).sort(byPlace);
}
const byPlace = (a: VectorNode, b: VectorNode) => a.at - b.at || (a.id < b.id ? -1 : 1);

/** write shapes, and take others away. Call inside a transaction */
export function setVectorNodes(doc: Y.Doc, card: string, put: readonly VectorNode[], drop: readonly string[] = []) {
  const m = vectorMap(doc, card);
  for (const id of drop) m.delete(id);
  for (const n of put) m.set(n.id, n);
}
export const dropVectors = (doc: Y.Doc, card: string) => vectorsRoot(doc).delete(card);

/** the archived files a drawing shows, by id */
export function vectorFiles(nodes: readonly VectorNode[]): string[] {
  const out = new Set<string>();
  for (const n of nodes) {
    for (const p of [...(n.fills ?? []), ...(n.stroke?.paints ?? [])]) if (p.kind === "image") out.add(p.src.slice("/files/".length));
    // and what was given to the plugin that made it
    for (const v of Object.values(n.made?.with ?? {})) {
      if (!isMadeArt(v)) continue;
      if ("src" in v) out.add(v.src.slice("/files/".length));
      else if ("nodes" in v) for (const f of vectorFiles(v.nodes)) out.add(f);
    }
  }
  return [...out];
}
/** the same shapes with every picture's file renamed (a card carried to another grid, a kept grid opened) */
export function withVectorFiles(nodes: readonly VectorNode[], to: (fileId: string) => string): VectorNode[] {
  const paint = (p: VectorPaint): VectorPaint => (p.kind === "image" ? { ...p, src: `/files/${to(p.src.slice("/files/".length))}` } : p);
  const value = (v: MadeValue): MadeValue => (!isMadeArt(v) ? v : "src" in v ? { ...v, src: `/files/${to(v.src.slice("/files/".length))}` } : "nodes" in v ? { ...v, nodes: withVectorFiles(v.nodes, to) } : v);
  return nodes.map((n) => ({ ...n, ...(n.made ? { made: { ...n.made, with: Object.fromEntries(Object.entries(n.made.with).map(([k, v]) => [k, value(v)])) } } : {}), ...(n.fills ? { fills: n.fills.map(paint) } : {}), ...(n.stroke ? { stroke: { ...n.stroke, paints: n.stroke.paints.map(paint) } } : {}) }));
}

// ---------- the tree ----------

export interface VectorBranch {
  node: VectorNode;
  kids: VectorBranch[];
}
/** the strokes on a paint layer, in the order they were painted */
export const strokesOf = (nodes: readonly VectorNode[], layer: string): VectorNode[] => nodes.filter((n) => n.ink && n.in === layer).sort(byPlace);
/**
 * A drawing's shapes as a tree, back to front. A shape whose parent isn't there stands in the drawing itself; a loop is
 * cut. Strokes are what a paint layer is made of, not shapes: they are not in it (strokesOf).
 */
export function vectorTree(all: readonly VectorNode[]): VectorBranch[] {
  const nodes = all.filter((n) => n.type !== "stroke");
  const holds = new Map(nodes.filter((n) => n.type === "frame" || n.type === "group").map((n) => [n.id, n]));
  const kids = new Map<string, VectorNode[]>();
  const top: VectorNode[] = [];
  const parentOf = (n: VectorNode) => {
    if (!n.in || !holds.has(n.in)) return undefined;
    let up: VectorNode | undefined = holds.get(n.in);
    for (let k = 0; up; k++) {
      if (up.id === n.id || k > DEPTH_MAX) return undefined;
      up = up.in ? holds.get(up.in) : undefined;
    }
    return n.in;
  };
  for (const n of nodes) {
    const p = parentOf(n);
    if (!p) top.push(n);
    else if (kids.has(p)) kids.get(p)!.push(n);
    else kids.set(p, [n]);
  }
  const grow = (list: VectorNode[]): VectorBranch[] => list.sort(byPlace).map((node) => ({ node, kids: grow(kids.get(node.id) ?? []) }));
  return grow(top);
}
/** a shape and everything in it */
export function vectorWithin(nodes: readonly VectorNode[], ids: Iterable<string>): Set<string> {
  const out = new Set(ids);
  for (let grew = true; grew; ) {
    grew = false;
    for (const n of nodes) if (n.in && out.has(n.in) && !out.has(n.id)) (out.add(n.id), (grew = true));
  }
  return out;
}

// ---------- places ----------

export const matrixOf = (n: Pick<VectorNode, "x" | "y" | "m">): VectorMatrix => [n.m?.[0] ?? 1, n.m?.[1] ?? 0, n.m?.[2] ?? 0, n.m?.[3] ?? 1, n.x, n.y];
/** p after q: a point goes through q first */
export const matrixTimes = (p: VectorMatrix, q: VectorMatrix): VectorMatrix => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
export function matrixBack(m: VectorMatrix): VectorMatrix {
  const det = m[0] * m[3] - m[1] * m[2] || 1e-9;
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}
export const through = (m: VectorMatrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** a matrix as a node's place */
export function placeOf(m: VectorMatrix): Pick<VectorNode, "x" | "y" | "m"> {
  const r = (v: number) => Math.round(v * 1e6) / 1e6;
  const upright = Math.abs(m[0] - 1) < 1e-6 && Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6 && Math.abs(m[3] - 1) < 1e-6;
  return { x: r(m[4]), y: r(m[5]), m: upright ? undefined : [r(m[0]), r(m[1]), r(m[2]), r(m[3])] };
}

export interface VectorBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
export function boxOf(points: ReadonlyArray<readonly [number, number]>): VectorBox | null {
  if (!points.length) return null;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export const cornersOf = (m: VectorMatrix, w: number, h: number): [number, number][] => [through(m, 0, 0), through(m, w, 0), through(m, w, h), through(m, 0, h)];

/** every shape's matrix to the drawing's own space, and what it covers there (a group covers what it holds) */
export function vectorPlaces(nodes: readonly VectorNode[]): Map<string, { m: VectorMatrix; box: VectorBox }> {
  const out = new Map<string, { m: VectorMatrix; box: VectorBox }>();
  const walk = (b: VectorBranch, up: VectorMatrix): VectorBox | null => {
    const m = matrixTimes(up, matrixOf(b.node));
    const inside = b.kids.map((k) => walk(k, m)).filter((x): x is VectorBox => !!x);
    const own = b.node.type === "group" && inside.length ? boxOf(inside.flatMap((k) => [[k.x, k.y], [k.x + k.w, k.y + k.h]] as [number, number][])) : boxOf(cornersOf(m, b.node.w, b.node.h));
    if (own) out.set(b.node.id, { m, box: own });
    return own;
  };
  for (const b of vectorTree(nodes)) walk(b, [1, 0, 0, 1, 0, 0]);
  return out;
}

// ---------- outlines ----------

const r3 = (v: number) => String(Math.round(v * 1000) / 1000);

/** the outline of a rectangle, an ellipse or a path, in its own space */
export function outlineOf(n: VectorNode): string {
  if (n.type === "path") return n.d ?? "";
  const { w, h } = n;
  if (n.type === "ellipse") {
    const [rx, ry, k] = [w / 2, h / 2, 0.5522847];
    const p = (...v: number[]) => v.map(r3).join(" ");
    return `M${p(w, ry)}C${p(w, ry + ry * k, rx + rx * k, h, rx, h)}C${p(rx - rx * k, h, 0, ry + ry * k, 0, ry)}C${p(0, ry - ry * k, rx - rx * k, 0, rx, 0)}C${p(rx + rx * k, 0, w, ry - ry * k, w, ry)}Z`;
  }
  const most = Math.min(w, h) / 2;
  const [a, b, c, d] = (Array.isArray(n.radius) ? n.radius : [n.radius ?? 0, n.radius ?? 0, n.radius ?? 0, n.radius ?? 0]).map((r) => Math.min(r, most)) as [number, number, number, number];
  if (!a && !b && !c && !d) return `M0 0L${r3(w)} 0L${r3(w)} ${r3(h)}L0 ${r3(h)}Z`;
  const k = 1 - 0.5522847;
  const p = (...v: number[]) => v.map(r3).join(" ");
  return `M${p(a, 0)}L${p(w - b, 0)}C${p(w - b * k, 0, w, b * k, w, b)}L${p(w, h - c)}C${p(w, h - c * k, w - c * k, h, w - c, h)}L${p(d, h)}C${p(d * k, h, 0, h - d * k, 0, h - d)}L${p(0, a)}C${p(0, a * k, a * k, 0, a, 0)}Z`;
}

/** a point an outline goes through, with the handles its curves leave and arrive by (absolute; unset, a corner) */
export interface VectorAnchor {
  x: number;
  y: number;
  in?: [number, number];
  out?: [number, number];
}
export interface VectorLoop {
  points: VectorAnchor[];
  closed: boolean;
}

/** an outline as the points a person edits; null when it isn't one we wrote (relative commands never pass the reader) */
export function readOutline(d: string): VectorLoop[] | null {
  const words = d.match(/[MLCQZ]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const loops: VectorLoop[] = [];
  let loop: VectorLoop | null = null;
  let cmd = "";
  let i = 0;
  const take = (n: number): number[] | null => {
    const out: number[] = [];
    for (let k = 0; k < n; k++) {
      const v = Number(words[i++]);
      if (!Number.isFinite(v)) return null;
      out.push(v);
    }
    return out;
  };
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-4;
  while (i < words.length) {
    if (/[A-Z]/.test(words[i]!) && words[i]!.length === 1) cmd = words[i++]!;
    else if (cmd === "M") cmd = "L";
    else if (cmd === "Z" || !cmd) return null;
    if (cmd === "Z") {
      if (loop) {
        // a curve that came back to the start says so with a point of its own: the same point as the first
        const [first, last] = [loop.points[0]!, loop.points[loop.points.length - 1]!];
        if (loop.points.length > 1 && near(first.x, last.x) && near(first.y, last.y)) {
          if (last.in) first.in = last.in;
          loop.points.pop();
        }
        loop.closed = true;
      }
      const at = loop?.points[0];
      loop = null;
      if (at && i < words.length && words[i] !== "M") return null;
      continue;
    }
    const v = take(cmd === "C" ? 6 : cmd === "Q" ? 4 : 2);
    if (!v) return null;
    if (cmd === "M") {
      loop = { points: [{ x: v[0]!, y: v[1]! }], closed: false };
      loops.push(loop);
      continue;
    }
    if (!loop) return null;
    const last = loop.points[loop.points.length - 1]!;
    if (cmd === "L") loop.points.push({ x: v[0]!, y: v[1]! });
    else if (cmd === "C") {
      if (!near(v[0]!, last.x) || !near(v[1]!, last.y)) last.out = [v[0]!, v[1]!];
      loop.points.push({ x: v[4]!, y: v[5]!, ...(near(v[2]!, v[4]!) && near(v[3]!, v[5]!) ? {} : { in: [v[2]!, v[3]!] as [number, number] }) });
    } else {
      last.out = [last.x + (2 / 3) * (v[0]! - last.x), last.y + (2 / 3) * (v[1]! - last.y)];
      loop.points.push({ x: v[2]!, y: v[3]!, in: [v[2]! + (2 / 3) * (v[0]! - v[2]!), v[3]! + (2 / 3) * (v[1]! - v[3]!)] });
    }
  }
  return loops;
}

export function writeOutline(loops: readonly VectorLoop[]): string {
  let d = "";
  const leg = (a: VectorAnchor, b: VectorAnchor) => (a.out || b.in ? `C${[...(a.out ?? [a.x, a.y]), ...(b.in ?? [b.x, b.y]), b.x, b.y].map(r3).join(" ")}` : `L${r3(b.x)} ${r3(b.y)}`);
  for (const { points, closed } of loops) {
    if (!points.length) continue;
    d += `M${r3(points[0]!.x)} ${r3(points[0]!.y)}`;
    for (let i = 1; i < points.length; i++) d += leg(points[i - 1]!, points[i]!);
    if (closed) {
      const [a, b] = [points[points.length - 1]!, points[0]!];
      if (a.out || b.in) d += leg(a, b);
      d += "Z";
    }
  }
  return d;
}

/** every point of an outline moved (a scale, a shift) */
export function mapOutline(d: string, to: (x: number, y: number) => [number, number]): string {
  return d.replace(/([MLCQ])([^MLCQZ]*)/g, (_, c: string, rest: string) => {
    const v = (rest.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number);
    const out: string[] = [];
    for (let i = 0; i + 1 < v.length; i += 2) {
      const [x, y] = to(v[i]!, v[i + 1]!);
      out.push(r3(x), r3(y));
    }
    return c + out.join(" ");
  });
}

/** where a curve turns, so its box is the drawn one and not its handles' */
function turns(a: number, b: number, c: number, d: number): number[] {
  const [A, B, C] = [-a + 3 * b - 3 * c + d, 2 * (a - 2 * b + c), b - a];
  const ts = Math.abs(A) < 1e-9 ? (Math.abs(B) < 1e-9 ? [] : [-C / B]) : B * B - 4 * A * C < 0 ? [] : [(-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A), (-B - Math.sqrt(B * B - 4 * A * C)) / (2 * A)];
  return ts.filter((t) => t > 0 && t < 1);
}
export function outlineBox(loops: readonly VectorLoop[]): VectorBox | null {
  const pts: [number, number][] = [];
  for (const { points, closed } of loops)
    points.forEach((p, i) => {
      pts.push([p.x, p.y]);
      const q = points[i + 1] ?? (closed ? points[0] : undefined);
      if (!q || (!p.out && !q.in)) return;
      const [c1, c2] = [p.out ?? [p.x, p.y], q.in ?? [q.x, q.y]];
      for (const t of [...turns(p.x, c1[0], c2[0], q.x), ...turns(p.y, c1[1], c2[1], q.y)]) {
        const u = 1 - t;
        const at = (a: number, b: number, c: number, d: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
        pts.push([at(p.x, c1[0], c2[0], q.x), at(p.y, c1[1], c2[1], q.y)]);
      }
    });
  return boxOf(pts);
}
/** a path with new points: its box follows them, and it stays where it was drawn */
export function withOutline(n: VectorNode, loops: readonly VectorLoop[]): VectorNode {
  const box = outlineBox(loops) ?? { x: 0, y: 0, w: 0, h: 0 };
  const d = mapOutline(writeOutline(loops), (x, y) => [x - box.x, y - box.y]);
  const [x, y] = through(matrixOf(n), box.x, box.y);
  return tidy({ ...n, type: "path" as const, x, y, w: box.w, h: box.h, d, radius: undefined });
}

/** a shape made `kx`, `ky` as large in its own space, with everything in it */
export function scaleVector(nodes: readonly VectorNode[], id: string, kx: number, ky: number): VectorNode[] {
  const branch = (list: VectorBranch[]): VectorBranch | null => {
    for (const b of list) {
      if (b.node.id === id) return b;
      const deep = branch(b.kids);
      if (deep) return deep;
    }
    return null;
  };
  const out: VectorNode[] = [];
  const walk = (b: VectorBranch, root: boolean, sx: number, sy: number) => {
    const n = b.node;
    let [ax, ay] = [sx, sy];
    let place: Pick<VectorNode, "x" | "y" | "m"> = { x: n.x, y: n.y, m: n.m };
    if (!root) {
      place = { x: n.x * sx, y: n.y * sy, m: n.m };
      if (n.m) {
        // a turned shape takes the stretch along its own sides, so its corners stay square
        ax = Math.hypot(n.m[0] * sx, n.m[1] * sy) / Math.hypot(n.m[0], n.m[1]);
        ay = Math.hypot(n.m[2] * sx, n.m[3] * sy) / Math.hypot(n.m[2], n.m[3]);
      }
    }
    const next: VectorNode = { ...n, ...place, w: n.w * ax, h: n.h * ay };
    if (n.d) next.d = mapOutline(n.d, (x, y) => [x * ax, y * ay]);
    if (n.text && !root) {
      const k = Math.min(ax, ay);
      next.text = tidy({ ...n.text, size: n.text.size * k, line: n.text.line && n.text.line * k, letter: n.text.letter && n.text.letter * k, runs: n.text.runs?.map((r) => (r.size ? { ...r, size: r.size * k } : r)) });
    } else if (n.text && (kx !== 1 || ky !== 1)) {
      // a side pulled holds the words to that width; the top or the foot pulled, to that height too
      next.text = tidy({ ...n.text, wrap: true, ...(kx !== 1 ? { breaks: undefined } : {}), ...(ky !== 1 ? { fixed: true } : {}) });
    }
    out.push(tidy(next));
    // a frame keeps what it holds as it is (it is a window); a group is what it holds
    if (n.type === "group" || !root) for (const k of b.kids) walk(k, false, ax, ay);
  };
  const b = branch(vectorTree(nodes));
  if (b) walk(b, true, kx, ky);
  return out;
}

/** a drawing in words, for an agent and for search: what it says, and what it is made of */
export function describeVector(nodes: readonly VectorNode[]): { shapes: Partial<Record<VectorType, number>>; words: string[] } {
  const shapes: Partial<Record<VectorType, number>> = {};
  for (const n of nodes) if (n.type !== "stroke") shapes[n.type] = (shapes[n.type] ?? 0) + 1;
  return { shapes, words: nodes.filter((n) => n.text?.chars.trim() && !n.hidden).map((n) => n.text!.chars.trim()) };
}
