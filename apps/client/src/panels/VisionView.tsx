import { useEffect, useRef, useState } from "react";
import { VISION_CAD_EXT, VISION_LISTS, VISION_NATIVE, recordsToRows, toRecords, uid, type FlowRecord, type VisionLive } from "@foundation/protocol";
import { FLOWFORM } from "../backend/line";
import { api, ApiError } from "../lib/api";
import { useCapabilities } from "../lib/capabilities";
import { atServerComputer } from "../lib/formTools";
import { useActiveBoard } from "../shell/Presence";
import { emitPort, getState, isHosted, type PanelMeta } from "../state/store";
import { getUi, toast, useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import "./vision.css";

type List = (typeof VISION_LISTS)[number];
type Tab = "window" | List;
const LABEL = { window: "Window", projects: "Projects", systems: "Systems", cad: "CAD" };
type Local = { board: string; panel: PanelMeta };

function canUse({ board, panel }: Local) {
  const sync = activeBoard();
  return sync?.boardId === board && !sync.isReadOnly && getUi().role !== "viewer" &&
    getState().panels[panel.id]?.connector === VISION_NATIVE;
}

export function VisionBody({ panel }: { panel: PanelMeta }) {
  const sync = useActiveBoard();
  const caps = useCapabilities();
  const role = useUi().role;
  const local = !FLOWFORM && atServerComputer() && caps.local.vision && role !== "viewer" && sync && !sync.isReadOnly
    ? { board: sync.boardId, panel } : undefined;
  return <VisionFace key={JSON.stringify([panel.id, local?.board])} title={isHosted(panel) ? undefined : panel.name}
    outputs={panel.outputs} local={local} initial={local ? "window" : VISION_LISTS.find((list) => panel.outputs?.[list])} />;
}

type Link = { state: "idle"; error?: string } | { state: "connecting" } | { state: "live"; data: VisionLive };

export function VisionFace({ local, title, outputs, initial = "window" }: {
  local?: Local; title?: string; outputs?: PanelMeta["outputs"]; initial?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initial);
  const [link, setLink] = useState<Link>({ state: "idle" });
  const password = useRef<HTMLInputElement>(null);
  const poll = useRef<AbortController | null>(null);
  useEffect(() => () => poll.current?.abort(), []);

  function disconnect(error?: string) {
    poll.current?.abort();
    poll.current = null;
    setLink({ state: "idle", error });
  }

  function connect() {
    if (!local || !canUse(local) || poll.current || !password.current) return;
    const token = password.current.value.trim();
    password.current.value = "";
    if (!/^[a-f0-9]{64}$/.test(token)) return disconnect("Paste the 64-character AG-UI token from Vision settings.");
    const { signal } = poll.current = new AbortController();
    const path = `/api/boards/${encodeURIComponent(local.board)}/vision/live`;
    setLink({ state: "connecting" });
    let timer: number;
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    // Only this polling loop holds the token. The card keeps published rows alone.
    const read = async () => {
      if (signal.aborted) return;
      if (!canUse(local)) return disconnect();
      try {
        const data = await api<VisionLive>(path, { method: "POST", json: { token }, signal, redirect: "error" });
        if (signal.aborted) return;
        setLink({ state: "live", data });
        timer = window.setTimeout(read, 5000);
      } catch (error) {
        if (!signal.aborted) disconnect(error instanceof ApiError && [403, 502].includes(error.status) && !error.message.includes(token)
          ? error.message : "Check Foundation sharing and the AG-UI token in Vision settings, then reconnect.");
      }
    };
    void read();
  }

  const live = link.state === "live" ? link.data : undefined;
  const lists = tab === "projects" || tab === "systems";
  return (
    <div className="vision" data-vision-native onPointerDown={(e) => e.stopPropagation()}>
      {title && <div className="connector-name">{title}</div>}
      <div className="vision-tools">
        <div className="vision-tabs" role="group" aria-label="Vision views">
          {(["window", ...VISION_LISTS] as const).map((id) => (
            <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{LABEL[id]}</button>
          ))}
        </div>
        {link.state !== "idle" && <button type="button" className="f-pill" onClick={() => disconnect()}>Disconnect</button>}
      </div>
      {tab === "window" && <WindowPreview local={local} />}
      {lists && local && link.state === "idle" && (
        <>
          <div>Enable Foundation sharing in Vision settings to read Lab projects and SystemForm systems. Disconnect to forget the token.</div>
          <div className="vision-tools">
            <input className="f-input" type="password" ref={password} autoComplete="off" spellCheck={false}
              aria-label="Vision AG-UI token" placeholder="Vision AG-UI token"
              onPaste={(e) => e.stopPropagation()} onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") connect();
              }} />
            <button type="button" className="f-pill is-accent" onClick={connect}>Connect</button>
          </div>
          {link.error && <div role="alert">{link.error}</div>}
        </>
      )}
      {lists && link.state === "connecting" && <div role="status">Connecting to Vision…</div>}
      {lists && <DataList list={tab} local={local} shared={outputs?.[tab]} rows={tab === "projects"
        ? live?.projects.map(({ id, title, updatedMs }) => ({ id, title, updatedMs }))
        : live?.systems.map(({ id, title, components, connections, updatedMs }) => ({ id, title, components, connections, updatedMs }))} />}
      {tab === "cad" && <Library local={local} shared={outputs?.cad} />}
    </div>
  );
}

