/**
 * Standing in the city: the same plan as the picture from above (plan.ts), built. The ground is that picture's own
 * ground, the houses are one instanced mesh a shape, and night's windows are worked out in the shader, floor by floor,
 * so a whole city is a dozen draw calls. The camera begins where the plate was seen from and comes down.
 *
 * Loaded only when a person goes in, one at a time, and drawn only when something moved.
 */

import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildingHeight, CITY_H, CITY_W, type City, type Pt } from "@foundation/protocol";
import { paintGround, paintStreetLight, readLooks, type Light, type View } from "./draw";
import { makeLife } from "./life";
import { along, type CityPlan, type Mass } from "./plan";

export interface Standing {
  setLight(l: Light): void;
  /** go and look at a place */
  visit(p: Pt, height: number): void;
  above(): void;
  resize(): void;
  dispose(): void;
  /** where each landmark's name stands on the screen now; null behind the camera */
  onFrame(fn: (at: (p: Pt, z: number) => { x: number; y: number; far: number } | null) => void): void;
}

const X = (x: number) => x - CITY_W / 2;
const Z = (y: number) => y - CITY_H / 2;

/** a window and the wall beside it, in metres along a wall */
const BAY = 4.2;
/** the windows round a curved wall, a whole number so none is cut where the wall meets itself; 0 on a flat one, which is measured along its face */
export const baysRound = (m: Pick<Mass, "shape" | "w" | "d">) => (m.shape === "round" || m.shape === "dome" ? Math.max(3, Math.round((Math.PI * (m.w + m.d)) / 2 / BAY)) : 0);

