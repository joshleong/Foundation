/**
 * What a sculpted building is made of (forms.ts): sheets that curve and are cut by a line, walls that rise to whatever
 * roof is over them, glazing between thin bars. Metres: x east, y south, z up, in the building's own frame; every face
 * carries what the shader needs (studio.ts) and nothing here draws.
 */

export type P2 = [number, number];
export type P3 = [number, number, number];

/** what a face is made of; the numbers are the shader's */
export const MAT = { paper: 0, stone: 1, metal: 2, frame: 3, dark: 4, pave: 5, leaf: 6, bark: 7, person: 8, road: 9 } as const;
export type Mat = (typeof MAT)[keyof typeof MAT];

export const TAU = Math.PI * 2;
export const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** evenly spaced from a to b, no further apart than `step`, through every one of `also` */
export function stops(a: number, b: number, step: number, also: readonly number[] = []): number[] {
  const at = [a, ...also.filter((x) => x > a + 1e-3 && x < b - 1e-3).sort((x, y) => x - y), b];
  const out = [a];
  for (let i = 1; i < at.length; i++) {
    const n = Math.max(1, Math.ceil((at[i] - at[i - 1]) / step - 1e-6));
    for (let k = 1; k <= n; k++) out.push(lerp(at[i - 1], at[i], k / n));
  }
  return out;
}

/** numbers that grow as they are pushed: a town is a few hundred thousand corners */
class Column {
  a: Float32Array;
  n = 0;
  constructor(size = 3072) {
    this.a = new Float32Array(size);
  }
  room(k: number) {
    if (this.n + k <= this.a.length) return;
    const b = new Float32Array(Math.max(this.a.length * 2, this.n + k));
    b.set(this.a);
    this.a = b;
  }
  done() {
    return this.a.slice(0, this.n);
  }
}

export interface Skin {
  mat: Mat;
  /** a seam every so many metres of `u` */
  rib?: number;
  /** how light it is against its material's own */
  tone?: number;
}
export interface Corner {
  p: P3;
  n: P3;
  u: number;
  v: number;
  /** 1 where it is the ground itself: only its shade is drawn (studio.ts) */
  g?: number;
}

export interface Drawn {
  position: Float32Array;
  normal: Float32Array;
  /** u, v in metres along the face */
  along: Float32Array;
  /** material, seam step, how much it is the ground, tone */
  skin: Float32Array;
}

/** one lot of triangles, placed as it is filled */
export class Solid {
  /** nothing is made above this height (Site.cut) */
  cut = Infinity;
  private pos = new Column();
  private nor = new Column();
  private uv = new Column(2048);
  private sk = new Column(4096);
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private c = 1;
  private s = 0;

  /** what is added next stands here, turned (degrees clockwise, as cities.ts) */
  at(x: number, y: number, deg = 0, z = 0): this {
    const a = (deg * Math.PI) / 180;
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.c = Math.cos(a);
    this.s = Math.sin(a);
    return this;
  }
  /** where it stands now, and how it is turned: for a piece set down inside another (`turned`) */
  get frame() {
    return { x: this.ox, y: this.oy, z: this.oz, deg: (Math.atan2(this.s, this.c) * 180) / Math.PI };
  }
  get triangles() {
    return this.pos.n / 9;
  }
  tri(a: Corner, b: Corner, c: Corner, k: Skin) {
    this.pos.room(9);
    this.nor.room(9);
    this.uv.room(6);
    this.sk.room(12);
    for (const q of [a, b, c]) {
      const [x, y, z] = q.p;
      const [nx, ny, nz] = q.n;
      // to the scene's own axes: x east, y up, z south
      this.pos.a[this.pos.n++] = this.ox + x * this.c - y * this.s;
      this.pos.a[this.pos.n++] = this.oz + z;
      this.pos.a[this.pos.n++] = this.oy + x * this.s + y * this.c;
      this.nor.a[this.nor.n++] = nx * this.c - ny * this.s;
      this.nor.a[this.nor.n++] = nz;
      this.nor.a[this.nor.n++] = nx * this.s + ny * this.c;
      this.uv.a[this.uv.n++] = q.u;
      this.uv.a[this.uv.n++] = q.v;
      this.sk.a[this.sk.n++] = k.mat;
      this.sk.a[this.sk.n++] = k.rib ?? 0;
      this.sk.a[this.sk.n++] = q.g ?? 0;
      this.sk.a[this.sk.n++] = k.tone ?? 1;
    }
  }
  quad(a: Corner, b: Corner, c: Corner, d: Corner, k: Skin) {
    this.tri(a, b, c, k);
    this.tri(a, c, d, k);
  }
  /** four points in a plane, one normal */
  flat(a: P3, b: P3, c: P3, d: P3, n: P3, k: Skin) {
    const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    this.quad({ p: a, n, u: 0, v: 0 }, { p: b, n, u: w, v: 0 }, { p: c, n, u: w, v: h }, { p: d, n, u: 0, v: h }, k);
  }
  drawn(): Drawn {
    return { position: this.pos.done(), normal: this.nor.done(), along: this.uv.done(), skin: this.sk.done() };
  }
}

