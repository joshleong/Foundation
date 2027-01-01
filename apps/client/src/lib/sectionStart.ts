/**
 * What a new section starts as (2026-12-02, Josh: "When I add a section it shouldn't default to a table as the
 * primitive, or if I click and drag I should be able to go through a UI of primitives I can make the default").
 * A press on a section's + adds one as the person's default (empty until they choose); a press dragged out of
 * the + opens the picker (components/SectionStartPicker.tsx), where each primitive is a tile with a picture and
 * a sentence, and any of them can be made the default. The default is this person's, on this computer.
 */

import { useSyncExternalStore } from "react";

export type SectionStart = "empty" | "table" | "note" | "map" | "app";

export interface SectionStartKind {
  id: SectionStart;
  title: string;
  /** the roll-over: what the section becomes */
  desc: string;
}

export const SECTION_STARTS: SectionStartKind[] = [
  { id: "empty", title: "Empty", desc: "A blank section. Drop cards, files or apps into it, or add them from its header." },
  { id: "table", title: "Table", desc: "A sheet pinned to the section, filling it edge to edge: rows and columns you and the agents fill in." },
  { id: "note", title: "Note", desc: "A page of writing in the section: headings, lists, links and pictures, edited by everyone at once." },
  { id: "map", title: "Map", desc: "A live map with places pinned on it, fed from the newest table on the grid." },
  { id: "app", title: "App or link", desc: "Opens the command bar to put an app, a site or a link in the new section." },
];

const KEY = "foundation-section-start";
const listeners = new Set<() => void>();

function read(): SectionStart {
  try {
    const v = localStorage.getItem(KEY);
    if (v && SECTION_STARTS.some((k) => k.id === v)) return v as SectionStart;
  } catch {
    /* storage blocked: the default default */
  }
  return "empty";
}

let current: SectionStart = read();

export function sectionStartDefault(): SectionStart {
  return current;
}

export function setSectionStartDefault(kind: SectionStart) {
  if (kind === current) return;
  current = kind;
  try {
    localStorage.setItem(KEY, kind);
  } catch {
    /* kept for this session only */
  }
  for (const l of listeners) l();
}

export function useSectionStartDefault(): SectionStart {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

export function sectionStartKind(id: SectionStart): SectionStartKind {
  return SECTION_STARTS.find((k) => k.id === id) ?? SECTION_STARTS[0];
}

/**
 * Where the "Bring work here" card shows (2026-12-04, Josh: "the new section interface should just show up on
 * the first one on the top left, other new sections don't need the middle interface. Although make it a setting
 * that is togglable in settings"). "first": only in the top-left section of a grid, when it is empty (the
 * default); "every": in every empty section, as before. This person's, on this computer (Settings → Board).
 */
export type EmptyCardWhere = "first" | "every";

const EMPTY_KEY = "foundation-empty-card";
const emptyListeners = new Set<() => void>();

let emptyWhere: EmptyCardWhere = (() => {
  try {
    return localStorage.getItem(EMPTY_KEY) === "every" ? "every" : "first";
  } catch {
    return "first";
  }
})();

export function setEmptyCardWhere(where: EmptyCardWhere) {
  if (where === emptyWhere) return;
  emptyWhere = where;
  try {
    localStorage.setItem(EMPTY_KEY, where);
  } catch {
    /* kept for this session only */
  }
  for (const l of emptyListeners) l();
}

export function useEmptyCardWhere(): EmptyCardWhere {
  return useSyncExternalStore(
    (l) => {
      emptyListeners.add(l);
      return () => emptyListeners.delete(l);
    },
    () => emptyWhere,
  );
}

/** whether `id` is the top-left of its siblings: the lowest row, then the leftmost column */
export function isFirstSection<S extends { id: string; r0: number; c0: number }>(id: string, siblings: S[]): boolean {
  let first: S | null = null;
  for (const s of siblings) if (!first || s.r0 < first.r0 || (s.r0 === first.r0 && s.c0 < first.c0)) first = s;
  return !first || first.id === id;
}

/** whether an empty section shows the "Bring work here" card */
export const emptyCardIn = <S extends { id: string; r0: number; c0: number }>(id: string, siblings: S[]): boolean => emptyWhere === "every" || isFirstSection(id, siblings);

/** what a section started this way holds, in the words after "starts" */
export const startsWith = (start: SectionStart): string => ({ empty: "empty", table: "with a table", note: "with a note", map: "with a map", app: "with an app you pick" })[start];
