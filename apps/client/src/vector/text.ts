/**
 * Where a drawing's words stand (protocol VectorText): broken into lines at the box's width, each stretch with its own
 * look, the box that holds them, and where a caret goes among them. The drawing, its card, the exported file and the
 * typing (Typing.tsx) all lay words out here, so words never move because someone started to type in them.
 */
import { matrixOf, through, type VectorNode, type VectorRun, type VectorText } from "@foundation/protocol";
import { OWN_FACE } from "./fonts";

/** the drawing's font, then the app's own */
/** wearing a font, for the names in the panel and its list */
export const wearing = (font?: string) => ({ fontFamily: faceOf(font) });
export const faceOf = (font: string | undefined) => (font ? `"${font}", var(--font-sans, sans-serif)` : "var(--font-sans, sans-serif)");
/** how tall a line is for letters of a size, when the text doesn't say */
const LEADING = 1.21;
export const lineOf = (t: VectorText) => t.line ?? t.size * LEADING;

/** how a stretch of characters may differ from its text */
export type Look = Omit<VectorRun, "n">;
const LOOKS = ["font", "weight", "italic", "underline", "strike", "size", "color"] as const satisfies ReadonlyArray<keyof Look>;
/** the ones that change how wide words are */
const WIDE = ["font", "weight", "italic", "size"] as const satisfies ReadonlyArray<keyof Look>;

export interface LaidLine {
  /** its characters, and where the drawn ones end: a space the line broke at hangs, so it moves nothing */
  from: number;
  to: number;
  end: number;
  top: number;
  h: number;
  /** the baseline */
  y: number;
  runs: Array<{ chars: string; style?: Look }>;
}
export type Measure = (chars: string, t: VectorText) => number;

let ctx: CanvasRenderingContext2D | null | undefined;
let sans = "";
/** measured large and brought down, so a size on the screen never rounds a width */
const AT = 100;
const onCanvas: Measure = (chars, t) => {
  if (ctx === undefined) {
    ctx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
    // a canvas can't read a token
    sans = typeof document === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue("--font-sans");
  }
  const letter = t.letter ?? 0;
  if (!ctx) return chars.length * (t.size * 0.55 + letter);
  ctx.font = `${t.italic ? "italic " : ""}${t.weight ?? 400} ${AT}px ${t.font ? `"${t.font}", ` : ""}${sans || "sans-serif"}`;
  const spaced = "letterSpacing" in ctx;
  // spaced letters are never joined (fi, fl): the canvas has to know
  if (spaced) ctx.letterSpacing = `${(letter * AT) / t.size}px`;
  return (ctx.measureText(chars).width * t.size) / AT + (spaced ? 0 : chars.length * letter);
};

// ---------- each stretch's own look ----------

interface Stretch {
  from: number;
  to: number;
  look: Look;
}
/** the characters from `a` to `b`, by how they look */
function stretches(t: VectorText, a = 0, b = t.chars.length): Stretch[] {
  const out: Stretch[] = [];
  let at = 0;
  for (const { n, ...look } of t.runs ?? []) {
    const [from, to] = [Math.max(a, at), Math.min(b, at + n)];
    if (to > from) out.push({ from, to, look });
    at += n;
    if (at >= b) break;
  }
  if (at < b) out.push({ from: Math.max(a, at), to: b, look: {} });
  return out;
}
const same = (a: Look, b: Look) => LOOKS.every((k) => a[k] === b[k]);
/** the text with these stretches: what says nothing of its own is left out, and neighbours alike are one */
function withStretches(t: VectorText, list: ReadonlyArray<{ n: number; look: Look }>): VectorText {
  const runs: VectorRun[] = [];
  for (const { n, look } of list) {
    if (n <= 0) continue;
    const own: Look = {};
    for (const k of LOOKS) if (look[k] !== undefined && look[k] !== (t[k as keyof VectorText] ?? PLAIN[k])) Object.assign(own, { [k]: look[k] });
    const last = runs[runs.length - 1];
    if (last && same(last, own)) last.n += n;
    else runs.push({ n, ...own });
  }
  while (runs.length && same(runs[runs.length - 1]!, {})) runs.pop();
  const { runs: _was, ...rest } = t;
  return runs.length ? { ...rest, runs } : rest;
}
/** what a text that doesn't say is */
const PLAIN: Look = { weight: 400, italic: false, underline: false, strike: false };