/** a building's two lots: what is solid, and its panes */
export interface Site {
  solid: Solid;
  glass: Solid;
  /** opened: nothing is made above this, and what it goes through is shown cut (rooms.ts) */
  cut?: number;
  /** opened: the floor that is looked at */
  level?: number;
}

/** make a piece in a frame of its own: at x, y of the building's, turned by so much */
export function turned(b: Site, x: number, y: number, deg: number, make: () => void) {
  const had = b.solid.frame;
  const a = (had.deg * Math.PI) / 180;
  const [px, py] = [had.x + x * Math.cos(a) - y * Math.sin(a), had.y + x * Math.sin(a) + y * Math.cos(a)];
  for (const m of [b.solid, b.glass]) m.at(px, py, had.deg + deg, had.z);
  make();
  for (const m of [b.solid, b.glass]) m.at(had.x, had.y, had.deg, had.z);
}

export const norm = (v: P3): P3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

export interface Sheet {
  xs: number[];
  ys: number[];
  top: (x: number, y: number) => number;
  /** its underside; absent and with no `thick`, it is only a surface */
  under?: (x: number, y: number) => number;
  thick?: number;
  /** above zero where there is sheet: its edges and its holes */
  inside?: (x: number, y: number) => number;
  skin: Skin;
  edge?: Skin;
  below?: Skin;
  /** which way its seams run: across x or across y */
  seams?: "x" | "y";
  ground?: (x: number, y: number, z: number) => number;
  /** the corner-to-corner of a cell runs the other way */
  flip?: (x: number, y: number) => boolean;
}

