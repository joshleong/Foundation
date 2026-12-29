/** An SVG path's own words (relative, short and arc commands included) as the absolute M L C Q Z a drawing keeps. */
const COUNT: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const NUMBER = /[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/y;
const FLAG = /[\s,]*([01])/y;
const r3 = (v: number) => String(Math.round(v * 1000) / 1000);

export function absolutePath(d: string): string {
  let out = "";
  let i = 0;
  let cmd = "";
  let [x, y, sx, sy] = [0, 0, 0, 0];
  /** the last curve's second handle, which a smooth one answers */
  let hc: [number, number] | null = null;
  let hq: [number, number] | null = null;
  let shut = false;
  const say = (c: string, v: number[]) => {
    // after a close, the next line starts where the shape did
    if (shut && c !== "M") out += `M${r3(sx)} ${r3(sy)}`;
    shut = false;
    out += c + v.map(r3).join(" ");
  };
  while (i < d.length) {
    const letter = /[\s,]*([a-zA-Z])/y;
    letter.lastIndex = i;
    const l = letter.exec(d);
    if (l) {
      cmd = l[1]!;
      i = letter.lastIndex;
    } else if (!/\S/.test(d.slice(i).replace(/,/g, ""))) break;
    else if (cmd === "M") cmd = "L";
    else if (cmd === "m") cmd = "l";
    const C = cmd.toUpperCase();
    const n = COUNT[C];
    // what comes after a word that isn't a path's is not drawn, as a browser does
    if (n === undefined || (C === "Z" && !l) || (!out && C !== "M")) return out;
    const v: number[] = [];
    for (let k = 0; k < n; k++) {
      const re = C === "A" && (k === 3 || k === 4) ? FLAG : NUMBER;
      re.lastIndex = i;
      const m = re.exec(d);
      if (!m) return out;
      v.push(Number(m[1]));
      i = re.lastIndex;
    }
    const rel = cmd !== C;
    const X = (a: number) => (rel ? a + x : a);
    const Y = (a: number) => (rel ? a + y : a);
    let [nc, nq]: [[number, number] | null, [number, number] | null] = [null, null];
    if (C === "Z") {
      if (!shut) out += "Z";
      [x, y, shut] = [sx, sy, true];
    } else if (C === "M") {
      [x, y] = [X(v[0]!), Y(v[1]!)];
      [sx, sy] = [x, y];
      say("M", [x, y]);
    } else if (C === "L" || C === "H" || C === "V") {
      [x, y] = C === "L" ? [X(v[0]!), Y(v[1]!)] : C === "H" ? [X(v[0]!), y] : [x, Y(v[0]!)];
      say("L", [x, y]);
    } else if (C === "C" || C === "S") {
      const a: [number, number] = C === "C" ? [X(v[0]!), Y(v[1]!)] : hc ? [2 * x - hc[0], 2 * y - hc[1]] : [x, y];
      const o = C === "C" ? 2 : 0;
      nc = [X(v[o]!), Y(v[o + 1]!)];
      const end: [number, number] = [X(v[o + 2]!), Y(v[o + 3]!)];
      say("C", [...a, ...nc, ...end]);
      [x, y] = end;
    } else if (C === "Q" || C === "T") {
      nq = C === "Q" ? [X(v[0]!), Y(v[1]!)] : hq ? [2 * x - hq[0], 2 * y - hq[1]] : [x, y];
      const o = C === "Q" ? 2 : 0;
      const end: [number, number] = [X(v[o]!), Y(v[o + 1]!)];
      say("Q", [...nq, ...end]);
      [x, y] = end;
    } else {
      const end: [number, number] = [X(v[5]!), Y(v[6]!)];
      for (const c of arcCurves(x, y, v[0]!, v[1]!, v[2]!, v[3]!, v[4]!, end[0], end[1])) say(c.length === 2 ? "L" : "C", c);
      [x, y] = end;
    }
    [hc, hq] = [nc, nq];
  }
  return out;
}

/** an arc as curves, each at most a quarter turn (SVG 1.1, F.6.5) */
function arcCurves(x1: number, y1: number, rx: number, ry: number, turn: number, large: number, sweep: number, x2: number, y2: number): number[][] {
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry) return [[x2, y2]];
  if (x1 === x2 && y1 === y2) return [];
  const phi = (turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const [dx, dy] = [(x1 - x2) / 2, (y1 - y2) / 2];
  const [px, py] = [cos * dx + sin * dy, -sin * dx + cos * dy];
  const big = (px * px) / (rx * rx) + (py * py) / (ry * ry);
  if (big > 1) {
    rx *= Math.sqrt(big);
    ry *= Math.sqrt(big);
  }
  const top = rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px;
  const co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top / (rx * rx * py * py + ry * ry * px * px)));
  const [cxp, cyp] = [(co * rx * py) / ry, (-co * ry * px) / rx];
  const [cx, cy] = [cos * cxp - sin * cyp + (x1 + x2) / 2, sin * cxp + cos * cyp + (y1 + y2) / 2];
  const a0 = Math.atan2((py - cyp) / ry, (px - cxp) / rx);
  let da = Math.atan2((-py - cyp) / ry, (-px - cxp) / rx) - a0;
  if (sweep && da < 0) da += 2 * Math.PI;
  if (!sweep && da > 0) da -= 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(da) / (Math.PI / 2) - 1e-6));
  const t = (4 / 3) * Math.tan(da / n / 4);
  const at = (u: number, v: number): [number, number] => [cx + rx * cos * u - ry * sin * v, cy + rx * sin * u + ry * cos * v];
  const out: number[][] = [];
  for (let k = 0; k < n; k++) {
    const [a, b] = [a0 + (da * k) / n, a0 + (da * (k + 1)) / n];
    out.push([...at(Math.cos(a) - t * Math.sin(a), Math.sin(a) + t * Math.cos(a)), ...at(Math.cos(b) + t * Math.sin(b), Math.sin(b) - t * Math.cos(b)), ...(k === n - 1 ? [x2, y2] : at(Math.cos(b), Math.sin(b)))]);
  }
  return out;
}
