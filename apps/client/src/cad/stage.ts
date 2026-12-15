/**
 * The live 3D view of one CAD part (CadPreview.tsx keeps at most one on the page, and a still for every other card):
 * the part dressed for its look, turned as cad/camera.ts says, cut as cad/section.ts says, with what people drew on it.
 *
 * The cut face is painted by counting in the stencil (three's clipping example, as Vision's packages/heatx
 * section-cap.ts does it): where the far walls outnumber the near ones past the plane, the plane is inside the solid,
 * and the cap is drawn there, hatched as a drawing hatches a section. Its outline is the mesh's own crossings with the
 * plane. A mesh with holes in it caps wrongly at the holes; nothing here can know where its wall should have been.
 *
 * Strokes are lines in the scene, so the part hides them as it turns: what is behind it shows faintly through.
 */
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import type { CadNote, CadNoteInk } from "@foundation/protocol";
import type { CadLook } from "./look";
import { dress, type Model } from "./model";
import { eyeDistance, eyeOf, fovOf, stand, type AxisEnd, type Cam, type Vec3 } from "./camera";
import { crossings, cutPlane, type Cut } from "./section";

/** past this many triangles the cut's outline is left out: finding it would hold up the slider */
const OUTLINE_LIMIT = 600_000;

/** the tokens a note's ink is drawn in: the chart colours, told apart by day and at night */
export const INK_TOKEN: Record<CadNoteInk, string> = { rose: "--viz-6", amber: "--viz-2", green: "--viz-3", blue: "--viz-1" };

export interface StageView {
  look: CadLook;
  dark: boolean;
  cam: Cam;
  up: AxisEnd;
  cut: Cut | null;
  notes: readonly CadNote[];
  /** the note picked to be moved: drawn with a rim of the accent */
  picked?: string | null;
}

/** a point under the pointer, in the file's coordinates */
export interface Picked {
  on: "surface" | "view";
  at: Vec3;
  /** how far toward the eye it is, for a stroke that runs off the part's edge and carries on at that depth */
  depth: number;
}

/** a CSS token as three reads a colour (a mixed token has no form three parses, so a pixel of it is read) */
export function tokenColor(token: string): THREE.Color {
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  g.fillRect(0, 0, 1, 1);
  const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
  return new THREE.Color().setRGB(r / 255, gr / 255, b / 255, THREE.SRGBColorSpace);
}

function hatch(look: CadLook, dark: boolean): THREE.ShaderMaterial {
  const paper = tokenColor(look === "lines" ? "--color-raise" : "--color-carrier-grab");
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { paper: { value: paper }, ink: { value: tokenColor("--color-frost") }, gap: { value: 0.055 }, weight: { value: dark ? 0.42 : 0.5 } },
    vertexShader: "varying vec2 at;\nvoid main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    // lines at 45°, a pixel or so wide at any size
    fragmentShader:
      "uniform vec3 paper; uniform vec3 ink; uniform float gap; uniform float weight; varying vec2 at;\nvoid main() {\n  float d = (at.x + at.y) / (gap * 1.41421);\n  float w = fwidth(d);\n  float line = 1.0 - smoothstep(w * 0.5, w * 1.5, abs(fract(d) - 0.5));\n  gl_FragColor = vec4(mix(paper, ink, line * weight), 1.0);\n  #include <colorspace_fragment>\n}",
    stencilWrite: true,
    stencilRef: 0,
    stencilFunc: THREE.NotEqualStencilFunc,
    stencilFail: THREE.ReplaceStencilOp,
    stencilZFail: THREE.ReplaceStencilOp,
    stencilZPass: THREE.ReplaceStencilOp,
  });
  return m;
}

function counter(side: THREE.Side, op: THREE.StencilOp, plane: THREE.Plane) {
  return new THREE.MeshBasicMaterial({ side, depthWrite: false, depthTest: false, colorWrite: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilFail: op, stencilZFail: op, stencilZPass: op, clippingPlanes: [plane] });
}

/** the part's own meshes: not an outline's shell, not the cut's counting passes */
function bodies(model: Model): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  model.object.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !o.userData.isHull && !o.userData.counts) out.push(m);
  });
  return out;
}

