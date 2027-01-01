/**
 * CAD on a card, the way Vision's ModelForm reads it (Vision
 * apps/vision/src/modelform/mesh.ts): STEP and IGES through OpenCascade
 * (occt.ts, in a worker, loaded only when a B-rep file is shown),
 * STL / OBJ / GLB / 3MF through three.js's loaders. Everything runs here, in the
 * browser; nothing leaves the machine.
 */

import * as THREE from "three";
import type { Solids } from "./occt";
import type { SolidsReply, SolidsRequest } from "./occtWorker";
import type { CadLook } from "./look";
import { ballOf, type Ball, type Box } from "./camera";

let worker: Worker | null = null;
let asked = 0;
const waiting = new Map<number, { ok(s: Solids): void; no(e: Error): void }>();
/** read off the page's thread; on it only where there are no workers */
async function solidsOf(kind: "step" | "iges", bytes: Uint8Array): Promise<Solids> {
  if (typeof Worker === "undefined") return (await import("./occt")).readSolids(kind, bytes);
  if (!worker) {
    worker = new Worker(new URL("./occtWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<SolidsReply>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if ("error" in e.data) w?.no(new Error(e.data.error));
      else w?.ok(e.data.solids);
    };
    // it went down (out of memory, most likely): whoever waits is told, and the next file starts another
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      for (const w of waiting.values()) w.no(new Error("This file couldn't be read: it may be too large for this computer."));
      waiting.clear();
    };
  }
  const id = ++asked;
  return new Promise((ok, no) => {
    waiting.set(id, { ok, no });
    worker!.postMessage({ id, kind, bytes } satisfies SolidsRequest);
  });
}

/** the file's own assembly: its groups and parts by their names, each part in its colour and each face in its own */
export function fromSolids(s: Solids): THREE.Group {
  const mesh = (i: number) => {
    const m = s.meshes[i];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(m.position, 3));
    if (m.normal) g.setAttribute("normal", new THREE.BufferAttribute(m.normal, 3));
    g.setIndex(new THREE.BufferAttribute(m.index, 1));
    if (!m.normal) g.computeVertexNormals();
    const own = material(m.color);
    let skin: THREE.Material | THREE.Material[] = own;
    if (m.faces.length) {
      const skins: THREE.Material[] = [own];
      const at = new Map<string, number>();
      let done = 0;
      for (const f of [...m.faces].sort((a, b) => a.first - b.first)) {
        const key = f.color.join();
        if (!at.has(key)) at.set(key, skins.push(material(f.color)) - 1);
        if (f.first > done) g.addGroup(done * 3, (f.first - done) * 3, 0);
        g.addGroup(f.first * 3, (f.last - f.first + 1) * 3, at.get(key)!);
        done = f.last + 1;
      }
      if (done * 3 < m.index.length) g.addGroup(done * 3, m.index.length - done * 3, 0);
      skin = skins;
    }
    const out = new THREE.Mesh(g, skin);
    out.name = m.name;
    return out;
  };
  const group = (n: Solids["root"]): THREE.Group => {
    const g = new THREE.Group();
    g.name = n.name;
    for (const i of n.meshes) g.add(mesh(i));
    for (const c of n.children) g.add(group(c));
    return g;
  };
  return group(s.root);
}

export { MODEL_EXT } from "@foundation/protocol";

/** a part with no colour of its own is this grey */
export const partGrey = () => new THREE.Color("#c9cdd3");