function gable(): THREE.BufferGeometry {
  // a unit house: walls to 0.62 of its height, then two slopes to a ridge along its x
  const e = 0.62;
  const p: number[] = [];
  const quad = (...v: number[][]) => p.push(...v[0], ...v[1], ...v[2], ...v[0], ...v[2], ...v[3]);
  const [a, b] = [-0.5, 0.5];
  quad([a, 0, b], [b, 0, b], [b, e, b], [a, e, b]);
  quad([b, 0, a], [a, 0, a], [a, e, a], [b, e, a]);
  quad([b, 0, b], [b, 0, a], [b, e, a], [b, e, b]);
  quad([a, 0, a], [a, 0, b], [a, e, b], [a, e, a]);
  quad([a, e, b], [b, e, b], [b, 1, 0], [a, 1, 0]);
  quad([b, e, a], [a, e, a], [a, 1, 0], [b, 1, 0]);
  p.push(b, e, b, b, e, a, b, 1, 0, a, e, a, a, e, b, a, 1, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

export function standIn(host: HTMLElement, city: City, plan: CityPlan, start: Light, from: { cx: number; cy: number; k: number }, still: boolean): Standing {
  const looks = readLooks();
  const col = (s: string) => new THREE.Color(s);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NoToneMapping;
  host.append(renderer.domElement);
  renderer.domElement.className = "city-3d-canvas";
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 4, 7000);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = !still;
  orbit.dampingFactor = 0.08;
  orbit.maxPolarAngle = Math.PI * 0.485;
  orbit.minDistance = 60;
  orbit.maxDistance = 2600;
  orbit.zoomToCursor = true;

  const sun = new THREE.DirectionalLight(col(looks.cloud), 1.9);
  sun.position.set(-620, 900, -460);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.8;
  Object.assign(sun.shadow.camera, { left: -1000, right: 1000, top: 800, bottom: -800, near: 10, far: 2600 });
  const air = new THREE.HemisphereLight(col(looks.cloud), col(looks.day.ground), 1.5);
  scene.add(sun, air);

  // the ground each light has, painted by the hand that paints the plate
  const ground = new Map<Light, THREE.Texture>();
  const groundOf = (light: Light) => {
    const had = ground.get(light);
    if (had) return had;
    const c = document.createElement("canvas");
    c.width = 3200;
    c.height = 2000;
    const g = c.getContext("2d")!;
    const whole: View = { cx: CITY_W / 2, cy: CITY_H / 2, k: 2, w: c.width, h: c.height };
    for (const _ of paintGround(g, plan, whole, looks[light], light));
    if (light === "night") {
      g.globalCompositeOperation = "lighter";
      paintStreetLight(g, plan, whole, looks);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    ground.set(light, t);
    return t;
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(CITY_W, CITY_H), new THREE.MeshLambertMaterial());
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const under = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshLambertMaterial());
  under.rotation.x = -Math.PI / 2;
  under.position.y = -1.2;
  scene.add(floor, under);

  // the houses
  const uniforms = { uNight: { value: 0 }, uWarm: { value: col(looks.window) }, uCool: { value: col(looks.windowCool) }, uPane: { value: col(looks.day.glass) } };
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 lit;\nattribute float bays;\nvarying vec2 vWall;\nvarying vec3 vOut;\nflat varying vec4 vLit;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvec4 cw = instanceMatrix * vec4(position, 1.0);\nvOut = normalize(mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz))));\nvec2 way = vec2(-vOut.z, vOut.x) / max(length(vOut.xz), 0.001);\nvWall = vec2(bays > 0.0 ? uv.x * bays : dot(cw.xz, way) / BAY, cw.y / 3.6);\nvLit = lit;".replace("BAY", BAY.toFixed(1)));
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uNight;\nuniform vec3 uWarm;\nuniform vec3 uCool;\nuniform vec3 uPane;\nvarying vec2 vWall;\nvarying vec3 vOut;\nflat varying vec4 vLit;\nfloat dice(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (abs(vOut.y) < 0.25) {
          vec2 cell = floor(vWall);
          vec2 in1 = fract(vWall);
          float far = clamp(fwidth(vWall.y) * 1.6, 0.0, 1.0);
          float pane = step(0.2, in1.x) * step(in1.x, 0.8) * step(0.28, in1.y) * step(in1.y, 0.82);
          float roll = dice(cell + vLit.x * 97.0);
          float on = step(roll, vLit.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, uPane, mix(pane, 0.32, far) * (0.34 + vLit.z * 0.4) * (1.0 - uNight));
          vec3 shine = mix(uWarm, uCool, step(roll, vLit.y * 0.24));
          totalEmissiveRadiance += shine * uNight * mix(pane * on, 0.32 * vLit.y, far) * (0.55 + 0.45 * dice(cell.yx));
        } else {
          totalEmissiveRadiance += uCool * uNight * vLit.w * 0.05;
        }
        totalEmissiveRadiance += uWarm * uNight * vLit.w * 0.07;`,
      );
  };
  const shapes: Record<Mass["shape"], THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed(),
    round: new THREE.CylinderGeometry(0.5, 0.5, 1, 28).translate(0, 0.5, 0).toNonIndexed(),
    gable: gable(),
    dome: new THREE.SphereGeometry(0.5, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1).toNonIndexed(),
    spire: new THREE.ConeGeometry(0.62, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0).toNonIndexed(),
  };
  shapes.spire.computeVertexNormals(); // four flat faces, or its windows are measured round a cone
  const tint = new Map<Light, Map<Mass["shape"], THREE.Color[]>>();
  const bodies = new Map<Mass["shape"], THREE.InstancedMesh>();
  const toneOf = (m: Mass, light: Light) => {
    const look = looks[light];
    if (m.mark) return col(look["mark-roof"]);
    if (m.shape === "gable") return col([look["tile-0"], look["tile-1"], look["tile-2"]][Math.floor(m.seed * 2.99)]);
    return col([look["roof-0"], look["roof-1"], look["roof-2"], look["roof-3"]][Math.floor(m.seed * 3.99)]);
  };
  const o = new THREE.Object3D();
  for (const shape of Object.keys(shapes) as Mass["shape"][]) {
    const list = plan.masses.filter((m) => m.shape === shape);
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(shapes[shape], material, list.length);
    const lit = new Float32Array(list.length * 4);
    const bays = new Float32Array(list.length);
    list.forEach((m, i) => {
      o.position.set(X(m.x), m.z, Z(m.y));
      o.rotation.set(0, (-m.turn * Math.PI) / 180, 0);
      o.scale.set(m.w, m.h, m.d);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      lit.set([m.seed, m.mark ? 0.62 : m.use === "work" ? 0.56 : m.use === "industry" ? 0.16 : 0.36, m.z + m.h > 34 ? m.seed : 0, m.mark ? 1 : 0], i * 4);
      bays[i] = baysRound(m);
    });
    shapes[shape].setAttribute("lit", new THREE.InstancedBufferAttribute(lit, 4));
    shapes[shape].setAttribute("bays", new THREE.InstancedBufferAttribute(bays, 1));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    bodies.set(shape, mesh);
    for (const light of ["day", "night"] as const) {
      if (!tint.has(light)) tint.set(light, new Map());
      tint.get(light)!.set(shape, list.map((m) => toneOf(m, light)));
    }
    scene.add(mesh);
  }

  // the trees, two tones of one crown
  const crowns = ["tree", "tree-2"] as const;
  const woods = crowns.map((tone, n) => {
    const list = plan.trees.filter((t) => t.tone < 0.55 === (n === 0));
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ flatShading: true }), list.length);
    list.forEach((t, i) => {
      o.position.set(X(t.x), t.r * 0.86, Z(t.y));
      o.rotation.set(0, t.tone * 6, 0);
      o.scale.set(t.r * 0.92, t.r * (0.95 + 0.3 * t.tone), t.r * 0.92);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, tone };
  });

  // the lamps, and what drives: points of light, each a soft disc
  const disc = new THREE.CanvasTexture(
    (() => {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      const g = c.getContext("2d")!;
      const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      r.addColorStop(0, looks.cloud);
      r.addColorStop(0.25, looks.cloud);
      r.addColorStop(1, "transparent");
      g.fillStyle = r;
      g.fillRect(0, 0, 32, 32);
      return c;
    })(),
  );
  const points = (n: number, size: number, colour: string) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size, map: disc, color: col(colour), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const put = (m: THREE.Points, i: number, x: number, y: number, z: number) => (m.geometry.attributes.position as THREE.BufferAttribute).setXYZ(i, X(x), y, Z(z));
  const lamps = points(plan.lamps.length, 11, looks.lamp);
  plan.lamps.forEach((p, i) => put(lamps, i, p[0], 6, p[1]));
  const drives = plan.roads.filter((r) => r.kind !== "rail" && r.kind !== "street").flatMap((r, n) => Array.from({ length: Math.min(40, Math.floor(r.length / (r.kind === "highway" ? 34 : 52))) }, (_, i) => ({ r, off: i * 47 + n * 13, v: (r.kind === "highway" ? 22 : 11) * (i % 2 ? 1 : -1), lane: r.kind === "highway" ? 6 : 3.4 })));
  const heads = points(drives.length, 7, looks.night.car);
  const tails = points(drives.length, 6, looks.night["car-2"]);
  const cars = new THREE.InstancedMesh(new THREE.BoxGeometry(4.4, 1.5, 1.9), new THREE.MeshLambertMaterial(), drives.length);
  cars.frustumCulled = false;
  scene.add(cars);
  // its citizens, each a figure of light on the street outside its home
  const walk = makeLife(city, plan, new Set());
  const people = city.citizens.map((z) => {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.5, 4, 4, 10), new THREE.MeshBasicMaterial({ color: col(looks.citizen) }));
    body.position.y = 4;
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.4, 4.4, 28), new THREE.MeshBasicMaterial({ color: col(looks.ring), side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.6;
    g.add(body, ring);
    scene.add(g);
    return { id: z.id, g };
  });

  let light = start;
  let dirty = 3;
  const setLight = (l: Light) => {
    light = l;
    const night = l === "night";
    const look = looks[l];
    uniforms.uNight.value = night ? 1 : 0;
    scene.background = col(look.ground);
    scene.fog = new THREE.Fog(scene.background as THREE.Color, 1400, 4200);
    (floor.material as THREE.MeshLambertMaterial).map = groundOf(l);
    (floor.material as THREE.MeshLambertMaterial).needsUpdate = true;
    (under.material as THREE.MeshLambertMaterial).color = col(look.ground);
    sun.intensity = night ? 0.4 : 1.9;
    sun.color = col(night ? looks.windowCool : looks.cloud);
    air.intensity = night ? 2.4 : 1.5;
    air.groundColor = col(night ? looks.night.ground : looks.day.ground);
    for (const [shape, mesh] of bodies) {
      tint.get(l)!.get(shape)!.forEach((c, i) => mesh.setColorAt(i, c));
      mesh.instanceColor!.needsUpdate = true;
    }
    for (const w of woods) (w.mesh.material as THREE.MeshLambertMaterial).color = col(look[w.tone]);
    lamps.visible = heads.visible = tails.visible = night;
    cars.visible = !night;
    renderer.shadowMap.needsUpdate = true;
    dirty = 3;
  };

  // from where the plate was seen, down to a street's view of it
  const middle = new THREE.Vector3(X(from.cx), 0, Z(from.cy));
  const high = (h: number) => host.clientHeight / from.k / 2 / Math.tan((camera.fov * Math.PI) / 360) || h;
  let move: { a: [THREE.Vector3, THREE.Vector3]; b: [THREE.Vector3, THREE.Vector3]; t0: number; ms: number } | null = null;
  const go = (eye: THREE.Vector3, to: THREE.Vector3, ms: number) => {
    if (still) {
      camera.position.copy(eye);
      orbit.target.copy(to);
      dirty = 3;
      return;
    }
    move = { a: [camera.position.clone(), orbit.target.clone()], b: [eye, to], t0: performance.now(), ms };
  };
  const down = () => {
    const d = Math.max(420, high(1200) * 0.62);
    return new THREE.Vector3(middle.x - d * 0.22, d * 0.5, middle.z + d * 0.86);
  };

  const at = (p: Pt, z: number) => {
    const v = new THREE.Vector3(X(p[0]), z, Z(p[1])).project(camera);
    return v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1 ? null : { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight, far: camera.position.distanceTo(new THREE.Vector3(X(p[0]), z, Z(p[1]))) };
  };
  let framed: Parameters<Standing["onFrame"]>[0] | null = null;
  let raf = 0;
  let last = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (now - last < 30) return;
    last = now;
    if (move) {
      const f = Math.min(1, (now - move.t0) / move.ms);
      const e = f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2;
      camera.position.lerpVectors(move.a[0], move.b[0], e);
      orbit.target.lerpVectors(move.a[1], move.b[1], e);
      if (f === 1) move = null;
      dirty = 2;
    }
    if (orbit.update()) dirty = 2;
    if (still && !dirty) return;
    if (dirty) dirty--;
    const t = still ? 0 : now / 1000;
    drives.forEach((d, i) => {
      const s = (((d.off + d.v * t) % d.r.length) + d.r.length) % d.r.length;
      const q = along(d.r.line, s);
      const way = Math.sign(d.v);
      const x = q.x - Math.sin(q.a) * d.lane * way;
      const y = q.y + Math.cos(q.a) * d.lane * way;
      if (light === "night") {
        put(heads, i, x + Math.cos(q.a) * 2.6 * way, 1.6, y + Math.sin(q.a) * 2.6 * way);
        put(tails, i, x - Math.cos(q.a) * 2.6 * way, 1.6, y - Math.sin(q.a) * 2.6 * way);
      } else {
        o.position.set(X(x), 1.1, Z(y));
        o.rotation.set(0, -q.a, 0);
        o.scale.setScalar(1);
        o.updateMatrix();
        cars.setMatrixAt(i, o.matrix);
      }
    });
    heads.geometry.attributes.position.needsUpdate = tails.geometry.attributes.position.needsUpdate = true;
    cars.instanceMatrix.needsUpdate = true;
    for (const z of people) {
      const p = walk.at(z.id, t);
      z.g.visible = Boolean(p);
      if (p) z.g.position.set(X(p[0]), 0, Z(p[1]));
    }
    renderer.render(scene, camera);
    framed?.(at);
  };
  const resize = () => {
    if (!host.clientWidth) return;
    renderer.setSize(host.clientWidth, host.clientHeight);
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
    dirty = 3;
  };
  resize();
  camera.position.set(middle.x, high(1400), middle.z + 0.5);
  orbit.target.copy(middle);
  setLight(start);
  go(down(), middle.clone(), 2600);
  orbit.addEventListener("start", () => (move = null));
  raf = requestAnimationFrame(frame);

  return {
    setLight,
    visit(p, h) {
      const d = Math.max(150, h * 2.6);
      const to = new THREE.Vector3(X(p[0]), h * 0.45, Z(p[1]));
      const away = camera.position.clone().sub(orbit.target).setY(0);
      if (away.lengthSq() < 1) away.set(-0.3, 0, 1);
      away.normalize().multiplyScalar(d);
      go(new THREE.Vector3(to.x + away.x, h * 0.45 + d * 0.5, to.z + away.z), to, 1400);
    },
    above: () => go(new THREE.Vector3(0.1, CITY_H / 2 / Math.tan((camera.fov * Math.PI) / 360), 0.6), new THREE.Vector3(0, 0, 0), 1600),
    resize,
    onFrame: (fn) => void (framed = fn),
    dispose() {
      cancelAnimationFrame(raf);
      orbit.dispose();
      scene.traverse((x) => {
        const m = x as THREE.Mesh;
        m.geometry?.dispose();
        for (const y of [m.material].flat()) y?.dispose();
      });
      for (const t of ground.values()) t.dispose();
      disc.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
export const landmarks = (city: City) => city.buildings.map((b) => ({ id: b.id, name: b.name, at: b.pos, z: buildingHeight(b) }));
