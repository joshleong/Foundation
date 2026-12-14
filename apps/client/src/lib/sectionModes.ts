/**
 * A section's three modes, as every place that offers them says them (2026-12-14, Josh: "let's make that a three mode
 * option, show exactly which mode is selected"): the switch on a section's face, the tool pill, the right-click and
 * the chip a carried card is shown. One table, so they can't drift. The field is protocol `SectionDoc.mode`.
 *
 * Flow is Foundation's own: the Beta line's rooms keep Grid and Free as they were (a change to one line leaves the
 * other as it was).
 */
import type { SectionMode } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";

export interface ModeInfo {
  mode: SectionMode;
  label: string;
  /** what it does, for a roll-over */
  tip: string;
  /** what letting a carried card go here does */
  drop: string;
  /** the mark it has where a picture can't go (a menu row, the tool pill) */
  mark: string;
}

const ALL: ModeInfo[] = [
  { mode: "grid", label: "Grid", tip: "Grid: cards stand in cells and move out of each other's way", drop: "Grid: lands in the cells", mark: "⌗" },
  { mode: "flow", label: "Flow", tip: "Flow: cards wrap one after another like a page, and the section scrolls. Pin a card to a side here", drop: "Flow: lands in the order, the others wrap around it", mark: "≋" },
  { mode: "free", label: "Free", tip: "Free: cards stand where you put them and may overlap", drop: "Free: stays where you let go, in front", mark: "✥" },
];

/** the modes this build offers, in the order they are shown */
export const SECTION_MODE_INFO: readonly ModeInfo[] = FLOWFORM ? ALL.filter((m) => m.mode !== "flow") : ALL;

export const modeInfo = (mode: SectionMode): ModeInfo => ALL.find((m) => m.mode === mode) ?? ALL[0];
