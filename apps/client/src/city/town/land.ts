/** Ground that is not flat: a lake in its low bank, and the rises a wood stands on. Each is worked out once on a grid of points and read off it. */
import { distToLine, inPolygon, type CityLand, type Pt } from "@foundation/protocol";
import { clamp, ease, lerp, MAT, sheet, stops, type Solid } from "./kit";

export interface Rise {
  /** how high the ground is there */
  at: (x: number, y: number) => number;
}
const boundsOf = (l: CityLand, pad: number) => {
  const by = pad + (l.width ?? 0) / 2;
  const [xs, ys] = [l.shape.map((p) => p[0]), l.shape.map((p) => p[1])];
  return { x0: Math.min(...xs) - by, x1: Math.max(...xs) + by, y0: Math.min(...ys) - by, y1: Math.max(...ys) + by };
};
/** metres outside a land's edge, less than nought within it */
const outside = (l: CityLand, p: Pt) => (l.width ? distToLine(p, l.shape) - l.width / 2 : distToLine(p, [...l.shape, l.shape[0]]) * (inPolygon(p, l.shape) ? -1 : 1));
/** a number for every point of some ground, asked once every `step` metres and evened out between */
function field(b: ReturnType<typeof boundsOf>, step: number, of: (p: Pt) => number) {
  const [xs, ys] = [stops(b.x0, b.x1, step), stops(b.y0, b.y1, step)];
  const [dx, dy] = [xs[1] - xs[0], ys[1] - ys[0]];
  const v = ys.map((y) => xs.map((x) => of([x, y])));
  return {
    xs,
    ys,
    at: (x: number, y: number) => {
      const [u, w] = [clamp((x - b.x0) / dx, 0, xs.length - 1.001), clamp((y - b.y0) / dy, 0, ys.length - 1.001)];
      const [i, j] = [Math.floor(u), Math.floor(w)];
      return lerp(lerp(v[j][i], v[j][i + 1], u - i), lerp(v[j + 1][i], v[j + 1][i + 1], u - i), w - j);
    },
  };
}
/** still water, and the bank that holds it: the paper lifted a hand along its edge */
export function layWater(m: Solid, l: CityLand) {
  const f = field(boundsOf(l, 4), 0.6, (p) => outside(l, p));
  sheet(m, { xs: f.xs, ys: f.ys, top: () => 0.05, inside: (x, y) => 0.9 - f.at(x, y), skin: { mat: MAT.metal, tone: 0.74 }, ground: () => 0.3 });
  const top = (x: number, y: number) => 0.012 + 0.45 * Math.exp(-(((f.at(x, y) - 1.5) / 1.05) ** 2));
  sheet(m, { xs: f.xs, ys: f.ys, top, inside: (x, y) => Math.min(3.8 - f.at(x, y), f.at(x, y) - 0.1), skin: { mat: MAT.paper }, ground: (x, y, z) => (f.at(x, y) < 1.4 ? 0 : 1 - ease(0.02, 0.5, z)) });
}
/** a rise in the ground, falling away before anything that stands or runs by it */
export function layRise(m: Solid, l: CityLand, high: number, clear: (p: Pt) => number): Rise {
  const f = field(boundsOf(l, 2), 1.6, (p) => {
    const d = -outside(l, p);
    return d <= 0 ? 0 : high * ease(0, 15, d) * ease(1.5, 9, clear(p));
  });
  sheet(m, { xs: f.xs, ys: f.ys, top: (x, y) => 0.01 + f.at(x, y), inside: (x, y) => f.at(x, y) - 0.03, skin: { mat: MAT.paper }, ground: (_x, _y, z) => 1 - ease(0.03, 1.3, z) });
  return { at: (x, y) => (x < f.xs[0] || y < f.ys[0] || x > f.xs[f.xs.length - 1] || y > f.ys[f.ys.length - 1] ? 0 : f.at(x, y)) };
}