/** how the characters from `a` to `b` look (all of them, unless a stretch is given), and in what they differ */
export function lookOf(t: VectorText, a = 0, b = t.chars.length): { look: Look; mixed: ReadonlySet<keyof Look> } {
  // a caret writes as the letter before it does
  const list = stretches(t, ...(a === b ? ([Math.max(0, a - 1), Math.max(1, a)] as const) : ([a, b] as const)));
  const full = (l: Look): Look => Object.fromEntries(LOOKS.map((k) => [k, l[k] ?? t[k as keyof VectorText] ?? PLAIN[k]]));
  const first = full(list[0]?.look ?? {});
  return { look: first, mixed: new Set(LOOKS.filter((k) => list.some((s) => full(s.look)[k] !== first[k]))) };
}

/** the characters from `a` to `b` made to look so; the whole text, when they are all of it */
export function dress(t: VectorText, a: number, b: number, look: Look, w: number, measure?: Measure): VectorText {
  const wide = WIDE.some((k) => k in look);
  if (a <= 0 && b >= t.chars.length) {
    const bare = (l: Look): Look => Object.fromEntries(Object.entries(l).filter(([k]) => !(k in look)));
    const { color: _color, ...own } = look;
    const list = stretches(t).map((s) => ({ n: s.to - s.from, look: bare(s.look) }));
    // a text's own colour is its shape's fill: all this can do is give up the stretches'
    return tidy(withStretches({ ...t, ...own, ...(look.size && t.line ? { line: (t.line * look.size) / t.size } : {}), ...(wide ? { breaks: undefined } : {}) }, list));
  }
  const cut = [...stretches(t, 0, a), ...stretches(t, a, b).map((s) => ({ ...s, look: { ...s.look, ...look } })), ...stretches(t, b)];
  const next = withStretches(t, cut.map((s) => ({ n: s.to - s.from, look: s.look })));
  return wide && t.breaks ? breakAgain(next, t.breaks, a, b, w, measure) : next;
}

/** the fonts a text names, its own first; undefined, the app's own */
export const fontsOf = (t: VectorText): Array<string | undefined> => [...new Set([t.font, ...stretches(t).map((s) => s.look.font ?? t.font)])];
/** one font in place of another, wherever the text wears it */
export const refont = (t: VectorText, from: string | undefined, to: string | undefined): VectorText => {
  const as = (f: string | undefined) => (f === from ? to : f);
  const font = as(t.font);
  // a stretch in the app's own face, in a text that has another, says so by name
  return tidy(withStretches({ ...t, font, breaks: undefined }, stretches(t).map((s) => ({ n: s.to - s.from, look: { ...s.look, font: as(s.look.font ?? t.font) ?? (font && OWN_FACE) } }))));
};

// ---------- typing ----------

/** the paragraphs from `a` to `b` broken anew at the width; the others keep the breaks they came with */
function breakAgain(t: VectorText, kept: readonly number[], a: number, b: number, w: number, measure?: Measure): VectorText {
  const start = a > 0 ? t.chars.lastIndexOf("\n", a - 1) + 1 : 0;
  const stop = t.chars.indexOf("\n", b);
  const end = stop < 0 ? t.chars.length : stop;
  const anew = breakLines({ ...t, breaks: undefined }, w, measure).map(([from]) => from).filter((i) => i > start && i < end && t.chars[i - 1] !== "\n");
  return { ...t, breaks: [...kept.filter((i) => i <= start), ...anew, ...kept.filter((i) => i >= end)] };
}

/**
 * New words in place of the old, told apart from their two ends, so what was not touched keeps its look and its lines.
 * `caret` is where it stood after the change (which of two like letters was typed); `look` is what new letters wear,
 * unset the look of the letter before them, or of the first one they replaced. `w` is the box's width.
 */
