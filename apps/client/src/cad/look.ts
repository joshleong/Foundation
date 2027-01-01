/**
 * How a CAD card draws its part, and what the drawing found out about it.
 *
 * The look is this device's choice for that card (a way of looking, not part of the board: one person's X-ray
 * is nobody else's business), kept in localStorage by the card's id. The facts (size, triangles) are learnt when
 * the part is read (CadPreview.tsx) and shown, and sent down a wire, by its tray (panels/FileTray.tsx).
 */

import { useSyncExternalStore } from "react";
import type { PartTone } from "@foundation/protocol";

/** the token a part is drawn in for how it stands on its checklists */
export const TONE_TOKEN: Record<PartTone, string> = { fail: "--color-bad", pass: "--color-ok", open: "--color-warn" };

/** CAD: shaded with its feature edges in ink (the default, as a CAD package draws it); the others as named */
export type CadLook = "cad" | "shaded" | "lines" | "xray";

export const CAD_LOOKS: Array<{ id: CadLook; label: string; tip: string }> = [
  { id: "cad", label: "CAD", tip: "CAD: shaded, with its edges" },
  { id: "shaded", label: "Shaded", tip: "Shaded: no edges" },
  { id: "lines", label: "Lines", tip: "Lines: edges only, as a drawing" },
  { id: "xray", label: "X-ray", tip: "X-ray: see-through, every edge" },
];

export interface CadFacts {
  /** x × y × z, in the file's units */
  size: { x: number; y: number; z: number };
  units: "mm" | "as exported";
  triangles: number;
  /** how many parts a person would count in it (assembly.ts), and whether its file carries a motion to play */
  parts?: number;
  moves?: boolean;
}

/** which way a part stands when nobody has said: CAD's z, or a mesh's y */
export const usualUp = (units: CadFacts["units"]) => (units === "mm" ? ("+z" as const) : ("+y" as const));

const KEY = "foundation.cad-look.";
const listeners = new Set<() => void>();
const facts = new Map<string, CadFacts>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function cadLook(id: string): CadLook {
  try {
    const v = localStorage.getItem(KEY + id);
    if (v && CAD_LOOKS.some((l) => l.id === v)) return v as CadLook;
  } catch {
    /* storage refused: the default */
  }
  return "cad";
}

export function setCadLook(id: string, look: CadLook) {
  try {
    localStorage.setItem(KEY + id, look);
  } catch {
    /* kept for this page only */
  }
  emit();
}

export function useCadLook(id: string): CadLook {
  return useSyncExternalStore(subscribe, () => cadLook(id));
}

export function setCadFacts(id: string, f: CadFacts) {
  facts.set(id, f);
  emit();
}

export function useCadFacts(id: string): CadFacts | undefined {
  return useSyncExternalStore(subscribe, () => facts.get(id));
}

/** a length as a pill says it: whole when it is large, a decimal or two when it is small */
export const lengthText = (v: number) => (v >= 20 ? Math.round(v).toLocaleString() : v >= 1 ? v.toFixed(1).replace(/\.0$/, "") : String(Number(v.toPrecision(2))));
/** "120 × 80 × 42 mm" */
export const sizeText = (f: CadFacts) => `${lengthText(f.size.x)} × ${lengthText(f.size.y)} × ${lengthText(f.size.z)}${f.units === "mm" ? " mm" : ""}`;
/** "12", "2,184", "48k", "1.2M": a count short enough for a pill */
export const countText = (n: number) => (n < 10_000 ? n.toLocaleString() : n < 999_500 ? `${Math.round(n / 1000)}k` : `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`);