/** a surface over the plan, cut along `inside` = 0, with its thickness shown wherever it ends */
export function sheet(m: Solid, whole: Sheet) {
  const o = m.cut === Infinity ? whole : { ...whole, inside: (x: number, y: number) => Math.min(whole.inside?.(x, y) ?? 1, m.cut - whole.top(x, y)) };
  const { top } = o;
  const under = o.under ?? (o.thick ? (x: number, y: number) => top(x, y) - o.thick! : null);
  const inside = o.inside ?? (() => 1);
  const edge = o.edge ?? { ...o.skin, rib: 0 };
  const below = o.below ?? { ...o.skin, rib: 0 };
  const [x0, x1, y0, y1] = [o.xs[0], o.xs[o.xs.length - 1], o.ys[0], o.ys[o.ys.length - 1]];
  const E = 0.01;
  type V = { x: number; y: number; f: number };
  const up = (x: number, y: number, cx: number, cy: number, f: (x: number, y: number) => number, down: boolean): P3 => {
    // the slope a little way in from the corner, so a ridge stays sharp
    const px = lerp(x, cx, 0.06);
    const py = lerp(y, cy, 0.06);
    const sx = (f(px + E, py) - f(px - E, py)) / (2 * E);
    const sy = (f(px, py + E) - f(px, py - E)) / (2 * E);
    return norm(down ? [sx, sy, -1] : [-sx, -sy, 1]);
  };
  const cut = (a: V, b: V): V => {
    let [p, q] = [a, b];
    for (let i = 0; i < 9; i++) {
      const x = (p.x + q.x) / 2;
      const y = (p.y + q.y) / 2;
      const f = inside(x, y);
      if (f > 0 === a.f > 0) p = { x, y, f };
      else q = { x, y, f };
    }
    return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, f: 0 };
  };
  const slopeIn = (x: number, y: number, out: P2): P2 => {
    const gx = inside(x + E, y) - inside(x - E, y);
    const gy = inside(x, y + E) - inside(x, y - E);
    const l = Math.hypot(gx, gy);
    if (!l) return out;
    const n: P2 = [-gx / l, -gy / l];
    return n[0] * out[0] + n[1] * out[1] > 0.5 ? n : out;
  };
  const uv = (x: number, y: number): P2 => (o.seams === "y" ? [y, x] : [x, y]);
  const face = (t: [V, V, V]) => {
    if (t.every((v) => v.f <= 0)) return;
    let poly: V[] = t;
    if (t.some((v) => v.f <= 0)) {
      poly = [];
      for (let i = 0; i < 3; i++) {
        const a = t[i];
        const b = t[(i + 1) % 3];
        if (a.f > 0) poly.push(a);
        if (a.f > 0 !== b.f > 0) poly.push(cut(a, b));
      }
    }
    const cx = poly.reduce((s, v) => s + v.x, 0) / poly.length;
    const cy = poly.reduce((s, v) => s + v.y, 0) / poly.length;
    const at = (v: V, f: (x: number, y: number) => number, down: boolean): Corner => {
      const z = f(v.x, v.y);
      const [u, w] = uv(v.x, v.y);
      return { p: [v.x, v.y, z], n: up(v.x, v.y, cx, cy, f, down), u, v: w, g: o.ground?.(v.x, v.y, z) };
    };
    const above = poly.map((v) => at(v, top, false));
    for (let i = 2; i < above.length; i++) m.tri(above[0], above[i - 1], above[i], o.skin);
    if (!under) return;
    const low = poly.map((v) => at(v, under, true));
    for (let i = 2; i < low.length; i++) m.tri(low[0], low[i - 1], low[i], below);
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const same = (k: number, lim: number, of: "x" | "y") => Math.abs(a[of] - lim) < 1e-6 && Math.abs(b[of] - lim) < 1e-6 && k === k;
      const rim = same(0, x0, "x") || same(0, x1, "x") || same(0, y0, "y") || same(0, y1, "y");
      const cutHere = a.f === 0 && b.f === 0;
      if (!rim && !cutHere) return;
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      if (l < 1e-6 || top(a.x, a.y) - under(a.x, a.y) + top(b.x, b.y) - under(b.x, b.y) < 0.06) return;
      let n: P2 = [(b.y - a.y) / l, -(b.x - a.x) / l];
      if ((cx - a.x) * n[0] + (cy - a.y) * n[1] > 0) n = [-n[0], -n[1]];
      const na = cutHere ? slopeIn(a.x, a.y, n) : n;
      const nb = cutHere ? slopeIn(b.x, b.y, n) : n;
      const g = (v: V) => o.ground?.(v.x, v.y, top(v.x, v.y));
      const s = a.x + a.y;
      m.quad(
        { p: [a.x, a.y, top(a.x, a.y)], n: [na[0], na[1], 0], u: s, v: 0, g: g(a) },
        { p: [b.x, b.y, top(b.x, b.y)], n: [nb[0], nb[1], 0], u: s + l, v: 0, g: g(b) },
        { p: [b.x, b.y, under(b.x, b.y)], n: [nb[0], nb[1], 0], u: s + l, v: 0.3, g: g(b) },
        { p: [a.x, a.y, under(a.x, a.y)], n: [na[0], na[1], 0], u: s, v: 0.3, g: g(a) },
        edge,
      );
    });
  };
  const row = (y: number): V[] => o.xs.map((x) => ({ x, y, f: inside(x, y) }));
  let prev = row(o.ys[0]);
  for (let j = 1; j < o.ys.length; j++) {
    const next = row(o.ys[j]);
    for (let i = 1; i < o.xs.length; i++) {
      const [a, b, c, d] = [prev[i - 1], prev[i], next[i], next[i - 1]];
      if (o.flip?.((a.x + c.x) / 2, (a.y + c.y) / 2)) {
        face([a, b, d]);
        face([b, c, d]);
      } else {
        face([a, b, c]);
        face([a, c, d]);
      }
    }
    prev = next;
  }
}

