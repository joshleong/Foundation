/** Making a drawing on the grid, and which one is open in the editor (VectorEditor.tsx). */
import { useSyncExternalStore } from "react";
import { VECTOR_ART, VECTOR_FILL, VECTOR_INK, VECTOR_SWATCHES, type VectorArt, type VectorNode } from "@foundation/protocol";
import { fetchFile, uploadFile } from "../lib/api";
import { addPanel, getObject, getState, placeAtWorld, sectionAtWorld, uid, type MediaMeta, type PanelMeta } from "../state/store";
import { getUi, toast } from "../state/ui";
import { activeBoard } from "../sync/board";
import { svgDrawing } from "./svgIn";

let open: string | null = null;
const listeners = new Set<() => void>();
export function openDrawing(id: string | null) {
  open = id;
  for (const l of listeners) l();
}
export const useOpenDrawing = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => open);

export const shapeId = () => uid("v");

/** how large a drawing stands on the grid: its own size, brought into what a card can be */
export function cardSizeOf(art: VectorArt): { w: number; h: number } {
  const k = Math.min(1600 / art.w, 1200 / art.h, Math.max(1, 240 / Math.max(art.w, art.h)));
  return { w: Math.max(48, Math.round(art.w * k)), h: Math.max(32, Math.round(art.h * k)) };
}

export function makeDrawing(sectionId: string, name: string, art: VectorArt, nodes: readonly VectorNode[], opts: { focus?: boolean; at?: Partial<Pick<PanelMeta, "x" | "y" | "float" | "w" | "h">> } = {}): PanelMeta {
  const card = addPanel(sectionId, { panel: "vector", name, art, ...cardSizeOf(art), ...opts.at }, { focus: opts.focus });
  activeBoard()?.putVectors(card.id, nodes, [], false);
  return card;
}

let tab: "ai" | null = null;
/** the side panel's tab a drawing was opened for, once (a picture's own "Change with AI") */
export function takeTab() {
  const t = tab;
  tab = null;
  return t;
}
let hand: "brush" | null = null;
/** the tool a drawing was opened with in hand, once ("Paint on it") */
export function takeHand() {
  const h = hand;
  hand = null;
  return h;
}

let start: string | null = null;
/** the plugin a new drawing was asked for with, once: the side panel takes it and draws (PluginPanel.tsx) */
export function takeStart(): string | null {
  const s = start;
  start = null;
  return s;
}
export const hasStart = () => start !== null;
/** what the command bar offers as a card of its own: a drawing that starts with one of the plugins Foundation comes with */
export const MADE_CARDS: ReadonlyArray<{ id: string; name: string; hint: string }> = [
  { id: "foundation.menu", name: "Menu", hint: "a menu or a board, from lines typed or a table on this grid" },
  { id: "foundation.label", name: "Label", hint: "for a coffee bag, a wine bottle, a jar: at its real size, seen on the thing" },
  { id: "foundation.drink-card", name: "Drink card", hint: "the card served beside one coffee, tea or wine" },
  { id: "foundation.pattern", name: "Pattern", hint: "cloth and paper that repeat without a seam" },
];

/** a new drawing, open: a white sheet to draw on, or what a plugin draws */
export function newDrawing(sectionId: string, made?: { id: string; name: string }) {
  start = made?.id ?? null;
  const sheet: VectorNode = { id: shapeId(), type: "rect", name: "Sheet", at: 0, x: 0, y: 0, w: VECTOR_ART.w, h: VECTOR_ART.h, fills: [{ kind: "solid", color: VECTOR_SWATCHES[1] }] };
  openDrawing(makeDrawing(sectionId, made?.name ?? "Drawing", VECTOR_ART, [sheet]).id);
}

/** a data address as its bytes (the app's own rules don't let a page fetch one) */
function bytesOf(src: string): Blob {
  const at = src.indexOf(",");
  return new Blob([Uint8Array.from(atob(src.slice(at + 1)), (c) => c.charCodeAt(0))], { type: src.slice(5, src.indexOf(";")) });
}

const leftWords = (left: Record<string, number>) => Object.entries(left).map(([k, n]) => `${n} ${k}`).join(", ");

