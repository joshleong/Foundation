/**
 * A file card's tray: what slides out under the card's foot while it is hovered (ObjectFrame `tray`, DESIGN §5
 * "Card chrome"), so nothing in the card moves to make room (2026-12-05, Josh: "the functionality of export or
 * download should be brought into the roll-over menu … animating from the bottom of the cad and providing a tool
 * bar with the details of the cad and also functionality to drag a connector out of the cad to export it's data,
 * and having icons and descriptions of what you can do with the CAD file").
 *
 * Its head says what the file is (kind, size, rows); a CAD card's head also switches how the part is drawn
 * (cad/look.ts). Under it, what can be done with the file, each with its icon and a line on what happens:
 * download it, wire it out (drag onto a table or a card: the file's record, or a table file's rows, go down the
 * wire), and, for a model, hand it to Vision.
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
import { CAD_LOOKS, setCadLook, sizeText, useCadFacts, useCadLook, type CadFacts } from "../cad/look";
import { MODEL_EXT } from "../cad/model";
import { CAD, TABULAR, fileOf, useCsvShape, type CsvShape } from "./fileCard";

/** the port a file card is wired out by */
const OUT_NAME = "data";

export function FileTray({ panel }: { panel: PanelMeta }) {
  const f = fileOf(panel);
  const cad = CAD.test(f.name);
  const model = cad && MODEL_EXT.test(f.name);
  const table = TABULAR.test(f.name);
  const look = useCadLook(panel.id);
  const facts = useCadFacts(panel.id);
  const shape = useCsvShape(panel.id);
  const viewer = useUi().role === "viewer";

  const what = model ? "model" : table ? "table" : "file";
  const detail = facts ? `${sizeText(facts)} · ${facts.triangles.toLocaleString()} triangles` : shape ? shapeText(shape) : f.mime || "a file";

  return (
    <div className="file-tray" data-file-tray={what} onPointerDown={(e) => e.stopPropagation()}>
      <div className="tray-head">
        <span className="tray-kind">{f.ext}</span>
        <span className="tray-detail" title={detail}>
          {detail}
        </span>
        {model && (
          <span className="tray-looks" role="radiogroup" aria-label="How the part is drawn">
            {CAD_LOOKS.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={look === l.id} className={`tray-look${look === l.id ? " is-on" : ""}`} data-tip={l.tip} onClick={() => setCadLook(panel.id, l.id)} data-cad-look={l.id}>
                {l.label}
              </button>
            ))}
          </span>
        )}
      </div>
      <div className="tray-acts">
        {f.url && (
          <a className="tray-act" {...fileLink(f.url, f.name)} download={f.name} data-tray-act="download" data-tip={cad ? `The ${f.ext} file, as it came in` : table ? `The ${f.ext}, every row` : "The file, as it came in"}>
            <Act glyph={<DownloadGlyph />} name="Download" line={cad ? `The ${f.ext} file, as it came in` : table ? `The ${f.ext}, every row` : "The file, as it came in"} />
          </a>
        )}
        {!viewer && (
          <button type="button" className="tray-act is-wire" onPointerDown={(e) => wireOut(e, panel, { facts, model, table })} data-tray-act="wire" data-tip={table ? "Drag onto a table: its rows go too" : "Drag onto a table or card: its name, size and file"}>
            <Act glyph={<WireGlyph />} name="Wire it out" line={table ? "Drag onto a table: its rows go too" : "Drag onto a table or card: its name, size and file"} />
          </button>
        )}
        {model && (
          <button type="button" className="tray-act is-agent" onClick={() => askAgent(`Brief Vision on “${f.name}”: review this CAD, simulate what matters, and ask the right people to review.`)} data-tray-act="vision" data-tip="Reviewed, simulated, sent for review">
            <Act glyph={<SparkGlyph />} name="Send to Vision" line="Reviewed, simulated, sent for review" />
          </button>
        )}
        {table && (
          <button type="button" className="tray-act is-agent" onClick={() => askAgent(`Read “${f.name}” and tell me what it says: what stands out, and what needs attention.`)} data-tray-act="ask" data-tip="An agent says what stands out">
            <Act glyph={<SparkGlyph />} name="What does it say?" line="An agent says what stands out" />
          </button>
        )}
      </div>
    </div>
  );
}

/** an action's face: its icon, its name, and a line on what happens (its tip says it too, for a narrow card) */
const Act = ({ glyph, name, line }: { glyph: React.ReactNode; name: string; line: string }) => (
  <>
    {glyph}
    <b>{name}</b>
    <span>{line}</span>
  </>
);

function shapeText(s: CsvShape) {
  const rows = `${s.rows.toLocaleString()}${s.more ? "+" : ""} rows`;
  return s.columns.length ? `${rows} · ${s.columns.length} columns: ${s.columns.slice(0, 4).join(", ")}${s.columns.length > 4 ? "…" : ""}` : rows;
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

const DownloadGlyph = () => (
  <svg className="tray-glyph" viewBox="0 0 16 16" aria-hidden>
    <path d="M8 2.5v7.5M4.75 6.75 8 10l3.25-3.25M3 12.5h10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const WireGlyph = () => (
  <svg className="tray-glyph" viewBox="0 0 16 16" aria-hidden>
    <circle cx="3.5" cy="8" r="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M5.5 8h3.5c1.5 0 1.5-4 3-4h1M9 8c1.5 0 1.5 4 3 4h1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);
const SparkGlyph = () => (
  <svg className="tray-glyph" viewBox="0 0 16 16" aria-hidden>
    <path d="M8 1.75 9.4 6.6l4.85 1.4L9.4 9.4 8 14.25 6.6 9.4 1.75 8 6.6 6.6Z" fill="currentColor" />
  </svg>
);
