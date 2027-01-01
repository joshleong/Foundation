/** The board in this window as the neuron model reads it: the view's (NeuronView.tsx) and a section's ribbon's (SectionFlows.tsx). */
import { workbook } from "../engine/workbook";
import { sheetChannelLinks } from "../shell/channels";
import { getState, objectRestRect, sectionRestRect, type AnyObject } from "../state/store";
import { activeBoard } from "../sync/board";
import { tableRowsOf } from "./centre";
import type { NeuronObject, NeuronSnapshot } from "./model";

export function snapshot(): NeuronSnapshot {
  const st = getState();
  const rows = new Map<string, string[][]>();
  const as = (kind: NeuronObject["kind"]) => (o: AnyObject) => ({ ...(o as unknown as NeuronObject), kind, rect: objectRestRect(o) ?? undefined });
  return {
    board: activeBoard()?.boardId ?? "",
    sections: Object.fromEntries(Object.values(st.allSections).map((s) => [s.id, { ...s, rect: st.sections[s.id] ? sectionRestRect(st.grid, st.sections[s.id]) : undefined }])),
    objects: [...Object.values(st.tables).map(as("table")), ...Object.values(st.maps).map(as("map")), ...Object.values(st.notes).map(as("note")), ...Object.values(st.media).map(as("media")), ...Object.values(st.panels).map(as("panel"))],
    // wires, and the channels that aren't wires (a formula's, a map's rows): one list of what flows (shell/channels.ts)
    links: [...Object.values(st.links), ...sheetChannelLinks()],
    // a table's rows as they would leave it, read from the workbook only when asked (the centre of a table's view)
    // and once: a table can stand at several ends of one view
    rowsOf: (id) => {
      let r = rows.get(id);
      if (!r) rows.set(id, (r = tableRowsOf(workbook, id)));
      return r;
    },
  };
}
