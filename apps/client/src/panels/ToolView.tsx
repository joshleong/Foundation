/**
 * One of Vision's tools as a card (2026-12-05; the shape is packages/protocol/src/formtools.ts, the server that runs it
 * apps/server/src/formtools.ts). It reads like a logic node's card, a size up: the tool and what it does, its values
 * as a compact form (a field the `params` wire sets is the wire's), one Run, the server's line about the run, its
 * figures, and its files to open. It draws what the server says; nothing here runs anything but the Run press.
 * Values are the card's own (⌘Z takes them back); whether its outputs are for other values (stale) is worked out here
 * from the card and the server's state, never stored.
 */

import { Loading } from "../components/Loading";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { askedParams, boardMaps, CAD_IN_PORT, toolStatus, type ToolDoc, type ToolParamSpec, type ToolRunFile, type ToolRunState, type ToolSpec, type ToolStatus } from "@foundation/protocol";
import { addLink, addPanel, getState, updatePanel, type PanelMeta } from "../state/store";
import { useActiveBoard } from "../shell/Presence";
import { toast, useUi } from "../state/ui";
import { fetchFile } from "../lib/api";
import { fileLink } from "../lib/fileSrc";
import { atServerComputer, runToolCard, useFormTools } from "../lib/formTools";
import { AgentPill } from "../characters/AgentPill";
import { Stepper } from "../components/Stepper";
import { stepFor } from "../components/stepperMath";
import "./tool.css";

/** the server's word on a tool card (the board's `toolRuns` map), kept up to date */
function useToolRun(id: string): ToolRunState | undefined {
  const board = useActiveBoard();
  const sub = useCallback(
    (fn: () => void) => {
      if (!board) return () => {};
      const m = boardMaps(board.doc).toolRuns;
      const on = (e: { keysChanged: Set<string> }) => e.keysChanged.has(id) && fn();
      m.observe(on);
      return () => m.unobserve(on);
    },
    [board, id],
  );
  return useSyncExternalStore(sub, () => (board ? boardMaps(board.doc).toolRuns.get(id) : undefined));
}

/** a tool card on the grid: its tool from the catalogue, its values, the server's state */
export function ToolBody({ panel }: { panel: PanelMeta }) {
  const state = useToolRun(panel.id);
  const catalog = useFormTools();
  const viewer = useUi().role === "viewer";
  const [pressed, setPressed] = useState(false);
  if (!panel.tool) return null;
  const spec = catalog?.tools.find((t) => t.id === panel.tool!.id);
  const missing = !catalog ? "Reading Vision's tools…" : spec ? undefined : catalog.tools.length ? `Vision's runner no longer lists “${panel.tool.id}”.` : (catalog.reason ?? "Vision lists no tools here.");
  const block = viewer ? "View only: someone who can edit this grid runs it." : !atServerComputer() ? "Run works at the server's own computer: Vision runs there." : missing ? missing : undefined;
  const run = async () => {
    setPressed(true);
    try {
      const s = await runToolCard(panel.id);
      if (s.status === "error") toast(s.error ?? "It failed", "bad");
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setPressed(false);
    }
  };
  return (
    <ToolFace
      name={panel.name}
      spec={spec}
      missing={missing ?? (catalog && !catalog.tools.length ? catalog.reason : undefined)}
      tool={panel.tool}
      // pressed, it reads as running until the server's own word arrives
      state={pressed && state?.status !== "running" ? { ...(state ?? { files: [] }), status: "running", ranAt: Date.now() } : state}
      readOnly={viewer}
      runBlock={block}
      onTool={(tool) => updatePanel(panel.id, { tool })}
      onRun={() => void run()}
      onShowModel={(f) => showModel(panel, f)}
    />
  );
}

