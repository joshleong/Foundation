/**
 * What a part of a building is made of. A citizen says "fins, 60 by 20, 44 high" (protocol cities.ts) and a planner
 * says "homes, 9 to 24 m": this turns either into the masses both drawings read, so a building is the same from above
 * (draw.ts) and standing beside it (scene3d.ts).
 *
 * The forms are Frontier's ten (its docs/CITIES.md, 2026-12-25, Josh: "more detail can be applied to the buildings …
 * see the future cities we are building in Frontier"): few shapes, large and calm, in pale mineral; the detail gathers
 * in the seams and leaves the faces empty; planted roofs, still water, one small hot note.
 *
 * Pure. Lengths are metres; x runs along a form's width, y along its depth, before its turn.
 */
import { turned, type CityPartShape, type CityUse } from "@foundation/protocol";

export type MassShape = "box" | "round" | "gable" | "dome" | "spire" | "shaft" | "blade" | "vault" | "drum" | "hoop";
/** what a mass's faces are: walls with windows, blank mineral, glazing, planting, still water, a dark seam, a lit one */
export type Skin = "wall" | "plain" | "glass" | "turf" | "pool" | "seam" | "hot";
export const SKINS: readonly Skin[] = ["wall", "plain", "glass", "turf", "pool", "seam", "hot"];

export interface Mass {
  shape: MassShape;
  skin: Skin;
  x: number;
  y: number;
  w: number;
  d: number;
  /** degrees clockwise */
  turn: number;
  z: number;
  h: number;
  /** 0 to 1: its own dice, for its roof's tone, its plant, its lit windows */
  seed: number;
  /** what it is part of: masses of one building are drawn together, lowest first */
  group: number;
  /** a citizen's landmark (its id); absent, a district's house */
  mark?: string;
  use: CityUse | "mark";
  /** a flat roof nothing stands on, so it carries its own plant */
  open?: true;
}
export interface Tree {
  x: number;
  y: number;
  r: number;
  tone: number;
  /** the roof or terrace it grows on, and whose it is; absent, the ground */
  z?: number;
  group?: number;
}

/** how wide a turned form is at a height, both as shares of its own: 1 at its widest */
export const PROFILE = {
  dome: (t: number) => Math.sqrt(Math.max(0, 1 - t * t)),
  drum: (t: number) => 0.8 + 0.2 * Math.pow(1 - t, 2.4),
  shaft: (t: number) => 0.27 - 0.09 * t + (t < 0.24 ? 0.73 * Math.pow(1 - t / 0.24, 2.6) : 0),
} as const;
export const isTurned = (s: MassShape): s is keyof typeof PROFILE => s in PROFILE;
/** a blade's top slopes from its full height at the back to this share of it at the front */
export const BLADE_FRONT = 0.78;

/** where a form stands, and what its masses share */
export type Lot = Pick<Mass, "x" | "y" | "w" | "d" | "h" | "z" | "turn" | "group" | "use" | "mark">;
export interface Raised {
  masses: Mass[];
  trees: Tree[];
}
type More = { shape?: MassShape; skin?: Skin; turn?: number; open?: true };

class Site {
  constructor(
    readonly lot: Lot,
    readonly roll: () => number,
    readonly out: Raised,
  ) {}
  at(x: number, y: number) {
    const [dx, dy] = turned(x, y, this.lot.turn);
    return { x: this.lot.x + dx, y: this.lot.y + dy };
  }
  /** a mass centred at (x, y) of the lot, `z` above the lot's own foot */
  put(x: number, y: number, z: number, w: number, d: number, h: number, more: More = {}) {
    const { group, use, mark } = this.lot;
    this.out.masses.push({ shape: more.shape ?? "box", skin: more.skin ?? "wall", ...this.at(x, y), w, d, h, z: this.lot.z + z, turn: this.lot.turn + (more.turn ?? 0), seed: this.roll(), group, use, ...(mark ? { mark } : {}), ...(more.open ? { open: true as const } : {}) });
  }
  tree(x: number, y: number, z: number, r: number) {
    this.out.trees.push({ ...this.at(x, y), r, tone: this.roll(), ...(this.lot.z + z > 0.5 ? { z: this.lot.z + z, group: this.lot.group } : {}) });
  }
  /** a planted bed, its curb showing round it, with trees along its longer side */
  garden(x: number, y: number, z: number, w: number, d: number, trees = Math.round((Math.max(w, d) / 9) * (0.6 + this.roll()))) {
    if (Math.min(w, d) < 1.6) return;
    this.put(x, y, z, w - 0.9, d - 0.9, 0.35, { skin: "turf" });
    const r = Math.min(2.9, Math.min(w, d) * 0.34);
    for (let i = 0; i < trees && r > 0.7; i++) {
      const t = (i + 0.3 + this.roll() * 0.4) / trees - 0.5;
      const o = (this.roll() - 0.5) * 0.3;
      this.tree(x + (w >= d ? t : o) * (w - 2 * r), y + (w >= d ? o : t) * (d - 2 * r), z + 0.3, r * (0.72 + this.roll() * 0.4));
    }
  }
}