function WindowPreview({ local }: { local?: Local }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"idle" | "choosing" | "playing" | "failed">("idle");
  const available = !!navigator.mediaDevices?.getDisplayMedia;
  function stop(element: HTMLVideoElement) {
    const stream = element.srcObject as MediaStream | null;
    stream?.getTracks().forEach((track) => track.stop());
    element.srcObject = null;
  }
  useEffect(() => {
    const element = video.current;
    return () => { if (element) stop(element); };
  }, []);

  async function choose() {
    const element = video.current;
    if (!element || !local || !canUse(local)) return;
    setState("choosing");
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "window" }, audio: false });
      if (video.current !== element || !canUse(local)) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      element.srcObject = stream;
      stream.getVideoTracks()[0].onended = () => {
        if (element.srcObject === stream) {
          stop(element);
          setState("idle");
        }
      };
      setState("playing");
    } catch (e) {
      stop(element);
      setState(e instanceof DOMException && e.name === "NotAllowedError" ? "idle" : "failed");
    }
  }

  if (!local) return <div className="vision-empty">Only an editor on the server’s computer can preview a window. Published lists appear in the other views.</div>;
  if (!available) return <div className="vision-empty">Window capture is unavailable here. Open this grid in a desktop browser on the server’s computer.</div>;
  return (
    <>
      <video hidden={state !== "playing"} ref={video} muted playsInline autoPlay aria-label="Local window preview" />
      {state === "playing" ? (
        <div className="vision-tools">
          Only you can see this window.
          <button type="button" className="f-pill" onClick={() => { stop(video.current!); setState("idle"); }}>Stop preview</button>
        </div>
      ) : (
        <div className="vision-empty">
          <strong>Preview a running app</strong>
          <div>Open Vision or another desktop app, then choose its window. The silent preview stays on this computer and stops when you leave this view.</div>
          <button type="button" className="f-pill is-accent" disabled={state === "choosing"} onClick={() => void choose()}>
            {state === "choosing" ? "Choosing…" : "Choose window"}
          </button>
          {state === "failed" && <div role="alert">Couldn’t preview that window. Check screen capture permissions and try again.</div>}
        </div>
      )}
    </>
  );
}

type Revision = { id: string; n: number; name: string; ext: string; size: number; sha256: string };
type LibraryResult = { designs: { id: string; title: string; revisions: Revision[] }[]; note?: string };
type Model = { id: string; title: string; revision: string; revisionNumber: number; file: string; size: number; sha256: string };

