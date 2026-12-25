/**
 * A city from above, as it looks from a plane: one still picture for the day and one for the night, painted once to a
 * 2D canvas and kept (life.ts draws what moves over it). No WebGL: a grid may show a dozen cities at once, and a
 * still picture costs the graphics card nothing.
 *
 * The camera hangs over the middle of the view, so a tower leans away from it and shows the walls that face it: that
 * lean, and the shadows, are what make a plan read as a place. `paint` is a generator: the card runs it a few
 * milliseconds a frame, so a city being drawn never holds up the grid.
 */

import { CITY_H, CITY_W, rectAt, type CityLand, type Pt } from "@foundation/protocol";
import { dice, hash, type CityPlan, type Mass, type Road } from "./plan";

const NAMES = [
  "ground", "contour", "pave", "street", "avenue", "highway", "mark", "water", "water-deep", "shore", "park", "park-2", "square", "tree", "tree-2",
  "roof-0", "roof-1", "roof-2", "roof-3", "tile-0", "tile-1", "tile-2", "mark-roof", "wall", "wall-2", "glass", "plant", "ink", "shadow", "car", "car-2",
] as const;
export type Look = Record<(typeof NAMES)[number], string>;
export interface Looks {
  day: Look;
  night: Look;
  lamp: string;
  lampWhite: string;
  window: string;
  windowCool: string;
  beacon: string;
  cloud: string;
  citizen: string;
  ring: string;
}
export type Light = "day" | "night";

export function readLooks(root: Element = document.documentElement): Looks {
  const css = getComputedStyle(root);
  const v = (n: string) => css.getPropertyValue(n).trim();
  const look = (l: Light) => Object.fromEntries(NAMES.map((n) => [n, v(`--city-${l}-${n}`)])) as Look;
  return { day: look("day"), night: look("night"), lamp: v("--city-lamp"), lampWhite: v("--city-lamp-white"), window: v("--city-window"), windowCool: v("--city-window-cool"), beacon: v("--city-beacon"), cloud: v("--city-cloud"), citizen: v("--city-citizen"), ring: v("--city-citizen-ring") };
}

/** what of the city a canvas shows: its middle in metres, and pixels a metre */
export interface View {
  cx: number;
  cy: number;
  k: number;
  w: number;
  h: number;
}
export const wholeCity = (w: number, h: number): View => ({ cx: CITY_W / 2, cy: CITY_H / 2, k: Math.max(w / CITY_W, h / CITY_H), w, h });

/** how high the camera hangs, metres: lower leans the towers more */
const CAMERA = 1050;
/** where the sun stands: shadows fall to the south-east, 0.62 m a metre of height */
const SUN: Pt = [0.5, 0.37];

export interface Lens {
  x(p: Pt, z?: number): number;
  y(p: Pt, z?: number): number;
}
export function lens(v: View): Lens {
  const f = (z: number) => CAMERA / (CAMERA - Math.min(z, CAMERA * 0.7));
  return {
    x: (p, z = 0) => v.w / 2 + (p[0] - v.cx) * v.k * f(z),
    y: (p, z = 0) => v.h / 2 + (p[1] - v.cy) * v.k * f(z),
  };
}

type Ctx = CanvasRenderingContext2D;
const poly = (c: Ctx, l: Lens, pts: readonly Pt[], z = 0) => {
  pts.forEach((p, i) => (i ? c.lineTo(l.x(p, z), l.y(p, z)) : c.moveTo(l.x(p, z), l.y(p, z))));
  c.closePath();
};
const path = (c: Ctx, l: Lens, pts: readonly Pt[]) => {
  c.beginPath();
  pts.forEach((p, i) => (i ? c.lineTo(l.x(p), l.y(p)) : c.moveTo(l.x(p), l.y(p))));
};

