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
import { TOWN_TILT, type Pt } from "@foundation/protocol";
import type { Glow } from "./pieces";
import type { Drawn } from "./kit";
import type { TownModel } from "./build";
import { figure, plant } from "./plants";
import { SLANT } from "./view";
import type { Opened } from "./rooms";
import type { Rolling } from "./traffic";
import { TRAIN, wheels, WHEELS, type Wheels } from "./wheels";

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
/** the sheet of walkers: ways to face, and a row for each step of a stride, one for standing still and one for sitting */
export const SPRITE = { ways: 16, steps: 8 };
/** the sheet of pods and barriers: ways to head, so many to a row, a kind after a kind */
export const CARS = { ways: 48, row: 24, kinds: ["pod", "ajar", "open", "up", "lifting", "down"] as readonly Wheels[] };
/** the sheet of trains: how far off east and west a track turns, degrees, in so many steps; an end that heads east, one that heads west, and a middle */
export const TRAINS = { off: 8, steps: 9 };
/** the same all the way round, for a way that bends between two towns */
export const BENDS = { off: 90, steps: 61, cols: 9 };
/** as many of one kind as are ever drawn at once */
const MOST_WHEELS = 128;
export interface Sprites {
  art: HTMLCanvasElement;
  /** pixels a metre */
  k: number;
  /** where each one stands on it, and how much of it round there is its own, pixels */
  feet: Array<{ x: number; y: number }>;
  cell: { w: number; up: number; down: number };
}
/** each one's shade runs out before its own piece of the sheet does: nothing on it is cut by an edge */
function eased(art: HTMLCanvasElement, feet: Sprites["feet"], cell: Sprites["cell"], by: number): HTMLCanvasElement {
  const [w, h] = [cell.w, cell.up + cell.down];
  const one = document.createElement("canvas");
  one.width = Math.ceil(w);
  one.height = Math.ceil(h);
  const c = one.getContext("2d")!;
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "destination-in";
  for (const [x0, y0, x1, y1] of [[0, 0, by, 0], [w, 0, w - by, 0], [0, 0, 0, by], [0, h, 0, h - by]]) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "transparent");
    g.addColorStop(1, "black");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  const mask = document.createElement("canvas");
  mask.width = art.width;
  mask.height = art.height;
  const m = mask.getContext("2d")!;
  for (const f of feet) m.drawImage(one, f.x - w / 2, f.y - cell.up, w, h);
  const a = art.getContext("2d")!;
  a.globalCompositeOperation = "destination-in";
  a.drawImage(mask, 0, 0);
  a.globalCompositeOperation = "source-over";
  return art;
}
/** all that moves in a town, drawn for one view and one light */
export interface Figures {
  people: Sprites;
  cars: Sprites;
  trains: Sprites;
  /** trains that head any way (`Studio.bends`), once a railway asks for them */
  bends?: Sprites;
}
/** how far the light looks, metres of depth between nought and one */
export const DEPTH = 850;

