/**
 * How a CAD card draws its part, and what the drawing found out about it.
 *
 * The look is this device's choice for that card (a way of looking, not part of the board: one person's X-ray
 * is nobody else's business), kept in localStorage by the card's id. The facts (size, triangles) are learnt when
 * the part is read (CadPreview.tsx) and shown, and sent down a wire, by its tray (panels/FileTray.tsx).
 */

import { useSyncExternalStore } from "react";

/** CAD: shaded with its feature edges in ink (the default, as a CAD package draws it); the others as named */
export type CadLook = "cad" | "shaded" | "lines" | "xray";

export const CAD_LOOKS: Array<{ id: CadLook; label: string; tip: string }> = [
  { id: "cad", label: "CAD", tip: "Shaded, its edges and outline drawn in ink: as a CAD package shows it" },
  { id: "shaded", label: "Shaded", tip: "Lit and shaded, no edges: its form" },
  { id: "lines", label: "Lines", tip: "Its edges and outline alone, hidden lines removed: as a drawing" },
  { id: "xray", label: "X-ray", tip: "See-through, every edge: what is inside it" },
];

export interface CadFacts {
  /** x × y × z, in the file's units */
  size: { x: number; y: number; z: number };
  units: "mm" | "as exported";
  triangles: number;
}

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

/** "120 × 80 × 42 mm" */
export function sizeText(f: CadFacts) {
  return `${Math.round(f.size.x)} × ${Math.round(f.size.y)} × ${Math.round(f.size.z)}${f.units === "mm" ? " mm" : ""}`;
}
