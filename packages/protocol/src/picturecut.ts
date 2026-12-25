/**
 * A product's picture without its plain background (2026-12-23, the owner: "Some of the images of products should have their
 * backgrounds removed"). Pure: RGBA bytes in, a new trimmed picture with alpha out, or a plain reason why not. The same
 * code runs in the page's worker, in the server's for an agent, and in a test; nothing here spends money or leaves the
 * computer.
 *
 * How it decides, in order:
 *   1. The ground. A smooth surface is fitted to the pixels round the border, ignoring the ones that disagree, and
 *      followed along the border where it bends, so a white sheet, an off-white one, a studio gradient, a horizon and
 *      black are one case. Too little of the border on it: it is a scene, and nothing is cut.
 *   2. What is joined to the border. The cut walks in over pixels that are the ground's colour, or a smooth shade of it
 *      (a soft shadow), and never across an edge or through a pinhole in one, so a white product on white isn't entered
 *      where its outline is faint. White inside the product is not joined to the border, so it stays; a small gap with
 *      a hard rim all round it is cleared, and `gaps` clears every enclosed place that is the ground's colour.
 *   3. The edge. Beside the cut each pixel is a mix of product and ground: how much of each is solved from the ground
 *      next to it and the product's own colour a step in, and the ground's share is taken out of its colour, so there is
 *      no pale line on a dark grid.
 *   4. The shadow. Where the ground was darker than the surface says, the picture keeps that much black, faded out with
 *      distance from the product: right on a light grid, unseen on a dark one.
 *
 * `sure` (0..1) is how much of the outline has a real edge under it and how much of the border was plain. Under
 * SURE_ENOUGH the picture is left alone and `why` says what was wrong. A hard shadow or a patch of floor has an edge
 * like a product's, so it stays: `also` is a person's press on it.
 */

import type { MediaDoc, MediaStackItem } from "./index.ts";

// ---------- what a card remembers of the picture it was cut from ----------

/** the picture a cut-out was made from, and how it sat in its frame: what "Put the background back" gives back */
export interface CutFrom {
  /** its file, `/files/<id>`: archived like any upload, never deleted */
  src: string;
  fit?: "contain" | "cover";
  crop?: { x: number; y: number; w: number; h: number };
}

/** read off a card or a kept grid as untrusted: only one of our own files counts, and a crop only inside the picture */
export function readCutFrom(v: unknown): CutFrom | undefined {
  if (!v || typeof v !== "object") return undefined;
  const { src, fit, crop } = v as Record<string, unknown>;
  if (typeof src !== "string" || !/^\/files\/[\w.-]{1,120}$/.test(src)) return undefined;
  const c = crop && typeof crop === "object" ? (crop as Record<string, unknown>) : null;
  const at = c && [c.x, c.y, c.w, c.h].every((n) => typeof n === "number" && n >= 0 && n <= 1) ? (c as unknown as NonNullable<CutFrom["crop"]>) : null;
  return {
    src,
    ...(fit === "contain" || fit === "cover" ? { fit } : {}),
    ...(at && at.w > 0 && at.h > 0 && at.x + at.w <= 1.001 && at.y + at.h <= 1.001 ? { crop: { x: at.x, y: at.y, w: at.w, h: at.h } } : {}),
  };
}

type Pic = Pick<MediaStackItem, "src" | "fit" | "crop" | "cutFrom">;

/** picture `index` of a card (0 is its own) with these fields; one set to undefined goes */
function withPicture<T extends { stack?: MediaDoc["stack"] }>(card: T, index: number, patch: Partial<Pic>): T {
  const lay = <O extends object>(o: O): O => {
    const next = { ...o, ...patch } as Record<string, unknown>;
    for (const k of Object.keys(patch)) if (next[k] === undefined) delete next[k];
    return next as O;
  };
  return index <= 0 ? lay(card) : { ...card, stack: (card.stack ?? []).map((p, i) => (i === index - 1 ? lay(p) : p)) };
}
const pictureAt = (card: Pic & { stack?: MediaDoc["stack"] }, index: number): Pic | undefined => (index <= 0 ? card : Array.isArray(card.stack) ? card.stack[index - 1] : undefined);

/** the card with picture `index` cut out as `src`: whole in its frame, remembering what it was cut from. Null when there is no such picture, or it isn't one of our files */
export function cutOutOf<T extends Pic & { stack?: MediaDoc["stack"] }>(card: T, index: number, src: string): T | null {
  const p = pictureAt(card, index);
  // cut again from a cut-out: the first original is still the one to go back to
  const from = p && (readCutFrom(p.cutFrom) ?? readCutFrom(p));
  return from ? withPicture(card, index, { src, fit: "contain", crop: undefined, cutFrom: from }) : null;
}

/** the card with picture `index` as it was before it was cut out; null when it wasn't */
export function putBackOf<T extends Pic & { stack?: MediaDoc["stack"] }>(card: T, index: number): T | null {
  const from = readCutFrom(pictureAt(card, index)?.cutFrom);
  return from ? withPicture(card, index, { src: from.src, fit: from.fit, crop: from.crop, cutFrom: undefined }) : null;
}

// ---------- the cut's own words ----------


export interface CutOptions {
  /** keep the soft shadow it stands in (default true) */
  shadow?: boolean;
  /** also clear enclosed places that are the ground's colour (between cables, under a handle). Default: only where the
   *  ground is off-white or darker, since on pure white an enclosed white part can't be told from the product's own */
  gaps?: boolean;
  /** places (px of the picture) a person pressed because something was left there: a hard shadow, a patch of floor. The
   *  even colour at each is cleared as far as an edge; what it darkened stays as shadow near the product */
  also?: ReadonlyArray<readonly [number, number]>;
}
export type CutWhy = "small" | "clear" | "busy" | "nothing" | "everything" | "faint";
export interface CutDone {
  ok: true;
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
  /** the part of the original it is, in its pixels */
  box: { x: number; y: number; w: number; h: number };
  sure: number;
  /** the ground's colour, at the middle of the picture */
  ground: [number, number, number];
}
export interface CutLeft {
  ok: false;
  why: CutWhy;
  sure: number;
}

