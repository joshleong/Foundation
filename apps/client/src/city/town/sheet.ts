/**
 * A town on the grid, as a map is on its screen: one canvas over the part that is seen and a margin round it, put
 * together from the tiles there are (tiles.ts, shot.ts). While the view moves the browser only scales it; it is put
 * together again, in the same frame, before its edge would show or when it has grown too coarse. So nothing is ever
 * wiped to be drawn again: what is there stays until something better takes its place, and that fades in.
 */
import { onCamera } from "../../state/camera";
import { cellsIn, covers, levelFor, partOf, piecesFor, wider, type Cell, type Cut, type Part, type Piece } from "./tiles";
import { drawsSlowly, pokeShots, restingFor, tileOf, type Light, type Tile, type Want } from "./shot";

/** the margin round what is seen, as a part of the screen */
const MARGIN = 0.3;
/** what is drawn on: a town, or a way between two (ways.tsx) */
export interface Sheeted {
  id: string;
  cut: Cut;
  /** the most pixels one is put together at */
  most?: number;
  /** what is done to it once it is laid (`x0`, `y0`, `w`, `h`: where the whole of it would lie on the canvas) */
  after?: (ctx: CanvasRenderingContext2D, whole: { x0: number; y0: number; w: number; h: number }) => void;
  /** is there anything in that part of it */
  holds?: (p: Part) => boolean;
}
const FADE_MS = 260;
const REST_MS = 90;
const WHOLE: Cell = { z: 0, x: 0, y: 0 };

export interface Window {
  part: Part;
  /** its pixels a metre, and its size in pixels */
  k: number;
  w: number;
  h: number;
}
/** what the view shows of a town now */
interface Shown {
  part: Part;
  /** screen pixels a metre */
  k: number;
  rect: DOMRect;
  dpr: number;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

// one listener for them all: every town is measured, and then every town is drawn
const sheets = new Set<Sheet>();
let watching = false;
let settle = 0;
function look() {
  const all = [...sheets].map((s) => [s, s.measure()] as const);
  for (const [s, v] of all) s.follow(v);
}
function watch() {
  if (watching) return;
  watching = true;
  const later = () => {
    window.clearTimeout(settle);
    settle = window.setTimeout(() => {
      look();
      pokeShots();
    }, REST_MS + 10);
  };
  onCamera(() => {
    look();
    later();
  });
  window.addEventListener("resize", later);
  // a section that is fitted, a card that is moved: no camera says so
  window.setInterval(() => sheets.size && restingFor() > REST_MS && look(), 400);
}

export class Sheet {
  window: Window | null = null;
  /** the light it is in, and the one it is to be in */
  shown: Light | null = null;
  private light: Light = "day";
  private sig = "";
  private view: Shown | null = null;
  private fading = 0;
  private letGo = 0;
  private near = "";
  constructor(
    readonly of: Sheeted,
    /** the picture's own box on its card */
    private box: HTMLElement,
    private canvas: Record<Light, HTMLCanvasElement>,
    /** it lies over another part of the town now, or is of another size */
    private onWindow: () => void,
  ) {
    watch();
    sheets.add(this);
  }
  close() {
    sheets.delete(this);
    cancelAnimationFrame(this.fading);
    window.clearTimeout(this.letGo);
  }
  private deepest() {
    const { base, deepest } = this.of.cut;
    return drawsSlowly() ? Math.min(deepest, Math.round(Math.log2(20 / base))) : deepest;
  }
  private get most() {
    return this.of.most ?? 12_000_000;
  }
  set(light: Light, sig: string) {
    this.light = light;
    this.sig = sig;
    this.follow(this.measure(), true);
  }
  /** something new has been drawn for it */
  fresh() {
    this.follow(this.measure(), true);
  }

