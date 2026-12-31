/**
 * A building on its way up (protocol towngrowth.ts): the building itself as far as it has come, cut level where the
 * work is, with its floors open to the sky, a scaffold round it, a fence, what is waiting to be built in, and over a
 * tall one a crane. One that is built again comes down first. How far it has come is read from the clock in a few
 * steps, so everyone sees the same and its picture is made again only when it has changed.
 */
import { TOWN_FORMS, townDice, underWay, type CityBuilding, type Pt } from "@foundation/protocol";
import { raiseForm, type Raised } from "./forms";
import { block, MAT, rod, TAU, type P3, type Site, type Skin } from "./kit";

export const STEPS = 6;
/** which step a building is at; null once it stands */
export function stepOf(b: Pick<CityBuilding, "raise">, now: number): number | null {
  const f = underWay(b, now);
  return f === null ? null : Math.min(STEPS - 1, Math.floor(f * STEPS));
}
/** when the next of these is a step further on, or stands; null when all of them stand */
export function nextStep(l: ReadonlyArray<Pick<CityBuilding, "raise">>, now: number): number | null {
  const at = l.flatMap((b) => {
    const s = stepOf(b, now);
    return s === null ? [] : [b.raise!.at + ((b.raise!.until - b.raise!.at) * (s + 1)) / STEPS];
  });
  return at.length ? Math.min(...at) : null;
}
/** someone can go in: it stands, or stood there before it was built again */
export const isUp = (b: CityBuilding, now: number) => Boolean(b.raise?.was) || underWay(b, now) === null;

const IRON: Skin = { mat: MAT.frame };
const BOARD: Skin = { mat: MAT.bark, tone: 1.5 };
const SLAB: Skin = { mat: MAT.stone, tone: 0.8 };
const BEAM: Skin = { mat: MAT.stone, tone: 1.12 };
/** from one column to the next, metres */
const SPAN = 4.6;
const STACK: Skin = { mat: MAT.paper, tone: 0.98 };

/** round it, so far out from its walls, a point about every `every` metres */
function round(w: number, d: number, circle: boolean, out: number, every: number): Pt[] {
  if (circle) {
    const r = w / 2 + out;
    const n = Math.max(8, Math.round((TAU * r) / every));
    return Array.from({ length: n }, (_, i): Pt => [Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r]);
  }
  const [a, b] = [w / 2 + out, d / 2 + out];
  const c: Pt[] = [[-a, -b], [a, -b], [a, b], [-a, b]];
  return c.flatMap((p, i) => {
    const q = c[(i + 1) % 4];
    const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / every));
    return Array.from({ length: n }, (_, k): Pt => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]);
  });
}
/** posts, rails and boards as high as the work */
function scaffold({ solid: m }: Site, ring: Pt[], wider: Pt[], high: number) {
  const LIFT = 2.1;
  const lifts = Math.max(1, Math.ceil(high / LIFT));
  const top = lifts * LIFT + 1;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    const [po, qo] = [wider[i], wider[(i + 1) % wider.length]];
    for (const o of [p, po]) rod(m, [...o, 0], [...o, top], 0.04, IRON, 4);
    for (let n = 1; n <= lifts; n++) {
      const z = n * LIFT;
      m.flat([...p, z], [...q, z], [...qo, z], [...po, z], [0, 0, 1], BOARD);
      rod(m, [...po, z + 0.95], [...qo, z + 0.95], 0.03, IRON, 4);
      rod(m, [...po, z - 0.04], [...qo, z - 0.04], 0.03, IRON, 4);
    }
    // a brace across every third bay
    if (i % 3 === 0) rod(m, [...po, 0.2], [...qo, Math.min(top, LIFT * 2)], 0.025, IRON, 4);
  });
}
/** a tower crane over the middle of it, its arm out over the ground it serves */
function crane({ solid: m }: Site, high: number, arm: number, turn: number) {
  const s = 0.7;
  const legs: Pt[] = [[-s, -s], [s, -s], [s, s], [-s, s]];
  for (const l of legs) rod(m, [...l, 0], [...l, high], 0.09, IRON, 4);
  const BAY = 2.2;
  for (let z = 0, n = 0; z < high - 0.5; z += BAY, n++)
    legs.forEach((l, i) => {
      const q = legs[(i + 1) % 4];
      const up = Math.min(high, z + BAY);
      rod(m, [...((n + i) % 2 ? l : q), z], [...((n + i) % 2 ? q : l), up], 0.045, IRON, 4);
    });
  const at = (u: number, v: number, z: number): P3 => [u * Math.cos(turn) - v * Math.sin(turn), u * Math.sin(turn) + v * Math.cos(turn), z];
  const back = Math.max(5, arm * 0.36);
  for (const v of [-0.45, 0.45]) rod(m, at(-back, v, high), at(arm, v, high), 0.08, IRON, 4);
  rod(m, at(0, 0, high + 1), at(arm, 0, high + 0.6), 0.07, IRON, 4);
  for (let u = -back; u < arm - 1; u += 1.8) {
    rod(m, at(u, -0.45, high), at(u + 0.9, 0, high + 0.95), 0.035, IRON, 4);
    rod(m, at(u + 0.9, 0, high + 0.95), at(u + 1.8, 0.45, high), 0.035, IRON, 4);
  }
  rod(m, at(0, 0, high), at(0, 0, high + 4), 0.12, IRON, 4);
  rod(m, at(0, 0, high + 4), at(arm * 0.72, 0, high + 1), 0.035, IRON, 4);
  rod(m, at(0, 0, high + 4), at(-back, 0, high + 0.2), 0.035, IRON, 4);
  const w = at(-back + 0.8, 0, 0);
  block(m, w[0], w[1], high - 1.5, 1.6, 1.6, 1.5, SLAB);
  const h = at(arm * 0.7, 0, 0);
  rod(m, [h[0], h[1], high], [h[0], h[1], high * 0.55], 0.025, IRON, 4);
  block(m, h[0], h[1], high * 0.55 - 0.5, 1.6, 0.5, 0.5, STACK);
}

