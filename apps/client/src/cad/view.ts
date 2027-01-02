/**
 * How this device looks at each CAD card's part: where from, which way it stands, where it is cut, and the pen in
 * hand. A way of looking is this device's (DESIGN §5 Card chrome 10): kept in localStorage by the card's id, never on
 * the board. What is drawn on the part is the board's (protocol cadnotes.ts).
 *
 * The stage (CadPreview.tsx) and the tray under the card (CadTools.tsx) both read and write it. The camera changes every
 * frame while the part turns, so nothing that renders subscribes to it: `onCadView` is for drawing by hand.
 */
import { useSyncExternalStore } from "react";
import { CAD_NOTE_INKS, type CadNoteInk } from "@foundation/protocol";
import { between, ease, HOME, moved, AXES, type AxisEnd, type Cam, type Vec3 } from "./camera";
import { clampCut, type Cut } from "./section";

export interface CadView {
  cam: Cam;
  /** which way the part stands; null: as its file kind says (a STEP's z, a mesh's y) */
  up: AxisEnd | null;
  cut: Cut | null;
  /** what is drawn on it is put away here */
  notesOff: boolean;
  /** how far its parts are pulled from each other: 0 together … 1 (assembly.ts) */
  apart: number;
  /** the parts put away, by their keys */
  hidden: readonly string[];
  /** its parts are named down its sides */
  labels: boolean;
  /** its parts wear what the checklists that name it say of them (rules.ts) */
  rules: boolean;
}
export type CadTool = "turn" | "pen" | "text" | "move" | "erase";
export interface CadHand {
  /** which tool's line shows in the tray: the cut's, the pen's, the parts', the measure's, or none of them */
  open: "cut" | "note" | "parts" | "measure" | null;
  tool: CadTool;
  ink: CadNoteInk;
  /** the note picked with Move: its bar stands beside it */
  picked: string | null;
  /** the part that is picked, and the one shown alone, by their keys */
  part: string | null;
  only: string | null;
  /** it moves by itself: turning slowly, or playing the motion its file carries. Started by a press, never kept */
  motion: "turn" | "play" | null;
  /** the points being measured between: none, one or two, in the file's coordinates */
  rule: readonly Vec3[];
}

const KEY = "foundation.cad-view.";
const views = new Map<string, CadView>();
const hands = new Map<string, CadHand>();
const viewFns = new Map<string, Set<() => void>>();
const handFns = new Set<() => void>();
const START: CadView = { cam: HOME, up: null, cut: null, notesOff: false, apart: 0, hidden: [], labels: false, rules: false };
const IDLE: CadHand = { open: null, tool: "pen", ink: CAD_NOTE_INKS[0], picked: null, part: null, only: null, motion: null, rule: [] };

const isEnd = (v: unknown): v is AxisEnd => typeof v === "string" && /^[+-][xyz]$/.test(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** a kept view, read as untrusted (an older build, a hand-edited store): each part that isn't one is the default */
export function parseView(raw: string | null): CadView {
  if (!raw) return START;
  try {
    const v = JSON.parse(raw) as { cam?: Partial<Cam>; up?: unknown; cut?: Partial<Cut> | null; notesOff?: unknown; apart?: unknown; hidden?: unknown; labels?: unknown; rules?: unknown };
    const cam = v.cam && (["yaw", "pitch", "zoom", "panX", "panY", "lens"] as const).every((k) => num(v.cam![k])) ? moved(v.cam as Cam, { lens: v.cam.lens! >= 0.5 ? 1 : 0 }) : HOME;
    const c = v.cut;
    const cut = c && (AXES as readonly unknown[]).includes(c.axis) && num(c.at) ? { axis: c.axis!, at: clampCut(c.at), flip: c.flip === true, fill: c.fill !== false } : null;
    return { cam, up: isEnd(v.up) ? v.up : null, cut, notesOff: v.notesOff === true, apart: num(v.apart) ? Math.min(1, Math.max(0, v.apart)) : 0, hidden: Array.isArray(v.hidden) ? v.hidden.filter((k): k is string => typeof k === "string").slice(0, 400) : [], labels: v.labels === true, rules: v.rules === true };
  } catch {
    return START;
  }
}

export function cadView(id: string): CadView {
  let v = views.get(id);
  if (!v) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(KEY + id);
    } catch {
      /* storage refused: the default */
    }
    views.set(id, (v = parseView(raw)));
  }
  return v;
}

