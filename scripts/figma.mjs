#!/usr/bin/env node
/**
 * A Figma file as grids (docs/drawings.md): each page, and each section of one, becomes a section; its frames, logos
 * and shapes become drawings that open in Foundation's own editor.
 *
 *   node scripts/figma.mjs <file.fig | file.jam> --out <folder> [--mb 4] [--dry]
 *
 * It reads the file and writes kept grids (`<name>.grid.json`, with their pictures in `<name>.files/`) into the folder,
 * which must be outside this public repository. `node scripts/grid.mjs open <server> <file>` then makes each a NEW grid.
 * A grid larger than --mb (what the server takes in one request) is written in parts. A picture over 4 MiB, more than
 * the team's server takes, is made smaller for the grid (the longer side 3000 px at most); the .fig keeps the original.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gather, openZip, readCanvas, readFigma, ungroupPlain, unionOf } from "./figma-read.mjs";

/** what one drawing may hold (packages/protocol/src/vectors.ts), a little under */
const MOST_SHAPES = 3900;
const MOST_CHARS = 2_500_000;
const PAD = 28;
/** loose shapes nearer than this (the page's px) are one drawing */
const NEAR = 48;
const LONG_TABLE = 20;
const SHOWN = 12;
const FORMATS = [["89504e47", "image/png", "png"], ["ffd8ff", "image/jpeg", "jpg"], ["47494638", "image/gif", "gif"], ["52494646", "image/webp", "webp"]];
const kindOf = (b) => FORMATS.find(([sig]) => b.toString("hex", 0, 4).startsWith(sig)) ?? null;
const round = (v) => Math.round(v * 100) / 100;

/** loose things that touch or nearly do, together, in the order they were drawn */
export function clusters(items, near = NEAR) {
  const to = items.map((_, i) => i);
  const root = (i) => (to[i] === i ? i : (to[i] = root(to[i])));
  const order = items.map((_, i) => i).sort((a, b) => items[a].box.x - items[b].box.x);
  order.forEach((i, k) => {
    const a = items[i].box;
    for (let j = k + 1; j < order.length; j++) {
      const b = items[order[j]].box;
      if (b.x > a.x + a.w + near) break;
      if (b.y <= a.y + a.h + near && a.y <= b.y + b.h + near) to[root(order[j])] = root(i);
    }
  });
  const by = new Map();
  items.forEach((it, i) => (by.get(root(i)) ?? by.set(root(i), []).get(root(i))).push(it));
  return [...by.values()];
}