/** a flat roof's own life: a garden, a pool, a light well or its plant */
function roof(s: Site, x: number, y: number, z: number, w: number, d: number) {
  if (Math.min(w, d) < 7) return;
  const pick = s.roll();
  if (pick < 0.44) s.garden(x - w * 0.12, y, z, w * 0.7, d * 0.82);
  else if (pick < 0.6) {
    s.put(x - w * 0.16, y, z, w * 0.44, d * 0.4, 0.25, { skin: "pool" });
    s.garden(x + w * 0.27, y, z, w * 0.3, d * 0.8);
  } else if (pick < 0.8) s.put(x, y, z, w * 0.52, d * 0.34, 1.1, { skin: "glass" });
}

/** steps up a slope: each level draws back from the one below and its terrace is planted. Homes, most of all */
function terrace(s: Site, w: number, d: number, h: number, levels = Math.max(2, Math.min(6, Math.round(h / 6.5)))) {
  const rise = h / levels;
  const step = (d * 0.62) / levels;
  for (let i = 0; i < levels; i++) {
    const deep = d - step * i;
    const wide = w * (1 - 0.07 * i * (i % 2 ? 1 : 0.6));
    const y = (step * i) / 2;
    s.put(0, y, rise * i, wide, deep, rise, i === levels - 1 ? { open: true } : {});
    if (i < levels - 1) s.garden(0, -d / 2 + step * (i + 0.5), rise * (i + 1), wide * 0.94, step);
  }
  roof(s, 0, (step * (levels - 1)) / 2, h, w * 0.8, d - step * (levels - 1));
}

/** two volumes, the upper thrown out over the lower, with a court and its water beside them */
function thrown(s: Site, w: number, d: number, h: number) {
  const side = s.roll() < 0.5 ? -1 : 1;
  const low = h * (0.46 + 0.1 * s.roll());
  s.put(side * w * 0.14, 0, 0, w * 0.7, d * 0.92, low);
  s.put(-side * w * 0.1, -d * 0.06, low, w * 0.74, d * 0.62, h - low, { open: true });
  s.garden(side * w * 0.38, 0, low, w * 0.2, d * 0.84, 1);
  if (w * 0.26 > 3) {
    s.put(-side * w * 0.36, d * 0.25, 0, w * 0.2, d * 0.34, 0.3, { skin: "pool" });
    s.tree(-side * w * 0.36, -d * 0.36, 0, Math.min(2.6, w * 0.12));
  }
  roof(s, -side * w * 0.1, -d * 0.06, h, w * 0.7, d * 0.58);
}

/** slabs laid one on another with a dark reveal between, each shifted a little from the last */
function laid(s: Site, w: number, d: number, h: number) {
  const n = Math.max(2, Math.min(5, Math.round(h / 9)));
  const gap = 0.9;
  const each = (h - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const z = i * (each + gap);
    const shift = i ? (s.roll() - 0.5) * 0.12 : 0;
    s.put(shift * w, -shift * d, z, w * (i ? 0.88 : 0.96), d * (i ? 0.86 : 0.96), each, i === n - 1 ? { open: true } : {});
    if (i < n - 1) s.put(0, 0, z + each, w * 0.74, d * 0.72, gap, { skin: "seam" });
  }
  roof(s, 0, 0, h, w * 0.8, d * 0.78);
}