export function retype(t: VectorText, chars: string, { caret, look, w = 0, measure }: { caret?: number; look?: Look; w?: number; measure?: Measure } = {}): VectorText {
  const was = t.chars;
  if (chars === was) return t;
  const least = Math.min(was.length, chars.length);
  const most = Math.min(least, caret === undefined ? least : chars.length - caret);
  let tail = 0;
  while (tail < most && was[was.length - 1 - tail] === chars[chars.length - 1 - tail]) tail++;
  let head = 0;
  while (head < least - tail && was[head] === chars[head]) head++;
  const gone = was.length - tail - head;
  const like = Math.max(0, gone ? head : head - 1);
  const worn = { ...stretches(t, like, like + 1)[0]?.look, ...look };
  const next = withStretches({ ...t, chars, breaks: undefined }, [
    ...stretches(t, 0, head).map((s) => ({ n: s.to - s.from, look: s.look })),
    { n: chars.length - tail - head, look: worn },
    ...stretches(t, was.length - tail).map((s) => ({ n: s.to - s.from, look: s.look })),
  ]);
  if (!t.breaks || !t.wrap) return tidy(next);
  const by = chars.length - was.length;
  return breakAgain(next, t.breaks.flatMap((i) => (i <= head ? [i] : i >= was.length - tail ? [i + by] : [])), head, chars.length - tail, w, measure);
}
const tidy = (t: VectorText): VectorText => Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined)) as unknown as VectorText;

// ---------- lines ----------

const widthOf = (t: VectorText, a: number, b: number, measure: Measure) =>
  t.runs ? stretches(t, a, b).reduce((sum, s) => sum + measure(t.chars.slice(s.from, s.to), { ...t, ...s.look }), 0) : b > a ? measure(t.chars.slice(a, b), t) : 0;

/** where each line starts and ends, as indexes into the characters */
export function breakLines(t: VectorText, w: number, measure: Measure = onCanvas): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let from = 0;
  for (const para of t.chars.split("\n")) {
    const end = from + para.length;
    if (t.breaks) {
      let at = from;
      for (const b of t.breaks) if (b > at && b < end) (out.push([at, b]), (at = b));
      out.push([at, end]);
    } else if (!t.wrap || !para) out.push([from, end]);
    else {
      let at = from;
      let last = from;
      for (const m of para.matchAll(/\s+|$/g)) {
        const word = from + m.index;
        if (word > last && last > at && widthOf(t, at, word, measure) > w + 0.5) {
          out.push([at, last]);
          at = last;
        }
        last = word + m[0].length;
      }
      out.push([at, end]);
    }
    from = end + 1;
  }
  return out;
}

export function layText(t: VectorText, w: number, h: number, measure?: Measure): LaidLine[] {
  let top = 0;
  const lines = breakLines(t, w, measure).map(([from, to]): LaidLine => {
    // a line another follows in the same paragraph: its last spaces hang
    const end = to < t.chars.length && t.chars[to] !== "\n" ? from + t.chars.slice(from, to).trimEnd().length : to;
    const look = stretches(t, from, end);
    const size = t.line ? t.size : Math.max(...(look.length ? look : [{ look: {} as Look }]).map((s) => s.look.size ?? t.size));
    const tall = t.line ?? size * LEADING;
    // a line's words sit where Inter's would in its height: the baseline a little under the middle
    const line = { from, to, end, top, h: tall, y: top + tall / 2 + size * 0.364, runs: look.map((s) => ({ chars: t.chars.slice(s.from, s.to), ...(Object.keys(s.look).length ? { style: s.look } : {}) })) };
    top += tall;
    return line;
  });
  const down = (h - top) * (t.valign === "middle" ? 0.5 : t.valign === "bottom" ? 1 : 0);
  return down ? lines.map((l) => ({ ...l, top: l.top + down, y: l.y + down })) : lines;
}

// ---------- the box ----------

