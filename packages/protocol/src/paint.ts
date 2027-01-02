/**
 * Paint in a drawing (docs/drawings.md, Paint): a layer is a `paint` node with a size in pixels of its own, and each
 * stroke on it is a `stroke` node held by the layer, an entry of its own in the drawing's map. So two people paint on
 * one layer at once, an undo takes back one stroke, and a stroke costs the grid about a kilobyte, not a new picture.
 * A layer with many strokes has its oldest drawn into a picture (client vector/paint/bake.ts), which is its first fill.
 *
 * A stroke says where the hand went, in the layer's own pixels, and how the brush was set; the pixels are made from it
 * by the brush engine on each device (client vector/paint/brush.ts).
 */
export const BRUSHES = ["ink", "bristle", "marker", "air", "pencil"] as const;
export type Brush = (typeof BRUSHES)[number];

export interface PaintSize {
  w: number;
  h: number;
}
export interface PaintStroke {
  brush: Brush;
  /** how wide, in the layer's pixels, when pressed hard */
  size: number;
  /** #rrggbb; a stroke that rubs out keeps one and doesn't use it */
  color: string;
  /** how much of it shows; unset, all */
  a?: number;
  /** it takes paint away */
  erase?: true;
  /** where the hand went (packStroke) */
  pts: string;
}
/** a place the hand was, and how hard it pressed there (0..1) */
export type PaintPoint = [x: number, y: number, press: number];

/** the longest side of a layer, and the most pixels in one */
export const PAINT_SIDE_MAX = 4096;
export const PAINT_AREA_MAX = 8_400_000;
export const PAINT_BRUSH_MAX = 2000;
/** the most characters one stroke is */
export const PAINT_STROKE_CHARS = 60_000;

const WORDS = /^-?\d{1,7}(?: -?\d{1,7})*$/;
/** quarters of a pixel, each place as the step from the one before; a press in hundredths */
export function packStroke(points: readonly PaintPoint[]): string {
  let [x, y] = [0, 0];
  const out: number[] = [];
  for (const [px, py, press] of points) {
    const [nx, ny] = [Math.round(px * 4), Math.round(py * 4)];
    out.push(nx - x, ny - y, Math.round(Math.min(1, Math.max(0, press)) * 100));
    [x, y] = [nx, ny];
  }
  return out.join(" ");
}
export function readStroke(pts: string): PaintPoint[] {
  const v = pts.split(" ");
  const out: PaintPoint[] = [];
  let [x, y] = [0, 0];
  for (let i = 0; i + 2 < v.length; i += 3) {
    x += Number(v[i]);
    y += Number(v[i + 1]);
    out.push([x / 4, y / 4, Math.min(1, Math.max(0, Number(v[i + 2]) / 100))]);
  }
  return out;
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === "object" && !Array.isArray(v);

/** a layer's size from untrusted data, or null */
export function paintSizeFrom(v: unknown): PaintSize | null {
  if (!isRec(v)) return null;
  const { w, h } = v;
  const ok = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= PAINT_SIDE_MAX;
  return ok(w) && ok(h) && w * h <= PAINT_AREA_MAX ? { w, h } : null;
}
/** a stroke from untrusted data, or null */
export function paintStrokeFrom(v: unknown): PaintStroke | null {
  if (!isRec(v) || typeof v.pts !== "string" || v.pts.length > PAINT_STROKE_CHARS || !WORDS.test(v.pts)) return null;
  const brush = BRUSHES.find((b) => b === v.brush);
  if (!brush || typeof v.size !== "number" || !(v.size > 0 && v.size <= PAINT_BRUSH_MAX) || typeof v.color !== "string" || !/^#[0-9a-f]{6}$/i.test(v.color)) return null;
  return {
    brush,
    size: v.size,
    color: v.color.toLowerCase(),
    ...(typeof v.a === "number" && v.a >= 0 && v.a < 1 ? { a: v.a } : {}),
    ...(v.erase === true ? { erase: true as const } : {}),
    pts: v.pts,
  };
}
/** the pixels a layer over `w` by `h` of a drawing has: twice as fine as it stands, between 2,048 and 4,096 along its longer side */
export function paintSizeFor(w: number, h: number): PaintSize {
  const long = Math.max(w, h, 1e-6);
  const most = Math.min(PAINT_SIDE_MAX, Math.max(2048, Math.round(long)));
  const k = Math.min(most / long, Math.sqrt(PAINT_AREA_MAX / Math.max(1e-6, w * h)));
  return { w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)) };
}
