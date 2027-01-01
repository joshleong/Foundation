/**
 * A building with its roof off: the same building raised again and cut at the height of a head (Site.cut), and what is
 * in its rooms, by what it is for. Homes have somewhere to sleep, to eat and to make things; a workshop its benches and
 * machines; a library its shelves; a station its counter. Its seats are where whoever is indoors is to be seen.
 */
import { firstFloor, levelAt, levelsOf, townDice, turned, type City, type CityBuilding, type CityBuildingKind, type CityCitizen, type Pt } from "@foundation/protocol";
import { raiseForm } from "./forms";
import { FLOOR, type Glow, type Room } from "./pieces";
import { block, MAT, rod, Solid, straight, TAU, wall, type Drawn, type Site, type Skin } from "./kit";
import { ball } from "./plants";

/** what someone does there, as it is said: "Astra is …" */
const DOES = {
  bench: "making something at the bench",
  easel: "drawing at the easel",
  desk: "at a desk",
  table: "at the table",
  stove: "cooking",
  shelf: "looking for a book",
  machine: "at a machine",
  stall: "behind a stall",
  beds: "tending the beds",
  stage: "on the stage",
  row: "sitting in a row",
  counter: "at the counter",
  wait: "waiting for a train",
} as const;
export type Does = keyof typeof DOES;
export const doesWords = (d: Does) => DOES[d];
export interface Seat {
  x: number;
  y: number;
  z: number;
  /** the way one faces, radians from east towards south */
  a: number;
  sit: boolean;
  is: Does;
}
export interface Opened {
  id: string;
  /** which of its floors */
  level: number;
  /** what is above this is the lid */
  cut: number;
  solid: Drawn;
  glass: Drawn | null;
  glows: Glow[];
  seats: Seat[];
  /** its lamps, together: the middle of it and how far they reach */
  lamp: { x: number; y: number; z: number; r: number };
}

const WOOD: Skin = { mat: MAT.bark, tone: 1.35 };
const DEEP: Skin = { mat: MAT.bark, tone: 0.95 };
const PALE: Skin = { mat: MAT.paper, tone: 0.98 };
const STONE: Skin = { mat: MAT.stone, tone: 1.06 };
const IRON: Skin = { mat: MAT.frame };
const DARK: Skin = { mat: MAT.dark };
const METAL: Skin = { mat: MAT.metal };
const CLOTH: Skin = { mat: MAT.frame, tone: 0.95 };
const LEAF: Skin = { mat: MAT.leaf };
const SCREEN: Skin = { mat: MAT.paper, tone: 1.5 };

const WALL = 2.45;
/** what stands on ground of its own is only raised, never opened: there is no inside to a tree well */
export const opens = (b: CityBuilding) => Boolean(b.form && b.form.kind !== "well");