/** below this the picture is left as it was */
export const SURE_ENOUGH = 0.55;
/** the longest side a picture is cut at; a larger one is made smaller first by the caller */
export const CUT_MAX_SIDE = 2400;

/** why a picture was left alone, for a person */
export const CUT_WHY: Record<CutWhy, string> = {
  small: "The picture is too small to cut out.",
  clear: "The picture already has a clear background.",
  busy: "The background isn't plain enough to remove cleanly. It works on one plain colour or a soft gradient.",
  nothing: "There is no plain background round the product to remove.",
  everything: "The product is too close to its background's colour to tell them apart.",
  faint: "The product's outline is too faint against its background to cut cleanly.",
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (v: number, lo: number, hi: number) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------- the ground: a smooth surface through the border ----------

/** a + bx + cy + dx² + exy + fy², x and y in -1..1, one row of six for each of r, g, b */
type Surface = Float64Array;

const surfaceAt = (s: Surface, c: number, x: number, y: number) => s[c * 6] + s[c * 6 + 1] * x + s[c * 6 + 2] * y + s[c * 6 + 3] * x * x + s[c * 6 + 4] * x * y + s[c * 6 + 5] * y * y;

/** solve the small normal equations in place (Gauss with pivoting); a flat direction is left at 0 */
function solve(a: Float64Array, b: Float64Array, n: number): Float64Array {
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(a[k * n + i]) > Math.abs(a[p * n + i])) p = k;
    if (Math.abs(a[p * n + i]) < 1e-9) continue;
    if (p !== i) {
      for (let k = 0; k < n; k++) [a[i * n + k], a[p * n + k]] = [a[p * n + k], a[i * n + k]];
      [b[i], b[p]] = [b[p], b[i]];
    }
    for (let k = i + 1; k < n; k++) {
      const f = a[k * n + i] / a[i * n + i];
      if (!f) continue;
      for (let j = i; j < n; j++) a[k * n + j] -= f * a[i * n + j];
      b[k] -= f * b[i];
    }
  }
  const out = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let v = b[i];
    for (let j = i + 1; j < n; j++) v -= a[i * n + j] * out[j];
    out[i] = Math.abs(a[i * n + i]) < 1e-9 ? 0 : v / a[i * n + i];
  }
  return out;
}

/** weighted least squares over `at` (pixel indexes), weights falling with the misfit so a product at the border is ignored */
function fitSurface(d: Uint8ClampedArray, w: number, h: number, at: Int32Array, from: Surface | null, scale: number, terms: 3 | 6): Surface {
  const ata = new Float64Array(terms * terms);
  const atb = [new Float64Array(terms), new Float64Array(terms), new Float64Array(terms)];
  const v = new Float64Array(6);
  for (const p of at) {
    const x = ((p % w) / (w - 1)) * 2 - 1;
    const y = (((p / w) | 0) / (h - 1)) * 2 - 1;
    const i = p * 4;
    let wt = 1;
    if (from) {
      let m = 0;
      for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(d[i + c] - surfaceAt(from, c, x, y)));
      wt = 1 / (1 + (m / scale) * (m / scale));
      wt *= wt;
    }
    v[0] = 1;
    v[1] = x;
    v[2] = y;
    v[3] = x * x;
    v[4] = x * y;
    v[5] = y * y;
    for (let r = 0; r < terms; r++) {
      const vr = v[r] * wt;
      for (let k = 0; k < terms; k++) ata[r * terms + k] += vr * v[k];
      for (let c = 0; c < 3; c++) atb[c][r] += vr * d[i + c];
    }
  }
  const out = new Float64Array(18);
  for (let c = 0; c < 3; c++) out.set(solve(ata.slice(), atb[c], terms), c * 6);
  return out;
}

/**
 * The ground as an image: the smooth surface, corrected by what the border itself shows. The border is walked from where
 * it agrees with the surface, taking each next step that changes gently, so a horizon or a pool of light that the surface
 * is too stiff for is followed, and a product that touches the border (a step) is stepped over. What is left over is
 * carried inward from the four sides. `plain` is how much of the border could be followed.
 */