/** a mass's outline on the ground; a round one is a polygon, of more sides the wider it is */
export function footOf(m: Pick<Mass, "shape" | "x" | "y" | "w" | "d" | "turn">, grow = 1): Pt[] {
  if (m.shape !== "round" && m.shape !== "dome") return rectAt(m.x, m.y, m.w * grow, m.d * grow, m.turn);
  const a = (m.turn * Math.PI) / 180;
  const n = Math.min(56, Math.max(16, Math.round(Math.max(m.w, m.d) / 1.6)));
  return Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    const x = (Math.cos(t) * m.w * grow) / 2;
    const y = (Math.sin(t) * m.d * grow) / 2;
    return [m.x + x * Math.cos(a) - y * Math.sin(a), m.y + x * Math.sin(a) + y * Math.cos(a)] as Pt;
  });
}

/** the outline a mass and its shadow make together: the hull of its foot and its foot moved by the sun */
function hull(pts: Pt[]): Pt[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Pt[]) => {
    const h: Pt[] = [];
    for (const p of list) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(s), ...half(s.reverse())];
}

function land(c: Ctx, l: Lens, k: number, a: CityLand, colour: string, grow = 0) {
  path(c, l, a.shape);
  c.lineJoin = "round";
  c.lineCap = "round";
  if (a.width) {
    c.strokeStyle = colour;
    c.lineWidth = Math.max(0.5, (a.width + grow * 2) * k);
    c.stroke();
    return;
  }
  c.closePath();
  c.fillStyle = colour;
  c.fill();
  if (grow > 0) {
    c.strokeStyle = colour;
    c.lineWidth = grow * 2 * k;
    c.stroke();
  }
}

/** the lie of the open ground: contour lines of a smooth field of its own */
function contours(c: Ctx, l: Lens, k: number, seed: number, colour: string) {
  const roll = dice(seed);
  const waves = Array.from({ length: 5 }, () => [roll() * 0.0065 + 0.0016, roll() * 0.0065 + 0.0016, roll() * 6.28, roll() * 0.6 + 0.4]);
  const f = (x: number, y: number) => waves.reduce((s, [a, b, p, w]) => s + Math.sin(x * a + y * b + p) * w * Math.cos(y * a - x * b * 0.7 + p * 2), 0);
  const step = 20;
  const nx = CITY_W / step;
  const ny = CITY_H / step;
  const g: number[][] = [];
  for (let j = 0; j <= ny; j++) g.push(Array.from({ length: nx + 1 }, (_, i) => f(i * step, j * step)));
  c.strokeStyle = colour;
  for (let q = -8; q <= 8; q++) {
    const level = q * 0.22;
    c.lineWidth = Math.max(0.4, (q % 4 === 0 ? 1.5 : 0.75) * Math.min(1.4, k));
    c.beginPath();
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const v = [g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]];
        const at: Pt[] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        const cut: Pt[] = [];
        for (let e = 0; e < 4; e++) {
          const a = v[e] - level;
          const b = v[(e + 1) % 4] - level;
          if (a > 0 === b > 0) continue;
          const t = a / (a - b);
          const n = at[(e + 1) % 4];
          cut.push([(at[e][0] + (n[0] - at[e][0]) * t) * step, (at[e][1] + (n[1] - at[e][1]) * t) * step]);
        }
        for (let e = 0; e + 1 < cut.length; e += 2) {
          c.moveTo(l.x(cut[e]), l.y(cut[e]));
          c.lineTo(l.x(cut[e + 1]), l.y(cut[e + 1]));
        }
      }
    c.stroke();
  }
}

const strokeRoads = (c: Ctx, l: Lens, k: number, roads: readonly Road[], colour: string, width: (r: Road) => number) => {
  c.strokeStyle = colour;
  for (const r of roads) {
    path(c, l, r.line);
    c.lineWidth = Math.max(0.35, width(r) * k);
    c.stroke();
  }
};

