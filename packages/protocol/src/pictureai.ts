/**
 * What a picture or a drawing can be asked of Google's image model, Nano Banana (docs/drawings.md, Asking for a change):
 * the words both sides use, what each costs, and the shapes a picture is sent in. Server pictureai.ts asks; client
 * vector/ai/ sends and puts the answer in the drawing.
 */
export const PICTURE_DOES = ["make", "edit", "cut", "layers", "enlarge", "find"] as const;
export type PictureDo = (typeof PICTURE_DOES)[number];
export const PICTURE_SIZES = ["1K", "2K", "4K"] as const;
export type PictureSize = (typeof PICTURE_SIZES)[number];

/** Google's own price for one picture, in US dollars (ai.google.dev pricing, read 2027-01-01). What is sent and what it thinks are beside that, by the token */
export const PICTURE_PRICE: Record<PictureSize, number> = { "1K": 0.0336, "2K": 0.0504, "4K": 0.113 };
/** the most pictures a split comes back as: what it can cost is this many */
export const PICTURE_LAYERS_MAX = 6;
export const PICTURE_THINGS_MAX = 8;
export const PICTURE_ASK_CHARS = 4000;
/** the most bytes a picture is sent as */
export const PICTURE_BYTES_MAX = 12 * 1024 * 1024;

/** the most an ask can come to in pictures; null where it is paid by the token alone */
export function pictureCost(what: PictureDo, size: PictureSize, things = 1): number | null {
  if (what === "find") return null;
  return PICTURE_PRICE[size] * (what === "layers" ? PICTURE_LAYERS_MAX : what === "cut" ? Math.max(1, things) : 1);
}

/** the shapes of picture the model is known to take and give back: across to down */
export const PICTURE_RATIOS = { "1:1": 1, "5:4": 5 / 4, "3:4": 3 / 4, "16:9": 16 / 9, "4:1": 4, "1:4": 1 / 4, "8:1": 8, "1:8": 1 / 8 } as const;
export type PictureRatio = keyof typeof PICTURE_RATIOS;
/** a picture to be changed has at least this on each side, and at most this many pixels */
export const PICTURE_SIDE_MIN = 512;
export const PICTURE_AREA_MAX = 2048 * 1024;

export interface PictureFrame {
  ratio: PictureRatio;
  /** the picture that is sent */
  w: number;
  h: number;
  /** where the person's own picture is in it; the rest is margin, cut off again when it comes back */
  at: { x: number; y: number; w: number; h: number };
}
/** a picture set in the nearest shape the model takes, as large as it may be: so what comes back lies exactly where it came from */
export function pictureFrame(w: number, h: number): PictureFrame {
  const own = w / h;
  const spare = (r: number) => (own > r ? own / r : r / own);
  const ratio = (Object.keys(PICTURE_RATIOS) as PictureRatio[]).reduce((a, b) => (spare(PICTURE_RATIOS[b]) < spare(PICTURE_RATIOS[a]) - 1e-9 ? b : a));
  const r = PICTURE_RATIOS[ratio];
  // no finer than the picture is, unless it is too small to send
  const need = Math.max(PICTURE_SIDE_MIN / Math.min(1, 1 / r), own > r ? w : h * r);
  const W = Math.round(Math.min(Math.max(need, PICTURE_SIDE_MIN), Math.sqrt(PICTURE_AREA_MAX * r)));
  const H = Math.min(Math.round(W / r), Math.floor(PICTURE_AREA_MAX / W));
  const k = Math.min(W / w, H / h);
  const at = { w: Math.round(w * k), h: Math.round(h * k) };
  return { ratio, w: W, h: H, at: { ...at, x: Math.floor((W - at.w) / 2), y: Math.floor((H - at.h) / 2) } };
}

/** something found in a picture: where it is (0..1 of the picture sent), and its outline when it was given one */
export interface PictureThing {
  name: string;
  box: { x: number; y: number; w: number; h: number };
  outline?: Array<[number, number]>;
}
type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === "object" && !Array.isArray(v);
const inThousand = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= -20 && v <= 1020;
const part = (v: number) => Math.min(1, Math.max(0, v / 1000));

/** the model's own list, read as untrusted: `box_2d` is [top, left, bottom, right] and `mask` a line of [x, y], in thousandths */
export function pictureThingsFrom(v: unknown): PictureThing[] {
  const list = Array.isArray(v) ? v : isRec(v) && Array.isArray(v.boxes) ? v.boxes : [];
  const out: PictureThing[] = [];
  for (const t of list.slice(0, 200)) {
    if (out.length >= 40) break;
    if (!isRec(t) || typeof t.label !== "string" || !Array.isArray(t.box_2d) || t.box_2d.length !== 4 || !t.box_2d.every(inThousand)) continue;
    // eslint-disable-next-line no-control-regex
    const name = t.label.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 80);
    const [y0, x0, y1, x1] = (t.box_2d as number[]).map(part) as [number, number, number, number];
    if (!name || x1 - x0 < 0.004 || y1 - y0 < 0.004) continue;
    const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    const line = Array.isArray(t.mask) && t.mask.length >= 3 && t.mask.length <= 2000 && t.mask.every((p) => Array.isArray(p) && p.length === 2 && p.every(inThousand)) ? (t.mask as [number, number][]).map(([x, y]): [number, number] => [part(x), part(y)]) : undefined;
    out.push({ name, box, ...(line && sits(line, box) ? { outline: line } : {}) });
  }
  return out;
}
/** an outline is believed only where it lies in the box it came with, give or take a little */
function sits(line: ReadonlyArray<[number, number]>, b: PictureThing["box"]): boolean {
  const [xs, ys] = [line.map((p) => p[0]), line.map((p) => p[1])];
  const o = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  const over = Math.max(0, Math.min(o.x + o.w, b.x + b.w) - Math.max(o.x, b.x)) * Math.max(0, Math.min(o.y + o.h, b.y + b.h) - Math.max(o.y, b.y));
  return over / Math.max(1e-9, o.w * o.h + b.w * b.h - over) > 0.5;
}

/** what the server answers an ask with */
export interface PictureAnswer {
  files: Array<{ id: string; url: string; w: number; h: number }>;
  things: PictureThing[];
  /** the model's own words, when it said any */
  said?: string;
}
/** whether this person can ask, and if not, why */
export interface PictureReady {
  ready: boolean;
  why?: "key" | "elsewhere" | "viewer";
  model: string;
}