const FLOATS = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter } as const;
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
#ifdef LID
uniform float uUp;
#endif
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
  #ifdef LID
    p.y += uUp;
  #endif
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
uniform float uOff;
uniform vec3 uPaper, uStone, uMetal, uFrame, uDark, uLeaf, uBark, uPerson, uGlass, uLamp;
uniform vec3 uLook;
uniform vec3 uSun;
uniform float uLit, uShade, uPane, uNight;
// a room with its roof off: its middle, how far its lamps reach, and up to where
uniform vec4 uRoom;
uniform float uRoomTop;
// a picture with edges: the ground at its middle, and half as wide and deep as it goes; w 0 when it has none
uniform vec4 uEdge;
#ifdef LID
uniform float uUp, uCut, uGone;
#endif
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
  #ifdef LID
    if (vPos.y - uUp < uCut) discard;
  #endif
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
    float seen = textureLod(uShadow, vec3(q.xy, q.z - uOff), 0.0);
    L += vec3(uPower[i].x + uPower[i].y) * take * seen;
    sky += uPower[i].x * seen;
  }
  L /= uFlat;
  float opened = sky / max(open, 1e-4);
  // light thrown back up by the pale ground and the walls about
  L += vec3((leaf ? 0.10 : 0.17 - 0.09 * n.y) * (0.3 + 0.7 * opened));

  if (uRoom.w > 0.0 && vPos.y < uRoomTop && vSkin.z < 0.5) {
    vec2 off = vPos.xz - uRoom.xy;
    float d = length(off);
    float in1 = (1.0 - smoothstep(uRoom.z * 0.75, uRoom.z * 1.02, d)) * uRoom.w * clamp(0.75 + 0.35 * n.y - 0.8 * dot(n.xz, off / max(d, 0.1)), 0.0, 1.0);
    L += in1 * (mat > 7.5 && mat < 8.5 ? 0.3 : 1.0) * mix(vec3(0.16), uLamp * uLit * 1.9 * (0.55 + 0.45 * opened), uNight);
  }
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
  else if (mat < 8.5) base = uPerson;
  else base = uPaper;
  base *= vSkin.w;
  float line = 0.0;
  if (vSkin.y > 0.0 && mat < 4.5) line = seam(vUv.x, vSkin.y, 0.045) * 0.26;
  float slabs = 0.0;
  if (mat > 4.5 && mat < 5.5) {
    slabs = 0.075 + 0.03 * grain;
    if (vSkin.y > 0.0) slabs += max(seam(vUv.x, vSkin.y, 0.04), seam(vUv.y + 0.6, 1.2, 0.035)) * 0.15;
    else slabs += max(seam(vUv.x, 0.9, 0.03), seam(vUv.y, 0.9, 0.03)) * 0.10;
  }
  // a road: darker than the walks beside it, its lines pale
  bool road = mat > 8.5;
  if (road) slabs = vSkin.w > 1.5 ? 0.02 : 0.17 + 0.05 * grain;
  base *= 1.0 - line;
  vec3 col = base * L;
  float g = vSkin.z;
  // by night the ground is dark: what comes down to it darkens on its way
  col *= mix(1.0, 1.0 - 0.92 * smoothstep(0.0, 0.5, g), uNight);
  // what is the ground itself is only its shade
  float s = clamp(dot(L, vec3(0.3333)) , 0.0, 4.0) - 0.08;
  // towards the picture's edge a shade thins out: a tower's is not cut off where the picture ends
  float within = uEdge.z > 0.0 ? smoothstep(0.0, 15.0, min(uEdge.z - abs(vPos.x - uEdge.x), uEdge.w - abs(vPos.z - uEdge.y))) : 1.0;
  s = mix(1.0, s, uShade * mix(1.0, within, g)) * (1.0 - slabs) * (1.0 - line * g);
  if (uPane > 0.5) {
    // a pane: the room's dark through it, the sky in it, and at night its lamp
    float rim = pow(1.0 - abs(dot(uLook, n)), 2.0);
    float up = clamp(vUv.y, 0.0, 1.0);
    vec3 day = uGlass * (0.55 + 0.75 * up * opened + 0.5 * rim) * (0.35 + 0.65 * min(1.0, dot(L, vec3(0.3333)) + 0.25));
    float room = 0.78 + 0.22 * noise(vec3(vPos.xz * 0.16, 3.0));
    // up a building of storeys not every room has its lamp on
    vec2 cell = floor(vec2(vUv.x / 3.6, (vPos.y - 0.9) / 3.6));
    float who = fract(sin(dot(cell, vec2(12.9898, 78.233)) + floor(dot(n.xz, vec2(3.0, 7.0)) + 0.5)) * 43758.5453);
    if (vPos.y > 4.4) room *= who < 0.2 ? 0.16 : who < 0.45 ? 0.62 : 1.06;
    vec3 col2 = mix(day, uLamp * uLit * room * (1.15 - 0.5 * up), uNight);
    float a = mix(0.5, 0.86, uNight) + 0.18 * rim;
    gl_FragColor = vec4(col2 * a, a);
    #ifdef LID
      gl_FragColor *= 1.0 - uGone;
    #endif
    return;
  }
  vec3 out3 = col * (1.0 - g);
  // by night a road is a little paler than the ground it lies on
  float a = (1.0 - g) + g * (1.0 - s);
  if (road) {
    float cover = uNight * (vSkin.w > 1.5 ? 0.42 : 0.10);
    out3 = mix(out3, uStone * (0.4 + L), cover);
    a = mix(a, 1.0, cover);
  }
  gl_FragColor = vec4(out3, a);
  #ifdef LID
    gl_FragColor *= 1.0 - uGone;
  #endif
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