/** the ground: open country, water, parks, streets. Also what the city stands on when you are in it (scene3d.ts) */
export function* paintGround(c: Ctx, plan: CityPlan, v: View, look: Look, light: Light): Generator<void> {
  const l = lens(v);
  const { k } = v;
  const night = light === "night";
  c.fillStyle = look.ground;
  c.fillRect(0, 0, v.w, v.h);
  contours(c, l, k, hash(plan.id), look.contour);
  yield;

  for (const d of plan.districts) {
    c.beginPath();
    poly(c, l, d.shape);
    c.fillStyle = look.pave;
    c.fill();
    c.strokeStyle = look.contour;
    c.lineWidth = Math.max(0.5, k);
    c.stroke();
  }
  c.lineCap = "butt";
  c.lineJoin = "round";
  const of = (kind: Road["kind"]) => plan.roads.filter((r) => r.kind === kind);
  strokeRoads(c, l, k, of("street"), look.street, (r) => r.width - 2.4);
  yield;

  for (const a of plan.lands.filter((x) => x.kind !== "water")) {
    land(c, l, k, a, a.kind === "park" ? look["park-2"] : look.street);
    if (a.kind === "park") land(c, l, k, { ...a, ...(a.width ? { width: Math.max(1, a.width - 5) } : {}) }, look.park);
    else land(c, l, k, a, look.square);
  }
  // every shore, then every water over them, so a river runs into a bay; the open water's bed last
  const waters = plan.lands.filter((x) => x.kind === "water").sort((a, b) => Number(!a.width) - Number(!b.width));
  for (const a of waters) land(c, l, k, a, look.shore, 3.5);
  for (const a of waters) land(c, l, k, a, look.water);
  for (const a of waters) {
    // soundings: the bed falling away from the shore, a line at a time
    c.save();
    c.globalAlpha = night ? 0.6 : 0.32;
    if (a.width) for (let w = a.width * 0.72; w > 8; w *= 0.68) land(c, l, k, { ...a, width: w }, look["water-deep"]);
    else {
      // water that leaves the plate goes on: its soundings follow the shore, not the plate's edge
      path(c, l, a.shape.map(([x, y]): Pt => [x < 0 ? x - 240 : x > CITY_W ? x + 240 : x, y < 0 ? y - 240 : y > CITY_H ? y + 240 : y]));
      c.closePath();
      c.clip();
      c.fillStyle = look.water;
      c.globalAlpha = 1;
      c.fill();
      c.globalAlpha = night ? 0.6 : 0.85;
      c.fillStyle = look["water-deep"];
      c.fill();
      c.globalAlpha = 0.24;
      c.strokeStyle = look.water;
      for (const w of [190, 132, 88, 54, 28]) {
        c.lineWidth = w * k;
        c.stroke();
      }
    }
    c.restore();
  }
  yield;

  // the made roads, over the water as bridges
  const rail = of("rail");
  const avenue = of("avenue");
  const highway = of("highway");
  if (!night) {
    c.save();
    c.globalAlpha = 0.2;
    c.translate(3 * k, 3.4 * k);
    strokeRoads(c, l, k, highway, look.shadow, (r) => r.width);
    c.restore();
  }
  strokeRoads(c, l, k, avenue, look.pave, (r) => r.width + 5);
  strokeRoads(c, l, k, avenue, look.avenue, (r) => r.width - 3);
  strokeRoads(c, l, k, highway, look.mark, (r) => r.width);
  strokeRoads(c, l, k, highway, look.highway, (r) => r.width - 2);
  c.save();
  c.setLineDash([5 * k, 7 * k]);
  strokeRoads(c, l, k, avenue, look.mark, () => 0.7);
  strokeRoads(c, l, k, highway, look.mark, () => 0.6);
  c.setLineDash([]);
  strokeRoads(c, l, k, highway, look.mark, () => 2.2);
  strokeRoads(c, l, k, rail, look.pave, (r) => r.width);
  strokeRoads(c, l, k, rail, look.plant, () => 6.4);
  c.setLineDash([0.9 * k, 1.9 * k]);
  strokeRoads(c, l, k, rail, look["wall-2"], () => 5.4);
  c.setLineDash([]);
  strokeRoads(c, l, k, rail, look.ink, () => 2.1);
  strokeRoads(c, l, k, rail, look.plant, () => 1.3);
  c.restore();
  yield;
}

