/**
 * A card from the grid, put down on a table's cell (2026-12-09, Josh: "allow for the dragging of objects in there").
 * The cell takes what the card says, live where it can: a note's words and a card's status as a formula that reads
 * the card by its name (engine/gridRefs.ts), so the cell follows the card; another table as a reference to its first
 * cell. Those cards stay where they were. A picture is the exception: it moves into the cell, and its card goes
 * (2026-12-14, Josh: "when you move an image into the table it copies, it should just move it in there").
 */
import { IMG_PREFIX } from "../engine/workbook";
import { quoteName } from "../sheets/sheetOps";
import { getState } from "../state/store";

/** a picture card whose file the cell can hold itself: dropped on a cell, it moves there rather than being read */
export function movesIntoCell(id: string): boolean {
  const media = getState().media[id];
  return !!media && media.media === "image" && !media.stack?.length && /^(\/files\/|data:image\/)/.test(media.src);
}

/** what a card becomes in a cell, or null when it has nothing a cell can hold */
export function cardCellRaw(id: string): string | null {
  const st = getState();
  const ref = (name: string, field: string) => `=${quoteName(name)}!${field}`;
  const note = st.notes[id];
  if (note) return ref(note.name, "text");
  const table = st.tables[id];
  if (table) return ref(table.name, "A1");
  const media = st.media[id];
  if (media) {
    if (media.media === "image" && /^(\/files\/|data:image\/)/.test(media.src)) return `${IMG_PREFIX}${media.name.replace(/::/g, ":") || "picture"}::${media.src}`;
    return media.name || null;
  }
  const panel = st.panels[id];
  if (panel) return panel.url ? panel.url : ref(panel.name, "status");
  const map = st.maps[id];
  if (map) return map.name || null;
  return null;
}

/** the cell a carried card is over, from the element under the pointer: its table and place */
export function cellSlotOf(el: Element | null | undefined): { table: string; c: number; r: number; el: HTMLElement } | null {
  const slot = el?.closest<HTMLElement>("[data-cell-drop]");
  const m = slot?.dataset.cellDrop?.match(/^(.+):(\d+):(\d+)$/);
  return slot && m ? { table: m[1], c: Number(m[2]), r: Number(m[3]), el: slot } : null;
}
