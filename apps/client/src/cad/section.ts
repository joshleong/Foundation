/**
 * A cut through a part (2026-12-11, Josh: "also implement slicing"; Vision's packages/ui section.ts and packages/heatx
 * section-cap.ts are the pattern). Pure: which axis, how far along the part, which side is taken away, and the plane
 * and the outline that come of it. model.ts draws them.
 */
import { turned, type Axis, type AxisEnd, type Box, type Cam } from "./camera";

export interface Cut {
  axis: Axis;
  /** how far along the part, from its low side (0) to its high side (1) */
  at: number;
  /** false: what is past the cut goes, the low side stays. true: the other way */
  flip: boolean;
  /** the cut face is painted solid (hatched); off, you look into the shell */
  fill: boolean;
}

/** the cut never reaches the part's very ends: there would be nothing left, or nothing cut */
export const CUT_MIN = 0.01;
export const CUT_MAX = 0.99;
export const clampCut = (v: number) => Math.min(CUT_MAX, Math.max(CUT_MIN, v));
const IX: Record<Axis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };

/** where the cut is, in the file's coordinates, and how far that is from the part's low side */
export function cutPlace(cut: Cut, box: Box): { at: number; along: number; whole: number } {
  const i = IX[cut.axis];
  const whole = box.max[i] - box.min[i];
  return { at: box.min[i] + whole * cut.at, along: whole * cut.at, whole };
}

/** the plane, in the file's coordinates: what stays is where normal · p + constant ≥ 0 */
export function cutPlane(cut: Cut, box: Box): { normal: [number, number, number]; constant: number } {
  const i = IX[cut.axis];
  const s = cut.flip ? 1 : -1;
  const normal: [number, number, number] = [0, 0, 0];
  normal[i] = s;
  return { normal, constant: -s * cutPlace(cut, box).at };
}

/** a new cut along an axis, half way, with the half toward the eye taken away so the face is seen */
export function cutFacing(axis: Axis, cam: Pick<Cam, "yaw" | "pitch">, up: AxisEnd, was?: Cut | null): Cut {
  const v: [number, number, number] = [0, 0, 0];
  v[IX[axis]] = 1;
  return { axis, at: was?.axis === axis ? was.at : 0.5, flip: turned(cam, up, v)[2] < 0, fill: was?.fill ?? true };
}

/**
 * Where a plane crosses a mesh: two points a crossed triangle, x y z x y z …, in the mesh's own coordinates (the
 * plane's too). It is the cut's outline, drawn in ink.
 */
export function crossings(position: ArrayLike<number>, index: ArrayLike<number> | null, normal: ArrayLike<number>, constant: number): number[] {
  const out: number[] = [];
  const n = index ? index.length : position.length / 3;
  const [a, b, c] = [normal[0], normal[1], normal[2]];
  const side = (v: number) => a * position[v * 3] + b * position[v * 3 + 1] + c * position[v * 3 + 2] + constant;
  const v = [0, 0, 0], d = [0, 0, 0];
  for (let t = 0; t < n; t += 3) {
    for (let k = 0; k < 3; k++) {
      v[k] = index ? index[t + k] : t + k;
      d[k] = side(v[k]);
    }
    // a vertex right on the plane counts as past it, so a shared edge is crossed once
    const s0 = d[0] >= 0, s1 = d[1] >= 0, s2 = d[2] >= 0;
    if (s0 === s1 && s1 === s2) continue;
    for (let k = 0; k < 3; k++) {
      const j = (k + 1) % 3;
      if (d[k] >= 0 === d[j] >= 0) continue;
      const f = d[k] / (d[k] - d[j]);
      for (let m = 0; m < 3; m++) out.push(position[v[k] * 3 + m] + (position[v[j] * 3 + m] - position[v[k] * 3 + m]) * f);
    }
  }
  return out;
}