/** a page's or section's things as cards, placed as they stood; `figma` is readFigma's answer */
export function cardsOf(area, figma, sectionId, uid) {
  const cards = [];
  const all = unionOf(area.items.map((i) => i.box));
  // a page is often far wider than a grid is read at: it comes in smaller, everything in proportion
  const k = Math.min(1, 7000 / Math.max(all.w, all.h, 1));
  const spot = (b) => ({ x: round((b.x - all.x) * k), y: round((b.y - all.y) * k), w: Math.max(4, round(b.w * k)), h: Math.max(4, round(b.h * k)) });
  const add = (card) => cards.push({ id: uid("c"), sectionId, float: true, free: true, bornAt: cards.length + 1, z: cards.length + 1, ...card });
  const size = (shapes) => shapes.reduce((a, n) => a + (n.d?.length ?? 0) + (n.text?.chars.length ?? 0) + 200, 0);
  const fits = (shapes) => shapes.length <= MOST_SHAPES && size(shapes) <= MOST_CHARS;

  const draw = (items, name) => {
    const pad = Math.ceil(Math.max(0, ...items.filter((i) => i.type !== "FRAME" && i.type !== "INSTANCE" && i.type !== "SYMBOL").map((i) => Math.max(1, i.stroke))) / 2 + (items.length > 1 ? 1 : 0));
    const b = unionOf(items.map((i) => i.box));
    const box = { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
    let shapes = items.flatMap((it, i) => figma.shapesOf(it.node, [...it.m.slice(0, 4), it.m[4] - box.x, it.m[5] - box.y]).map((n) => (n.in ? n : { ...n, at: i + (n.at % 1) })));
    if (!shapes.length) return;
    if (shapes.length > 600) shapes = gather(shapes);
    if (!fits(shapes)) shapes = gather(ungroupPlain(shapes));
    if (!fits(shapes)) shapes = gather(shapes, true);
    if (!fits(shapes)) {
      // still too much for one drawing: what is in it, each on its own card, over its paper
      const [one] = items;
      if (items.length === 1) {
        const kids = figma.kidsOf(one.node);
        if (kids.length > 1) {
          figma.count("frames too large for one drawing, laid out as several");
          const paper = shapes.find((n) => !n.in && n.type === "frame" && (n.fills || n.stroke));
          if (paper) add({ kind: "panel", panel: "vector", name: name || "Frame", ports: [], ...spot(one.box), art: { w: round(one.box.w), h: round(one.box.h) }, shapes: [{ ...paper, type: "rect", x: 0, y: 0, clip: undefined, m: undefined }] });
          const inside = kids.filter((n) => n.visible !== false && n.size).map((n) => {
            const t = n.transform;
            const [a, m] = [one.m, [t.m00, t.m10, t.m01, t.m11, t.m02, t.m12]];
            const to = [a[0] * m[0] + a[2] * m[1], a[1] * m[0] + a[3] * m[1], a[0] * m[2] + a[2] * m[3], a[1] * m[2] + a[3] * m[3], a[0] * m[4] + a[2] * m[5] + a[4], a[1] * m[4] + a[3] * m[5] + a[5]];
            const xs = [0, to[0] * n.size.x, to[2] * n.size.y, to[0] * n.size.x + to[2] * n.size.y];
            const ys = [0, to[1] * n.size.x, to[3] * n.size.y, to[1] * n.size.x + to[3] * n.size.y];
            return { node: n, m: to, name: n.name, type: n.type, stroke: n.strokeWeight ?? 0, box: { x: to[4] + Math.min(...xs), y: to[5] + Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } };
          });
          return parts(inside, name);
        }
      } else if (items.length > 1) return parts(items, name);
      figma.count("shapes left out of drawings past what one can hold", Math.max(0, shapes.length - MOST_SHAPES));
      let chars = 0;
      shapes = shapes.slice(0, MOST_SHAPES).filter((n) => (chars += size([n])) <= MOST_CHARS);
    }
    const art = { w: Math.max(1, round(box.w)), h: Math.max(1, round(box.h)) };
    add({ kind: "panel", panel: "vector", name: (name || items.find((i) => i.name)?.name || "Drawing").slice(0, 120), ports: [], ...spot(box), art, shapes });
  };
  /** a crowd in runs of neighbours, halved until each holds */
  const parts = (items, name) => {
    if (items.length === 1) return draw(items, items[0].name || name);
    const mid = Math.ceil(items.length / 2);
    draw(items.slice(0, mid), name);
    draw(items.slice(mid), name);
  };

  // frames, components, tables and stickies stand alone; what lies loose is drawn with what it lies among
  const alone = (i) => /^(FRAME|SYMBOL|INSTANCE|TABLE|STICKY)$/.test(i.type) && !(i.type === "FRAME" && i.node.resizeToFit);
  const loose = area.items.filter((i) => !alone(i));
  let near = NEAR;
  let sets = clusters(loose, near);
  while (sets.length > 150 && near < 4000) sets = clusters(loose, (near *= 2));
  const jobs = [...area.items.filter(alone).map((i) => [i]), ...sets].sort((a, b) => area.items.indexOf(a[0]) - area.items.indexOf(b[0]));
  for (const items of jobs) {
    const [it] = items;
    const n = it.node;
    if (n.type === "TABLE") {
      const t = figma.tableOf(n);
      if (t.rows && t.cols) add({ kind: "table", name: `Table ${cards.filter((c) => c.kind === "table").length + 1}`, ...(({ x, y }) => ({ x, y }))(spot(it.box)), cols: t.cols, rows: t.rows, cells: t.cells, colWidths: t.widths.map((w) => (w ? Math.round(Math.max(56, Math.min(960, w))) : null)), ...(t.rows > LONG_TABLE ? { showRows: SHOWN } : {}) });
      continue;
    }
    if (n.type === "STICKY") {
      const text = figma.wordsOf(n);
      if (text) add({ kind: "note", name: text.split("\n")[0].slice(0, 60), ...spot(it.box), text });
      continue;
    }
    if (items.length === 1 && n.type === "TEXT") {
      const s = figma.shapesOf(n, it.m)[0];
      const ink = s?.fills?.[0]?.color ?? "#000000";
      const dark = parseInt(ink.slice(1, 3), 16) + parseInt(ink.slice(3, 5), 16) + parseInt(ink.slice(5, 7), 16) < 200;
      // words in the page's own black read on day and night as a Text; any other colour stays as it was drawn
      if (s && dark && !s.m && !s.text.runs && s.text.size * k >= 12 && s.text.size * k <= 200) {
        add({ kind: "note", line: true, px: round(s.text.size * k), name: s.text.chars.split("\n")[0].slice(0, 60), ...spot(it.box), w: round(it.box.w * k * 1.08) + 8, text: s.text.chars });
        continue;
      }
    }
    if (items.length === 1 && /RECTANGLE/.test(n.type)) {
      const s = figma.shapesOf(n, it.m)[0];
      const p = s?.fills?.length === 1 && s.fills[0];
      if (p && p.kind === "image" && p.fit !== "crop" && !p.a && !s.m && !s.stroke && !s.effects && !s.radius && !s.opacity) {
        add({ kind: "media", media: "image", name: it.name || "Picture", src: p.src, autoplay: false, muted: false, fit: p.fit, ...spot(it.box) });
        continue;
      }
    }
    draw(items, items.length === 1 ? it.name : undefined);
  }
  return { cards, w: round(all.w * k), h: round(all.h * k) };
}

const kept = (name, sections, tracks, cards, left) => ({ format: "foundation.kept-grid", version: 1, schema: 8, name, keptAt: new Date().toISOString(), builtBy: [], tracks, sections, cards, wires: [], files: [...new Set(JSON.stringify(cards).match(/(?<=\/files\/)[0-9a-f]{40}/g) ?? [])], left });

const [CELL_W, CELL_H] = [640, 480];
/** the areas as whole grids, each under `most` characters: sections side by side in rows, a heavy one across parts */
export function gridsOf(name, areas, left, most) {
  const heavy = (cards) => cards.reduce((a, c) => a + JSON.stringify(c).length, 0);
  const pieces = areas.flatMap((a) => {
    const out = [[]];
    let sum = 0;
    for (const c of a.cards) {
      const n = heavy([c]);
      if (sum && sum + n > most) (out.push([]), (sum = 0));
      out.at(-1).push(c);
      sum += n;
    }
    return out.map((cards, i) => ({ ...a, id: i ? `${a.id}-${i + 1}` : a.id, name: out.length > 1 ? `${a.name} (${i + 1} of ${out.length})` : a.name, cards: i ? cards.map((c) => ({ ...c, sectionId: `${a.id}-${i + 1}` })) : cards, size: sum }));
  });
  const grids = [[]];
  let sum = 0;
  for (const p of pieces) {
    const n = heavy(p.cards);
    if (sum && sum + n > most) (grids.push([]), (sum = 0));
    grids.at(-1).push(p);
    sum += n;
  }
  return grids.map((list, g) => {
    // sections stand on an even lattice, each over as many cells as it needs, in the first place it fits in reading order
    const need = list.map((a) => [Math.ceil((a.w + PAD * 2 + 100) / CELL_W), Math.ceil((a.h + PAD * 2 + 160) / CELL_H)]);
    const area = need.reduce((n, [w, h]) => n + w * CELL_W * h * CELL_H, 0);
    const across = Math.max(...need.map(([w]) => w), Math.ceil(Math.sqrt(area * 1.4) / CELL_W));
    const taken = new Set();
    let down = 0;
    const sections = list.map((a, i) => {
      const [w, h] = need[i];
      for (let y = 0; ; y++)
        for (let x = 0; x + w <= across; x++) {
          const cells = Array.from({ length: w * h }, (_, k) => `${x + (k % w)},${y + Math.floor(k / w)}`);
          if (cells.some((c) => taken.has(c))) continue;
          for (const c of cells) taken.add(c);
          down = Math.max(down, y + h);
          return { id: a.id, name: a.name.slice(0, 120), c0: x, c1: x + w - 1, r0: y, r1: y + h - 1, mode: "free" };
        }
    });
    const used = Math.max(...sections.map((s) => s.c1)) + 1;
    const [cols, rows] = [Array(used).fill(CELL_W), Array(down).fill(CELL_H)];
    return kept(grids.length > 1 ? `${name} (${g + 1} of ${grids.length})` : name, sections, { cols, rows }, list.flatMap((a) => a.cards), g ? {} : left);
  });
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "figma";

/** a file, read: its name, its grids, and how to get its pictures */
export function figmaGrids(path, most = 4_000_000) {
  const zip = openZip(path);
  const canvas = zip.bytes("canvas.fig");
  if (!canvas) throw new Error("not a Figma file: there is no canvas in it");
  const figma = readFigma(readCanvas(canvas), { hasPicture: (h) => zip.entries.has(`images/${h}`) });
  let n = 0;
  const uid = (p) => `${p}${++n}`;
  const areas = figma.pages.flatMap((page) => page.areas.map((a, i) => {
    const id = uid("sec");
    return { id, name: figma.pages.length > 1 && i > 0 && page.name !== a.name ? `${page.name}: ${a.name}` : a.name, ...cardsOf(a, figma, id, uid) };
  })).filter((a) => a.cards.length);
  const name = basename(path).replace(/\.(fig|jam)$/i, "");
  return { name, grids: gridsOf(name, areas, figma.left, most), left: figma.left, pictureSize: (h) => zip.entries.get(`images/${h}`)?.size ?? 0, picture: (h) => zip.bytes(`images/${h}`), close: zip.close };
}

const MOST_PICTURE = 4 * 1024 * 1024;
/** pictures made smaller, in the browser the checks already use */
async function shrinker() {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ args: ["--disable-gpu"] });
  const page = await browser.newPage();
  await page.route("http://pictures.invalid/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" }));
  return {
    async shrink(b, mime) {
      await page.unroute("http://pictures.invalid/**");
      await page.route("http://pictures.invalid/**", (route) => (route.request().url().endsWith("/p") ? route.fulfill({ status: 200, contentType: mime, body: b }) : route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" })));
      await page.goto("http://pictures.invalid/");
      const out = await page.evaluate(async (most) => {
        const pic = await createImageBitmap(await (await fetch("/p")).blob());
        for (let side = 3000; side > 400; side *= 0.75) {
          const k = Math.min(1, side / Math.max(pic.width, pic.height));
          const c = new OffscreenCanvas(Math.max(1, Math.round(pic.width * k)), Math.max(1, Math.round(pic.height * k)));
          const ctx = c.getContext("2d");
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(pic, 0, 0, c.width, c.height);
          const blob = await c.convertToBlob({ type: "image/webp", quality: 0.88 });
          if (blob.size > most) continue;
          const bytes = new Uint8Array(await blob.arrayBuffer());
          let s = "";
          for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
          return btoa(s);
        }
        return null;
      }, MOST_PICTURE);
      return out ? Buffer.from(out, "base64") : null;
    },
    close: () => browser.close(),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
  const [file, out] = [args[0], opt("--out")];
  if (!file || file.startsWith("--") || !out) {
    console.error("usage: node scripts/figma.mjs <file.fig | file.jam> --out <folder outside this repository> [--mb 4] [--dry: say what it would make, write nothing]");
    process.exit(2);
  }
  const folder = resolve(out);
  const from = relative(join(dirname(fileURLToPath(import.meta.url)), ".."), folder);
  if (!isAbsolute(from) && !from.startsWith("..")) {
    console.error("the folder is inside this public repository: a company's own drawings never belong there");
    process.exit(2);
  }
  const read = figmaGrids(resolve(file), Number(opt("--mb") ?? 4) * 1e6);
  const dry = args.includes("--dry");
  if (!dry) mkdirSync(folder, { recursive: true });
  let small = null;
  for (const [i, grid] of read.grids.entries()) {
    const base = join(folder, `${slug(read.name)}${read.grids.length > 1 ? `-${i + 1}` : ""}`);
    if (!dry) writeFileSync(`${base}.grid.json`, JSON.stringify(grid));
    let [bytes, large] = [0, 0];
    if (grid.files.length) {
      if (!dry) mkdirSync(`${base}.files`, { recursive: true });
      const index = {};
      for (const h of grid.files) {
        if (dry) {
          const n = read.pictureSize(h);
          bytes += n;
          if (n > 4 * 1024 * 1024) large++;
          continue;
        }
        const to = join(`${base}.files`, h);
        let b = read.picture(h);
        let kind = kindOf(b);
        if (b.length > MOST_PICTURE && kind && kind[2] !== "gif") {
          small ??= await shrinker();
          const less = await small.shrink(b, kind[1]).catch(() => null);
          if (less) [b, kind] = [less, FORMATS[3]];
        }
        index[h] = { name: `${h.slice(0, 10)}.${kind?.[2] ?? "bin"}`, mime: kind?.[1] ?? "application/octet-stream" };
        bytes += b.length;
        if (b.length > MOST_PICTURE) large++;
        writeFileSync(to, b);
      }
      if (!dry) writeFileSync(join(`${base}.files`, "index.json"), JSON.stringify(index, null, 2));
    }
    const kinds = {};
    for (const c of grid.cards) kinds[c.panel ?? (c.line ? "text" : c.kind)] = (kinds[c.panel ?? (c.line ? "text" : c.kind)] ?? 0) + 1;
    const shapes = grid.cards.reduce((a, c) => a + (c.shapes?.length ?? 0), 0);
    console.log(`${basename(base)}: ${grid.sections.length} sections, ${Object.entries(kinds).map(([k, v]) => `${v} ${k}`).join(", ")}; ${shapes} shapes; ${(JSON.stringify(grid).length / 1e6).toFixed(1)} MB; ${grid.files.length} pictures, ${(bytes / 1e6).toFixed(1)} MB${large ? `, ${large} over 4 MiB` : ""}`);
  }
  const left = Object.entries(read.left);
  if (left.length) console.log(`not as they were: ${left.map(([k, v]) => `${v} ${k}`).join("; ")}`);
  await small?.close();
  read.close();
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