/** a part's material: its own colour, or the grey (also #/design's part, design/CadLooksDemo.tsx) */
export const material = (color?: [number, number, number]) =>
  new THREE.MeshStandardMaterial({
    color: color ? new THREE.Color(color[0], color[1], color[2]) : partGrey(),
    metalness: 0.15,
    roughness: 0.55,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

/** past this many triangles a card draws no edges (finding them would hold the page up) */
const EDGE_LIMIT = 1_500_000;
/** a crease sharper than this between two faces is an edge worth drawing (a tessellated curve's facets are not) */
const CREASE_DEG = 28;

type Look = CadLook;

/**
 * An outline round the part's silhouette (where a curved side turns away, which no crease marks): its back
 * faces, pushed out along their normals by `width` and drawn in ink behind the part, so only a rim shows.
 */
function hullMaterial(width: number) {
  const m = new THREE.MeshBasicMaterial({ side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.hullWidth = { value: width };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float hullWidth;").replace("#include <begin_vertex>", "vec3 transformed = vec3( position ) + normalize( normal ) * hullWidth;");
  };
  return m;
}

/**
 * Dress the part for a look (cad/look.ts): its materials, its feature edges and its outline, each made once per
 * mesh and kept. The part's own materials stay in `userData.base`, so every look starts from them.
 */
export function dress(model: Model, look: Look, dark: boolean) {
  const edges = look !== "shaded" && model.triangles <= EDGE_LIMIT;
  const outline = (look === "cad" || look === "lines") && model.triangles <= EDGE_LIMIT;
  const ink = new THREE.Color(look === "lines" && dark ? 0xeeeeee : 0x1b1a17);
  // about a pixel and a half on a card, whatever the part's size (the stage frames its whole radius)
  const width = (model.size.length() / 2) * 0.006;
  const meshes: THREE.Mesh[] = [];
  model.object.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.isHull && !o.userData.counts) meshes.push(o as THREE.Mesh);
  });
  for (const mesh of meshes) {
    const base = (mesh.userData.base ??= mesh.material) as THREE.Material | THREE.Material[];
    const dressed = (mesh.userData.looks ??= {}) as Record<string, THREE.Material | THREE.Material[]>;
    const make = (m: THREE.Material): THREE.Material => {
      const color = (m as THREE.MeshStandardMaterial).color ?? partGrey();
      const common = { side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
      if (look === "cad") return new THREE.MeshStandardMaterial({ ...common, color, metalness: 0.05, roughness: 0.72 });
      if (look === "lines") return new THREE.MeshBasicMaterial({ ...common, color: dark ? 0x26262a : 0xfbfaf7 });
      if (look === "xray") return new THREE.MeshStandardMaterial({ ...common, color, metalness: 0, roughness: 0.6, transparent: true, opacity: 0.16, depthWrite: false });
      return m;
    };
    if (look === "shaded") mesh.material = base;
    else mesh.material = dressed[look + (dark ? ":night" : "")] ??= Array.isArray(base) ? base.map(make) : make(base);

    let lines = mesh.userData.edges as THREE.LineSegments | undefined;
    if (edges && !lines) {
      lines = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, CREASE_DEG), new THREE.LineBasicMaterial({ transparent: true }));
      mesh.userData.edges = lines;
      mesh.add(lines);
    }
    if (lines) {
      lines.visible = edges;
      const lm = lines.material as THREE.LineBasicMaterial;
      lm.color = ink;
      lm.opacity = look === "xray" ? 0.55 : 1;
      // X-ray: every edge, the hidden ones too
      lm.depthTest = look !== "xray";
      lm.needsUpdate = true;
    }

    let hull = mesh.userData.hull as THREE.Mesh | undefined;
    if (outline && !hull) {
      hull = new THREE.Mesh(mesh.geometry, hullMaterial(width));
      hull.userData.isHull = true;
      mesh.userData.hull = hull;
      mesh.add(hull);
    }
    if (hull) {
      hull.visible = outline;
      (hull.material as THREE.MeshBasicMaterial).color = ink;
    }
  }
}

export interface Model {
  object: THREE.Object3D;
  triangles: number;
  size: THREE.Vector3;
  units: "mm" | "as exported";
  /** its box in the file's own coordinates, and the ball round it: what a view and a cut are measured on */
  box: Box;
  ball: Ball;
  /** the motions its file carries (a GLB's clips) */
  clips?: THREE.AnimationClip[];
}

/** a loaded part as a card keeps it (call before it is put in a scene: its box is the file's) */
export function measure(object: THREE.Object3D, units: Model["units"]): Model {
  let triangles = 0;
  object.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    // an exporter may leave the normals out, and a part without them is lit black in every look but the file's own
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    triangles += g.index ? g.index.count / 3 : (g.getAttribute("position")?.count ?? 0) / 3;
  });
  const b = new THREE.Box3().setFromObject(object);
  const box: Box = { min: b.min.toArray(), max: b.max.toArray() };
  return { object, triangles: Math.round(triangles), size: b.getSize(new THREE.Vector3()), units, box, ball: ballOf(box) };
}

const buf = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

export async function loadModel(name: string, bytes: Uint8Array): Promise<Model> {
  const ext = (/\.[^.]+$/.exec(name.toLowerCase())?.[0] ?? "") as string;
  switch (ext) {
    case ".step":
    case ".stp":
    case ".iges":
    case ".igs": {
      return measure(fromSolids(await solidsOf(ext === ".iges" || ext === ".igs" ? "iges" : "step", bytes)), "mm");
    }
    case ".stl": {
      const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
      const g = new STLLoader().parse(buf(bytes));
      g.deleteAttribute("normal"); // many exporters write zero normals
      g.computeVertexNormals();
      return measure(new THREE.Mesh(g, material()), "as exported");
    }
    case ".obj": {
      const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
      return measure(new OBJLoader().parse(new TextDecoder().decode(bytes)), "as exported");
    }
    case ".3mf": {
      // a zip of meshes in millimetres (Vision's Model Library keeps printer files as 3MF)
      const { ThreeMFLoader } = await import("three/examples/jsm/loaders/3MFLoader.js");
      return measure(new ThreeMFLoader().parse(buf(bytes)), "mm");
    }
    case ".glb": {
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      const read = await new GLTFLoader().parseAsync(buf(bytes), "");
      const m = measure(read.scene, "as exported");
      return read.animations.length ? { ...m, clips: read.animations } : m;
    }
    default:
      throw new Error(`No 3D preview for ${ext || "this file"}.`);
  }
}

/** a model as its bare shape, in the plain material of a file that names no colour */
export function inClay(m: Model): Model {
  m.object.traverse((o) => {
    if (o instanceof THREE.Mesh) o.material = material();
  });
  return m;
}