const box = (m: Mass) => Math.max(m.w, m.d) / 2 + m.h + m.z;

/** every mass, the far ones first, each with its walls that face the camera, its roof, and what stands on the roof */
function* paintMasses(c: Ctx, plan: CityPlan, v: View, looks: Looks, light: Light, lights: Ctx | null): Generator<void> {
  const l = lens(v);
  const { k } = v;
  const look = looks[light];
  const night = light === "night";
  const halfW = v.w / 2 / k;
  const halfH = v.h / 2 / k;
  const seen = plan.masses.filter((m) => Math.abs(m.x - v.cx) < halfW + box(m) && Math.abs(m.y - v.cy) < halfH + box(m));
  // a building's masses stand together: ordered by where its first one is, then from the ground up
  const first = new Map<number, number>();
  for (const m of seen) if (!first.has(m.group)) first.set(m.group, Math.hypot(m.x - v.cx, m.y - v.cy));
  const tops = new Map<number, number>();
  for (const m of seen) tops.set(m.group, Math.max(tops.get(m.group) ?? 0, m.z + m.h));
  const order = (a: Mass, b: Mass) => first.get(b.group)! - first.get(a.group)! || a.group - b.group || a.z - b.z;
  const low = seen.filter((m) => tops.get(m.group)! < 34).sort(order);
  const high = seen.filter((m) => tops.get(m.group)! >= 34).sort(order);

  const shadows = (list: Mass[], alpha: number) => {
    if (night) return;
    c.beginPath();
    for (const m of list) {
      const foot = footOf(m);
      const at = (z: number) => foot.map(([x, y]) => [x + SUN[0] * z, y + SUN[1] * z] as Pt);
      const top = m.shape === "spire" ? [[m.x + SUN[0] * (m.z + m.h), m.y + SUN[1] * (m.z + m.h)] as Pt] : at(m.z + m.h);
      poly(c, l, hull([...at(m.z), ...top]));
    }
    c.fillStyle = look.shadow;
    c.globalAlpha = alpha;
    c.fill();
    c.globalAlpha = 1;
  };

  const draw = (m: Mass) => {
    const roll = dice(Math.floor(m.seed * 1e9) + m.group);
    const base = footOf(m);
    const eaves = m.shape === "gable" ? m.z + m.h * 0.62 : m.shape === "dome" || m.shape === "spire" ? m.z : m.z + m.h;
    if (lights) {
      // it hides the lights behind it
      lights.globalCompositeOperation = "destination-out";
      lights.globalAlpha = 1;
      lights.beginPath();
      hull([...base.map((p): Pt => [l.x(p, m.z), l.y(p, m.z)]), ...base.map((p): Pt => [l.x(p, eaves), l.y(p, eaves)])]).forEach(([x, y], i) => (i ? lights.lineTo(x, y) : lights.moveTo(x, y)));
      lights.fill();
      lights.globalCompositeOperation = "source-over";
      if (m.mark) {
        // a landmark is floodlit
        lights.beginPath();
        poly(lights, l, base, eaves);
        lights.fillStyle = lights.strokeStyle = looks.lampWhite;
        lights.globalAlpha = m.shape === "dome" || m.shape === "spire" ? 0.34 : 0.09;
        lights.fill();
        lights.globalAlpha = 0.6;
        lights.lineWidth = Math.max(0.6, 0.45 * k);
        lights.stroke();
        lights.globalAlpha = 1;
      }
    }
    // walls: those that face the camera, which is over the middle of the view
    if (eaves > m.z) {
      const n = base.length;
      for (let i = 0; i < n; i++) {
        const a = base[i];
        const b = base[(i + 1) % n];
        const mx = (a[0] + b[0]) / 2;
        const my = (a[1] + b[1]) / 2;
        const nx = b[1] - a[1];
        const ny = a[0] - b[0];
        if (nx * (v.cx - mx) + ny * (v.cy - my) <= 0) continue;
        const len = Math.hypot(nx, ny) || 1;
        const lit = (nx * -SUN[0] + ny * -SUN[1]) / len > 0;
        const x0 = l.x(a, m.z), y0 = l.y(a, m.z), x1 = l.x(b, m.z), y1 = l.y(b, m.z);
        const x2 = l.x(b, eaves), y2 = l.y(b, eaves), x3 = l.x(a, eaves), y3 = l.y(a, eaves);
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.lineTo(x2, y2);
        c.lineTo(x3, y3);
        c.closePath();
        const glassy = eaves - m.z > 30 && m.seed > 0.4;
        c.fillStyle = glassy && !lit ? look.glass : lit ? look.wall : look["wall-2"];
        c.fill();
        const deep = Math.max(Math.hypot(x3 - x0, y3 - y0), Math.hypot(x2 - x1, y2 - y1));
        const floors = Math.max(1, Math.round((eaves - m.z) / 3.6));
        if (deep / floors > 0.85) {
          // floor by floor: a line by day, lit windows by night
          if (!night) {
            c.strokeStyle = look.ink;
            c.globalAlpha = 0.22;
            c.lineWidth = Math.min(0.7, (deep / floors) * 0.3);
            c.beginPath();
            for (let q = 1; q < floors; q++) {
              const t = q / floors;
              c.moveTo(x0 + (x3 - x0) * t, y0 + (y3 - y0) * t);
              c.lineTo(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
            }
            c.stroke();
            c.globalAlpha = 1;
          }
        }
        if (night && lights) {
          const cols = Math.max(1, Math.floor(len / 4.2));
          const share = m.use === "work" || m.mark ? 0.62 : m.use === "industry" ? 0.18 : 0.4;
          const size = Math.max(0.55, Math.min(1.7, k * 1.35));
          const each = Math.max(1, Math.ceil(floors / Math.max(1, deep / 1.2)));
          for (let q = 0; q < floors; q += each)
            for (let s = 0; s < cols; s++) {
              const r = roll();
              if (r > share) continue;
              const t = (q + 0.5) / floors;
              const u = (s + 0.5) / cols;
              const ax = x0 + (x3 - x0) * t, ay = y0 + (y3 - y0) * t, bx = x1 + (x2 - x1) * t, by = y1 + (y2 - y1) * t;
              lights.fillStyle = r < share * 0.24 ? looks.windowCool : looks.window;
              lights.globalAlpha = 0.45 + 0.55 * roll();
              lights.fillRect(ax + (bx - ax) * u - size / 2, ay + (by - ay) * u - size / 2, size, size);
            }
          lights.globalAlpha = 1;
        }
      }
    }
    const fine = k * Math.min(m.w, m.d) > 7;
    const edge = () => {
      c.strokeStyle = look.ink;
      c.globalAlpha = night ? 0.5 : 0.34;
      c.lineWidth = Math.min(0.8, 0.5 * Math.max(0.8, k));
      c.stroke();
      c.globalAlpha = 1;
    };
    if (m.shape === "gable") {
      // two slopes from a ridge along the longer side, the sunny one lighter
      const [p0, p1, p2, p3] = base;
      const longX = m.w >= m.d;
      const e0: Pt = longX ? [(p0[0] + p3[0]) / 2, (p0[1] + p3[1]) / 2] : [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
      const e1: Pt = longX ? [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2] : [(p3[0] + p2[0]) / 2, (p3[1] + p2[1]) / 2];
      const top = m.z + m.h;
      const tone = m.mark ? "mark-roof" : (`tile-${Math.floor(m.seed * 2.99)}` as keyof Look);
      const sides: Array<[Pt, Pt]> = longX ? [[p0, p1], [p3, p2]] : [[p0, p3], [p1, p2]];
      sides.forEach(([a, b], i) => {
        const out: Pt = [(a[0] + b[0]) / 2 - (e0[0] + e1[0]) / 2, (a[1] + b[1]) / 2 - (e0[1] + e1[1]) / 2];
        const shade = out[0] * SUN[0] + out[1] * SUN[1] > 0;
        c.beginPath();
        c.moveTo(l.x(a, eaves), l.y(a, eaves));
        c.lineTo(l.x(b, eaves), l.y(b, eaves));
        c.lineTo(l.x(e1, top), l.y(e1, top));
        c.lineTo(l.x(e0, top), l.y(e0, top));
        c.closePath();
        c.fillStyle = look[tone];
        c.fill();
        if (shade) {
          c.fillStyle = look.shadow;
          c.globalAlpha = 0.22;
          c.fill();
          c.globalAlpha = 1;
        }
        if (fine && i === 1) edge();
      });
      return;
    }
    if (m.shape === "spire") {
      const top: Pt = [m.x, m.y];
      base.forEach((a, i) => {
        const b = base[(i + 1) % base.length];
        c.beginPath();
        c.moveTo(l.x(a, m.z), l.y(a, m.z));
        c.lineTo(l.x(b, m.z), l.y(b, m.z));
        c.lineTo(l.x(top, m.z + m.h), l.y(top, m.z + m.h));
        c.closePath();
        const lit = (b[1] - a[1]) * -SUN[0] + (a[0] - b[0]) * -SUN[1] > 0;
        c.fillStyle = lit ? look["mark-roof"] : look["wall-2"];
        c.fill();
      });
      return;
    }
    if (m.shape === "dome") {
      const rings = 7;
      for (let i = 0; i < rings; i++) {
        const t = i / rings;
        c.beginPath();
        poly(c, l, footOf({ ...m, x: m.x - SUN[0] * m.w * 0.22 * t, y: m.y - SUN[1] * m.d * 0.22 * t }, Math.cos(t * Math.PI * 0.5)), m.z + m.h * Math.sin(t * Math.PI * 0.5));
        c.fillStyle = i < 2 ? look["wall-2"] : i < 4 ? look.wall : look["mark-roof"];
        c.globalAlpha = i === 0 ? 1 : 0.6;
        c.fill();
      }
      c.globalAlpha = 1;
      return;
    }
    // a flat roof: its deck inside its parapet, and what it carries
    c.beginPath();
    poly(c, l, base, eaves);
    c.fillStyle = m.mark ? look["mark-roof"] : look[`roof-${Math.floor(m.seed * 3.99)}` as keyof Look];
    c.fill();
    if (!fine) return;
    edge();
    if (m.shape === "box") {
      c.beginPath();
      poly(c, l, rectAt(m.x, m.y, m.w - 2.2, m.d - 2.2, m.turn), eaves);
      c.strokeStyle = look.plant;
      c.lineWidth = Math.max(0.35, 0.5 * k);
      c.stroke();
    }
    const topmost = tops.get(m.group)! <= m.z + m.h + 0.01;
    if (!topmost) return;
    const n = Math.min(6, Math.floor((m.w * m.d) / 210) + (m.seed > 0.5 ? 1 : 0));
    const a = (m.turn * Math.PI) / 180;
    const put = (u: number, w: number, q: number, d: number): Pt[] => {
      const x = (u - 0.5) * (m.w - 5);
      const y = (q - 0.5) * (m.d - 5);
      return rectAt(m.x + x * Math.cos(a) - y * Math.sin(a), m.y + x * Math.sin(a) + y * Math.cos(a), w, d, m.turn);
    };
    const solar = m.use !== "homes" && m.seed > 0.72;
    for (let i = 0; i < n; i++) {
      const w = 1.8 + roll() * 3.4;
      const d = 1.6 + roll() * 2.6;
      const r = put(0.15 + 0.7 * roll(), w, 0.15 + 0.7 * roll(), d);
      if (!night) {
        c.beginPath();
        poly(c, l, r.map(([x, y]) => [x + 1, y + 0.8] as Pt), eaves);
        c.fillStyle = look.shadow;
        c.globalAlpha = 0.24;
        c.fill();
        c.globalAlpha = 1;
      }
      c.beginPath();
      poly(c, l, r, eaves + 2);
      c.fillStyle = i % 3 === 2 ? look["roof-0"] : look.plant;
      c.fill();
    }
    if (solar && k * m.w > 14) {
      c.fillStyle = look.glass;
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        poly(c, l, put(0.22 + i * 0.13, m.w * 0.09, 0.3, m.d * 0.34), eaves + 0.5);
        c.fill();
      }
    }
    if (night && lights && m.z + m.h > 70) {
      lights.fillStyle = looks.beacon;
      const s = Math.max(1.4, 2.4 * Math.min(1, k));
      lights.fillRect(l.x([m.x, m.y], eaves) - s / 2, l.y([m.x, m.y], eaves) - s / 2, s, s);
    }
  };

  shadows(low, 0.27);
  let n = 0;
  for (const m of low) {
    draw(m);
    if (++n % 60 === 0) yield;
  }
  yield;
  shadows(high, 0.3);
  for (const m of high) {
    draw(m);
    if (++n % 40 === 0) yield;
  }
}

function paintTrees(c: Ctx, plan: CityPlan, v: View, look: Look, night: boolean) {
  const l = lens(v);
  const { k } = v;
  const list = plan.trees.filter((t) => Math.abs(t.x - v.cx) * k < v.w / 2 + 12 && Math.abs(t.y - v.cy) * k < v.h / 2 + 12);
  const dots = (colour: string, alpha: number, pick: (t: (typeof list)[number]) => boolean, dx: number, dy: number, grow: number) => {
    c.beginPath();
    for (const t of list) {
      if (!pick(t)) continue;
      const x = l.x([t.x + dx, t.y + dy]);
      const y = l.y([t.x + dx, t.y + dy]);
      const r = Math.max(0.5, t.r * k * grow);
      c.moveTo(x + r, y);
      c.arc(x, y, r, 0, 6.284);
    }
    c.fillStyle = colour;
    c.globalAlpha = alpha;
    c.fill();
    c.globalAlpha = 1;
  };
  if (!night) dots(look.shadow, 0.22, () => true, 2.2, 1.7, 1.05);
  dots(look.tree, 1, (t) => t.tone < 0.55, 0, 0, 1);
  dots(look["tree-2"], 1, (t) => t.tone >= 0.55, 0, 0, 1);
  if (!night && k > 0.6) dots(look.park, 0.5, () => true, -0.7, -0.6, 0.5);
}

/** what was painted, in one colour: a gradient from a colour to nothing goes through grey, so it is drawn as a mask first */
export function tint(c: CanvasRenderingContext2D, colour: string): HTMLCanvasElement {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.globalCompositeOperation = "source-in";
  c.fillStyle = colour;
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.globalCompositeOperation = "source-over";
  return c.canvas;
}

/** a pool of light, bright in the middle and gone at its edge: painted once and stamped */
export function pool(colour: string): HTMLCanvasElement {
  const c = surface(64, 64);
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "black");
  g.addColorStop(1, "transparent");
  c.fillStyle = g;
  for (const a of [0.25, 0.45, 0.7]) {
    c.globalAlpha = a;
    const r = 32 * (1.1 - a);
    c.setTransform(r / 32, 0, 0, r / 32, 32 - r, 32 - r);
    c.fillRect(0, 0, 64, 64);
  }
  return tint(c, colour);
}

