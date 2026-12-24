/**
 * A picture card's stack, fit and crop, as plain data (protocol MediaDoc.stack, .stackAt, .fit, .crop;
 * 2026-12-09, Josh: "With images I would like to create a stack / gallery by dragging them on top of each other
 * … and control their crop and their fit inside the image frame").
 *
 * One owner per piece: the card's own picture is the stack's first (its `src`, `name`, `fit`, `crop`, `invert`
 * stay where every reader of a media card already looks), `stack` holds the ones put on it, and `stackAt` says
 * which shows. The card's frame (`w`, `h`) is the stack's; each picture keeps its own fit and crop inside it.
 *
 * Nothing here touches the DOM or the store: components/MediaView.tsx draws it, state/store.ts writes it.
 */
import { readCutFrom, type MediaDoc, type MediaStackItem } from "@foundation/protocol";

export type Fit = NonNullable<MediaDoc["fit"]>;
export type Crop = NonNullable<MediaDoc["crop"]>;
export type { MediaStackItem };

/** what a stack reads off a media card */
export type StackCard = Pick<MediaDoc, "src" | "name" | "w" | "h" | "media"> &
  Partial<Pick<MediaDoc, "fit" | "crop" | "invert" | "cutFrom" | "stack" | "stackAt" | "note" | "embed" | "createdBy">>;

/** the most pictures one stack holds */
export const MAX_STACK = 60;
/** the smallest a crop is cut, of the picture's width or height */
export const MIN_CROP = 0.04;

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** a crop read from the board (untrusted): kept only when it is four numbers, and then kept inside the picture */
function readCrop(c: unknown): Crop | undefined {
  if (!c || typeof c !== "object") return undefined;
  const { x, y, w, h } = c as Record<string, unknown>;
  if (!num(x) || !num(y) || !num(w) || !num(h)) return undefined;
  const k = clampCrop({ x, y, w, h });
  return isWhole(k) ? undefined : k;
}

/** a stacked picture read from the board (untrusted): one without a usable file is skipped */
function readItem(v: unknown): MediaStackItem | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.src !== "string" || !o.src || o.src.startsWith("blob:")) return null;
  const item: MediaStackItem = {
    src: o.src,
    name: typeof o.name === "string" ? o.name : "Picture",
    w: num(o.w) && o.w > 0 ? o.w : 320,
    h: num(o.h) && o.h > 0 ? o.h : 240,
  };
  if (o.fit === "contain" || o.fit === "cover") item.fit = o.fit;
  const crop = readCrop(o.crop);
  if (crop) item.crop = crop;
  if (o.invert === true) item.invert = true;
  const cutFrom = readCutFrom(o.cutFrom);
  if (cutFrom) item.cutFrom = cutFrom;
  if (typeof o.createdBy === "string") item.createdBy = o.createdBy;
  return item;
}

/** the card's own picture, as a stack holds one */
function own(card: StackCard): MediaStackItem {
  const item: MediaStackItem = { src: card.src, name: card.name, w: card.w, h: card.h };
  if (card.fit === "contain" || card.fit === "cover") item.fit = card.fit;
  const crop = readCrop(card.crop);
  if (crop) item.crop = crop;
  if (card.invert) item.invert = true;
  const cutFrom = readCutFrom(card.cutFrom);
  if (cutFrom) item.cutFrom = cutFrom;
  if (card.createdBy) item.createdBy = card.createdBy;
  return item;
}

/** what is stacked on the card (its own picture not included), read defensively */
export function stacked(card: StackCard): MediaStackItem[] {
  return Array.isArray(card.stack) ? card.stack.map(readItem).filter((i): i is MediaStackItem => i !== null).slice(0, MAX_STACK - 1) : [];
}

/** every picture of the card, its own first */
export function pictures(card: StackCard): MediaStackItem[] {
  return [own(card), ...stacked(card)];
}

/** which picture shows (always one there is) */
export function stackIndex(card: StackCard, count = pictures(card).length): number {
  const at = num(card.stackAt) ? Math.round(card.stackAt) : 0;
  return Math.max(0, Math.min(count - 1, at));
}

export const isStack = (card: StackCard) => stacked(card).length > 0;

/** a picture card that can take part in a stack: an image put on the grid (not a video, a note or an embed) */
export function isStackable(card: StackCard): boolean {
  return card.media === "image" && !card.note && !card.embed && !!card.src;
}