/** homes hung over their gardens: a dark core on splayed legs, the floors stopping short of the ground */
function stack(s: Site, w: number, d: number, h: number) {
  const lift = Math.min(h * 0.32, 16);
  const leg = Math.max(0.9, Math.min(w, d) * 0.07);
  s.garden(0, 0, 0, w * 0.96, d * 0.96, 3);
  s.put(0, 0, 0, w * 0.2, d * 0.2, h - 2, { skin: "seam" });
  for (const x of [-1, 1]) for (const y of [-1, 1]) s.put(x * w * 0.3, y * d * 0.3, 0, leg, leg, lift, { shape: "round", skin: "plain" });
  const n = Math.max(2, Math.min(9, Math.round((h - lift) / 11)));
  const each = (h - lift) / n;
  for (let i = 0; i < n; i++) {
    const turn = i % 2;
    const [bw, bd] = turn ? [w * 0.7, d] : [w, d * 0.7];
    s.put(0, 0, lift + i * each, bw, bd, each - 0.7, i === n - 1 ? { open: true } : {});
    // what the floor below keeps clear of the one above is planted
    if (i) for (const o of [-1, 1]) s.garden(turn ? o * w * 0.43 : 0, turn ? 0 : o * d * 0.43, lift + i * each - 0.7, turn ? w * 0.13 : w * 0.62, turn ? d * 0.62 : d * 0.13, 1);
  }
  roof(s, 0, 0, h - 0.7, w * 0.7, d * 0.7);
}

/** tall blades in a row, high to low, with floors of light behind them */
function fins(s: Site, w: number, d: number, h: number) {
  const n = Math.max(3, Math.min(14, Math.round(w / 6.5)));
  const pitch = w / n;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * pitch - w / 2;
    const high = h * (1 - (0.5 * i) / Math.max(1, n - 1));
    s.put(x, 0, 0, Math.max(1.1, pitch * 0.24), d, high, { shape: "blade", skin: "plain" });
    if (i === n - 1) continue;
    const inner = high * 0.58;
    s.put(x + pitch / 2, d * 0.06, 0, pitch * 0.76, d * 0.64, inner, { skin: "glass" });
    s.garden(x + pitch / 2, d * 0.06, inner, pitch * 0.76, d * 0.6, 1);
  }
  s.put(-w / 2 + pitch * 0.5, -d * 0.5, h * 0.12, 0.35, 0.4, h * 0.62, { skin: "hot" });
}

/** a square opening stepped inwards: a door to a district */
function frame(s: Site, w: number, d: number, h: number) {
  const steps = 5;
  const deep = d / steps;
  for (let i = 0; i < steps; i++) {
    const y = -d / 2 + deep * (i + 0.5);
    const open = w * (0.8 - i * 0.085);
    const clear = h * (0.86 - i * 0.075);
    const post = (w - open) / 2;
    for (const o of [-1, 1]) s.put(o * (w - post) * 0.5, y, 0, post, deep, clear, { skin: "plain" });
    s.put(0, y, clear, w, deep, h - clear, { skin: "plain" });
  }
  s.put(0, 0, 0, w * 0.4, d, 0.25, { skin: "pool" });
  s.garden(0, 0, h, w * 0.86, d * 0.6);
}

/** a long white vault with round openings to the sky */
function vault(s: Site, w: number, d: number, h: number) {
  // its glazed ends stand a little proud of the shell that covers it
  s.put(0, 0, 0, w + 0.5, d * 0.86, h * 0.88, { shape: "vault", skin: "glass" });
  s.put(0, 0, 0, w, d, h, { shape: "vault", skin: "plain" });
  const ribs = Math.max(2, Math.round(w / 15));
  for (let i = 0; i <= ribs; i++) s.put((i / ribs - 0.5) * (w - 1), 0, 0, 1, d + 0.9, h + 0.45, { shape: "vault", skin: "plain" });
  const eye = Math.min(d * 0.34, (w / ribs) * 0.56);
  for (let i = 0; i < ribs; i++) {
    const x = ((i + 0.5) / ribs - 0.5) * (w - 1);
    s.put(x, 0, h - 1.3, eye * 1.2, eye * 1.2, 1.9, { shape: "round", skin: "plain" });
    s.put(x, 0, h - 1.2, eye, eye, 2, { shape: "round", skin: "glass" });
  }
}

