/**
 * Reads a Figma file (.fig, .jam: File → Save local copy) as Foundation's own cards: frames, logos and loose shapes
 * become drawings (packages/protocol/src/vectors.ts), a lone picture a picture, a line of words a Text, a sticky a note
 * and a FigJam table a table. Nothing here writes or fetches; scripts/figma.mjs does the files.
 *
 * The file is a zip: `canvas.fig` holds a schema and one message (kiwi), `images/<sha1>` the pictures.
 */
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { inflateRawSync, zstdDecompressSync } from "node:zlib";
import kiwi from "kiwi-schema";

// ---------- the zip ----------

/** the entries of a zip read from disk one at a time (a file can be larger than memory) */
export function openZip(path) {
  const fd = openSync(path, "r");
  const size = fstatSync(fd).size;
  const read = (at, n) => {
    const b = Buffer.alloc(Math.max(0, Math.min(n, size - at)));
    for (let got = 0; got < b.length; ) {
      const k = readSync(fd, b, got, Math.min(b.length - got, 1 << 30), at + got);
      if (!k) throw new Error("the file ends early");
      got += k;
    }
    return b;
  };
  const tail = read(Math.max(0, size - 66_000), 66_000);
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error("not a Figma file: it is no zip archive");
  let [count, long, start] = [tail.readUInt16LE(end + 10), tail.readUInt32LE(end + 12), tail.readUInt32LE(end + 16)];
  if (count === 0xffff || start === 0xffffffff || long === 0xffffffff) {
    const loc = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 6, 7]));
    if (loc < 0) throw new Error("the zip's large index is missing");
    const e = read(Number(tail.readBigUInt64LE(loc + 8)), 56);
    [count, long, start] = [Number(e.readBigUInt64LE(32)), Number(e.readBigUInt64LE(40)), Number(e.readBigUInt64LE(48))];
  }
  const dir = read(start, long);
  const entries = new Map();
  for (let o = 0, i = 0; i < count && o + 46 <= dir.length; i++) {
    const [n, x, c] = [dir.readUInt16LE(o + 28), dir.readUInt16LE(o + 30), dir.readUInt16LE(o + 32)];
    const e = { method: dir.readUInt16LE(o + 10), packed: dir.readUInt32LE(o + 20), size: dir.readUInt32LE(o + 24), at: dir.readUInt32LE(o + 42) };
    const extra = dir.subarray(o + 46 + n, o + 46 + n + x);
    for (let k = 0; k + 4 <= extra.length; k += 4 + extra.readUInt16LE(k + 2)) {
      if (extra.readUInt16LE(k) !== 1) continue;
      let p = k + 4;
      for (const f of ["size", "packed", "at"]) if (e[f] === 0xffffffff) ((e[f] = Number(extra.readBigUInt64LE(p))), (p += 8));
    }
    entries.set(dir.toString("utf8", o + 46, o + 46 + n), e);
    o += 46 + n + x + c;
  }
  return {
    entries,
    bytes(name) {
      const e = entries.get(name);
      if (!e) return null;
      const h = read(e.at, 30);
      const b = read(e.at + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), e.packed);
      return e.method === 8 ? inflateRawSync(b) : b;
    },
    close: () => closeSync(fd),
  };
}

const unpack = (c) => (c.readUInt32LE(0) === 0xfd2fb528 ? zstdDecompressSync(c) : inflateRawSync(c));
/** canvas.fig's message: `nodeChanges` and `blobs` */
export function readCanvas(b) {
  if (!/^fig-(kiwi|jam\.)/.test(b.toString("latin1", 0, 8))) throw new Error("not a Figma canvas");
  const chunks = [];
  for (let o = 12; o + 4 <= b.length && chunks.length < 2; ) {
    const n = b.readUInt32LE(o);
    chunks.push(b.subarray(o + 4, o + 4 + n));
    o += 4 + n;
  }
  return kiwi.compileSchema(kiwi.decodeBinarySchema(unpack(chunks[0]))).decodeMessage(unpack(chunks[1]));
}

// ---------- small sums ----------