/**
 * Can `source` be dropped onto `target`? Both are pictures; the one that goes has finished uploading (a blob:
 * address lives only in this tab, so it could not be shared); together they fit in one stack.
 */
export function canStack(source: StackCard, target: StackCard): boolean {
  if (!isStackable(source) || !isStackable(target)) return false;
  if (source.src.startsWith("blob:") || stacked(source).some((i) => i.src.startsWith("blob:"))) return false;
  return pictures(target).length + pictures(source).length <= MAX_STACK;
}

/** the fields of a card a stack change writes (an `undefined` field goes from the card) */
export type StackPatch = Partial<Pick<MediaDoc, "src" | "name" | "fit" | "crop" | "invert" | "cutFrom" | "createdBy" | "stack" | "stackAt">>;

/** a card with a patch laid on it, the fields set to `undefined` taken away */
export function applyPatch<T extends object>(card: T, patch: Partial<NoInfer<T>>): T {
  const next = { ...card, ...patch } as Record<string, unknown>;
  for (const k of Object.keys(patch)) if (next[k] === undefined) delete next[k];
  return next as T;
}

/** the stack and which shows, written as a patch: an empty stack leaves no trace on the card */
function stackPatch(rest: MediaStackItem[], at: number): StackPatch {
  return rest.length ? { stack: rest, stackAt: at || undefined } : { stack: undefined, stackAt: undefined };
}

/**
 * `source` dropped onto `target`: its pictures (its own and its stack, in order) go on top of the target's, and
 * the picture it was showing is the one that shows. The caller removes the source's card.
 */
export function addToStack(target: StackCard, source: StackCard): StackPatch {
  const mine = stacked(target);
  const add = pictures(source);
  const at = 1 + mine.length + stackIndex(source, add.length);
  return stackPatch([...mine, ...add], at);
}

/**
 * Take picture `index` out of the stack: the card keeps the rest, and `out` is the picture to make a card of.
 * Taking out the card's own picture makes the next one its own. Null when there is nothing to take out from (a
 * lone picture is already a card).
 */
export function takeOut(card: StackCard, index: number): { patch: StackPatch; out: MediaStackItem } | null {
  const all = pictures(card);
  if (all.length < 2 || index < 0 || index >= all.length) return null;
  const out = all[index];
  const left = all.filter((_, i) => i !== index);
  const was = stackIndex(card, all.length);
  const at = Math.min(left.length - 1, was > index ? was - 1 : was);
  const [first, ...rest] = left;
  const patch: StackPatch = {
    ...(index === 0
      ? { src: first.src, name: first.name, fit: first.fit, crop: first.crop, invert: first.invert, cutFrom: first.cutFrom, createdBy: first.createdBy }
      : {}),
    ...stackPatch(rest, at),
  };
  return { patch, out };
}

/**
 * A pile is physical (2026-12-09, Josh: "they should physically stack on top of each other like a card stack,
 * slightly varying the rotation"): each picture lies at a tilt of its own, by its place in the stack, so a picture
 * keeps its tilt as the pile is turned through. Degrees, never more than 4 either way, never two neighbours alike.
 */
export const STACK_TILTS = [-3.2, 2.6, -1.4, 3.6, -2.4, 1.8] as const;
export const stackTilt = (index: number): number => STACK_TILTS[((index % STACK_TILTS.length) + STACK_TILTS.length) % STACK_TILTS.length];
/** the pictures lying under the one that shows, nearest the top first (the next ones round the stack), `max` at most */
export function pileUnder(count: number, at: number, max = 3): number[] {
  const out: number[] = [];
  for (let k = 1; k < count && out.length < max; k++) out.push((at + k) % count);
  return out;
}

/** the next (+1) or the one before (-1), round the stack */
export function stepStack(card: StackCard, delta: number): StackPatch {
  const n = pictures(card).length;
  if (n < 2) return {};
  const at = (((stackIndex(card, n) + delta) % n) + n) % n;
  return { stackAt: at || undefined };
}

/** show picture `index` */
export function showPicture(card: StackCard, index: number): StackPatch {
  const n = pictures(card).length;
  return { stackAt: Math.max(0, Math.min(n - 1, Math.round(index))) || undefined };
}

/** how one picture sits in the frame: `null` takes a setting back to its default (fill, no crop) */
export interface PictureView {
  fit?: Fit | null;
  crop?: Crop | null;
  invert?: boolean | null;
}