/** the streets' light: a warm line down each, and every lamp a point */
export function paintStreetLight(g: Ctx, plan: CityPlan, v: View, looks: Looks) {
  const l = lens(v);
  const { k } = v;
  for (const [kind, alpha, wide] of [["street", 0.06, 0.8], ["avenue", 0.12, 0.75], ["highway", 0.12, 0.8]] as const) {
    // one stroke for all of a kind, so a crossing isn't twice as bright
    const roads = plan.roads.filter((r) => r.kind === kind);
    if (!roads.length) continue;
    g.beginPath();
    for (const r of roads) r.line.forEach((p, i) => (i ? g.lineTo(l.x(p), l.y(p)) : g.moveTo(l.x(p), l.y(p))));
    g.globalAlpha = alpha;
    g.strokeStyle = looks.lamp;
    g.lineWidth = Math.max(0.6, roads[0].width * wide * k);
    g.stroke();
  }
  for (const a of plan.lands) if (a.kind === "square") {
    g.globalAlpha = 0.035;
    land(g, l, k, a, looks.lampWhite);
  }
  // each lamp a point in its own pool of light; no two quite as bright
  const warm = pool(looks.lamp);
  const white = pool(looks.lampWhite);
  const reach = 13 * k;
  const dot = Math.max(0.55, 0.42 * k);
  plan.lamps.forEach((p, i) => {
    const x = l.x(p);
    const y = l.y(p);
    if (x < -reach || y < -reach || x > v.w + reach || y > v.h + reach) return;
    const own = 0.55 + 0.45 * Math.sin(i * 12.9898 + p[0] * 0.013);
    const cool = i % 9 === 0;
    g.globalAlpha = 0.62 * own;
    g.drawImage(cool ? white : warm, x - reach, y - reach, reach * 2, reach * 2);
    g.globalAlpha = Math.min(1, 0.5 + own * 0.6);
    g.fillStyle = cool ? looks.lampWhite : looks.lamp;
    g.beginPath();
    g.arc(x, y, dot, 0, 6.284);
    g.fill();
  });
  g.globalAlpha = 1;
}

