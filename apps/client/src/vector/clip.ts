/**
 * Shapes cut, copied and pasted, in and out of the drawing editor. A copy goes on the computer's clipboard as SVG, so it
 * pastes into another drawing, another program, and onto the grid (as a drawing); and what comes back in may be our own
 * shapes, a card copied on the grid (a drawing, a picture), or any SVG or picture from anywhere.
 */
import { vectorArtFrom, vectorNodesFrom, type MadeArt } from "@foundation/protocol";
import { heldForDrawing } from "../lib/cardClipboard";
import { uploadFile } from "../lib/api";
import { activeBoard } from "../sync/board";
import { shapeId } from "./drawings";
import { drawingAsHanded, type Handed } from "./made";
import { svgDrawing } from "./svgIn";
import { svgNow } from "./svgOut";

/** ours, beside the SVG: whole shapes, with words as words and groups as they were */
export const SHAPES_TYPE = "application/x-foundation-shapes";

let held: { text: string; shapes: string } | null = null;
/** put shapes on the clipboard: in a copy event, or asked for by a menu */
export function copyShapes(h: Handed, data?: DataTransfer | null) {
  held = { text: svgNow(h.nodes, { w: h.w, h: h.h }), shapes: JSON.stringify({ board: activeBoard()?.boardId ?? "", ...h }) };
  if (!data) return void navigator.clipboard?.writeText(held.text).catch(() => {});
  data.setData("text/plain", held.text);
  try {
    data.setData(SHAPES_TYPE, held.shapes);
  } catch {
    /* an engine without a page's own types: the words are matched to what is held here */
  }
}

export function shapesFrom(text: string): Handed | null {
  try {
    const v = JSON.parse(text) as { board?: string; nodes?: unknown; w?: unknown; h?: unknown };
    const art = vectorArtFrom(v);
    let nodes = vectorNodesFrom(v.nodes);
    // a picture is a file of the grid it came from: on another it would be a card nobody can open
    if (v.board !== (activeBoard()?.boardId ?? "")) nodes = nodes.filter((n, _, all) => { const own = n.ink ? all.find((k) => k.id === n.in) : n; return own?.type !== "image" && !own?.fills?.some((f) => f.kind === "image"); });
    return nodes.length ? { nodes, w: art.w, h: art.h } : null;
  } catch {
    return null;
  }
}

/** an SVG's shapes, with the pictures inside it kept as files of this grid */
export async function handedFromSvg(svg: string, name = "picture"): Promise<Handed | null> {
  const read = svgDrawing(svg, shapeId);
  if (!read?.nodes.length) return null;
  const board = activeBoard()?.boardId ?? "company";
  const files = new Map<string, string>();
  for (const p of read.pictures) {
    const comma = p.src.indexOf(",");
    const type = p.src.slice(5, p.src.indexOf(";"));
    const bytes = Uint8Array.from(atob(p.src.slice(comma + 1)), (c) => c.charCodeAt(0));
    const up = await uploadFile(new File([bytes], `${name}.${type.split("/")[1] ?? "png"}`, { type }), board).catch(() => null);
    if (up) files.set(p.id, new URL(up.url, location.origin).pathname);
  }
  const nodes = read.nodes.flatMap((n) => (n.type !== "image" ? [n] : files.has(n.id) ? [{ ...n, fills: [{ kind: "image" as const, src: files.get(n.id)!, fit: "contain" as const }] }] : []));
  return drawingAsHanded(nodes, read.art);
}
/** a picture's file, kept on this grid, as something to put in a drawing */
export async function handedFromFile(f: File): Promise<MadeArt | null> {
  if (f.type === "image/svg+xml" || /\.svg$/i.test(f.name)) {
    const h = await handedFromSvg(await f.text(), f.name.replace(/\.svg$/i, ""));
    if (h) return h;
  }
  if (!f.type.startsWith("image/")) return null;
  const size = await createImageBitmap(f).then((b) => ({ w: b.width, h: b.height }), () => null);
  if (!size) return null;
  const up = await uploadFile(f, activeBoard()?.boardId ?? "company");
  return { src: new URL(up.url, location.origin).pathname, ...size };
}
export const asHanded = (a: MadeArt): Handed | null =>
  "nodes" in a ? a : "src" in a ? { w: a.w, h: a.h, nodes: [{ id: "p", type: "image", at: 0, x: 0, y: 0, w: a.w, h: a.h, name: "Picture", fills: [{ kind: "image", src: a.src, fit: "cover" }] }] } : null;

/** what a paste holds, whichever way it came */
export async function pasted(data: { text: string; shapes?: string; files?: readonly File[]; marker?: string }): Promise<MadeArt | null> {
  const own = data.shapes || (held && data.text === held.text ? held.shapes : "");
  if (own) {
    const h = shapesFrom(own);
    if (h) return h;
  }
  const card = heldForDrawing(data.marker || data.text);
  if (card) {
    if (card.kind === "shapes") return drawingAsHanded(card.nodes, vectorArtFrom(card.art));
    return { src: card.src, w: card.w, h: card.h };
  }
  const file = data.files?.find((f) => f.type.startsWith("image/"));
  if (file) return handedFromFile(file);
  if (/^\s*(<\?xml|<!--|<svg|<!DOCTYPE svg)/i.test(data.text) && data.text.includes("<svg")) return handedFromSvg(data.text);
  return null;
}
/** the same, asked for from a menu: the browser may ask the person first */
export async function fromClipboard(): Promise<MadeArt | null> {
  let text = "";
  const files: File[] = [];
  try {
    for (const item of await navigator.clipboard.read()) {
      const pic = item.types.find((t) => t.startsWith("image/"));
      if (pic) files.push(new File([await item.getType(pic)], "Pasted picture", { type: pic }));
      if (item.types.includes("text/plain")) text = await (await item.getType("text/plain")).text();
    }
  } catch {
    text = await navigator.clipboard.readText().catch(() => "");
  }
  return pasted({ text, files, marker: undefined });
}
