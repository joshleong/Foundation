/**
 * Where a CAD card's part is looked at from: pure maths, so the gizmo, the words pinned to the part and the stills all
 * work from one description with no WebGL (model.ts `stage` draws it). Ported in spirit from Vision's stage rig
 * (packages/ui stage-camera.ts): look along an axis, the isometric corner, turn, tilt, perspective or parallel, fit.
 *
 * The eye stays put and the part turns in front of it: the file's chosen `up` axis is stood upright, the part is
 * yawed about it, then pitched. All three are rotations, so a file direction becomes [right, up, toward the eye].
 */

export type Axis = "x" | "y" | "z";
export type AxisEnd = `${"+" | "-"}${Axis}`;
export type Vec3 = [number, number, number];
export const AXES: readonly Axis[] = ["x", "y", "z"];

export interface Cam {
  yaw: number;
  pitch: number;
  /** 1 frames the part's whole sphere, so it never leaves the frame while it turns */
  zoom: number;
  /** what the middle of the frame looks at, off the part's middle: right and up, in the part's radii */
  panX: number;
  panY: number;
  /** 1 perspective … 0 parallel (a glide between them passes through) */
  lens: number;
}

export const HOME: Cam = { yaw: -0.7, pitch: 0.45, zoom: 1, panX: 0, panY: 0, lens: 1 };
export const ISO = { yaw: -Math.PI / 4, pitch: Math.atan(Math.SQRT1_2) };
export const MAX_PITCH = Math.PI / 2;
export const ZOOM = { min: 0.5, max: 12 };

const rad = (deg: number) => (deg * Math.PI) / 180;
/** the whole angle of view: perspective, and the very long lens parallel is drawn through (as Vision's rig does) */
const FOV = { perspective: 30, parallel: 1 };
const halfTan = (lens: number) => Math.tan(rad(FOV.parallel) / 2) + (Math.tan(rad(FOV.perspective) / 2) - Math.tan(rad(FOV.parallel) / 2)) * lens;
export const fovOf = (lens: number) => (Math.atan(halfTan(lens)) * 360) / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// ---------- standing the part up ----------

/** a file direction with its `up` axis stood along +y (a rotation, never a mirror) */
export function stand(up: AxisEnd, [x, y, z]: Vec3): Vec3 {
  switch (up) {
    case "+y": return [x, y, z];
    case "+z": return [x, z, -y];
    case "+x": return [-y, x, z];
    case "-z": return [x, -z, y];
    case "-y": return [x, -y, -z];
    case "-x": return [y, -x, z];
  }
}
/** the way back from `stand` */
export function lay(up: AxisEnd, [x, y, z]: Vec3): Vec3 {
  switch (up) {
    case "+y": return [x, y, z];
    case "+z": return [x, -z, y];
    case "+x": return [y, -x, z];
    case "-z": return [x, z, -y];
    case "-y": return [x, -y, -z];
    case "-x": return [-y, x, z];
  }
}

export function axisVec(end: AxisEnd): Vec3 {
  const s = end[0] === "+" ? 1 : -1;
  return [end[1] === "x" ? s : 0, end[1] === "y" ? s : 0, end[1] === "z" ? s : 0];
}

/** a file direction as the eye sees it: [right, up, toward the eye] */
export function turned(cam: Pick<Cam, "yaw" | "pitch">, up: AxisEnd, v: Vec3): Vec3 {
  const [x, y, z] = stand(up, v);
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const rx = x * cy + z * sy, rz = -x * sy + z * cy;
  return [rx, y * cp - rz * sp, y * sp + rz * cp];
}
/** the file direction that is `v` to the eye */
export function unturned(cam: Pick<Cam, "yaw" | "pitch">, up: AxisEnd, [x, y, z]: Vec3): Vec3 {
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const hy = y * cp + z * sp, rz = -y * sp + z * cp;
  return lay(up, [x * cy - rz * sy, hy, x * sy + rz * cy]);
}
/** the way from the part to the eye, in the file's directions */
export const eyeOf = (cam: Pick<Cam, "yaw" | "pitch">, up: AxisEnd): Vec3 => unturned(cam, up, [0, 0, 1]);

// ---------- the moves ----------