const key = (g) => (g ? `${g.sessionID}:${g.localID}` : "");
const pathKey = (p) => (p?.guids ?? []).map(key).join("/");
const matrix = (t) => (t ? [t.m00, t.m10, t.m01, t.m11, t.m02, t.m12] : [1, 0, 0, 1, 0, 0]);
const times = (p, q) => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
const inverse = (m) => {
  const d = m[0] * m[3] - m[1] * m[2];
  return Math.abs(d) < 1e-12 ? [1, 0, 0, 1, 0, 0] : [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
};
const r = (v, p = 100) => Math.round(v * p) / p || 0;
const upright = (m) => Math.abs(m[0] - 1) < 1e-6 && Math.abs(m[1]) < 1e-6 && Math.abs(m[2]) < 1e-6 && Math.abs(m[3] - 1) < 1e-6;
const hex = (c) => `#${[c.r, c.g, c.b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("")}`;
const share = (a) => (a === undefined || a >= 0.999 ? undefined : r(a, 1000));
const put = (o) => {
  for (const k of Object.keys(o)) if (o[k] === undefined || (Array.isArray(o[k]) && !o[k].length)) delete o[k];
  return o;
};
export function boxIn(m, w, h) {
  const xs = [0, m[0] * w, m[2] * h, m[0] * w + m[2] * h];
  const ys = [0, m[1] * w, m[3] * h, m[1] * w + m[3] * h];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return { x: m[4] + x0, y: m[5] + y0, w: x1 - x0, h: y1 - y0 };
}
const union = (list) => {
  const x = Math.min(...list.map((b) => b.x));
  const y = Math.min(...list.map((b) => b.y));
  return { x, y, w: Math.max(...list.map((b) => b.x + b.w)) - x, h: Math.max(...list.map((b) => b.y + b.h)) - y };
};
const WEIGHTS = [[/thin|hairline/, 100], [/extra ?light|ultra ?light/, 200], [/light/, 300], [/medium/, 500], [/semi ?bold|demi/, 600], [/extra ?bold|ultra ?bold/, 800], [/black|heavy/, 900], [/bold/, 700]];
const weightOf = (style = "") => WEIGHTS.find(([re]) => re.test(style.toLowerCase()))?.[1];
const italicOf = (style = "") => (/italic|oblique/i.test(style) ? true : undefined);

/** an outline's own words, moved through a matrix */
export function movePath(d, m, p = 100) {
  const out = [];
  let x = null;
  for (const t of d.match(/[MLCQZ]|-?[\d.]+(?:e-?\d+)?/g) ?? []) {
    if (/[A-Z]/.test(t)) out.push(t);
    else if (x === null) x = Number(t);
    else {
      const y = Number(t);
      out.push(`${r(m[0] * x + m[2] * y + m[4], p)} ${r(m[1] * x + m[3] * y + m[5], p)}`);
      x = null;
    }
  }
  return out.join(" ").replace(/([MLCQZ]) /g, "$1").replace(/ ([MLCQZ])/g, "$1");
}

/** a file's shapes, ready to be laid: `page.items` are what stands on each page, in order, in the page's own space */
export function readFigma(message, opts = {}) {
  const left = {};
  const count = (what, n = 1) => n && (left[what] = (left[what] ?? 0) + n);
  const pictures = new Set();
  const nodes = new Map(message.nodeChanges.filter((n) => n.phase !== "REMOVED").map((n) => [key(n.guid), n]));
  const kids = new Map();
  for (const n of nodes.values()) {
    const up = key(n.parentIndex?.guid);
    if (up) (kids.get(up) ?? kids.set(up, []).get(up)).push(n);
  }
  for (const list of kids.values()) list.sort((a, b) => (a.parentIndex.position < b.parentIndex.position ? -1 : a.parentIndex.position > b.parentIndex.position ? 1 : 0));
  const kidsOf = (n) => n.$kids ?? kids.get(key(n.guid)) ?? [];
  const blob = (i) => (i === undefined ? undefined : message.blobs?.[i]?.bytes);

  // ---------- outlines ----------

  const outlines = new Map();
  /** a fill's or a stroke's outline as SVG path words */
  function geometry(list) {
    let d = "";
    let evenodd = false;
    for (const g of list ?? []) {
      if (g.windingRule === "ODD" || g.windingRule === "EVENODD") evenodd = true;
      let part = outlines.get(g.commandsBlob);
      if (part === undefined) {
        const b = blob(g.commandsBlob);
        const v = b && new DataView(b.buffer, b.byteOffset, b.byteLength);
        part = "";
        const at = (o) => r(v.getFloat32(o, true));
        const pairs = { 1: ["M", 1], 2: ["L", 1], 3: ["Q", 2], 4: ["C", 3] };
        for (let o = 0; v && o < b.length; ) {
          const c = b[o++];
          if (c === 0) part += "Z";
          else if (pairs[c] && o + pairs[c][1] * 8 <= b.length) {
            const [word, n] = pairs[c];
            part += word + Array.from({ length: n * 2 }, (_, i) => at(o + i * 4)).join(" ");
            o += n * 8;
          } else break;
        }
        // a last "back to the start" with nothing drawn from it
        part = part.replace(/M[-\d. ]+$/, "");
        outlines.set(g.commandsBlob, part);
      }
      d += part;
    }
    return { d, evenodd };
  }
  /** a pen path's centre line, from its points and the lines between them; `open` when some of it encloses nothing */
  function centreLine(n) {
    const b = blob(n.vectorData?.vectorNetworkBlob);
    if (!b || b.length < 12) return null;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const [nv, ns] = [v.getUint32(0, true), v.getUint32(4, true)];
    if (12 + nv * 12 + ns * 28 > b.length) return null;
    const from = n.vectorData.normalizedSize ?? n.size;
    const [kx, ky] = [from?.x ? n.size.x / from.x : 1, from?.y ? n.size.y / from.y : 1];
    const point = (i) => [v.getFloat32(12 + i * 12 + 4, true) * kx, v.getFloat32(12 + i * 12 + 8, true) * ky];
    const seg = Array.from({ length: ns }, (_, i) => {
      const o = 12 + nv * 12 + i * 28;
      return { a: v.getUint32(o + 4, true), ta: [v.getFloat32(o + 8, true) * kx, v.getFloat32(o + 12, true) * ky], b: v.getUint32(o + 16, true), tb: [v.getFloat32(o + 20, true) * kx, v.getFloat32(o + 24, true) * ky] };
    });
    if (seg.some((s) => s.a >= nv || s.b >= nv)) return null;
    const at = new Map();
    seg.forEach((s, i) => [s.a, s.b].forEach((p) => (at.get(p) ?? at.set(p, []).get(p)).push(i)));
    const used = new Set();
    let d = "";
    let open = false;
    const pt = (p) => `${r(p[0])} ${r(p[1])}`;
    const walk = (i, start) => {
      let here = start;
      d += `M${pt(point(here))}`;
      for (let s = i; s !== undefined; s = at.get(here).find((k) => !used.has(k))) {
        used.add(s);
        const [q, back] = [seg[s], seg[s].a !== here];
        const [to, t0, t1] = back ? [q.a, q.tb, q.ta] : [q.b, q.ta, q.tb];
        const [p0, p1] = [point(here), point(to)];
        d += t0[0] || t0[1] || t1[0] || t1[1] ? `C${pt([p0[0] + t0[0], p0[1] + t0[1]])} ${pt([p1[0] + t1[0], p1[1] + t1[1]])} ${pt(p1)}` : `L${pt(p1)}`;
        here = to;
        if (here === start) return void (d += "Z");
      }
      open = true;
    };
    // from the loose ends first, then the loops
    for (const [p, list] of at) if (list.length !== 2) for (const i of list) if (!used.has(i)) walk(i, p);
    seg.forEach((s, i) => !used.has(i) && walk(i, s.a));
    return d ? { d, open } : null;
  }

  // ---------- paint ----------

  function paintsOf(list) {
    const out = [];
    for (const p of list ?? []) {
      if (p.visible === false || p.opacity === 0) continue;
      const a = p.opacity ?? 1;
      if (p.type === "SOLID") out.push(put({ kind: "solid", color: hex(p.color), a: share(a * (p.color.a ?? 1)) }));
      else if (/^GRADIENT/.test(p.type) && p.stops?.length) {
        if (p.type !== "GRADIENT_LINEAR" && p.type !== "GRADIENT_RADIAL") count("gradients drawn as a plainer kind");
        // theirs takes the box to the gradient; ours the gradient to the box
        out.push(put({ kind: p.type === "GRADIENT_LINEAR" ? "linear" : "radial", stops: p.stops.map((s) => put({ at: r(s.position, 1000), color: hex(s.color), a: share(s.color.a ?? 1) })), m: inverse(matrix(p.transform)).map((v) => r(v, 1e5)), a: share(a) }));
      } else if (p.type === "IMAGE") {
        const h = p.image?.hash && Buffer.from(p.image.hash).toString("hex");
        if (!h || (opts.hasPicture && !opts.hasPicture(h))) {
          count("pictures missing from the file");
          continue;
        }
        pictures.add(h);
        const crop = p.imageScaleMode === "STRETCH" && p.transform && !upright(matrix(p.transform));
        if (p.imageScaleMode === "TILE") count("tiled pictures drawn once");
        out.push(put({ kind: "image", src: `/files/${h}`, fit: p.imageScaleMode === "FIT" ? "contain" : p.imageScaleMode === "STRETCH" ? "crop" : "cover", m: p.imageScaleMode === "STRETCH" ? (crop ? inverse(matrix(p.transform)).map((v) => r(v, 1e5)) : [1, 0, 0, 1, 0, 0]) : undefined, a: share(a) }));
      } else if (p.type === "VIDEO") count("videos");
      else count(`fills of a kind not drawn (${String(p.type).toLowerCase()})`);
    }
    return out;
  }
  function strokeOf(n, paints) {
    if (!paints.length || !(n.strokeWeight > 0)) return undefined;
    return put({
      paints, w: r(n.strokeWeight, 1000),
      align: n.strokeAlign === "INSIDE" ? "inside" : n.strokeAlign === "OUTSIDE" ? "outside" : undefined,
      cap: n.strokeCap === "ROUND" ? "round" : n.strokeCap === "SQUARE" ? "square" : undefined,
      join: n.strokeJoin === "ROUND" ? "round" : n.strokeJoin === "BEVEL" ? "bevel" : undefined,
      dash: n.dashPattern?.length ? n.dashPattern.slice(0, 8).map((v) => r(v)) : undefined,
    });
  }
  function effectsOf(n) {
    const out = [];
    for (const e of n.effects ?? []) {
      if (e.visible === false) continue;
      if (e.type === "DROP_SHADOW") out.push({ kind: "shadow", x: r(e.offset?.x ?? 0), y: r(e.offset?.y ?? 0), r: r(e.radius ?? 0), color: hex(e.color), a: r(e.color?.a ?? 1, 1000) });
      else if (/BLUR|NOISE|GLASS/.test(e.type) && !(e.radius > 0) && e.type !== "NOISE" && e.type !== "GLASS") continue;
      else if (e.type === "FOREGROUND_BLUR") out.push({ kind: "blur", r: r(e.radius / 2) });
      else count(`effects not drawn (${String(e.type).toLowerCase().replace(/_/g, " ")})`);
    }
    return out;
  }

  // ---------- words ----------

  function textOf(n) {
    let chars = n.textData?.characters ?? "";
    if (!chars.trim()) return null;
    const lines = n.derivedTextData?.baselines ?? [];
    const size = n.fontSize ?? 12;
    const lh = n.lineHeight;
    const natural = n.derivedTextData?.fontMetaData?.[0]?.fontLineHeight ?? 1.21;
    const line = lines.length > 1 && lines[1].lineY > lines[0].lineY ? lines[1].lineY - lines[0].lineY : lh?.units === "PIXELS" ? lh.value : lh?.units === "RAW" ? lh.value * size : natural * size * (lh?.units === "PERCENT" && lh.value ? lh.value / 100 : 1);
    let breaks = lines.slice(1).map((l) => l.firstCharacter).filter((i) => i > 0 && chars[i - 1] !== "\n");
    const styles = new Map((n.textData.styleOverrideTable ?? []).map((s) => [s.styleID, s]));
    const ids = n.textData.characterStyleIDs ?? [];
    let runs = [];
    if (ids.some((i) => styles.has(i)))
      for (let i = 0; i < chars.length; ) {
        let to = i + 1;
        while (to < chars.length && (ids[to] ?? 0) === (ids[i] ?? 0)) to++;
        const s = styles.get(ids[i] ?? 0);
        const ink = s?.fillPaints && paintsOf(s.fillPaints).find((p) => p.kind === "solid");
        const deco = s?.textDecoration;
        runs.push(put({
          n: to - i, font: s?.fontName && s.fontName.family !== n.fontName?.family ? s.fontName.family : undefined, weight: s?.fontName ? (weightOf(s.fontName.style) ?? 400) : undefined, italic: s?.fontName ? !!italicOf(s.fontName.style) : undefined,
          underline: deco && deco !== n.textDecoration ? deco === "UNDERLINE" : undefined, strike: deco && deco !== n.textDecoration ? deco === "STRIKETHROUGH" : undefined, size: s?.fontSize, color: ink?.color,
        }));
        i = to;
      }
    if (runs.length > 500) (count("texts whose mixed styles were evened out"), (runs = []));
    // a list's marks are not among its characters: put in, and what is told by index moved along with them
    const kinds = n.textData.lines ?? [];
    if (kinds.some((l) => /LIST/.test(l.lineType ?? ""))) {
      let [k, at] = [0, 0];
      const marks = [];
      chars = chars.split("\n").map((t, i) => {
        const l = kinds[i];
        const list = /LIST/.test(l?.lineType ?? "");
        k = !list ? 0 : l.lineType === "ORDERED_LIST" ? k + 1 : k;
        const mark = list ? `${"   ".repeat(Math.max(0, (l.indentationLevel ?? 1) - 1))}${l.lineType === "ORDERED_LIST" ? `${k}.` : "•"} ` : "";
        if (mark) marks.push([at, mark.length]);
        at += t.length + 1;
        return mark + t;
      }).join("\n");
      breaks = breaks.map((i) => i + marks.reduce((sum, [from, long]) => sum + (from <= i ? long : 0), 0));
      let from = 0;
      for (const run of runs) {
        const to = from + run.n;
        run.n += marks.reduce((sum, [i, long]) => sum + (i >= from && i < to ? long : 0), 0);
        from = to;
      }
    }
    if (n.textCase === "UPPER") chars = chars.toUpperCase();
    else if (n.textCase === "LOWER") chars = chars.toLowerCase();
    const ls = n.letterSpacing;
    const wrap = n.textAutoResize === "WIDTH_AND_HEIGHT" ? undefined : true;
    const text = put({
      chars: chars.slice(0, 20_000), font: n.fontName?.family, size: r(size), weight: weightOf(n.fontName?.style), italic: italicOf(n.fontName?.style),
      underline: n.textDecoration === "UNDERLINE" || undefined, strike: n.textDecoration === "STRIKETHROUGH" || undefined, line: r(line), letter: ls?.value ? r(ls.units === "PERCENT" ? (ls.value * size) / 100 : ls.value) || undefined : undefined,
      align: n.textAlignHorizontal === "CENTER" ? "center" : n.textAlignHorizontal === "RIGHT" ? "right" : undefined,
      valign: n.textAlignVertical === "CENTER" ? "middle" : n.textAlignVertical === "BOTTOM" ? "bottom" : undefined,
      wrap, fixed: wrap && n.textAutoResize !== "HEIGHT", runs,
    });
    // where Figma broke the lines, "nowhere" said too: a label that stood on one line stays on it in another font
    return wrap && lines.length ? { ...text, breaks } : text;
  }

  // ---------- components, and FigJam's own shapes: what stands in them, as nodes ----------

  const by = (list) => {
    const out = new Map();
    for (const { guidPath, ...o } of list ?? []) {
      const k = pathKey(guidPath);
      out.set(k, { ...out.get(k), ...o });
    }
    return out;
  };
  /** what an instance shows: its component's own nodes, changed by whatever overrides them on the way in */
  function instanceKids(n, deep) {
    const main = nodes.get(key(n.$swap ?? n.symbolData?.symbolID ?? n.overriddenSymbolID));
    if (!main || deep > 12) return (count("instances whose component isn't in the file"), []);
    const over = n.$over ?? new Map();
    const mine = by(n.symbolData?.symbolOverrides);
    for (const [k, o] of by(n.derivedSymbolData)) mine.set(k, { ...mine.get(k), ...o });
    for (const [k, o] of over) mine.set(k, { ...mine.get(k), ...o });
    const dress = (c) => {
      const k = key(c.overrideKey ?? c.guid);
      const o = mine.get(k);
      const inner = new Map();
      for (const [p, v] of mine) if (p.startsWith(`${k}/`)) inner.set(p.slice(k.length + 1), v);
      const out = { ...c, ...o, guid: c.guid, type: c.type, parentIndex: c.parentIndex };
      if (o?.textData && !o.derivedTextData) out.derivedTextData = undefined;
      if (o?.overriddenSymbolID) out.$swap = o.overriddenSymbolID;
      if (c.type === "INSTANCE") out.$over = inner;
      else out.$kids = kidsOf(c).map(dress);
      return out;
    };
    n.$main = main;
    return kidsOf(main).map(dress);
  }
  /** a FigJam shape, sticky or connector: the frame it was drawn as is kept on it, part by part */
  function jamKids(n) {
    const parts = by(n.derivedImmutableFrameData?.overrides);
    for (const [k, o] of by(n.nodeGenerationData?.overrides)) parts.set(k, { ...parts.get(k), ...o });
    const line = [...parts.values()].find((p) => p.vectorData)?.strokePaints;
    return [...parts].filter(([, p]) => p.size).map(([k, p], i) => ({
      guid: { sessionID: n.guid.sessionID, localID: `${n.guid.localID}.${i}` }, visible: true, name: "", ...p, textAutoResize: "NONE",
      type: p.textData ? "TEXT" : "VECTOR",
      // an arrow's head takes its line's colour
      fillPaints: p.fillPaints ?? (n.type === "CONNECTOR" ? line : n.fillPaints),
      $kids: [], $key: k,
    }));
  }

  // ---------- one node, and what is in it ----------

  const PLAIN = /^(Vector|Rectangle|Ellipse|Line|Group|Frame|Union|Subtract|Path|Polygon|Star|image|Clip path group)( ?\d+)?$/i;
  let serial = 0;
  const TYPES = { ROUNDED_RECTANGLE: "rect", RECTANGLE: "rect", ELLIPSE: "ellipse" };
  /** the shapes a node is, each in its parent's space; `up` is the id it is in */
  function shapesOf(n, up, at, deep = 0) {
    if (n.visible === false || n.opacity === 0 || deep > 50) return [];
    const m = matrix(n.transform);
    const [w, h] = [r(Math.abs(n.size?.x ?? 0)), r(Math.abs(n.size?.y ?? 0))];
    const id = `s${(++serial).toString(36)}`;
    const place = { x: r(m[4]), y: r(m[5]), w, h, m: upright(m) ? undefined : m.slice(0, 4).map((v) => r(v, 1e5)) };
    // a mix set on its one fill is the shape's own
    const mixes = [n.blendMode, ...(n.fillPaints ?? []).filter((p) => p.visible !== false).slice(0, 1).map((p) => ((n.fillPaints ?? []).length === 1 ? p.blendMode : undefined))].filter((b) => b && !/^(NORMAL|PASS_THROUGH)$/.test(b));
    const blend = mixes[0] && (MIXES[mixes[0]] ?? String(mixes[0]).toLowerCase().replace(/_/g, "-"));
    const base = { id, in: up, at, name: n.name && !PLAIN.test(n.name) && n.type !== "TEXT" ? n.name.slice(0, 80) : undefined, ...place, opacity: share(n.opacity), blend };
    const fills = paintsOf(n.fillPaints);
    const inks = paintsOf(n.strokePaints);
    const effects = effectsOf(n);
    const holds = /^(FRAME|SYMBOL|INSTANCE|SECTION|SHAPE_WITH_TEXT|STICKY|CONNECTOR|TABLE)$/.test(n.type);

    if (holds) {
      const jam = /^(SHAPE_WITH_TEXT|STICKY|CONNECTOR)$/.test(n.type);
      const inside = n.type === "INSTANCE" ? instanceKids(n, n.$deep ?? 0).map((k) => ({ ...k, $deep: (n.$deep ?? 0) + 1 })) : jam ? jamKids(n) : kidsOf(n);
      const group = jam || (n.type === "FRAME" && n.resizeToFit);
      const radii = [n.rectangleTopLeftCornerRadius, n.rectangleTopRightCornerRadius, n.rectangleBottomRightCornerRadius, n.rectangleBottomLeftCornerRadius];
      const own = put({ ...base, type: group ? "group" : "frame", ...(group ? {} : { fills, stroke: strokeOf(n, inks), radius: radiusOf(n, radii), clip: n.frameMaskDisabled ? undefined : true }), effects });
      const out = inside.flatMap((k, i) => shapesOf(k, id, i, deep + 1));
      if (n.mask) {
        // a group or a frame that cuts what is over it: its shapes' outlines, as one
        const d = maskPath(own, out);
        return d ? [put({ ...base, type: "path", d, mask: true, opacity: undefined, blend: undefined })] : (count("masks that aren't outlines, left off"), []);
      }
      const paper = own.fills || own.stroke;
      if (!out.length && !paper) return [];
      return [own, ...out];
    }
    if (n.type === "TEXT") {
      const text = textOf(n);
      if (n.mask) return (count("masks that aren't outlines, left off"), []);
      return text ? [put({ ...base, type: "text", fills: fills.length ? fills : undefined, effects, text })] : [];
    }
    if (!n.size) return n.type === "CANVAS" || n.type === "SLICE" ? [] : (count(`${String(n.type).toLowerCase().replace(/_/g, " ")} not drawn`), []);
    if (n.type === "SLICE" || (!fills.length && !inks.length && !n.mask)) return [];
    const round = TYPES[n.type];
    const whole = n.type !== "ELLIPSE" || !n.arcData || (Math.abs((n.arcData.endingAngle ?? 0) - (n.arcData.startingAngle ?? 0)) > 6.28 && !(n.arcData.innerRadius > 0));
    const mask = n.mask || undefined;
    if (round && whole && !n.borderStrokeWeightsIndependent) {
      const radii = [n.rectangleTopLeftCornerRadius, n.rectangleTopRightCornerRadius, n.rectangleBottomRightCornerRadius, n.rectangleBottomLeftCornerRadius];
      return [put({ ...base, type: round, fills, stroke: strokeOf(n, inks), effects, mask, radius: round === "rect" ? radiusOf(n, radii) : undefined })];
    }
    const face = geometry(n.fillGeometry);
    const arrow = /ARROW|TRIANGLE|DIAMOND|CIRCLE/.test(n.strokeCap ?? "") || (n.vectorData?.styleOverrideTable ?? []).some((s) => /ARROW|TRIANGLE|DIAMOND|CIRCLE/.test(s.strokeCap ?? ""));
    const line = n.type === "LINE" ? { d: `M0 0L${w} 0`, open: true } : n.borderStrokeWeightsIndependent || arrow ? null : centreLine(n);
    const out = [];
    const shape = (more) => out.push(put({ ...base, id: out.length ? `${id}b` : id, at: at + out.length * 0.5, type: "path", effects: out.length ? undefined : effects, ...more }));
    const drawn = strokeOf(n, inks);
    if (drawn && !line && n.strokeGeometry?.length) {
      // a line another way than ours (an arrow's, a side's own width): its outline, filled
      const edge = geometry(n.strokeGeometry);
      if (fills.length && face.d) shape({ d: face.d, evenodd: face.evenodd || undefined, fills, mask });
      if (edge.d) shape({ d: edge.d, evenodd: edge.evenodd || undefined, fills: inks });
    } else if (fills.length && face.d && drawn && line?.open) {
      shape({ d: face.d, evenodd: face.evenodd || undefined, fills, mask });
      shape({ d: line.d, stroke: { ...drawn, align: undefined } });
    } else {
      const d = (fills.length || mask) && face.d ? face.d : (line?.d ?? face.d);
      if (d) shape({ d, evenodd: face.evenodd || undefined, fills: face.d ? fills : undefined, stroke: drawn && line?.open ? { ...drawn, align: undefined } : drawn, mask });
    }
    if (!out.length) count("shapes with no outline in the file");
    return out;
  }
  function radiusOf(n, radii) {
    if (n.rectangleCornerRadiiIndependent && radii.some((v) => v > 0)) {
      const all = radii.map((v) => r(v ?? 0));
      return all.every((v) => v === all[0]) ? all[0] : all;
    }
    return n.cornerRadius > 0 ? r(n.cornerRadius) : undefined;
  }

  /** a FigJam table: its rows and columns in order, and the words in each cell */
  function tableOf(n) {
    const order = (l) => [...(l?.entries ?? [])].sort((a, b) => (a.position < b.position ? -1 : 1)).map((e) => key(e.id));
    const [rows, cols] = [order(n.tableRowPositions), order(n.tableColumnPositions)];
    const cells = {};
    for (const o of n.nodeGenerationData?.overrides ?? []) {
      const words = o.textData?.characters?.trim();
      if (!words) continue;
      const g = (o.guidPath?.guids ?? []).map(key);
      const [row, col] = [rows.findIndex((k) => g.includes(k)), cols.findIndex((k) => g.includes(k))];
      if (row >= 0 && col >= 0) cells[`${col},${row}`] = words.slice(0, 10_000);
    }
    const widths = new Map((n.tableColumnWidths?.entries ?? []).map((e) => [key(e.id), e.size]));
    return { rows: rows.length, cols: cols.length, cells, widths: cols.map((k) => widths.get(k) ?? null) };
  }
  const wordsOf = (n) => [...(n.nodeGenerationData?.overrides ?? [])].map((o) => o.textData?.characters).filter(Boolean).join("\n");

  // ---------- pages ----------

  const doc = [...nodes.values()].find((n) => n.type === "DOCUMENT");
  const pages = kidsOf(doc).filter((p) => p.type === "CANVAS" && !p.internalOnly).map((page) => {
    const areas = [];
    const loose = { name: page.name || "Page", items: [] };
    const stand = (n, base, into) => {
      if (n.visible === false) return;
      const m = times(base, matrix(n.transform));
      const box = boxIn(m, n.size?.x ?? 0, n.size?.y ?? 0);
      if (n.type === "SECTION") {
        const area = { name: n.name || "Section", items: [] };
        for (const k of kidsOf(n)) stand(k, m, area);
        if (area.items.length) areas.push(area);
        return;
      }
      into.items.push({ node: n, m, box, name: n.name, type: n.type, stroke: n.strokeWeight ?? 0 });
    };
    for (const n of kidsOf(page)) stand(n, [1, 0, 0, 1, 0, 0], loose);
    return { name: loose.name, areas: [...(loose.items.length ? [loose] : []), ...areas] };
  }).filter((p) => p.areas.length);

  return { pages, left, pictures, shapesOf: (n, m) => shapesOf({ ...n, transform: { m00: m[0], m10: m[1], m01: m[2], m11: m[3], m02: m[4], m12: m[5] } }, undefined, 0), kidsOf, tableOf, wordsOf, count };
}

// ---------- many shapes as fewer ----------

const styleOf = (n) => JSON.stringify([n.fills, n.stroke, n.opacity, n.evenodd]);
const MIXES = { LINEAR_BURN: "color-burn", LINEAR_DODGE: "color-dodge" };
const SIMPLE = (n) => n.type === "path" && !n.effects && !n.blend && !n.mask && !n.text && (n.opacity === undefined || !n.fills);
const plainPath = (n) => {
  if (n.type === "path") return n.d;
  const { w, h } = n;
  if (n.type !== "ellipse") return `M0 0L${w} 0L${w} ${h}L0 ${h}Z`;
  const [x, y, k] = [w / 2, h / 2, 0.5523];
  return `M${w} ${y}C${w} ${r(y + y * k)} ${r(x + x * k)} ${h} ${x} ${h}C${r(x - x * k)} ${h} 0 ${r(y + y * k)} 0 ${y}C0 ${r(y - y * k)} ${r(x - x * k)} 0 ${x} 0C${r(x + x * k)} 0 ${w} ${r(y - y * k)} ${w} ${y}Z`;
};
/** the outline of a group used as a mask: every filled shape in it, in the group's own space; "" when it is made of words or lines */
function maskPath(own, inside) {
  if (own.type === "frame" && own.fills) return plainPath(own);
  const by = new Map(inside.map((n) => [n.id, n]));
  let d = "";
  for (const n of inside) {
    if (n.type === "group" || n.type === "text" || !n.fills) continue;
    let m = [...(n.m ?? [1, 0, 0, 1]), n.x, n.y];
    for (let up = by.get(n.in); up; up = by.get(up.in)) m = times([...(up.m ?? [1, 0, 0, 1]), up.x, up.y], m);
    d += movePath(plainPath(n), m);
  }
  return d;
}
/** neighbours of one look made one outline; `loose`, wherever they stand among their siblings */
export function gather(nodes, loose = false, most = 300_000) {
  const groups = new Map();
  for (const n of nodes) (groups.get(n.in) ?? groups.set(n.in, []).get(n.in)).push(n);
  const gone = new Set();
  const now = new Map();
  for (const list of groups.values()) {
    if (list.some((n) => n.mask)) continue;
    const open = new Map();
    list.sort((a, b) => a.at - b.at);
    for (const n of list) {
      if (!SIMPLE(n)) {
        if (!loose) open.clear();
        continue;
      }
      const style = styleOf(n);
      const into = open.get(style);
      const d = movePath(n.d, [...(n.m ?? [1, 0, 0, 1]), n.x, n.y], 10);
      if (into && into.chars + d.length < most) {
        into.parts.push(d);
        into.chars += d.length;
        into.boxes.push(boxIn([...(n.m ?? [1, 0, 0, 1]), n.x, n.y], n.w, n.h));
        gone.add(n.id);
      } else {
        if (!loose) open.clear();
        const g = { n, parts: [d], chars: d.length, boxes: [boxIn([...(n.m ?? [1, 0, 0, 1]), n.x, n.y], n.w, n.h)] };
        open.set(style, g);
        now.set(n.id, g);
      }
    }
  }
  return nodes.filter((n) => !gone.has(n.id)).map((n) => {
    const g = now.get(n.id);
    if (!g || g.parts.length < 2) return n;
    const box = union(g.boxes);
    const { m: _m, name: _name, ...rest } = n;
    return { ...rest, x: r(box.x), y: r(box.y), w: r(box.w), h: r(box.h), d: movePath(g.parts.join(""), [1, 0, 0, 1, -box.x, -box.y], 10) };
  });
}
/** groups that change nothing about what they hold, taken away */
export function ungroupPlain(nodes) {
  const by = new Map(nodes.map((n) => [n.id, n]));
  const kids = new Map();
  for (const n of nodes) (kids.get(n.in) ?? kids.set(n.in, []).get(n.in)).push(n);
  const out = [];
  let at = 0;
  const go = (n, m, up) => {
    const own = times(m, [...(n.m ?? [1, 0, 0, 1]), n.x, n.y]);
    const mine = (kids.get(n.id) ?? []).sort((a, b) => a.at - b.at);
    if (n.type === "group" && n.opacity === undefined && !n.blend && !n.effects && !mine.some((k) => k.mask)) return mine.forEach((k) => go(k, own, up));
    out.push(put({ ...n, in: up, at: at++, x: r(own[4]), y: r(own[5]), m: upright(own) ? undefined : own.slice(0, 4).map((v) => r(v, 1e5)) }));
    mine.forEach((k) => go(k, [1, 0, 0, 1, 0, 0], n.id));
  };
  nodes.filter((n) => !n.in || !by.has(n.in)).sort((a, b) => a.at - b.at).forEach((n) => go(n, [1, 0, 0, 1, 0, 0], undefined));
  return out;
}
export const unionOf = union;
