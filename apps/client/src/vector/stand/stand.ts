/**
 * What a drawing stands on (a "stand" plugin's answer, docs/plugins.md): turned things (a bottle, a cup), a bag, a box,
 * in millimetres, and the face the drawing lies on. A script's answer is a stranger's: it is rebuilt here from the
 * fields named, and the surfaces are plain mathematics the 3D view (scene.ts) and the tests share.
 */
import { VECTOR_FILL } from "@foundation/protocol";

interface Skin {
  color: string;
  /** 0 a mirror, 1 chalk */
  rough: number;
  metal: number;
  /** a clear coat over it: glass, lacquer */
  coat: number;
  /** how much shows through */
  clear: number;
}
export type StandPart = Skin &
  (
    | { kind: "turned"; /** radius and height, from the floor up */ profile: Array<[number, number]> }
    | { kind: "bag"; w: number; h: number; d: number; top: "fold" | "open"; tie: boolean; valve: boolean }
    | { kind: "box"; w: number; h: number; d: number }
  );
export interface StandFace {
  /** which part it lies on */
  on: number;
  w: number;
  h: number;
  /** its foot, over the floor */
  up: number;
  /** round the thing, in degrees */
  turn: number;
  rough: number;
  metal: number;
}
export interface Stand {
  parts: StandPart[];
  face: StandFace;
  eye: { turn: number; tilt: number };
}
export type Spot = [number, number, number];

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const COLOR = /^#[0-9a-f]{6}$/i;

export function standFrom(v: unknown): Stand | null {
  if (!isRec(v) || !Array.isArray(v.parts) || !isRec(v.face)) return null;
  const parts = v.parts.slice(0, 24).flatMap((p): StandPart[] => {
    if (!isRec(p)) return [];
    const skin: Skin = { color: typeof p.color === "string" && COLOR.test(p.color) ? p.color : VECTOR_FILL, rough: num(p.rough, 0.02, 1, 0.8), metal: num(p.metal, 0, 1, 0), coat: num(p.coat, 0, 1, 0), clear: num(p.clear, 0, 0.95, 0) };
    if (p.kind === "turned") {
      const profile = (Array.isArray(p.profile) ? p.profile.slice(0, 400) : []).flatMap((q): Array<[number, number]> => (Array.isArray(q) && typeof q[0] === "number" && typeof q[1] === "number" && Number.isFinite(q[0]) && Number.isFinite(q[1]) ? [[Math.min(2000, Math.max(0, q[0])), Math.min(4000, Math.max(-10, q[1]))]] : []));
      return profile.length > 1 ? [{ kind: "turned", profile, ...skin }] : [];
    }
    const size = { w: num(p.w, 1, 4000, 100), h: num(p.h, 1, 4000, 200), d: num(p.d, 1, 4000, 60) };
    if (p.kind === "bag") return [{ kind: "bag", ...size, top: p.top === "open" ? "open" : "fold", tie: p.tie === true, valve: p.valve === true, ...skin }];
    return p.kind === "box" ? [{ kind: "box", ...size, ...skin }] : [];
  });
  const on = num(v.face.on, 0, 23, 0) | 0;
  if (!parts[on]) return null;
  const eye = isRec(v.eye) ? v.eye : {};
  return {
    parts,
    face: { on, w: num(v.face.w, 1, 6000, 60), h: num(v.face.h, 1, 6000, 60), up: num(v.face.up, -100, 4000, 0), turn: num(v.face.turn, -360, 360, 0), rough: num(v.face.rough, 0.02, 1, 0.85), metal: num(v.face.metal, 0, 1, 0) },
    eye: { turn: num(eye.turn, -180, 180, 24), tilt: num(eye.tilt, -20, 80, 8) },
  };
}

/** a turned thing's radius at a height */
export function radiusAt(profile: ReadonlyArray<readonly [number, number]>, y: number): number {
  let best: number | null = null;
  for (let i = 1; i < profile.length; i++) {
    const [a, b] = [profile[i - 1]!, profile[i]!];
    const [lo, hi] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    if (y < lo - 1e-6 || y > hi + 1e-6) continue;
    const r = hi - lo < 1e-6 ? Math.max(a[0], b[0]) : a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
    // an outside and an inside wall at one height: the label lies on the outside one
    if (best === null || r > best) best = r;
  }
  return best ?? profile.reduce((m, p) => Math.max(m, p[0]), 0);
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** a filled bag at a height: how wide, how deep and how square it is there. It stands on a flat foot and closes to a seam */
export function bagAt(b: { w: number; h: number; d: number; top: "fold" | "open" }, y: number): { w: number; d: number; n: number } {
  const t = Math.min(1, Math.max(0, y / b.h));
  const close = b.top === "open" ? smooth(0.55, 1.05, t) * 0.45 : smooth(0.42, 0.97, t);
  // full a little over the foot, as beans settle
  const full = 1 + 0.07 * Math.sin(Math.min(1, t / 0.6) * Math.PI);
  const d = Math.max(0.6, b.d * (1 - close) * full);
  return { w: b.w - b.d * 0.12 * (1 - close), d, n: 2.4 + 5 * (1 - smooth(0, 0.7, t)) };
}

/** how far a filled bag's paper stands out or in at a place: small, the same on every bag of its size, and none at the foot */
export function creaseAt(b: { w: number; h: number; d: number }, x: number, y: number): number {
  const a = x / b.w;
  return (Math.sin(y * 0.11 + Math.sin(a * 6) * 2) * Math.sin(a * 10 + y * 0.05) * 0.5 + Math.sin(y * 0.31 + a * 18) * 0.22) * Math.min(1, y / (b.h * 0.25)) * (b.d / 90);
}
/** where a place on a part's front is: `u` millimetres along it from its middle, `y` up from the floor, `off` out from it */
export function onFront(part: StandPart, u: number, y: number, off = 0): Spot {
  if (part.kind === "turned") {
    const r = Math.max(0.5, radiusAt(part.profile, y)) + off;
    const a = u / r;
    return [Math.sin(a) * r, y, Math.cos(a) * r];
  }
  if (part.kind === "box") return [u, y, part.d / 2 + off];
  const { w, d, n } = bagAt(part, y);
  const x = Math.min(0.999, Math.max(-0.999, u / (w / 2)));
  return [(x * w) / 2, y, (d / 2) * Math.pow(1 - Math.pow(Math.abs(x), n), 1 / n) + creaseAt(part, (x * w) / 2, y) + off];
}
/** the widest a face can lie on a part without going past its edge, or meeting itself round the back */
export function faceRoom(part: StandPart, up: number, h: number): number {
  if (part.kind === "turned") return 2 * Math.PI * Math.min(radiusAt(part.profile, up), radiusAt(part.profile, up + h));
  return part.kind === "box" ? part.w : bagAt(part, up).w;
}
