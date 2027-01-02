/** How each brush is set: this person's own, kept on this device. */
import { useSyncExternalStore } from "react";
import { BRUSHES, VECTOR_INK, type Brush } from "@foundation/protocol";
import { BRUSH } from "./brush";

export interface BrushSet {
  brush: Brush;
  color: string;
  /** each brush's own width, as a share of the sheet's longer side, and how much of it shows */
  of: Record<Brush, { size: number; a: number }>;
  /** the rubber's width; it rubs with the brush in hand */
  rub: number;
}
const KEY = "foundation.drawing.brush";
const START: BrushSet = { brush: "bristle", color: VECTOR_INK, of: Object.fromEntries(BRUSHES.map((b) => [b, { size: BRUSH[b].size, a: BRUSH[b].a }])) as BrushSet["of"], rub: 0.04 };
/** the narrowest and the widest a brush goes, as shares of the sheet */
export const WIDTHS: [number, number] = [0.001, 0.4];

const share = (v: unknown, [min, max]: readonly [number, number], or: number) => (typeof v === "number" && v >= min && v <= max ? v : or);
/** what was kept, each part of it read for itself */
export function brushSetFrom(v: unknown): BrushSet {
  const r = (v && typeof v === "object" ? v : {}) as Partial<BrushSet>;
  return {
    brush: BRUSHES.find((b) => b === r.brush) ?? START.brush,
    color: typeof r.color === "string" && /^#[0-9a-f]{6}$/.test(r.color) ? r.color : START.color,
    of: Object.fromEntries(BRUSHES.map((b) => [b, { size: share(r.of?.[b]?.size, WIDTHS, START.of[b].size), a: share(r.of?.[b]?.a, [0.01, 1], START.of[b].a) }])) as BrushSet["of"],
    rub: share(r.rub, WIDTHS, START.rub),
  };
}
let now: BrushSet | null = null;
const told = new Set<() => void>();
export function brushSet(): BrushSet {
  if (now) return now;
  try {
    return (now = brushSetFrom(JSON.parse(localStorage.getItem(KEY) ?? "null")));
  } catch {
    return (now = START);
  }
}
export function setBrush(to: Partial<BrushSet>) {
  now = { ...brushSet(), ...to };
  try {
    localStorage.setItem(KEY, JSON.stringify(now));
  } catch {
    /* a private window: it holds until the window goes */
  }
  told.forEach((f) => f());
}
export const useBrushSet = () => useSyncExternalStore((f) => (told.add(f), () => told.delete(f)), brushSet);
/** the width in hand, and setting it: the rubber's own, or the brush's */
export const widthOf = (s: BrushSet, rub: boolean) => (rub ? s.rub : s.of[s.brush].size);
export const withWidth = (s: BrushSet, rub: boolean, size: number): Partial<BrushSet> => {
  const v = Math.min(WIDTHS[1], Math.max(WIDTHS[0], size));
  return rub ? { rub: v } : { of: { ...s.of, [s.brush]: { ...s.of[s.brush], size: v } } };
};