/** change how picture `index` sits in the frame: the card's own on the card, a stacked one in the stack */
export function setView(card: StackCard, index: number, view: PictureView): StackPatch {
  const norm = {
    ...(view.fit !== undefined ? { fit: view.fit === "contain" ? ("contain" as const) : undefined } : {}),
    ...(view.crop !== undefined ? { crop: view.crop ? readCrop(view.crop) : undefined } : {}),
    ...(view.invert !== undefined ? { invert: view.invert ? true : undefined } : {}),
  };
  if (index <= 0) return norm;
  const list = stacked(card);
  const i = index - 1;
  if (!list[i]) return {};
  return { stack: list.map((p, k) => (k === i ? applyPatch(p, norm) : p)) };
}

// ---------- crop maths: rectangles in 0..1 of the picture ----------

const round4 = (v: number) => Math.round(v * 10000) / 10000;

/** a crop kept inside the picture and no smaller than MIN_CROP */
export function clampCrop(c: Crop): Crop {
  const w = Math.max(MIN_CROP, Math.min(1, c.w));
  const h = Math.max(MIN_CROP, Math.min(1, c.h));
  const x = Math.max(0, Math.min(1 - w, c.x));
  const y = Math.max(0, Math.min(1 - h, c.y));
  return { x: round4(x), y: round4(y), w: round4(w), h: round4(h) };
}

/** the whole picture (a crop that cuts nothing is no crop) */
export const isWhole = (c: Crop) => c.x <= 0.0005 && c.y <= 0.0005 && c.w >= 0.9995 && c.h >= 0.9995;

export const WHOLE: Crop = { x: 0, y: 0, w: 1, h: 1 };

/** what is held while a crop is changed: its middle (moves it) or an edge or corner (moves those) */
export type CropGrip = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export const CROP_GRIPS: CropGrip[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/**
 * The crop a drag makes: `from` is the crop when the press began, `dx`, `dy` how far the pointer has gone since,
 * in 0..1 of the picture. Moved, it keeps its size; pulled by an edge, the opposite edge holds still.
 */
export function dragCrop(from: Crop, grip: CropGrip, dx: number, dy: number): Crop {
  if (grip === "move") {
    return clampCrop({ x: from.x + dx, y: from.y + dy, w: from.w, h: from.h });
  }
  let left = from.x;
  let top = from.y;
  let right = from.x + from.w;
  let bottom = from.y + from.h;
  if (grip.includes("w")) left = Math.max(0, Math.min(right - MIN_CROP, left + dx));
  if (grip.includes("e")) right = Math.min(1, Math.max(left + MIN_CROP, right + dx));
  if (grip.includes("n")) top = Math.max(0, Math.min(bottom - MIN_CROP, top + dy));
  if (grip.includes("s")) bottom = Math.min(1, Math.max(top + MIN_CROP, bottom + dy));
  return clampCrop({ x: left, y: top, w: right - left, h: bottom - top });
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where a picture is drawn in its frame: `clip` is the crop's box in the frame (what shows; it hides the rest of
 * the picture), `image` the whole picture's box inside `clip`. "cover" (the default) fills the frame with the
 * crop, cutting what overflows; "contain" shows the whole crop, with the frame's ground beside it. The picture
 * keeps its own proportions (`natural`; unknown, the frame's are assumed). No crop is the whole picture.
 */
export function placePicture(frame: { w: number; h: number }, natural: { w: number; h: number } | null, crop: Crop | undefined, fit: Fit | undefined): { clip: Box; image: Box } {
  const fw = Math.max(1, frame.w);
  const fh = Math.max(1, frame.h);
  const nw = natural && natural.w > 0 ? natural.w : fw;
  const nh = natural && natural.h > 0 ? natural.h : fh;
  const c = crop ?? WHOLE;
  const sx = fw / (nw * c.w);
  const sy = fh / (nh * c.h);
  const s = fit === "contain" ? Math.min(sx, sy) : Math.max(sx, sy);
  const width = nw * s;
  const height = nh * s;
  const cw = width * c.w;
  const ch = height * c.h;
  return {
    clip: { left: (fw - cw) / 2, top: (fh - ch) / 2, width: cw, height: ch },
    image: { left: -c.x * width, top: -c.y * height, width, height },
  };
}
