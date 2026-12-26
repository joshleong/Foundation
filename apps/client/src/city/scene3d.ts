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
import { BLADE_FRONT, PROFILE, SKINS, type MassShape } from "./forms";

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
/** the windows round an upright round wall or a dome, a whole number so none is cut where the wall meets itself; 0 on a flat one, which is measured along its face */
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

/** a form turned on a wheel, one across and one high: its outline (forms.ts), and how deep its ribs stand out */
function turnedForm(at: (t: number) => number, levels: readonly number[], ribs: number, depth: number): THREE.BufferGeometry {
  const round = ribs ? ribs * 6 : 40;
  const p: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const t of levels)
    for (let i = 0; i <= round; i++) {
      const a = (i / round) * Math.PI * 2;
      const r = Math.max(0.0001, at(t)) * 0.5 * (ribs ? 1 - depth * Math.pow(0.5 - 0.5 * Math.cos(a * ribs), 3) : 1);
      p.push(Math.sin(a) * r, t, Math.cos(a) * r);
      uv.push(i / round, t);
    }
  const row = round + 1;
  for (let j = 0; j < levels.length - 1; j++)
    for (let i = 0; i < round; i++) {
      const q = j * row + i;
      index.push(q, q + 1, q + row, q + 1, q + row + 1, q + row);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // where it meets itself, both sides look the same way
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let j = 0; j < levels.length; j++) {
    const [q, e] = [j * row, j * row + round];
    const v = new THREE.Vector3(n.getX(q) + n.getX(e), n.getY(q) + n.getY(e), n.getZ(q) + n.getZ(e)).normalize();
    n.setXYZ(q, v.x, v.y, v.z);
    n.setXYZ(e, v.x, v.y, v.z);
  }
  const last = at(levels[levels.length - 1]);
  if (last < 0.05) return g.toNonIndexed();
  return joined([g.toNonIndexed(), new THREE.CircleGeometry(last * 0.5, 40).rotateX(-Math.PI / 2).translate(0, 1, 0).toNonIndexed()]);
}
/** several solids as one */
function joined(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2]] as const) {
    const all = list.map((x) => (x.attributes[name]?.array as Float32Array | undefined) ?? new Float32Array(x.attributes.position.count * size));
    const out = new Float32Array(all.reduce((n, x) => n + x.length, 0));
    all.reduce((at, x) => (out.set(x, at), at + x.length), 0);
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  list.forEach((x) => x.dispose());
  return g;
}
/** a box whose top slopes to the front, drawn in a little as it climbs */
function blade(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed();
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.5) p.setXYZ(i, p.getX(i) * 0.7, p.getZ(i) > 0 ? BLADE_FRONT : 1, p.getZ(i) > 0 ? 0.36 : p.getZ(i));
  g.computeVertexNormals();
  return g;
}
/** a half round along x, its ends closed */
function vault(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0);
  s.absellipse(0, 0, 0.5, 1, Math.PI, 0, true);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 28 }).translate(0, 0, -0.5).rotateY(Math.PI / 2);
  return g.index ? g.toNonIndexed() : g;
}
function hoop(): THREE.BufferGeometry {
  const s = new THREE.Shape().absarc(0, 0.5, 0.5, 0, Math.PI * 2, false);
  s.holes.push(new THREE.Path().absarc(0, 0.5, 0.41, 0, Math.PI * 2, true));
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 40 }).translate(0, 0, -0.5);
  return g.index ? g.toNonIndexed() : g;
}
/** a tree a metre in radius: a leaning trunk and three heads of leaf */
function crown(): THREE.BufferGeometry {
  const head = (x: number, y: number, z: number, r: number) => new THREE.IcosahedronGeometry(r, 0).scale(1, 0.76, 1).translate(x, y, z);
  return joined([head(0, 1.55, 0, 0.78), head(0.42, 1.25, 0.26, 0.56), head(-0.4, 1.3, -0.2, 0.6)].map((g) => (g.index ? g.toNonIndexed() : g)));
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

  // the houses. What a face is (forms.ts Skin) is one number an instance; its detail is worked out here, floor by floor
  const uniforms = {
    uNight: { value: 0 },
    uWarm: { value: col(looks.window) },
    uCool: { value: col(looks.windowCool) },
    uPane: { value: col(looks.day.glass) },
    uSky: { value: col(looks.day.pool) },
    uLeaf: { value: col(looks.day.tree) },
  };
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 lit;\nattribute vec2 kind;\nvarying vec2 vWall;\nvarying vec3 vOut;\nvarying vec3 vAt;\nvarying float vRise;\nflat varying vec4 vLit;\nflat varying float vSkin;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec4 cw = instanceMatrix * vec4(position, 1.0);
        vOut = normalize(mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz))));
        vec2 way = vec2(-vOut.z, vOut.x) / max(length(vOut.xz), 0.001);
        vWall = vec2(kind.x > 0.0 ? uv.x * kind.x : dot(cw.xz, way) / ${BAY.toFixed(1)}, cw.y / 3.6);
        vAt = cw.xyz;
        vRise = position.y * length(instanceMatrix[1].xyz);
        vLit = lit;
        vSkin = kind.y;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uNight;
        uniform vec3 uWarm;
        uniform vec3 uCool;
        uniform vec3 uPane;
        uniform vec3 uSky;
        uniform vec3 uLeaf;
        varying vec2 vWall;
        varying vec3 vOut;
        varying vec3 vAt;
        varying float vRise;
        flat varying vec4 vLit;
        flat varying float vSkin;
        float dice(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float band(float x, float a, float b, float soft) { return smoothstep(a - soft, a + soft, x) * (1.0 - smoothstep(b - soft, b + soft, x)); }
        float seamAt(float x, float wide) { float d = abs(fract(x + 0.5) - 0.5); return 1.0 - smoothstep(wide, wide + fwidth(x) * 1.2, d); }`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float side = 1.0 - smoothstep(0.25, 0.35, abs(vOut.y));
        float day = 1.0 - uNight;
        vec3 eye = normalize(cameraPosition - vAt);
        float graze = pow(1.0 - clamp(abs(dot(normalize(vOut), eye)), 0.0, 1.0), 3.0);
        // the ground and the floor below keep the sky from a wall's foot
        diffuseColor.rgb *= mix(1.0, mix(0.74, 1.0, smoothstep(0.0, 7.0, vRise)), side);
        float far = clamp(fwidth(vWall.y) * 1.6, 0.0, 1.0);
        vec2 cell = floor(vWall);
        vec2 in1 = fract(vWall);
        vec2 px = clamp(fwidth(vWall), 0.0005, 0.25);
        if (vSkin < 0.5) {
          if (side > 0.5) {
            // three ways a wall is opened: a long band, deep square windows, tall slots
            float how = floor(vLit.x * 2.999);
            vec4 o = how < 0.5 ? vec4(0.03, 0.97, 0.30, 0.80) : how < 1.5 ? vec4(0.17, 0.83, 0.24, 0.82) : vec4(0.30, 0.70, 0.08, 0.92);
            float pane = band(in1.x, o.x, o.y, px.x) * band(in1.y, o.z, o.w, px.y);
            // set back: the head of the opening shades the glass, and its sill takes the sun
            float deep = band(in1.y, o.w - 0.14, o.w, px.y) + 0.7 * band(in1.x, o.x, o.x + 0.06, px.x);
            float sill = band(in1.x, o.x, o.y, px.x) * band(in1.y, o.z - 0.07, o.z, px.y);
            float roll = dice(cell + floor(vLit.x * 97.0));
            float on = step(roll, vLit.y);
            vec3 glass = mix(uPane * (0.55 + 0.35 * roll), uSky * 1.25, clamp(graze + 0.22 * in1.y, 0.0, 1.0));
            glass *= 1.0 - 0.5 * clamp(deep, 0.0, 1.0);
            float mullion = how < 0.5 ? seamAt(vWall.x * 2.0, 0.035) : 0.0;
            glass = mix(glass, diffuseColor.rgb, mullion * 0.8);
            diffuseColor.rgb *= 1.0 + 0.16 * sill * (1.0 - far);
            // the panels the wall is made of
            diffuseColor.rgb *= 1.0 - 0.09 * (1.0 - far) * max(seamAt(vWall.x * 0.5, 0.008), seamAt(vWall.y, 0.012));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(glass, mix(diffuseColor.rgb, uPane, 0.42), far), mix(pane, 1.0, far) * mix(0.1, 1.0, day));
            vec3 shine = mix(uWarm, uCool, step(roll, vLit.y * 0.24));
            float room = 0.55 + 0.45 * dice(cell.yx);
            float ceiling = 0.72 + 0.28 * smoothstep(o.z, o.w, in1.y);
            totalEmissiveRadiance += shine * uNight * mix(pane * on * ceiling * (1.0 - 0.5 * mullion), 0.3 * vLit.y, far) * room;
          }
        } else if (vSkin < 1.5) {
          // blank mineral: nothing but its joints, and the light that washes a landmark
          if (side > 0.5) diffuseColor.rgb *= 1.0 - 0.10 * (1.0 - far) * max(seamAt(vWall.x * 0.5, 0.008), seamAt(vWall.y * 0.5, 0.008));
        } else if (vSkin < 2.5) {
          float bars = side > 0.5 ? max(seamAt(vWall.x * 1.5, 0.05), seamAt(vWall.y, 0.06)) : max(seamAt(vAt.x / 2.4, 0.04), seamAt(vAt.z / 2.4, 0.04));
          float roll = dice(cell + floor(vLit.x * 61.0));
          vec3 glass = mix(uPane * (0.6 + 0.2 * roll), uSky * 1.3, clamp(graze + (side > 0.5 ? 0.0 : 0.3), 0.0, 1.0));
          diffuseColor.rgb = mix(glass, vec3(0.86), bars * 0.7 * (1.0 - far)) * mix(0.25, 1.0, day);
          totalEmissiveRadiance += mix(uWarm, uCool, step(0.8, vLit.x)) * uNight * (0.34 + 0.34 * roll) * (1.0 - 0.75 * bars * (1.0 - far));
        } else if (vSkin < 3.5) {
          float tuft = dice(floor(vAt.xz * 1.7));
          diffuseColor.rgb = mix(diffuseColor.rgb, uLeaf * mix(0.12, 1.0, day), 0.35 * tuft);
        } else if (vSkin < 4.5) {
          diffuseColor.rgb = mix(diffuseColor.rgb, uSky * 1.35, day * clamp(graze * 1.6, 0.0, 0.8));
          totalEmissiveRadiance += uCool * uNight * graze * 0.12;
        } else if (vSkin < 5.5) {
          diffuseColor.rgb *= 0.8 + 0.4 * seamAt(vWall.y * 2.0, 0.12);
        } else {
          totalEmissiveRadiance += diffuseColor.rgb * mix(0.5, 1.6, uNight);
        }
        // pale walls light each other: by day their shaded sides stay pale, a little cool
        if (vSkin < 1.5) totalEmissiveRadiance += diffuseColor.rgb * vec3(0.96, 0.97, 1.06) * 0.2 * day * side;
        if (vSkin < 1.5) totalEmissiveRadiance += uWarm * uNight * vLit.w * mix(0.05, 0.05 + 0.16 * (1.0 - smoothstep(0.0, 16.0, vRise)), side);`,
      );
  };
  const flat = (g: THREE.BufferGeometry) => g.toNonIndexed();
  const shapes: Record<MassShape, THREE.BufferGeometry> = {
    box: flat(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)),
    round: flat(new THREE.CylinderGeometry(0.5, 0.5, 1, 40).translate(0, 0.5, 0)),
    gable: gable(),
    dome: turnedForm(PROFILE.dome, [0, 0.17, 0.34, 0.5, 0.64, 0.77, 0.87, 0.94, 0.985, 1], 0, 0),
    spire: flat(new THREE.ConeGeometry(0.62, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0)),
    shaft: turnedForm(PROFILE.shaft, [0, 0.015, 0.035, 0.06, 0.09, 0.12, 0.16, 0.2, 0.24, 0.5, 1], 10, 0.24),
    drum: turnedForm(PROFILE.drum, [0, 0.08, 0.17, 0.28, 0.42, 0.62, 1], 40, 0.05),
    blade: blade(),
    vault: vault(),
    hoop: hoop(),
  };
  shapes.spire.computeVertexNormals(); // four flat faces, or its windows are measured round a cone
  const tint = new Map<Light, Map<Mass["shape"], THREE.Color[]>>();
  const bodies = new Map<Mass["shape"], THREE.InstancedMesh>();
  const toneOf = (m: Mass, light: Light) => {
    const look = looks[light];
    if (m.skin === "turf") return col(look[m.seed > 0.5 ? "turf-2" : "turf"]);
    if (m.skin !== "wall" && m.skin !== "plain") return col(look[m.skin]);
    if (m.shape !== "gable" && m.mark) return col(look["mark-roof"]);
    if (m.shape === "gable") return col([look["tile-0"], look["tile-1"], look["tile-2"]][Math.floor(m.seed * 2.99)]);
    return col([look["roof-0"], look["roof-1"], look["roof-2"], look["roof-3"]][Math.floor(m.seed * 3.99)]);
  };
  const o = new THREE.Object3D();
  for (const shape of Object.keys(shapes) as Mass["shape"][]) {
    const list = plan.masses.filter((m) => m.shape === shape);
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(shapes[shape], material, list.length);
    const lit = new Float32Array(list.length * 4);
    const kind = new Float32Array(list.length * 2);
    list.forEach((m, i) => {
      o.position.set(X(m.x), m.z, Z(m.y));
      o.rotation.set(0, (-m.turn * Math.PI) / 180, 0);
      o.scale.set(m.w, m.h, m.d);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      lit.set([m.seed, m.mark ? 0.62 : m.use === "work" ? 0.56 : m.use === "industry" ? 0.16 : 0.36, m.z + m.h > 34 ? m.seed : 0, m.mark ? 1 : 0], i * 4);
      kind.set([baysRound(m), SKINS.indexOf(m.skin)], i * 2);
    });
    shapes[shape].setAttribute("lit", new THREE.InstancedBufferAttribute(lit, 4));
    shapes[shape].setAttribute("kind", new THREE.InstancedBufferAttribute(kind, 2));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    bodies.set(shape, mesh);
    for (const light of ["day", "night"] as const) {
      if (!tint.has(light)) tint.set(light, new Map());
      tint.get(light)!.set(shape, list.map((m) => toneOf(m, light)));
    }
    scene.add(mesh);
  }

  // the trees, two tones of one crown, each on its trunk; on a roof, from the roof
  const crowns = ["tree", "tree-2"] as const;
  const leaf = crown();
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.12, 1.3, 5).translate(0, 0.65, 0), new THREE.MeshLambertMaterial({ color: col(looks.day.ink) }), plan.trees.length);
  trunks.frustumCulled = false;
  scene.add(trunks);
  let planted = 0;
  const woods = crowns.map((tone, n) => {
    const list = plan.trees.filter((t) => t.tone < 0.55 === (n === 0));
    const mesh = new THREE.InstancedMesh(leaf, new THREE.MeshLambertMaterial({ flatShading: true }), list.length);
    list.forEach((t, i) => {
      o.position.set(X(t.x), t.z ?? 0, Z(t.y));
      o.rotation.set(0, t.tone * 40, 0);
      o.scale.set(t.r, t.r * (0.95 + 0.4 * t.tone), t.r);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      trunks.setMatrixAt(planted++, o.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = true;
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