export function stage(model: Model, w: number, h: number, first: StageView) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true, preserveDrawingBuffer: true });
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  const sky = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.6);
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(2, 3, 4);
  scene.add(sky, key);

  // turned (yaw, pitch) · stood up · its middle at the origin: inside `file` everything is in the file's coordinates
  const pivot = new THREE.Group();
  const upright = new THREE.Group();
  const file = new THREE.Group();
  const { centre, radius } = model.ball;
  file.position.set(-centre[0], -centre[1], -centre[2]);
  file.add(model.object);
  upright.add(file);
  pivot.add(upright);
  scene.add(pivot);
  pivot.rotation.order = "XYZ";
  pivot.updateMatrixWorld(true);

  const meshes = bodies(model);
  // each mesh's place in the file (a glTF's node, a STEP's part)
  const placed = meshes.map((m) => new THREE.Matrix4().copy(file.matrixWorld).invert().multiply(m.matrixWorld));

  const camera = new THREE.PerspectiveCamera(30, w / h, 1, 10);
  const size = { w: 0, h: 0 };
  const resize = (nw: number, nh: number) => {
    if (nw === size.w && nh === size.h) return;
    size.w = nw;
    size.h = nh;
    // a still is looked at from closer than it was drawn (the grid zooms in): a card-sized one is always drawn at 2×
    renderer.setPixelRatio(nw * nh < 600_000 ? 2 : Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(nw, nh, false);
    camera.aspect = nw / nh;
  };
  resize(w, h);

  let now: StageView = first;

  // ---------- the cut ----------

  /** what stays, in the file's coordinates, and as the scene stands now (what the materials clip by) */
  const flat = new THREE.Plane();
  const clip = new THREE.Plane();
  let cap: { mesh: THREE.Mesh; helpers: THREE.Mesh[]; mats: THREE.Material[] } | null = null;
  let outline: LineSegments2 | null = null;

  const uncap = () => {
    if (!cap) return;
    for (const m of [...cap.helpers, cap.mesh]) m.removeFromParent();
    cap.mesh.geometry.dispose();
    for (const m of cap.mats) m.dispose();
    cap = null;
  };
  const unline = () => {
    if (!outline) return;
    outline.removeFromParent();
    outline.geometry.dispose();
    (outline.material as THREE.Material).dispose();
    outline = null;
  };

  const cutAs = (cut: Cut | null, redress: boolean) => {
    if (cut) {
      const p = cutPlane(cut, model.box);
      flat.normal.set(...p.normal);
      flat.constant = p.constant;
    }
    const planes = cut ? [clip] : null;
    if (redress || !!cut !== !!now.cut)
      model.object.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (mat && !o.userData.counts) for (const m of Array.isArray(mat) ? mat : [mat]) m.clippingPlanes = planes;
      });
    const fill = !!cut?.fill;
    if (cap && (!fill || redress)) uncap();
    if (fill && !cap) {
      const back = counter(THREE.BackSide, THREE.IncrementWrapStencilOp, clip);
      const front = counter(THREE.FrontSide, THREE.DecrementWrapStencilOp, clip);
      const helpers = meshes.flatMap((m) =>
        [back, front].map((mat) => {
          const c = new THREE.Mesh(m.geometry, mat);
          c.userData.counts = true;
          c.renderOrder = 1;
          c.frustumCulled = false;
          m.add(c);
          return c;
        }),
      );
      const face = hatch(now.look, now.dark);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), face);
      mesh.renderOrder = 2;
      mesh.scale.setScalar(radius);
      file.add(mesh);
      cap = { mesh, helpers, mats: [back, front, face] };
    }
    if (cap) {
      cap.mesh.position.copy(flat.projectPoint(new THREE.Vector3(...centre), new THREE.Vector3()));
      cap.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), flat.normal);
    }
    if (!cut || model.triangles > OUTLINE_LIMIT) return unline();
    const pts: number[] = [];
    const local = new THREE.Plane();
    const p = new THREE.Vector3();
    meshes.forEach((m, i) => {
      const g = m.geometry;
      local.copy(flat).applyMatrix4(placed[i].clone().invert());
      const found = crossings(g.getAttribute("position").array, g.index?.array ?? null, local.normal.toArray(), local.constant);
      for (let k = 0; k < found.length; k += 3) pts.push(...p.fromArray(found, k).applyMatrix4(placed[i]).toArray());
    });
    if (!outline) {
      outline = new LineSegments2(new LineSegmentsGeometry(), new LineMaterial({ linewidth: 1.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      outline.frustumCulled = false;
      outline.renderOrder = 3;
      file.add(outline);
    }
    (outline.material as LineMaterial).color = tokenColor("--color-frost");
    outline.visible = pts.length > 0;
    // a fresh geometry: this one's count can't grow
    outline.geometry.dispose();
    outline.geometry = new LineSegmentsGeometry();
    if (pts.length) outline.geometry.setPositions(pts);
  };

  // ---------- what is drawn on it ----------

  const drawn = new THREE.Group();
  const wet = new THREE.Group();
  file.add(drawn, wet);
  const clear = (g: THREE.Group) => {
    for (const o of [...g.children] as Line2[]) {
      o.removeFromParent();
      o.geometry.dispose();
      o.material.dispose();
    }
  };
  /** a stroke as three passes: a rim of paper, the ink, and (on the part) the ink faintly where the part hides it */
  const stroke = (into: THREE.Group, points: readonly number[], ink: CadNoteInk, on: CadNote["on"], from?: Vec3, picked = false) => {
    const line = (color: THREE.Color, width: number, opacity: number, order: number, behind = false) => {
      const geo = new LineGeometry();
      geo.setPositions([...points]);
      const mat = new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthWrite: false, depthTest: on === "surface", depthFunc: behind ? THREE.GreaterDepth : THREE.LessEqualDepth });
      const l = new Line2(geo, mat);
      l.renderOrder = order;
      l.frustumCulled = false;
      l.userData = { from, opacity };
      into.add(l);
    };
    const color = tokenColor(INK_TOKEN[ink]);
    if (on === "surface") line(color, 2, 0.22, 10, true);
    if (picked) line(tokenColor("--color-pulse"), 9, 0.5, 11);
    line(tokenColor("--color-raise"), 5.4, 0.85, 11);
    line(color, 3, 1, 12);
  };

  // ---------- drawing a frame ----------

  const camPose = (cam: Cam) => {
    const d = eyeDistance(cam.lens, camera.aspect) * radius;
    camera.fov = fovOf(cam.lens);
    camera.zoom = cam.zoom;
    camera.position.set(cam.panX * radius, cam.panY * radius, d);
    camera.near = Math.max(d - radius * 1.6, d * 0.02);
    camera.far = d + radius * 1.6;
    camera.updateProjectionMatrix();
  };
  const basis = new THREE.Matrix4();
  const draw = () => {
    camPose(now.cam);
    pivot.rotation.set(now.cam.pitch, now.cam.yaw, 0);
    pivot.updateMatrixWorld(true);
    clip.copy(flat).applyMatrix4(file.matrixWorld);
    // a stroke made beside the part faces whoever made it: it goes as the part turns away from that view
    const eye = eyeOf(now.cam, now.up);
    for (const o of drawn.children as Line2[]) {
      const from = o.userData.from as Vec3 | undefined;
      if (!from) continue;
      const seen = facingShare(from, eye);
      o.visible = seen > 0;
      o.material.opacity = (o.userData.opacity as number) * seen;
    }
    renderer.render(scene, camera);
  };

  const show = (v: StageView, force = false) => {
    const redress = force || v.look !== now.look || v.dark !== now.dark;
    if (redress) {
      dress(model, v.look, v.dark);
      sky.color.set(v.dark ? 0xdfe8ff : 0xffffff);
      sky.groundColor.set(v.dark ? 0x101828 : 0xb9b2a4);
    }
    if (force || v.up !== now.up) {
      const [x, y, z] = [stand(v.up, [1, 0, 0]), stand(v.up, [0, 1, 0]), stand(v.up, [0, 0, 1])].map((a) => new THREE.Vector3(...a));
      upright.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
    }
    const was = now;
    const look = { ...now, look: v.look, dark: v.dark };
    now = look;
    if (redress || v.cut !== was.cut) cutAs(v.cut, redress);
    if (redress || v.notes !== was.notes || v.picked !== was.picked) {
      clear(drawn);
      for (const n of v.notes) if (n.kind === "ink") stroke(drawn, n.points, n.ink, n.on, n.on === "view" ? n.from : undefined, n.id === v.picked);
    }
    now = v;
    draw();
  };
  show(first, true);

  // ---------- what is under the pointer ----------

  const ray = new THREE.Raycaster();
  const aim = (x: number, y: number) => ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), camera);
  const toFile = (p: THREE.Vector3): Vec3 => file.worldToLocal(p.clone()).toArray();

  /**
   * The point at x, y (0…1 of the frame): on the part, else on the plane `depth` toward the eye (0: through its
   * middle). `beside`: on that plane whatever is in front of it (a stroke begun off the part stays off it).
   */
  const pick = (x: number, y: number, depth?: number, beside = false): Picked => {
    aim(x, y);
    const kept = (p: THREE.Vector3) => !now.cut || clip.distanceToPoint(p) >= -radius * 1e-5;
    const hit = beside ? undefined : ray.intersectObjects(meshes, false).find((k) => kept(k.point));
    if (hit) {
      let at = hit.point;
      const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : null;
      // the first thing met is a wall's inside: the ray came in through the cut face, so that face is what is seen
      if (now.cut?.fill && normal && normal.dot(ray.ray.direction) > 0) at = ray.ray.intersectPlane(clip, new THREE.Vector3()) ?? at;
      // a hair toward the eye, so a line lies on the part and not in it
      at = at.clone().addScaledVector(ray.ray.direction, -radius * 0.006);
      return { on: "surface", at: toFile(at), depth: at.z };
    }
    const z = depth ?? 0;
    const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), new THREE.Vector3()) ?? new THREE.Vector3(0, 0, z);
    return { on: "view", at: toFile(p), depth: z };
  };

  /**
   * A note being moved: the plane through `anchor` (a file point) that faces the eye, and where the pointer at x, y
   * meets it, in the file's coordinates. A drag moves a note across the screen at its own depth.
   */
  const across = (anchor: Vec3) => {
    const at = file.localToWorld(new THREE.Vector3(...anchor));
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()).negate(), at);
    return (x: number, y: number): Vec3 | null => {
      aim(x, y);
      const p = ray.ray.intersectPlane(plane, new THREE.Vector3());
      return p ? toFile(p) : null;
    };
  };
  /** where on the part each point of a line falls, seen from here (a point off the part stays where it was) */
  const onto = (points: readonly number[]): { points: number[]; landed: number } => {
    const out: number[] = [];
    let landed = 0;
    const v = new THREE.Vector3();
    for (let i = 0; i < points.length; i += 3) {
      v.set(points[i], points[i + 1], points[i + 2]);
      const s = file.localToWorld(v.clone()).project(camera);
      const hit = pick((s.x + 1) / 2, (1 - s.y) / 2);
      if (hit.on === "surface") {
        out.push(...hit.at);
        landed++;
      } else out.push(points[i], points[i + 1], points[i + 2]);
    }
    return { points: out, landed };
  };

  return {
    canvas: renderer.domElement,
    show,
    across,
    onto,
    resize: (nw: number, nh: number) => {
      resize(nw, nh);
      draw();
    },
    pick,
    /** the stroke under the pen now, not yet on the board */
    wet(points: readonly number[] | null, ink: CadNoteInk = "rose", on: CadNote["on"] = "surface") {
      clear(wet);
      if (points && points.length >= 6) stroke(wet, points, ink, on);
      draw();
    },
    still: () => renderer.domElement.toDataURL("image/png"),
    dispose() {
      uncap();
      unline();
      clear(drawn);
      clear(wet);
      // the part stays in memory for the next view; what this context made of it goes with the context
      model.object.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) mat.dispose();
      });
      model.object.removeFromParent();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
export type Stage = ReturnType<typeof stage>;

/** how plainly something made while looking from `from` is seen from `eye`: whole within 12°, gone past 40° */
export function facingShare(from: Vec3, eye: Vec3): number {
  const deg = (Math.acos(Math.min(1, Math.max(-1, from[0] * eye[0] + from[1] * eye[1] + from[2] * eye[2]))) * 180) / Math.PI;
  return Math.min(1, Math.max(0, (40 - deg) / 28));
}
