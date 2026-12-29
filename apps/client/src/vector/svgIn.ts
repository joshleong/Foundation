/**
 * An SVG file as a drawing's shapes (protocol vectors.ts): shapes, paths, text, groups, `use`, gradients and the simple
 * style rules drawing programs write. The file is parsed, never put on the page: nothing in it runs or is fetched.
 * Pictures inside it are handed back to be uploaded; filters, patterns and masks are counted in `left`.
 */
import { absolutePath, mapOutline, matrixTimes, outlineBox, placeOf, readOutline, VECTOR_INK, VECTOR_NODES_MAX, vectorNodeFrom, type VectorArt, type VectorMatrix, type VectorNode, type VectorPaint, type VectorStop, type VectorText } from "@foundation/protocol";
import { sizeOfText } from "./text";

export interface SvgDrawing {
  art: VectorArt;
  nodes: VectorNode[];
  /** shapes whose picture came inside the file: `src` is its data address */
  pictures: Array<{ id: string; src: string }>;
  left: Record<string, number>;
}

type Look = Record<string, string>;
const INHERITED = ["fill", "stroke", "fill-opacity", "stroke-opacity", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "fill-rule", "font-family", "font-size", "font-weight", "font-style", "text-anchor", "letter-spacing", "color", "visibility"];
const OWN = ["opacity", "display"];
const ONE: VectorMatrix = [1, 0, 0, 1, 0, 0];
const px = (v: string | null | undefined, of = 0) => {
  const n = parseFloat(v ?? "");
  return Number.isFinite(n) ? (v!.trim().endsWith("%") ? (n / 100) * of : n) : 0;
};

/** a colour in any of CSS's ways, as #rrggbb and how solid it is */
function colourOf(v: string): { color: string; a?: number } | null {
  const c = document.createElement("canvas").getContext("2d");
  if (!c || !CSS.supports("color", v)) return null;
  c.fillStyle = v;
  const s = String(c.fillStyle);
  if (s.startsWith("#")) return { color: s };
  const m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (!m) return null;
  const [r, g, b, a] = m[1]!.split(/[\s,/]+/).map(Number);
  return { color: `#${[r, g, b].map((x) => Math.round(x!).toString(16).padStart(2, "0")).join("")}`, ...(a !== undefined && a < 1 ? { a } : {}) };
}

export function transformOf(v: string | null): VectorMatrix {
  let m: VectorMatrix = ONE;
  for (const [, name, args] of (v ?? "").matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const n = args!.split(/[\s,]+/).filter(Boolean).map(Number);
    const rad = ((n[0] ?? 0) * Math.PI) / 180;
    const [c, s] = [Math.cos(rad), Math.sin(rad)];
    const step: VectorMatrix =
      name === "matrix" && n.length === 6 ? (n as VectorMatrix)
      : name === "translate" ? [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0]
      : name === "scale" ? [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0]
      : name === "rotate" ? matrixTimes(matrixTimes([1, 0, 0, 1, n[1] ?? 0, n[2] ?? 0], [c, s, -s, c, 0, 0]), [1, 0, 0, 1, -(n[1] ?? 0), -(n[2] ?? 0)])
      : name === "skewX" ? [1, 0, Math.tan(rad), 1, 0, 0]
      : name === "skewY" ? [1, Math.tan(rad), 0, 1, 0, 0]
      : ONE;
    m = matrixTimes(m, step);
  }
  return m;
}

