/** Words as outlines, so a drawing prints, cuts and opens the same where nobody has the font. The engine draws the letters. */
import { mapOutline, outlineBox, readOutline, through, matrixOf, type VectorNode } from "@foundation/protocol";
import { letters, outline } from "./engine/run";
import { breakLines, fontsOf, layText } from "./text";

/** one shape of words as the path of its letters, in its look; `missing` letters are in no face the engine has and are left out */
export async function lettersOf(n: VectorNode): Promise<{ node: VectorNode | null; missing: number }> {
  const t = n.text;
  if (!t) return { node: n, missing: 0 };
  const lines = layText(t, n.w, n.h);
  const spans = breakLines(t, n.w);
  let missing = 0;
  let d = "";
  for (const [i, line] of lines.entries()) {
    // each stretch in its own weight and size, one after the other
    const runs = [];
    for (const r of line.runs) {
      if (!r.chars) continue;
      const got = await letters({ chars: r.chars, size: r.style?.size ?? t.size, weight: r.style?.weight ?? t.weight ?? 400, italic: r.style?.italic ?? !!t.italic, letter: t.letter ?? 0 });
      missing += got.missing;
      runs.push(got);
    }
    const gap = t.letter ?? 0;
    const wide = runs.reduce((w, r) => w + r.w, 0) + gap * Math.max(0, runs.length - 1);
    // a line that broke at a space keeps the space at its end: it isn't part of what is centred
    const [a, b] = spans[i] ?? [0, 0];
    const trail = t.chars.slice(a, b).length - t.chars.slice(a, b).trimEnd().length;
    const over = trail && t.align ? (await letters({ chars: " ".repeat(trail) + ".", size: t.size, weight: t.weight })).w - (await letters({ chars: ".", size: t.size, weight: t.weight })).w : 0;
    let x = t.align === "center" ? (n.w - wide + over) / 2 : t.align === "right" ? n.w - wide + over : 0;
    for (const r of runs) {
      d += mapOutline(r.d, (px, py) => [px + x, py + line.y]);
      x += r.w + gap;
    }
  }
  // a font draws some letters as strokes that lie over each other: a laser would cut where they cross
  if (d) d = (await outline({ do: "plain", a: d })).d;
  const box = outlineBox(readOutline(d) ?? []);
  if (!d || !box) return { node: null, missing };
  const [x, y] = through(matrixOf(n), box.x, box.y);
  const { text: _text, edits: _edits, ...rest } = n;
  return { node: { ...rest, type: "path", evenodd: true, name: n.name ?? t.chars.trim().slice(0, 60), x, y, w: box.w, h: box.h, d: mapOutline(d, (px, py) => [px - box.x, py - box.y]) }, missing };
}

/** a drawing with every word an outline */
export async function allLetters(nodes: readonly VectorNode[]): Promise<{ nodes: VectorNode[]; missing: number; otherFonts: number }> {
  let missing = 0;
  let otherFonts = 0;
  const out: VectorNode[] = [];
  for (const n of nodes) {
    if (!n.text || n.hidden) {
      out.push(n);
      continue;
    }
    if (fontsOf(n.text).some((f) => f && !/^hanken grotesk/i.test(f))) otherFonts++;
    const got = await lettersOf(n);
    missing += got.missing;
    if (got.node) out.push(got.node);
  }
  return { nodes: out, missing, otherFonts };
}