/** raise as much of it as there is, where `s` is placed */
export function raiseSite(s: Site, b: CityBuilding, step: number): Raised {
  const form = b.form!;
  const was = b.raise?.was;
  // the old one takes the first steps to come down
  const down = was ? 2 : 0;
  const falling = was && step < down;
  const now = falling ? was : form;
  const flat = TOWN_FORMS[now.kind];
  const high = falling ? was.h * (step ? 0.3 : 0.65) : form.h * ((step - down) / (STEPS - 1 - down)) ** 0.9;
  const d = flat.round ? now.w : now.d;
  const circle = Boolean(flat.round) && now.kind !== "quad";
  const roll = townDice(form.seed + 31);
  const { solid: m } = s;
  // the slab it stands on
  if (circle) {
    const edge = round(now.w, d, true, 0.3, 1.6);
    edge.forEach((p, i) => m.tri({ p: [0, 0, 0.12], n: [0, 0, 1], u: 0, v: 0 }, { p: [...p, 0.12], n: [0, 0, 1], u: p[0], v: p[1] }, { p: [...edge[(i + 1) % edge.length], 0.12], n: [0, 0, 1], u: p[0], v: p[1] }, SLAB));
  } else block(m, 0, 0, 0, now.w + 0.6, d + 0.6, 0.12, SLAB);
  // its columns, on a net of beams: they go up before the walls do
  const [nx, ny] = [Math.max(1, Math.round((now.w - 1.4) / SPAN)), Math.max(1, Math.round((d - 1.4) / SPAN))];
  const [ax, ay] = [now.w / 2 - 0.7, d / 2 - 0.7];
  const within = (px: number, py: number) => !circle || Math.hypot(px, py) < now.w / 2 - 0.4;
  if (high <= 1.2) {
    for (let i = 0; i <= nx; i++) {
      const px = -ax + (2 * ax * i) / nx;
      const long = circle ? 2 * Math.sqrt(Math.max(0, (now.w / 2 - 0.3) ** 2 - px * px)) : 2 * ay;
      if (long > 1) block(m, px, 0, 0.1, 0.34, long, 0.3, BEAM);
    }
    for (let j = 0; j <= ny; j++) {
      const py = -ay + (2 * ay * j) / ny;
      const long = circle ? 2 * Math.sqrt(Math.max(0, (now.w / 2 - 0.3) ** 2 - py * py)) : 2 * ax;
      if (long > 1) block(m, 0, py, 0.1, long, 0.34, 0.3, BEAM);
    }
  }
  if (!falling) for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
    const [px, py] = [-ax + (2 * ax * i) / nx, -ay + (2 * ay * j) / ny];
    const from = high > 1.2 ? high - 0.6 : 0.1;
    if (within(px, py) && from + 3 < form.h + 1) rod(m, [px, py, from], [px, py, from + 1.8 + roll() * 1.6], 0.13, IRON, 6);
  }
  if (high > 1.2) {
    raiseForm({ ...s, cut: high }, now.kind, now, now.seed);
    m.cut = s.glass.cut = Infinity;
    // its floors, open where the work is
    if (high > 4 && !circle && !["emerge", "lift", "sweep", "swale", "tent"].includes(now.kind)) for (let z = 3.4; z < high; z += 3.4) if (high - z < 3.6) block(m, 0, 0, z - 0.25, now.w * 0.86, d * 0.86, 0.22, SLAB);
    scaffold(s, round(now.w, d, circle, 0.7, 2.6), round(now.w, d, circle, 1.5, 2.6).slice(0, round(now.w, d, circle, 0.7, 2.6).length), high);
  }
  // a fence, open before the door; and what is waiting beside it
  const fence = round(now.w, d, circle, 2.3, 2.2);
  fence.forEach((p, i) => {
    const q = fence[(i + 1) % fence.length];
    rod(m, [...p, 0], [...p, 1.15], 0.035, IRON, 4);
    if (p[1] > d / 2 && Math.abs((p[0] + q[0]) / 2) < 1.8) return;
    for (const z of [0.35, 0.72, 1.08]) rod(m, [...p, z], [...q, z], 0.02, IRON, 4);
  });
  const [x, y] = [now.w / 2 + 1.55, d / 2 - 1.2];
  if (!circle) for (let i = 0; i < 3; i++) block(m, x, y - i * 1.5, 0, 0.9, 1.1, 0.3 + roll() * 0.6, i % 2 ? BOARD : STACK);
  if (form.h > 13) crane(s, form.h + 6, Math.max(form.w, d) * 0.62 + 4, roll() * TAU);
  // a lamp left on by night, where one goes in
  return { trees: [], glows: [{ x: 0, y: d / 2 + 1.6, z: 0.1, r: 4.6, k: 0.5 }] } as unknown as Raised;
}