/** the file's own style rules, for the plain selectors drawing programs write (.a, #b, rect, .a.b) */
function rulesOf(root: Element): Array<{ sel: string; look: Look }> {
  const out: Array<{ sel: string; look: Look }> = [];
  for (const el of root.querySelectorAll("style"))
    for (const [, sels, body] of (el.textContent ?? "").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}@]+)\{([^{}]*)\}/g)) for (const sel of sels!.split(",")) if (/^[\w.#-]+$/.test(sel.trim())) out.push({ sel: sel.trim(), look: styleOf(body!) });
  return out;
}
function styleOf(v: string): Look {
  const out: Look = {};
  for (const part of v.split(";")) {
    const at = part.indexOf(":");
    if (at > 0) out[part.slice(0, at).trim().toLowerCase()] = part.slice(at + 1).replace(/!important/i, "").trim();
  }
  return out;
}

export function svgDrawing(text: string, uid: () => string): SvgDrawing | null {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (root.localName !== "svg" || doc.querySelector("parsererror")) return null;
  const view = root.getAttribute("viewBox")?.split(/[\s,]+/).map(Number);
  const box = view?.length === 4 && view.every(Number.isFinite) && view[2]! > 0 && view[3]! > 0 ? { x: view[0]!, y: view[1]!, w: view[2]!, h: view[3]! } : { x: 0, y: 0, w: px(root.getAttribute("width")) || 300, h: px(root.getAttribute("height")) || 150 };
  const rules = rulesOf(root);
  const nodes: VectorNode[] = [];
  const pictures: SvgDrawing["pictures"] = [];
  const left: Record<string, number> = {};
  const leave = (what: string) => (left[what] = (left[what] ?? 0) + 1);
  let at = 0;

  const lookOf = (el: Element, up: Look): Look => {
    const out: Look = {};
    for (const k of INHERITED) if (up[k] !== undefined) out[k] = up[k];
    const take = (k: string, v: string) => (v === "inherit" ? up[k] !== undefined && (out[k] = up[k]!) : (out[k] = v));
    for (const k of [...INHERITED, ...OWN]) {
      const v = el.getAttribute(k);
      if (v !== null) take(k, v.trim());
    }
    for (const r of rules) if (el.matches(r.sel)) for (const [k, v] of Object.entries(r.look)) take(k, v);
    for (const [k, v] of Object.entries(styleOf(el.getAttribute("style") ?? ""))) take(k, v);
    return out;
  };

  const byRef = (v: string | null) => (v?.startsWith("#") ? doc.getElementById(v.slice(1)) : null);
  const gradient = (el: Element, w: number, h: number, ox: number, oy: number): VectorPaint | null => {
    // what a gradient doesn't say, the one it points to does
    const chain: Element[] = [];
    for (let g: Element | null = el; g && chain.length < 8 && !chain.includes(g); g = byRef(g.getAttribute("href") ?? g.getAttributeNS("http://www.w3.org/1999/xlink", "href"))) chain.push(g);
    const say = (k: string) => chain.find((g) => g.hasAttribute(k))?.getAttribute(k) ?? null;
    const stops: VectorStop[] = [...(chain.find((g) => g.querySelector("stop"))?.querySelectorAll("stop") ?? [])].flatMap((s) => {
      const st = { ...Object.fromEntries(["stop-color", "stop-opacity"].flatMap((k) => (s.hasAttribute(k) ? [[k, s.getAttribute(k)!]] : []))), ...Object.assign({}, ...rules.filter((r) => s.matches(r.sel)).map((r) => r.look)), ...styleOf(s.getAttribute("style") ?? "") } as Look;
      const c = colourOf(st["stop-color"] ?? "black");
      if (!c) return [];
      const a = (c.a ?? 1) * (st["stop-opacity"] === undefined ? 1 : px(st["stop-opacity"], 1));
      return [{ at: Math.min(1, Math.max(0, px(s.getAttribute("offset"), 1))), color: c.color, ...(a < 1 ? { a } : {}) }];
    });
    if (!stops.length) return null;
    const user = say("gradientUnits") === "userSpaceOnUse";
    const own = transformOf(say("gradientTransform"));
    // the gradient's space to the box's 0..1
    const home: VectorMatrix = user ? matrixTimes([1 / (w || 1), 0, 0, 1 / (h || 1), -ox / (w || 1), -oy / (h || 1)], own) : own;
    const [ow, oh] = user ? [box.w, box.h] : [1, 1];
    const n = (k: string, def: string, of: number) => px(say(k) ?? def, of);
    if (el.localName === "linearGradient") {
      const [x1, y1, x2, y2] = [n("x1", "0%", ow), n("y1", "0%", oh), n("x2", "100%", ow), n("y2", "0%", oh)];
      const [dx, dy] = [x2 - x1, y2 - y1];
      return { kind: "linear", stops, m: matrixTimes(home, [dx, dy, -dy, dx, x1 + dy / 2, y1 - dx / 2]) };
    }
    const [cx, cy, r] = [n("cx", "50%", ow), n("cy", "50%", oh), n("r", "50%", Math.hypot(ow, oh) / Math.SQRT2)];
    return { kind: "radial", stops, m: matrixTimes(home, [2 * r, 0, 0, 2 * r, cx - r, cy - r]) };
  };
  const paint = (v: string | undefined, a: string | undefined, look: Look, b: { x: number; y: number; w: number; h: number }): VectorPaint[] => {
    if (!v || v === "none" || v === "transparent") return [];
    const share = a === undefined ? 1 : px(a, 1);
    const ref = /^url\(\s*["']?#([^)"']+)["']?\s*\)\s*(.*)$/.exec(v);
    if (ref) {
      const el = doc.getElementById(ref[1]!);
      const g = el && /Gradient$/.test(el.localName) ? gradient(el, b.w, b.h, b.x, b.y) : null;
      if (g) return [share < 1 ? { ...g, a: share } : g];
      leave(el?.localName ?? "fill");
      return ref[2] ? paint(ref[2], a, look, b) : [];
    }
    const c = colourOf(v.toLowerCase() === "currentcolor" ? (look.color ?? VECTOR_INK) : v);
    if (!c) return [];
    const all = (c.a ?? 1) * share;
    return [{ kind: "solid", color: c.color, ...(all < 1 ? { a: all } : {}) }];
  };

  const add = (n: Omit<VectorNode, "id" | "at">, id = uid()) => {
    if (nodes.length >= VECTOR_NODES_MAX) return leave("shapes past the limit"), null;
    const ok = vectorNodeFrom({ ...n, id, at: ++at });
    if (ok) nodes.push(ok);
    else leave("unreadable shape");
    return ok;
  };
  const name = (el: Element) => el.getAttribute("inkscape:label") ?? el.getAttribute("id") ?? undefined;
  const seen = new Set<Element>();

  const walk = (el: Element, up: Look, into: string | undefined, shift: VectorMatrix) => {
    const tag = el.localName;
    if (["defs", "style", "title", "desc", "metadata", "clipPath", "symbol", "linearGradient", "radialGradient", "namedview"].includes(tag)) return;
    if (["mask", "pattern", "filter", "marker", "foreignObject", "script", "animate", "set"].includes(tag)) return void leave(tag);
    const look = lookOf(el, up);
    if (look.display === "none") return;
    const place = matrixTimes(shift, transformOf(el.getAttribute("transform")));
    const opacity = look.opacity === undefined ? undefined : px(look.opacity, 1);
    if (el.hasAttribute("filter")) leave("filter");
    if (el.hasAttribute("mask")) leave("mask");

    if (tag === "g" || tag === "a" || tag === "switch" || tag === "svg" || tag === "use") {
      const home = tag === "svg" || tag === "use" ? matrixTimes(place, [1, 0, 0, 1, px(el.getAttribute("x")), px(el.getAttribute("y"))]) : place;
      let kids = [...el.children];
      if (tag === "use") {
        const of = byRef(el.getAttribute("href") ?? el.getAttributeNS("http://www.w3.org/1999/xlink", "href"));
        if (!of || seen.has(of)) return;
        seen.add(of);
        kids = of.localName === "symbol" ? [...of.children] : [of];
        for (const k of kids) walk(k, look, into, home);
        seen.delete(of);
        return;
      }
      if (!kids.length) return;
      const g = add({ type: "group", in: into, name: name(el), ...placeOf(home), w: 0, h: 0, opacity });
      if (!g) return;
      for (const k of kids) walk(k, look, g.id, ONE);
      const clip = /^url\(\s*["']?#([^)"']+)/.exec(el.getAttribute("clip-path") ?? "")?.[1];
      if (clip) cut(clip, g.id);
      return;
    }
    if (look.visibility === "hidden") return;
    if (tag === "text") return words(el, look, into, place, opacity);
    if (tag === "image") {
      const src = el.getAttribute("href") ?? el.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? "";
      if (!/^data:image\/(png|jpe?g|gif|webp|avif);base64,/i.test(src)) return void leave("linked picture");
      const id = uid();
      // its file isn't there yet: the caller uploads it and gives the shape its address
      if (add({ type: "image", in: into, name: name(el), ...placeOf(matrixTimes(place, [1, 0, 0, 1, px(el.getAttribute("x")), px(el.getAttribute("y"))])), w: px(el.getAttribute("width")), h: px(el.getAttribute("height")), opacity, fills: [{ kind: "image", src: "/files/waiting", fit: "contain" }] }, id)) pictures.push({ id, src });
      return;
    }
    const n = (k: string, of = box.w) => px(el.getAttribute(k), of);
    let shape: { type: "rect" | "ellipse" | "path"; x: number; y: number; w: number; h: number; d?: string; radius?: number } | null = null;
    if (tag === "rect") shape = { type: "rect", x: n("x"), y: n("y", box.h), w: n("width"), h: n("height", box.h), radius: n("rx") || n("ry") || undefined };
    else if (tag === "circle") shape = { type: "ellipse", x: n("cx") - n("r"), y: n("cy", box.h) - n("r"), w: 2 * n("r"), h: 2 * n("r") };
    else if (tag === "ellipse") shape = { type: "ellipse", x: n("cx") - n("rx"), y: n("cy", box.h) - n("ry", box.h), w: 2 * n("rx"), h: 2 * n("ry", box.h) };
    else {
      const pts = (el.getAttribute("points") ?? "").trim();
      const d = tag === "path" ? absolutePath(el.getAttribute("d") ?? "") : tag === "line" ? `M${n("x1")} ${n("y1", box.h)}L${n("x2")} ${n("y2", box.h)}` : pts ? absolutePath(`M${pts}${tag === "polygon" ? "Z" : ""}`) : "";
      const loops = d ? readOutline(d) : null;
      const b = loops && outlineBox(loops);
      if (!b) return void (["path", "line", "polyline", "polygon"].includes(tag) || leave(tag));
      shape = { type: "path", ...b, d: mapOutline(d, (x, y) => [x - b.x, y - b.y]) };
    }
    if (shape.type !== "path" && (!shape.w || !shape.h)) return;
    const fills = tag === "line" ? [] : paint(look.fill ?? "black", look["fill-opacity"], look, shape);
    const ink = paint(look.stroke, look["stroke-opacity"], look, shape);
    const w = look["stroke-width"] === undefined ? 1 : px(look["stroke-width"], box.w);
    if (!fills.length && !(ink.length && w)) return;
    const dash = look["stroke-dasharray"]?.split(/[\s,]+/).map(Number).filter((v) => Number.isFinite(v) && v >= 0);
    add({
      type: shape.type, in: into, name: name(el), ...placeOf(matrixTimes(place, [1, 0, 0, 1, shape.x, shape.y])), w: shape.w, h: shape.h, d: shape.d, radius: shape.radius, opacity,
      evenodd: look["fill-rule"] === "evenodd" || undefined,
      fills,
      stroke: ink.length && w ? { paints: ink, w, cap: look["stroke-linecap"] as "round", join: look["stroke-linejoin"] as "round", dash } : undefined,
    });
  };

  /** a group's clip path, as a mask under what it holds */
  const cut = (ref: string, group: string) => {
    const el = doc.getElementById(ref);
    const only = el?.children.length === 1 ? el.children[0]! : null;
    const before = nodes.length;
    if (only) walk(only, {}, group, ONE);
    const made = nodes.length === before + 1 ? nodes[before]! : null;
    if (made && made.type !== "group" && made.type !== "text") {
      made.mask = true;
      made.at = -1;
      delete made.stroke;
    } else {
      nodes.length = before;
      leave("clip path");
    }
  };

  const words = (el: Element, look: Look, into: string | undefined, place: VectorMatrix, opacity: number | undefined) => {
    // each stretch with a place of its own is a text of its own; the rest run on
    const parts: Array<{ chars: string; look: Look; x: number; y: number }> = [];
    const go = (e: Element, l: Look) => {
      const [x, y] = [e.getAttribute("x"), e.getAttribute("y")];
      const last = parts[parts.length - 1];
      if (!last || x !== null || y !== null || e.hasAttribute("dy")) parts.push({ chars: "", look: l, x: x === null ? (last?.x ?? 0) : px(x, box.w), y: (y === null ? (last?.y ?? 0) : px(y, box.h)) + (/em$/.test(e.getAttribute("dy") ?? "") ? px(e.getAttribute("dy")) * (px(l["font-size"]) || 16) : px(e.getAttribute("dy"))) });
      for (const k of e.childNodes) {
        if (k.nodeType === 3) parts[parts.length - 1]!.chars += (k.textContent ?? "").replace(/\s+/g, " ");
        else if (k.nodeType === 1 && (k as Element).localName === "tspan") go(k as Element, lookOf(k as Element, l));
      }
    };
    go(el, look);
    for (const p of parts) {
      const chars = p.chars.trim();
      if (!chars) continue;
      const size = px(p.look["font-size"]) || 16;
      const weight = p.look["font-weight"] === "bold" ? 700 : px(p.look["font-weight"]) || undefined;
      const text: VectorText = { chars, size, weight, italic: p.look["font-style"] === "italic" || undefined, font: p.look["font-family"]?.split(",")[0]!.replace(/["']/g, "").trim() || undefined, letter: px(p.look["letter-spacing"]) || undefined, align: p.look["text-anchor"] === "middle" ? "center" : p.look["text-anchor"] === "end" ? "right" : undefined };
      const { w, h } = sizeOfText(text, 0);
      const x = p.x - (text.align === "center" ? w / 2 : text.align === "right" ? w : 0);
      // SVG places the baseline; a drawing's text is placed by its box (text.ts)
      add({ type: "text", in: into, ...placeOf(matrixTimes(place, [1, 0, 0, 1, x, p.y - h / 2 - size * 0.364])), w, h, opacity, text, fills: paint(p.look.fill ?? "black", p.look["fill-opacity"], p.look, { x, y: p.y, w, h }) });
    }
  };

  const look = lookOf(root, {});
  for (const k of [...root.children]) walk(k, look, undefined, [1, 0, 0, 1, -box.x, -box.y]);
  // a group left with nothing in it goes
  for (let again = true; again; ) {
    again = false;
    const held = new Set(nodes.map((n) => n.in));
    for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i]!.type === "group" && !held.has(nodes[i]!.id)) (nodes.splice(i, 1), (again = true));
  }
  return { art: { w: box.w, h: box.h }, nodes, pictures, left };
}
