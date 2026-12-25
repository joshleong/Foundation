/**
 * A grid's own mark in the side menu, as pure rules (the store: gridOrder.ts; the drawing: gridIcons.tsx).
 * 2026-12-24, Josh: "offer more icons for the left panel to help organize better".
 *
 * A grid's icon is the one the person chose, or else the one its name suggests, or else its kind's four cells.
 * Colour is only ever the person's choice. Neither is on the board: it is this person's menu.
 */

import { ICON_PATHS, type IconName } from "./gridIconPaths";

export const TINTS = ["blue", "teal", "green", "amber", "rose", "slate"] as const;
export type Tint = (typeof TINTS)[number];
export interface GridMark {
  icon?: IconName;
  tint?: Tint;
}
export type GridMarks = Record<string, GridMark>;

export const isIcon = (v: unknown): v is IconName => typeof v === "string" && Object.prototype.hasOwnProperty.call(ICON_PATHS, v);
const isTint = (v: unknown): v is Tint => (TINTS as readonly unknown[]).includes(v);

/** as kept: `id → [icon or "-", tint]`; what isn't known any more is left out */
export function readMarks(kept: Record<string, readonly unknown[]>): GridMarks {
  const out: GridMarks = {};
  for (const [id, words] of Object.entries(kept)) {
    const icon = words.find(isIcon);
    const tint = words.find(isTint);
    if (icon || tint) out[id] = { ...(icon ? { icon } : {}), ...(tint ? { tint } : {}) };
  }
  return out;
}
export const keepMarks = (marks: GridMarks): Record<string, string[]> =>
  Object.fromEntries(Object.entries(marks).map(([id, m]) => [id, [m.icon ?? "-", ...(m.tint ? [m.tint] : [])]]));

/** the first rule whose word is in the name wins, so a thing ("fan") stands before a kind of work ("review") */
const BY_NAME: readonly [RegExp, IconName][] = [
  [/\b(robots?|robotics?|arm)\b/, "bot"],
  [/\b(fans?|airflow|air|ventilation)\b/, "fan"],
  [/\b(compressors?|pumps?|valves?|pressure)\b/, "gauge"],
  [/\b(electronics?|pcb|boards?|circuits?)\b/, "circuit-board"],
  [/\b(chips?|compute|firmware)\b/, "cpu"],
  [/\b(heat|heating|heaters?|thermal|temperature)\b/, "thermometer"],
  [/\b(cooling|cold|refrigerants?)\b/, "snowflake"],
  [/\b(solar|sun)\b/, "sun"],
  [/\b(battery|batteries|storage)\b/, "battery-charging"],
  [/\b(energy|power|electric(ity)?)\b/, "zap"],
  [/\b(water|hydro|fluids?|hydronic)\b/, "droplets"],
  [/\b(factory|factories|manufacturing|production)\b/, "factory"],
  [/\b(parts?|stock|inventory|bom)\b/, "boxes"],
  [/\b(shipping|logistics|deliver(y|ies)|freight)\b/, "truck"],
  [/\b(city|cities|buildings?|architecture|campus)\b/, "building-2"],
  [/\b(homes?|houses?|indoor)\b/, "house"],
  [/\b(maps?|sites?|regions?)\b/, "map"],
  [/\b(install(s|ation|ations)?|field|crew)\b/, "hard-hat"],
  [/\b(tests?|testing|labs?|experiments?)\b/, "flask-conical"],
  [/\b(research|stud(y|ies)|papers?)\b/, "microscope"],
  [/\b(launch|release|roadmap)\b/, "rocket"],
  [/\b(calendar|meetings?|weekly|sprint|fortnight)\b/, "calendar-days"],
  [/\b(budget|finance|costs?|pricing|revenue|economics?)\b/, "wallet"],
  [/\b(sales|customers?|clients?|partners?)\b/, "handshake"],
  [/\b(hiring|team|people|org)\b/, "users"],
  [/\b(training|onboarding|courses?)\b/, "graduation-cap"],
  [/\b(press|marketing|campaign|announcements?)\b/, "megaphone"],
  [/\b(photos?|pictures?|images?)\b/, "image"],
  [/\b(videos?|films?|brochure)\b/, "clapperboard"],
  [/\b(characters?|avatars?|finish(es)?|colou?rs?|brand)\b/, "palette"],
  [/\b(design|language|figma)\b/, "pen-tool"],
  [/\b(cad|models?|3d|assembly)\b/, "box"],
  [/\b(engineering|mechanical|hardware)\b/, "cog"],
  [/\b(web ?site|web)\b/, "globe"],
  [/\b(code|software|app|repo)\b/, "code"],
  [/\b(servers?|machines?|computers?|vms?)\b/, "server"],
  [/\b(data|database)\b/, "database"],
  [/\b(safety|security|compliance|certification|ul)\b/, "shield-check"],
  [/\b(charts?|metrics|analytics)\b/, "chart-line"],
  [/\b(plan|planning|tasks?|backlog)\b/, "square-kanban"],
  [/\b(notes?|journal|diary)\b/, "notebook-pen"],
  [/\b(ideas?|brainstorm)\b/, "lightbulb"],
  [/\b(manual|guides?|handbook|docs?|specs?)\b/, "book-open"],
  [/\b(reviews?|checklists?)\b/, "clipboard-list"],
];
export function iconForName(name: string | undefined): IconName | null {
  if (!name) return null;
  const words = name.toLowerCase().replace(/[_-]+/g, " ");
  return BY_NAME.find(([re]) => re.test(words))?.[1] ?? null;
}

