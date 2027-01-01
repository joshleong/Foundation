/**
 * What a card shows, read once from its own page as a list of marks in the card's px: boxes (a cell's face and its
 * lines) and runs of words, or the words alone. The page stays the one description of a card: nothing here knows what
 * a table or a note is.
 */

export interface InkBox {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string | null;
  /** the lines on its edges: [x, y, w, h, colour] */
  lines: Array<[number, number, number, number, string]>;
}
export interface InkRun {
  text: string;
  /** its left edge, and the middle of its line: a stroke is centred there whatever the letters are */
  x: number;
  mid: number;
  w: number;
  size: number;
  font: string;
  color: string;
  spacing: string;
  /** each word as [from, to], in px from the run's left */
  readonly words: Array<[number, number]>;
}
/** a run whose words are measured when they are first drawn apart: most cards never are */
class Run implements InkRun {
  private spans: Array<[number, number]> | null = null;
  constructor(readonly text: string, readonly x: number, readonly mid: number, readonly w: number, readonly size: number, readonly font: string, readonly color: string, readonly spacing: string) {}
  get words() {
    return (this.spans ??= wordSpans(this.text, this.w, measurer(this.font, this.spacing)));
  }
}
/** a picture, drawn as the page fits it */
export interface InkPicture {
  img: HTMLImageElement;
  x: number;
  y: number;
  w: number;
  h: number;
  cover: boolean;
}
export interface InkMarks {
  w: number;
  h: number;
  radius: string;
  /** how far its letters reach past its edges, where it lets them */
  bleed: number;
  boxes: InkBox[];
  pictures: InkPicture[];
  runs: InkRun[];
}

const CLEAR = /^(transparent|rgba\(0, 0, 0, 0\)|.*\/ 0\))$/;
const shown = (c: string) => (CLEAR.test(c) ? null : c);

/** where each word stands in a run `w` wide: its share of the run's letters as they are measured */
export function wordSpans(text: string, w: number, measure: (s: string) => number): Array<[number, number]> {
  const whole = measure(text) || 1;
  const k = w / whole;
  const out: Array<[number, number]> = [];
  for (const m of text.matchAll(/\S+/g)) {
    const from = measure(text.slice(0, m.index)) * k;
    out.push([from, Math.min(w, from + measure(m[0]) * k)]);
  }
  return out;
}

/** the letters that fit in `w`, with the dots a cell ends in when it holds more */
export function fitText(text: string, w: number, measure: (s: string) => number): string {
  if (measure(text) <= w + 0.5) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const at = (lo + hi + 1) >> 1;
    if (measure(`${text.slice(0, at)}…`) <= w) lo = at;
    else hi = at - 1;
  }
  return lo ? `${text.slice(0, lo).trimEnd()}…` : "";
}

/** [from, to) cut wherever the letters step down to another line */
export function splitWhere(from: number, to: number, top: (i: number) => number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let start = from;
  let was = top(from);
  for (let i = from + 1; i < to; i++) {
    const now = top(i);
    if (now > was + 1e-3) {
      out.push([start, i]);
      start = i;
    }
    was = now;
  }
  out.push([start, to]);
  return out;
}

type LetterBox = Pick<DOMRect, "left" | "top" | "right" | "width" | "height">;

/**
 * The lines words stand on: each its letters [from, to) and its box. `rects` is a range's own answer (getClientRects).
 * WebKit in the Mac app gives a range that starts a wrapped line of `pre-wrap` text, as a note's is, an empty box at
 * the end of the line above as well: a box with no width holds no letters. Two tops within `near` are one line.
 */
export function linesOf(raw: string, rects: (from: number, to: number) => Iterable<LetterBox>, near: number) {
  const boxes = (from: number, to: number) => [...rects(from, to)].filter((r) => r.width > 0);
  const lines: Array<{ from: number; to: number; left: number; top: number; right: number; height: number }> = [];
  for (const m of raw.matchAll(/\S+/g)) {
    const end = m.index + m[0].length;
    const word = boxes(m.index, end);
    // half of a pair has no width of its own: it stands where the letter before it does
    let was = word[0]?.top ?? 0;
    const top = (i: number) => (was = boxes(i, i + 1)[0]?.top ?? was);
    // a word broken over two lines ("roll-up", a long address) is a piece on each
    const pieces = word.length < 2 ? [[m.index, end]] : splitWhere(m.index, end, top);
    for (const [from, to] of pieces) {
      const on = boxes(from, to);
      if (!on.length) continue;
      const right = Math.max(...on.map((b) => b.right));
      const line = lines.at(-1);
      if (line && Math.abs(on[0].top - line.top) < near) Object.assign(line, { to, right });
      else lines.push({ from, to, left: Math.min(...on.map((b) => b.left)), top: on[0].top, right, height: on[0].height });
    }
  }
  return lines;
}

let pen: CanvasRenderingContext2D | null = null;
function measurer(font: string, spacing: string) {
  pen ??= document.createElement("canvas").getContext("2d")!;
  pen.font = font;
  if ("letterSpacing" in pen) pen.letterSpacing = spacing;
  return (s: string) => pen!.measureText(s).width;
}

