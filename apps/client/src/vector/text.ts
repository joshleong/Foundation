/** Where a drawing's words stand: broken into lines at the box's width, with each stretch's own look (protocol VectorText). */
import type { VectorRun, VectorText } from "@foundation/protocol";

/** the drawing's font, then the app's own */
export const faceOf = (font: string | undefined) => (font ? `"${font}", var(--font-sans, sans-serif)` : "var(--font-sans, sans-serif)");
export const lineOf = (t: VectorText) => t.line ?? t.size * 1.21;

export interface LaidLine {
  y: number;
  runs: Array<{ chars: string; style?: VectorRun }>;
}
export type Measure = (chars: string, t: VectorText) => number;

let ctx: CanvasRenderingContext2D | null | undefined;
let sans = "";
const onCanvas: Measure = (chars, t) => {
  if (ctx === undefined) {
    ctx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
    // a canvas can't read a token
    sans = typeof document === "undefined" ? "" : getComputedStyle(document.documentElement).getPropertyValue("--font-sans");
  }
  if (!ctx) return chars.length * t.size * 0.55;
  ctx.font = `${t.italic ? "italic " : ""}${t.weight ?? 400} ${t.size}px ${t.font ? `"${t.font}", ` : ""}${sans || "sans-serif"}`;
  return ctx.measureText(chars).width + chars.length * (t.letter ?? 0);
};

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
        if (word > last && last > at && measure(t.chars.slice(at, word), t) > w + 0.5) {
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
  const line = lineOf(t);
  const spans = breakLines(t, w, measure);
  const tall = spans.length * line;
  const top = t.valign === "middle" ? (h - tall) / 2 : t.valign === "bottom" ? h - tall : 0;
  let k = 0;
  let used = 0;
  let char = 0;
  return spans.map(([a, b], i) => {
    const runs: LaidLine["runs"] = [];
    // the characters a line break took (a space, a new line) still count along the stretches
    for (let at = a; at < b; ) {
      while (t.runs && k < t.runs.length && char + (t.runs[k]!.n - used) <= at) {
        char += t.runs[k]!.n - used;
        used = 0;
        k++;
      }
      const run = t.runs?.[k];
      const to = run ? Math.min(b, char + run.n - used) : b;
      const { n: _n, ...style } = run ?? { n: 0 };
      runs.push({ chars: t.chars.slice(at, to), ...(run && Object.keys(style).length ? { style: run } : {}) });
      at = to;
    }
    // a line's words sit where Inter's would in its height: the baseline a little under the middle
    return { y: top + line * (i + 0.5) + t.size * 0.364, runs };
  });
}

/** new words: what described the old ones, place by place, goes */
export const retype = (t: VectorText, chars: string): VectorText => {
  if (chars === t.chars) return t;
  const { runs: _runs, breaks: _breaks, ...rest } = t;
  return { ...rest, chars };
};
/** the box words need, for text that isn't held to a width */
export function sizeOfText(t: VectorText, w: number): { w: number; h: number } {
  const spans = breakLines(t, w);
  return { w: t.wrap ? w : Math.max(8, ...spans.map(([a, b]) => onCanvas(t.chars.slice(a, b), t))), h: spans.length * lineOf(t) };
}
