/**
 * A file card's tray: what slides out under the card's foot while it is hovered (ObjectFrame `tray`, DESIGN §5 "Card
 * chrome"), so nothing in the card moves to make room. Two lines, as tight as a note's tools (2026-12-11, Josh: "Cad
 * object footer needs serious design help, convert features into pills shorten descriptions do better diagrams and
 * icons and provide appropriate padding"): what the file is, as pills; then what can be done with it, as icons, named
 * where there is room and in their tips always. A model's first line is the cut's or the pen's while one is in hand
 * (cad/CadTools.tsx).
 *
 * Wiring out makes the card's out port the moment the drag starts (a file card has none until it is wired), with
 * what it carries on it, and takes it away again when the drag lands nowhere. A viewer can't write the board, so
 * a viewer gets no wire to drag.
 */

import { uid, updatePanel, getState, type PanelMeta } from "../state/store";
import { beginConnect } from "../shell/AgentLayer";
import { fileLink } from "../lib/fileSrc";
import { boardTool } from "../lib/collectionDrag";
import { askAgent, toast, useUi } from "../state/ui";
import { useCadFacts, type CadFacts } from "../cad/look";
import { CadPaperPicker, type PaperChoice } from "../cad/CadPaper";
import { isFed } from "../cad/CadFeedStrip";
import { CadKind, CadLine, DownloadGlyph, FeedTool, FileGlyph, Pill, RowsGlyph, SparkGlyph, WireGlyph } from "../cad/CadTools";
import { MODEL_EXT } from "../cad/model";
import { CAD, TABULAR, fileOf, useCsvShape } from "./fileCard";
import "./filetray.css";

/** the port a file card is wired out by */
const OUT_NAME = "data";