const surface = (w: number, h: number) => {
  const el = document.createElement("canvas");
  el.width = Math.max(1, Math.round(w));
  el.height = Math.max(1, Math.round(h));
  return el.getContext("2d")!;
};

/** the whole still picture, a step at a time */
export function* paint(c: Ctx, plan: CityPlan, v: View, looks: Looks, light: Light): Generator<void> {
  const look = looks[light];
  const night = light === "night";
  yield* paintGround(c, plan, v, look, light);
  if (!night) {
    paintTrees(c, plan, v, look, false);
    yield;
    yield* paintMasses(c, plan, v, looks, light, null);
    return;
  }
  paintTrees(c, plan, v, look, true);
  // the street light lies on the ground, under the roofs; the windows shine over everything
  const street = surface(v.w, v.h);
  paintStreetLight(street, plan, v, looks);
  yield;
  bloom(c, street.canvas, v, 1);
  yield;
  const windows = surface(v.w, v.h);
  yield* paintMasses(c, plan, v, looks, light, windows);
  bloom(c, windows.canvas, v, 0.75);
}

/** add a picture's lights with the glow round them: the picture itself, and itself made small and large again */
function bloom(c: Ctx, from: HTMLCanvasElement, v: View, strength: number) {
  c.save();
  c.globalCompositeOperation = "lighter";
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  c.drawImage(from, 0, 0);
  let src = from;
  for (const [div, alpha] of [[4, 0.55], [12, 0.5], [40, 0.5]] as const) {
    const s = surface(v.w / div, v.h / div);
    s.imageSmoothingQuality = "high";
    s.drawImage(src, 0, 0, s.canvas.width, s.canvas.height);
    c.globalAlpha = alpha * strength;
    c.drawImage(s.canvas, 0, 0, v.w, v.h);
    src = s.canvas;
  }
  c.restore();
}