/** the box words need: as wide as their longest line, unless they are held to a width */
export function sizeOfText(t: VectorText, w: number, measure: Measure = onCanvas): { w: number; h: number } {
  const lines = layText(t, w, 0, measure);
  return { w: t.wrap ? w : Math.max(8, ...lines.map((l) => widthOf(t, l.from, l.end, measure))), h: lines.reduce((sum, l) => sum + l.h, 0) };
}
/** a shape's text with its box's manner said outright: an older drawing's box is fixed when its lines don't fill it */
export function textOf(n: VectorNode, measure?: Measure): VectorText {
  const t = n.text!;
  if (!t.wrap || t.fixed !== undefined) return t;
  return { ...t, fixed: Math.abs(sizeOfText(t, n.w, measure).h - n.h) > Math.max(1, lineOf(t) * 0.1) };
}
const across = (t: VectorText) => (t.align === "center" ? 0.5 : t.align === "right" ? 1 : 0);
/** a shape with its words changed: the box follows them away from the side they stand on, so they stay where they were */
export function refit(n: VectorNode, text: VectorText, measure?: Measure): VectorNode {
  const need = sizeOfText(text, n.w, measure);
  const [w, h] = [text.wrap || text.fixed ? n.w : need.w, text.fixed ? n.h : need.h];
  const [x, y] = through(matrixOf(n), (n.w - w) * across(text), (n.h - h) * (text.valign === "middle" ? 0.5 : text.valign === "bottom" ? 1 : 0));
  return { ...n, x, y, w, h, text };
}

// ---------- the caret ----------

const lineAt = (lines: readonly LaidLine[], i: number) => Math.max(0, lines.filter((l) => l.from <= i).length - 1);
/** how far along its line a character stands, in a box `w` wide */
export function alongOf(t: VectorText, l: LaidLine, i: number, w: number, measure: Measure = onCanvas): number {
  // the space after a line's last letter isn't the words' (VectorFace.tsx)
  const long = l.end > l.from ? widthOf(t, l.from, l.end, measure) - (t.letter ?? 0) : 0;
  return (w - long) * across(t) + widthOf(t, l.from, Math.min(l.end, Math.max(l.from, i)), measure);
}
/** where the caret stands before a character: its line, and how far along it */
export function caretAt(t: VectorText, lines: readonly LaidLine[], i: number, w: number, measure?: Measure): { line: number; x: number } {
  const line = lineAt(lines, i);
  return { line, x: alongOf(t, lines[line]!, i, w, measure) };
}
/** each letter as a person counts them (an emoji is one), as indexes */
const letters = (s: string): number[] => {
  const { Segmenter } = Intl as unknown as { Segmenter?: new () => { segment(s: string): Iterable<{ index: number }> } };
  return Segmenter ? [...Array.from(new Segmenter().segment(s), (g) => g.index), s.length] : [...Array(s.length + 1).keys()];
};
/** the character nearest a place along a line */
export function indexOn(t: VectorText, l: LaidLine, x: number, w: number, measure?: Measure): number {
  const stops = letters(t.chars.slice(l.from, l.end)).map((i) => i + l.from);
  let [lo, hi] = [0, stops.length - 1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (alongOf(t, l, stops[mid]!, w, measure) <= x) lo = mid;
    else hi = mid;
  }
  return x - alongOf(t, l, stops[lo]!, w, measure) <= alongOf(t, l, stops[hi]!, w, measure) - x ? stops[lo]! : stops[hi]!;
}
/** the character nearest a place in the box */
export function indexAt(t: VectorText, lines: readonly LaidLine[], x: number, y: number, w: number, measure?: Measure): number {
  const line = lines.find((l) => y < l.top + l.h) ?? lines[lines.length - 1]!;
  return indexOn(t, line, x, w, measure);
}
/** the word a character is in, as a stretch */
export function wordAt(chars: string, i: number): [number, number] {
  const kind = (c: string | undefined) => (c === undefined || c === "\n" ? 0 : /\s/.test(c) ? 1 : /[\p{L}\p{N}\p{M}'’_]/u.test(c) ? 2 : 3);
  const k = kind(chars[i]) || kind(chars[i - 1]);
  if (!k) return [i, i];
  let [a, b] = [i, i];
  while (kind(chars[a - 1]) === k) a--;
  while (kind(chars[b]) === k) b++;
  return [a, b];
}
