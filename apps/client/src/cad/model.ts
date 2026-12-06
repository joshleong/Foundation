/**
 * CAD on a card, the way Vision's ModelForm reads it (Vision
 * apps/vision/src/modelform/mesh.ts): STEP and IGES through OpenCascade
 * (occt-import-js, WebAssembly, loaded only when a B-rep file is shown),
 * STL / OBJ / GLB / 3MF through three.js's loaders. Everything runs here, in the
 * browser; nothing leaves the machine.
 */

import * as THREE from "three";
import wasmUrl from "occt-import-js/dist/occt-import-js.wasm?url";
import type { CadLook } from "./look";

type OcctMesh = {
  name?: string;
  color?: [number, number, number];
  attributes: { position: { array: ArrayLike<number> }; normal?: { array: ArrayLike<number> } };
  index: { array: ArrayLike<number> };
};
type OcctResult = { success: boolean; meshes: OcctMesh[] };
type Occt = {
  ReadStepFile: (b: Uint8Array, p: object | null) => OcctResult;
  ReadIgesFile: (b: Uint8Array, p: object | null) => OcctResult;
};

/** coarser than Vision's slicer setting: a card is small, and it has to be quick */
const TESSELLATION = { linearUnit: "millimeter", linearDeflectionType: "bounding_box_ratio", linearDeflection: 0.004, angularDeflection: 0.6 } as const;

let occt: Promise<Occt> | null = null;
function loadOcct(): Promise<Occt> {
  occt ??= (async () => {
    const mod = (await import("occt-import-js")) as unknown as { default: (o?: object) => Promise<Occt> };
    return mod.default({ locateFile: () => wasmUrl });
  })();
  return occt;
}

export const MODEL_EXT = /\.(step|stp|iges|igs|stl|obj|glb|3mf)$/i;

/** a part with no colour of its own is this grey */
const partGrey = () => new THREE.Color("#c9cdd3");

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
function dress(model: Model, look: Look, dark: boolean) {
  const edges = look !== "shaded" && model.triangles <= EDGE_LIMIT;
  const outline = (look === "cad" || look === "lines") && model.triangles <= EDGE_LIMIT;
  const ink = new THREE.Color(look === "lines" && dark ? 0xeeeeee : 0x1b1a17);
  // about a pixel and a half on a card, whatever the part's size (the stage frames its whole radius)
  const width = (model.size.length() / 2) * 0.006;
  const meshes: THREE.Mesh[] = [];
  model.object.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.isHull) meshes.push(o as THREE.Mesh);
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
  /** where it was last turned to (stage) */
  view?: { yaw: number; pitch: number };
}

function measure(object: THREE.Object3D, units: Model["units"]): Model {
  let triangles = 0;
  object.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    triangles += g.index ? g.index.count / 3 : (g.getAttribute("position")?.count ?? 0) / 3;
  });
  return { object, triangles: Math.round(triangles), size: new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3()), units };
}

const buf = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

export async function loadModel(name: string, bytes: Uint8Array): Promise<Model> {
  const ext = (/\.[^.]+$/.exec(name.toLowerCase())?.[0] ?? "") as string;
  switch (ext) {
    case ".step":
    case ".stp":
    case ".iges":
    case ".igs": {
      const o = await loadOcct();
      const r = ext === ".iges" || ext === ".igs" ? o.ReadIgesFile(bytes, TESSELLATION) : o.ReadStepFile(bytes, TESSELLATION);
      if (!r.success) throw new Error("OpenCascade couldn't read this file (damaged, or a STEP schema it doesn't know).");
      if (!r.meshes.length) throw new Error("No solid or surface geometry in this file.");
      const group = new THREE.Group();
      for (const m of r.meshes) {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(Array.from(m.attributes.position.array), 3));
        if (m.attributes.normal) g.setAttribute("normal", new THREE.Float32BufferAttribute(Array.from(m.attributes.normal.array), 3));
        g.setIndex(Array.from(m.index.array));
        if (!m.attributes.normal) g.computeVertexNormals();
        group.add(new THREE.Mesh(g, material(m.color)));
      }
      return measure(group, "mm");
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
      return measure((await new GLTFLoader().parseAsync(buf(bytes), "")).scene, "as exported");
    }
    default:
      throw new Error(`No 3D preview for ${ext || "this file"}.`);
  }
}

/**
 * A stage for one model: camera framed on it, soft studio light, CAD's Z-up
 * stood upright, dressed for its look. `yaw`/`pitch` turn it, and the part keeps
 * where it was turned to, so a new look or a new size draws the same view.
 */
export function stage(model: Model, w: number, h: number, dark: boolean, look: Look = "cad") {
  dress(model, look, dark);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(dark ? 0xdfe8ff : 0xffffff, dark ? 0x101828 : 0xb9b2a4, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(2, 3, 4);
  scene.add(key);
  const pivot = new THREE.Group();
  const holder = new THREE.Group();
  if (model.units === "mm") holder.rotation.x = -Math.PI / 2; // CAD is Z-up
  holder.add(model.object);
  pivot.add(holder);
  scene.add(pivot);
  // centre it
  const box = new THREE.Box3().setFromObject(pivot);
  const centre = box.getCenter(new THREE.Vector3());
  holder.position.sub(centre);
  const radius = box.getSize(new THREE.Vector3()).length() / 2 || 1;
  // a long lens, near orthographic, as an engineering view is drawn (parallel edges stay nearly parallel)
  const camera = new THREE.PerspectiveCamera(20, w / h, radius / 100, radius * 100);
  const dist = radius / Math.sin((camera.fov * Math.PI) / 360) * 1.05;
  camera.position.set(0, 0, dist);
  const view = (model.view ??= { yaw: -0.7, pitch: 0.45 });
  const draw = () => {
    pivot.rotation.set(view.pitch, view.yaw, 0);
    renderer.render(scene, camera);
  };
  draw();
  return {
    canvas: renderer.domElement,
    turn(dy: number, dp: number) {
      view.yaw += dy;
      view.pitch = Math.max(-1.4, Math.min(1.4, view.pitch + dp));
      draw();
    },
    still: () => renderer.domElement.toDataURL("image/png"),
    dispose() {
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
