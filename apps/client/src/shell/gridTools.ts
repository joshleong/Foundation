/**
 * The grid's toolbar (2026-12-10, Josh: "the main bar or pill in the middle should be the primitives that you can add,
 * and some of the tools that you can use … this bar should have a default but be customizable. it should also have a
 * favorite picked tools portion on the right, and a dynamic contextual tool section on the left that adapts depending
 * on what level you are zoomed in on, and what you are selecting on the canvas as well").
 *
 * Four runs on one pill, drawn by GridToolbar.tsx:
 *
 *   [ what fits what you have: the level you're at, what's picked ] | [ the bar: what you add ] | [ your favourites ] | [ the view ]
 *
 * The bar and the favourites are this person's, kept on this computer (localStorage), each a list of `ToolId`s; the
 * bar starts as `DEFAULT_BAR`. What's on the left is worked out from the place, never stored (`contextTools`).
 * Everything a tool adds goes into the section in use, as the section's own tools and its right-click do.
 */

import { useSyncExternalStore } from "react";
import { addSectionAs } from "../components/SectionStartPicker";
import { FLOWFORM } from "../backend/line";
import { toggleFullscreen } from "../lib/cardUse";
import { sectionStartDefault } from "../lib/sectionStart";
import { openNeuron } from "../neuron/open";
import { openNoteRecorder } from "../notes/open";
import {
  addNote,
  addPanel,
  addText,
  cardPlace,
  createMap,
  createTable,
  getObject,
  isGridSection,
  isPanel,
  leafSection,
  requestSnap,
  setActiveSection,
  setObjectPlace,
  setSectionChrome,
  setSectionMode,
  setObjectSide,
  sideOf,
  modeOf,
  sectionById,
  type AnyObject,
} from "../state/store";
import type { SectionMode } from "@foundation/protocol";
import { SECTION_MODE_INFO } from "../lib/sectionModes";
import { setUi } from "../state/ui";

export type ToolId = "note" | "text" | "table" | "map" | "media" | "voice" | "app" | "slack" | "huddle";

export interface GridTool {
  id: ToolId;
  /** its name, in the customise menu and on roll-over */
  label: string;
  tip: string;
  /** what its tag over the bar says, where the tip is too long for one */
  tag?: string;
  glyph: string;
  run(sectionId: string): void;
}

/** the section's hidden file picker (SectionView.tsx): the open dialog, for the section in use */
function pickFiles(sectionId: string) {
  document.querySelector<HTMLInputElement>(`.section-card[data-section-id="${CSS.escape(sectionId)}"] > input[type="file"]`)?.click();
}

export const GRID_TOOLS: Record<ToolId, GridTool> = {
  note: { id: "note", label: "Note", tip: "Add a note", glyph: "¶", run: (id) => void addNote(id) },
  text: { id: "text", label: "Text", tip: "Add text", glyph: "T", run: (id) => void addText(id) },
  table: { id: "table", label: "Table", tip: "Add a table", glyph: "⊞", run: (id) => void createTable(id) },
  map: { id: "map", label: "Map", tip: "Add a map", glyph: "◍", run: (id) => void createMap(id) },
  media: { id: "media", label: "Image or file", tip: "Upload an image, a video or a file", tag: "Add an image or file", glyph: "⇪", run: pickFiles },
  voice: { id: "voice", label: "Voice note", tip: "Record a voice or video note", glyph: "◉", run: (id) => openNoteRecorder(id) },
  app: {
    id: "app",
    label: "App or page",
    tip: "Open an app, a site or a link here",
    tag: "Open an app or page",
    glyph: "◳",
    run: (id) => {
      setActiveSection(id);
      setUi({ command: true });
    },
  },
  slack: { id: "slack", label: "Slack channel", tip: "Add a Slack channel", glyph: "#", run: (id) => void addPanel(id, { panel: "slack", name: "Slack" }) },
  huddle: { id: "huddle", label: "Huddle", tip: "Add a huddle: a video portal here", glyph: "◐", run: (id) => void addPanel(id, { panel: "huddle", name: "Huddle" }) },
};
export const TOOL_IDS = Object.keys(GRID_TOOLS) as ToolId[];

/** what the bar holds until a person changes it */
// a Text is not on it (2026-12-12, Josh: "I don't think it should be a top level item on the bottom bar, but something in
// the context menu"): it is on the section's right-click, and a person can still put it on their bar
export const DEFAULT_BAR: ToolId[] = ["note", "table", "media", "map", "app", "slack"];

// ---------------------------------------------------------------- this person's bar, kept on this computer

export interface ToolbarPrefs {
  bar: ToolId[];
  favs: ToolId[];
}
const KEY = "foundation-toolbar";
const known = (ids: unknown): ToolId[] => (Array.isArray(ids) ? ids.filter((x): x is ToolId => typeof x === "string" && x in GRID_TOOLS) : []);

/** read untrusted: what isn't a tool is dropped, and a missing bar is the default */
export function parsePrefs(raw: string | null): ToolbarPrefs {
  try {
    const v = raw ? (JSON.parse(raw) as Partial<Record<keyof ToolbarPrefs, unknown>>) : null;
    return { bar: v && Array.isArray(v.bar) ? [...new Set(known(v.bar))] : [...DEFAULT_BAR], favs: v ? [...new Set(known(v.favs))] : [] };
  } catch {
    return { bar: [...DEFAULT_BAR], favs: [] };
  }
}