/** a ribbed wall that sweeps out at its foot, with a park on top */
function drum(s: Site, w: number, d: number, h: number) {
  s.put(0, 0, 0, w, d, h, { shape: "drum", skin: "plain" });
  s.put(0, 0, h, w * 0.76, d * 0.76, 0.4, { shape: "round", skin: "turf" });
  s.put(0, 0, h + 0.1, w * 0.34, d * 0.34, 0.5, { shape: "round", skin: "pool" });
  const n = Math.max(5, Math.min(18, Math.round((w + d) / 9)));
  for (let i = 0; i < n; i++) {
    const a = ((i + s.roll() * 0.5) / n) * Math.PI * 2;
    const r = 0.28 + s.roll() * 0.05;
    s.tree(Math.cos(a) * w * r, Math.sin(a) * d * r, h + 0.4, Math.min(3.2, w * 0.055) * (0.75 + s.roll() * 0.5));
  }
}

/** a pale hoop standing on edge, trees at its foot */
function hoop(s: Site, w: number, d: number, h: number) {
  s.put(0, 0, 0, w, Math.min(d, Math.max(1.4, w * 0.13)), h, { shape: "hoop", skin: "plain" });
  const n = Math.max(2, Math.round(w / 6));
  for (let i = 0; i < n; i++) s.tree(((i + 0.5) / n - 0.5) * w * 0.72, (s.roll() - 0.5) * d * 0.7, 0, 1.8 + s.roll() * 1.6);
}

/** the white tower: a root, a shaft, one dark seam up it with a hot line inside, planted shelves */
function rise(s: Site, w: number, d: number, h: number) {
  s.put(0, 0, 0, w, d, h, { shape: "shaft", skin: "plain" });
  s.put(0, 0, h * 0.1, w * 0.045, d * 0.236, h * 0.88, { skin: "seam" });
  s.put(0, 0, h * 0.24, 0.5, d * 0.246, h * 0.4, { skin: "hot" });
  const shelves = Math.max(2, Math.min(7, Math.round(h / 34)));
  for (let i = 0; i < shelves; i++) {
    const z = h * (0.36 + (0.52 * i) / shelves);
    const wide = 0.52 - 0.13 * (i / shelves);
    const x = (i % 2 ? 1 : -1) * w * 0.08;
    s.put(x, 0, z, w * wide, d * wide, 1.3, { shape: "round", skin: "plain" });
    s.put(x, 0, z + 1.3, w * (wide - 0.03), d * (wide - 0.03), 0.3, { shape: "round", skin: "turf" });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4 + s.roll() * 0.1) * Math.PI * 2;
      s.tree(x + Math.cos(a) * w * wide * 0.38, Math.sin(a) * d * wide * 0.38, z + 1.5, Math.min(2.6, w * 0.045));
    }
  }
}

/** a pair of thin slabs with a lit seam between them */
function pair(s: Site, w: number, d: number, h: number) {
  const thick = d * 0.4;
  s.put(0, 0, 0, w, d, Math.min(8, h * 0.12));
  s.put(0, -(d - thick) / 2, 0, w * 0.94, thick, h, { open: true });
  s.put(-w * 0.05, (d - thick) / 2, 0, w * 0.84, thick, h * 0.84, { open: true });
  s.put(0, 0, 0, w * 0.76, d * 0.22, h * 0.8, { skin: "glass" });
  if (s.roll() < 0.3) s.put(w * 0.385, 0, 4, 0.3, d * 0.035, h * 0.72, { skin: "hot" });
  s.garden(-w * 0.05, (d - thick) / 2, h * 0.84, w * 0.8, thick * 0.9);
}