  measure(): Shown | null {
    const rect = this.box.getBoundingClientRect();
    if (!rect.width || rect.right <= 0 || rect.bottom <= 0 || rect.left >= innerWidth || rect.top >= innerHeight) return null;
    const dpr = Math.min(window.devicePixelRatio, 2.5);
    return { rect, dpr, k: (rect.width * dpr) / this.of.cut.frame.w, part: { x0: clamp01(-rect.left / rect.width), y0: clamp01(-rect.top / rect.height), x1: clamp01((innerWidth - rect.left) / rect.width), y1: clamp01((innerHeight - rect.top) / rect.height) } };
  }
  follow(v: Shown | null, dirty = false) {
    // one that comes into view asks for what it lacks: a page is scrolled, and no camera says so
    const came = v && !this.view;
    this.view = v;
    if (came) pokeShots();
    if (!v) return;
    this.mark(v);
    const was = this.window;
    const still = restingFor() > REST_MS;
    const most = this.of.cut.base * 2 ** this.deepest();
    const grown = was ? Math.min(v.k, most) / was.k : 0;
    const swap = !this.lit();
    if (was && !dirty && !swap && covers(was.part, v.part, 1e-4) && (still ? Math.abs(grown - 1) < 0.01 || (grown > 1 && was.w * was.h > this.most * 0.9) : grown < 1.7 && grown > 0.42)) return;
    this.draw(this.fit(v, most));
  }
  /** how much of its detail the view can bear: names and people come with nearness */
  private mark(v: Shown) {
    const px = v.k / v.dpr;
    const near = px < 2.6 ? "0" : px < 5 ? "1" : px < 11 ? "2" : "3";
    if (near !== this.near) this.box.dataset.near = this.near = near;
    // names keep their size on the screen, as a map's do
    // the names of projects are read from farther off than those of people
    if (px >= 2.6 || (px >= 0.8 && this.box.dataset.of === "sessions")) this.box.style.setProperty("--unzoom", (this.box.clientWidth / v.rect.width).toFixed(3));
  }
  /** the window for a view: what is seen and a margin, its pixels lying on the screen's */
  private fit(v: Shown, most: number): Window {
    const { rect, dpr, part } = v;
    const [mx, my] = [(MARGIN * innerWidth) / rect.width, (MARGIN * innerHeight) / rect.height];
    const want: Part = { x0: clamp01(part.x0 - mx), y0: clamp01(part.y0 - my), x1: clamp01(part.x1 + mx), y1: clamp01(part.y1 + my) };
    const { w: fw, h: fh } = this.of.cut.frame;
    const area = (want.x1 - want.x0) * (want.y1 - want.y0) * fw * fh;
    const k = Math.min(v.k, most, Math.sqrt(this.most / area));
    const [W, H] = [fw * k, fh * k];
    const [ox, oy] = k === v.k ? [((rect.left * dpr) % 1) + 1, ((rect.top * dpr) % 1) + 1] : [0, 0];
    const [x0, y0] = [Math.floor(want.x0 * W + ox) - ox, Math.floor(want.y0 * H + oy) - oy];
    const [w, h] = [Math.ceil(want.x1 * W - x0), Math.ceil(want.y1 * H - y0)];
    return { k, w, h, part: { x0: x0 / W, y0: y0 / H, x1: (x0 + w) / W, y1: (y0 + h) / H } };
  }