function groundFrom(d: Uint8ClampedArray, w: number, h: number, band: number, s: Surface): { g: Float32Array; plain: number; noise: number } {
  const len = 2 * (w + h);
  const over = new Float32Array(len * 3); // the border's own colour less the surface, all the way round
  const grain = new Float32Array(len);
  const place = (i: number): [number, number, number, number] => (i < w ? [i, 0, 0, 1] : i < w + h ? [w - 1, i - w, -1, 0] : i < 2 * w + h ? [2 * w + h - 1 - i, h - 1, 0, -1] : [0, len - 1 - i, 1, 0]);
  for (let i = 0; i < len; i++) {
    const [x, y, ix, iy] = place(i);
    const got = [0, 0, 0];
    let lo = 255;
    let hi = 0;
    for (let k = 0; k < band; k++) {
      const p = (y + iy * k) * w + x + ix * k;
      for (let c = 0; c < 3; c++) got[c] += d[p * 4 + c] / band;
      lo = Math.min(lo, d[p * 4 + 1]);
      hi = Math.max(hi, d[p * 4 + 1]);
    }
    grain[i] = hi - lo;
    const nx = (x / (w - 1)) * 2 - 1;
    const ny = (y / (h - 1)) * 2 - 1;
    for (let c = 0; c < 3; c++) over[i * 3 + c] = got[c] - surfaceAt(s, c, nx, ny);
  }
  // smoothed along the border, so grain is not a step
  const R = 4;
  const soft = new Float32Array(len * 3);
  for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let k = -R; k <= R; k++) sum += over[((k + len) % len) * 3 + c];
    for (let i = 0; i < len; i++) {
      soft[i * 3 + c] = sum / (2 * R + 1);
      sum += over[((i + R + 1) % len) * 3 + c] - over[((i - R + len) % len) * 3 + c];
    }
  }
  const apart = (i: number, j: number) => Math.max(Math.abs(soft[i * 3] - soft[j * 3]), Math.abs(soft[i * 3 + 1] - soft[j * 3 + 1]), Math.abs(soft[i * 3 + 2] - soft[j * 3 + 2]));
  const good = new Uint8Array(len);
  for (let i = 0; i < len; i++) if (Math.max(Math.abs(soft[i * 3]), Math.abs(soft[i * 3 + 1]), Math.abs(soft[i * 3 + 2])) < 8 && grain[i] < 14) good[i] = 1;
  for (const way of [1, -1])
    for (let k = 0, i = 0; k < len * 2; k++, i = (i + way + len) % len) {
      if (good[i]) continue;
      const j = (i - way + len) % len;
      const j4 = (i - way * 4 + len * 4) % len;
      if (good[j] && grain[i] < 14 && apart(i, j) < 1.2 && apart(i, j4) < 4) good[i] = 1;
    }
  // a step colours the smoothed values beside it: those are stepped over with it
  const seen = good.slice();
  for (let i = 0; i < len; i++) if (!seen[i]) for (let k = -R - 2; k <= R + 2; k++) good[(i + k + len) % len] = 0;
  let on = 0;
  let mis = 0;
  for (let i = 0; i < len; i++)
    if (good[i]) {
      on++;
      mis += Math.abs(over[i * 3 + 1] - soft[i * 3 + 1]) * Math.sqrt(band) * 0.8;
    }
  // stepped-over stretches: straight across from one side of them to the other
  if (on)
    for (let i = 0; i < len; i++) {
      if (!good[i] || good[(i + 1) % len]) continue;
      let j = i + 1;
      while (!good[j % len]) j++;
      for (let k = i + 1; k < j; k++) for (let c = 0; c < 3; c++) soft[(k % len) * 3 + c] = soft[i * 3 + c] + ((soft[(j % len) * 3 + c] - soft[i * 3 + c]) * (k - i)) / (j - i);
      if (j >= len) break;
    }
  const g = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const ty = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const tx = x / (w - 1);
      const top = x;
      const right = w + y;
      const bottom = 2 * w + h - 1 - x;
      const leftSide = len - 1 - y;
      const p = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) {
        const ends = (1 - tx) * (1 - ty) * soft[c] + tx * (1 - ty) * soft[(w - 1) * 3 + c] + (1 - tx) * ty * soft[(2 * w + h - 1) * 3 + c] + tx * ty * soft[(w + h - 1) * 3 + c];
        g[p + c] = surfaceAt(s, c, tx * 2 - 1, ty * 2 - 1) + (1 - ty) * soft[top * 3 + c] + ty * soft[bottom * 3 + c] + (1 - tx) * soft[leftSide * 3 + c] + tx * soft[right * 3 + c] - ends;
      }
    }
  }
  return { g, plain: on / len, noise: on ? mis / on : 9 };
}

/** the median colour of `at`, as a flat surface to start from */
function medianSurface(d: Uint8ClampedArray, at: Int32Array): Surface {
  const out = new Float64Array(18);
  for (let c = 0; c < 3; c++) {
    const n = new Uint32Array(256);
    for (const p of at) n[d[p * 4 + c]]++;
    let seen = 0;
    let v = 0;
    while (v < 255 && (seen += n[v]) < at.length / 2) v++;
    out[c * 6] = v;
  }
  return out;
}

// ---------- masks ----------

/** `on` shrunk by `r` px (a square), the picture's outside counting as on */
function shrink(on: Uint8Array, w: number, h: number, r: number): Uint8Array {
  return grow(on, w, h, r, 0);
}
/** pixels within `r` px of one whose value is `v` take that value (separable) */
function grow(on: Uint8Array, w: number, h: number, r: number, v: 0 | 1): Uint8Array {
  const a = on.slice();
  if (r < 1) return a;
  for (let y = 0; y < h; y++) {
    let last = -1e9;
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (on[p] === v) last = x;
      if (x - last <= r) a[p] = v;
    }
    last = 1e9;
    for (let x = w - 1; x >= 0; x--) {
      const p = y * w + x;
      if (on[p] === v) last = x;
      if (last - x <= r) a[p] = v;
    }
  }
  const b = a.slice();
  const lastRow = new Int32Array(w).fill(-1e9);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (a[p] === v) lastRow[x] = y;
      if (y - lastRow[x] <= r) b[p] = v;
    }
  lastRow.fill(1e9);
  for (let y = h - 1; y >= 0; y--)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (a[p] === v) lastRow[x] = y;
      if (lastRow[x] - y <= r) b[p] = v;
    }
  return b;
}

/** fill `out` over `may` from what is already on in it; at most `steps` steps (rings) when given. Returns how many. */
function spread(out: Uint8Array, may: Uint8Array, w: number, h: number, steps = Infinity): number {
  const n = w * h;
  let ring: number[] | Int32Array = [];
  for (let p = 0; p < n; p++) if (out[p]) (ring as number[]).push(p);
  let count = ring.length;
  for (let k = 0; ring.length && k < steps; k++) {
    const next: number[] = [];
    for (const p of ring) {
      const x = p % w;
      const step = (q: number) => {
        if (out[q] || !may[q]) return;
        out[q] = 1;
        next.push(q);
      };
      if (x > 0) step(p - 1);
      if (x < w - 1) step(p + 1);
      if (p >= w) step(p - w);
      if (p < n - w) step(p + w);
    }
    count += next.length;
    ring = next;
  }
  return count;
}