/** the masses a part of a landmark is made of */
export function raisePart(shape: CityPartShape, lot: Lot, roll: () => number, open: boolean, out: Raised): void {
  const s = new Site(lot, roll, out);
  const { w, d, h } = lot;
  switch (shape) {
    case "terrace": return terrace(s, w, d, h);
    case "stack": return stack(s, w, d, h);
    case "fins": return fins(s, w, d, h);
    case "frame": return frame(s, w, d, h);
    case "vault": return vault(s, w, d, h);
    case "drum": return drum(s, w, d, h);
    case "hoop": return hoop(s, w, d, h);
    case "rise": return rise(s, w, d, h);
    case "dome": {
      const rim = Math.min(w, d) > 12 ? 0.955 : 1;
      s.put(0, 0, 0, w * rim, d * rim, h, { shape: "dome", skin: "plain" });
      // its foot is a rim, and at its crown an eye to the sky
      if (rim < 1) {
        s.put(0, 0, 0, w, d, 0.8, { shape: "round", skin: "plain" });
        s.put(0, 0, h * 0.93, w * 0.3, d * 0.3, h * 0.07 + 0.7, { shape: "round", skin: "plain" });
        s.put(0, 0, h * 0.93, w * 0.23, d * 0.23, h * 0.07 + 0.9, { shape: "round", skin: "glass" });
      }
      return;
    }
    case "spire": return s.put(0, 0, 0, w, d, h, { shape: "spire", skin: "plain" });
    case "gable": return s.put(0, 0, 0, w, d, h, { shape: "gable" });
    default: {
      // a plain mass keeps its maker's size: a course at its foot and its head, and a roof that is lived on
      s.put(0, 0, 0, w, d, h, { shape, ...(open ? { open: true as const } : {}) });
      const flat = Math.min(w, d);
      if (h > 9 && flat > 9) s.put(0, 0, h - 1.5, w + 0.7, d + 0.7, 1.5, { shape, skin: "plain" });
      if (!open || flat < 9) return;
      if (shape === "round") {
        s.put(0, 0, h, w * 0.8, d * 0.8, 0.35, { shape: "round", skin: "turf" });
        for (let i = 0; i < 5; i++) s.tree(Math.cos(i * 1.257) * w * 0.27, Math.sin(i * 1.257) * d * 0.27, h + 0.3, Math.min(2.6, w * 0.08));
      } else if (h < 90) s.garden(0, 0, h, w * 0.84, d * 0.8);
    }
  }
}

/** a district's house, from its lot and its height. What kind it is follows from its own dice */
export function raiseHouse(lot: Lot, roll: () => number, out: Raised): void {
  const s = new Site(lot, roll, out);
  const { w, d, h, use } = lot;
  const kind = roll();
  if (use === "industry") {
    // plain slabs over one dark seam, light let in from above
    s.put(0, 0, 0, w, d, h * 0.42, { skin: "plain" });
    s.put(0, 0, h * 0.42, w * 0.95, d * 0.95, h * 0.1, { skin: "seam" });
    s.put(0, 0, h * 0.52, w, d, h * 0.48, { skin: "plain", open: true });
    const n = Math.max(2, Math.round(w / 9));
    if (kind < 0.7) for (let i = 0; i < n; i++) s.put(((i + 0.5) / n - 0.5) * w * 0.88, 0, h, (w / n) * 0.42, d * 0.78, 1.4, { skin: "glass" });
    else s.garden(0, 0, h, w * 0.86, d * 0.8);
    return;
  }
  if (h < 13) return kind < 0.55 ? thrown(s, w, d, h) : terrace(s, w, d, h, 2);
  if (h < 42) return kind < 0.4 ? terrace(s, w, d, h) : kind < 0.72 ? laid(s, w, d, h) : kind < 0.88 ? thrown(s, w, d, h) : stack(s, w, d, h);
  if (kind < 0.34) return pair(s, w, d, h);
  if (kind < 0.62) return stack(s, w, d, h);
  if (kind < 0.76) {
    // a slim round tower on a planted podium
    const r = Math.min(w, d) * 0.72;
    const foot = Math.min(12, h * 0.2);
    s.put(0, 0, 0, w, d, foot);
    s.garden(0, 0, foot, w * 0.94, d * 0.94);
    s.put(0, 0, foot, r, r, h * 0.72, { shape: "round" });
    s.put(0, 0, foot + h * 0.72, r * 0.9, r * 0.9, 1.6, { shape: "round", skin: "seam" });
    s.put(0, 0, foot + h * 0.72 + 1.6, r, r, h * 0.28 - foot - 1.6, { shape: "round", open: true });
    s.put(0, 0, h, r * 0.8, r * 0.8, 0.35, { shape: "round", skin: "turf" });
    return;
  }
  // it steps back as it climbs, every step planted
  const steps = h > 90 ? 4 : 3;
  let z = 0;
  let k = 1;
  for (let i = 0; i < steps; i++) {
    const high = i === steps - 1 ? h - z : i ? ((h - z) / (steps - i)) * 1.15 : Math.min(h * 0.22, 18);
    s.put(0, 0, z, w * k, d * k, high, i === steps - 1 ? { open: true } : {});
    z += high;
    const next = k * 0.78;
    if (i < steps - 1) for (const o of [-1, 1]) s.garden(o * w * ((k + next) / 4), 0, z, w * ((k - next) / 2), d * k * 0.9, 2);
    k = next;
  }
  roof(s, 0, 0, h, w * k * 1.2, d * k * 1.2);
}