class Inside {
  readonly seats: Seat[] = [];
  readonly glows: Glow[] = [];
  private at0: Pt;
  private deg: number;
  constructor(private s: Site, b: CityBuilding, private room: Room, readonly roll: () => number, /** its screens that are lit, counted down */ private lit: { n: number }) {
    const [x, y] = turned(room.x, room.y, b.angle);
    this.at0 = [b.pos[0] + x, b.pos[1] + y];
    this.deg = b.angle + room.turn;
    this.home();
  }
  get m() {
    return this.s.solid;
  }
  private home() {
    this.s.solid.at(this.at0[0], this.at0[1], this.deg, this.room.z);
    this.s.glass.at(this.at0[0], this.at0[1], this.deg, this.room.z);
  }
  world(u: number, v: number): Pt {
    const [x, y] = turned(u, v, this.deg);
    return [this.at0[0] + x, this.at0[1] + y];
  }
  /** a piece at u, v, turned so that its front is towards `deg` (0: the door's side) */
  put(u: number, v: number, deg: number, make: (m: Solid, g: Solid) => void) {
    const [x, y] = this.world(u, v);
    this.s.solid.at(x, y, this.deg + deg, this.room.z);
    this.s.glass.at(x, y, this.deg + deg, this.room.z);
    make(this.s.solid, this.s.glass);
    this.home();
  }
  seat(u: number, v: number, deg: number, is: Does, sit = false) {
    const [x, y] = this.world(u, v);
    // figures look along +x at nought
    this.seats.push({ x, y, z: this.room.z + 0.02, a: ((this.deg + deg + 90) * Math.PI) / 180, sit, is });
  }
  light(u: number, v: number, r: number, k = 0.9) {
    const [x, y] = this.world(u, v);
    this.glows.push({ x, y, z: this.room.z + 0.05, r, k });
  }
  chair(u: number, v: number, deg: number, is: Does) {
    this.put(u, v, deg, (m) => {
      block(m, 0, 0, 0.4, 0.44, 0.44, 0.06, WOOD);
      block(m, 0, -0.2, 0.46, 0.44, 0.05, 0.42, WOOD);
      for (const x of [-0.18, 0.18]) for (const y of [-0.18, 0.18]) block(m, x, y, 0, 0.04, 0.04, 0.4, IRON);
    });
    this.seat(u, v, deg, is, true);
  }
  bed(u: number, v: number, deg: number, wide = 1.5) {
    this.put(u, v, deg, (m) => {
      block(m, 0, 0, 0, wide + 0.1, 2.1, 0.28, WOOD);
      block(m, 0, 0, 0.28, wide, 2, 0.2, PALE);
      block(m, 0, 0.32, 0.46, wide + 0.05, 1.32, 0.07, CLOTH);
      for (const k of wide > 1.2 ? [-1, 1] : [0]) block(m, k * wide * 0.24, -0.76, 0.48, wide * (wide > 1.2 ? 0.4 : 0.7), 0.36, 0.1, PALE);
      block(m, 0, -1.08, 0, wide + 0.16, 0.07, 0.95, WOOD);
    });
  }
  table(u: number, v: number, w: number, d: number, chairs: number, is: Does = "table") {
    this.put(u, v, 0, (m) => {
      block(m, 0, 0, 0.7, w, d, 0.05, WOOD);
      for (const x of [-1, 1]) for (const y of [-1, 1]) block(m, x * (w / 2 - 0.08), y * (d / 2 - 0.08), 0, 0.06, 0.06, 0.7, IRON);
      for (let i = 0; i < 3; i++) block(m, (this.roll() - 0.5) * w * 0.7, (this.roll() - 0.5) * d * 0.5, 0.75, 0.18 + this.roll() * 0.12, 0.2, 0.03 + this.roll() * 0.09, i % 2 ? PALE : METAL);
    });
    for (let i = 0; i < chairs; i++) {
      const k = i % 2 ? 1 : -1;
      const n = Math.ceil(chairs / 2);
      this.chair(u + ((Math.floor(i / 2) + 0.5) / n - 0.5) * w * 0.85, v + k * (d / 2 + 0.22), k > 0 ? 180 : 0, is);
    }
  }
  /** a desk one sits at, looking towards `deg`: its screen lit */
  desk(u: number, v: number, deg: number) {
    const on = this.lit.n-- > 0;
    this.put(u, v, deg, (m, g) => {
      block(m, 0, 0, 0.7, 1.5, 0.72, 0.045, WOOD);
      for (const x of [-0.7, 0.7]) block(m, x, 0, 0, 0.04, 0.64, 0.7, IRON);
      block(m, 0, 0.18, 0.74, 0.7, 0.035, 0.44, DARK);
      // a computer that is running glows, as a window does, with lines of its page on it; any other is dark
      (on ? g : m).flat([0.32, 0.155, 0.79], [-0.32, 0.155, 0.79], [-0.32, 0.155, 1.14], [0.32, 0.155, 1.14], [0, -1, 0], DARK);
      if (on) {
        for (let i = 0; i < 5; i++) m.flat([0.27, 0.145, 1.06 - i * 0.055], [0.27 - 0.16 - this.roll() * 0.34, 0.145, 1.06 - i * 0.055], [0.27 - 0.16 - this.roll() * 0.34, 0.145, 1.085 - i * 0.055], [0.27, 0.145, 1.085 - i * 0.055], [0, -1, 0], SCREEN);
      }
      block(m, 0, -0.12, 0.745, 0.42, 0.14, 0.015, METAL);
      if (this.roll() > 0.4) block(m, 0.56, 0.05, 0.745, 0.24, 0.3, 0.03 + this.roll() * 0.1, PALE);
      if (this.roll() > 0.6) rod(m, [-0.58, 0.16, 0.74], [-0.58, 0.16, 0.86], 0.05, STONE, 8);
    });
    const [x, y] = turned(0, -0.62, deg);
    if (on) {
      const [p, q] = turned(0, -0.3, deg);
      this.light(u + p, v + q, 1.5, 1.1);
    }
    this.chair(u + x, v + y, deg, "desk");
  }
  /** machines in a rack, their lamps down the front */
  rack(u: number, v: number) {
    this.put(u, v, 0, (m) => {
      block(m, 0, 0, 0, 0.7, 0.8, 1.95, DARK);
      for (let z = 0.14; z < 1.8; z += 0.17) {
        block(m, 0, 0.41, z, 0.6, 0.02, 0.12, METAL);
        block(m, 0.22, 0.425, z + 0.045, 0.05, 0.012, 0.03, SCREEN);
      }
    });
  }
  /** shelves with their back to a wall behind them, books on them */
  shelf(u: number, v: number, deg: number, w: number, both = false) {
    // not across the way in from the lifts
    if (this.room.open && !both && !deg) return;
    this.put(u, v, deg, (m) => {
      const d = both ? 0.56 : 0.32;
      block(m, 0, 0, 0, w, 0.04, 1.95, WOOD);
      for (const x of [-w / 2, w / 2]) block(m, x, 0, 0, 0.05, d, 1.95, WOOD);
      for (const z of [0.08, 0.7, 1.3, 1.91]) block(m, 0, 0, z, w, d, 0.04, WOOD);
      for (const side of both ? [-1, 1] : [1])
        for (const z of [0.12, 0.74, 1.34])
          for (let x = -w / 2 + 0.08; x < w / 2 - 0.16; ) {
            const t = 0.09 + this.roll() * 0.22;
            if (this.roll() > 0.16) block(m, x + t / 2, side * d * 0.24, z, t - 0.012, d * 0.4, 0.3 + this.roll() * 0.16, [PALE, STONE, METAL, WOOD, CLOTH][Math.floor(this.roll() * 5)]);
            x += t;
          }
    });
  }
  kitchen(u: number, v: number, deg: number, w: number) {
    this.put(u, v, deg, (m) => {
      block(m, 0, 0, 0, w, 0.6, 0.86, STONE);
      block(m, 0, 0, 0.86, w + 0.04, 0.64, 0.04, PALE);
      block(m, -w * 0.25, 0, 0.9, 0.56, 0.46, 0.012, DARK);
      rod(m, [-w * 0.25 + 0.12, 0.05, 0.91], [-w * 0.25 + 0.12, 0.05, 1.05], 0.12, METAL, 12);
      block(m, w * 0.24, 0, 0.885, 0.5, 0.36, 0.02, METAL);
      block(m, w * 0.05, -0.12, 0.9, 0.2, 0.16, 0.24, PALE);
    });
    const [x, y] = turned(-w * 0.2, 0.72, deg);
    this.seat(u + x, v + y, deg + 180, "stove");
  }
  /** a bench one stands at, with what is being made on it */
  bench(u: number, v: number, deg: number, w = 1.9) {
    this.put(u, v, deg, (m) => {
      block(m, 0, 0, 0.78, w, 0.8, 0.09, WOOD);
      for (const x of [-1, 1]) block(m, x * (w / 2 - 0.12), 0, 0, 0.12, 0.7, 0.78, WOOD);
      block(m, 0, 0, 0.2, w - 0.3, 0.6, 0.04, WOOD);
      // a model of a building, small: they make what they live in
      const k = this.roll();
      if (k > 0.6) for (let i = 0; i < 12; i++) block(m, Math.cos((i / 12) * TAU) * 0.24, Math.sin((i / 12) * TAU) * 0.24, 0.87, 0.14, 0.14, 0.14, PALE);
      else if (k > 0.3) {
        block(m, 0.1, 0, 0.87, 0.5, 0.3, 0.16, PALE);
        m.flat([-0.18, -0.18, 1.02], [0.38, -0.18, 1.02], [0.38, 0, 1.2], [-0.18, 0, 1.2], [0, -0.7, 0.7], PALE);
        m.flat([-0.18, 0.18, 1.02], [0.38, 0.18, 1.02], [0.38, 0, 1.2], [-0.18, 0, 1.2], [0, 0.7, 0.7], PALE);
      } else for (let i = 0; i < 4; i++) block(m, 0.05 + i * 0.07, 0, 0.87 + i * 0.09, 0.42 - i * 0.09, 0.3, 0.09, PALE);
      block(m, -w * 0.34, 0.1, 0.87, 0.3, 0.22, 0.1, METAL);
      rod(m, [w * 0.3, -0.2, 0.9], [w * 0.42, 0.18, 0.9], 0.025, IRON, 5);
    });
    const [x, y] = turned(0, 0.72, deg);
    this.seat(u + x, v + y, deg + 180, "bench");
  }
  easel(u: number, v: number, deg: number) {
    this.put(u, v, deg, (m) => {
      for (const x of [-0.38, 0.38]) rod(m, [x, 0.12, 0], [x * 0.25, -0.05, 1.75], 0.025, WOOD, 5);
      rod(m, [0, -0.6, 0], [0, -0.05, 1.7], 0.025, WOOD, 5);
      m.flat([-0.5, 0.1, 0.75], [0.5, 0.1, 0.75], [0.5, 0, 1.55], [-0.5, 0, 1.55], [0, 1, 0.12], PALE);
      m.flat([-0.5, 0.07, 0.75], [0.5, 0.07, 0.75], [0.5, -0.03, 1.55], [-0.5, -0.03, 1.55], [0, -1, 0], WOOD);
      const n = 2 + Math.floor(this.roll() * 3);
      for (let i = 0; i < n; i++) m.flat([-0.34 + i * 0.17, 0.106, 0.9], [-0.22 + i * 0.17, 0.106, 0.9], [-0.22 + i * 0.17, 0.045, 1.08 + this.roll() * 0.3], [-0.34 + i * 0.17, 0.045, 1.08 + this.roll() * 0.3], [0, 1, 0.12], i % 2 ? CLOTH : METAL);
    });
    const [x, y] = turned(0, 0.75, deg);
    this.seat(u + x, v + y, deg + 180, "easel");
  }
  rug(u: number, v: number, r: number) {
    this.put(u, v, 0, (m) => {
      const at = (a: number, k: number): [number, number, number] => [Math.cos(a) * r * k, Math.sin(a) * r * k, 0.028];
      for (let i = 0; i < 28; i++) {
        const [a, b] = [(i / 28) * TAU, ((i + 1) / 28) * TAU];
        m.flat(at(a, 0), at(a, 0.8), at(b, 0.8), at(b, 0), [0, 0, 1], { ...METAL, tone: 1.02 });
        m.flat(at(a, 0.8), at(a, 1), at(b, 1), at(b, 0.8), [0, 0, 1], CLOTH);
      }
    });
  }
  pot(u: number, v: number, h = 1.1) {
    this.put(u, v, 0, (m) => {
      rod(m, [0, 0, 0], [0, 0, 0.36], 0.17, STONE, 12, 0.22);
      for (let i = 0; i < 6; i++) ball(m, [(this.roll() - 0.5) * 0.4, (this.roll() - 0.5) * 0.4, 0.5 + (i / 6) * (h - 0.5)], 0.2, 0.2, 0.18, LEAF);
    });
  }
  sofa(u: number, v: number, deg: number, w = 1.9) {
    this.put(u, v, deg, (m) => {
      block(m, 0, 0, 0.1, w, 0.85, 0.32, STONE);
      block(m, 0, -0.34, 0.42, w, 0.2, 0.4, STONE);
      for (const k of [-1, 1]) block(m, k * (w / 2 - 0.1), 0, 0.42, 0.2, 0.85, 0.18, STONE);
      block(m, w * 0.2, -0.1, 0.42, 0.4, 0.3, 0.24, CLOTH);
    });
    this.seat(u - w * 0.18, v, deg, "table", true);
  }
  machine(u: number, v: number, deg: number) {
    const tall = this.roll() > 0.5;
    this.put(u, v, deg, (m) => {
      block(m, 0, 0, 0, 2, 1.1, 0.8, METAL);
      if (tall) {
        block(m, -0.55, -0.1, 0.8, 0.7, 0.7, 1, METAL);
        rod(m, [0.1, 0, 1.45], [0.9, 0, 1.45], 0.09, IRON, 10);
        block(m, 0.35, 0, 0.8, 0.5, 0.4, 0.12, IRON);
      } else {
        rod(m, [-0.75, 0, 1.05], [0.75, 0, 1.05], 0.2, IRON, 14);
        for (const x of [-0.8, 0.8]) block(m, x, 0, 0.8, 0.16, 0.6, 0.5, STONE);
      }
      block(m, 0.8, 0.5, 0.95, 0.3, 0.05, 0.22, DARK);
    });
    const [x, y] = turned(0.3, 0.95, deg);
    this.seat(u + x, v + y, deg + 180, "machine");
  }
  stall(u: number, v: number, deg: number) {
    this.put(u, v, deg, (m) => {
      block(m, 0, 0, 0, 2.1, 0.8, 0.82, WOOD);
      for (let i = 0; i < 4; i++) {
        block(m, -0.78 + i * 0.52, 0.05, 0.82, 0.46, 0.6, 0.1, DEEP);
        for (let k = 0; k < 5; k++) ball(m, [-0.92 + i * 0.52 + (k % 3) * 0.14, -0.1 + Math.floor(k / 3) * 0.24, 0.95], 0.075, 0.075, 0.075, i % 2 ? PALE : LEAF);
      }
      for (const x of [-1, 1]) rod(m, [x, -0.38, 0], [x, -0.38, 2.1], 0.03, IRON, 5);
      m.flat([-1.1, -0.42, 2.12], [1.1, -0.42, 2.12], [1.1, 0.25, 1.88], [-1.1, 0.25, 1.88], [0, 0.34, 0.94], PALE);
    });
    const [x, y] = turned(0.3, -0.72, deg);
    this.seat(u + x, v + y, deg, "stall");
  }
  trough(u: number, v: number, w: number) {
    this.put(u, v, 0, (m) => {
      block(m, 0, 0, 0, w, 0.9, 0.5, WOOD);
      block(m, 0, 0, 0.5, w - 0.14, 0.76, 0.012, DARK);
      for (let x = -w / 2 + 0.3; x < w / 2 - 0.2; x += 0.42) for (const y of [-0.2, 0.2]) ball(m, [x, y, 0.62], 0.17, 0.17, 0.1 + this.roll() * 0.16, LEAF);
    });
    this.seat(u + (this.roll() - 0.5) * w * 0.5, v + 0.85, 180, "beds");
  }
  /** a home shuts its door on the lobby of the lifts */
  door(u: number) {
    if (!this.room.open) return;
    const [x, y] = [this.room.w / 2, -this.room.d / 2 - 0.1];
    wall(this.s, { path: straight([x, y], [-x, y]), top: () => WALL + 0.4, thick: 0.14, step: 4, open: [{ s: x - u, w: 1, z: 0, h: 2.2, bare: true }], skin: PALE });
  }
  /** a wall across the room at u, as high as the cut, a doorway in it near `gap` */
  part(u: number, gap: number) {
    const d = this.room.d + 0.3;
    const line = straight([u, -d / 2], [u, d / 2]);
    wall(this.s, { path: line, top: () => WALL + 0.4, thick: 0.14, step: 4, open: [{ s: gap + d / 2, w: 1, z: 0, h: 2.2, bare: true }], skin: PALE });
  }
}