/** an SVG's text as a drawing in a section; null when there is nothing in it to edit */
export async function drawingFromSvg(sectionId: string, name: string, svg: string, opts: { focus?: boolean } = {}): Promise<PanelMeta | null> {
  const read = svgDrawing(svg, shapeId);
  if (!read?.nodes.length) return null;
  const board = activeBoard()?.boardId ?? "company";
  const files = new Map<string, string>();
  for (const p of read.pictures) {
    try {
      const blob = bytesOf(p.src);
      files.set(p.id, (await uploadFile(new File([blob], `${name}.${blob.type.split("/")[1] ?? "png"}`, { type: blob.type }), board)).url);
    } catch {
      read.left["picture that wouldn't upload"] = (read.left["picture that wouldn't upload"] ?? 0) + 1;
    }
  }
  const nodes = read.nodes.flatMap((n): VectorNode[] => (n.type !== "image" ? [n] : files.has(n.id) ? [{ ...n, fills: [{ kind: "image", src: new URL(files.get(n.id)!, location.origin).pathname, fit: "contain" }] }] : []));
  const card = makeDrawing(sectionId, name.replace(/\.svg$/i, ""), read.art, nodes, opts);
  if (Object.keys(read.left).length) toast(`${card.name} is a drawing now. Left out: ${leftWords(read.left)}.`, "warn");
  return card;
}

/** shapes pasted on the grid, as a drawing where the pointer is, or in the section in use */
export async function drawingFromPaste(text: string, shapes: string, at: { x: number; y: number } | null) {
  const sec = (at && sectionAtWorld(at.x, at.y)?.id) || getState().activeSectionId;
  if (!sec || !getState().sections[sec]) return toast("Point at a section, then paste", "warn");
  const { pasted } = await import("./clip");
  const got = await pasted({ text, shapes }).catch(() => null);
  if (!got || !("nodes" in got)) return toast("There is nothing in that SVG to draw", "warn");
  const card = makeDrawing(sec, "Pasted shapes", { w: got.w, h: got.h }, got.nodes, { focus: !at });
  if (at) placeAtWorld(card.id, at.x, at.y);
}

/** an SVG file's card as a drawing beside it (the file stays) */
export async function drawingFromFile(card: PanelMeta) {
  if (!card.fileId) return;
  try {
    const made = await drawingFromSvg(card.sectionId, card.name, await (await fetchFile(`/files/${card.fileId}`)).text());
    if (made) openDrawing(made.id);
    else toast(`${card.name} has no shapes to edit`, "warn");
  } catch {
    toast(`${card.name} couldn't be read`, "bad");
  }
}
export const isSvgFile = (p: Pick<PanelMeta, "panel" | "name" | "mime" | "fileId">) => p.panel === "file" && !!p.fileId && (p.mime === "image/svg+xml" || /\.svg$/i.test(p.name));

/** a picture's card as a drawing beside it: an SVG by its shapes, any other as a picture to draw over */
export async function drawingFromMedia(id: string, pic: { src: string; name: string }, to?: "ai" | "brush") {
  tab = to === "ai" ? "ai" : null;
  hand = to === "brush" ? "brush" : null;
  const o = getObject(id);
  if (o && /\.svg$/i.test(pic.name)) {
    try {
      const made = await drawingFromSvg(o.sectionId, pic.name, await (await fetchFile(pic.src)).text());
      if (made) return openDrawing(made.id);
    } catch {
      /* not shapes it can read: it goes in as the picture it is */
    }
  }
  drawingFromPicture(id, pic.src);
}

/** a picture as a drawing beside it, to put words and shapes on (the picture's card stays) */
export function drawingFromPicture(id: string, src: string) {
  const o = getObject(id) as MediaMeta | null;
  if (!o || getUi().role === "viewer" || !src.startsWith("/files/")) return;
  const go = (w: number, h: number) => {
    const art = { w, h };
    const picture: VectorNode = { id: shapeId(), type: "image", name: o.name, at: 0, x: 0, y: 0, w, h, fills: [{ kind: "image", src: src.split("?")[0]!, fit: "cover" }] };
    if (getState().sections[o.sectionId]) openDrawing(makeDrawing(o.sectionId, o.name.replace(/\.\w{2,5}$/, ""), art, [picture]).id);
  };
  const img = new Image();
  img.onload = () => go(img.naturalWidth || o.w, img.naturalHeight || o.h);
  img.onerror = () => go(o.w, o.h);
  img.src = src;
}

export const DEFAULT_LOOK = { fills: [{ kind: "solid" as const, color: VECTOR_FILL }], line: { paints: [{ kind: "solid" as const, color: VECTOR_INK }], w: 2 }, ink: [{ kind: "solid" as const, color: VECTOR_INK }] };