/** the joined-up pieces of `on`: a label for each pixel (0: none) and each piece's size, by label */
function pieces(on: Uint8Array, w: number, h: number): { label: Int32Array; size: number[] } {
  const n = w * h;
  const label = new Int32Array(n);
  const size = [0];
  const stack = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (!on[s] || label[s]) continue;
    const id = size.length;
    let top = 0;
    let got = 0;
    label[s] = id;
    stack[top++] = s;
    while (top) {
      const p = stack[--top];
      got++;
      const x = p % w;
      const y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const q = p + dy * w + dx;
          if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h || !on[q] || label[q]) continue;
          label[q] = id;
          stack[top++] = q;
        }
    }
    size.push(got);
  }
  return { label, size };
}

/**
 * The colour of the ground everywhere, from where it is seen: known pixels averaged down a pyramid and filled back up,
 * so behind the product's edge it is the ground right beside it, in shadow or in light.
 */
function groundUnder(d: Uint8ClampedArray, seen: Uint8Array, w: number, h: number): Float32Array {
  type Level = { w: number; h: number; c: Float32Array; k: Float32Array };
  const n = w * h;
  const c = new Float32Array(n * 3);
  const k = new Float32Array(n);
  for (let p = 0; p < n; p++)
    if (seen[p]) {
      k[p] = 1;
      c[p * 3] = d[p * 4];
      c[p * 3 + 1] = d[p * 4 + 1];
      c[p * 3 + 2] = d[p * 4 + 2];
    }
  const levels: Level[] = [{ w, h, c, k }];
  while (levels[levels.length - 1].w > 1 || levels[levels.length - 1].h > 1) {
    const a = levels[levels.length - 1];
    const bw = Math.max(1, (a.w + 1) >> 1);
    const bh = Math.max(1, (a.h + 1) >> 1);
    const b: Level = { w: bw, h: bh, c: new Float32Array(bw * bh * 3), k: new Float32Array(bw * bh) };
    for (let y = 0; y < a.h; y++)
      for (let x = 0; x < a.w; x++) {
        const p = y * a.w + x;
        if (!a.k[p]) continue;
        const q = (y >> 1) * bw + (x >> 1);
        b.k[q] += a.k[p];
        for (let i = 0; i < 3; i++) b.c[q * 3 + i] += a.c[p * 3 + i] * a.k[p];
      }
    for (let q = 0; q < bw * bh; q++)
      if (b.k[q]) {
        for (let i = 0; i < 3; i++) b.c[q * 3 + i] /= b.k[q];
        b.k[q] = Math.min(1, b.k[q]);
      }
    levels.push(b);
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const a = levels[l];
    const b = levels[l + 1];
    for (let y = 0; y < a.h; y++)
      for (let x = 0; x < a.w; x++) {
        const p = y * a.w + x;
        if (a.k[p] >= 1) continue;
        const fx = clamp((x - 0.5) / 2, 0, b.w - 1);
        const fy = clamp((y - 0.5) / 2, 0, b.h - 1);
        const x0 = fx | 0;
        const y0 = fy | 0;
        const x1 = Math.min(b.w - 1, x0 + 1);
        const y1 = Math.min(b.h - 1, y0 + 1);
        const tx = fx - x0;
        const ty = fy - y0;
        for (let i = 0; i < 3; i++) {
          const up =
            (b.c[(y0 * b.w + x0) * 3 + i] * (1 - tx) + b.c[(y0 * b.w + x1) * 3 + i] * tx) * (1 - ty) +
            (b.c[(y1 * b.w + x0) * 3 + i] * (1 - tx) + b.c[(y1 * b.w + x1) * 3 + i] * tx) * ty;
          a.c[p * 3 + i] = a.c[p * 3 + i] * a.k[p] + up * (1 - a.k[p]);
        }
        a.k[p] = 1;
      }
  }
  return levels[0].c;
}

// ---------- the cut ----------

/** see the file's head. `d` is not changed. */
export function cutPicture(d: Uint8ClampedArray, w: number, h: number, opts: CutOptions = {}): CutDone | CutLeft {
  const first = cutOnce(d, w, h, opts, false);
  if (first !== "entered") return first;
  // it walked into the product through a stretch of its outline that is almost the ground's colour: once more, taking
  // no shade for shadow. If that enters too, the picture is left alone
  const again = cutOnce(d, w, h, opts, true);
  return again === "entered" ? { ok: false, why: "faint", sure: 0.3 } : again;
}

