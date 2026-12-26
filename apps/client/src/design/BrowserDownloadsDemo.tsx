/**
 * #/design: what the built-in browser downloaded, waiting for a person's Keep, in each of its states and widths.
 * Specimens only: nothing here opens a browser or keeps a file.
 */
import "../shell/browser-tool.css";
import "./browser-downloads-demo.css";
import { useState } from "react";
import { DownloadsSheet } from "../shell/BrowserDownloads";
import type { DownloadInfo } from "../shell/hostBrowser";

const at = new Date(2026, 11, 25, 14, 17).getTime();
const held: DownloadInfo = { id: "d1", name: "Fan hub, rev C.stl", from: "cad.onshape.com", state: "held", got: 4_300_000, total: 4_300_000, at, until: at + 15 * 60_000, agent: "Ada's agent" };
const COLUMNS: Array<{ w: number; list: DownloadInfo[] }> = [
  { w: 560, list: [held, { ...held, id: "d2", name: "Shroud drawing.pdf", state: "coming", got: 610_000, total: 1_450_000, agent: undefined }] },
  { w: 400, list: [{ ...held, state: "kept", board: "company", by: "Ada Reach" }, { ...held, id: "d2", name: "Whole assembly, every configuration.step", state: "failed", note: "Bigger than 200 MB, so it was stopped." }] },
  { w: 260, list: [held] },
];

export function BrowserDownloadsDemo() {
  const [columns, setColumns] = useState(COLUMNS);
  const put = (i: number, id: string, to: Partial<DownloadInfo> | null) =>
    setColumns((c) => c.map((x, n) => (n !== i ? x : { ...x, list: x.list.flatMap((d) => (d.id !== id ? [d] : to ? [{ ...d, ...to }] : [])) })));
  return (
    <div className="design-downloads" data-design-downloads>
      {columns.map((c, i) => (
        <div key={c.w} className={`btool-page design-downloads-${c.w}`}>
          <DownloadsSheet list={c.list} board="company" onKeep={(id) => put(i, id, { state: "kept", board: "company", by: "you" })} onDrop={(id) => put(i, id, null)} onPlace={(d) => put(i, d.id, null)} onHide={(id) => put(i, id, null)} />
          {!c.list.length && (
            <button type="button" className="f-pill" onClick={() => setColumns((x) => x.map((y, n) => (n === i ? COLUMNS[i] : y)))}>
              Show it again
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