export interface Surf {
  us: number[];
  vs: number[];
  at: (u: number, v: number) => P3;
  /** a point its outside looks away from */
  from: (u: number, v: number) => P3;
  thick?: number;
  skin: Skin;
  below?: Skin;
  /** metres of `u` and `v`, for seams and grain */
  measure?: (u: number, v: number) => P2;
  /** which of its ends show their thickness: the first and last of u, of v */
  ends?: { u?: boolean; v?: boolean };
  ground?: (p: P3) => number;
}
/** a surface by two numbers: what is swept round or along */
export function surf(m: Solid, o: Surf) {
  const { us, vs } = o;
  const eu = (us[us.length - 1] - us[0]) / 4000;
  const ev = (vs[vs.length - 1] - vs[0]) / 4000;
  const normal = (u: number, v: number, cu: number, cv: number): P3 => {
    const pu = lerp(u, cu, 0.06);
    const pv = lerp(v, cv, 0.06);
    const n = norm(cross(sub(o.at(pu + eu, pv), o.at(pu - eu, pv)), sub(o.at(pu, pv + ev), o.at(pu, pv - ev))));
    const p = o.at(pu, pv);
    const f = o.from(pu, pv);
    return (p[0] - f[0]) * n[0] + (p[1] - f[1]) * n[1] + (p[2] - f[2]) * n[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
  };
  const t = o.thick ?? 0;
  const back = (p: P3, n: P3): P3 => [p[0] - n[0] * t, p[1] - n[1] * t, p[2] - n[2] * t];
  for (let i = 1; i < us.length; i++)
    for (let j = 1; j < vs.length; j++) {
      const cu = (us[i] + us[i - 1]) / 2;
      const cv = (vs[j] + vs[j - 1]) / 2;
      const ring = ([[us[i - 1], vs[j - 1]], [us[i], vs[j - 1]], [us[i], vs[j]], [us[i - 1], vs[j]]] as P2[]).map(([u, v]): Corner => {
        const p = o.at(u, v);
        const [mu, mv] = o.measure?.(u, v) ?? [u, v];
        return { p, n: normal(u, v, cu, cv), u: mu, v: mv, g: o.ground?.(p) };
      });
      if (ring.some((q) => q.p[2] > m.cut - 0.2)) continue;
      m.quad(ring[0], ring[1], ring[2], ring[3], o.skin);
      if (!t) continue;
      const low = ring.map((q): Corner => ({ ...q, p: back(q.p, q.n), n: [-q.n[0], -q.n[1], -q.n[2]] }));
      m.quad(low[0], low[1], low[2], low[3], o.below ?? { ...o.skin, rib: 0 });
      const lip = (a: number, b: number, c: number) => {
        const mid = ring[c].p;
        const along = sub(ring[b].p, ring[a].p);
        let n = norm(cross(along, ring[a].n));
        const away = sub(ring[a].p, mid);
        if (n[0] * away[0] + n[1] * away[1] + n[2] * away[2] < 0) n = [-n[0], -n[1], -n[2]];
        m.flat(ring[a].p, ring[b].p, low[b].p, low[a].p, n, { ...o.skin, rib: 0 });
      };
      if (o.ends?.v) {
        if (j === 1) lip(0, 1, 2);
        if (j === vs.length - 1) lip(3, 2, 1);
      }
      if (o.ends?.u) {
        if (i === 1) lip(0, 3, 2);
        if (i === us.length - 1) lip(1, 2, 3);
      }
    }
}

/** a line on the plan by its length. Walked clockwise as it is seen from above, its outside is on the left */
export interface Path {
  len: number;
  at: (s: number) => P2;
  closed?: boolean;
  /** corners it must be cut at */
  corners?: number[];
}
export const straight = (a: P2, b: P2): Path => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { len, at: (s) => [lerp(a[0], b[0], s / len), lerp(a[1], b[1], s / len)] };
};
/** a line by an angle, measured once */
export function curve(at: (a: number) => P2, a0: number, a1: number, n = 220, closed = false): Path {
  const sum = [0];
  let had = at(a0);
  for (let i = 1; i <= n; i++) {
    const p = at(lerp(a0, a1, i / n));
    sum.push(sum[i - 1] + Math.hypot(p[0] - had[0], p[1] - had[1]));
    had = p;
  }
  const len = sum[n];
  return {
    len,
    closed,
    at: (s) => {
      let x = closed ? ((s % len) + len) % len : clamp(s, 0, len);
      if (closed && s >= len && s < len + 1e-6) x = len;
      let lo = 0;
      let hi = n;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (sum[mid] <= x) lo = mid;
        else hi = mid;
      }
      return at(lerp(a0, a1, (lo + (x - sum[lo]) / (sum[hi] - sum[lo] || 1)) / n));
    },
  };
}
/** the outside of a line at a length along it */
export function outward(path: Path, s: number): P2 {
  const e = 0.02;
  const a = path.at(path.closed ? s - e : Math.max(0, s - e));
  const b = path.at(path.closed ? s + e : Math.min(path.len, s + e));
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
}

