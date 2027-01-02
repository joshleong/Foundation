/**
 * A model's bodies as parts (cad/parts.ts draws them): each body with the part keys it can stand for (protocol
 * `bodyKeys`: its name and its groups') and its box, and where to look to see some of them whole. Plain three.js maths,
 * no WebGL.
 */
import * as THREE from "three";
import { bodyKeys } from "@foundation/protocol";
import type { Vec3 } from "./camera";

export interface PartBody {
  mesh: THREE.Mesh;
  /** the keys it can stand for, nearest first */
  keys: string[];
  /** its own name and its groups', nearest first */
  names: string[];
  /** its box in the file's coordinates */
  box: THREE.Box3;
}


/** each body of the model with its keys and box (call once per loaded model, before it is in a scene) */
export function bodiesOf(model: { object: THREE.Object3D }): PartBody[] {
  const out: PartBody[] = [];
  model.object.updateMatrixWorld(true);
  model.object.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || o.userData.isHull || o.userData.counts) return;
    // a file with no normals (a glTF of bare positions) is shaded by its faces
    if (!m.geometry.getAttribute("normal")) m.geometry.computeVertexNormals();
    const names: string[] = [];
    for (let p: THREE.Object3D | null = m; p && p !== model.object.parent; p = p.parent) if (p.name) names.push(p.name);
    out.push({ mesh: m, keys: bodyKeys(names), names, box: new THREE.Box3().setFromObject(m) });
  });
  return out;
}

/** the first key of a body that is lit, or null */
export const litKey = (b: PartBody, lit: ReadonlyMap<string, unknown>) => b.keys.find((k) => lit.has(k)) ?? null;

/** where to look to see these bodies whole (all of them when none) */
export function frameOf(bodies: readonly PartBody[], all: readonly PartBody[]): { at: Vec3; radius: number } {
  const box = new THREE.Box3();
  for (const b of bodies.length ? bodies : all) box.union(b.box);
  const s = box.getBoundingSphere(new THREE.Sphere());
  // a lone small part is framed with room round it, so the casing around it says where it is
  const whole = new THREE.Box3();
  for (const b of all) whole.union(b.box);
  const R = whole.getBoundingSphere(new THREE.Sphere()).radius;
  return { at: s.center.toArray() as Vec3, radius: Math.max(s.radius * 1.25, R * 0.28) };
}

/** `zUp`: the file stands on its z axis (a STEP in millimetres), else on y (a glTF) */
/** the middle of some bodies, in the file's coordinates */
export function middleOf(bodies: readonly PartBody[]): Vec3 {
  const box = new THREE.Box3();
  for (const b of bodies) box.union(b.box);
  return box.getCenter(new THREE.Vector3()).toArray() as Vec3;
}
