/**
 * A model drawn as a parts diagram (panels/ChecklistModel.tsx): the parts a checklist's pick covers lit in the tone they
 * stand in (failing, passing, not read yet), every other body a faint ghost so the lit ones read through the casing,
 * and the camera framing what is lit. With nothing lit the unit is itself: the file's own colours, in a lit room, every
 * edge drawn (2026-12-31, Josh: "we have higher quality cads"; it was one flat grey). Each body knows the part keys it can stand for (protocol `bodyKeys`: its name and
 * its groups'), so a GLB whose nodes are named by part number, or a STEP whose parts are, lights by itself.
 *
 * One WebGL context while it is live; `still()` before `dispose()` leaves a picture in its place (as cad/stage.ts does).
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { PartTone } from "@foundation/protocol";
import { partGrey, type Model } from "./model";
import type { PartBody } from "./partBodies";
import { tokenColor } from "./stage";
import type { Vec3 } from "./camera";

/** how a body is drawn: in a tone, plain (nothing picked) or a ghost (something else is) */
export type BodyLook = PartTone | "plain" | "ghost";
export const TONE_TOKEN: Record<PartTone, string> = { fail: "--color-bad", pass: "--color-ok", open: "--color-warn" };

const FOV = 28;
/** how dark a body's edges are drawn in each look */
const EDGE: Record<BodyLook, number> = { plain: 0.5, ghost: 0.13, fail: 0.6, pass: 0.6, open: 0.6 };
/** past this many triangles no edges are drawn (as cad/model.ts) */
const EDGE_LIMIT = 1_500_000;
/** the most pixels a view is drawn with */
const MOST = 5_000_000;

/** a body's feature edges, found once */
function edgesOf(mesh: THREE.Mesh): THREE.LineSegments {
  let lines = mesh.userData.partEdges as THREE.LineSegments | undefined;
  if (!lines) {
    mesh.userData.partEdges = lines = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 28));
    lines.raycast = () => {};
    mesh.add(lines);
  }
  return lines;
}

export interface PartsCam {
  yaw: number;
  pitch: number;
  /** what the middle of the frame looks at, in the file's coordinates, and how much of the frame it fills */
  at: Vec3;
  radius: number;
}

