/**
 * A paint layer's pixels, made from its strokes (protocol paint.ts): as a picture for the card, a replay and a file, and
 * as a canvas that can be painted on while the editor has it in hand.
 */
import { useEffect, useReducer, useRef } from "react";
import { PAINT_STROKE_CHARS, packStroke, type PaintPoint, type PaintStroke, type VectorBox, type VectorNode, type VectorPaint } from "@foundation/protocol";
import { fetchFile } from "../../lib/api";
import { canvas, Hand, layStrokes, pixels, settle, thinned } from "./brush";

type Ctx = CanvasRenderingContext2D;
type Fill = Extract<VectorPaint, { kind: "image" }>;

// ---------- the picture a layer starts from ----------

const pictures = new Map<string, Promise<ImageBitmap>>();
export function bitmapOf(src: string): Promise<ImageBitmap> {
  let p = pictures.get(src);
  if (!p) {
    p = fetchFile(src).then(async (r) => {
      if (!r.ok) throw new Error(`the picture couldn't be read (${r.status})`);
      return createImageBitmap(await r.blob());
    });
    p.catch(() => pictures.delete(src));
    if (pictures.size > 12) pictures.delete(pictures.keys().next().value!);
    pictures.set(src, p);
  }
  return p;
}
/** a picture laid to fill a canvas the way a fill says */
export function layPicture(g: Ctx, pic: { width: number; height: number } & CanvasImageSource, fill: Pick<Fill, "fit" | "m" | "a">) {
  const { width: w, height: h } = g.canvas;
  g.save();
  g.globalAlpha = fill.a ?? 1;
  g.imageSmoothingQuality = "high";
  if (fill.fit === "crop" && fill.m) {
    g.scale(w, h);
    g.transform(...fill.m);
    g.drawImage(pic, 0, 0, 1, 1);
  } else {
    const k = (fill.fit === "contain" ? Math.min : Math.max)(w / pic.width, h / pic.height);
    g.drawImage(pic, (w - pic.width * k) / 2, (h - pic.height * k) / 2, pic.width * k, pic.height * k);
  }
  g.restore();
}
const fillOf = (n: VectorNode) => n.fills?.find((f): f is Fill => f.kind === "image");
/** a layer's pixels from nothing */
export async function paintCanvas(n: VectorNode, strokes: readonly VectorNode[]): Promise<HTMLCanvasElement> {
  const [c, g] = canvas(n.paint!.w, n.paint!.h);
  const fill = fillOf(n);
  if (fill) layPicture(g, await bitmapOf(fill.src), fill);
  if (strokes.length) layStrokes(g, strokes, canvas(c.width, c.height)[1]);
  return c;
}
export const asPng = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("the paint didn't come out as a picture"))), "image/png"));

// ---------- as a picture ----------

/** how coarse the map of where a layer has paint is */
const MAP = 256;
interface Shown {
  url?: string;
  /** how much paint is where, `w` by `h`, to tell a press on it from one beside it */
  map?: { w: number; h: number; a: Uint8ClampedArray };
  told: Set<() => void>;
  failed?: true;
}
const shown = new Map<string, Shown>();
const keyOf = (n: VectorNode, strokes: readonly VectorNode[]) => JSON.stringify([n.id, n.paint, fillOf(n) ?? 0, strokes.map((s) => s.id + s.ink!.pts.length)]);

function make(key: string, n: VectorNode, strokes: readonly VectorNode[]): Shown {
  let s = shown.get(key);
  if (s) return s;
  s = { told: new Set() };
  shown.set(key, s);
  for (const [k, old] of shown) {
    if (shown.size <= 48) break;
    // only what nobody is showing goes
    if (old.told.size || k === key) continue;
    if (old.url) URL.revokeObjectURL(old.url);
    shown.delete(k);
  }
  const mine = s;
  void paintCanvas(n, strokes)
    .then(async (c) => {
      const k = Math.min(1, MAP / Math.max(c.width, c.height));
      const [, g] = canvas(Math.max(1, Math.round(c.width * k)), Math.max(1, Math.round(c.height * k)));
      g.drawImage(c, 0, 0, g.canvas.width, g.canvas.height);
      const { width: w, height: h, data } = g.getImageData(0, 0, g.canvas.width, g.canvas.height);
      const a = new Uint8ClampedArray(w * h);
      for (let i = 0; i < a.length; i++) a[i] = data[i * 4 + 3]!;
      mine.map = { w, h, a };
      mine.url = URL.createObjectURL(await asPng(c));
    })
    .catch(() => void (mine.failed = true))
    .finally(() => [...mine.told].forEach((f) => f()));
  return s;
}
/** a layer's address as a picture, the one before it until it is made; undefined until there is one. `wait` ms pass first, for a layer a hand is still on */
export function usePaintPicture(n: VectorNode, strokes: readonly VectorNode[], on: boolean, wait = 0): string | undefined {
  const [, again] = useReducer((x: number) => x + 1, 0);
  const key = on ? keyOf(n, strokes) : "";
  const last = useRef<{ key: string; url: string } | null>(null);
  useEffect(() => {
    if (!on) return;
    let mine: Shown | undefined;
    const ask = () => {
      mine = make(key, n, strokes);
      mine.told.add(again);
      if (mine.url || mine.failed) again();
    };
    const t = wait && !shown.has(key) ? setTimeout(ask, wait) : void ask();
    return () => {
      clearTimeout(t);
      mine?.told.delete(again);
    };
  }, [key, on, wait]); // eslint-disable-line react-hooks/exhaustive-deps
  const url = shown.get(key)?.url;
  if (url) last.current = { key, url };
  // one let go of since is an address to nothing
  else if (last.current && shown.get(last.current.key)?.url !== last.current.url) last.current = null;
  return url ?? last.current?.url;
}
export const paintReady = (n: VectorNode, strokes: readonly VectorNode[]) => !!shown.get(keyOf(n, strokes))?.url;
/** is there paint at a place of a layer's box (0..1 each way) */
export function paintAt(n: VectorNode, strokes: readonly VectorNode[], x: number, y: number): boolean {
  const m = shown.get(keyOf(n, strokes))?.map;
  if (!m || x < 0 || y < 0 || x >= 1 || y >= 1) return false;
  return m.a[Math.floor(y * m.h) * m.w + Math.floor(x * m.w)]! > 24;
}