export function FileTray({ panel, paper }: { panel: PanelMeta; paper?: PaperChoice }) {
  const f = fileOf(panel);
  const cad = CAD.test(f.name);
  const model = cad && MODEL_EXT.test(f.name);
  const table = TABULAR.test(f.name);
  const facts = useCadFacts(panel.id);
  const shape = useCsvShape(panel.id);
  const viewer = useUi().role === "viewer";

  const what = model ? "model" : table ? "table" : "file";
  return (
    <div className="file-tray" data-file-tray={what} onPointerDown={(e) => e.stopPropagation()}>
      {model ? (
        <CadLine panel={panel} facts={facts} />
      ) : (
        <div className="tray-line tray-top">
          <span className="tray-gap" />
          <span className="tray-specs" data-tray-facts>
          {shape && <Pill data="rows">{`${shape.rows.toLocaleString()}${shape.more ? "+" : ""} rows`}</Pill>}
          {shape && shape.columns.length > 0 && (
            <Pill tip={shape.columns.join(", ")} data="columns">
              {`${shape.columns.length} columns`}
            </Pill>
          )}
          </span>
        </div>
      )}
      <div className="tray-line tray-tools">
        {model && isFed(panel) && <FeedTool panel={panel} />}
        {f.url && (
          <a className="tray-tool" {...fileLink(f.url, f.name)} download={f.name} aria-label="Download" data-tray-act="download" data-tip={`Download the ${f.ext} file`}>
            <DownloadGlyph />
            <b>Download</b>
          </a>
        )}
        {!viewer && (
          <button type="button" className="tray-tool is-wire" aria-label="Wire it out" onPointerDown={(e) => wireOut(e, panel, { facts, model, table })} data-tray-act="wire" data-tip={table ? "Drag onto a table: its rows go down the wire" : "Drag onto a card: its name, size and file go down the wire"}>
            <WireGlyph />
            <b>Wire out</b>
          </button>
        )}
        {model && (
          <button type="button" className="tray-tool is-agent" aria-label="Send to Vision" onClick={() => askAgent(`Brief Vision on “${f.name}”: review this CAD, simulate what matters, and ask the right people to review.`)} data-tray-act="vision" data-tip="Send to Vision: an agent reviews and simulates it">
            <SparkGlyph />
            <b>Vision</b>
          </button>
        )}
        {table && (
          <button type="button" className="tray-tool is-agent" aria-label="What does it say?" onClick={() => askAgent(`Read “${f.name}” and tell me what it says: what stands out, and what needs attention.`)} data-tray-act="ask" data-tip="Ask an agent what stands out">
            <SparkGlyph />
            <b>Ask</b>
          </button>
        )}
        {paper && <CadPaperPicker {...paper} />}
        <span className="tray-gap" />
        {model ? (
          <CadKind panel={panel} ext={f.ext} />
        ) : (
          <span className="tray-specs is-kind">
            <Pill icon={table ? <RowsGlyph /> : <FileGlyph />} tip={f.mime || "A file"} data="kind">
              {f.ext}
            </Pill>
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * What goes down a wire out of a file card: a table file's rows, as the server reads them (its outlet, outlets.ts:
 * the CSV parsed whole, quotes and line breaks in fields included), else the file's record.
 */
async function valueOf(panel: PanelMeta, o: { facts?: CadFacts; table: boolean }): Promise<unknown> {
  const f = fileOf(panel);
  if (o.table) {
    try {
      const { outlets } = await boardTool<{ outlets: Array<{ id: string }> }>("card_outlets", { card: panel.id });
      if (outlets[0]) {
        const { rows } = await boardTool<{ rows?: unknown[] }>("card_outlets", { card: panel.id, outlet: outlets[0].id });
        if (rows) return rows;
      }
    } catch {
      /* the record, below */
    }
  }
  const rec: Record<string, unknown> = { name: f.name, kind: f.ext, file: f.url ?? "" };
  if (o.facts) {
    const u = o.facts.units === "mm" ? "mm" : "units";
    rec[`x (${u})`] = Math.round(o.facts.size.x * 100) / 100;
    rec[`y (${u})`] = Math.round(o.facts.size.y * 100) / 100;
    rec[`z (${u})`] = Math.round(o.facts.size.z * 100) / 100;
    rec.triangles = o.facts.triangles;
  }
  return [rec];
}

/** start a wire out of the card: its out port, made now if it has none, carrying what the file holds */
function wireOut(e: React.PointerEvent, panel: PanelMeta, o: { facts?: CadFacts; model: boolean; table: boolean }) {
  if (e.button !== 0) return;
  const had = panel.ports.find((p) => p.dir === "out" && p.name === OUT_NAME);
  const port = had ?? { id: uid("port"), name: OUT_NAME, dir: "out" as const, type: "json" };
  if (!had) updatePanel(panel.id, { ports: [...panel.ports, port] });
  // the rows arrive when they're read: the wire is drawn at once and carries them when they land
  void valueOf(panel, o).then((v) => {
    const now = getState().panels[panel.id];
    if (now?.ports.some((p) => p.id === port.id)) updatePanel(panel.id, { outputs: { ...(now.outputs ?? {}), [port.id]: v } });
  });
  beginConnect(e, panel.id, port.id);
  // landed nowhere: a port made for this drag goes again (after the drag's own let-go has run)
  const up = () => {
    window.removeEventListener("pointerup", up);
    window.setTimeout(() => {
      const st = getState();
      const wired = Object.values(st.links).some((l) => l.from.panel === panel.id && l.from.port === port.id);
      if (wired) return toast(o.table ? "Wired out: its rows go down the wire" : "Wired out: its record goes down the wire", "ok");
      if (had) return;
      const now = st.panels[panel.id];
      if (!now) return;
      const { [port.id]: _gone, ...outputs } = now.outputs ?? {};
      updatePanel(panel.id, { ports: now.ports.filter((p) => p.id !== port.id), outputs });
    }, 0);
  };
  window.addEventListener("pointerup", up);
}
