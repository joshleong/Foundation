import { useMemo } from "react";
import * as Y from "yjs";
import { boardMaps, putNote } from "@foundation/protocol";
import { BoardPaper } from "./BoardPaper";

export function OutputDemo() {
  const doc = useMemo(() => {
    const doc = new Y.Doc();
    const m = boardMaps(doc);
    m.grid.set("tracks", { cols: [560, 560], rows: [565] });
    const base = { x: 0, y: 0, float: false, bornAt: 0 };
    m.sections.set("bench", { id: "bench", name: "Electronics bench", c0: 0, c1: 0, r0: 0, r1: 0 });
    m.sections.set("queue", { id: "queue", name: "This afternoon", c0: 1, c1: 1, r0: 0, r1: 0 });
    putNote(doc, { ...base, id: "note", name: "Before the run", sectionId: "bench", kind: "note", w: 420, h: 245,
      text: "## Before the run\n\n* Secure the workpiece\n* Clear the cutting area\n* Check the dust extractor" });
    m.objects.set("parts", { ...base, id: "parts", name: "Enclosures", sectionId: "queue", kind: "table", cols: 3, rows: 4 });
    m.cells.set("parts", { "0,0": "Part", "1,0": "Count", "2,0": "Ready", "0,1": "Bracket", "1,1": "16", "2,1": "16",
      "0,2": "Cover", "1,2": "8", "2,2": "6", "0,3": "Base", "1,3": "8", "2,3": "4" });
    return doc;
  }, []);
  return <div className="output-demo"><BoardPaper doc={doc} /></div>;
}
