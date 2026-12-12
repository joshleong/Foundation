/**
 * The neuron view's sand garden (DESIGN.md, wires row 12s; 2026-12-11, Josh: "a background that has a living zen sand
 * flow … neurons that are added should change the flow of the background").
 *
 * One fragment shader on one canvas behind the stage: one large raked shape (arcs swept round a centre far off the deep
 * corner, turning into a long S-wave toward the light one), noisy as sand, drifting slowly. Every wired node bends the
 * whole flow round itself, broadly and softly (2026-12-11, Josh: "don't have things ripple around the cards, have the
 * very flowing sand shape moving around it"); a node that only could be bends nothing until it is pointed at. A node
 * eases in when it arrives and out when it goes, so adding or pulling out a neuron reshapes the garden.
 *
 * Colours are the `--sand-*` tokens, read again whenever the look changes (onLook). No WebGL: the canvas stays empty
 * and the stage's own `--sand-ground` shows.
 */

import { onLook } from "@foundation/ui";

export interface Stone {
  id: string;
  /** its centre and half-size, in the canvas's own css px */
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** how much it bends the flow round itself: 1 wired, 0 only could be, between while a could-be node is pointed at
   *  (a glimpse of the garden it would make) */
  part: number;
  /** how smooth the sand is left under it (1 for a node whose words stand on the sand, 0 for the column) */
  clear?: number;
}

/** the most stones the shader reads; past this the farthest go unparted */
export const MAX_STONES = 40;
const GROW_MS = 900;

const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform int uCount;
uniform vec4 uStone[${MAX_STONES}];   // x, y, rx, ry (css px)
uniform vec2 uKind[${MAX_STONES}];    // how much it bends the flow, how smooth the sand is left under it
uniform vec3 uGround;
uniform vec3 uDeep;
uniform vec3 uRidge;
uniform float uNight;
out vec4 outColor;

const float SPACING = 24.0;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

