/**
 * A drawing on what it stands on, in 3D (stand.ts says what that is): one WebGL view, which the editor turns by hand and
 * the cards on the grid share for their still pictures (shots.ts). Loaded only when a drawing stands on something.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { VECTOR_SWATCHES } from "@foundation/protocol";
import { bagAt, creaseAt, faceRoom, onFront, type Stand, type StandPart } from "./stand";

const FOV = 24;
const AROUND = 96;

function skin(p: StandPart): THREE.Material {
  return new THREE.MeshPhysicalMaterial({ color: p.color, roughness: p.rough, metalness: p.metal, clearcoat: p.coat, clearcoatRoughness: 0.06, transparent: p.clear > 0, opacity: 1 - p.clear, side: THREE.DoubleSide });
}

/** a sheet of points `across` by `up`, given by where each is */
function sheet(across: number, up: number, at: (i: number, j: number) => readonly [number, number, number], round = false): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= up; j++) for (let i = 0; i <= across; i++) (pos.push(...at(i, j)), uv.push(i / across, j / up));
  for (let j = 0; j < up; j++)
    for (let i = 0; i < across; i++) {
      const a = j * (across + 1) + i;
      index.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
    }
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  if (round) {
    // where the sheet meets itself its two edges share one way out, so no line shows
    const n = g.getAttribute("normal") as THREE.BufferAttribute;
    for (let j = 0; j <= up; j++) {
      const [a, b] = [j * (across + 1), j * (across + 1) + across];
      const v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
      n.setXYZ(a, v.x, v.y, v.z);
      n.setXYZ(b, v.x, v.y, v.z);
    }
  }
  return g;
}

function bag(p: Extract<StandPart, { kind: "bag" }>): THREE.Object3D {
  const out = new THREE.Group();
  const paper = skin(p);
  const wall = (i: number, y: number): [number, number, number] => {
    const { w, d, n } = bagAt(p, y);
    const a = (i / AROUND) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const x = Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * (w / 2);
    let z = Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * (d / 2);
    // the gusset: the sides are folded in where the bag narrows
    const side = Math.pow(Math.abs(s), 6) * Math.min(1, (p.d - d) / p.d) * p.d * 0.2;
    z += Math.sign(c) * creaseAt(p, x, y);
    return [x - Math.sign(s) * side, y, z];
  };
  const top = p.top === "fold" ? p.h * 0.93 : p.h;
  out.add(new THREE.Mesh(sheet(AROUND, 72, (i, j) => wall(i, (j / 72) * top), true), paper));
  out.add(new THREE.Mesh(sheet(AROUND, 1, (i, j) => (j ? wall(i, 0) : [0, 0, 0])), paper));
  if (p.top === "fold") {
    // rolled over twice at the front, as a bag is closed
    // as wide as the mouth it closes, whose sides are folded in
    const mouth = bagAt(p, top);
    const w = mouth.w - (p.d - mouth.d) * 0.4;
    const roll = p.h * 0.055;
    const shape = new THREE.Shape();
    shape.moveTo(-0.8, 0);
    shape.lineTo(3.2, 0);
    shape.quadraticCurveTo(4.6, roll / 2, 3.2, roll);
    shape.lineTo(0, roll);
    shape.quadraticCurveTo(-1.6, roll * 0.9, -0.8, 0);
    const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false, curveSegments: 10 });
    g.rotateY(-Math.PI / 2);
    g.translate(w / 2, top - roll * 0.25, 0);
    out.add(new THREE.Mesh(g, paper));
    if (p.tie) {
      const tin = new THREE.MeshPhysicalMaterial({ color: VECTOR_SWATCHES[5], roughness: 0.35, metalness: 0.85 });
      const band = new THREE.Mesh(new THREE.BoxGeometry(w * 1.05, 6, 1.2), tin);
      band.position.set(0, top + roll * 0.25, 4.4);
      out.add(band);
    }
  }
  if (p.valve) {
    const [x, y, z] = onFront(p, 0, p.h * 0.79, 0.4);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 1.4, 40), new THREE.MeshPhysicalMaterial({ color: p.color, roughness: 0.4 }));
    const [, , up] = onFront(p, 0, p.h * 0.8, 0.4);
    disc.rotation.x = Math.PI / 2 - Math.atan2(z - up, p.h * 0.01);
    disc.position.set(x, y, z);
    out.add(disc);
  }
  return out;
}

function body(p: StandPart): THREE.Object3D {
  if (p.kind === "bag") return bag(p);
  if (p.kind === "box") {
    const m = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), skin(p));
    m.position.y = p.h / 2;
    return m;
  }
  return new THREE.Mesh(new THREE.LatheGeometry(p.profile.map(([r, y]) => new THREE.Vector2(r, y)), AROUND), skin(p));
}