interface Style {
  fill: string | null;
  /** a bar over the fill, from its left edge: how far across (0..1), and its colour (a table's data bar) */
  bar: { at: number; fill: string } | null;
  edges: Array<["t" | "r" | "b" | "l", number, string]>;
  size: number;
  font: string;
  color: string;
  spacing: string;
  hidden: boolean;
  clips: boolean;
  /** it stays put while what is under it scrolls by */
  covers: boolean;
  /** its words stand in the middle of its height (a cell) */
  middle: boolean;
}
/** a background that is one colour up to a place and nothing after it, as the browser says it */
export function barOf(image: string): Style["bar"] {
  const m = /^linear-gradient\(to right, (.+?) ([\d.]+)%, (?:transparent|rgba\(0, 0, 0, 0\)) \2%\)$/.exec(image);
  return m && Number(m[2]) > 0 ? { at: Number(m[2]) / 100, fill: m[1] } : null;
}
function styleOf(el: Element): Style {
  const s = getComputedStyle(el);
  const edges: Style["edges"] = [];
  for (const [k, side] of [["t", "Top"], ["r", "Right"], ["b", "Bottom"], ["l", "Left"]] as const) {
    const w = parseFloat(s[`border${side}Width`]);
    const c = shown(s[`border${side}Color`]);
    if (w > 0 && c && s[`border${side}Style`] !== "none") edges.push([k, w, c]);
  }
  return {
    fill: shown(s.backgroundColor),
    bar: barOf(s.backgroundImage),
    edges,
    size: parseFloat(s.fontSize),
    font: `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`,
    color: s.color,
    spacing: s.letterSpacing === "normal" ? "0px" : s.letterSpacing,
    // clipped to nothing is how words for a screen reader alone are kept (.f-sr-only): a table so kept has its full size
    hidden: s.display === "none" || s.visibility === "hidden" || Number(s.opacity) < 0.05 || /^inset\((50|100)%/.test(s.clipPath),
    clips: s.overflowX !== "visible",
    covers: s.position === "sticky" && !CLEAR.test(s.backgroundColor),
    middle: s.display.endsWith("flex") && s.alignItems === "center" && !s.flexDirection.startsWith("column"),
  };
}

/** what is left of a box inside another: a clipped word in a list that scrolls is cut by both */
export function within(a: DOMRect, b: DOMRect): DOMRect {
  const x = Math.max(a.left, b.left);
  const y = Math.max(a.top, b.top);
  return new DOMRect(x, y, Math.max(0, Math.min(a.right, b.right) - x), Math.max(0, Math.min(a.bottom, b.bottom) - y));
}

/** it stands straight: turned (a card settling in, a note askew on its pile) its box on the screen has another shape, and
 *  every cell in it is read a little higher or lower than the one before */
export function upright(w: number, h: number, box: { width: number; height: number }): boolean {
  // (under a pixel from one side to the other: an element's own size is told to the whole px, so never quite none)
  return Math.abs(box.width * h - box.height * w) <= 0.75 * Math.max(w, h);
}

/** how far from the middle of its line a letter can reach, in ems */
const REACH = 0.8;

/** things that move or draw by themselves: the page keeps drawing a card that holds one */
export const LIVE = "video, canvas, iframe, object, embed";

/** where the page draws the words itself: a field, whose words are not in the page, a drawing's turned labels, and
 *  something that asks a question at the size of the screen, not of its card (`data-ink-kept`, BrowserDownloads.tsx).
 *  What a card puts away when it is drawn small (`data-far-rest`) is the page's too: it may still be fading when it is read */
export const KEPT = "[data-ink-kept], [data-far-rest], input, textarea, select, svg [transform] text, svg text[transform]";

/** reads `root` (at any zoom) into marks in its own px: all it shows, or its `words` alone. Null while it has no size */
export function readMarks(root: HTMLElement, words = false): InkMarks | null {
  const box = root.getBoundingClientRect();
  if (!root.offsetWidth || !box.width) return null;
  const k = root.offsetWidth / box.width;
  const boxes: InkBox[] = [];
  const pictures: InkPicture[] = [];
  let runs: InkRun[] = [];
  // most of a table's cells share a look: a style is asked for once a look, not once a cell
  const looks = new Map<string, Style>();
  const lookOf = (el: Element, up: string): [Style, string] => {
    let key = `${up}>${el.tagName}.${el.getAttribute("class") ?? ""}`;
    for (const a of el.attributes) if (a.name.startsWith("data-") && a.name !== "data-cell-drop") key += `|${a.name}=${a.value}`;
    // (a cell's own style says where it is, which is no look, unless it sets a length, a depth or a size of its own)
    const own = el.getAttribute("style");
    if (own && (!el.classList.contains("cell") || own.includes("--"))) key += `|${own}`;
    let s = looks.get(key);
    if (!s) looks.set(key, (s = styleOf(el)));
    return [s, key];
  };
  const range = document.createRange();
  const covers: Array<{ x: number; y: number; w: number; h: number; from: number; to: number }> = [];
  const visit = (el: Element, up: string, clip: DOMRect, mid: number | null) => {
    const [s, key] = lookOf(el, up);
    // (the root is see-through while its marks are drawn in its place)
    if (s.hidden && el !== root) return;
    if (el instanceof SVGElement) return words ? readDrawing(el, clip) : undefined;
    if (words && el.matches(KEPT)) return;
    const r = el.getBoundingClientRect();
    const x = (r.left - box.left) * k;
    const y = (r.top - box.top) * k;
    const w = r.width * k;
    const h = r.height * k;
    if (!words && el !== root && (s.fill || s.edges.length) && w > 0 && h > 0) {
      const lines: InkBox["lines"] = s.edges.map(([side, t, c]) =>
        side === "t" ? [x, y, w, t, c] : side === "b" ? [x, y + h - t, w, t, c] : side === "l" ? [x, y, t, h, c] : [x + w - t, y, t, h, c]);
      if (s.bar) boxes.push({ x, y, w, h, fill: s.fill, lines: [] }, { x, y, w: w * s.bar.at, h, fill: s.bar.fill, lines });
      else boxes.push({ x, y, w, h, fill: s.fill, lines });
    }
    if (el instanceof HTMLImageElement) {
      if (!words && el.complete && el.naturalWidth && w > 0) pictures.push({ img: el, x, y, w, h, cover: getComputedStyle(el).objectFit !== "contain" });
      return;
    }
    const from = runs.length;
    const inner = s.clips ? within(clip, r) : clip;
    if (s.middle) {
      const b = s.edges.find((e) => e[0] === "b")?.[1] ?? 0;
      const t = s.edges.find((e) => e[0] === "t")?.[1] ?? 0;
      mid = y + (h + t - b) / 2;
    }
    for (const node of el.childNodes) {
      if (node instanceof Element) visit(node, key, inner, mid);
      else if (node.nodeType === Node.TEXT_NODE && node.nodeValue?.trim()) readText(node as Text, s, inner, mid);
    }
    if (words && s.covers) covers.push({ y, h, x, w, from, to: runs.length });
  };
  // the labels of a drawing: each line is set by itself, in the drawing's own units
  const readDrawing = (el: SVGElement, clip: DOMRect) => {
    for (const t of el.querySelectorAll<SVGTextElement>("text")) {
      if (t.matches(KEPT)) continue;
      const s = styleOf(t);
      if (s.hidden) continue;
      const size = s.size * (t.getScreenCTM()?.a ?? 1 / k) * k;
      const font = s.font.replace(/[\d.]+px/, `${size}px`);
      const lines = t.children.length ? t.children : [t];
      for (const line of lines) {
        const r = line.getBoundingClientRect();
        const text = line.textContent?.replace(/\s+/g, " ").trim();
        if (!text || !r.width || r.right <= clip.left || r.left >= clip.right || r.bottom <= clip.top || r.top >= clip.bottom) continue;
        const w = r.width * k;
        runs.push(new Run(text, (r.left - box.left) * k, ((r.top + r.bottom) / 2 - box.top) * k, w, size, font, s.color, s.spacing));
      }
    }
  };
  const readText = (node: Text, s: Style, clip: DOMRect, mid: number | null) => {
    const measure = measurer(s.font, s.spacing);
    const add = (text: string, r: DOMRect, middle: number | null) => {
      const right = Math.min(r.right, clip.right);
      if (right <= r.left || r.bottom <= clip.top || r.top >= clip.bottom) return;
      const w = (right - r.left) * k;
      const said = r.right > clip.right + 0.5 / k ? fitText(text, w, measure) : text;
      if (!said) return;
      runs.push(new Run(said, (r.left - box.left) * k, middle ?? ((r.top + r.bottom) / 2 - box.top) * k, w, s.size, s.font, s.color, s.spacing));
    };
    range.selectNodeContents(node);
    const whole = [...range.getClientRects()].filter((r) => r.width > 0);
    const raw = node.nodeValue!;
    if (whole.length === 1) return add(raw.replace(/\s+/g, " ").trim(), whole[0], mid);
    // words on several lines: each line is a run of the words that stand on it
    const rects = (from: number, to: number) => {
      range.setStart(node, from);
      range.setEnd(node, to);
      return range.getClientRects();
    };
    for (const l of linesOf(raw, rects, (s.size * 0.4) / k)) add(raw.slice(l.from, l.to).replace(/\s+/g, " "), new DOMRect(l.left, l.top, l.right - l.left, l.height), null);
  };
  visit(root, "", box, null);
  // words drawn over the page would show through a head that stays while its rows scroll under it
  if (covers.length) runs = runs.filter((r, i) => !covers.some((c) => (i < c.from || i >= c.to) && r.mid > c.y && r.mid < c.y + c.h && r.x < c.x + c.w && r.x + r.w > c.x));
  const own = getComputedStyle(root);
  const [w, h] = [root.offsetWidth, root.offsetHeight];
  const bleed = own.overflowX !== "visible" ? 0 : Math.ceil(runs.reduce((m, r) => Math.max(m, r.size * REACH - r.mid, r.mid + r.size * REACH - h), 0));
  return { w, h, radius: own.borderRadius, bleed, boxes, pictures, runs };
}