void main() {
  vec2 p = gl_FragCoord.xy / uDpr;
  p.y = uRes.y - p.y;
  float span = max(uRes.x, uRes.y);

  // every card bends the whole flow round itself: the sand near it is pushed out, broadly and softly, never ringed
  vec2 w = p;
  float smooth_ = 0.0;
  for (int i = 0; i < ${MAX_STONES}; i++) {
    if (i >= uCount) break;
    vec4 s = uStone[i];
    vec2 d = p - s.xy;
    // a bounded push (at most ~30 px, about R from it): the ridges swell round the node and never fold or bunch
    float R = length(s.zw) + 90.0;
    vec2 q = d / R;
    w += uKind[i].x * 70.0 * q * exp(-dot(q, q));
    // where a node stands the sand is left smooth and light, so its words read straight on it (no tile behind them)
    vec2 b = abs(d) - s.zw;
    float box = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0);
    smooth_ = max(smooth_, uKind[i].y * (1.0 - smoothstep(-40.0, 70.0, box)));
  }

  // one large shape, as raked sand: arcs round a centre far off the deep corner, their radius swelling and easing with
  // the angle so they turn into long S-waves toward the light corner. One field, so the spacing never bunches; it
  // drifts slowly
  float t = uTime;
  vec2 uv = p / uRes;
  vec2 c = vec2(-0.45 * uRes.x + 30.0 * sin(t * 0.05), 1.4 * uRes.y + 24.0 * cos(t * 0.04));
  vec2 rel = w - c;
  float r = length(rel);
  float th = atan(rel.y, rel.x);
  float psi = r
    + span * 0.04 * sin(th * 4.0 + r / span * 2.2 + t * 0.05)
    + span * 0.012 * sin(th * 7.0 - r / span * 3.1 - t * 0.035);

  // the ridges: a pale band a little under half the spacing, its edges eaten by the grain
  float grain = hash(p);
  float v = psi / SPACING;
  float tri = abs(fract(v) - 0.5) * 2.0;
  float aa = fwidth(v) * 1.5;
  float lines = 1.0 - smoothstep(0.42 - aa, 0.42 + aa, tri + (grain - 0.5) * 0.55);

  // the ground: light top right, deep bottom left
  float deep = smoothstep(0.1, 1.05, (1.0 - uv.x) * 0.6 + uv.y * 0.7 + (noise(uv * 2.0 - t * 0.008) - 0.5) * 0.3);
  deep *= 1.0 - smooth_ * 0.7;
  vec3 ground = mix(uGround, uDeep, deep);
  float show = mix(0.32, 0.82, deep) * mix(1.0, 0.5, uNight) * (1.0 - smooth_ * 0.75);
  vec3 col = mix(ground, uRidge, lines * show);
  // the sand's own noise: speckle everywhere, brightest in the deep
  float speck = hash(p * 1.37 + 7.1);
  col += (speck - 0.5) * mix(0.05, 0.16, deep) * mix(1.0, 0.6, uNight) * (1.0 - smooth_ * 0.5);
  outColor = vec4(col, 1.0);
}`;

/** a token's colour as 0–1 rgb, resolved by the browser (color-mix included) */
function readColour(probe: HTMLElement, token: string): [number, number, number] {
  probe.style.color = `var(${token})`;
  const c = getComputedStyle(probe).color;
  const nums = (c.match(/-?[\d.]+/g) ?? []).map(Number);
  if (c.startsWith("color(")) return [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0];
  return [(nums[0] ?? 0) / 255, (nums[1] ?? 0) / 255, (nums[2] ?? 0) / 255];
}

interface Held extends Stone {
  born: number;
  /** when it went (it shrinks away), or 0 */
  gone: number;
  /** how much it parts the flow now, easing toward `part` */
  now: number;
}

const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

export class Sand {
  private gl: WebGL2RenderingContext | null;
  private prog: WebGLProgram | null = null;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private stones = new Map<string, Held>();
  private colours = { ground: [0, 0, 0], deep: [0, 0, 0], ridge: [1, 1, 1], night: 0 };
  private raf = 0;
  private last = 0;
  private dirty = true;
  private start = performance.now();
  private still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  private offLook: () => void;
  private ro: ResizeObserver | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private visible = true;
  private io: IntersectionObserver | null = null;

  /** a hidden element the tokens are resolved on (inside the view, so a themed surface resolves them as it draws) */
  private probe: HTMLElement;

  constructor(private canvas: HTMLCanvasElement) {
    this.probe = document.createElement("span");
    this.probe.hidden = true;
    (canvas.parentElement ?? document.body).appendChild(this.probe);
    this.gl = canvas.getContext("webgl2", { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: "low-power" });
    if (this.gl) this.build(this.gl);
    this.readLook();
    this.offLook = onLook(() => this.readLook());
    if (typeof ResizeObserver !== "undefined") {
      this.ro = new ResizeObserver(() => this.fit());
      this.ro.observe(canvas);
    }
    if (typeof IntersectionObserver !== "undefined") {
      this.io = new IntersectionObserver(([e]) => {
        this.visible = e?.isIntersecting ?? true;
        if (this.visible) this.kick();
      });
      this.io.observe(canvas);
    }
    this.fit();
  }

  private build(gl: WebGL2RenderingContext) {
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn("sand shader:", gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const v = sh(gl.VERTEX_SHADER, VERT);
    const f = sh(gl.FRAGMENT_SHADER, FRAG);
    if (!v || !f) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, v);
    gl.attachShader(prog, f);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn("sand program:", gl.getProgramInfoLog(prog));
      return;
    }
    this.prog = prog;
    for (const n of ["uRes", "uDpr", "uTime", "uCount", "uStone", "uKind", "uGround", "uDeep", "uRidge", "uNight"]) this.u[n] = gl.getUniformLocation(prog, n);
  }

  private readLook() {
    const night = document.documentElement.classList.contains("is-night") ? 1 : 0;
    this.colours = {
      ground: readColour(this.probe, "--sand-ground"),
      deep: readColour(this.probe, "--sand-deep"),
      ridge: readColour(this.probe, "--sand-ridge"),
      night,
    };
    this.kick();
  }

  private fit() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.kick();
  }

  /** where the stones are now (the view calls this from its own frame: a drag moves a stone with its node) */
  setStones(list: Stone[]) {
    const now = performance.now();
    const seen = new Set<string>();
    for (const s of list) {
      seen.add(s.id);
      const was = this.stones.get(s.id);
      if (was) Object.assign(was, s, { gone: 0, born: was.gone ? now - GROW_MS * 0.3 : was.born });
      else this.stones.set(s.id, { ...s, born: now, gone: 0, now: s.part });
    }
    for (const s of this.stones.values()) if (!seen.has(s.id) && !s.gone) s.gone = now;
    this.kick();
  }

  private kick() {
    this.dirty = true;
    if (!this.raf && this.visible) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    this.raf = 0;
    const growing = this.render(now);
    // alive: it drifts on; still (reduced motion): only while a stone grows or goes
    if (this.visible && (!this.still || growing || this.dirty)) this.raf = requestAnimationFrame(this.frame);
  };

  /** one frame; true while any stone is still growing in or going */
  private render(now: number): boolean {
    this.dirty = false;
    const gl = this.gl;
    if (!gl || !this.prog) return false;
    let moving = false;
    const dt = this.last ? Math.min(64, now - this.last) : 16;
    this.last = now;
    const live: Array<{ s: Held; g: number }> = [];
    for (const s of this.stones.values()) {
      const g = s.gone ? 1 - ease((now - s.gone) / (GROW_MS * 0.6)) : ease((now - s.born) / GROW_MS);
      if (s.gone && g <= 0) {
        this.stones.delete(s.id);
        continue;
      }
      if (g < 1) moving = true;
      // made or unmade, pointed at or let go: the flow parts or closes over about half a second
      const gap = s.part - s.now;
      if (Math.abs(gap) > 0.002) {
        s.now += gap * (1 - Math.exp(-dt / 160));
        moving = true;
      } else s.now = s.part;
      live.push({ s, g });
    }
    live.sort((a, b) => b.s.rx * b.s.ry - a.s.rx * a.s.ry);
    const n = Math.min(MAX_STONES, live.length);
    const st = new Float32Array(MAX_STONES * 4);
    const kd = new Float32Array(MAX_STONES * 2);
    for (let i = 0; i < n; i++) {
      const { s, g } = live[i];
      st.set([s.x, s.y, s.rx * (0.55 + 0.45 * g), s.ry * (0.55 + 0.45 * g)], i * 4);
      kd.set([s.now * g, (s.clear ?? 1) * g], i * 2);
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.prog);
    gl.uniform2f(this.u.uRes, this.w, this.h);
    gl.uniform1f(this.u.uDpr, this.dpr);
    gl.uniform1f(this.u.uTime, this.still ? 0 : (now - this.start) / 1000);
    gl.uniform1i(this.u.uCount, n);
    gl.uniform4fv(this.u.uStone, st);
    gl.uniform2fv(this.u.uKind, kd);
    gl.uniform3fv(this.u.uGround, this.colours.ground);
    gl.uniform3fv(this.u.uDeep, this.colours.deep);
    gl.uniform3fv(this.u.uRidge, this.colours.ridge);
    gl.uniform1f(this.u.uNight, this.colours.night);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return moving;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.offLook();
    this.ro?.disconnect();
    this.io?.disconnect();
    this.probe.remove();
  }
}
