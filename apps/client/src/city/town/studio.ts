/**
 * Light on a town. The pictures Josh sent are models of paper and stone under one large soft light, and that is what
 * this works out: a sun as wide as a window and a whole pale sky, sampled from many directions, each with its own
 * shadow, and added up. Nothing is painted in: the soft shade under an eave, in a well and along a wall's foot is the
 * sky it cannot see.
 *
 * The ground is not drawn. Where a town meets its section only the ground's shade is left, as a clear picture, so
 * whatever paper it lies on goes on into it; a roof that comes down to the ground turns into it the same way.
 *
 * One pass looks along sixteen directions at once (their shadows are tiles of one map); a still adds up several
 * passes, each with new directions and a camera moved by part of a pixel. The full-screen view draws one pass while
 * it is turned and goes on adding once it rests.
 */
import * as THREE from "three";
import { TOWN_H, TOWN_TILT, TOWN_W } from "@foundation/protocol";
import type { Glow, TreeKind } from "./forms";
import type { Drawn } from "./kit";
import type { TownModel } from "./build";
import { figure, plant } from "./plants";

export interface TownLook {
  /** linear colours */
  paper: THREE.Color;
  stone: THREE.Color;
  metal: THREE.Color;
  frame: THREE.Color;
  dark: THREE.Color;
  leaf: THREE.Color;
  bark: THREE.Color;
  person: THREE.Color;
  glass: THREE.Color;
  lamp: THREE.Color;
  /** how much of the light is the sun's, and how strong the lamps are */
  sun: number;
  lit: number;
  /** how deep the ground's shade is */
  shade: number;
}
/** where one looks from: the ground's point in the middle, pixels a metre, the turn round it and the tilt, degrees */
export interface Eye {
  x: number;
  y: number;
  z?: number;
  k: number;
  turn: number;
  tilt: number;
}
/** the grid's own view: from the south, at the tilt every town is laid out for */
export const GRID_EYE = { turn: 0, tilt: TOWN_TILT };

export type Sight = (x: number, y: number, z: number) => { x: number; y: number; d: number };
/** the sheet of walkers: ways to face, steps to a stride, and the ground each stands in, metres */
export const SPRITE = { ways: 16, steps: 8, wide: 5, deep: 5 };
export interface Sprites {
  art: HTMLCanvasElement;
  /** pixels a metre */
  k: number;
  /** where each one's feet are on it */
  feet: Array<{ x: number; y: number }>;
}
/** how far the light looks, metres of depth between nought and one */
export const DEPTH = 850;

const TILES = 4;
const DIRS = TILES * TILES;
const SUN = new THREE.Vector3(-0.62, 0.86, -0.3).normalize();

const COMMON = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
`;
const VERT = /* glsl */ `
attribute vec2 along;
attribute vec4 skin;
uniform vec4 uGrow;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUv;
varying vec4 vSkin;
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
    n = mat3(instanceMatrix) * n;
  #endif
  p = modelMatrix * p;
  vPos = p.xyz;
  vNor = normalize(mat3(modelMatrix) * n);
  vUv = along;
  vSkin = skin;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;