function cutOnce(d: Uint8ClampedArray, w: number, h: number, opts: CutOptions, strict: boolean): CutDone | CutLeft | "entered" {
  if (w < 24 || h < 24 || d.length < w * h * 4) return { ok: false, why: "small", sure: 0 };
  const n = w * h;

  // ---- 1. the ground
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.012));
  const edge: number[] = [];
  const every = Math.max(1, Math.round((2 * (w + h) * band) / 24_000));
  let clear = 0;
  for (let y = 0, k = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (y >= band && y < h - band && x >= band && x < w - band) {
        x = w - band - 1;
        continue;
      }
      if (k++ % every) continue;
      const p = y * w + x;
      if (d[p * 4 + 3] < 250) clear++;
      else edge.push(p);
    }
  if (clear > (edge.length + clear) * 0.1) return { ok: false, why: "clear", sure: 0 };
  const border = Int32Array.from(edge);
  let surface = medianSurface(d, border);
  for (const scale of [48, 32, 20]) surface = fitSurface(d, w, h, border, surface, scale, 3);
  for (const scale of [16, 10, 7, 5]) surface = fitSurface(d, w, h, border, surface, scale, 6);
  const from = groundFrom(d, w, h, band, surface);
  const lit = from.g;
  const plain = from.plain;
  // how grainy the ground is: a JPEG's or a render's noise, 0.5 to 3
  const noise = clamp(from.noise, 0.5, 3);
  if (plain < 0.5) return { ok: false, why: "busy", sure: plain * 0.8 };

  // ---- 2. what is joined to the border
  // the steepest change to a neighbour two pixels off, over a 3 px mean (grain is not an edge)
  const mean = new Float32Array(n * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const l = x > 0 ? p - 1 : p;
      const r = x < w - 1 ? p + 1 : p;
      const u = y > 0 ? p - w : p;
      const b = y < h - 1 ? p + w : p;
      for (let c = 0; c < 3; c++) mean[p * 3 + c] = (d[p * 4 + c] * 2 + d[l * 4 + c] + d[r * 4 + c] + d[u * 4 + c] + d[b * 4 + c]) / 6;
    }
  const slope = new Float32Array(n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const l = x > 0 ? p - 1 : p;
      const r = x < w - 1 ? p + 1 : p;
      const u = y > 0 ? p - w : p;
      const b = y < h - 1 ? p + w : p;
      let m = 0;
      for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(mean[r * 3 + c] - mean[l * 3 + c]), Math.abs(mean[b * 3 + c] - mean[u * 3 + c]));
      slope[p] = m / 2;
    }
  const mid: [number, number, number] = [0, 1, 2].map((c) => clamp(Math.round(lit[(((h >> 1) * w + (w >> 1)) * 3) + c]), 0, 255)) as [number, number, number];
  const light = (mid[0] + mid[1] + mid[2]) / 3;
  const flat = 3 + noise * 1.6; // this near the surface, it is the ground
  const gentle = 1.1 + noise * 0.55; // this gradual, it is a shade of the ground
  const lowest = light < 40 ? 1 : 0.45; // how dark a shadow may be, of the ground's own light
  const highest = light < 40 ? 1 : light > 200 ? 1.02 : 1.08;
  const may = new Uint8Array(n); // could be ground, by its own colour
  const isFlat = new Uint8Array(n);
  {
    for (let p = 0; p < n; p++) {
      const g0 = lit[p * 3];
      const g1 = lit[p * 3 + 1];
      const g2 = lit[p * 3 + 2];
      const r0 = mean[p * 3];
      const r1 = mean[p * 3 + 1];
      const r2 = mean[p * 3 + 2];
      const k = (r0 + r1 + r2) / Math.max(1, g0 + g1 + g2);
      // how far its hue is from the ground's: a shade of the ground is the same share of each channel
      const hue = Math.max(Math.abs(r0 - k * g0), Math.abs(r1 - k * g1), Math.abs(r2 - k * g2));
      if (Math.max(Math.abs(r0 - g0), Math.abs(r1 - g1), Math.abs(r2 - g2)) < flat && hue < 1.7 + noise * 1.4 && slope[p] < gentle * 1.4) {
        may[p] = isFlat[p] = 1;
        continue;
      }
      // a shadow darkens faster than the ground's own light changes, most of all where the product touches it
      if (strict || k < lowest || k > highest || slope[p] >= gentle * (1 + 2.5 * smooth(1 - k, 0.015, 0.05))) continue;
      if (hue < 2 + noise * 1.6 + (1 - k) * 14) may[p] = 1;
    }
  }
  const r = clamp(Math.round(Math.min(w, h) / 500), 1, 3);
  const walk = shrink(may, w, h, r);
  // a shadow under a product is somewhere just as dark as the product's own face, and there no edge parts them: in
  // shade the way must be wider than such a place
  const wide = shrink(grow(may, w, h, 1, 1), w, h, r + 5); // (a grain's own hole in it is not a wall)
  const shaded = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    if (!may[p] || mean[p * 3 + 1] >= lit[p * 3 + 1] * 0.94) continue;
    shaded[p] = 1;
    if (!wide[p]) walk[p] = 0;
  }
  const gone = new Uint8Array(n);
  for (let x = 0; x < w; x++) for (const p of [x, (h - 1) * w + x]) if (walk[p] && isFlat[p]) gone[p] = 1;
  for (let y = 0; y < h; y++) for (const p of [y * w, y * w + w - 1]) if (walk[p] && isFlat[p]) gone[p] = 1;
  spread(gone, walk, w, h);
  spread(gone, may, w, h, r + 1);
  spread(gone, shaded, w, h, 4);

  // up to the edge itself: the ground as seen right beside, a pixel at a time
  let under = groundUnder(d, gone, w, h);
  const near = new Uint8Array(n);
  const nearTo = (u: Float32Array, p: number, tol: number) => Math.max(Math.abs(d[p * 4] - u[p * 3]), Math.abs(d[p * 4 + 1] - u[p * 3 + 1]), Math.abs(d[p * 4 + 2] - u[p * 3 + 2])) < tol;
  // the ground further in may be lighter than the border led to expect (a pool of light): the same test against the
  // ground that has been seen by now, a ring at a time
  const ring = Math.max(6, Math.round(Math.min(w, h) / 90));
  for (let k = 0; k < 3; k++) {
    for (let p = 0; p < n; p++) {
      near[p] = 0;
      if (gone[p]) near[p] = 1;
      else if (slope[p] < gentle * 1.8 && Math.abs(under[p * 3 + 1] - lit[p * 3 + 1]) > 2.5) {
        const u0 = under[p * 3];
        const u1 = under[p * 3 + 1];
        const u2 = under[p * 3 + 2];
        const m0 = mean[p * 3];
        const m1 = mean[p * 3 + 1];
        const m2 = mean[p * 3 + 2];
        const q = (m0 + m1 + m2) / Math.max(1, u0 + u1 + u2);
        if (Math.max(Math.abs(m0 - u0), Math.abs(m1 - u1), Math.abs(m2 - u2)) < flat && Math.max(Math.abs(m0 - q * u0), Math.abs(m1 - q * u1), Math.abs(m2 - q * u2)) < 1.7 + noise * 1.4) near[p] = 1;
      }
    }
    const before = gone.slice();
    spread(gone, shrink(near, w, h, 1), w, h, ring);
    spread(gone, near, w, h, 1);
    let more = 0;
    for (let p = 0; p < n; p++) if (gone[p] && !before[p]) more++;
    if (more < n * 0.0002) break;
    under = groundUnder(d, gone, w, h);
  }
  // and up to the edge itself; beside a strong one a JPEG rings, a few levels either way for a block's width
  const strong = new Uint8Array(n);
  for (let p = 0; p < n; p++) strong[p] = slope[p] > 14 ? 1 : 0;
  const rings = grow(strong, w, h, 8, 1);
  for (let p = 0; p < n; p++) near[p] = nearTo(under, p, rings[p] ? Math.max(5.5, 2 + noise * 1.5) : 2 + noise * 1.5) ? 1 : 0;
  spread(gone, near, w, h, 6 + r);
  under = groundUnder(d, gone, w, h);

  // and the last of it, where a firm product begins: a pixel that is nearly all ground beside a colour far from it
  const eat = () => {
    for (let k = 0; k < 7; k++) {
      const next: number[] = [];
      for (let p = 0; p < n; p++) {
        if (gone[p]) continue;
        const x = p % w;
        if (!((x > 0 && gone[p - 1]) || (x < w - 1 && gone[p + 1]) || (p >= w && gone[p - w]) || (p < n - w && gone[p + w]))) continue;
        const y = (p / w) | 0;
        const v0 = d[p * 4] - under[p * 3];
        const v1 = d[p * 4 + 1] - under[p * 3 + 1];
        const v2 = d[p * 4 + 2] - under[p * 3 + 2];
        const v = Math.hypot(v0, v1, v2);
        if (v > 26) continue;
        let far = 0;
        for (let dy = -3; dy <= 3; dy++)
          for (let dx = -3; dx <= 3; dx++) {
            if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
            const q = p + dy * w + dx;
            if (!gone[q]) far = Math.max(far, Math.hypot(d[q * 4] - under[p * 3], d[q * 4 + 1] - under[p * 3 + 1], d[q * 4 + 2] - under[p * 3 + 2]));
          }
        if (far > 18 && v < Math.max(far * 0.16, 2 + noise * 2.5)) next.push(p);
      }
      for (const p of next) gone[p] = 1;
      if (!next.length) break;
    }
  };
  eat();
  // where a shadow deepens right up to the product, the ground beside is darker than it was a step out: once more from there
  if (light > 90) {
    under = groundUnder(d, gone, w, h);
    eat();
  }

  // enclosed places that are exactly the ground
  const gaps = opts.gaps ?? light < 249;
  if (gaps) {
    const inside = new Uint8Array(n);
    // asked for: a gap a little in shadow counts too. By itself: only what is exactly the ground
    const asked = opts.gaps === true;
    for (let p = 0; p < n; p++) {
      if (gone[p] || !may[p] || slope[p] >= gentle * 1.4) continue;
      const miss = Math.max(Math.abs(mean[p * 3] - lit[p * 3]), Math.abs(mean[p * 3 + 1] - lit[p * 3 + 1]), Math.abs(mean[p * 3 + 2] - lit[p * 3 + 2]));
      inside[p] = isFlat[p] || (asked && miss < flat * 2) ? 1 : 0;
    }
    const { label, size } = pieces(inside, w, h);
    const least = Math.max(24, n * 0.00004);
    // a gap has the product all round it, a real edge; a white panel that fades to the ground's colour has none
    const rim = new Uint32Array(size.length);
    const hard = new Uint32Array(size.length);
    const step = 3 + r;
    for (let y = step; y < h - step; y++)
      for (let x = step; x < w - step; x++) {
        const p = y * w + x;
        const l = label[p];
        if (!l) continue;
        for (const s of [1, -1, w, -w]) {
          if (label[p + s] === l) continue;
          const q = p + s * step;
          if (label[q] === l) continue;
          rim[l]++;
          if (!nearTo(under, q, 16 + noise * 3)) hard[l]++;
        }
      }
    let any = false;
    for (let p = 0; p < n; p++)
      if (label[p] && size[label[p]] >= least && (asked || (size[label[p]] < n * 0.03 && hard[label[p]] > rim[label[p]] * 0.8))) {
        gone[p] = 1;
        any = true;
      }
    if (any) {
      under = groundUnder(d, gone, w, h);
      for (let p = 0; p < n; p++) near[p] = nearTo(under, p, 2 + noise * 1.5) ? 1 : 0;
      spread(gone, near, w, h, 3);
      eat();
    }
  }

  // the ground is one surface: where a firm edge has the ground on both sides, it is the same there. If it isn't, along
  // much of what is left, one of the sides is the product's own face
  {
    const t = 5;
    let crossed = 0;
    let rim = 0;
    for (let y = t; y < h - t; y++)
      for (let x = t; x < w - t; x++) {
        const p = y * w + x;
        if (!gone[p] && (gone[p - 1] || gone[p + 1] || gone[p - w] || gone[p + w])) rim++;
        if (slope[p] < gentle * 4) continue;
        for (const s of [1, w]) {
          const a = p - t * s;
          const b = p + t * s;
          // (a product's own soft fringe is steep: only a face counts)
          if (gone[a] && gone[b] && slope[a] < gentle * 2.5 && slope[b] < gentle * 2.5 && Math.max(Math.abs(mean[a * 3] - mean[b * 3]), Math.abs(mean[a * 3 + 1] - mean[b * 3 + 1]), Math.abs(mean[a * 3 + 2] - mean[b * 3 + 2])) > 14) {
            crossed++;
            break;
          }
        }
      }
    if (crossed > 40 && crossed > rim * 0.35) return "entered";
  }

  // what a person pressed: the even colour there, up to an edge. A shadow is often nearly the shade of the face it lies
  // against, so it stops at a slight edge, and a pinhole in one isn't walked through
  for (const [ax, ay] of (opts.also ?? []).slice(0, 64)) {
    const at = Math.round(ay) * w + Math.round(ax);
    if (!(ax >= 0 && ay >= 0 && ax < w && ay < h) || gone[at]) continue;
    const alike = (p: number, tol: number) => Math.max(Math.abs(mean[p * 3] - mean[at * 3]), Math.abs(mean[p * 3 + 1] - mean[at * 3 + 1]), Math.abs(mean[p * 3 + 2] - mean[at * 3 + 2])) < tol;
    const even = new Uint8Array(n);
    for (let p = 0; p < n; p++) even[p] = !gone[p] && slope[p] < gentle * 1.6 && alike(p, 14) ? 1 : 0;
    const spot = new Uint8Array(n);
    spot[at] = 1;
    spread(spot, shrink(even, w, h, 4), w, h);
    spread(spot, even, w, h, 5);
    // the line where it meets what was already gone is a mix of the two: it goes too, but nothing darker or lighter
    // than both (the product's own edge between them)
    const beside = grow(gone, w, h, 4, 1);
    const by = grow(spot, w, h, 4, 1);
    const seen = groundUnder(d, gone, w, h);
    for (let p = 0; p < n; p++) {
      if (spot[p]) gone[p] = 1;
      if (gone[p] || !by[p]) continue;
      if (alike(p, 5)) gone[p] = 1;
      else if (beside[p]) {
        let within = true;
        for (let c = 0; c < 3; c++) {
          const [u, v] = [seen[p * 3 + c], mean[at * 3 + c]];
          if (d[p * 4 + c] < Math.min(u, v) - 5 || d[p * 4 + c] > Math.max(u, v) + 5) within = false;
        }
        if (within) gone[p] = 1;
      }
    }
    under = groundUnder(d, gone, w, h);
    eat();
  }

  // where the outline is faint the cut is ragged: there it takes the shape of what is round it, and a real edge is held
  {
    const steep = new Uint8Array(n);
    for (let p = 0; p < n; p++) steep[p] = slope[p] > gentle * 2.4 ? 1 : 0;
    const held = grow(steep, w, h, 2, 1);
    const R = clamp(Math.round(Math.min(w, h) / 130), 3, 9);
    const sum = new Uint32Array((w + 1) * (h + 1));
    for (let k = 0; k < 4; k++) {
      // only round a stretch of the cut with no edge under it: a narrow gap between two firm edges is left open
      const faint = new Uint8Array(n);
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const p = y * w + x;
          if (!held[p] && gone[p] && !(gone[p - 1] && gone[p + 1] && gone[p - w] && gone[p + w])) faint[p] = 1;
        }
      const loose = grow(faint, w, h, R, 1);
      for (let y = 0; y < h; y++) {
        let row = 0;
        for (let x = 0; x < w; x++) {
          row += gone[y * w + x];
          sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
        }
      }
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const p = y * w + x;
          if (held[p] || !loose[p]) continue;
          const ax = Math.max(0, x - R);
          const ay = Math.max(0, y - R);
          const bx = Math.min(w, x + R + 1);
          const by = Math.min(h, y + R + 1);
          const on = sum[by * (w + 1) + bx] - sum[ay * (w + 1) + bx] - sum[by * (w + 1) + ax] + sum[ay * (w + 1) + ax];
          gone[p] = on * 2 > (bx - ax) * (by - ay) ? 1 : 0;
        }
    }
  }

  // specks left standing in the ground
  const kept = new Uint8Array(n);
  for (let p = 0; p < n; p++) kept[p] = gone[p] ? 0 : 1;
  {
    const { label, size } = pieces(kept, w, h);
    const biggest = size.reduce((a, b) => Math.max(a, b), 0);
    const least = Math.max(12, Math.min(n * 0.0002, biggest * 0.02));
    for (let p = 0; p < n; p++)
      if (label[p] && size[label[p]] < least) {
        kept[p] = 0;
        gone[p] = 1;
      }
  }
  let left = 0;
  for (let p = 0; p < n; p++) left += kept[p];
  if (left > n * 0.985) return { ok: false, why: "nothing", sure: 0.2 };
  if (left < n * 0.004) return { ok: false, why: "everything", sure: 0.2 };
  under = groundUnder(d, gone, w, h);

  // ---- 3. the edge
  const alpha = new Float32Array(n);
  const color = new Uint8ClampedArray(n * 3);
  // how deep in the product, 1 beside the cut
  const deep = new Uint8Array(n);
  {
    let ring: number[] = [];
    for (let p = 0; p < n; p++) {
      if (!kept[p]) continue;
      const x = p % w;
      if ((x > 0 && gone[p - 1]) || (x < w - 1 && gone[p + 1]) || (p >= w && gone[p - w]) || (p < n - w && gone[p + w])) {
        deep[p] = 1;
        ring.push(p);
      }
    }
    for (let k = 2; k <= 4; k++) {
      const next: number[] = [];
      for (const p of ring) {
        const x = p % w;
        for (const q of [x > 0 ? p - 1 : p, x < w - 1 ? p + 1 : p, p >= w ? p - w : p, p < n - w ? p + w : p])
          if (kept[q] && !deep[q]) {
            deep[q] = k;
            next.push(q);
          }
      }
      ring = next;
    }
  }
  let outline = 0;
  let firm = 0;
  for (let p = 0; p < n; p++) {
    if (!kept[p]) continue;
    const i = p * 4;
    alpha[p] = 1;
    color[p * 3] = d[i];
    color[p * 3 + 1] = d[i + 1];
    color[p * 3 + 2] = d[i + 2];
    const k = deep[p];
    if (!k || k > 3) continue;
    const u0 = under[p * 3];
    const u1 = under[p * 3 + 1];
    const u2 = under[p * 3 + 2];
    const v0 = d[i] - u0;
    const v1 = d[i + 1] - u1;
    const v2 = d[i + 2] - u2;
    // the product's own colour here: the nearest pixels in it that stand furthest from the ground
    const x = p % w;
    const y = (p / w) | 0;
    let best = 0;
    let f0 = v0;
    let f1 = v1;
    let f2 = v2;
    let cover = 0;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const qx = x + dx;
        const qy = y + dy;
        if (qx < 0 || qy < 0 || qx >= w || qy >= h) {
          cover++;
          continue;
        }
        const q = qy * w + qx;
        if (!kept[q]) continue;
        cover++;
        if (deep[q] && deep[q] < k) continue;
        const e0 = d[q * 4] - u0;
        const e1 = d[q * 4 + 1] - u1;
        const e2 = d[q * 4 + 2] - u2;
        const far = Math.hypot(e0, e1, e2) / (1 + 0.12 * Math.hypot(dx, dy));
        if (far > best) {
          best = far;
          f0 = e0;
          f1 = e1;
          f2 = e2;
        }
      }
    const len2 = f0 * f0 + f1 * f1 + f2 * f2;
    if (k === 1) {
      outline++;
      // a real edge under it: the picture itself changes here, not only the cut
      let steep = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h) steep = Math.max(steep, slope[p + dy * w + dx]);
      if (steep > gentle * 2) firm++;
    }
    const mixed = len2 > 1 ? clamp((v0 * f0 + v1 * f1 + v2 * f2) / len2, 0, 1) : 1;
    // a faint edge can't be solved from colour: there it is as soft as the outline's own shape
    const shape = clamp((cover / 25) * 1.6 - 0.3, 0, 1);
    const trust = smooth(Math.sqrt(len2), 6 + noise * 3, 28);
    let a = mixed * trust + shape * (1 - trust);
    // only the outermost pixels are a mix; further in, a pale stripe is the product's own
    if (k === 2) a = Math.max(a, 0.35 + a * 0.65);
    if (k === 3) a = Math.max(a, 0.9);
    alpha[p] = a;
    if (a < 0.999) {
      const t = trust * smooth(a, 0.1, 0.45);
      const inv = 1 / Math.max(a, 0.1);
      color[p * 3] = (u0 + v0 * inv) * t + (u0 + f0) * (1 - t);
      color[p * 3 + 1] = (u1 + v1 * inv) * t + (u1 + f1) * (1 - t);
      color[p * 3 + 2] = (u2 + v2 * inv) * t + (u2 + f2) * (1 - t);
    }
  }

  // ---- 4. the shadow it stands in, and the picture put together
  const shade = new Float32Array(n);
  if (opts.shadow !== false && light > 90) {
    const reach = Math.max(8, Math.min(w, h) * 0.12);
    const dist = distanceFrom(kept, w, h);
    for (let p = 0; p < n; p++) {
      if (alpha[p] >= 0.999 || dist[p] > reach) continue;
      const s = 1 - (under[p * 3] + under[p * 3 + 1] + under[p * 3 + 2]) / Math.max(1, lit[p * 3] + lit[p * 3 + 1] + lit[p * 3 + 2]);
      shade[p] = smooth(s, 0.02, 0.1) * s * (1 - smooth(dist[p], reach * 0.25, reach));
    }
  }
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let p = 0; p < n; p++)
    if (alpha[p] > 0.05 || shade[p] > 0.03) {
      const x = p % w;
      const y = (p / w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  const margin = Math.max(2, Math.round(Math.max(x1 - x0, y1 - y0) * 0.02));
  x0 = Math.max(0, x0 - margin);
  y0 = Math.max(0, y0 - margin);
  x1 = Math.min(w - 1, x1 + margin);
  y1 = Math.min(h - 1, y1 + margin);
  const width = x1 - x0 + 1;
  const height = y1 - y0 + 1;
  const firmness = outline ? firm / outline : 0;
  const sure = Math.round(Math.min(smooth(plain, 0.35, 0.8), smooth(firmness, 0.6, 0.95)) * 100) / 100;
  if (sure < SURE_ENOUGH) return { ok: false, why: smooth(plain, 0.35, 0.8) < SURE_ENOUGH ? "busy" : "faint", sure };
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = (y + y0) * w + x + x0;
      const o = (y * width + x) * 4;
      const a = alpha[p];
      const all = a + (1 - a) * shade[p];
      if (all < 0.004) continue;
      const k = a / all;
      out[o] = color[p * 3] * k;
      out[o + 1] = color[p * 3 + 1] * k;
      out[o + 2] = color[p * 3 + 2] * k;
      out[o + 3] = all * 255;
    }
  return { ok: true, data: out, width, height, box: { x: x0, y: y0, w: width, h: height }, sure, ground: mid };
}

/** how far each pixel is from `on`, in px (two sweeps, near enough for a fade) */
function distanceFrom(on: Uint8Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let p = 0; p < out.length; p++) out[p] = on[p] ? 0 : 1e9;
  const D = Math.SQRT2;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      let v = out[p];
      if (x > 0) v = Math.min(v, out[p - 1] + 1);
      if (y > 0) v = Math.min(v, out[p - w] + 1);
      if (x > 0 && y > 0) v = Math.min(v, out[p - w - 1] + D);
      if (x < w - 1 && y > 0) v = Math.min(v, out[p - w + 1] + D);
      out[p] = v;
    }
  for (let y = h - 1; y >= 0; y--)
    for (let x = w - 1; x >= 0; x--) {
      const p = y * w + x;
      let v = out[p];
      if (x < w - 1) v = Math.min(v, out[p + 1] + 1);
      if (y < h - 1) v = Math.min(v, out[p + w] + 1);
      if (x < w - 1 && y < h - 1) v = Math.min(v, out[p + w + 1] + D);
      if (x > 0 && y < h - 1) v = Math.min(v, out[p + w - 1] + D);
      out[p] = v;
    }
  return out;
}