export interface Opening {
  /** its middle along the wall, its width, its sill and its height */
  s: number;
  w: number;
  z: number;
  h: number;
  /** nothing in it: a gate */
  bare?: boolean;
}
export interface Wall {
  path: Path;
  top: (x: number, y: number, s: number) => number;
  base?: (x: number, y: number, s: number) => number;
  thick?: number;
  step?: number;
  open?: Opening[];
  skin: Skin;
  /** its inner face, where that is something else */
  inner?: Skin;
}
/** a wall that stands under whatever `top` says, with its openings cut through and their panes set back */
export function wall(b: Site, o: Wall) {
  const { path } = o;
  const m = b.solid;
  const t = o.thick ?? 0.35;
  const open = (o.open ?? []).filter((w) => path.closed || (w.s - w.w / 2 > 0.05 && w.s + w.w / 2 < path.len - 0.05));
  const at = stops(0, path.len, o.step ?? 1.2, [...open.flatMap((w) => [w.s - w.w / 2, w.s + w.w / 2]), ...(path.corners ?? [])]);
  const inner = o.inner ?? o.skin;
  const base = o.base ?? (() => 0);
  for (let i = 1; i < at.length; i++) {
    const [s0, s1] = [at[i - 1], at[i]];
    const [a, c] = [path.at(s0), path.at(s1)];
    const [na, nc] = [outward(path, lerp(s0, s1, 0.02)), outward(path, lerp(s0, s1, 0.98))];
    const [ia, ic]: P2[] = [[a[0] - na[0] * t, a[1] - na[1] * t], [c[0] - nc[0] * t, c[1] - nc[1] * t]];
    const [za, zc] = [top0(b, o, a, s0), top0(b, o, c, s1)];
    const [ba, bc] = [base(a[0], a[1], s0), base(c[0], c[1], s1)];
    if (za <= ba + 0.02 && zc <= bc + 0.02) continue;
    // its inner face stops under the roof too, where the roof falls away inwards
    const [ya, yc] = [Math.min(za, top0(b, o, ia, s0)), Math.min(zc, top0(b, o, ic, s1))];
    const strip = (z0a: number, z0c: number, z1a: number, z1c: number, head = false) => {
      if (z1a - z0a < 0.005 && z1c - z0c < 0.005) return;
      const side = (p: P2, q: P2, np: P2, nq: P2, k: Skin, w: number, z1a: number, z1c: number) =>
        m.quad(
          { p: [p[0], p[1], z0a], n: [np[0] * w, np[1] * w, 0], u: s0, v: z0a },
          { p: [q[0], q[1], z0c], n: [nq[0] * w, nq[1] * w, 0], u: s1, v: z0c },
          { p: [q[0], q[1], z1c], n: [nq[0] * w, nq[1] * w, 0], u: s1, v: z1c },
          { p: [p[0], p[1], z1a], n: [np[0] * w, np[1] * w, 0], u: s0, v: z1a },
          k,
        );
      side(a, c, na, nc, o.skin, 1, z1a, z1c);
      side(ia, ic, na, nc, inner, -1, head ? ya : z1a, head ? yc : z1c);
    };
    const mid = (s0 + s1) / 2;
    const here = open.filter((w) => Math.abs(mid - w.s) < w.w / 2 && w.z < Math.max(za, zc) - 0.1).sort((x, y) => x.z - y.z);
    let [la, lc] = [ba, bc];
    for (const w of here) {
      const [w0, w1] = [Math.max(w.z, Math.min(la, lc)), Math.min(w.z + w.h, Math.min(za, zc) - 0.12)];
      if (w1 <= w0) continue;
      strip(la, lc, w0, w0);
      la = lc = w1;
      const cheek: Skin = { ...o.skin, rib: 0 };
      if (w0 > 0.05) m.flat([a[0], a[1], w0], [c[0], c[1], w0], [ic[0], ic[1], w0], [ia[0], ia[1], w0], [0, 0, 1], cheek);
      m.flat([a[0], a[1], w1], [c[0], c[1], w1], [ic[0], ic[1], w1], [ia[0], ia[1], w1], [0, 0, -1], cheek);
      const dir: P2 = [-na[1], na[0]];
      if (Math.abs(s0 - (w.s - w.w / 2)) < 1e-3) m.flat([a[0], a[1], w0], [ia[0], ia[1], w0], [ia[0], ia[1], w1], [a[0], a[1], w1], [dir[0], dir[1], 0], cheek);
      if (Math.abs(s1 - (w.s + w.w / 2)) < 1e-3) m.flat([c[0], c[1], w0], [ic[0], ic[1], w0], [ic[0], ic[1], w1], [c[0], c[1], w1], [-dir[0], -dir[1], 0], cheek);
      if (w.bare) continue;
      const back = Math.min(0.24, t * 0.6);
      const [ga, gc]: P2[] = [[a[0] - na[0] * back, a[1] - na[1] * back], [c[0] - nc[0] * back, c[1] - nc[1] * back]];
      b.glass.quad({ p: [ga[0], ga[1], w0], n: [na[0], na[1], 0], u: s0, v: 0 }, { p: [gc[0], gc[1], w0], n: [nc[0], nc[1], 0], u: s1, v: 0 }, { p: [gc[0], gc[1], w1], n: [nc[0], nc[1], 0], u: s1, v: 1 }, { p: [ga[0], ga[1], w1], n: [na[0], na[1], 0], u: s0, v: 1 }, { mat: MAT.dark });
    }
    strip(la, lc, za, zc, true);
    m.flat([a[0], a[1], za], [c[0], c[1], zc], [ic[0], ic[1], yc], [ia[0], ia[1], ya], [0, 0, 1], { ...o.skin, rib: 0 });
    if (!path.closed && i === 1) m.flat([a[0], a[1], ba], [ia[0], ia[1], ba], [ia[0], ia[1], za], [a[0], a[1], za], [na[1], -na[0], 0], o.skin);
    if (!path.closed && i === at.length - 1) m.flat([c[0], c[1], bc], [ic[0], ic[1], bc], [ic[0], ic[1], zc], [c[0], c[1], zc], [-nc[1], nc[0], 0], o.skin);
  }
}
const top0 = (b: Site, o: Wall, p: P2, s: number) => Math.min(o.top(p[0], p[1], s), b.cut ?? Infinity);