function Library({ local, shared }: { local?: Local; shared: unknown }) {
  const [rows, setRows] = useState<Model[]>();
  const [selected, select] = useState<Model>();
  // Retrying after a lost reply must return the original card.
  const pending = useRef<{ key: string; id: string } | null>(null);
  const [busy, setBusy] = useState<"read" | "add">();
  const [note, setNote] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function read() {
    if (!local || !canUse(local) || busy) return;
    const { signal } = request.current = new AbortController();
    setBusy("read");
    setNote("");
    select(undefined);
    setRows(undefined);
    try {
      const lib = await api<LibraryResult>("/api/vision/modelform", { signal, cache: "no-store" });
      if (signal.aborted) return;
      const models = lib.designs.flatMap(({ id, title, revisions }) => {
        const r = revisions.find((item) => VISION_CAD_EXT.includes(item.ext));
        return r ? [{ id, title, revision: r.id, revisionNumber: r.n, file: r.name, size: r.size, sha256: r.sha256 }] : [];
      });
      setRows(models);
      const missing = lib.designs.length - models.length;
      setNote(lib.note || (missing ? `${missing} design${missing === 1 ? " has" : "s have"} no supported CAD revision.` : ""));
    } catch {
      if (!signal.aborted) setNote("Couldn’t read the Model Library. Check that Vision has saved models here and try again.");
    } finally {
      if (!signal.aborted) setBusy(undefined);
    }
  }

  async function add() {
    if (!local || !canUse(local) || !selected || busy) return;
    const { signal } = request.current = new AbortController();
    const { board, panel } = local;
    const key = JSON.stringify([board, panel.sectionId, selected.id, selected.revision]);
    if (pending.current?.key !== key) pending.current = { key, id: uid("cad") };
    setBusy("add");
    try {
      const file = await api<{ id: string; name: string }>(`/api/boards/${encodeURIComponent(board)}/vision/cad`, {
        method: "POST", signal,
        json: { request_id: pending.current.id, design: selected.id, revision: selected.revision, section: panel.sectionId },
      });
      if (!signal.aborted) {
        pending.current = null;
        setNote("");
        toast(`Added ${file.name} to the grid`, "ok");
        select(undefined);
      }
    } catch (error) {
      if (!signal.aborted) setNote(error instanceof ApiError && [404, 409].includes(error.status)
        ? error.message : "Couldn’t add that revision. Read the library again to check for changes.");
    } finally {
      if (!signal.aborted) setBusy(undefined);
    }
  }

  return (
    <>
      {local && <div className="vision-tools">
        <span>Latest supported revision per design</span>
        <button type="button" className="f-pill" disabled={!!busy} onClick={() => void read()}>{busy === "read" ? "Reading…" : "Read Model Library"}</button>
      </div>}
      {note && <div role="status">{note}</div>}
      <DataList list="cad" rows={rows} shared={shared} local={local}
        choose={rows && ((index) => <input type="radio" name={`cad-${local?.panel.id}`} checked={selected === rows[index]}
          disabled={!!busy} onChange={() => select(rows[index])} />)} />
      {!!rows?.length && <div className="vision-tools">
        <span>Add a shared copy of the selected file.</span>
        <button type="button" className="f-pill is-accent" disabled={!!busy || !selected} onClick={() => void add()}>
          {busy === "add" ? "Adding…" : "Add CAD to grid"}
        </button>
      </div>}
    </>
  );
}

function DataList({ list, rows, shared, local, choose }: {
  list: List; rows?: FlowRecord[]; shared: unknown; local?: Local; choose?: (index: number) => React.ReactNode;
}) {
  const records = rows ?? toRecords(shared);
  const port = local?.panel.ports.find((p) => p.dir === "out" && p.name === list);
  const published = rows && JSON.stringify(recordsToRows(rows)) === JSON.stringify(shared);
  function publish() {
    if (!rows || !local || !port || !canUse(local)) return;
    emitPort(local.panel.id, port.id, recordsToRows(rows));
  }
  if (!records.length) return <div className="vision-empty">
    {rows ? `No ${LABEL[list].toLowerCase()} found in Vision.` : "No snapshot has been published yet."}
  </div>;
  return (
    <>
      <div className="vision-tools">
        <strong>{rows ? list === "cad" ? "Local library" : "Live in Vision" : "Published snapshot"} · {records.length}</strong>
        {rows && port && <button type="button" className="f-pill" disabled={!!published} onClick={publish}>
          {published ? "Published" : `Publish ${list === "cad" ? "CAD" : list}`}
        </button>}
      </div>
      {rows && <div>Publishing shares this list with everyone on the grid and Code Mode.{list === "cad" ? " Files stay local." : ""}</div>}
      <div className="vision-list">
        {records.map((r, i) => {
          const time = typeof r.updatedMs === "number" ? new Date(r.updatedMs).toLocaleString() : "";
          const details = [
            typeof r.components === "number" && `${r.components} components`,
            typeof r.connections === "number" && `${r.connections} connections`,
            typeof r.file === "string" && (typeof r.revisionNumber === "number" ? `r${r.revisionNumber} · ${r.file}` : r.file),
            typeof r.size === "number" && `${r.size.toLocaleString()} bytes`,
            time,
          ].filter(Boolean).join(" · ");
          return (
            <label key={i} className="vision-item">
              {choose?.(i)}
              <span><strong>{typeof r.title === "string" ? r.title : "Untitled"}</strong>{details && <span>{details}</span>}</span>
            </label>
          );
        })}
      </div>
    </>
  );
}