// ---------- in hand ----------

/** how many strokes are drawn afresh when one is taken back; the ones before them are kept as they are */
const LOOSE = 16;

/** a layer being painted on: what is seen is `canvas`, the kept strokes under the one in hand */
export class LiveLayer {
  readonly canvas: HTMLCanvasElement;
  private readonly seen: Ctx;
  private readonly kept: Ctx;
  private readonly deep: Ctx;
  private readonly spare: Ctx;
  private readonly marks: Ctx;
  private laid: VectorNode[] = [];
  private deepLaid = 0;
  private from: string | null = null;
  private hand: { hand: Hand; ink: Omit<PaintStroke, "pts">; points: PaintPoint[] } | null = null;
  private frame = 0;
  private turn = 0;
  constructor(readonly id: string, readonly w: number, readonly h: number) {
    [this.canvas, this.seen] = canvas(w, h);
    [this.kept, this.deep, this.spare, this.marks] = [1, 2, 3, 4].map(() => canvas(w, h)[1]) as [Ctx, Ctx, Ctx, Ctx];
  }
  /** make it what the board says it is */
  async set(n: VectorNode, strokes: readonly VectorNode[]) {
    const fill = fillOf(n);
    const from = JSON.stringify(fill ?? 0);
    const turn = ++this.turn;
    if (from !== this.from) {
      const pic = fill && (await bitmapOf(fill.src).catch(() => null));
      if (turn !== this.turn) return;
      this.from = from;
      this.deep.clearRect(0, 0, this.w, this.h);
      if (pic) layPicture(this.deep, pic, fill!);
      this.deepLaid = 0;
      this.laid = [];
      copy(this.kept, this.deep);
    }
    const same = strokes.findIndex((s, i) => this.laid[i] !== s);
    const shared = same < 0 ? strokes.length : same;
    if (shared < this.laid.length) {
      // one was taken back, or someone else's came in under ours
      if (shared < this.deepLaid) {
        const pic = fill && (await bitmapOf(fill.src).catch(() => null));
        if (turn !== this.turn) return;
        this.deep.clearRect(0, 0, this.w, this.h);
        if (pic) layPicture(this.deep, pic, fill!);
        this.deepLaid = Math.max(0, shared - LOOSE);
        layStrokes(this.deep, strokes.slice(0, this.deepLaid), this.spare);
      }
      copy(this.kept, this.deep);
      layStrokes(this.kept, strokes.slice(this.deepLaid), this.spare);
    } else layStrokes(this.kept, strokes.slice(shared), this.spare);
    this.laid = [...strokes];
    if (this.laid.length - this.deepLaid > LOOSE * 2) {
      layStrokes(this.deep, this.laid.slice(this.deepLaid, this.laid.length - LOOSE), this.spare);
      this.deepLaid = this.laid.length - LOOSE;
    }
    this.show({ x: 0, y: 0, w: this.w, h: this.h });
  }
  begin(ink: Omit<PaintStroke, "pts">, id: string) {
    this.marks.clearRect(0, 0, this.w, this.h);
    this.hand = { hand: new Hand(this.marks, ink, id), ink, points: [] };
  }
  move(points: readonly PaintPoint[]) {
    const h = this.hand;
    if (!h) return;
    for (const p of points) {
      const last = h.points[h.points.length - 1];
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.75) continue;
      h.points.push(p);
      h.hand.add(p);
    }
    this.frame ||= requestAnimationFrame(() => this.draw());
  }
  /** the stroke as it is kept, or null for none; it stays in sight until the board has it */
  end(keep: boolean): PaintStroke | null {
    const h = this.hand;
    if (!h) return null;
    cancelAnimationFrame(this.frame);
    h.hand.end();
    this.draw();
    this.hand = null;
    if (!keep || !h.points.length) return this.show({ x: 0, y: 0, w: this.w, h: this.h }), null;
    let off = 0.3;
    let pts = packStroke(thinned(h.points, off));
    while (pts.length > PAINT_STROKE_CHARS && off < 64) pts = packStroke(thinned(h.points, (off *= 2), 1e6));
    return { ...h.ink, pts };
  }
  private draw() {
    this.frame = 0;
    const fresh = this.hand?.hand.take();
    if (fresh) this.show(fresh);
  }
  private show(where: VectorBox) {
    const b = pixels(where, this.canvas);
    if (!b) return;
    this.seen.clearRect(b.x, b.y, b.w, b.h);
    this.seen.drawImage(this.kept.canvas, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
    if (this.hand) settle(this.seen, this.marks.canvas, b, this.hand.ink);
  }
  /** its memory given back at once: five canvases are a lot to wait for */
  drop() {
    this.turn++;
    cancelAnimationFrame(this.frame);
    for (const g of [this.kept, this.deep, this.spare, this.marks]) g.canvas.width = g.canvas.height = 0;
  }
}
const copy = (to: Ctx, from: Ctx) => {
  to.clearRect(0, 0, to.canvas.width, to.canvas.height);
  to.drawImage(from.canvas, 0, 0);
};