function shade(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  r.addColorStop(0, "black");
  r.addColorStop(1, "transparent");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export interface Eye {
  turn: number;
  tilt: number;
  /** 1 frames the whole thing; more comes closer */
  near: number;
}

export class StandScene {
  readonly renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 10_000);
  private thing = new THREE.Group();
  private face: THREE.Mesh | null = null;
  private art: THREE.CanvasTexture | null = null;
  private ball = new THREE.Sphere(new THREE.Vector3(0, 100, 0), 150);
  private ground: THREE.Mesh;

  constructor() {
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.03).texture;
    this.scene.environmentIntensity = 0.75;
    room.dispose();
    pmrem.dispose();
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(-1.2, 1.6, 1.8);
    const rim = new THREE.DirectionalLight(0xffffff, 0.7);
    rim.position.set(1.8, 0.8, -1);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shade(), transparent: true, opacity: 0.5, depthWrite: false }));
    this.ground.rotation.x = -Math.PI / 2;
    this.scene.add(key, rim, this.ground, this.thing);
  }

  /** what it is, and the face on it; `true` when the drawing is wider than the face has room for */
  show(stand: Stand): boolean {
    this.clear();
    for (const p of stand.parts) this.thing.add(body(p));
    const part = stand.parts[stand.face.on]!;
    const f = stand.face;
    const room = faceRoom(part, f.up, f.h);
    const over = f.w > room + 0.5;
    // narrower than asked keeps the drawing's shape
    const k = over ? room / f.w : 1;
    const [w, h] = [f.w * k, f.h * k];
    const g = sheet(80, 60, (i, j) => onFront(part, (i / 80 - 0.5) * w, f.up + (j / 60) * h, part.kind === "bag" ? 0.9 : 0.3));
    this.face = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ map: this.art, roughness: f.rough, metalness: f.metal, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, visible: !!this.art }));
    this.face.rotation.y = (f.turn * Math.PI) / 180;
    this.thing.add(this.face);
    const box = new THREE.Box3().setFromObject(this.thing);
    box.getBoundingSphere(this.ball);
    const foot = box.getSize(new THREE.Vector3());
    this.ground.scale.set(foot.x * 1.7, foot.z * 1.9, 1);
    this.ground.position.y = 0.05;
    return over;
  }

  /** the drawing as it is now */
  wear(art: HTMLCanvasElement | null) {
    this.art?.dispose();
    this.art = art && new THREE.CanvasTexture(art);
    if (this.art) {
      this.art.colorSpace = THREE.SRGBColorSpace;
      this.art.anisotropy = 8;
    }
    if (!this.face) return;
    const m = this.face.material as THREE.MeshPhysicalMaterial;
    m.map = this.art;
    m.visible = !!this.art;
    m.needsUpdate = true;
  }

  draw(eye: Eye, w: number, h: number, dpr = 1) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const { center, radius } = this.ball;
    const far = (radius * 1.04) / Math.sin(((FOV / 2) * Math.PI) / 180) / Math.min(1, this.camera.aspect * 1.25) / eye.near;
    const [a, b] = [(eye.turn * Math.PI) / 180, (eye.tilt * Math.PI) / 180];
    this.camera.position.set(center.x + Math.sin(a) * Math.cos(b) * far, center.y + Math.sin(b) * far, center.z + Math.cos(a) * Math.cos(b) * far);
    this.camera.near = Math.max(1, far - radius * 3);
    this.camera.far = far + radius * 4;
    this.camera.lookAt(center);
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
  }

  /** where on the drawing a place in the picture is (0…1 across and down), or null off it */
  at(x: number, y: number): [number, number] | null {
    if (!this.face) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), this.camera);
    const hit = ray.intersectObjects(this.thing.children, true)[0];
    const uv = hit && ray.intersectObject(this.face)[0]?.uv;
    // behind the bag, its face is hidden by the bag itself
    if (!uv || ray.intersectObject(this.face)[0]!.distance > hit.distance + 2) return null;
    return [uv.x, 1 - uv.y];
  }

  /** the thing and its face as a GLB: a model anyone can turn */
  async glb(): Promise<ArrayBuffer> {
    const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
    const out = this.thing.clone();
    // a GLB is in metres
    out.scale.setScalar(0.001);
    out.updateMatrixWorld(true);
    return (await new GLTFExporter().parseAsync(out, { binary: true })) as ArrayBuffer;
  }

  private clear() {
    this.thing.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      if (m.material && m !== this.face) (m.material as THREE.Material).dispose();
    });
    this.thing.clear();
    this.face = null;
  }
  dispose() {
    this.clear();
    this.art?.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
