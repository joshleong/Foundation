/** How tall a section's head is while its menu is pressed (components/section-ribbon.css): what opens it, and what must keep clear of it, read it here. */
import { FLOWFORM } from "../backend/line";

/** two rows of 32 px with 4 between, 16 clear above and below */
const RIBBON_H = 100;
/** a section this tall has room for the ribbon: its two rows, the name, the foot, and as much again of what is on it */
const RIBBON_FROM = 380;
const LINE_H = 48;

export const hasRibbon = (sectionHeight: number) => !FLOWFORM && sectionHeight >= RIBBON_FROM;
export const headHeight = (sectionHeight: number) => (hasRibbon(sectionHeight) ? RIBBON_H : LINE_H);