type Furnish = (i: Inside, w: number, d: number) => void;

/** somewhere to live: sleeping, eating, and always a corner for what one makes; as many as its floor has room for */
const home: Furnish = (i, w, d) => {
  const [nu, nv] = [Math.max(1, Math.round(w / 4.4)), Math.max(1, Math.round(d / 4.4))];
  const [cw, cd] = [w / nu, d / nv];
  i.door(-w / 2 + (nu > 1 ? Math.floor(nu / 2) * cw : 0.8));
  const kinds = nu * nv === 1 ? [["make", "eat", "sleep", "make", "rest"][Math.floor(i.roll() * 5)]] : ["sleep", "make", "eat", "rest", "make", "sleep", "rest", "eat"];
  for (let n = 0; n < Math.min(12, nu * nv); n++) {
    const [ku, kv] = [n % nu, Math.floor(n / nu)];
    const [u, v] = [(ku + 0.5) * cw - w / 2, (kv + 0.5) * cd - d / 2];
    const [a, b] = [cw / 2, cd / 2];
    if (ku && !kv) i.part(u - a, d / 2 - 0.9);
    i.light(u, v, Math.min(3.4, Math.max(a, b) * 1.35), 0.9);
    const is = kinds[(n + (nu * nv > 2 ? Math.floor(i.roll() * 1.3) : 0)) % kinds.length];
    if (is === "sleep") {
      i.bed(u - a + 0.95, v - b + 1.2, 0, Math.min(1.5, cw - 1.2));
      if (cw > 2.9) i.shelf(u + a - 0.24, v - b * 0.15, 90, Math.min(1.5, cd * 0.42));
      if (cd > 3.3) i.rug(u + a * 0.1, v + b * 0.5, Math.min(0.85, a * 0.45));
      if (cd > 4) i.desk(u - a + 1, v + b - 0.7, 0);
      else i.chair(u + a - 0.7, v + b - 0.6, 200, "table");
    } else if (is === "eat") {
      i.kitchen(u, v - b + 0.36, 0, Math.min(2.6, cw - 0.4));
      if (cd > 2.9) i.table(u, v + b * 0.4, Math.min(1.7, cw * 0.45), 0.8, cw > 3 ? 4 : 2);
      if (cw > 3.4) i.pot(u + a - 0.4, v + b - 0.5);
    } else if (is === "rest") {
      i.shelf(u, v - b + 0.22, 0, Math.min(2.6, cw - 0.6));
      if (cd > 2.8) {
        i.rug(u, v + b * 0.2, Math.min(1.15, a * 0.6));
        i.sofa(u, v + b * 0.62, 180, Math.min(1.9, cw - 0.8));
      }
      i.pot(u - a + 0.45, v + b * 0.2, 1.3);
    } else {
      i.bench(u - a * 0.12, v - b + 0.52, 0, Math.min(1.9, cw - 0.9));
      if (cd > 3) i.easel(u + a * 0.45, v + b * 0.4, 215);
      if (cd > 3.6 && cw > 3.2) i.table(u - a * 0.45, v + b * 0.45, 0.9, 0.8, 2);
    }
  }
};
/** a gallery's room, too shallow for more than one thing along its wall */
const nook = (i: Inside, w: number, d: number, n: number, lived: boolean) => {
  i.light(0, 0, Math.min(3, w * 0.6), 0.85);
  const wide = Math.min(1.9, w - 0.5);
  const back = -d / 2;
  if (!lived) {
    if (n % 3 === 0) i.bench(0, back + 0.4, 0, wide);
    if (n % 3 === 1) i.desk(0, back + 0.42, 180);
    if (n % 3 === 2) {
      i.shelf(0, back + 0.2, 0, wide);
      i.seat(0, back + 0.9, 180, "shelf");
    }
    return;
  }
  if (n % 4 === 0) i.bench(0, back + 0.4, 0, wide);
  if (n % 4 === 1) i.bed(0, back + 0.55, 90, 0.95);
  if (n % 4 === 2) i.kitchen(0, back + 0.36, 0, wide);
  if (n % 4 === 3) i.desk(0, back + 0.42, 180);
};
/** a floor filled in rows, no more places than `most`: a wider floor sets them further apart */
const rows = (w: number, d: number, sx: number, sy: number, most: number): Pt[] => {
  const wide = Math.max(1, Math.sqrt((Math.max(1, Math.floor(w / sx)) * Math.max(1, Math.floor(d / sy))) / most));
  const [nx, ny] = [Math.max(1, Math.floor(w / sx / wide)), Math.max(1, Math.floor(d / sy / wide))];
  return Array.from({ length: nx * ny }, (_, k): Pt => [((k % nx) + 0.5 - nx / 2) * (w / nx), (Math.floor(k / nx) + 0.5 - ny / 2) * (d / ny)]);
};
const lights = (i: Inside, w: number, d: number) => rows(w, d, 5, 5, 12).forEach(([u, v]) => i.light(u, v, 3.8, 0.8));
const workshop: Furnish = (i, w, d) => {
  lights(i, w, d);
  for (const [n, [u, v]] of rows(w - 0.6, d - 0.8, 3.4, 3.1, 40).entries()) (n % 4 === 1 && d > 3 ? i.machine(u, v, 0) : n % 4 === 3 && d > 3 ? i.desk(u, v, 0) : i.bench(u, v, 0));
};
const office: Furnish = (i, w, d) => {
  lights(i, w, d);
  if (d > 3) i.shelf(0, -d / 2 + 0.2, 0, Math.min(w - 0.8, 5));
  // its machines stand in a rack by the wall
  if (w > 7 && d > 5) i.rack(w / 2 - 0.6, -d / 2 + 0.55);
  for (const [n, [u, v]] of rows(w - 0.4, d - 1, 2.5, 2.3, 34).entries()) (n % 7 === 5 && w > 6 ? i.easel(u, v, 200) : i.desk(u, v + 0.4, n % 2 ? 180 : 0));
};
const library: Furnish = (i, w, d) => {
  lights(i, w, d);
  i.shelf(0, -d / 2 + 0.2, 0, w - 0.6);
  i.seat(w * 0.2, -d / 2 + 0.95, 180, "shelf");
  if (d < 3.4) return i.table(0, d * 0.12, Math.min(w - 2, 3), 0.7, 2, "desk");
  for (const [n, [u, v]] of rows(w - 0.4, d - 1.6, 4, 2.9, 24).entries()) {
    if (n % 2) i.table(u, v + 0.6, 2.2, 0.85, 4, "desk");
    else {
      i.shelf(u, v + 0.6, 0, 2.8, true);
      i.seat(u + 0.6, v + 1.4, 180, "shelf");
    }
  }
};
const market: Furnish = (i, w, d) => {
  lights(i, w, d);
  for (const [n, [u, v]] of rows(w, d, 3.2, 3.2, 26).entries()) i.stall(u, v, n % 2 ? 180 : 0);
};
const growing: Furnish = (i, w, d) => {
  lights(i, w, d);
  i.bench(-w / 2 + 1.4, -d / 2 + 0.55, 0);
  for (const [u, v] of rows(w - 0.6, d - 1.6, 3.3, 2.1, 30)) i.trough(u, v + 0.6, 2.6);
};
const stage: Furnish = (i, w, d) => {
  lights(i, w, d);
  const deep = Math.min(2.6, d * 0.32);
  i.put(0, -d / 2 + deep / 2, 0, (m) => block(m, 0, 0, 0, Math.min(w, 8), deep, 0.35, WOOD));
  i.seat(0, -d / 2 + deep + 0.5, 0, "stage");
  i.seat(1.4, -d / 2 + deep + 0.6, 20, "stage");
  for (let v = -d / 2 + deep + 1.8; v < d / 2 - 0.5; v += 1.15) {
    const long = Math.min(w - 1.2, 6.5);
    i.put(0, v, 0, (m) => {
      block(m, 0, 0, 0.36, long, 0.4, 0.07, WOOD);
      for (const x of [-1, 0, 1]) block(m, (x * (long - 0.4)) / 2, 0, 0, 0.08, 0.34, 0.36, IRON);
    });
    for (let k = 0; k < Math.floor(long / 1.2); k++) i.seat((k + 0.5) * 1.2 - long / 2, v, 180, "row", true);
  }
};
const hall: Furnish = (i, w, d) => {
  lights(i, w, d);
  if (w * d < 30) {
    // one of a ring's rooms: each is for something else
    const is = Math.floor(i.roll() * 5);
    if (is === 0) i.kitchen(0, -d / 2 + 0.36, 0, Math.min(2.6, w - 0.6));
    if (is === 1) {
      i.shelf(0, -d / 2 + 0.22, 0, Math.min(3.2, w - 0.8));
      i.rug(0, 0.1, Math.min(1.1, d * 0.3));
      return i.sofa(0, d / 2 - 0.75, 180, 1.9);
    }
    if (is === 2) {
      i.desk(-w * 0.2, -0.1, 180);
      return i.desk(w * 0.2, -0.1, 180);
    }
    if (is === 3) {
      i.bench(-w * 0.16, -d / 2 + 0.52, 0);
      return i.easel(w * 0.26, 0, 215);
    }
    return i.table(0, is ? 0 : d * 0.18, Math.min(w - 1.8, 2.6), 0.8, d > 2.6 ? 6 : 4);
  }
  // people work here as well as meet: every other table is two desks
  for (const [n, [u, v]] of rows(w - 0.4, d - 0.4, 4.2, 3, 22).entries()) {
    if (n % 2) for (const k of [-1, 1]) i.desk(u + k * 0.95, v, 180);
    else if (n % 8 === 2) i.sofa(u, v, 0);
    else i.table(u, v, 2.6, 0.9, 6);
  }
  i.pot(w / 2 - 0.5, -d / 2 + 0.5, 1.4);
};
const waiting: Furnish = (i, w, d) => {
  lights(i, w, d);
  i.put(-w / 2 + 2.4, -d / 2 + 1.1, 0, (m, g) => {
    block(m, 0, 0, 0, 3.6, 0.7, 1.02, WOOD);
    block(m, 0, -0.9, 0, 3.6, 0.1, 2.1, PALE);
    g.flat([-1.5, -0.84, 1.3], [1.5, -0.84, 1.3], [1.5, -0.84, 1.95], [-1.5, -0.84, 1.95], [0, 1, 0], DARK);
  });
  i.seat(-w / 2 + 2.4, -d / 2 + 0.55, 0, "counter");
  for (const [u, v] of rows(w - 7, d - 0.8, 4, 2.4, 14)) {
    i.put(u + 3, v, 0, (m) => {
      block(m, 0, 0, 0.36, 2.8, 0.46, 0.07, WOOD);
      block(m, 0, -0.22, 0.43, 2.8, 0.05, 0.4, WOOD);
      for (const x of [-1.2, 1.2]) block(m, x, 0, 0, 0.08, 0.4, 0.36, IRON);
    });
    i.seat(u + 2.4, v, 0, "wait", true);
    i.seat(u + 3.7, v, 0, "wait", true);
  }
};
/** the ground floor of a tower: someone at a desk, and somewhere to wait for whoever comes down; beside it there is coffee */
const lobby: Furnish = (i, w, d) => {
  lights(i, w, d);
  i.put(0, Math.min(d / 2 - 0.5, -d / 2 + 1.5), 0, (m) => {
    block(m, 0, 0, 0, Math.min(3.6, w - 1.4), 0.7, 1.05, STONE);
    block(m, 0, 0, 1.05, Math.min(3.8, w - 1.2), 0.8, 0.05, PALE);
  });
  i.seat(0, Math.min(d / 2 - 1.2, -d / 2 + 0.8), 0, "counter");
  i.seat(Math.min(2.6, w / 2 - 0.6), Math.min(d / 2 - 0.4, -d / 2 + 2.4), 180, "table");
  if (d > 5) for (const [n, [u, v]] of rows(w - 0.6, d - 3, 4.4, 3.4, 6).entries()) {
    i.rug(u, v + 1.4, 1.2);
    if (n % 2) i.sofa(u, v + 1.4, 180);
    else i.table(u, v + 1.4, 1, 0.8, 2);
  }
  for (const k of [-1, 1]) i.pot(k * (w / 2 - 0.5), d / 2 - 0.5, 1.6);
};
/** behind a café's glass: its counter, and a few tables for when it rains */
const cafe: Furnish = (i, w, d) => {
  lights(i, w, d);
  i.kitchen(-w * 0.2, -d / 2 + 0.36, 0, Math.min(3, w * 0.4));
  i.put(-w * 0.2, -d / 2 + 1.75, 0, (m) => {
    block(m, 0, 0, 0, Math.min(3.4, w * 0.44), 0.62, 1.02, WOOD);
    block(m, 0, 0, 1.02, Math.min(3.5, w * 0.46), 0.7, 0.05, PALE);
    block(m, -0.9, 0, 1.07, 0.6, 0.42, 0.42, METAL);
    for (let k = 0; k < 4; k++) rod(m, [0.1 + k * 0.26, 0.05, 1.07], [0.1 + k * 0.26, 0.05, 1.17], 0.05, PALE, 8);
  });
  i.seat(-w * 0.2, -d / 2 + 1.1, 0, "counter");
  i.table(w * 0.27, -d * 0.12, 0.9, 0.8, 2);
  i.pot(w / 2 - 0.45, -d / 2 + 0.45, 1.3);
};
const BY: Record<CityBuildingKind, Furnish> = { cafe, home, hall, library, school: office, workshop, market, farm: growing, mill: workshop, quarry: workshop, works: workshop, tower: office, theatre: stage, monument: hall, station: waiting, airfield: waiting };

