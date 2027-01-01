/**
 * A picture made of a CAD card, and the parts that show in it (2026-12-31, Josh: a model "harnessed by things like the
 * UL system that identifies renders and applies the rules"). The view that draws the picture numbers every part as it
 * draws it (client cad/stage.ts `see`), so which part is where is read, not guessed; the picture carries the names, and
 * what a checklist says of each is looked up when it is shown, never written into it.
 *
 * A card's fields are written by any editor's device, so they are read as untrusted: `partsPictureFrom` rebuilds them.
 */
export const CAD_SUBTITLE_CHARS = 160;
/** the most parts a picture names */
export const PICTURE_PARTS = 120;

export interface PicturePart {
  /** the part's name in the model ("PF-1004") */
  name: string;
  /** the names of the bodies and groups it is made of, when they say more than its own (protocol `bodyKeys` reads them) */
  also?: string[];
  /** left, top, width and height of what shows of it, 0…1 of the picture */
  box: [number, number, number, number];
  /** a point on it, as near the middle of what shows as there is */
  spot: [number, number];
}
export interface PartsPicture {
  /** the CAD card it was made from */
  model: string;
  /** its width over its height */
  aspect: number;
  parts: PicturePart[];
}

const unit = (v: unknown): v is number => typeof v === "number" && v >= 0 && v <= 1;
const words = (v: unknown): string => (typeof v === "string" ? v.trim().slice(0, 120) : "");

export function partsPictureFrom(v: unknown): PartsPicture | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  if (typeof r.model !== "string" || !/^[\w.-]{1,120}$/.test(r.model) || !Array.isArray(r.parts)) return null;
  const parts: PicturePart[] = [];
  for (const p of r.parts.slice(0, PICTURE_PARTS) as unknown[]) {
    if (!p || typeof p !== "object") continue;
    const { name, also, box, spot } = p as Record<string, unknown>;
    if (!words(name) || !Array.isArray(box) || box.length !== 4 || !box.every(unit) || !Array.isArray(spot) || spot.length !== 2 || !spot.every(unit)) continue;
    const more = Array.isArray(also) ? also.slice(0, 8).map(words).filter(Boolean) : [];
    parts.push({ name: words(name), ...(more.length ? { also: more } : {}), box: box as PicturePart["box"], spot: spot as PicturePart["spot"] });
  }
  return { model: r.model, aspect: typeof r.aspect === "number" && r.aspect >= 0.1 && r.aspect <= 10 ? r.aspect : 4 / 3, parts };
}