/** the same opening again and again along a wall, `every` metres, none within `clear` of the places named */
export function windows(len: number, every: number, w: number, z: number, h: number, o: { clear?: Array<[number, number]>; edge?: number } = {}): Opening[] {
  const edge = o.edge ?? 1.2;
  const n = Math.floor((len - 2 * edge - w) / every) + 1;
  if (n < 1) return [];
  const off = (len - (n - 1) * every) / 2;
  return Array.from({ length: n }, (_, i) => ({ s: off + i * every, w, z, h })).filter((x) => !o.clear?.some(([s, r]) => Math.abs(x.s - s) < r + w / 2));
}

/** a round bar from one point to another */
export function rod(m: Solid, a: P3, b: P3, r: number, skin: Skin, sides = 8, r2 = r) {
  if (Math.max(a[2], b[2]) > m.cut) {
    const [lo, hi] = a[2] < b[2] ? [a, b] : [b, a];
    if (lo[2] >= m.cut - 0.05) return;
    const f = (m.cut - lo[2]) / (hi[2] - lo[2]);
    [a, b] = [lo, [lerp(lo[0], hi[0], f), lerp(lo[1], hi[1], f), m.cut]];
  }
  const d = norm(sub(b, a));
  const side = norm(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
  const other = cross(d, side);
  const l = Math.hypot(...sub(b, a));
  const ring = (p: P3, rad: number, v: number) =>
    Array.from({ length: sides + 1 }, (_, i): Corner => {
      const t = (i / sides) * TAU;
      const n: P3 = [side[0] * Math.cos(t) + other[0] * Math.sin(t), side[1] * Math.cos(t) + other[1] * Math.sin(t), side[2] * Math.cos(t) + other[2] * Math.sin(t)];
      return { p: [p[0] + n[0] * rad, p[1] + n[1] * rad, p[2] + n[2] * rad], n, u: t * rad, v };
    });
  const [lo, hi] = [ring(a, r, 0), ring(b, r2, l)];
  for (let i = 0; i < sides; i++) m.quad(lo[i], lo[i + 1], hi[i + 1], hi[i], skin);
}

/** a block, its middle at x, y, standing on z */
export function block(m: Solid, x: number, y: number, z: number, w: number, d: number, h: number, skin: Skin) {
  if (z > m.cut - 0.1) return;
  const [x0, x1, y0, y1, z1] = [x - w / 2, x + w / 2, y - d / 2, y + d / 2, Math.min(m.cut, z + h)];
  m.flat([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], skin);
  m.flat([x0, y1, z], [x1, y1, z], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], skin);
  m.flat([x0, y0, z], [x1, y0, z], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], skin);
  m.flat([x1, y0, z], [x1, y1, z], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], skin);
  m.flat([x0, y0, z], [x0, y1, z], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0], skin);
}

