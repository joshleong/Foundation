/**
 * A model as the parts a person would name (2026-12-31, Josh: "let it make the cad really come alive"), and where each
 * goes when the model is pulled apart. Plain three.js maths, no WebGL, and nothing here is kept: it is read from the
 * file each time, so a new file has its own parts.
 *
 * A body is one mesh; a part is what a parts list would count. Bodies of one name are one part ("PF-1003" the ring and
 * "PF-1003" the group of spokes), and a named group whose bodies differ only by a number is one part too ("Coil" and
 * not "Coil fin 1" … "Coil fin 26").
 */
import * as THREE from "three";
import { partKey } from "@foundation/protocol";
import { ballOf, type Ball, type Box, type Vec3 } from "./camera";
import type { Model } from "./model";
import { bodiesOf, type PartBody } from "./partBodies";

export interface Part {
  key: string;
  name: string;
  bodies: PartBody[];
  /** its box in the file's coordinates, together */
  box: Box;
  /** how far it goes, in the file's units, with the model pulled all the way apart */
  away: Vec3;
}
export interface Assembly {
  parts: Part[];
  /** each body's part */
  of: Map<THREE.Object3D, Part>;
  /** how much bigger the model's ball is, pulled all the way apart */
  spread: number;
}

/** past this many parts the list, the labels and the pulling apart are of no use to a person */
export const PARTS_MAX = 400;

const tailless = (s: string) => s.trim().replace(/[\s_.#-]*\d{1,3}$/, "");
/** names an exporter makes up, which say nothing */
const MADE_UP = /^(mesh|object|node|solid|body|geometry|primitive|group|part|shape|root|scene|compound|default|component)?[\s_.:-]*\d*$/i;
export const saysSomething = (name: string) => !!name.trim() && !MADE_UP.test(name.trim());

/** the named group a body is one numbered piece of, or null */
function familyOf(mesh: THREE.Object3D, top: THREE.Object3D): THREE.Object3D | null {
  const stem = tailless(mesh.name);
  for (let g = mesh.parent; g && g !== top; g = g.parent) {
    if (!saysSomething(g.name)) continue;
    let pieces = 0;
    let same = true;
    g.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh || o.userData.isHull || o.userData.counts) return;
      pieces++;
      if (saysSomething(o.name) && tailless(o.name) !== stem) same = false;
    });
    return same && pieces > 1 ? g : null;
  }
  return null;
}

const boxOf = (bodies: readonly PartBody[]): Box => {
  const b = new THREE.Box3();
  for (const x of bodies) b.union(x.box);
  return { min: b.min.toArray() as Vec3, max: b.max.toArray() as Vec3 };
};

/** parts pulled from the middle go this far past where they stand, in their own distance from it */
const REACH = 1.15;
/** parts on the model's own middle (a bore's bearing, a stack on one axis) go along the axis it stands on instead */
const CENTRED = 0.06;

/** where each part goes: out from the middle, and what sits on the middle up and down its axis, the biggest staying */
export function pulled(parts: ReadonlyArray<{ box: Box }>, ball: Ball, axis: 0 | 1 | 2): Vec3[] {
  const balls = parts.map((p) => ballOf(p.box));
  const centred = balls
    .map((b, i) => ({ i, d: Math.hypot(...b.centre.map((v, k) => v - ball.centre[k])), at: b.centre[axis], size: b.radius }))
    .filter((b) => b.d < ball.radius * CENTRED)
    .sort((a, b) => b.size - a.size);
  const out: Vec3[] = balls.map((b) => b.centre.map((v, k) => (v - ball.centre[k]) * REACH) as Vec3);
  centred.forEach(({ i }, n) => {
    const v: Vec3 = [0, 0, 0];
    // 0, then up, down, up further…
    v[axis] = n === 0 ? 0 : (n % 2 ? 1 : -1) * Math.ceil(n / 2) * ball.radius * 0.75;
    out[i] = v;
  });
  return out;
}

export function assemblyFrom(model: Pick<Model, "object" | "ball" | "units">): Assembly {
  const bodies = bodiesOf(model);
  const made = new Map<string, { name: string; bodies: PartBody[] }>();
  let unnamed = 0;
  for (const b of bodies) {
    const family = familyOf(b.mesh, model.object);
    const own = family?.name ?? (saysSomething(b.mesh.name) ? b.mesh.name : "");
    // a body its exporter left without a name takes its group's, when that group says what it is
    let name = own.trim();
    for (let g = b.mesh.parent; !name && g && g !== model.object; g = g.parent) if (saysSomething(g.name)) name = g.name.trim();
    if (!name) name = `Part ${++unnamed}`;
    const key = partKey(name) || name;
    const had = made.get(key);
    if (had) had.bodies.push(b);
    else made.set(key, { name, bodies: [b] });
  }
  const loose = [...made].map(([key, p]) => ({ key, ...p, box: boxOf(p.bodies) }));
  const away = loose.length > 1 && loose.length <= PARTS_MAX ? pulled(loose, model.ball, model.units === "mm" ? 2 : 1) : loose.map((): Vec3 => [0, 0, 0]);
  const parts: Part[] = loose.map((p, i) => ({ ...p, away: away[i] }));
  let spread = 1;
  for (const p of parts) {
    const b = ballOf(p.box);
    spread = Math.max(spread, (Math.hypot(...b.centre.map((v, k) => v + p.away[k] - model.ball.centre[k])) + b.radius) / model.ball.radius);
  }
  const of = new Map<THREE.Object3D, Part>();
  for (const p of parts) for (const b of p.bodies) of.set(b.mesh, p);
  return { parts, of, spread };
}

const read = new WeakMap<THREE.Object3D, Assembly>();
/** a model's parts, read once (before it is first put in a scene, where its boxes are the file's) */
export function assemblyOf(model: Model): Assembly {
  let a = read.get(model.object);
  if (!a) read.set(model.object, (a = assemblyFrom(model)));
  return a;
}

/** the model's box as a view pulled `k` of the way apart frames it: about the same middle, so a zoom of 1 holds it all */
export function grown(box: Box, spread: number, k: number): Box {
  const g = 1 + (spread - 1) * k;
  const mid = box.min.map((v, i) => (v + box.max[i]) / 2);
  return { min: mid.map((m, i) => m - (m - box.min[i]) * g) as Vec3, max: mid.map((m, i) => m + (box.max[i] - m) * g) as Vec3 };
}