const saves = new Map<string, ReturnType<typeof setTimeout>>();
export function setCadView(id: string, patch: Partial<CadView>) {
  views.set(id, { ...cadView(id), ...patch });
  viewFns.get(id)?.forEach((fn) => fn());
  // kept once it rests, not on every frame of a turn
  clearTimeout(saves.get(id));
  saves.set(
    id,
    setTimeout(() => {
      saves.delete(id);
      const { cam, ...rest } = cadView(id);
      const r = (n: number) => Math.round(n * 1e4) / 1e4;
      try {
        localStorage.setItem(KEY + id, JSON.stringify({ ...rest, cam: { yaw: r(cam.yaw), pitch: r(cam.pitch), zoom: r(cam.zoom), panX: r(cam.panX), panY: r(cam.panY), lens: cam.lens } }));
      } catch {
        /* kept for this page only */
      }
    }, 400),
  );
}
export const moveCam = (id: string, by: Partial<Cam>) => setCadView(id, { cam: moved(cadView(id).cam, by) });

/** hear every change of a card's view, every frame while it turns */
export function onCadView(id: string, fn: () => void) {
  let s = viewFns.get(id);
  if (!s) viewFns.set(id, (s = new Set()));
  s.add(fn);
  return () => void s.delete(fn);
}
/** one part of the view, for what renders (never the camera) */
export function useCadView<K extends Exclude<keyof CadView, "cam">>(id: string, key: K): CadView[K] {
  return useSyncExternalStore((fn) => onCadView(id, fn), () => cadView(id)[key]);
}
/** perspective (true) or parallel: the lens it is going to, so a glide renders once */
export function useCadLens(id: string): boolean {
  return useSyncExternalStore((fn) => onCadView(id, fn), () => (glides.get(id)?.to ?? cadView(id).cam).lens >= 0.5);
}

// ---------- a glide from one view to another ----------

const GLIDE_MS = 420;
const glides = new Map<string, { to: Cam; raf: number }>();

/** go to a view along the shortest way, 0.42 s (at once with reduced motion); a hand on the part stops it */
export function glideTo(id: string, to: Partial<Cam>) {
  const from = cadView(id).cam;
  const end = moved(glides.get(id)?.to ?? from, to);
  stopGlide(id);
  if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return setCadView(id, { cam: end });
  const t0 = performance.now();
  const g = { to: end, raf: 0 };
  glides.set(id, g);
  const tick = () => {
    const k = Math.min(1, (performance.now() - t0) / GLIDE_MS);
    if (k < 1) g.raf = requestAnimationFrame(tick);
    else glides.delete(id);
    setCadView(id, { cam: k < 1 ? between(from, end, ease(k)) : end });
  };
  g.raf = requestAnimationFrame(tick);
}
/** pull the parts apart, or put them together, in the time a glide takes (at once with reduced motion) */
const pulls = new Map<string, number>();
export function pullTo(id: string, to: number) {
  cancelAnimationFrame(pulls.get(id) ?? 0);
  pulls.delete(id);
  const from = cadView(id).apart;
  if (from === to) return;
  if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return setCadView(id, { apart: to });
  const t0 = performance.now();
  const tick = () => {
    const k = Math.min(1, (performance.now() - t0) / GLIDE_MS);
    if (k < 1) pulls.set(id, requestAnimationFrame(tick));
    else pulls.delete(id);
    setCadView(id, { apart: k < 1 ? from + (to - from) * ease(k) : to });
  };
  pulls.set(id, requestAnimationFrame(tick));
}
export const gliding = (id: string) => glides.has(id) || pulls.has(id);
/** where the part is going, or is */
export const camGoal = (id: string) => glides.get(id)?.to ?? cadView(id).cam;
export function stopGlide(id: string) {
  const g = glides.get(id);
  if (!g) return;
  cancelAnimationFrame(g.raf);
  glides.delete(id);
  // a lens is never left half way
  setCadView(id, { cam: { ...cadView(id).cam, lens: g.to.lens } });
}

// ---------- the tool in hand ----------

export const cadHand = (id: string): CadHand => hands.get(id) ?? IDLE;
export function setCadHand(id: string, patch: Partial<CadHand>) {
  hands.set(id, { ...cadHand(id), ...patch });
  handFns.forEach((fn) => fn());
}
export function useCadHand(id: string): CadHand {
  return useSyncExternalStore(
    (fn) => {
      handFns.add(fn);
      return () => void handFns.delete(fn);
    },
    () => cadHand(id),
  );
}