  private tile(light: Light, c: Cell): Tile | undefined {
    const t = tileOf(this.of.id, light, c);
    return t && (t.sig === this.sig || c.z === 0) ? t : undefined;
  }
  /** it is in the light it is to be in */
  private lit() {
    return this.shown === this.light || !tileOf(this.of.id, this.light, WHOLE);
  }
  private draw(win: Window) {
    if (!this.lit()) this.turn(this.light);
    if (!this.shown) return;
    const c = this.canvas[this.shown];
    const same = this.window && c.width === win.w && c.height === win.h && this.window.part.x0 === win.part.x0 && this.window.part.y0 === win.part.y0;
    if (c.width !== win.w || c.height !== win.h) {
      c.width = win.w;
      c.height = win.h;
    }
    this.window = win;
    const more = this.paint(c.getContext("2d")!, win, this.shown);
    const { part: p } = win;
    Object.assign(c.style, { left: `${p.x0 * 100}%`, top: `${p.y0 * 100}%`, width: `${(p.x1 - p.x0) * 100}%`, height: `${(p.y1 - p.y0) * 100}%` });
    c.dataset.baked = String(levelFor(win.k, this.of.cut.base, this.deepest()));
    if (!same) this.onWindow();
    cancelAnimationFrame(this.fading);
    if (more) this.fading = requestAnimationFrame(() => this.window && this.draw(this.window));
  }
  /** the tiles, laid side by side; true while one of them is still coming in */
  private paint(ctx: CanvasRenderingContext2D, win: Window, light: Light): boolean {
    const { part: p, w, h } = win;
    const [sx, sy] = [w / (p.x1 - p.x0), h / (p.y1 - p.y0)];
    const now = performance.now();
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    // side by side and one over another, what is laid here adds up: no seam, and no dip halfway through a fade
    ctx.globalCompositeOperation = "lighter";
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    const has = (c: Cell) => this.tile(light, c);
    const lay = ({ tile, of, at }: Piece<Tile>, alpha: number) => {
      const o = partOf(of);
      const { width: tw, height: th } = tile.picture;
      if (!tw) return;
      const [x0, y0, x1, y1] = [Math.round((at.x0 - p.x0) * sx), Math.round((at.y0 - p.y0) * sy), Math.round((at.x1 - p.x0) * sx), Math.round((at.y1 - p.y0) * sy)];
      if (x1 <= 0 || y1 <= 0 || x0 >= w || y0 >= h) return;
      const [ow, oh] = [o.x1 - o.x0, o.y1 - o.y0];
      ctx.globalAlpha = alpha;
      ctx.drawImage(tile.picture, ((at.x0 - o.x0) / ow) * tw, ((at.y0 - o.y0) / oh) * th, ((at.x1 - at.x0) / ow) * tw, ((at.y1 - at.y0) / oh) * th, x0, y0, x1 - x0, y1 - y0);
    };
    let more = false;
    for (const c of cellsIn(p, levelFor(win.k, this.of.cut.base, this.deepest()))) {
      const got = piecesFor(c, has, this.deepest());
      const own = got.length === 1 && got[0].of.z === c.z ? got[0] : null;
      const t = own && !drawsSlowly() ? Math.min(1, (now - own.tile.born) / FADE_MS) : 1;
      if (t < 1) {
        more = true;
        for (const g of wider(c, has)) lay(g, 1 - t);
      }
      for (const g of got) lay(g, t);
    }
    ctx.globalAlpha = 1;
    this.of.after?.(ctx, { x0: -p.x0 * sx, y0: -p.y0 * sy, w: sx, h: sy });
    return more;
  }
  /** into the other light: the two pictures change over, and the one left is let go */
  private turn(to: Light) {
    const from = this.shown;
    this.shown = to;
    this.box.dataset.shown = to;
    window.clearTimeout(this.letGo);
    if (!from) return;
    this.letGo = window.setTimeout(() => {
      const c = this.canvas[from];
      c.width = c.height = 0;
      delete c.dataset.baked;
    }, 900);
  }

  /** what is missing: the whole of it before anything, then what is looked at, then the whole of it in the other light */
  wants(): Want[] {
    const out: Want[] = [];
    const lacks = (light: Light, c: Cell) => tileOf(this.of.id, light, c)?.sig !== this.sig;
    const v = this.view;
    // without a card to draw on, what no one looks at is left
    if (!v && drawsSlowly()) return out;
    if (lacks(this.light, WHOLE)) out.push({ cell: WHOLE, light: this.light, rank: v ? 0 : 2 });
    if (v) {
      const z = levelFor(v.k, this.of.cut.base, this.deepest());
      if (z) for (const cell of cellsIn(v.part, z)) if (lacks(this.light, cell) && this.of.holds?.(partOf(cell)) !== false) out.push({ cell, light: this.light, rank: 1 });
    }
    const other: Light = this.light === "day" ? "night" : "day";
    if (!drawsSlowly() && lacks(other, WHOLE)) out.push({ cell: WHOLE, light: other, rank: 3 });
    return out.sort((a, b) => a.rank - b.rank);
  }
  seen(): number {
    const v = this.view;
    return v ? (v.part.x1 - v.part.x0) * (v.part.y1 - v.part.y0) * v.rect.width * v.rect.height : 0;
  }
}
