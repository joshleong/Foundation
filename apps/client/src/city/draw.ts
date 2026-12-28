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
import { BLADE_FRONT, isTurned, PROFILE } from "./forms";
import { dice, hash, type CityPlan, type Mass, type Road, type Tree } from "./plan";

const NAMES = [
  "ground", "contour", "pave", "street", "avenue", "highway", "mark", "water", "water-deep", "shore", "park", "park-2", "square", "tree", "tree-2",
  "roof-0", "roof-1", "roof-2", "roof-3", "tile-0", "tile-1", "tile-2", "mark-roof", "wall", "wall-2", "glass", "turf", "turf-2", "pool", "seam", "hot", "plant", "ink", "shadow", "car", "car-2",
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
  if (m.shape !== "round" && !isTurned(m.shape)) return rectAt(m.x, m.y, m.w * grow, m.d * grow, m.turn);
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
export function* paintGround(c: Ctx, plan: CityPlan, v: View, look: Look, light: Light, open = false): Generator<void> {
  const l = lens(v);
  const { k } = v;
  const night = light === "night";
  if (!open) {
    c.fillStyle = look.ground;
    c.fillRect(0, 0, v.w, v.h);
  }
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

const reachOf = (m: Mass) => Math.max(m.w, m.d) / 2 + m.h + m.z;
const TOP: Record<Mass["skin"], keyof Look | null> = { wall: null, plain: null, glass: "glass", turf: "turf", pool: "pool", seam: "seam", hot: "hot" };

/** every mass, the far ones first, each with its walls that face the camera, its roof, and what grows on it */
function* paintMasses(c: Ctx, plan: CityPlan, v: View, looks: Looks, light: Light, lights: Ctx | null): Generator<void> {
  const l = lens(v);
  const { k } = v;
  const look = looks[light];
  const night = light === "night";
  const halfW = v.w / 2 / k;
  const halfH = v.h / 2 / k;
  // a detail smaller than a pixel is left out: from far off a building is its few large shapes
  const seen = plan.masses.filter((m) => Math.abs(m.x - v.cx) < halfW + reachOf(m) && Math.abs(m.y - v.cy) < halfH + reachOf(m) && (k * Math.min(m.w, m.d) > 0.9 || k * m.h > 9));
  // a building's masses stand together: ordered by where its first one is, then from the ground up, the far side first
  const first = new Map<number, number>();
  const tops = new Map<number, number>();
  for (const m of seen) {
    if (!first.has(m.group)) first.set(m.group, Math.hypot(m.x - v.cx, m.y - v.cy));
    tops.set(m.group, Math.max(tops.get(m.group) ?? 0, m.z + m.h));
  }
  type Item = { group: number; z: number; far: number; m?: Mass; t?: Tree };
  const items: Item[] = seen.map((m) => ({ group: m.group, z: m.z, far: Math.hypot(m.x - v.cx, m.y - v.cy), m }));
  for (const t of plan.trees) if (t.z !== undefined && first.has(t.group!) && t.r * k > 0.7) items.push({ group: t.group!, z: t.z, far: 0, t });
  const order = (a: Item, b: Item) => first.get(b.group)! - first.get(a.group)! || a.group - b.group || a.z - b.z || b.far - a.far;
  const low = items.filter((m) => tops.get(m.group)! < 34).sort(order);
  const high = items.filter((m) => tops.get(m.group)! >= 34).sort(order);

  const px = (p: Pt, z: number): Pt => [l.x(p, z), l.y(p, z)];
  const trace = (g: Ctx, pts: readonly Pt[]) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  };
  /** a point of a mass, from its own middle */
  const own = (m: Mass) => {
    const a = (m.turn * Math.PI) / 180;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    return (x: number, y: number): Pt => [m.x + x * cos - y * sin, m.y + x * sin + y * cos];
  };
  const hoopLine = (m: Mass): Array<[Pt, number]> => {
    const at = own(m);
    return Array.from({ length: 41 }, (_, i) => {
      const a = (i / 40) * Math.PI * 2;
      return [at(Math.cos(a) * m.w * 0.455, 0), m.z + m.h * (0.5 + 0.455 * Math.sin(a))];
    });
  };
  const heights = (m: Mass) => (m.shape === "blade" ? [1, 1, BLADE_FRONT, BLADE_FRONT] : [1, 1, 1, 1]);

  /** what a mass keeps the sun from, on a floor at `floor` */
  const shade = (m: Mass, floor: number, most = Infinity): Pt[] => {
    const z0 = Math.max(0, m.z - floor);
    const z1 = Math.min(most, m.z + m.h - floor);
    const cast = (pts: readonly Pt[], z: number) => pts.map(([x, y]): Pt => [x + SUN[0] * z, y + SUN[1] * z]);
    if (m.shape === "spire") return hull([...cast(footOf(m), z0), ...cast([[m.x, m.y]], z1)]);
    if (isTurned(m.shape)) return hull([0, 0.2, 0.5, 0.8, 0.97].flatMap((t) => cast(footOf(m, PROFILE[m.shape as "dome"](t)), z0 + (z1 - z0) * t)));
    if (m.shape === "vault") {
      const at = own(m);
      return hull([...cast(footOf(m), z0), ...[-0.35, 0, 0.35].flatMap((y) => cast([at(-m.w / 2, y * m.d), at(m.w / 2, y * m.d)], z0 + (z1 - z0) * (y ? 0.71 : 1)))]);
    }
    const foot = footOf(m);
    const hs = heights(m);
    return hull([...cast(foot, z0), ...foot.map(([x, y], i): Pt => { const z = z0 + (z1 - z0) * (hs[i] ?? 1); return [x + SUN[0] * z, y + SUN[1] * z]; })]);
  };
  const shadows = (list: Item[], alpha: number) => {
    if (night) return;
    c.save();
    c.fillStyle = c.strokeStyle = look.shadow;
    c.globalAlpha = alpha;
    c.beginPath();
    for (const { m } of list) if (m && m.shape !== "hoop" && m.h > 1.6 && m.skin !== "hot") {
      if (m.shape === "shaft") poly(c, l, hull([...footOf(m, 0.3), ...footOf(m, 0.2).map(([x, y]): Pt => [x + SUN[0] * m.h, y + SUN[1] * m.h])]));
      poly(c, l, m.shape === "shaft" ? shade({ ...m, h: m.h * 0.2 }, 0) : shade(m, 0));
    }
    c.fill();
    c.lineWidth = 1;
    for (const { m } of list) if (m?.shape === "hoop") {
      c.beginPath();
      hoopLine(m).forEach(([p, z], i) => { const q: Pt = [p[0] + SUN[0] * z, p[1] + SUN[1] * z]; return i ? c.lineTo(l.x(q), l.y(q)) : c.moveTo(l.x(q), l.y(q)); });
      c.lineWidth = Math.max(0.8, m.d * k);
      c.stroke();
    }
    c.restore();
  };

  /** light from the sun on a face that looks along (nx, ny) and up by nz: 0 in its own shade, 1 square to it */
  const sunOn = (nx: number, ny: number, nz: number) => Math.max(0, Math.min(1, 0.34 + 0.42 * nz + (-(nx * SUN[0] + ny * SUN[1]) / 0.622) * 0.5));
  const tone = (g: Ctx, light01: number) => {
    // the wall in its shade, and as much of the sunlit wall over it as the light it has
    g.fillStyle = look["wall-2"];
    g.fill();
    g.globalAlpha = light01;
    g.fillStyle = look["mark-roof"];
    g.fill();
    g.globalAlpha = 1;
  };
  const roofOf = (m: Mass): string => {
    const t = TOP[m.skin];
    if (t) return look[t === "turf" && m.seed > 0.5 ? "turf-2" : t];
    return m.mark ? look["mark-roof"] : look[`roof-${Math.floor(m.seed * 3.99)}` as keyof Look];
  };

  /** the flat tops of the building being drawn: what stands on one shades it */
  let decks: Array<{ foot: Pt[]; z: number }> = [];
  let group = -1;

  const tree = (t: Tree) => {
    const z = t.z ?? 0;
    const x = l.x([t.x, t.y], z + t.r * 1.4);
    const y = l.y([t.x, t.y], z + t.r * 1.4);
    const r = t.r * k;
    const blob = (dx: number, dy: number, s: number, colour: string, alpha = 1) => {
      c.beginPath();
      c.arc(x + dx * r, y + dy * r, r * s, 0, 6.284);
      c.fillStyle = colour;
      c.globalAlpha = alpha;
      c.fill();
    };
    if (!night) blob(0.5, 0.4, 1.02, look.shadow, 0.25);
    blob(0, 0, 1, look.tree);
    if (r > 1.6) blob(-0.24, -0.2, 0.66, look["tree-2"]);
    if (r > 4 && !night) blob(-0.36, -0.34, 0.32, look.turf, 0.8);
    c.globalAlpha = 1;
  };

  const draw = (m: Mass) => {
    if (m.group !== group) {
      group = m.group;
      decks = [];
    }
    const roll = dice(Math.floor(m.seed * 1e9) + m.group);
    const base = footOf(m);
    const fine = k * Math.min(m.w, m.d) > 7;
    const curved = isTurned(m.shape) || m.shape === "vault";
    const eaves = m.shape === "gable" ? m.z + m.h * 0.62 : curved || m.shape === "spire" || m.shape === "hoop" ? m.z : m.z + m.h;
    const edge = (alpha = night ? 0.5 : 0.26) => {
      c.strokeStyle = look.ink;
      c.globalAlpha = alpha;
      c.lineWidth = Math.min(0.8, 0.5 * Math.max(0.8, k));
      c.stroke();
      c.globalAlpha = 1;
    };

    // its shade on the roof it stands on
    if (!night && m.z > 1 && m.h > 0.9 && k > 0.6 && m.shape !== "hoop") {
      const under = decks.filter((d) => Math.abs(d.z - m.z) < 0.6);
      if (under.length) {
        c.save();
        c.beginPath();
        for (const d of under) poly(c, l, d.foot, d.z);
        c.clip();
        c.beginPath();
        poly(c, l, shade(m, m.z, 16), m.z);
        c.fillStyle = look.shadow;
        c.globalAlpha = 0.24;
        c.fill();
        c.restore();
      }
    }
    if (lights && m.shape !== "hoop") {
      // it hides the lights behind it
      lights.globalCompositeOperation = "destination-out";
      lights.globalAlpha = 1;
      const rings = isTurned(m.shape) ? [0, 0.12, 0.3, 0.6, 1].flatMap((t) => footOf(m, PROFILE[m.shape as "dome"](t)).map((p) => px(p, m.z + m.h * t))) : [...base.map((p) => px(p, m.z)), ...base.map((p) => px(p, eaves))];
      if (m.shape === "shaft") for (const [a, b] of [[0, 0.24], [0.2, 1]]) trace(lights, hull([a, b].flatMap((t) => footOf(m, PROFILE.shaft(t)).map((p) => px(p, m.z + m.h * t))))), lights.fill();
      else trace(lights, hull(rings)), lights.fill();
      lights.globalCompositeOperation = "source-over";
      if (m.mark && m.skin !== "seam" && m.skin !== "turf") {
        // a landmark is floodlit
        lights.beginPath();
        poly(lights, l, base, eaves);
        lights.fillStyle = lights.strokeStyle = looks.lampWhite;
        lights.globalAlpha = curved || m.shape === "spire" ? 0.2 : 0.07;
        lights.fill();
        if (Math.min(m.w, m.d) > 6 && !curved) {
          lights.globalAlpha = 0.42;
          lights.lineWidth = Math.max(0.5, 0.35 * k);
          lights.stroke();
        }
        lights.globalAlpha = 1;
      }
    }

    if (m.shape === "hoop") {
      const line = hoopLine(m);
      const stroke = (from: number, to: number, colour: string, wide: number) => {
        c.beginPath();
        for (let i = from; i <= to; i++) { const q = px(...line[i]); if (i === from) c.moveTo(...q); else c.lineTo(...q); }
        c.strokeStyle = colour;
        c.lineWidth = Math.max(0.8, m.d * k * wide);
        c.stroke();
      };
      c.lineCap = "butt";
      stroke(20, 40, look["wall-2"], 1);
      stroke(0, 20, look.wall, 1.05);
      stroke(1, 19, look["mark-roof"], 0.72);
      if (lights) {
        lights.beginPath();
        line.slice(0, 21).forEach(([p, z], i) => (i ? lights.lineTo(...px(p, z)) : lights.moveTo(...px(p, z))));
        lights.strokeStyle = looks.lampWhite;
        lights.globalAlpha = 0.4;
        lights.lineWidth = Math.max(0.6, 0.6 * k);
        lights.stroke();
        lights.globalAlpha = 1;
      }
      return;
    }

    if (isTurned(m.shape)) {
      // turned on a wheel: ring by ring from its foot, light on the side to the sun
      const at = PROFILE[m.shape];
      const steps = m.shape === "shaft" ? [0, 0.03, 0.07, 0.12, 0.18, 0.25, 0.45, 0.7, 1] : m.shape === "drum" ? [0, 0.12, 0.3, 0.55, 1] : [0, 0.25, 0.47, 0.66, 0.81, 0.91, 0.97, 1];
      for (let i = 1; i < steps.length; i++) {
        const [t0, t1] = [steps[i - 1], steps[i]];
        const [r0, r1] = [at(t0), Math.max(0.02, at(t1))];
        const lower = footOf(m, r0).map((p) => px(p, m.z + m.h * t0));
        const upper = footOf(m, r1).map((p) => px(p, m.z + m.h * t1));
        const mid: Pt = [(l.x([m.x, m.y], m.z + m.h * t0) + l.x([m.x, m.y], m.z + m.h * t1)) / 2, (l.y([m.x, m.y], m.z + m.h * t0) + l.y([m.x, m.y], m.z + m.h * t1)) / 2];
        const reach = (Math.max(m.w, m.d) / 2) * r0 * k;
        // how far this ring's face looks up
        const up = Math.atan2((r0 - r1) * m.w * 0.5, (t1 - t0) * m.h) / (Math.PI / 2);
        const g = c.createLinearGradient(mid[0] - reach * 0.8, mid[1] - reach * 0.6, mid[0] + reach * 0.8, mid[1] + reach * 0.6);
        g.addColorStop(0, look["mark-roof"]);
        g.addColorStop(0.45 + 0.35 * up, look.wall);
        g.addColorStop(1, look["wall-2"]);
        trace(c, hull([...lower, ...upper]));
        c.fillStyle = g;
        c.fill();
        // its ribs, where it is near enough to have them
        const ribs = m.shape === "dome" ? 16 : m.shape === "drum" ? 40 : 10;
        if ((reach * 6.28) / ribs > 3.4) {
          c.beginPath();
          for (let q = 0; q < ribs; q++) {
            const n = Math.floor((q / ribs) * lower.length);
            const [a, b] = [lower[n], upper[n]];
            c.moveTo(...a);
            c.lineTo(...b);
          }
          edge(night ? 0.34 : 0.15);
        }
      }
      if (m.shape !== "dome") {
        c.beginPath();
        poly(c, l, footOf(m, at(1)), m.z + m.h);
        c.fillStyle = look["mark-roof"];
        c.fill();
        if (fine) edge();
        decks.push({ foot: footOf(m, at(1)), z: m.z + m.h });
      }
      return;
    }

    if (m.shape === "vault") {
      const at = own(m);
      const n = 11;
      const arch = (i: number): [number, number] => [-Math.cos((i / n) * Math.PI) * m.d * 0.5, m.z + Math.sin((i / n) * Math.PI) * m.h];
      const glass = m.skin === "glass";
      for (const e of [-1, 1]) {
        trace(c, Array.from({ length: n + 1 }, (_, i) => { const [y, z] = arch(i); return px(at((e * m.w) / 2, y), z); }));
        c.fillStyle = glass ? look.glass : look["wall-2"];
        c.fill();
        if (glass && lights) {
          trace(lights, Array.from({ length: n + 1 }, (_, i) => { const [y, z] = arch(i); return px(at((e * m.w) / 2, y), z); }));
          lights.fillStyle = looks.window;
          lights.globalAlpha = 0.7;
          lights.fill();
          lights.globalAlpha = 1;
        }
      }
      const a = (m.turn * Math.PI) / 180;
      // from both feet up to the crown
      for (let q = 0; q < n; q++) {
        const i = q % 2 ? n - 1 - (q >> 1) : q >> 1;
        const [y0, z0] = arch(i);
        const [y1, z1] = arch(i + 1);
        const f = ((i + 0.5) / n) * Math.PI;
        const ny = -Math.cos(f);
        trace(c, [px(at(-m.w / 2, y0), z0), px(at(m.w / 2, y0), z0), px(at(m.w / 2, y1), z1), px(at(-m.w / 2, y1), z1)]);
        if (glass) {
          c.fillStyle = look.glass;
          c.fill();
        } else tone(c, sunOn(-Math.sin(a) * ny, Math.cos(a) * ny, Math.sin(f)));
      }
      return;
    }

    // walls: those that face the camera, which is over the middle of the view
    const hs = heights(m);
    if (eaves - m.z > 0.6 && (eaves - m.z) * k > 0.8) {
      const n = base.length;
      const topOf = (i: number) => m.z + (eaves - m.z) * (hs[i] ?? 1);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const a = base[i];
        const b = base[j];
        const nx = b[1] - a[1];
        const ny = a[0] - b[0];
        if (nx * (v.cx - (a[0] + b[0]) / 2) + ny * (v.cy - (a[1] + b[1]) / 2) <= 0) continue;
        const len = Math.hypot(nx, ny) || 1;
        const [x0, y0] = px(a, m.z);
        const [x1, y1] = px(b, m.z);
        const [x2, y2] = px(b, topOf(j));
        const [x3, y3] = px(a, topOf(i));
        trace(c, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]);
        const sun = sunOn(nx / len, ny / len, 0);
        if (m.skin === "wall" || m.skin === "plain") tone(c, sun * 0.85);
        else {
          c.fillStyle = roofOf(m);
          c.fill();
        }
        const deep = Math.max(Math.hypot(x3 - x0, y3 - y0), Math.hypot(x2 - x1, y2 - y1));
        const floors = Math.max(1, Math.round((eaves - m.z) / 3.6));
        const wide = Math.hypot(x1 - x0, y1 - y0);
        const each = deep / floors;
        const level = (g: Ctx, t: number) => {
          g.moveTo(x0 + (x3 - x0) * t, y0 + (y3 - y0) * t);
          g.lineTo(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
        };
        if (!night && (m.skin === "wall" || m.skin === "glass") && each > 1.1 && wide > 3) {
          // floor by floor: a band of glazing, and close to, its bays
          c.save();
          c.beginPath();
          for (let q = 0; q < floors; q++) level(c, (q + 0.52) / floors);
          c.strokeStyle = m.skin === "wall" ? look.glass : look["mark-roof"];
          c.globalAlpha = m.skin === "wall" ? 0.5 + 0.35 * (1 - sun) : 0.28;
          c.lineWidth = m.skin === "wall" ? each * 0.46 : Math.max(0.4, each * 0.08);
          const bay = (wide / Math.max(1, Math.round(len / 4.2))) * 1;
          if (m.skin === "wall" && bay > 3) {
            const slim = m.seed > 0.5 ? 0.86 : 0.62;
            c.setLineDash([bay * slim, bay * (1 - slim)]);
            c.lineDashOffset = (-bay * (1 - slim)) / 2;
          }
          c.stroke();
          c.restore();
        }
        if (!night && deep > 5) {
          // it is darker toward its foot, where the ground keeps the sky from it
          const g = c.createLinearGradient((x0 + x1) / 2, (y0 + y1) / 2, (x2 + x3) / 2, (y2 + y3) / 2);
          g.addColorStop(0, look.shadow);
          g.addColorStop(0.55, "transparent");
          trace(c, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]);
          c.globalAlpha = 0.16;
          c.fillStyle = g;
          c.fill();
          c.globalAlpha = 1;
        }
        if (lights && m.skin === "glass") {
          trace(lights, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]);
          lights.fillStyle = m.seed > 0.7 ? looks.windowCool : looks.window;
          lights.globalAlpha = 0.34;
          lights.fill();
          lights.beginPath();
          for (let q = 0; q < floors; q++) level(lights, (q + 0.5) / floors);
          lights.strokeStyle = lights.fillStyle;
          lights.globalAlpha = 0.5;
          lights.lineWidth = Math.max(0.5, each * 0.4);
          lights.stroke();
          lights.globalAlpha = 1;
        }
        if (lights && m.skin === "wall") {
          const cols = Math.max(1, Math.floor(len / 4.2));
          const share = m.use === "work" || m.mark ? 0.6 : m.use === "industry" ? 0.18 : 0.38;
          const size = Math.max(0.55, Math.min(1.7, k * 1.35));
          const skip = Math.max(1, Math.ceil(floors / Math.max(1, deep / 1.2)));
          for (let q = 0; q < floors; q += skip)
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

    if (m.shape === "gable") {
      // two slopes from a ridge along its longer side, the sunny one lighter
      const [p0, p1, p2, p3] = base;
      const longX = m.w >= m.d;
      const e0: Pt = longX ? [(p0[0] + p3[0]) / 2, (p0[1] + p3[1]) / 2] : [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
      const e1: Pt = longX ? [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2] : [(p3[0] + p2[0]) / 2, (p3[1] + p2[1]) / 2];
      const top = m.z + m.h;
      const sides: Array<[Pt, Pt]> = longX ? [[p0, p1], [p3, p2]] : [[p0, p3], [p1, p2]];
      const long = Math.max(m.w, m.d);
      sides.forEach(([a, b]) => {
        const out: Pt = [(a[0] + b[0]) / 2 - (e0[0] + e1[0]) / 2, (a[1] + b[1]) / 2 - (e0[1] + e1[1]) / 2];
        const [qa, qb, r1, r0] = [px(a, eaves), px(b, eaves), px(e1, top), px(e0, top)];
        trace(c, [qa, qb, r1, r0]);
        c.fillStyle = look[`tile-${Math.floor(m.seed * 2.99)}` as keyof Look];
        c.fill();
        if (out[0] * SUN[0] + out[1] * SUN[1] > 0) {
          c.fillStyle = look.shadow;
          c.globalAlpha = 0.2;
          c.fill();
          c.globalAlpha = 1;
        }
        if (!fine) return;
        edge();
        // a rooflight each few metres, and the seams of the sheet between them
        const n = Math.max(2, Math.round(long / 7));
        const on = (u: number, w: number): Pt => { const x = qa[0] + (qb[0] - qa[0]) * u, y = qa[1] + (qb[1] - qa[1]) * u, X = r0[0] + (r1[0] - r0[0]) * u, Y = r0[1] + (r1[1] - r0[1]) * u; return [x + (X - x) * w, y + (Y - y) * w]; };
        c.beginPath();
        for (let i = 1; i < n * 2; i++) {
          c.moveTo(...on(i / n / 2, 0));
          c.lineTo(...on(i / n / 2, 1));
        }
        edge(night ? 0.3 : 0.1);
        for (let i = 0; i < n; i++) {
          const [u0, u1] = [(i + 0.3) / n, (i + 0.7) / n];
          for (const g of lights ? [c, lights] : [c]) {
            trace(g, [on(u0, 0.35), on(u1, 0.35), on(u1, 0.72), on(u0, 0.72)]);
            g.fillStyle = g === lights ? looks.window : look.glass;
            g.globalAlpha = g === lights ? 0.4 : 0.85;
            g.fill();
            g.globalAlpha = 1;
          }
        }
      });
      return;
    }
    if (m.shape === "spire") {
      const top = px([m.x, m.y], m.z + m.h);
      base.forEach((a, i) => {
        const b = base[(i + 1) % base.length];
        trace(c, [px(a, m.z), px(b, m.z), top]);
        const [nx, ny] = [b[1] - a[1], a[0] - b[0]];
        tone(c, sunOn(nx / Math.hypot(nx, ny), ny / Math.hypot(nx, ny), 0.4));
      });
      return;
    }

    // a flat top: its deck inside its parapet
    trace(c, base.map((p, i) => px(p, m.z + m.h * (hs[i] ?? 1))));
    c.fillStyle = roofOf(m);
    c.fill();
    if (lights && (m.skin === "glass" || m.skin === "hot")) {
      trace(lights, base.map((p) => px(p, eaves)));
      lights.fillStyle = m.skin === "hot" ? look.hot : looks.window;
      lights.globalAlpha = m.skin === "hot" ? 1 : 0.5;
      lights.fill();
      lights.globalAlpha = 1;
    }
    if (m.skin !== "wall" && m.skin !== "plain") {
      if (m.skin === "pool" && !night && k * Math.min(m.w, m.d) > 3) {
        // the sky on still water
        const at = own(m);
        c.beginPath();
        c.moveTo(...px(at(-m.w * 0.36, -m.d * 0.12), eaves));
        c.lineTo(...px(at(m.w * 0.1, -m.d * 0.3), eaves));
        c.strokeStyle = look["mark-roof"];
        c.globalAlpha = 0.55;
        c.lineWidth = Math.max(0.5, 0.4 * k);
        c.stroke();
        c.globalAlpha = 1;
      }
      if (fine) edge(0.14);
      return;
    }
    decks.push({ foot: base, z: m.z + m.h });
    if (!fine) return;
    edge();
    if (m.shape === "blade") return;
    c.beginPath();
    poly(c, l, footOf(m, 1 - 1.8 / Math.min(m.w, m.d)), eaves);
    c.strokeStyle = look.plant;
    c.lineWidth = Math.max(0.35, 0.35 * k);
    c.stroke();
    if (night && lights && m.z + m.h > 70 && m.open) {
      lights.fillStyle = looks.beacon;
      const s = Math.max(1.4, 2.4 * Math.min(1, k));
      lights.fillRect(l.x([m.x, m.y], eaves) - s / 2, l.y([m.x, m.y], eaves) - s / 2, s, s);
    }
    // what every roof has: a stair head, and what cools the house
    if (!m.open || k * Math.min(m.w, m.d) < 14) return;
    const at = own(m);
    const [sx, sy] = [m.seed > 0.5 ? 0.36 : -0.36, roll() > 0.5 ? 0.34 : -0.34];
    for (let i = 0; i < 3; i++) {
      const q = at(m.w * sx * (1 - i * 0.24), m.d * sy);
      const s = i ? 1.7 : 2.8;
      draw({ ...m, shape: "box", skin: "plain", x: q[0], y: q[1], w: s, d: i ? 1.7 : 3.6, z: m.z + m.h, h: i ? 1 : 2.4, seed: 0.4, open: undefined });
    }
  };

  let n = 0;
  for (const [list, alpha, each] of [[low, 0.27, 70], [high, 0.3, 50]] as const) {
    shadows(list, alpha);
    yield;
    for (const i of list) {
      if (i.m) draw(i.m);
      else tree(i.t!);
      if (++n % each === 0) yield;
    }
  }
}

function paintTrees(c: Ctx, plan: CityPlan, v: View, look: Look, night: boolean) {
  const l = lens(v);
  const { k } = v;
  const list = plan.trees.filter((t) => t.z === undefined && Math.abs(t.x - v.cx) * k < v.w / 2 + 12 && Math.abs(t.y - v.cy) * k < v.h / 2 + 12);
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

/**
 * How much of a city's ground is there, for one that lies in its section with no card round it (2026-12-25, Josh:
 * "they can just live in the sections"): all of it where something was made, gone a little way beyond, and gone at the
 * ground's own edge, but for a road that goes on to another city.
 */
export function groundMask(plan: CityPlan, v: View, on: { road: boolean; rail: boolean }): HTMLCanvasElement {
  const div = Math.max(1, v.w / 400);
  const small: View = { ...v, k: v.k / div, w: v.w / div, h: v.h / div };
  const c = surface(small.w, small.h);
  const l = lens(small);
  const { k } = small;
  c.lineJoin = c.lineCap = "round";
  const REACH = 40;
  const lay = (pts: readonly Pt[], width: number, fill: boolean) => {
    path(c, l, pts);
    if (fill) {
      c.closePath();
      c.fill();
    }
    c.lineWidth = width * k;
    c.stroke();
  };
  for (const d of plan.districts) lay(d.shape, REACH * 2, true);
  for (const a of plan.lands) lay(a.shape, (a.width ?? 0) + REACH * 1.6, !a.width);
  for (const r of plan.roads) if (r.kind !== "street") lay(r.line, r.width + REACH * 1.6, false);
  for (const m of plan.masses) if (m.mark && !m.z) lay(footOf(m), REACH * 2, true);
  if (!plan.lands.length && !plan.roads.length && !plan.masses.length) {
    // nobody has built yet: a clearing in the middle, enough to see that there is ground
    c.beginPath();
    c.ellipse(small.w / 2, small.h / 2, small.w * 0.3, small.h * 0.3, 0, 0, 6.284);
    c.fill();
  }
  const soft = surface(small.w, small.h);
  soft.imageSmoothingQuality = "high";
  let from = c.canvas;
  for (const n of [4, 9]) {
    const s = surface(small.w / n, small.h / n);
    s.imageSmoothingQuality = "high";
    s.drawImage(from, 0, 0, s.canvas.width, s.canvas.height);
    from = s.canvas;
  }
  soft.drawImage(from, 0, 0, small.w, small.h);
  // and its own edge wanders, as a coast does, so no two sides end on a line
  const rim = surface(small.w, small.h);
  const seed = (hash(plan.id) % 628) / 100;
  const N = 160;
  path(rim, l, Array.from({ length: N }, (_, i): Pt => {
    const a = (i / N) * Math.PI * 2;
    const wave = 0.5 + 0.22 * Math.sin(a * 5 + seed) + 0.17 * Math.sin(a * 9 + seed * 2.3) + 0.11 * Math.sin(a * 17 + seed * 4.1);
    const inset = 1 - 0.1 - 0.06 * wave;
    // a rounded oblong: round at its corners, straight along its sides
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const r = Math.pow(Math.abs(cos) ** 5 + Math.abs(sin) ** 5, -1 / 5);
    return [CITY_W / 2 + (CITY_W / 2) * inset * r * cos, CITY_H / 2 + (CITY_H / 2) * inset * r * sin];
  }));
  rim.fill();
  const far = surface(small.w / 14, small.h / 14);
  far.imageSmoothingQuality = "high";
  far.drawImage(rim.canvas, 0, 0, far.canvas.width, far.canvas.height);
  soft.globalCompositeOperation = "destination-in";
  soft.drawImage(far.canvas, 0, 0, small.w, small.h);
  soft.globalCompositeOperation = "source-over";
  soft.lineJoin = "round";
  for (const r of plan.roads) if (r.kind === "rail" ? on.rail : r.kind === "highway" && on.road) {
    path(soft, l, r.line);
    soft.lineWidth = (r.width + 3) * k;
    soft.stroke();
  }
  return soft.canvas;
}

/** the whole still picture, a step at a time; given a mask, only as much of it as that leaves */
export function* paint(c: Ctx, plan: CityPlan, v: View, looks: Looks, light: Light, mask?: HTMLCanvasElement): Generator<void> {
  yield* paintAll(c, plan, v, looks, light, Boolean(mask));
  if (!mask) return;
  c.globalCompositeOperation = "destination-in";
  c.imageSmoothingQuality = "high";
  c.drawImage(mask, 0, 0, v.w, v.h);
  c.globalCompositeOperation = "source-over";
}
function* paintAll(c: Ctx, plan: CityPlan, v: View, looks: Looks, light: Light, open: boolean): Generator<void> {
  const look = looks[light];
  const night = light === "night";
  yield* paintGround(c, plan, v, look, light, open);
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