/** icons whose name, group or meaning holds the words typed */
const ALSO: Partial<Record<IconName, string>> = {
  bot: "robot robotics agent", zap: "energy power electricity", "building-2": "office city architecture", users: "people team", box: "3d cad model part", fan: "air hvac", thermometer: "heat temperature",
  gauge: "pressure compressor valve", "hard-hat": "site install construction crew", "square-kanban": "plan board tasks", "calendar-days": "meeting date week", wallet: "money budget", banknote: "money cash", handshake: "customer partner deal",
  code: "software", "git-branch": "repository", "map-pinned": "visit place", cog: "engineering settings machine", "chart-line": "data metrics", "flask-conical": "test lab", clapperboard: "video film", "gamepad-2": "game", droplets: "water fluid",
};
export function findIcons(groups: { name: string; icons: IconName[] }[], query: string): { name: string; icons: IconName[] }[] {
  const q = query.trim().toLowerCase();
  if (!q) return groups;
  return groups
    .map((g) => ({ ...g, icons: g.icons.filter((i) => `${i.replace(/-/g, " ")} ${ALSO[i] ?? ""} ${g.name.toLowerCase()}`.includes(q)) }))
    .filter((g) => g.icons.length);
}

/** pinned grids: the id added at the foot, taken out, or put beside another; at most this many */
export const MAX_PINS = 40;
export const flipPin = (pins: string[], id: string): string[] => (pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id].slice(-MAX_PINS));

/**
 * The arrow keys in a tree of rows (each its depth, and whether it folds): where focus goes, or what to do to the row.
 * Up and down walk what shows; right opens a folded row, then steps in; left folds an open one, then steps out.
 */
export interface KeyRow {
  depth: number;
  /** open or folded; undefined when there is nothing to fold */
  open?: boolean;
}
export type KeyMove = { to: number } | { fold: true } | null;
export function treeKey(rows: KeyRow[], at: number, key: string): KeyMove {
  const last = rows.length - 1;
  const go = (i: number): KeyMove => (i < 0 || i > last || i === at ? null : { to: i });
  if (key === "ArrowDown") return go(at + 1);
  if (key === "ArrowUp") return go(at - 1);
  if (key === "Home") return go(0);
  if (key === "End") return go(last);
  const me = rows[at];
  if (!me) return null;
  if (key === "ArrowRight") return me.open === false ? { fold: true } : me.open && rows[at + 1]?.depth > me.depth ? go(at + 1) : null;
  if (key === "ArrowLeft") {
    if (me.open) return { fold: true };
    for (let i = at - 1; i >= 0; i--) if (rows[i].depth < me.depth) return go(i);
  }
  return null;
}