/** the height a building is cut at: a little over a head, on the floor its room is on */
export const cutOf = (b: CityBuilding, level = 0) => (b.form?.kind === "lean" ? b.form.h * 0.42 + 0.34 + 1.85 : 2.5 + (b.form ? levelAt(b.form, level) : 0));

/** as many screens as are lit on a floor before the next one's are */
const A_FLOOR = 6;
/** which floor someone is on in a building: always the same one of it */
export function floorOf(id: string, b: CityBuilding): number {
  const from = firstFloor(b);
  let n = 7;
  for (const c of id + b.id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return b.form ? from + (n % (levelsOf(b.form) - from)) : 0;
}
/** the floor someone is on: their own desk's where they have one */
export const floorIn = (z: Pick<CityCitizen, "id" | "work" | "desk">, b: CityBuilding): number => (z.desk && z.work === b.id ? z.desk.floor : floorOf(z.id, b));
/** everyone's place on the floor that is open: those with a desk there at it, and then whoever lives there, works there, or visits */
export function seating(city: City, o: Opened): Map<string, Seat> {
  const b = city.buildings.find((x) => x.id === o.id);
  const out = new Map<string, Seat>();
  if (!b) return out;
  const desks = city.citizens.filter((z) => z.desk && z.work === o.id);
  for (const z of desks) {
    if (z.desk!.floor !== o.level || !o.seats.length) continue;
    // a small floor has fewer chairs than people: the rest stand beside one
    const q = o.seats[z.desk!.n % o.seats.length];
    const past = Math.floor(z.desk!.n / o.seats.length);
    out.set(z.id, past ? { ...q, x: q.x + 0.75 * past, y: q.y + 0.4, sit: false } : q);
  }
  const free = o.seats.slice(Math.min(out.size, o.seats.length - 1));
  const rank = (z: CityCitizen) => (z.home === o.id ? 0 : z.work === o.id ? 1 : 2);
  const rest = desks.length ? city.citizens.filter((z) => !desks.includes(z)) : [...city.citizens];
  rest.sort((x, y) => rank(x) - rank(y)).forEach((z, n) => {
    if (free.length && floorOf(z.id, b) === o.level) out.set(z.id, free[n % free.length]);
  });
  return out;
}
/** how many screens are lit on a floor, of so many in the building: the lowest floors fill first */
export function litOn(b: CityBuilding, level: number, running: number): number {
  const n = level - firstFloor(b);
  if (n < 0 || !b.form) return 0;
  const rest = Math.max(0, running - n * A_FLOOR);
  return level === levelsOf(b.form) - 1 ? rest : Math.min(A_FLOOR, rest);
}

/** `running`: how many computers run in it (computers.ts); `level`: which of its floors is looked at */
export function openUp(b: CityBuilding, running = 0, level = 0): Opened | null {
  const lit = { n: litOn(b, level, running) };
  if (!b.form || !opens(b)) return null;
  const cut = cutOf(b, level);
  const s: Site = { solid: new Solid(), glass: new Solid(), cut, ...(levelsOf(b.form) > 1 ? { level } : {}) };
  s.solid.at(b.pos[0], b.pos[1], b.angle);
  s.glass.at(b.pos[0], b.pos[1], b.angle);
  const r = raiseForm(s, b.form);
  const roll = townDice(b.form.seed + 77 + level * 13);
  const seats: Seat[] = [];
  const glows: Glow[] = r.glows.map((g) => {
    const [x, y] = turned(g.x, g.y, b.angle);
    return { ...g, x: b.pos[0] + x, y: b.pos[1] + y };
  });
  const hallOf = [...(r.rooms ?? [])].sort((a, b) => b.w * b.d - a.w * a.d)[0];
  for (const [n, room] of (r.rooms ?? []).entries()) {
    if (room.w < 1.6 || room.d < 1.1) continue;
    s.cut = s.solid.cut = s.glass.cut = cut - room.z;
    const i = new Inside(s, b, room, roll, lit);
    if (!room.laid) s.solid.flat([-room.w / 2, -room.d / 2, 0.02], [room.w / 2, -room.d / 2, 0.02], [room.w / 2, room.d / 2, 0.02], [-room.w / 2, room.d / 2, 0.02], [0, 0, 1], FLOOR);
    if (level < firstFloor(b)) (room === hallOf ? lobby : room.w * room.d > 22 && room.w > 3 ? cafe : lights)(i, room.w, room.d);
    else if (room.d < 2.3 && room.w < 6) nook(i, room.w, room.d, n + b.form.seed + level, b.kind === "home");
    else BY[b.kind](i, room.w, room.d);
    seats.push(...i.seats);
    glows.push(...i.glows);
  }
  // what one makes comes before what one sits at
  const first: Does[] = ["bench", "easel", "desk", "machine", "stall", "beds", "stage", "counter"];
  const rank = (q: Seat) => (first.includes(q.is) ? 0 : 1);
  const order = seats.map((q) => ({ q, at: roll() + rank(q) * 2 })).sort((x, y) => x.at - y.at).map((x) => x.q);
  const reach = Math.hypot(b.form.w, b.form.d) / 2;
  return { id: b.id, level, cut, solid: s.solid.drawn(), glass: s.glass.triangles ? s.glass.drawn() : null, glows, seats: order, lamp: { x: b.pos[0], y: b.pos[1], z: cut, r: reach } };
}