/** a model file the tool made, on a CAD card wired from its port (an ordinary board change: ⌘Z takes it back) */
function showModel(panel: PanelMeta, f: ToolRunFile) {
  const st = getState();
  const wired = Object.values(st.links).find((l) => l.from.panel === panel.id && l.from.port === f.port && st.panels[l.to.panel]?.panel === "file");
  if (wired) return toast("Its model is already on a CAD card wired to it", "ok");
  const cad = addPanel(panel.sectionId, { panel: "file", name: `${panel.name} · 3D`, fileId: f.fileId, mime: "model/stl", ports: [{ id: CAD_IN_PORT, name: CAD_IN_PORT, dir: "in", type: "cad" }] });
  addLink({ from: { panel: panel.id, port: f.port }, to: { panel: cad.id, port: CAD_IN_PORT }, label: f.port });
}

const STATUS_WORD: Record<ToolStatus, string> = { idle: "Not run yet", running: "Running", ok: "Ran", error: "Failed", stale: "For other values" };
const TEXT_KINDS = new Set(["nc", "ngc", "gcode", "tap", "txt", "md", "csv", "tsv", "dxf", "json"]);
const MODEL_KINDS = new Set(["stl", "obj", "glb", "step", "stp", "3mf"]);
const fmt = (v: number | string) => (typeof v === "number" ? new Intl.NumberFormat(undefined, { maximumFractionDigits: Math.abs(v) >= 100 ? 1 : 2 }).format(v) : v);
const sizeOf = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);
const base = (p: string) => p.split("/").pop() ?? p;
const agoOf = (at: number, now: number) => {
  const s = Math.max(1, Math.round((now - at) / 1000));
  return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

export interface ToolFaceProps {
  name: string;
  spec: ToolSpec | undefined;
  /** why there is no spec, or no tools */
  missing?: string;
  tool: ToolDoc;
  state: ToolRunState | undefined;
  readOnly?: boolean;
  /** why Run can't be pressed here */
  runBlock?: string;
  onTool?: (next: ToolDoc) => void;
  onRun?: () => void;
  onShowModel?: (f: ToolRunFile) => void;
  /** the design page's clock */
  now?: number;
}

/** what a tool card shows, from its tool, its values and the server's state (the design page draws it with made-up ones) */
export function ToolFace({ name, spec, missing, tool, state, readOnly, runBlock, onTool, onRun, onShowModel, now }: ToolFaceProps) {
  const asked = spec ? askedParams(spec, tool.params, state?.wired) : {};
  const status: ToolStatus = toolStatus(state, asked);
  const clock = useClock(status === "running" && now === undefined);
  const at = now ?? clock;
  const [peek, setPeek] = useState<ToolRunFile | null>(null);
  const wired = state?.wired ?? {};
  const set = (p: string, v: string | number | undefined) => {
    const params = { ...tool.params };
    if (v === undefined || v === "") delete params[p];
    else params[p] = v;
    onTool?.({ ...tool, params });
  };
  const line =
    status === "running"
      ? `Running · ${Math.max(0, Math.round((at - (state?.ranAt ?? at)) / 1000))} s`
      : status === "error"
        ? (state?.error ?? "It failed")
        : status === "idle"
          ? spec
            ? "Not run yet: set its values and press Run."
            : (missing ?? "")
          : `${state?.ranBy ? `${state.ranBy} ran it` : "Ran"} ${state?.ranAt ? agoOf(state.ranAt, at) : ""}${state?.ms ? ` · ${(state.ms / 1000).toFixed(1)} s` : ""}`;
  return (
    <div className="ftool-card" data-tool={tool.id} data-tool-status={status} onPointerDown={(e) => e.stopPropagation()}>
      <div className="ftool-head">
        <span className="ftool-glyph" aria-hidden>
          ⚒
        </span>
        <span className="ftool-name">{spec?.name ?? name}</span>
        <span className="ftool-pill" data-tool-pill>
          {STATUS_WORD[status]}
        </span>
        {spec?.open && (
          <a className="ftool-open" href={spec.open} target="_blank" rel="noopener noreferrer" data-tool-open data-tip="Open this tool in Vision, with everything it has">
            Open in Vision ↗
          </a>
        )}
      </div>
      {spec ? <div className="ftool-about">{spec.about}</div> : <div className="ftool-missing" data-tool-missing>{missing}</div>}
      {tool.setUpBy && (
        <div className="ftool-setup">
          <AgentPill name={tool.setUpBy} tip={`${tool.setUpBy}, an agent, set this up; a person presses Run`} className="is-inline" />
          <span>set this up · a person presses Run</span>
        </div>
      )}
      {peek ? (
        <FilePeek file={peek} onBack={() => setPeek(null)} />
      ) : (
        <div className="ftool-scroll">
          {spec && spec.params.length > 0 && (
            <div className="ftool-params">
              {spec.params.map((p) => (
                <Field key={p.name} spec={p} value={tool.params[p.name]} wired={wired[p.name]} readOnly={readOnly || !onTool} onSet={(v) => set(p.name, v)} />
              ))}
            </div>
          )}
          <div className="ftool-run-row">
            <button type="button" className="f-pill is-accent ftool-run" data-tool-run disabled={Boolean(runBlock) || status === "running" || !onRun} data-tip={runBlock ?? "Run it on the server's computer: what it makes arrives on its ports"} onClick={onRun}>
              {status === "running" ? "Running…" : "Run"}
            </button>
            <span className="ftool-line" data-tool-line title={line}>
              <span className="ftool-dot" aria-hidden />
              <span className="ftool-line-text">{line}</span>
            </span>
          </div>
          {runBlock && !readOnly && status !== "running" && <div className="ftool-block">{runBlock}</div>}
          {status === "stale" && (
            <div className="ftool-stale" data-tool-stale>
              These results are for other values. Run again to bring them up to date.
            </div>
          )}
          {state?.summary && (
            <p className="ftool-summary" data-tool-summary>
              {state.summary}
            </p>
          )}
          {state?.metrics && state.metrics.length > 0 && (
            <div className="ftool-metrics">
              {state.metrics.slice(0, 9).map((m) => (
                <div key={m.label} className="ftool-metric">
                  <span className="ftool-metric-value">
                    {fmt(m.value)}
                    {m.unit && <span className="ftool-metric-unit"> {m.unit}</span>}
                  </span>
                  <span className="ftool-metric-label">{m.label}</span>
                </div>
              ))}
            </div>
          )}
          {state && state.files.length > 0 && (
            <ul className="ftool-files" data-tool-files>
              {state.files.map((f) => (
                <li key={f.fileId + f.name} className="ftool-file">
                  <span className="ftool-file-kind">{f.kind}</span>
                  {TEXT_KINDS.has(f.kind) || f.kind === "svg" ? (
                    <button type="button" className="ftool-file-name" data-tool-file={f.name} onClick={() => setPeek(f)} data-tip={`Open ${base(f.name)} here`}>
                      {base(f.name)}
                    </button>
                  ) : (
                    <a className="ftool-file-name" data-tool-file={f.name} {...fileLink(`/files/${f.fileId}`, base(f.name))} download={base(f.name)}>
                      {base(f.name)}
                    </a>
                  )}
                  <span className="ftool-file-size">{sizeOf(f.bytes)}</span>
                  {MODEL_KINDS.has(f.kind) && onShowModel && !readOnly && (
                    <button type="button" className="ftool-file-act" data-tool-show3d onClick={() => onShowModel(f)} data-tip="Put it on a CAD card wired to this port: it follows each run">
                      Show in 3D
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** a second's clock, only while something runs (nothing ticks at rest) */
function useClock(on: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

/** one of the tool's values: a number with its unit, a choice, or words; the wire's, when the wire sets it */
function Field({ spec, value, wired, readOnly, onSet }: { spec: ToolParamSpec; value: string | number | undefined; wired: string | number | undefined; readOnly?: boolean; onSet: (v: string | number | undefined) => void }) {
  const shown = value === undefined ? "" : String(value);
  const [draft, setDraft] = useState(shown);
  const [seen, setSeen] = useState(shown);
  // someone else (or an undo) changed it: show theirs
  if (seen !== shown) {
    setSeen(shown);
    setDraft(shown);
  }
  const fromWire = wired !== undefined;
  const label = (
    <span className="ftool-field-label" title={spec.label}>
      {spec.label}
    </span>
  );
  if (fromWire)
    return (
      <label className="ftool-field is-wired" data-tool-field={spec.name}>
        {label}
        <span className="ftool-field-wire" data-tip="Set by what's wired into its params port">
          <span className="ftool-field-value">{String(wired)}</span>
          {spec.unit && <span className="ftool-field-unit">{spec.unit}</span>}
          <span className="ftool-wire-mark">from the wire</span>
        </span>
      </label>
    );
  if (spec.kind === "choice") {
    const def = spec.choices?.find((c) => c.value === String(spec.default));
    return (
      <label className="ftool-field" data-tool-field={spec.name}>
        {label}
        <select data-tool-param={spec.name} value={shown} disabled={readOnly} onChange={(e) => onSet(e.target.value || undefined)}>
          <option value="">{def ? `${def.label} (its own)` : "its own"}</option>
          {spec.choices?.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  // a number is stepped (components/Stepper.tsx): − and + walk the step its default is written in, a typed value is
  // kept as typed inside the tool's bounds, and emptied it goes back to the tool's own
  if (spec.kind === "number")
    return (
      <label className="ftool-field" data-tool-field={spec.name}>
        {label}
        <Stepper
          label={spec.label}
          value={typeof value === "number" ? value : value === undefined || !Number.isFinite(Number(value)) ? undefined : Number(value)}
          unset={Number.isFinite(Number(spec.default)) ? Number(spec.default) : undefined}
          min={spec.min}
          max={spec.max}
          step={stepFor(spec.default)}
          unit={spec.unit}
          readOnly={readOnly}
          onChange={onSet}
          onClear={() => onSet(undefined)}
          field={{ "data-tool-param": spec.name }}
        />
      </label>
    );
  const commit = () => {
    if (draft === shown) return;
    onSet(draft.trim() || undefined);
  };
  return (
    <label className="ftool-field" data-tool-field={spec.name}>
      {label}
      <span className="ftool-field-input">
        <input
          data-tool-param={spec.name}
          value={draft}
          placeholder={String(spec.default)}
          spellCheck={false}
          readOnly={readOnly}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") commit();
          }}
        />
        {spec.unit && <span className="ftool-field-unit">{spec.unit}</span>}
      </span>
    </label>
  );
}

/** a file the tool made, opened in the card: its words (G-code, DXF, CSV, JSON) or its picture (an SVG, drawn as an image: it runs nothing) */
function FilePeek({ file, onBack }: { file: ToolRunFile; onBack: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [pic, setPic] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const svg = file.kind === "svg";
  useEffect(() => {
    let live = true;
    let url: string | null = null;
    fetchFile(`/files/${file.fileId}`, svg ? {} : { headers: { range: "bytes=0-65535" } })
      .then(async (r) => {
        if (!r.ok && r.status !== 206) throw new Error(`the server answered ${r.status}`);
        const body = await r.text();
        if (!live) return;
        if (svg) {
          url = URL.createObjectURL(new Blob([body], { type: "image/svg+xml" }));
          setPic(url);
        } else setText(body);
      })
      .catch((e: Error) => live && setErr(e.message));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.fileId, svg]);
  return (
    <div className="ftool-peek" data-tool-peek={file.name}>
      <div className="ftool-peek-head">
        <button type="button" className="ftool-peek-back" onClick={onBack} data-tool-peek-back>
          ← Back
        </button>
        <span className="ftool-peek-name">{file.name}</span>
        <a className="ftool-peek-dl" {...fileLink(`/files/${file.fileId}`, base(file.name))} download={base(file.name)}>
          Download
        </a>
      </div>
      {err ? (
        <div className="ftool-peek-err">Couldn't open it: {err}</div>
      ) : svg ? (
        pic ? <img className="ftool-peek-pic" src={pic} alt={file.name} draggable={false} /> : <div className="ftool-peek-wait"><Loading>{`Opening ${file.name}…`}</Loading></div>
      ) : text !== null ? (
        <pre className="ftool-peek-text" data-tool-peek-text>
          {text}
          {file.bytes > 65536 ? `\n… the first 64 KB of ${sizeOf(file.bytes)}: Download has all of it` : ""}
        </pre>
      ) : (
        <div className="ftool-peek-wait"><Loading>{`Opening ${file.name}…`}</Loading></div>
      )}
    </div>
  );
}