/** the yaw and pitch that look at the part from `dir` (a file direction, from the part to the eye) */
export function lookFrom(up: AxisEnd, dir: Vec3): { yaw: number; pitch: number } {
  const [x, y, z] = stand(up, dir);
  const flat = Math.hypot(x, z);
  return { yaw: flat < 1e-6 ? 0 : Math.atan2(-x, z) + 0, pitch: Math.atan2(y, flat) + 0 };
}
export const lookAlong = (up: AxisEnd, end: AxisEnd) => lookFrom(up, axisVec(end));

/** the axis end most toward the eye now */
export function facing(cam: Pick<Cam, "yaw" | "pitch">, up: AxisEnd): AxisEnd {
  const e = eyeOf(cam, up);
  const k = Math.abs(e[0]) >= Math.abs(e[1]) && Math.abs(e[0]) >= Math.abs(e[2]) ? 0 : Math.abs(e[1]) >= Math.abs(e[2]) ? 1 : 2;
  return `${e[k] >= 0 ? "+" : "-"}${AXES[k]}`;
}

export function moved(cam: Cam, by: Partial<Cam>): Cam {
  const c = { ...cam, ...by };
  return { ...c, pitch: clamp(c.pitch, -MAX_PITCH, MAX_PITCH), zoom: clamp(c.zoom, ZOOM.min, ZOOM.max), panX: clamp(c.panX, -2, 2), panY: clamp(c.panY, -2, 2) };
}

/** part of the way from one view to another, the short way round */
export function between(a: Cam, b: Cam, k: number): Cam {
  const mix = (p: number, q: number) => p + (q - p) * k;
  const spin = b.yaw - a.yaw;
  return { yaw: a.yaw + (spin - Math.round(spin / (2 * Math.PI)) * 2 * Math.PI) * k, pitch: mix(a.pitch, b.pitch), zoom: mix(a.zoom, b.zoom), panX: mix(a.panX, b.panX), panY: mix(a.panY, b.panY), lens: mix(a.lens, b.lens) };
}
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ---------- the frame ----------

/** how far the eye stands, in the part's radii, for its sphere to fill the frame's shorter side */
export function eyeDistance(lens: number, aspect: number): number {
  const t = halfTan(lens) * Math.min(1, aspect);
  return 1.05 / Math.sin(Math.atan(t));
}

/** the part's middle and the radius of the sphere round it */
export interface Ball {
  centre: Vec3;
  radius: number;
}
export interface Box {
  min: Vec3;
  max: Vec3;
}
export const ballOf = ({ min, max }: Box): Ball => ({
  centre: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
  radius: Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2 || 1,
});

/** how much of the part the frame holds from side to side, in its radii: what a drag across it moves by */
export const frameWidth = (cam: Cam, aspect: number) => (2 * eyeDistance(cam.lens, aspect) * halfTan(cam.lens) * aspect) / cam.zoom;

/** a point of the file on the frame: 0…1 from its left and its top (past them when it is outside) */
export function project(cam: Cam, up: AxisEnd, ball: Ball, aspect: number, p: Vec3): { x: number; y: number } {
  const r = ball.radius;
  const [x, y, z] = turned(cam, up, [(p[0] - ball.centre[0]) / r, (p[1] - ball.centre[1]) / r, (p[2] - ball.centre[2]) / r]);
  const half = ((eyeDistance(cam.lens, aspect) - z) * halfTan(cam.lens)) / cam.zoom;
  return { x: 0.5 + (x - cam.panX) / (2 * half * aspect), y: 0.5 - (y - cam.panY) / (2 * half) };
}

const corners = ({ min, max }: Box): Vec3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);

/** the same view with the part's box filling `share` of the frame: as close as it goes without being cut off */
export function fitted(cam: Cam, up: AxisEnd, box: Box, aspect: number, share = 0.86): Cam {
  const ball = ballOf(box);
  let c: Cam = { ...cam, zoom: 1, panX: 0, panY: 0 };
  // twice: in perspective the middle of the corners' frame moves a little as it closes in
  for (let i = 0; i < 2; i++) {
    const at = corners(box).map((p) => project(c, up, ball, aspect, p));
    const xs = at.map((p) => p.x), ys = at.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const half = (eyeDistance(c.lens, aspect) * halfTan(c.lens)) / c.zoom;
    c = moved(c, {
      panX: c.panX + ((x0 + x1) / 2 - 0.5) * 2 * half * aspect,
      panY: c.panY - ((y0 + y1) / 2 - 0.5) * 2 * half,
      zoom: c.zoom * (share / Math.max(x1 - x0, y1 - y0, 1e-6)),
    });
  }
  return c;
}