const FRAG = /* glsl */ `
uniform sampler2DShadow uShadow;
uniform mat4 uTo[${DIRS}];
uniform vec3 uDir[${DIRS}];
uniform vec2 uPower[${DIRS}];
uniform float uFlat;
uniform float uTexel;
uniform vec3 uPaper, uStone, uMetal, uFrame, uDark, uLeaf, uBark, uPerson, uGlass, uLamp;
uniform vec3 uLook;
uniform vec3 uSun;
uniform float uLit, uShade, uPane, uNight;
varying vec3 vPos;
varying vec3 vNor;
varying vec2 vUv;
varying vec4 vSkin;

float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
/** a thin line every step of u: how much of this pixel it covers */
float seam(float u, float every, float wide) {
  float w = max(fwidth(u), 1e-5);
  float d = abs(fract(u / every - 0.5) - 0.5) * every;
  return clamp((wide * 0.5 + w * 0.5 - d) / w, 0.0, 1.0) * min(1.0, wide / w + 0.35);
}
void main() {
  float mat = floor(vSkin.x + 0.5);
  vec3 n = normalize(vNor);
  bool leaf = mat > 5.5 && mat < 6.5;
  vec3 L = vec3(0.0);
  float sky = 0.0, open = 0.0;
  vec3 at = vPos + n * uTexel * 1.6;
  for (int i = 0; i < ${DIRS}; i++) {
    float nl = dot(n, uDir[i]);
    float take = leaf ? 0.35 + 0.65 * abs(nl) : max(nl, 0.0);
    open += uPower[i].x;
    if (take <= 0.0) continue;
    vec3 q = (uTo[i] * vec4(at, 1.0)).xyz;
    float seen = textureLod(uShadow, vec3(q.xy, q.z - 0.0006), 0.0);
    L += vec3(uPower[i].x + uPower[i].y) * take * seen;
    sky += uPower[i].x * seen;
  }
  L /= uFlat;
  float opened = sky / max(open, 1e-4);
  // light thrown back up by the pale ground and the walls about
  L += vec3((leaf ? 0.10 : 0.17 - 0.09 * n.y) * (0.3 + 0.7 * opened));

  vec3 base = uPaper;
  float grain = noise(vPos * 9.0) * 0.6 + noise(vPos * 31.0) * 0.4;
  if (mat < 0.5) base = uPaper * (0.982 + 0.03 * grain);
  else if (mat < 1.5) {
    // cast stone: a fine grain, faint upright brushing, broad soft clouds
    vec3 q = vec3(vUv.x * 7.0, vUv.y * 0.6, vPos.y * 0.2);
    float brush = noise(q * vec3(3.0, 1.0, 1.0));
    float cloud = noise(vPos * 0.55) * 0.6 + noise(vPos * 1.7) * 0.4;
    base = uStone * (0.80 + 0.16 * grain + 0.12 * brush + 0.14 * cloud);
  } else if (mat < 2.5) {
    vec3 r = reflect(-uLook, n);
    float lift = pow(max(dot(r, uSun), 0.0), 7.0);
    base = uMetal * (0.72 + 0.5 * smoothstep(-0.2, 0.9, r.y) + 0.07 * noise(vec3(vUv.x * 1.2, vUv.y * 60.0, 0.0))) + vec3(lift * 0.34 * opened);
  } else if (mat < 3.5) base = uFrame;
  else if (mat < 4.5) base = uDark * (0.8 + 0.4 * grain);
  else if (mat < 5.5) base = uPaper;
  else if (mat < 6.5) base = uLeaf * (0.78 + 0.44 * noise(vPos * 3.1));
  else if (mat < 7.5) base = uBark;
  else base = uPerson;
  base *= vSkin.w;
  float line = 0.0;
  if (vSkin.y > 0.0 && mat < 4.5) line = seam(vUv.x, vSkin.y, 0.045) * 0.26;
  float slabs = 0.0;
  if (mat > 4.5 && mat < 5.5) {
    slabs = 0.075 + 0.03 * grain;
    if (vSkin.y > 0.0) slabs += max(seam(vUv.x, vSkin.y, 0.04), seam(vUv.y + 0.6, 1.2, 0.035)) * 0.15;
    else slabs += max(seam(vUv.x, 0.9, 0.03), seam(vUv.y, 0.9, 0.03)) * 0.10;
  }
  base *= 1.0 - line;
  vec3 col = base * L;
  float g = vSkin.z;
  // by night the ground is dark: what comes down to it darkens on its way
  col *= mix(1.0, 1.0 - 0.92 * smoothstep(0.0, 0.5, g), uNight);
  // what is the ground itself is only its shade
  float s = clamp(dot(L, vec3(0.3333)) , 0.0, 4.0) - 0.08;
  s = mix(1.0, s, uShade) * (1.0 - slabs) * (1.0 - line * g);
  if (uPane > 0.5) {
    // a pane: the room's dark through it, the sky in it, and at night its lamp
    float rim = pow(1.0 - abs(dot(uLook, n)), 2.0);
    float up = clamp(vUv.y, 0.0, 1.0);
    vec3 day = uGlass * (0.55 + 0.75 * up * opened + 0.5 * rim) * (0.35 + 0.65 * min(1.0, dot(L, vec3(0.3333)) + 0.25));
    float room = 0.78 + 0.22 * noise(vec3(vPos.xz * 0.16, 3.0));
    vec3 col2 = mix(day, uLamp * uLit * room * (1.15 - 0.5 * up), uNight);
    float a = mix(0.5, 0.86, uNight) + 0.18 * rim;
    gl_FragColor = vec4(col2 * a, a);
    return;
  }
  gl_FragColor = vec4(col * (1.0 - g), (1.0 - g) + g * (1.0 - s));
}`;
const DEPTH_FRAG = /* glsl */ `precision highp float; void main() { gl_FragColor = vec4(1.0); }`;
const DEPTH_VERT = /* glsl */ `
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * p;
}`;
/** how high and how near a pixel is, packed, to know who is behind a wall */
const NEAR_FRAG = /* glsl */ `precision highp float; void main() { float d = gl_FragCoord.z; vec3 e = fract(d * vec3(1.0, 255.0, 65025.0)); e -= e.yzz * vec3(1.0 / 255.0, 1.0 / 255.0, 0.0); gl_FragColor = vec4(e, 1.0); }`;
const FULL_VERT = /* glsl */ `varying vec2 vAt; void main() { vAt = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const ADD_FRAG = /* glsl */ `precision highp float; uniform sampler2D uFrom; varying vec2 vAt; void main() { gl_FragColor = texture2D(uFrom, vAt); }`;
const SHOW_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uFrom; uniform float uN; varying vec2 vAt;
vec3 screen(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float speck(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec4 t = texture2D(uFrom, vAt) / uN;
  float a = clamp(t.a, 0.0, 1.0);
  vec3 c = t.rgb / max(t.a, 1e-4);
  // the brightest faces round off instead of burning out
  c = mix(c, 1.0 - exp(-(c - 0.72) / 0.28) * 0.28, step(vec3(0.72), c));
  float out_a = 1.0 - pow(1.0 - a, 1.0 / 2.2);
  vec3 s = screen(clamp(c, 0.0, 1.0)) + (speck(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(s, 0.0, 1.0) * out_a, out_a);
}`;
const GLOW_FRAG = /* glsl */ `
precision highp float; uniform vec3 uLamp; uniform float uLit; varying vec2 vAt; varying float vK;
void main() { float q = length(vAt); float f = pow(max(0.0, 1.0 - q), 2.0) * vK * uLit; gl_FragColor = vec4(uLamp * f * 0.34, f * 0.20); }`;
const GLOW_VERT = /* glsl */ `attribute vec2 mid; attribute float strong; varying vec2 vAt; varying float vK; void main() { vAt = mid; vK = strong; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;

function geometry(d: Drawn): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(d.position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(d.normal, 3));
  g.setAttribute("along", new THREE.BufferAttribute(d.along, 2));
  g.setAttribute("skin", new THREE.BufferAttribute(d.skin, 4));
  return g;
}
function glowGeometry(glows: readonly Glow[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const mid: number[] = [];
  const strong: number[] = [];
  for (const l of glows)
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      pos.push(l.x + a * l.r, l.z + 0.06, l.y + b * l.r);
      mid.push(a, b);
      strong.push(l.k);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("mid", new THREE.Float32BufferAttribute(mid, 2));
  g.setAttribute("strong", new THREE.Float32BufferAttribute(strong, 1));
  return g;
}

/** the n-th of a run of points spread evenly over a square */
const spread = (n: number): [number, number] => [(0.5 + n * 0.7548776662466927) % 1, (0.5 + n * 0.5698402909980532) % 1];

/** a renderer and what is in front of it; one town at a time */
export class Studio {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private panes = new THREE.Scene();
  private lamps = new THREE.Scene();
  private full = new THREE.Scene();
  private camera = new THREE.OrthographicCamera();
  private from = new THREE.OrthographicCamera();
  private flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: THREE.Mesh;
  private shadow: THREE.WebGLRenderTarget;
  private one: THREE.WebGLRenderTarget | null = null;
  private sum: THREE.WebGLRenderTarget | null = null;
  private solidMat: THREE.ShaderMaterial;
  private paneMat: THREE.ShaderMaterial;
  private depthMat: THREE.ShaderMaterial;
  private nearMat: THREE.ShaderMaterial;
  private glowMat: THREE.ShaderMaterial;
  private addMat: THREE.ShaderMaterial;
  private showMat: THREE.ShaderMaterial;
  private shared: Record<string, THREE.IUniform>;
  private ground: THREE.Mesh;
  private town: Array<{ mesh: THREE.Mesh; at: number; many?: number[] }> = [];
  /** the light a view is turned under: worked out once, for the whole ground */
  private held = false;
  private people: THREE.InstancedMesh[] = [];
  private n = 0;
  private seed = 0;
  private size = { w: 0, h: 0 };
  private night = false;

  constructor(canvas: HTMLCanvasElement, tile = 1024) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    const side = tile * TILES;
    this.shadow = new THREE.WebGLRenderTarget(side, side, { depthBuffer: true });
    this.shadow.depthTexture = new THREE.DepthTexture(side, side, THREE.UnsignedIntType);
    this.shadow.depthTexture.compareFunction = THREE.LessEqualCompare;
    this.shadow.depthTexture.minFilter = this.shadow.depthTexture.magFilter = THREE.LinearFilter;
    const c = () => ({ value: new THREE.Color() });
    this.shared = {
      uShadow: { value: this.shadow.depthTexture },
      uTo: { value: Array.from({ length: DIRS }, () => new THREE.Matrix4()) },
      uDir: { value: Array.from({ length: DIRS }, () => new THREE.Vector3()) },
      uPower: { value: Array.from({ length: DIRS }, () => new THREE.Vector2()) },
      uFlat: { value: 1 },
      uTexel: { value: 0.2 },
      uLook: { value: new THREE.Vector3() },
      uSun: { value: SUN },
      uPaper: c(), uStone: c(), uMetal: c(), uFrame: c(), uDark: c(), uLeaf: c(), uBark: c(), uPerson: c(), uGlass: c(), uLamp: c(),
      uLit: { value: 0 },
      uShade: { value: 1 },
      uNight: { value: 0 },
    };
    const lit = (pane: number, more: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ uniforms: { ...this.shared, uPane: { value: pane } }, vertexShader: VERT, fragmentShader: COMMON + FRAG, side: THREE.DoubleSide, ...more });
    const over = { transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const;
    this.solidMat = lit(0, { blending: THREE.NoBlending });
    this.paneMat = lit(1, { ...over, depthWrite: false });
    this.depthMat = new THREE.ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide, colorWrite: false });
    this.nearMat = new THREE.ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: NEAR_FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending });
    this.glowMat = new THREE.ShaderMaterial({ uniforms: { uLamp: this.shared.uLamp, uLit: this.shared.uLit }, vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, side: THREE.DoubleSide, depthWrite: false, ...over });
    this.addMat = new THREE.ShaderMaterial({ uniforms: { uFrom: { value: null } }, vertexShader: FULL_VERT, fragmentShader: ADD_FRAG, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
    this.showMat = new THREE.ShaderMaterial({ uniforms: { uFrom: { value: null }, uN: { value: 1 } }, vertexShader: FULL_VERT, fragmentShader: SHOW_FRAG, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.showMat);
    this.quad.frustumCulled = false;
    this.full.add(this.quad);
    // the ground, wide enough that no edge of it is seen: only its shade is ever drawn
    const g = new THREE.PlaneGeometry(TOWN_W * 3, TOWN_H * 3).rotateX(-Math.PI / 2).translate(TOWN_W / 2, 0, TOWN_H / 2);
    const nv = g.getAttribute("position").count;
    g.setAttribute("along", new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
    g.setAttribute("skin", new THREE.BufferAttribute(new Float32Array(Array.from({ length: nv }, () => [0, 0, 1, 1]).flat()), 4));
    this.ground = new THREE.Mesh(g, this.solidMat);
    this.scene.add(this.ground);
  }

  look(l: TownLook, night: boolean) {
    const u = this.shared;
    for (const [k, v] of Object.entries({ uPaper: l.paper, uStone: l.stone, uMetal: l.metal, uFrame: l.frame, uDark: l.dark, uLeaf: l.leaf, uBark: l.bark, uPerson: l.person, uGlass: l.glass, uLamp: l.lamp })) (u[k].value as THREE.Color).copy(v);
    u.uLit.value = l.lit;
    u.uShade.value = l.shade;
    u.uNight.value = night ? 1 : 0;
    this.sunShare = l.sun;
    this.night = night;
    this.restart();
  }
  private sunShare = 0.5;

  /**
   * everyone who may walk here, drawn once for this view: a row for each step of a stride and one for standing still,
   * a column for each way to face. Their own shade comes with them
   */
  sprites(e: Eye, k = 14): Sprites {
    const w = SPRITE.wide * SPRITE.ways;
    const deep = SPRITE.deep * (SPRITE.steps + 1);
    const a = (e.turn * Math.PI) / 180;
    const s = Math.sin((e.tilt * Math.PI) / 180);
    const at: Array<{ x: number; y: number; a: number; step: number; still?: boolean }> = [];
    for (let r = 0; r <= SPRITE.steps; r++)
      for (let c = 0; c < SPRITE.ways; c++) {
        const [u, v] = [(c + 0.5) * SPRITE.wide - w / 2, (r + 0.5) * SPRITE.deep - deep / 2];
        at.push({ x: TOWN_W / 2 + u * Math.cos(a) + v * Math.sin(a), y: TOWN_H / 2 - u * Math.sin(a) + v * Math.cos(a), a: (c / SPRITE.ways) * Math.PI * 2, step: r / SPRITE.steps, still: r === SPRITE.steps });
      }
    const shown = this.town.map((o) => o.mesh.visible);
    for (const o of this.town) o.mesh.visible = false;
    const night = this.night;
    this.night = false;
    this.walkers(at);
    // the canvas keeps the picture it has: these are drawn beside it
    this.frame({ x: TOWN_W / 2, y: TOWN_H / 2, k, turn: e.turn, tilt: e.tilt }, Math.ceil(w * k), Math.ceil((deep * s + 3) * k));
    for (let i = 0; i < 4; i++) this.pass();
    const art = this.taken();
    const feet = at.map((p) => this.on(p.x, p.y, 0));
    this.walkers([]);
    this.town.forEach((o, i) => (o.mesh.visible = shown[i]));
    this.night = night;
    this.held = false;
    this.restart();
    return { art, k, feet };
  }

  stand(model: TownModel) {
    this.clear();
    const add = (scene: THREE.Scene, g: THREE.BufferGeometry, m: THREE.Material, at: number) => {
      const o = new THREE.Mesh(g, m);
      o.frustumCulled = false;
      scene.add(o);
      this.town.push({ mesh: o, at });
    };
    for (const p of model.parts) {
      add(this.scene, geometry(p.solid), this.solidMat, p.at);
      if (p.glass) add(this.panes, geometry(p.glass), this.paneMat, p.at);
      if (p.glows.length) add(this.lamps, glowGeometry(p.glows), this.glowMat, p.at);
    }
    const by = new Map<TreeKind, TownModel["trees"]>();
    for (const t of model.trees) by.set(t.kind, [...(by.get(t.kind) ?? []), t]);
    const at = new THREE.Object3D();
    for (const [kind, list] of by) {
      const o = new THREE.InstancedMesh(geometry(plant(kind)), this.solidMat, list.length);
      o.frustumCulled = false;
      list.forEach((t, i) => {
        at.position.set(t.x, t.z, t.y);
        at.rotation.set(0, (t.x * 12.9 + t.y * 7.3) % 6.283, 0);
        const fat = 0.92 + 0.22 * ((t.x * 3.7 + t.y) % 1);
        at.scale.set(t.h * fat, t.h, t.h * fat);
        at.updateMatrix();
        o.setMatrixAt(i, at.matrix);
      });
      this.scene.add(o);
      this.town.push({ mesh: o, at: 0, many: list.map((t) => t.at) });
    }
    this.held = false;
    this.restart();
  }
  /** the town as it stood at a moment */
  until(t: number) {
    for (const o of this.town) {
      if (o.many) (o.mesh as THREE.InstancedMesh).count = o.many.filter((at) => at <= t).length;
      else o.mesh.visible = o.at <= t;
    }
    this.held = false;
    this.restart();
  }
  private clear() {
    for (const { mesh: o } of this.town) {
      o.removeFromParent();
      o.geometry.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    }
    this.town = [];
  }

  /** who walks here, drawn with the town (the full-screen view); on the grid they are drawn over its still */
  walkers(at: ReadonlyArray<{ x: number; y: number; z?: number; a: number; step: number; still?: boolean }>) {
    const POSES = 9;
    if (!this.people.length)
      for (let i = 0; i < POSES; i++) {
        const o = new THREE.InstancedMesh(geometry(i === POSES - 1 ? figure(0, 0) : figure(i / (POSES - 1))), this.solidMat, 64);
        o.frustumCulled = false;
        o.count = 0;
        this.scene.add(o);
        this.people.push(o);
      }
    for (const o of this.people) o.count = 0;
    const m = new THREE.Object3D();
    for (const p of at.slice(0, 64)) {
      const o = this.people[p.still ? POSES - 1 : Math.floor((((p.step % 1) + 1) % 1) * (POSES - 1))];
      m.position.set(p.x, p.z ?? 0, p.y);
      m.rotation.set(0, Math.PI / 2 - p.a, 0);
      m.scale.setScalar(1.06);
      m.updateMatrix();
      o.setMatrixAt(o.count++, m.matrix);
      o.instanceMatrix.needsUpdate = true;
    }
  }

  private eye: Eye = { x: TOWN_W / 2, y: TOWN_H / 2, k: 1, ...GRID_EYE };
  view(e: Eye, w: number, h: number) {
    const c = this.renderer.domElement;
    // a canvas given a size is wiped, so only when it is another
    if (c.width !== w || c.height !== h) this.renderer.setSize(w, h, false);
    this.frame(e, w, h);
  }
  private frame(e: Eye, w: number, h: number) {
    if (w !== this.size.w || h !== this.size.h) {
      this.one?.dispose();
      this.sum?.dispose();
      const o = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
      this.one = new THREE.WebGLRenderTarget(w, h, { ...o, samples: 4 });
      this.sum = new THREE.WebGLRenderTarget(w, h, { ...o, type: THREE.FloatType, depthBuffer: false });
      this.size = { w, h };
    }
    this.eye = e;
    this.aim(0, 0);
    this.restart();
  }
  private aim(dx: number, dy: number) {
    const { eye, camera } = this;
    const { w, h } = this.size;
    const t = (eye.tilt * Math.PI) / 180;
    const a = (eye.turn * Math.PI) / 180;
    const back = new THREE.Vector3(Math.sin(a) * Math.cos(t), Math.sin(t), Math.cos(a) * Math.cos(t));
    const c = new THREE.Vector3(eye.x, eye.z ?? 0, eye.y);
    camera.position.copy(c).addScaledVector(back, 400);
    camera.up.set(0, 1, 0);
    camera.lookAt(c);
    camera.left = (-w / 2 + dx) / eye.k;
    camera.right = (w / 2 + dx) / eye.k;
    camera.top = (h / 2 + dy) / eye.k;
    camera.bottom = (-h / 2 + dy) / eye.k;
    camera.near = 50;
    camera.far = 900;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.shared.uLook.value.copy(back);
  }
  /** the view as it is now, kept: a point of the town as parts of the picture's width and height, and how near it is */
  sight(): Sight {
    const m = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).elements;
    return (x, y, z) => ({
      x: (m[0] * x + m[4] * z + m[8] * y + m[12] + 1) / 2,
      y: (1 - (m[1] * x + m[5] * z + m[9] * y + m[13])) / 2,
      d: (m[2] * x + m[6] * z + m[10] * y + m[14] + 1) / 2,
    });
  }
  /** a point of the town on the picture, in its pixels, and how near it is (0 to 1) */
  on(x: number, y: number, z: number): { x: number; y: number; d: number } {
    const v = new THREE.Vector3(x, z, y).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.w, y: ((1 - v.y) / 2) * this.size.h, d: (v.z + 1) / 2 };
  }
  /** the ground under a point of the picture */
  under(px: number, py: number): { x: number; y: number } {
    const near = new THREE.Vector3((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, -1).unproject(this.camera);
    const far = new THREE.Vector3((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2, 1).unproject(this.camera);
    const t = near.y / (near.y - far.y);
    return { x: near.x + (far.x - near.x) * t, y: near.z + (far.z - near.z) * t };
  }
  restart() {
    this.n = 0;
  }
  get passes() {
    return this.n;
  }

  /** the light's sixteen directions this time, and each one's shadow */
  private light(k: number, whole = false) {
    const u = this.shared;
    // what is seen, and what may throw a shadow into it
    const half = { x: this.size.w / 2 / this.eye.k, y: this.size.h / 2 / this.eye.k };
    const s = Math.sin((this.eye.tilt * Math.PI) / 180);
    const all = Math.hypot(TOWN_W, TOWN_H) / 2 + 8;
    const reach = whole ? all : Math.min(all, Math.hypot(half.x, half.y / Math.max(0.35, s)) + 24);
    const mid = reach === all ? new THREE.Vector3(TOWN_W / 2, 4, TOWN_H / 2) : new THREE.Vector3(Math.max(0, Math.min(TOWN_W, this.eye.x)), 4, Math.max(0, Math.min(TOWN_H, this.eye.y)));
    const suns = 5;
    let flat = 0;
    const tile = this.shadow.width / TILES;
    this.renderer.setRenderTarget(this.shadow);
    this.shadow.viewport.set(0, 0, this.shadow.width, this.shadow.height);
    this.renderer.setRenderTarget(this.shadow);
    this.renderer.clear(false, true, false);
    const shown = this.ground.visible;
    this.ground.visible = false;
    this.scene.overrideMaterial = this.depthMat;
    const side = new THREE.Vector3();
    const up = new THREE.Vector3();
    side.crossVectors(SUN, new THREE.Vector3(0, 1, 0)).normalize();
    up.crossVectors(side, SUN).normalize();
    for (let i = 0; i < DIRS; i++) {
      const d = (u.uDir.value as THREE.Vector3[])[i];
      const p = (u.uPower.value as THREE.Vector2[])[i];
      const [a, b] = spread(k * DIRS + i + 1);
      if (i < suns) {
        // the sun is a wide window: its shade is sharp at a wall's foot and soft at its head
        const r = Math.sqrt(a) * 0.17;
        d.copy(SUN).addScaledVector(side, Math.cos(b * 6.2832) * r).addScaledVector(up, Math.sin(b * 6.2832) * r).normalize();
        p.set(0, (this.sunShare / suns) * 1.0);
      } else {
        const y = Math.sqrt(1 - a * 0.985);
        const r = Math.sqrt(1 - y * y);
        d.set(Math.cos(b * 6.2832) * r, y, Math.sin(b * 6.2832) * r);
        // the sky is a little brighter on the sun's side
        const side2 = 1 + 0.55 * (d.x * SUN.x + d.z * SUN.z);
        p.set((((1 - this.sunShare) * side2) / (DIRS - suns)) * 1.0 / Math.max(0.12, y) , 0);
        p.x *= Math.min(1, y * 2.2);
      }
      flat += (p.x + p.y) * d.y;
      const cam = this.from;
      cam.position.copy(mid).addScaledVector(d, 320);
      cam.up.set(Math.abs(d.y) > 0.98 ? 1 : 0, Math.abs(d.y) > 0.98 ? 0 : 1, 0);
      cam.lookAt(mid);
      cam.left = cam.bottom = -reach;
      cam.right = cam.top = reach;
      cam.near = 40;
      cam.far = 620;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      const [tx, ty] = [i % TILES, Math.floor(i / TILES)];
      this.shadow.viewport.set(tx * tile + 1, ty * tile + 1, tile - 2, tile - 2);
      this.renderer.setRenderTarget(this.shadow);
      this.renderer.render(this.scene, cam);
      const m = (u.uTo.value as THREE.Matrix4[])[i];
      const e = (tile - 2) / this.shadow.width;
      m.set(0.5 * e, 0, 0, 0.5 * e + (tx * tile + 1) / this.shadow.width, 0, 0.5 * e, 0, 0.5 * e + (ty * tile + 1) / this.shadow.height, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      m.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    }
    this.scene.overrideMaterial = null;
    this.ground.visible = shown;
    u.uFlat.value = flat;
    u.uTexel.value = (2 * reach) / tile;
  }

  /** one more pass added to the picture. `steady`: the same light and no shift, for a view that is being turned */
  pass(steady = false) {
    if (!this.one || !this.sum) return;
    const r = this.renderer;
    if (this.n === 0) this.seed = 0;
    if (!steady) this.light(this.seed);
    else if (!this.held) this.light(0, true);
    this.held = steady;
    const [a, b] = spread(this.seed + 1);
    if (steady) this.aim(0, 0);
    else this.aim(a - 0.5, b - 0.5);
    r.setRenderTarget(this.one);
    r.clear();
    r.render(this.scene, this.camera);
    if (this.night) r.render(this.lamps, this.camera);
    r.render(this.panes, this.camera);
    if (steady) this.n = 0;
    r.setRenderTarget(this.sum);
    if (this.n === 0) r.clear();
    this.quad.material = this.addMat;
    this.addMat.uniforms.uFrom.value = this.one.texture;
    r.render(this.full, this.flatCam);
    this.n++;
    this.seed++;
    this.aim(0, 0);
  }
  /** when the card has drawn what it was asked for: nothing more is asked of it until then */
  async drawn(): Promise<void> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!f) return;
    while (!gl.isContextLost() && gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED) await new Promise((r) => setTimeout(r, 4));
    gl.deleteSync(f);
  }
  /** put what has been added up on the canvas */
  show() {
    this.put(null);
  }
  /** what has been added up, as a picture of its own */
  private taken(): HTMLCanvasElement {
    const { w, h } = this.size;
    const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false });
    this.put(t);
    const px = new Uint8Array(w * h * 4);
    this.renderer.readRenderTargetPixels(t, 0, 0, w, h, px);
    this.renderer.setRenderTarget(null);
    t.dispose();
    const art = document.createElement("canvas");
    art.width = w;
    art.height = h;
    const ctx = art.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const [i, o] = [((h - 1 - y) * w + x) * 4, (y * w + x) * 4];
        const a = px[i + 3];
        // colour comes back already thinned by how clear it is
        for (let c = 0; c < 3; c++) img.data[o + c] = a ? Math.min(255, (px[i + c] * 255) / a) : 0;
        img.data[o + 3] = a;
      }
    ctx.putImageData(img, 0, 0);
    return art;
  }
  private put(on: THREE.WebGLRenderTarget | null) {
    if (!this.sum || !this.n) return;
    const r = this.renderer;
    r.setRenderTarget(on);
    r.clear();
    this.quad.material = this.showMat;
    this.showMat.uniforms.uFrom.value = this.sum.texture;
    this.showMat.uniforms.uN.value = this.n;
    r.render(this.full, this.flatCam);
  }
  /** how near the town is at each point of the picture, 0 to 1, at `w` by `h` */
  near(w: number, h: number): Float32Array {
    const t = new THREE.WebGLRenderTarget(w, h);
    const r = this.renderer;
    r.setRenderTarget(t);
    r.setClearColor(0xffffff, 1);
    r.clear();
    this.scene.overrideMaterial = this.nearMat;
    this.aim(0, 0);
    r.render(this.scene, this.camera);
    this.scene.overrideMaterial = null;
    r.setClearColor(0x000000, 0);
    const px = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(t, 0, 0, w, h, px);
    r.setRenderTarget(null);
    t.dispose();
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((h - 1 - y) * w + x) * 4;
      out[y * w + x] = px[i] / 255 + px[i + 1] / 255 / 255 + px[i + 2] / 255 / 65025;
    }
    return out;
  }
  get triangles() {
    return this.renderer.info.render.triangles;
  }
  dispose() {
    this.clear();
    for (const o of this.people) {
      o.geometry.dispose();
      o.dispose();
    }
    this.ground.geometry.dispose();
    this.quad.geometry.dispose();
    for (const m of [this.solidMat, this.paneMat, this.depthMat, this.nearMat, this.glowMat, this.addMat, this.showMat]) m.dispose();
    this.shadow.depthTexture?.dispose();
    this.shadow.dispose();
    this.one?.dispose();
    this.sum?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