let prefs: ToolbarPrefs = parsePrefs(typeof localStorage === "undefined" ? null : localStorage.getItem(KEY));
const listeners = new Set<() => void>();
function save(next: ToolbarPrefs) {
  prefs = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: kept for this window */
  }
  for (const l of listeners) l();
}
export function useToolbar(): ToolbarPrefs {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => prefs,
  );
}
export const getToolbar = () => prefs;
/** on the bar or off it; a tool comes back where it was in the default order */
export function toggleOnBar(id: ToolId) {
  const on = prefs.bar.includes(id);
  save({ ...prefs, bar: on ? prefs.bar.filter((x) => x !== id) : TOOL_IDS.filter((x) => x === id || prefs.bar.includes(x)) });
}
export function toggleFav(id: ToolId) {
  const on = prefs.favs.includes(id);
  save({ ...prefs, favs: on ? prefs.favs.filter((x) => x !== id) : [...prefs.favs, id] });
}
export function resetToolbar() {
  save({ bar: [...DEFAULT_BAR], favs: [] });
}

// ---------------------------------------------------------------- what fits the place: the left of the pill

/** where you are: how far out the camera is, the level picked (store.focusLevel) and what is picked */
export interface ToolPlace {
  far: boolean;
  level: "grid" | "section" | "object";
  sectionId: string;
  objectId: string | null;
  viewer: boolean;
  /** the mode of the section in use (protocol SectionDoc.mode), and whether an app fills it */
  mode?: SectionMode;
  hosted?: boolean;
}
export interface PlaceTool {
  id: string;
  label: string;
  glyph: string;
  on?: boolean;
  run(): void;
}

export type CardKind = "note" | "table" | "map" | "media" | "app";
export function kindOf(o: AnyObject): CardKind {
  return isPanel(o) ? "app" : "cols" in o ? "table" : "sourceTableId" in o ? "map" : "text" in o ? "note" : "media";
}

/**
 * The tools that fit the place, as a table from where you are: far out, the grid's own (a section, the whole of it);
 * a section in use, its tools and its neuron view; a card picked, where it lies and what's on it. A viewer gets the
 * ones that change nothing.
 */
export function contextTools(p: ToolPlace): PlaceTool[] {
  const o = p.level === "object" && p.objectId ? getObject(p.objectId) : null;
  if (o && !p.far) {
    const id = o.id;
    // a single card is set apart from the others only in a Grid section; in Flow it is pinned to a side instead
    const mode = modeOf(sectionById(o.sectionId));
    const lies = cardPlace(o);
    const side = sideOf(o);
    const out: PlaceTool[] = [];
    if (!p.viewer && !o.pinned && mode === "flow")
      out.push(
        { id: "pin-left", label: side === "left" ? "Unpin from the left: back into the flow" : "Pin left: at the section's left edge while the rest scrolls", glyph: "◧", on: side === "left", run: () => setObjectSide(id, side === "left" ? null : "left") },
        { id: "pin-right", label: side === "right" ? "Unpin from the right: back into the flow" : "Pin right: at the section's right edge while the rest scrolls", glyph: "◨", on: side === "right", run: () => setObjectSide(id, side === "right" ? null : "right") },
      );
    if (!p.viewer && !o.pinned && mode === "grid")
      out.push(
        lies === "float"
          ? { id: "grid", label: "Grid: back in the section's flow", glyph: "⌗", run: () => setObjectPlace(id, "grid") }
          : { id: "float", label: "Free float: over the other cards, nothing moves", glyph: "✥", run: () => setObjectPlace(id, "float") },
      );
    out.push({ id: "neuron", label: "Neuron view: what flows in and out", glyph: "⌬", run: () => openNeuron({ kind: "card", id }) });
    out.push({ id: "full", label: "Full screen", glyph: "⤢", run: () => void toggleFullscreen(id) });
    return out;
  }
  if (p.level === "section" && !p.far) {
    const id = leafSection(p.sectionId);
    // how its cards lie, beside Fill the screen (2026-12-11, Josh: "modes of layout on the board that you can switch in between")
    const lay: PlaceTool[] =
      p.viewer || p.hosted || isGridSection(id)
        ? []
        : SECTION_MODE_INFO.map((m) => ({ id: `lay-${m.mode}`, label: m.tip, glyph: m.mark, on: (p.mode ?? "grid") === m.mode, run: () => setSectionMode(id, m.mode) }));
    return [
      ...(p.viewer ? [] : [{ id: "tools", label: "The section's tools", glyph: "≡", run: () => setSectionChrome(id) }]),
      { id: "neuron", label: "Neuron view: what flows in and out of the section", glyph: "⌬", run: () => openNeuron({ kind: "section", id }) },
      ...lay,
      { id: "frame", label: "Fill the screen with it", glyph: "⤢", run: () => requestSnap({ kind: "section", id }) },
    ];
  }
  return [
    ...(p.viewer ? [] : [{ id: "section", label: "A new section, beside the one in use", glyph: "⊕", run: () => void addSectionAs(p.sectionId, "right", sectionStartDefault()) }]),
    ...(FLOWFORM ? [seeAll, present] : []),
  ];
}

const seeAll: PlaceTool = { id: "all", label: "See the whole grid", glyph: "▦", run: () => requestSnap({ kind: "all" }) };
const present: PlaceTool = { id: "present", label: "Present", glyph: "▷", run: () => setUi({ presenting: true }) };

/** how the grid is looked at: a run of its own, the same at every level and for a viewer too */
export const viewTools = (zoomTo100: () => void): PlaceTool[] => [seeAll, { id: "actual", label: "Zoom to 100%", glyph: "⊙", run: zoomTo100 }, present];