const FRAME: Skin = { mat: MAT.frame };
/** glass from the ground to whatever is over it, between thin upright bars */
export function glaze(b: Site, path: Path, over: (x: number, y: number) => number, o: { every?: number; base?: number; bar?: number; step?: number; mid?: number } = {}) {
  const top = (x: number, y: number) => Math.min(over(x, y), b.cut ?? Infinity);
  const every = o.every ?? 1.5;
  const base = o.base ?? 0;
  const bar = o.bar ?? 0.05;
  const n = Math.max(1, Math.round(path.len / every));
  const bars = Array.from({ length: n + (path.closed ? 0 : 1) }, (_, i) => (i * path.len) / n);
  const at = stops(0, path.len, o.step ?? 1, [...bars, ...(path.corners ?? [])]);
  for (let i = 1; i < at.length; i++) {
    const [a, c] = [path.at(at[i - 1]), path.at(at[i])];
    const [za, zc] = [top(a[0], a[1]), top(c[0], c[1])];
    if (za < base + 0.12 || zc < base + 0.12) continue;
    const [na, nc] = [outward(path, lerp(at[i - 1], at[i], 0.02)), outward(path, lerp(at[i - 1], at[i], 0.98))];
    b.glass.quad(
      { p: [a[0], a[1], base], n: [na[0], na[1], 0], u: at[i - 1], v: 0 },
      { p: [c[0], c[1], base], n: [nc[0], nc[1], 0], u: at[i], v: 0 },
      { p: [c[0], c[1], zc], n: [nc[0], nc[1], 0], u: at[i], v: 1 },
      { p: [a[0], a[1], za], n: [na[0], na[1], 0], u: at[i - 1], v: 1 },
      { mat: MAT.dark },
    );
    for (const z of [base + bar, ...(o.mid ? [o.mid] : [])]) if (z < Math.min(za, zc) - 0.2) rod(b.solid, [a[0], a[1], z], [c[0], c[1], z], bar, FRAME, 4);
    rod(b.solid, [a[0], a[1], za - bar], [c[0], c[1], zc - bar], bar, FRAME, 4);
  }
  for (const s of bars) {
    const [x, y] = path.at(s);
    const z = top(x, y);
    if (z > base + 0.12) rod(b.solid, [x, y, base], [x, y, z], bar, FRAME, 4);
  }
}

/** a flat piece at a height, its edge a line */
export function slab(m: Solid, path: Path, mid: P2, z: number, thick: number, skin: Skin, step = 0.8, g = 0) {
  if (z > m.cut - 0.2) return;
  const at = stops(0, path.len, step, path.corners ?? []);
  for (let i = 1; i < at.length; i++) {
    const [a, c] = [path.at(at[i - 1]), path.at(at[i])];
    const top = (p: P2): Corner => ({ p: [p[0], p[1], z], n: [0, 0, 1], u: p[0], v: p[1], g });
    m.tri(top(mid), top(a), top(c), skin);
    if (!thick) continue;
    const n = outward(path, (at[i - 1] + at[i]) / 2);
    m.flat([a[0], a[1], z - thick], [c[0], c[1], z - thick], [c[0], c[1], z], [a[0], a[1], z], [n[0], n[1], 0], { ...skin, rib: 0 });
  }
}
