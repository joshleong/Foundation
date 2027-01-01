/**
 * Walking a line: how long it is, and where along it a mark is and which way it faces, from the path's own words. The
 * browser's getPointAtLength does the same, but walks the whole path again on every call, and the neuron view's roads
 * drift: six calls a road each frame was more of the frame than drawing it. Null for a path it can't read (it reads
 * M, L, H, V, Q, C, Z and a round corner's A, absolute, which is all our lines are written in).
 */
export interface Walk {
  length: number;
  /** the point `l` px along, and the way the line runs there in degrees */
  at(l: number): { x: number; y: number; turn: number };
}

/** straight pieces a curve is walked in: under 0.1 % off its true length on our roads */
const PIECES = 20;

export function walkOf(d: string): Walk | null {
  const words = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g);
  if (!words) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  const ls: number[] = [];
  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  const to = (nx: number, ny: number) => {
    const step = Math.hypot(nx - x, ny - y);
    x = nx;
    y = ny;
    if (step === 0) return;
    xs.push(x);
    ys.push(y);
    ls.push(ls[ls.length - 1] + step);
  };
  const num = () => Number(words[i++]);
  while (i < words.length) {
    if (/[a-zA-Z]/.test(words[i])) cmd = words[i++];
    if (cmd === "M") {
      // a line is one piece: a second start would be a gap to jump
      if (xs.length) return null;
      x = sx = num();
      y = sy = num();
      xs.push(x);
      ys.push(y);
      ls.push(0);
      cmd = "L";
    } else if (!xs.length) return null;
    else if (cmd === "L") to(num(), num());
    else if (cmd === "H") to(num(), y);
    else if (cmd === "V") to(x, num());
    else if (cmd === "Z") {
      to(sx, sy);
      if (i < words.length) return null;
    } else if (cmd === "Q" || cmd === "C") {
      const [ax, ay] = [x, y];
      const p = Array.from({ length: cmd === "Q" ? 4 : 6 }, num);
      // a quadratic is the cubic with its one handle shared
      const [bx, by, cx, cy, ex, ey] = cmd === "C" ? p : [ax + (2 / 3) * (p[0] - ax), ay + (2 / 3) * (p[1] - ay), p[2] + (2 / 3) * (p[0] - p[2]), p[3] + (2 / 3) * (p[1] - p[3]), p[2], p[3]];
      for (let k = 1; k <= PIECES; k++) {
        const t = k / PIECES;
        const u = 1 - t;
        to(u * u * u * ax + 3 * u * u * t * bx + 3 * u * t * t * cx + t * t * t * ex, u * u * u * ay + 3 * u * u * t * by + 3 * u * t * t * cy + t * t * t * ey);
      }
    } else if (cmd === "A") {
      const [ax, ay] = [x, y];
      const [rx, ry, , large, sweep, ex, ey] = Array.from({ length: 7 }, num);
      if (rx !== ry || large !== 0) return null;
      const chord = Math.hypot(ex - ax, ey - ay);
      // too small a radius for its ends is drawn as the half circle between them
      const r = Math.max(rx, chord / 2);
      const side = sweep ? 1 : -1;
      const off = chord ? (side * Math.sqrt(Math.max(0, r * r - (chord * chord) / 4))) / chord : 0;
      const cx = (ax + ex) / 2 - (ey - ay) * off;
      const cy = (ay + ey) / 2 + (ex - ax) * off;
      const from = Math.atan2(ay - cy, ax - cx);
      const span = side * 2 * Math.asin(Math.min(1, chord / (2 * r || 1)));
      for (let k = 1; k < PIECES; k++) to(cx + r * Math.cos(from + (span * k) / PIECES), cy + r * Math.sin(from + (span * k) / PIECES));
      to(ex, ey);
    } else return null;
    if (!Number.isFinite(x + y)) return null;
  }
  const length = ls[ls.length - 1];
  return {
    length,
    at(l) {
      const want = Math.min(length, Math.max(0, l));
      let lo = 1;
      let hi = ls.length - 1;
      if (hi < 1) return { x: xs[0], y: ys[0], turn: 0 };
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (ls[mid] < want) lo = mid + 1;
        else hi = mid;
      }
      const f = (want - ls[lo - 1]) / (ls[lo] - ls[lo - 1]);
      const dx = xs[lo] - xs[lo - 1];
      const dy = ys[lo] - ys[lo - 1];
      return { x: xs[lo - 1] + dx * f, y: ys[lo - 1] + dy * f, turn: (Math.atan2(dy, dx) * 180) / Math.PI };
    },
  };
}