export function partsStage(model: Model, bodies: readonly PartBody[], w: number, h: number, zUp = false) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  const scene = new THREE.Scene();
  const sky = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.55);
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  // a room to stand in: what is round it is what tells a curve from a flat, and metal from paint
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = room;
  renderer.toneMapping = THREE.NeutralToneMapping;
  scene.add(sky, key);
  scene.add(model.object);
  const camera = new THREE.PerspectiveCamera(FOV, w / h, 1, 10);
  if (zUp) camera.up.set(0, 0, 1);

  const size = { w: 0, h: 0, drawn: 0 };
  /** `drawn`: how large the card is on the screen for its own size, so it is as sharp zoomed in as it is at rest */
  const resize = (nw: number, nh: number, drawn = 1) => {
    if (nw === size.w && nh === size.h && drawn === size.drawn) return;
    Object.assign(size, { w: nw, h: nh, drawn });
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(Math.min(Math.max(dpr, dpr * drawn), Math.sqrt(MOST / (nw * nh))));
    renderer.setSize(nw, nh, false);
    camera.aspect = nw / nh;
  };
  resize(w, h);

  // one material per look, shared by every body in it
  const mats = new Map<BodyLook, THREE.MeshStandardMaterial>();
  const inks = new Map<BodyLook, THREE.LineBasicMaterial>();
  const edged = model.triangles <= EDGE_LIMIT;
  // what each body wears in the file: the plain look
  const own = new Map(bodies.map((b) => [b.mesh, (b.mesh.userData.own ??= b.mesh.material) as THREE.Material | THREE.Material[]]));
  const paint = (dark: boolean) => {
    for (const m of [...mats.values(), ...inks.values()]) m.dispose();
    mats.clear();
    inks.clear();
    const ink = tokenColor("--color-frost");
    for (const [look, opacity] of Object.entries(EDGE) as [BodyLook, number][]) inks.set(look, new THREE.LineBasicMaterial({ color: ink, transparent: true, opacity: dark ? opacity * 0.7 : opacity, depthWrite: false }));
    scene.environmentIntensity = dark ? 0.35 : 0.6;
    const grey = dark ? partGrey().multiplyScalar(0.7) : partGrey();
    mats.set("ghost", new THREE.MeshStandardMaterial({ color: grey, metalness: 0, roughness: 1, transparent: true, opacity: dark ? 0.08 : 0.12, depthWrite: false, side: THREE.DoubleSide }));
    for (const t of Object.keys(TONE_TOKEN) as PartTone[]) {
      const c = tokenColor(TONE_TOKEN[t]);
      mats.set(t, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: dark ? 0.35 : 0.22, metalness: 0.05, roughness: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    }
    sky.color.set(dark ? 0xdfe8ff : 0xffffff);
    sky.groundColor.set(dark ? 0x101828 : 0xb9b2a4);
  };
  let dark: boolean | null = null;

  const pose = (cam: PartsCam) => {
    const d = cam.radius / Math.sin(((FOV / 2) * Math.PI) / 180) / Math.min(1, camera.aspect);
    const cp = Math.cos(cam.pitch);
    const eye = zUp ? new THREE.Vector3(Math.sin(cam.yaw) * cp, -Math.cos(cam.yaw) * cp, Math.sin(cam.pitch)) : new THREE.Vector3(Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), Math.cos(cam.yaw) * cp);
    const at = new THREE.Vector3(...cam.at);
    camera.position.copy(at).addScaledVector(eye, d);
    camera.near = Math.max(1e-3, d - model.ball.radius * 2.2);
    camera.far = d + model.ball.radius * 2.2;
    camera.lookAt(at);
    camera.updateProjectionMatrix();
    key.position.copy(camera.position).addScaledVector(camera.up, d * 0.6);
  };

  return {
    canvas: renderer.domElement,
    resize,
    /** draw it: each body in its look, from the camera */
    show(looks: ReadonlyMap<THREE.Mesh, BodyLook>, night: boolean, cam: PartsCam) {
      if (dark !== night) paint((dark = night));
      for (const b of bodies) {
        const look = looks.get(b.mesh) ?? "plain";
        b.mesh.material = mats.get(look) ?? own.get(b.mesh)!;
        if (edged) edgesOf(b.mesh).material = inks.get(look)!;
        // ghosts draw after the solid bodies, so the lit parts read through them
        b.mesh.renderOrder = look === "ghost" ? 1 : 0;
      }
      pose(cam);
      renderer.render(scene, camera);
    },
    /** a file point on the frame now, 0…1 (and whether it is in front of the eye) */
    project(p: Vec3): { x: number; y: number; front: boolean } {
      const v = new THREE.Vector3(...p).project(camera);
      return { x: (v.x + 1) / 2, y: (1 - v.y) / 2, front: v.z < 1 };
    },
    /** the body under a point of the frame (0…1), solid bodies before ghosts */
    pick(x: number, y: number, ghosts: boolean): PartBody | null {
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), camera);
      const hits = ray.intersectObjects(bodies.map((b) => b.mesh), false);
      const solid = hits.find((h) => (h.object as THREE.Mesh).renderOrder === 0) ?? (ghosts ? hits[0] : undefined);
      return solid ? (bodies.find((b) => b.mesh === solid.object) ?? null) : null;
    },
    still: () => renderer.domElement.toDataURL("image/png"),
    dispose() {
      for (const m of [...mats.values(), ...inks.values()]) m.dispose();
      room.dispose();
      for (const [mesh, m] of own) mesh.material = m;
      model.object.removeFromParent();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
export type PartsStage = ReturnType<typeof partsStage>;
