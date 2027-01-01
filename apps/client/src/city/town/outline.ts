/**
 * The line round a town: not its card's box but what stands in it, its buildings to their roofs, its woods, its water and
 * the streets between, as one loose contour. Worked out from what the town is, so it is the same at every size and light.
 */
import { inPolygon, nearestOnLine, partAt, type City, type Pt } from "@foundation/protocol";
import type { Tree } from "./pieces";
import { sightOf, type Frame } from "./view";

/** metres to a cell; and how far the line stands off and closes gaps, in cells */
const CELL = 2.5;
const SPREAD = 4;
/** how much of the ground round a point has to be taken for the line to go outside it */
const LEVEL = 0.24;
/** a piece this much smaller than the largest is a tree or a bench on its own, and is left out */
const LEAST = 0.12;

/** the points furthest out, in order */
function hull(points: Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const q of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}
const areaOf = (l: Pt[]) => l.reduce((s, p, i) => s + p[0] * l[(i + 1) % l.length][1] - l[(i + 1) % l.length][0] * p[1], 0) / 2;

/** closed lines in metres of picture, from its top left; the largest first */
export function outlineOf(c: Pick<City, "buildings" | "lands" | "streets">, trees: readonly Tree[], f: Frame): Pt[][] {
  const sight = sightOf(f);
  // room round the picture, so a line that would leave it closes
  const pad = SPREAD * 2 + 2;
  const [W, H] = [Math.ceil(f.w / CELL) + pad * 2, Math.ceil(f.h / CELL) + pad * 2];
  let v = new Float32Array(W * H);
  const at = (x: number, y: number, z: number): Pt => {
    const q = sight(x, y, z);
    return [(q.x * f.w) / CELL + pad, (q.y * f.h) / CELL + pad];
  };
  const put = (i: number, j: number) => {
    if (i >= 0 && j >= 0 && i < W && j < H) v[j * W + i] = 1;
  };
  const fill = (shape: Pt[]) => {
    if (shape.length < 3) return;
    const [xs, ys] = [shape.map((p) => p[0]), shape.map((p) => p[1])];
    for (let j = Math.floor(Math.min(...ys)); j <= Math.max(...ys); j++) for (let i = Math.floor(Math.min(...xs)); i <= Math.max(...xs); i++) if (inPolygon([i + 0.5, j + 0.5], shape)) put(i, j);
  };
  for (const b of c.buildings) for (const s of b.parts) {
    const { foot } = partAt(b, s);
    fill(hull(foot.flatMap((p) => [at(p[0], p[1], s.z), at(p[0], p[1], s.z + s.h)])));
  }
  for (const l of c.lands) if (l.kind !== "quarter" && !l.width) fill(l.shape.map((p) => at(p[0], p[1], 0)));
  for (const t of trees) {
    const [x, y] = at(t.x, t.y, t.z + t.h * 0.6);
    const r = Math.max(1, (t.h * 0.4) / CELL);
    for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) if (Math.hypot(i + 0.5 - x, j + 0.5 - y) <= r) put(i, j);
  }
  const strip = (from: Pt, to: Pt) => {
    const [a, b] = [at(...from, 0), at(...to, 0)];
    const long = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2));
    // wide enough that a street holds together what stands along it, out to the station
    for (let k = 0; k <= long; k++) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) put(Math.floor(a[0] + ((b[0] - a[0]) * k) / long) + i, Math.floor(a[1] + ((b[1] - a[1]) * k) / long) + j);
  };
  const walked = c.streets.filter((s) => s.kind !== "rail" && s.kind !== "track");
  for (const s of walked) for (let n = 1; n < s.line.length; n++) strip(s.line[n - 1], s.line[n]);
  // one that stands back from its street, a tree well on open ground, is held to it too
  for (const b of c.buildings) {
    const near = walked.map((s) => nearestOnLine(b.pos, s.line)).sort((x, y) => x.d - y.d)[0];
    if (near) strip(b.pos, near.p);
  }
  // evened out twice each way: gaps between neighbours close, corners go round
  const even = (step: number, lines: number, next: number, count: number) => {
    const out = new Float32Array(W * H);
    for (let l = 0; l < lines; l++) {
      let sum = 0;
      for (let i = -SPREAD; i < count; i++) {
        if (i + SPREAD < count) sum += v[l * next + (i + SPREAD) * step];
        if (i - SPREAD - 1 >= 0) sum -= v[l * next + (i - SPREAD - 1) * step];
        if (i >= 0) out[l * next + i * step] = sum / (SPREAD * 2 + 1);
      }
    }
    v = out;
  };
  for (let n = 0; n < 2; n++) {
    even(1, H, W, W);
    even(W, W, 1, H);
  }
  // where the level is crossed on the sides of each cell, joined up
  const from = new Map<string, { p: Pt; to: string }>();
  const g = (i: number, j: number) => v[j * W + i] - LEVEL;
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const [a, b, cc, d] = [g(i, j), g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)];
    const code = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (cc > 0 ? 4 : 0) | (d > 0 ? 8 : 0);
    if (code === 0 || code === 15) continue;
    const side = { t: [`h${i},${j}`, [i + a / (a - b), j]], r: [`v${i + 1},${j}`, [i + 1, j + b / (b - cc)]], b: [`h${i},${j + 1}`, [i + d / (d - cc), j + 1]], l: [`v${i},${j}`, [i, j + a / (a - d)]] } as unknown as Record<"t" | "r" | "b" | "l", [string, Pt]>;
    // the taken side is kept on the right as the line goes
    const ways: Record<number, string> = { 1: "lt", 2: "tr", 3: "lr", 4: "rb", 5: "lt rb", 6: "tb", 7: "lb", 8: "bl", 9: "bt", 10: "tr bl", 11: "br", 12: "rl", 13: "rt", 14: "tl" };
    for (const w of ways[code].split(" ")) {
      const [s, e] = [side[w[0] as "t"], side[w[1] as "t"]];
      from.set(s[0], { p: s[1], to: e[0] });
    }
  }
  const loops: Pt[][] = [];
  while (from.size) {
    const loop: Pt[] = [];
    let k = from.keys().next().value as string;
    for (let e = from.get(k); e; e = from.get(k)) {
      from.delete(k);
      loop.push([(e.p[0] + 0.5 - pad) * CELL, (e.p[1] + 0.5 - pad) * CELL]);
      k = e.to;
    }
    if (loop.length > 7) loops.push(loop);
  }
  // a hole goes round the other way
  const outer = loops.map((l) => ({ l, area: areaOf(l) })).sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  const most = outer[0]?.area ?? 0;
  return outer.filter((o) => o.area / most >= LEAST).map((o) => o.l);
}

/** the lines as one smooth path: through the middles, bent at every third point */
export const pathOf = (loops: Pt[][]) => loops.map((l) => {
  const p = l.filter((_, i) => i % 3 === 0);
  const mid = (i: number) => p[i % p.length].map((q, n) => ((q + p[(i + 1) % p.length][n]) / 2).toFixed(1)).join(" ");
  return `M${mid(0)}${p.map((_, i) => `Q${p[(i + 1) % p.length].map((q) => q.toFixed(1)).join(" ")} ${mid(i + 1)}`).join("")}Z`;
}).join("");