function standing(scene: THREE.Scene, g: THREE.BufferGeometry, m: THREE.Material, at: number, id?: string): Standing {
  const mesh = new THREE.Mesh(g, m);
  scene.add(mesh);
  return { scene, mesh, at, id };
}
function throwAway(l: readonly Standing[]) {
  for (const { mesh: o } of l) {
    o.removeFromParent();
    o.geometry.dispose();
    if (o instanceof THREE.InstancedMesh) o.dispose();
  }
}

/** the n-th of a run of points spread evenly over a square */
const spread = (n: number): [number, number] => [(0.5 + n * 0.7548776662466927) % 1, (0.5 + n * 0.5698402909980532) % 1];

/** sixteen directions of light and the shadow each throws */
interface Lit16 {
  shadow: THREE.WebGLRenderTarget;
  to: THREE.Matrix4[];
  dir: THREE.Vector3[];
  power: THREE.Vector2[];
  flat: number;
  texel: number;
  cast: boolean;
}
interface Standing {
  id?: string;
  scene: THREE.Scene;
  mesh: THREE.Mesh;
  at: number;
  many?: number[];
}
const KEPT = 4;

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
  private shadow!: THREE.WebGLRenderTarget;
  private one: THREE.WebGLRenderTarget | null = null;
  /** what each picture has added up to: one, or several under one light (`many`) */
  private sums: THREE.WebGLRenderTarget[] = [];
  private on1 = 0;
  private solidMat: THREE.ShaderMaterial;
  private paneMat: THREE.ShaderMaterial;
  private depthMat: THREE.ShaderMaterial;
  private nearMat: THREE.ShaderMaterial;
  private glowMat: THREE.ShaderMaterial;
  private addMat: THREE.ShaderMaterial;
  private showMat: THREE.ShaderMaterial;
  private shared: Record<string, THREE.IUniform>;
  private ground: THREE.Mesh;
  private town: Standing[] = [];
  /** the towns stood last, the newest first: going back to one costs nothing */
  private kept = new Map<TownModel, Standing[]>();
  /** the light a still is made in, and those a view is turned under: worked out once, for the whole ground */
  private still: Lit16;
  private turning: Lit16[] = [];
  /** how many of them a moving view is drawn in: the more, the nearer it is to the still it comes to rest as */
  soft = 1;
  private people: THREE.InstancedMesh[] = [];
  private wheels = new Map<Wheels, THREE.InstancedMesh>();
  /** the building whose roof is off: what stands in its place, and its lid over that */
  private opened: { o: Opened; id: string; stands: Standing[]; lid: THREE.Mesh[] } | null = null;
  private lids = new THREE.Scene();
  private lidMat: THREE.ShaderMaterial;
  private lidPane: THREE.ShaderMaterial;
  private n = 0;
  private seed = 0;
  private size = { w: 0, h: 0 };
  private night = false;

  private tile: number;
  constructor(canvas: HTMLCanvasElement, tile = 1024) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.tile = tile;
    this.still = this.newLight();
    const c = () => ({ value: new THREE.Color() });
    this.shared = {
      uShadow: { value: null },
      uTo: { value: null },
      uDir: { value: null },
      uPower: { value: null },
      uFlat: { value: 1 },
      uTexel: { value: 0.2 },
      uOff: { value: 0.0006 },
      uLook: { value: new THREE.Vector3() },
      uSun: { value: SUN },
      uPaper: c(), uStone: c(), uMetal: c(), uFrame: c(), uDark: c(), uLeaf: c(), uBark: c(), uPerson: c(), uGlass: c(), uLamp: c(),
      uLit: { value: 0 },
      uShade: { value: 1 },
      uNight: { value: 0 },
      uRoom: { value: new THREE.Vector4() },
      uRoomTop: { value: 0 },
      uEdge: { value: new THREE.Vector4() },
    };
    this.under16(this.still);
    const lit = (pane: number, more: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ uniforms: { ...this.shared, uPane: { value: pane } }, vertexShader: VERT, fragmentShader: COMMON + FRAG, side: THREE.DoubleSide, ...more });
    const over = { transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor } as const;
    this.solidMat = lit(0, { blending: THREE.NoBlending });
    this.paneMat = lit(1, { ...over, depthWrite: false });
    const lid = { uUp: { value: 0 }, uCut: { value: 0 }, uGone: { value: 0 } };
    const lidOf = (pane: number) => new THREE.ShaderMaterial({ defines: { LID: 1 }, uniforms: { ...this.shared, ...lid, uPane: { value: pane } }, vertexShader: VERT, fragmentShader: COMMON + FRAG, side: THREE.DoubleSide, ...over, depthWrite: !pane });
    this.lidMat = lidOf(0);
    this.lidPane = lidOf(1);
    this.depthMat = new THREE.ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide, colorWrite: false });
    this.nearMat = new THREE.ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: NEAR_FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending });
    this.glowMat = new THREE.ShaderMaterial({ uniforms: { uLamp: this.shared.uLamp, uLit: this.shared.uLit }, vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, side: THREE.DoubleSide, depthWrite: false, ...over });
    this.addMat = new THREE.ShaderMaterial({ uniforms: { uFrom: { value: null } }, vertexShader: FULL_VERT, fragmentShader: ADD_FRAG, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
    this.showMat = new THREE.ShaderMaterial({ uniforms: { uFrom: { value: null }, uN: { value: 1 } }, vertexShader: FULL_VERT, fragmentShader: SHOW_FRAG, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.showMat);
    this.quad.frustumCulled = false;
    this.full.add(this.quad);
    // the ground, wide enough that no edge of it is seen: only its shade is ever drawn
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const nv = g.getAttribute("position").count;
    g.setAttribute("along", new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
    g.setAttribute("skin", new THREE.BufferAttribute(new Float32Array(Array.from({ length: nv }, () => [0, 0, 1, 1]).flat()), 4));
    this.ground = new THREE.Mesh(g, this.solidMat);
    this.scene.add(this.ground);
  }

  private newLight(): Lit16 {
    const side = this.tile * TILES;
    const shadow = new THREE.WebGLRenderTarget(side, side, { depthBuffer: true });
    const t = (shadow.depthTexture = new THREE.DepthTexture(side, side, THREE.UnsignedIntType));
    t.compareFunction = THREE.LessEqualCompare;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    return { shadow, to: Array.from({ length: DIRS }, () => new THREE.Matrix4()), dir: Array.from({ length: DIRS }, () => new THREE.Vector3()), power: Array.from({ length: DIRS }, () => new THREE.Vector2()), flat: 1, texel: 0.2, cast: false };
  }
  /** what is drawn from here on is in this light */
  private under16(l: Lit16) {
    const u = this.shared;
    this.shadow = l.shadow;
    u.uShadow.value = l.shadow.depthTexture;
    u.uTo.value = l.to;
    u.uDir.value = l.dir;
    u.uPower.value = l.power;
    u.uFlat.value = l.flat;
    u.uTexel.value = l.texel;
  }
  /** the light has changed, or what stands in it */
  private recast() {
    for (const l of this.turning) l.cast = false;
  }

  look(l: TownLook, night: boolean) {
    if (l.sun !== this.sunShare) this.recast();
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

  /** all that may walk or drive here, drawn once for this view */
  figures(e: Eye, k: number, wheelsK = k): Figures {
    const { ways, steps } = SPRITE;
    const people = this.sheet(e, k, { w: 5, h: 1.9 }, ways, steps + 2, (at) => this.walkers(at.map(({ x, y, c, r }) => ({ x, y, a: (c / ways) * Math.PI * 2, step: r / steps, still: r === steps, sit: r > steps }))));
    const cars = this.sheet(e, wheelsK, { w: 5.8, h: 3.7 }, CARS.row, (CARS.ways * CARS.kinds.length) / CARS.row, (at) => this.rolling(at.map(({ x, y, c, r }) => {
      const n = r * CARS.row + c;
      return { kind: CARS.kinds[Math.floor(n / CARS.ways)], p: [x, y], a: ((n % CARS.ways) / CARS.ways) * Math.PI * 2, going: false };
    })));
    const trains = this.sheet(e, wheelsK, { w: TRAIN.long + 2.4, h: TRAIN.high }, 3, TRAINS.steps, (at) => this.rolling(at.map(({ x, y, c, r }) => ({ kind: c === 2 ? "middle" : "end", p: [x, y], a: ((r / (TRAINS.steps - 1)) * 2 - 1) * ((TRAINS.off * Math.PI) / 180) + (c === 1 ? Math.PI : 0), going: false }))), (e.turn % 180 ? undefined : 6));
    return { people, cars, trains };
  }
  /** trains that head any way, for a railway's bends */
  bends(e: Eye, k: number): Sprites {
    const { off, steps, cols } = BENDS;
    return this.sheet(e, k, { w: TRAIN.long + 2.4, h: TRAIN.high }, cols, Math.ceil((steps * 3) / cols), (at) => this.rolling(at.map(({ x, y, c, r }) => {
      const n = r * cols + c;
      return { kind: n % 3 === 2 ? "middle" : "end", p: [x, y], a: ((Math.floor(n / 3) / (steps - 1)) * 2 - 1) * ((off * Math.PI) / 180) + (n % 3 === 1 ? Math.PI : 0), going: false };
    })));
  }
  /** a sheet of things, each on its own piece of ground; their own shade comes with them. `deep`: less ground than it is wide */
  private sheet(e: Eye, k: number, of: { w: number; h: number }, cols: number, rows: number, place: (at: Array<{ x: number; y: number; c: number; r: number }>) => void, deep = of.w): Sprites {
    const a = (e.turn * Math.PI) / 180;
    const t = (e.tilt * Math.PI) / 180;
    const row = deep + of.h / Math.tan(t);
    const [w, h] = [of.w * cols, row * rows];
    const at = Array.from({ length: cols * rows }, (_, i) => {
      const [c, r] = [i % cols, Math.floor(i / cols)];
      const [u, v] = [(c + 0.5) * of.w - w / 2, (r + 1) * row - deep / 2 - h / 2];
      return { x: this.at.x + u * Math.cos(a) + v * Math.sin(a), y: this.at.y - u * Math.sin(a) + v * Math.cos(a), c, r };
    });
    const out = [...this.town, ...(this.opened?.stands ?? [])];
    const shown = out.map((o) => o.mesh.visible);
    for (const o of out) o.mesh.visible = false;
    const lids = this.lids.visible;
    this.lids.visible = false;
    const room = this.shared.uRoom.value.w;
    this.shared.uRoom.value.w = 0;
    const night = this.night;
    this.night = false;
    // whoever is out in the town now is not on the sheet
    this.walkers([]);
    this.rolling([]);
    place(at);
    // the canvas keeps the picture it has: these are drawn beside it
    this.frame({ x: this.at.x, y: this.at.y, k, turn: e.turn, tilt: e.tilt }, Math.ceil(w * k), Math.ceil(h * Math.sin(t) * k));
    for (let i = 0; i < 4; i++) this.pass();
    const feet = at.map((p) => this.on(p.x, p.y, 0));
    const cell = { w: of.w * k, up: ((deep / 2) * Math.sin(t) + of.h * Math.cos(t)) * k, down: (deep / 2) * Math.sin(t) * k };
    const art = eased(this.taken(), feet, cell, 0.7 * k);
    this.walkers([]);
    this.rolling([]);
    out.forEach((o, i) => (o.mesh.visible = shown[i]));
    this.lids.visible = lids;
    this.shared.uRoom.value.w = room;
    this.night = night;
    this.restart();
    return { art, k, feet, cell };
  }

  stand(model: TownModel) {
    this.open(null);
    for (const o of this.town) o.mesh.removeFromParent();
    const had = this.kept.get(model);
    this.town = had ?? [];
    this.kept.delete(model);
    this.kept.set(model, this.town);
    for (const [old, l] of this.kept) if (this.kept.size > KEPT && old !== model) {
      this.kept.delete(old);
      throwAway(l);
    }
    this.at = model.ground;
    // wide enough that no edge of it is seen
    this.ground.scale.set(model.ground.w * 3 + 400, 1, model.ground.h * 3 + 400);
    this.ground.position.set(model.ground.x, 0, model.ground.y);
    this.recast();
    this.restart();
    if (had) return had.forEach((o) => o.scene.add(o.mesh));
    const add = (scene: THREE.Scene, g: THREE.BufferGeometry, m: THREE.Material, at: number) => this.town.push(standing(scene, g, m, at, id));
    let id = "";
    for (const p of model.parts) {
      id = p.id;
      add(this.scene, geometry(p.solid), this.solidMat, p.at);
      if (p.glass) add(this.panes, geometry(p.glass), this.paneMat, p.at);
      if (p.glows.length) add(this.lamps, glowGeometry(p.glows), this.glowMat, p.at);
    }
    // what grows up on a building is that building's: it is gone while the roof is off
    const by = new Map<string, TownModel["trees"]>();
    for (const t of model.trees) {
      const key = `${t.kind}|${t.of ?? ""}`;
      const l = by.get(key);
      if (l) l.push(t);
      else by.set(key, [t]);
    }
    const at = new THREE.Object3D();
    for (const list of by.values()) {
      const o = new THREE.InstancedMesh(geometry(plant(list[0].kind)), this.solidMat, list.length);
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
      this.town.push({ scene: this.scene, mesh: o, at: 0, id: list[0].of, many: list.map((t) => t.at) });
    }
  }
  /** take the roof off a building, `f` of the way (0 to 1), or put it back; its lid rises off it and is gone */
  open(o: Opened | null, f = 1) {
    const u = this.shared;
    if (this.opened && this.opened.o !== o) {
      throwAway(this.opened.stands);
      for (const m of this.opened.lid) m.removeFromParent();
      for (const t of this.town) if (t.id === this.opened.id) t.mesh.visible = true;
      this.opened = null;
      u.uRoom.value.w = 0;
      this.recast();
    }
    if (o && !this.opened) {
      const stands = [standing(this.scene, geometry(o.solid), this.solidMat, 0)];
      if (o.glass) stands.push(standing(this.panes, geometry(o.glass), this.paneMat, 0));
      if (o.glows.length) stands.push(standing(this.lamps, glowGeometry(o.glows), this.glowMat, 0));
      const lid: THREE.Mesh[] = [];
      for (const t of this.town) if (t.id === o.id) {
        t.mesh.visible = false;
        if (t.many) continue;
        const m = t.scene === this.scene ? this.lidMat : t.scene === this.panes ? this.lidPane : null;
        if (!m) continue;
        const l = new THREE.Mesh(t.mesh.geometry, m);
        l.renderOrder = m === this.lidPane ? 1 : 0;
        this.lids.add(l);
        lid.push(l);
      }
      this.opened = { o, id: o.id, stands, lid };
      this.recast();
    }
    if (o) {
      u.uRoom.value.set(o.lamp.x, o.lamp.y, o.lamp.r, Math.min(1, f * 1.4));
      u.uRoomTop.value = o.cut + 0.04;
      const l = this.lidMat.uniforms;
      l.uCut.value = o.cut;
      l.uUp.value = f * f * (3 - 2 * f) * 7;
      l.uGone.value = Math.max(0, Math.min(1, (f - 0.15) / 0.85));
      this.lids.visible = f < 1;
    }
    this.restart();
  }
  /** its pictures are of this much ground, or go on past what is seen */
  within(f: { w: number; h: number; mid: Pt } | null) {
    this.shared.uEdge.value.set(f?.mid[0] ?? 0, f?.mid[1] ?? 0, f ? f.w / 2 : 0, f ? f.h / 2 / SLANT : 0);
  }
  /** the town as it stood at a moment */
  until(t: number) {
    for (const o of this.town) {
      if (o.many) (o.mesh as THREE.InstancedMesh).count = o.many.filter((at) => at <= t).length;
      else o.mesh.visible = o.at <= t && o.id !== this.opened?.id;
    }
    this.recast();
    this.restart();
  }
  /** who walks here, drawn with the town (the full-screen view); on the grid they are drawn over its still */
  walkers(at: ReadonlyArray<{ x: number; y: number; z?: number; a: number; step: number; still?: boolean; sit?: boolean }>) {
    const POSES = SPRITE.steps + 2;
    const MOST = SPRITE.ways * POSES;
    if (!this.people.length)
      for (let i = 0; i < POSES; i++) {
        const o = new THREE.InstancedMesh(geometry(i > SPRITE.steps ? figure(0, -1) : i === SPRITE.steps ? figure(0, 0) : figure(i / SPRITE.steps)), this.solidMat, 64);
        o.frustumCulled = false;
        o.count = 0;
        this.scene.add(o);
        this.people.push(o);
      }
    for (const o of this.people) o.count = 0;
    const m = new THREE.Object3D();
    for (const p of at.slice(0, MOST)) {
      const o = this.people[p.sit ? POSES - 1 : p.still ? SPRITE.steps : Math.floor((((p.step % 1) + 1) % 1) * SPRITE.steps)];
      if (o.count > 63) continue;
      m.position.set(p.x, p.z ?? 0, p.y);
      m.rotation.set(0, Math.PI / 2 - p.a, 0);
      m.scale.setScalar(1.06);
      m.updateMatrix();
      o.setMatrixAt(o.count++, m.matrix);
      o.instanceMatrix.needsUpdate = true;
    }
  }

  /** what drives here, drawn with the town */
  rolling(at: readonly Rolling[]) {
    if (!this.wheels.size)
      for (const kind of WHEELS) {
        const o = new THREE.InstancedMesh(geometry(wheels(kind)), this.solidMat, MOST_WHEELS);
        o.frustumCulled = false;
        this.scene.add(o);
        this.wheels.set(kind, o);
      }
    for (const o of this.wheels.values()) o.count = 0;
    const m = new THREE.Object3D();
    for (const c of at) {
      const o = this.wheels.get(c.kind)!;
      if (o.count >= MOST_WHEELS) continue;
      m.position.set(c.p[0], (c.z ?? 0) + (c.kind === "end" || c.kind === "middle" ? 0.12 : 0), c.p[1]);
      m.rotation.set(0, -c.a, 0);
      m.updateMatrix();
      o.setMatrixAt(o.count++, m.matrix);
      o.instanceMatrix.needsUpdate = true;
    }
  }

  /** the middle of what stands here, and how far it reaches from there */
  private at = { x: 0, y: 0, w: 1, h: 1 };
  private eye: Eye = { x: 0, y: 0, k: 1, ...GRID_EYE };
  view(e: Eye, w: number, h: number) {
    const c = this.renderer.domElement;
    // a canvas given a size is wiped, so only when it is another
    if (c.width !== w || c.height !== h) this.renderer.setSize(w, h, false);
    this.frame(e, w, h);
  }
  private frame(e: Eye, w: number, h: number) {
    if (w !== this.size.w || h !== this.size.h) {
      this.one?.dispose();
      for (const t of this.sums) t.dispose();
      this.sums = [];
      this.one = new THREE.WebGLRenderTarget(w, h, { ...FLOATS, samples: 4 });
      this.size = { w, h };
      this.room(1);
    }
    this.eye = e;
    this.aim(0, 0);
    this.restart();
  }
  private room(n: number) {
    while (this.sums.length < n) this.sums.push(new THREE.WebGLRenderTarget(this.size.w, this.size.h, { ...FLOATS, type: THREE.FloatType, depthBuffer: false }));
    this.on1 = 0;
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
    const { at } = this;
    const all = Math.hypot(at.w, at.h) / 2 + 8;
    const reach = whole ? all : Math.min(all, Math.hypot(half.x, half.y / Math.max(0.35, s)) + 24);
    const mid = reach === all ? new THREE.Vector3(at.x, 4, at.y) : new THREE.Vector3(Math.max(at.x - at.w / 2, Math.min(at.x + at.w / 2, this.eye.x)), 4, Math.max(at.y - at.h / 2, Math.min(at.y + at.h / 2, this.eye.y)));
    // it looks past all of it, however wide that is: what it can't see would be ground in shade
    const deep = Math.max(280, reach * 1.05);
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
      cam.position.copy(mid).addScaledVector(d, deep + 40);
      cam.up.set(Math.abs(d.y) > 0.98 ? 1 : 0, Math.abs(d.y) > 0.98 ? 0 : 1, 0);
      cam.lookAt(mid);
      cam.left = cam.bottom = -reach;
      cam.right = cam.top = reach;
      cam.near = 40;
      cam.far = 2 * deep + 60;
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
    // a third of a metre, whatever depth it looks through
    u.uOff.value = 0.35 / (2 * deep + 20);
  }

  /** one more pass added to the picture. `steady`: begun again in the lights kept for a view that is being turned; what is added after it goes on from there */
  pass(steady = false) {
    if (!this.one) return;
    if (steady) {
      this.n = 0;
      while (this.turning.length < this.soft) this.turning.push(this.newLight());
      for (const [i, l] of this.turning.slice(0, this.soft).entries()) {
        this.under16(l);
        if (!l.cast) {
          // no one's shade is left behind where they were
          const moving = [...this.people, ...this.wheels.values()];
          for (const o of moving) o.visible = false;
          this.light(i, true);
          for (const o of moving) o.visible = true;
          l.flat = this.shared.uFlat.value;
          l.texel = this.shared.uTexel.value;
          l.cast = true;
        }
        this.aim(0, 0);
        this.add();
        this.n++;
      }
      this.under16(this.still);
      this.seed = this.n;
      return;
    }
    if (this.n === 0) this.seed = 0;
    this.light(this.seed);
    const [a, b] = spread(this.seed + 1);
    this.aim(a - 0.5, b - 0.5);
    this.add();
    this.n++;
    this.seed++;
    this.aim(0, 0);
  }
  /**
   * one more pass added to each of several pictures of one size, all under one light worked out for the whole town: side
   * by side they have no seam. `pass` 0 begins them; `show(i)` puts one on the canvas
   */
  many(eyes: readonly Eye[], w: number, h: number, pass: number) {
    if (!pass) {
      this.view(eyes[0], w, h);
      this.room(eyes.length);
    }
    this.n = this.seed = pass;
    this.light(pass, true);
    const [a, b] = spread(pass + 1);
    eyes.forEach((e, i) => {
      this.eye = e;
      this.on1 = i;
      this.aim(a - 0.5, b - 0.5);
      this.add();
    });
    this.on1 = 0;
    this.n++;
  }
  /** what is in front of the camera, drawn once and added up */
  private add() {
    const r = this.renderer;
    r.setRenderTarget(this.one);
    r.clear();
    r.render(this.scene, this.camera);
    if (this.night) r.render(this.lamps, this.camera);
    r.render(this.panes, this.camera);
    if (this.opened && this.lids.visible) r.render(this.lids, this.camera);
    r.setRenderTarget(this.sums[this.on1]);
    if (this.n === 0) r.clear();
    this.quad.material = this.addMat;
    this.addMat.uniforms.uFrom.value = this.one!.texture;
    r.render(this.full, this.flatCam);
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
  /** its programs, made ready beside everything else: the first picture stops nothing on the screen */
  async warm(): Promise<void> {
    const r = this.renderer;
    if (!this.one) this.frame(this.eye, 64, 64);
    const [plain, both] = [new THREE.Scene(), new THREE.Scene()];
    const g = this.quad.geometry;
    plain.add(new THREE.Mesh(g, this.depthMat), new THREE.InstancedMesh(g, this.depthMat, 1));
    both.add(new THREE.Mesh(g, this.addMat));
    r.setRenderTarget(this.one);
    const all = [this.scene, this.panes, this.lamps, plain, both].map((s) => r.compileAsync(s, this.camera));
    r.setRenderTarget(null);
    this.quad.material = this.showMat;
    all.push(r.compileAsync(this.full, this.flatCam));
    await Promise.all(all);
  }
  /** the lid's programs, before a roof is first lifted */
  async warmLid(): Promise<void> {
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(this.quad.geometry, this.lidMat), new THREE.Mesh(this.quad.geometry, this.lidPane));
    this.renderer.setRenderTarget(this.one);
    const done = this.renderer.compileAsync(s, this.camera);
    this.renderer.setRenderTarget(null);
    await done;
  }
  /** put what has been added up on the canvas */
  show(i = 0) {
    this.on1 = i;
    this.put(null);
    this.on1 = 0;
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
    const sum = this.sums[this.on1];
    if (!sum || !this.n) return;
    const r = this.renderer;
    r.setRenderTarget(on);
    r.clear();
    this.quad.material = this.showMat;
    this.showMat.uniforms.uFrom.value = sum.texture;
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
    this.open(null);
    for (const l of this.kept.values()) throwAway(l);
    for (const o of [...this.people, ...this.wheels.values()]) {
      o.geometry.dispose();
      o.dispose();
    }
    this.ground.geometry.dispose();
    this.quad.geometry.dispose();
    for (const m of [this.lidMat, this.lidPane, this.solidMat, this.paneMat, this.depthMat, this.nearMat, this.glowMat, this.addMat, this.showMat]) m.dispose();
    for (const l of [this.still, ...this.turning]) {
      l.shadow.depthTexture?.dispose();
      l.shadow.dispose();
    }
    this.one?.dispose();
    for (const t of this.sums) t.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
