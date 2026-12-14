/**
 * Moving a note drawn on a part (2026-12-13, Josh: "the ability to move the 3D draw around as it might not be on the
 * right depth"): pure, so it is tested without a stage. A note is moved whole, every point by the same step, in the
 * file's coordinates: across the screen at its own depth (the stage's `across`), toward the eye or away from it, or
 * laid onto the part under it (the stage's `onto`).
 */
import type { CadNote } from "@foundation/protocol";
import type { Vec3 } from "./camera";

/** the note with every point moved by `by` */
export function shifted(n: CadNote, by: Vec3): CadNote {
  return { ...n, points: n.points.map((v, i) => v + by[i % 3]) };
}

/** a step toward the eye (positive) or away from it, `share` of the part's radius */
export const toward = (eye: Vec3, radius: number, share: number): Vec3 => [eye[0] * radius * share, eye[1] * radius * share, eye[2] * radius * share];

/** the middle of a note: where its bar stands */
export function middleOf(n: CadNote): Vec3 {
  const lo: Vec3 = [Infinity, Infinity, Infinity];
  const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n.points.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], n.points[i]);
    hi[i % 3] = Math.max(hi[i % 3], n.points[i]);
  }
  return [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
}

/** where what a note says is pinned: words at a point are at it; a stroke says it at its end */
export const pinOf = (n: CadNote): Vec3 => {
  const k = n.points.length - 3;
  return [n.points[k], n.points[k + 1], n.points[k + 2]];
};

/** a note pinned with words or a voice: it shows a label */
export const says = (n: CadNote) => n.kind === "text" || !!n.text || !!n.voice;

/** the step between two points, b − a */
export const between3 = (a: Vec3, b: Vec3): Vec3 => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
