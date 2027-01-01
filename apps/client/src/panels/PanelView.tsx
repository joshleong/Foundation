/**
 * Panels — everything on the grid that isn't a spreadsheet primitive: live
 * apps and web pages, machines, uploaded files, company connectors, agent
 * jobs and Hermes asks. One frame (ObjectFrame), one header vocabulary, ports
 * on the edges for wiring.
 *
 * Performance: a live <iframe> is the most expensive thing on the board, so a
 * frame only mounts while its card is on screen and big enough to read
 * (≥ 0.3 zoom); otherwise a poster stands in. Frames take pointer input only
 * once engaged (click), so panning the grid over them stays smooth.
 */

import { inkWords } from "../ink/surface";
import { useStoreSlice } from "../state/slices";
import { usePaperColor } from "../lib/cardPaper";
import { assetSrc, useFlowformSrc } from "../flowform/media";
import { openNeuron } from "../neuron/open";
import { JobWhat, type JobShown } from "./JobWhat";
import { CollectionBody } from "./CollectionView";
import { LocalBody } from "./LocalView";
import { NodeBody } from "./NodeView";
import { ChartBody } from "./ChartView";
import { ChannelNubs } from "../components/ChannelNubs";
import { ToolBody } from "./ToolView";
import { VisionBody } from "./VisionView";
import { PortLabel, portHoverProps } from "../shell/portHover";
import { DesignBody, GridLinkBody, KanbanBody } from "./SystemCards";
import { PlanCardBody } from "./PlanCardView";
import { ArtCardBody, ArtPill } from "./ArtCardView";
import { useCadPaper, type PaperChoice } from "../cad/CadPaper";
import { CadFeedStrip, isFed } from "../cad/CadFeedStrip";
import { MODEL_EXT } from "../cad/model";
import { setCadFacts, useCadLook } from "../cad/look";
import { CAD, TABULAR, TEXTY, csvShape, fileOf, setCsvShape } from "./fileCard";
import { FileTray } from "./FileTray";
import { PartsPicture } from "./PartsPicture";
import { Suspense, lazy, memo, useEffect, useMemo, useRef, useState } from "react";
import { CardButton } from "../components/CardChrome";
import type { MenuItem } from "../components/ContextMenu";
import { AppConnection } from "./AppConnection";
import { drawnScale, isHosted, emitPort, getState, subscribe, inputValue, movePanel, removePanel, requestSnap, resizePanel, sectionBodyRect, updatePanel, usePanel, type PanelMeta } from "../state/store";
import { drawnScaleOf } from "./scaledMouse";
import { ObjectFrame } from "../components/ObjectFrame";
import { beginConnect, beginDetach, beginGather, usePortLayout } from "../shell/AgentLayer";
import { landingsOf, toneOf } from "../shell/ports";
import { CHARACTER_TYPE, pageInBrowser, pageLoopFrom, partsPictureFrom, VISION_NATIVE } from "@foundation/protocol";
import { api, fetchFile, uploadFile } from "../lib/api";
import { fileLink, useFileSrc } from "../lib/fileSrc";
import { ProgressiveImage } from "../components/ProgressiveImage";
import { askAgent, getUi, toast, useUi } from "../state/ui";
import { camera, onCamera } from "../state/camera";
import { activeBoard } from "../sync/board";
import { StageBody } from "./StageView";
import { onConnectorChange } from "../lib/connectorEvents";
import { HuddleBody } from "./HuddleView";
import { ChatBareButton, ChatCardBody } from "./ChatCardView";

const PipelineBody = lazy(() => import("./PipelineView").then((m) => ({ default: m.PipelineBody })));
const ReviewBody = lazy(() => import("./ReviewView").then((m) => ({ default: m.ReviewBody })));
const ChecklistBody = lazy(() => import("./ChecklistView").then((m) => ({ default: m.ChecklistBody })));
const CityBody = lazy(() => import("../city/CityView").then((m) => ({ default: m.CityBody })));
const UploaderBody = lazy(() => import("./UploaderView").then((m) => ({ default: m.UploaderBody })));
const ReplayBody = lazy(() => import("./ReplayView").then((m) => ({ default: m.ReplayBody })));
const CadPreview = lazy(() => import("../cad/CadPreview").then((m) => ({ default: m.CadPreview })));
import { SlackBody } from "./SlackView";
import { CrewCardBody } from "../components/SectionAgents";
import { AppToolAsks, MachineBody, machineAction } from "./MachineView";
import { CharacterBody } from "./CharacterView";
import { machinePage, type FromMachine, type MachinePage } from "./machinePage";
import { bridgeAccepts, bridgeTarget, frameAllow, frameFor, type FrameDecision } from "./frameSandbox";
import { refreshSavedApps, useFrameContext } from "../lib/frames";
import { countRender } from "../state/renders";
import { putInUse, modHeld } from "../lib/cardUse";
import { useCalmAdmit } from "../lib/calm";
import { keys } from "../lib/keys";
import { FullscreenBar, useFullscreenCard } from "../components/Fullscreen";
import { HostPage } from "./HostPage";
import { RecordedPage, type OnPage } from "./RecordedPage";
import { FLOWFORM } from "../backend/line";
import { MeetingGlyph } from "./MeetingGlyph";
import { drawingFromFile, isSvgFile, openDrawing } from "../vector/drawings";
import { VectorBody } from "../vector/VectorCard";
import { FactoryTwinBody, RELOAD_FRAMES, TWIN_CONNECTOR } from "./FactoryTwinView";

/**
 * Panels that are words (a connector's numbers, a list, a conversation): drawn too small to read, their name stands
 * over their top edge on Foundation Beta (lib/farDetail.ts); on Foundation every card keeps the name row it has, at
 * its own size (2026-12-31, Josh: "keep them stable to that level of zoom"). A panel that is a picture, a page or a screen keeps its whole face.
 */
const WORD_PANELS = new Set<string>(["node", "chart", "connector", "checklist", "chat", "tool", "slack", "review", "plancard", "local", "kanban", "crew", "ask"]);

interface Props {
  panel: PanelMeta;
  pos: { x: number; y: number };
  isActive: boolean;
  getScale(): number;
  /** the section hosts this app: it fills the section, ports on the section's edges, no frame of its own */
  hosted?: boolean;
}


const GLYPH: Record<PanelMeta["panel"], string> = {
  app: "◳",
  link: "↗",
  file: "▣",
  machine: "▣",
  agent: "✦",
  connector: "◉",
  ask: "✉",
  stage: "◆",
  huddle: "◐",
  slack: "◇",
  crew: "✦",
  character: "☺",
  grid: "▦",
  kanban: "▥",
  plancard: "▤",
  artcard: "▨",
  design: "◐",
  pipeline: "⇢",
  collection: "❖",
  replay: "◷",
  uploader: "⇪",
  local: "⌂",
  chat: "#",
  node: "⌁",
  chart: "▟",
  tool: "⚒",
  review: "▶",
  checklist: "☑",
  city: "◍",
  vector: "✎",
};

export const PanelView = memo(function PanelView({ panel, pos, isActive, getScale, hosted }: Props) {
  countRender("PanelView");
  const layout = usePortLayout(panel);
  const fullscreen = useFullscreenCard() === panel.id;
  const cad = panel.panel === "file" && panel.status !== "running" && CAD.test(fileOf(panel).name);
  const tint = usePaperColor(panel.panel === "checklist");
  const paper = useCadPaper(cad ? activeBoard()?.boardId : undefined, panel.id);
  const ports = (
    <>
      {panel.ports.map((p) => {
        const l = layout.get(p.id);
        if (!l) return null;
        const connected = l.slots.size > 0;
        const value = p.dir === "out" ? panel.outputs?.[p.id] : inputValue(panel.id, p.id);
        return (
          <div
            key={p.id}
            className={`port port-${p.dir}${connected ? " is-connected" : ""}${value !== undefined ? " has-value" : ""}`}
            data-panel={panel.id}
            data-port-id={p.id}
            data-type={p.type ?? "json"}
            style={{ top: l.y, height: l.height, ["--wire-tone" as string]: toneOf(p.type) }}
            // a node's open input draws a wire backwards: let go over a note, a table or a card's output (AgentLayer)
            onPointerDown={(e) => (p.dir === "out" ? beginConnect(e, panel.id, p.id) : connected ? beginDetach(e, panel.id, p.id) : panel.panel === "node" ? beginGather(e, panel.id, p.id) : undefined)}
            {...portHoverProps(panel.id, p.id)}
          >
            <PortLabel panel={panel} port={p} hint={p.dir === "out" ? "drag to connect it to another card" : connected ? "drag to re-route" : panel.panel === "node" ? "drop a wire here, or drag to a note or a table" : "drop a wire here"} />
          </div>
        );
      })}
    </>
  );

  // a chat card can take its paper away, as a note can (2026-11-25)
  const chat = panel.panel === "chat";
  const app = hasAppBridge(panel);
  const primary = app ? <AppAccess key={panel.url} panel={panel} /> : chat ? <ChatBareButton panel={panel} /> : panel.panel === "artcard" ? <ArtPill panel={panel} /> : null;

  // a page with a recording of itself plays that at rest, and loads only when someone uses the card (RecordedPage.tsx)
  const loop = !FLOWFORM && (panel.panel === "app" || panel.panel === "link") ? pageLoopFrom(panel.loop) : null;

  const body =
    panel.panel === "machine" && (panel.machine || panel.vm || panel.remote) ? (
      <MachineBody panel={panel} />
    ) : loop ? (
      <>
        <RecordedPage key={loop.file} panel={panel} loop={loop} page={(onPage) => (pageInBrowser(panel) ? <BrowserPage panel={panel} onPage={onPage} /> : <LiveFrame panel={panel} onPage={onPage} />)} />
        {panel.mcp && <AppToolAsks panelId={panel.id} viewer={getUi().role === "viewer"} />}
      </>
    ) : pageInBrowser(panel) ? (
      <BrowserPage panel={panel} />
    ) : panel.panel === "app" || panel.panel === "link" || panel.panel === "machine" ? (
      <LiveFrame panel={panel} />
    ) : panel.panel === "file" ? (
      <FilePreview panel={panel} paper={paper} />
    ) : panel.panel === "connector" && panel.connector === TWIN_CONNECTOR ? (
      <TwinConnectorBody panel={panel} />
    ) : panel.panel === "connector" && panel.connector === VISION_NATIVE ? (
      <VisionBody panel={panel} />
    ) : panel.panel === "connector" ? (
      <ConnectorBody panel={panel} />
    ) : panel.panel === "ask" ? (
      <AskBody panel={panel} />
    ) : panel.panel === "stage" ? (
      <StageBody panel={panel} />
    ) : panel.panel === "huddle" ? (
      <HuddleBody panel={panel} />
    ) : panel.panel === "slack" ? (
      <SlackBody panel={panel} />
    ) : panel.panel === "character" ? (
      <CharacterBody panel={panel} />
    ) : panel.panel === "grid" ? (
      <GridLinkBody panel={panel} />
    ) : panel.panel === "kanban" ? (
      <KanbanBody panel={panel} />
    ) : panel.panel === "plancard" ? (
      <PlanCardBody panel={panel} />
    ) : panel.panel === "artcard" ? (
      <ArtCardBody panel={panel} isActive={isActive} />
    ) : panel.panel === "design" ? (
      <DesignBody panel={panel} />
    ) : panel.panel === "pipeline" ? (
      <Suspense fallback={null}><PipelineBody panel={panel} /></Suspense>
    ) : panel.panel === "local" ? (
      <LocalBody panel={panel} />
    ) : panel.panel === "collection" ? (
      <CollectionBody panel={panel} />
    ) : panel.panel === "replay" ? (
      <Suspense fallback={null}><ReplayBody panel={panel} /></Suspense>
    ) : panel.panel === "uploader" ? (
      <Suspense fallback={null}><UploaderBody panel={panel} /></Suspense>
    ) : panel.panel === "chat" ? (
      <ChatCardBody panel={panel} />
    ) : panel.panel === "node" ? (
      <NodeBody panel={panel} />
    ) : panel.panel === "chart" ? (
      <ChartBody panel={panel} />
    ) : panel.panel === "tool" ? (
      <ToolBody panel={panel} />
    ) : panel.panel === "review" ? (
      <Suspense fallback={null}><ReviewBody panel={panel} /></Suspense>
    ) : panel.panel === "checklist" ? (
      <Suspense fallback={null}><ChecklistBody panel={panel} /></Suspense>
    ) : panel.panel === "city" ? (
      <Suspense fallback={null}><CityBody panel={panel} /></Suspense>
    ) : panel.panel === "crew" ? (
      <CrewCardBody sectionId={panel.sectionId} />
    ) : panel.panel === "vector" ? (
      <VectorBody panel={panel} />
    ) : (
      <AgentBody panel={panel} />
    );

  if (hosted) {
    // an app section: each wire lands on the edge facing its other end; unwired ports wait on the sides
    const st = getState();
    const sec = st.sections[panel.sectionId];
    const bodyRect = sec ? sectionBodyRect(st.grid, sec) : null;
    const landings = landingsOf(panel.id);
    const hostedPorts = panel.ports.map((p) => {
      const mine = landings.filter((l) => l.port === p.id);
      const value = p.dir === "out" ? panel.outputs?.[p.id] : inputValue(panel.id, p.id);
      const label = <PortLabel panel={panel} port={p} hint={p.dir === "out" ? "drag to connect it to another card" : "drag to re-route"} />;
      if (!mine.length || !bodyRect) {
        const l = layout.get(p.id);
        if (!l) return null;
        return (
          <div
            key={p.id}
            className={`port port-${p.dir}${value !== undefined ? " has-value" : ""}`}
            data-panel={panel.id}
            data-port-id={p.id}
            data-type={p.type ?? "json"}
            style={{ top: l.y, height: l.height, ["--wire-tone" as string]: toneOf(p.type) }}
            onPointerDown={(e) => (p.dir === "out" ? beginConnect(e, panel.id, p.id) : p.type === CHARACTER_TYPE ? beginGather(e, panel.id, p.id) : undefined)}
            {...portHoverProps(panel.id, p.id)}
          >
            {label}
          </div>
        );
      }
      return mine.map((l) => (
        <div
          key={l.link}
          className={`port port-${p.dir} port-at-${l.side} is-connected${value !== undefined ? " has-value" : ""}`}
          data-panel={panel.id}
          data-port-id={p.id}
          data-type={p.type ?? "json"}
          style={{ left: l.x - bodyRect.x - 7, right: "auto", top: l.y - bodyRect.y, height: 14, ["--wire-tone" as string]: toneOf(p.type) }}
          onPointerDown={(e) => (p.dir === "out" ? beginConnect(e, panel.id, p.id) : beginDetach(e, panel.id, p.id))}
          {...portHoverProps(panel.id, p.id)}
        >
          {label}
        </div>
      ));
    });
    return (
      <div
        className={`hosted-app fs-able panel-card kind-${panel.panel}${panel.status ? ` status-${panel.status}` : ""}`}
        data-panel-id={panel.id}
        data-obj-id={panel.id}
      >
        {fullscreen && <FullscreenBar id={panel.id} title={panel.name} url={panel.url} />}
        <div className={`panel-body panel-${panel.panel}`}>
          <div ref={inkWords} className="panel-inner">{body}</div>
        </div>
        {panel.ports.length > 0 && <div className="port-rail">{hostedPorts}</div>}
      </div>
    );
  }

  const isModel = panel.panel === "file" && MODEL_EXT.test(fileOf(panel).name);
  const isHuddle = panel.panel === "huddle" && !FLOWFORM;
  return (
    <ObjectFrame
      id={panel.id}
      // a huddle's card is known by its icon, which is also what it is held by (the name is on its face)
      byline={isHuddle ? <span className="huddle-mark" data-tip={panel.name}><MeetingGlyph name="huddle" /></span> : undefined}
      title={isModel || isHuddle ? panel.name : `${GLYPH[panel.panel]}  ${panel.name}`}
      pos={pos}
      width={panel.w}
      float={panel.float}
      isActive={isActive}
      getScale={getScale}
      onMove={(x, y) => movePanel(panel.id, x, y)}
      onResize={(dw, dh) => resizePanel(panel.id, panel.w + dw, panel.h + dh)}
      onRemove={() => removePanel(panel.id)}
      // a character is something a person paid to make: its card asks before it goes (the server takes the
      // character off every council with it; what was drawn stays in the archive)
      confirmRemove={panel.panel === "character" ? { name: panel.name, note: "Its pictures and files stay in the archive." } : undefined}
      primary={primary}
      moreItems={() => getUi().role === "viewer" ? [] : panelShortcuts(panel)}
      onOpen={panel.panel === "vector" ? () => openDrawing(panel.id) : undefined}
      // a drawing stands as a picture does: itself, with no bar over it
      chrome={panel.panel === "vector" ? "icons" : undefined}
      bodyClass={`panel-body panel-${panel.panel}`}
      // a city keeps its picture and is still called by its name from far off, as on a map
      farName={(FLOWFORM && WORD_PANELS.has(panel.panel)) || panel.panel === "city"}
      cardClass={`panel-card kind-${panel.panel}${panel.status ? ` status-${panel.status}` : ""}${chat && panel.bare ? " is-bare" : ""}${panel.panel === "city" ? " is-landed" : ""}${panel.panel === "vector" ? " media-card is-clear has-pill" : ""}`}
      // a model's tools are what it is selected for: out with it, folded by its button. Its whole bar drags it, so
      // the marks at the head of it, which do nothing of their own, are left off
      trayStartsOpen={isModel}
      grip={!isModel && !isHuddle}
      // A full-screen model already has a FileTray inside its CAD viewer.
      tray={panel.panel === "file" && panel.status !== "running" && !(fullscreen && cad && MODEL_EXT.test(fileOf(panel).name))
        ? <FileTray panel={panel} paper={paper} />
        : undefined}
      data={{ "panel-id": panel.id, ...(tint && { "card-paper": tint }), ...(paper && { "cad-paper": paper.value }) }}
      openUrl={panel.url}
      overlay={panel.panel === "chart" ? <ChannelNubs id={panel.id} /> : panel.ports.length ? <div className="port-rail">{ports}</div> : null}
    >
      <div ref={inkWords} style={{ ["--h" as string]: `${panel.h}px` }} className="panel-inner card-fill">
        {body}
      </div>
    </ObjectFrame>
  );
});

function hasAppBridge(panel: PanelMeta) {
  return panel.panel === "app" && !!panel.url && !panel.fromMachine && !pageInBrowser(panel);
}

function panelShortcuts(panel: PanelMeta) {
  const { id, repo, mcp, url, name, loop } = panel;
  const items: (MenuItem & { label: string; action: () => void })[] = [];
  if (panel.panel === "vector") items.push({ icon: "✎", label: "Edit the drawing", action: () => openDrawing(id) });
  if (!FLOWFORM && isSvgFile(panel)) items.push({ icon: "✎", label: "Edit as a drawing", action: () => void drawingFromFile(panel) });
  if (url) items.push({ icon: "↗", label: "Open in a browser tab", action: () => window.open(url, "_blank", "noopener") });
  if (loop && !FLOWFORM && getUi().role !== "viewer") items.push({ icon: "◌", label: "Remove the recording", action: () => updatePanel(id, { loop: undefined }) });
  if (repo) items.push({ face: <GithubGlyph />, label: "Repository", sub: repo, action: () => openRepo(repo) });
  if (mcp) items.push({ icon: "MCP", label: "MCP tools", sub: mcp, agent: true, action: () => askAgent(`List the MCP tools of “${name}” and tell me what it can do.`) });
  return items;
}

export function PanelActions({ panel }: { panel: PanelMeta; ask?: boolean }) {
  return (
    <>
      {hasAppBridge(panel) && <AppAccess key={panel.url} panel={panel} />}
      {panelShortcuts(panel).map((item) => (
        <CardButton
          key={item.label}
          className={item.agent ? "panel-chip is-mcp" : item.sub ? "panel-chip" : undefined}
          label={item.sub ? `${item.label} · ${item.sub}` : item.label}
          onClick={item.action}
        >
          {item.face ?? item.icon}
        </CardButton>
      ))}
    </>
  );
}

function AppAccess({ panel }: { panel: PanelMeta }) {
  const ctx = useFrameContext();
  const viewer = useUi().role === "viewer";
  const [state, setState] = useState<"save" | "trust" | "saving">("save");
  const decision = useMemo(() => (panel.url ? frameFor(panel.url, ctx) : null), [panel.url, ctx]);
  const links = useStoreSlice((s) => s.links, Object.is);
  const { inputs, wires } = useMemo(() => {
    const attached = Object.values(links).filter(({ from, to }) => from.panel === panel.id || to.panel === panel.id);
    const inbound = new Set(attached.filter(({ to }) => to.panel === panel.id).map(({ to }) => to.port));
    const inputs = panel.ports.filter((p) => p.dir === "in" && inbound.has(p.id)).map((p) => p.name);
    return { inputs, wires: attached.length };
  }, [links, panel.id, panel.ports]);

  useEffect(() => {
    if (state !== "trust") return;
    const t = setTimeout(() => setState("save"), 6000);
    return () => clearTimeout(t);
  }, [state]);
  if (viewer || !ctx.ready || !decision?.ok) return null;
  if (decision.trusted) {
    return <AppConnection state="saved" wires={wires} onPress={() => openNeuron({ kind: "card", id: panel.id })} />;
  }
  if (state === "save") return <AppConnection state="save" inputs={inputs} onPress={() => setState("trust")} />;

  if (state === "saving") return <AppConnection state="saving" />;

  const save = async () => {
    setState("saving");
    try {
      await api("/api/apps", {
        method: "POST",
        json: { name: panel.name, url: decision.url, repo: panel.repo, mcp: panel.mcp, description: panel.text, ports: panel.ports.map(({ name, dir, type }) => ({ name, dir, type })) },
      });
      await refreshSavedApps();
      toast(`Saved · ${panel.name} now takes what its wires bring`, "ok");
    } catch (e) {
      toast((e as Error).message || "Couldn't save this app", "bad");
    } finally {
      setState("save");
    }
  };
  return <AppConnection state={state} origin={decision.origin} onPress={save} onCancel={() => setState("save")} />;
}

export { GLYPH as PANEL_GLYPH };

// ---------- live frames (apps, links, machines) ----------

/**
 * Whether a live body runs: on screen (with 200 px to spare) and drawn at
 * minScale or more. Drawn means the camera's zoom times its section's fit
 * (store.drawnScale): a page fitted to 40 % at zoom 0.5 is drawn at 20 %, a
 * poster. Checked when it mounts, as the camera moves and as the fit changes.
 */
export function useOnScreen(ref: React.RefObject<HTMLElement | null>, minScale = 0.3) {
  // one state, near AND big enough: a card that comes near while drawn too small (a studio zoomed out) doesn't
  // render again for it. Two states re-rendered every character card passing the screen's edge as you panned
  const [live, setLive] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // fitted when it's in a section's flow; a hosted app fills its section at full size
    const section = el.closest(".section-content") ? (el.closest<HTMLElement>("[data-section-id]")?.dataset.sectionId ?? null) : null;
    let zoom = camera.scale;
    let near = false;
    // the section's fit says how big its docked cards are drawn; a card floating in a flow section (a machine laid
    // after a studio's collection, 2026-11-17) is drawn at its own size, so when the fit says too small the page is
    // asked how big it really is. That asking is a layout read (2026-11-24): it's asked only of a card near the
    // screen, only when the zoom or the fit may have changed (a pan changes neither), and every card's question
    // waits for one pass a frame that reads them all and then writes (onScreenPass), never a read after a write
    let big = false;
    const measure = () => drawnScale(zoom, section) >= minScale || (near && drawnScaleOf(el) >= minScale);
    const apply = (b: boolean) => {
      if (b === big && el.dataset.big !== undefined) return;
      big = b;
      setLive(near && b);
      el.dataset.big = b ? "1" : "0"; // what it read, for a check to see
    };
    const check = () => askOnScreen(el, measure, apply);
    const io = new IntersectionObserver(
      (entries) => {
        // the newest word: two changes can arrive in one call (off screen as it mounts, then framed, on a busy
        // page), oldest first. Reading the first left a framed card "not near" until it left and came back
        const e = entries[entries.length - 1];
        near = e.isIntersecting;
        setLive(near && big);
        el.dataset.seen = near ? "1" : "0";
        // measured mid-animation (a snap, a section's fit still springing) it can read small: asked again as it comes into view
        if (near) check();
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    apply(drawnScale(zoom, section) >= minScale);
    const off = onCamera((c) => {
      if (c.scale === zoom) return;
      zoom = c.scale;
      check();
    });
    const offFit = section ? subscribe(() => near && check()) : () => {};
    // …and each second while it reads too small and is near
    const again = setInterval(() => !big && near && check(), 1000);
    return () => {
      io.disconnect();
      clearInterval(again);
      off();
      offFit();
      ON_SCREEN_ASKS.delete(el);
    };
  }, [ref, minScale]);
  return live;
}

/** the cards waiting to be measured this frame: one rAF reads every card's size, then sets what each read */
const ON_SCREEN_ASKS = new Map<HTMLElement, { measure: () => boolean; apply: (big: boolean) => void }>();
let onScreenFrame = 0;
function askOnScreen(el: HTMLElement, measure: () => boolean, apply: (big: boolean) => void) {
  ON_SCREEN_ASKS.set(el, { measure, apply });
  if (!onScreenFrame) onScreenFrame = requestAnimationFrame(onScreenPass);
}
function onScreenPass() {
  onScreenFrame = 0;
  const asks = [...ON_SCREEN_ASKS.values()];
  ON_SCREEN_ASKS.clear();
  const read = asks.map((a) => a.measure());
  asks.forEach((a, i) => a.apply(read[i]));
}

/** a page shown by the built-in browser (HostPage.tsx): live when it's on screen, big enough to read and the camera is calm */
function BrowserPage({ panel, onPage }: { panel: PanelMeta; onPage?: OnPage }) {
  const host = useRef<HTMLDivElement>(null);
  const seen = useOnScreen(host);
  const on = seen || !!onPage;
  const admitted = useCalmAdmit(on);
  const [near, setNear] = useState(false);
  // once near it stays near while it's on screen (a pan doesn't drop the page); it goes far when it leaves or shrinks
  useEffect(() => {
    if (!on) setNear(false);
    else if (admitted) setNear(true);
  }, [on, admitted]);
  return (
    <div ref={host} className={`live-frame${useUi().engaged === panel.id ? " is-engaged" : ""}`}>
      <HostPage panel={panel} near={near} onPage={onPage} />
    </div>
  );
}

/** `onPage`: someone pressed to use a card that rests on its recording, and the recording over this page is told how it gets on */
function LiveFrame({ panel, onPage }: { panel: PanelMeta; onPage?: OnPage }) {
  const ui = useUi();
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const live = useOnScreen(host) || !!onPage;
  const [loaded, setLoaded] = useState(false);
  const [everLive, setEverLive] = useState(false);
  const engaged = ui.engaged === panel.id;
  useEffect(() => {
    if (live) setEverLive(true);
  }, [live]);

  // a page opened from a machine's port follows that machine: live while it runs, honest when it doesn't
  const from = panel.fromMachine;
  const card = usePanel(from?.panel);
  const viewer = ui.role === "viewer";
  const page = from ? machinePage(from, card, viewer) : null;
  const url = page ? (page.kind === "live" ? page.url : undefined) : panel.url;
  const held = page !== null && page.kind !== "live";
  const waiting = useMachineReturn(from, url, held);
  useMachineWatch(from, live && Boolean(card?.machine));
  // the engine may publish the port on a new host port when the machine runs again: the page keeps the address it's at
  const liveUrl = page?.kind === "live" ? page.url : null;
  useEffect(() => {
    if (liveUrl && liveUrl !== panel.url && !viewer) updatePanel(panel.id, { url: liveUrl });
  }, [liveUrl]); // eslint-disable-line react-hooks/exhaustive-deps
  // a held page drops what it showed; running again, the frame loads afresh
  useEffect(() => {
    if (held || waiting) setLoaded(false);
  }, [held, waiting]);

  // what this frame may be (frameSandbox.ts): never Foundation itself; its own origin only for a saved app
  const frameCtx = useFrameContext();
  const decision: FrameDecision | null = useMemo(() => (url ? frameFor(url, frameCtx) : null), [url, frameCtx, frameCtx.saved]);
  const decided = useRef(decision);
  decided.current = decision;
  // a service that was just started (FactoryForm's Start, factoryTwin.ts) asks the frames showing it to load again
  const [reloads, setReloads] = useState(0);
  useEffect(() => {
    const on = (e: Event) => {
      const origin = (e as CustomEvent<{ origin?: string }>).detail?.origin;
      if (origin && decided.current?.ok && decided.current.origin === origin) setReloads((n) => n + 1);
    };
    window.addEventListener(RELOAD_FRAMES, on);
    return () => window.removeEventListener(RELOAD_FRAMES, on);
  }, []);

  // saved (or no longer): the frame loads again as what it now may be, and is greeted once it has
  const sandbox = decision?.ok ? decision.sandbox : null;
  useEffect(() => setLoaded(false), [sandbox]);

  // Foundation bridge: apps talk to the grid with postMessage
  //   app → grid  { type: "foundation:output", port, value }
  //   grid → app  { type: "foundation:input", port, value } and { type: "foundation:hello", panel, ports }
  // only this frame's window, from its own origin, is heard; and what's sent names that origin (never "*")
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!frame.current || !decided.current || !bridgeAccepts(decided.current, e, frame.current.contentWindow)) return;
      const d = e.data as { type?: string; port?: string; value?: unknown; ports?: Array<{ name: string; dir: "in" | "out"; type?: string }> };
      if (d?.type === "foundation:output" && d.port) {
        const cur = getState().panels[panel.id];
        let port = cur?.ports.find((p) => p.name === d.port || p.id === d.port);
        if (cur && !port) {
          port = { id: `port_${Math.random().toString(36).slice(2, 9)}`, name: d.port, dir: "out" };
          updatePanel(panel.id, { ports: [...cur.ports, port] });
        }
        // the same value again (an app says what it has each time its frame loads) is not a delivery, and not a write
        if (port && JSON.stringify(cur?.outputs?.[port.id]) !== JSON.stringify(d.value)) emitPort(panel.id, port.id, d.value);
      } else if (d?.type === "foundation:ports" && Array.isArray(d.ports)) {
        const cur = getState().panels[panel.id];
        if (!cur) return;
        const known = new Set(cur.ports.map((p) => `${p.dir}:${p.name}`));
        const add = d.ports.filter((p) => !known.has(`${p.dir}:${p.name}`)).map((p) => ({ ...p, id: `port_${Math.random().toString(36).slice(2, 9)}` }));
        if (add.length) updatePanel(panel.id, { ports: [...cur.ports, ...add] });
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [panel.id]);

  // A wire changes its source, not this card. Subscribe to the arriving values even while the Grid is idle.
  // An opaque frame has no origin to name. Only read inputs for a loaded, trusted app.
  const target = decision ? bridgeTarget(decision) : null;
  const inputs = useStoreSlice(
    () => !loaded || !target ? [] : panel.ports.filter((p) => p.dir === "in").map((p) => ({ port: p.name, value: inputValue(panel.id, p.id) })),
    // Tables return fresh rows on each read. Equal data should not cause another delivery.
    (a, b) => a.length === b.length && a.every(({ port, value }, i) =>
      port === b[i].port && (Object.is(value, b[i].value) || JSON.stringify(value) === JSON.stringify(b[i].value))),
  );
  useEffect(() => {
    const w = frame.current?.contentWindow;
    if (!w || !loaded || !target) return;
    w.postMessage({ type: "foundation:hello", panel: panel.id, ports: panel.ports.map(({ name, dir, type }) => ({ name, dir, type })) }, target);
    for (const { port, value } of inputs) if (value !== undefined) w.postMessage({ type: "foundation:input", port, value }, target);
  }, [inputs, loaded, target, panel.id, panel.ports]);

  const shown = url ?? panel.url ?? "";
  const [domain, favicon] = useMemo(() => {
    try {
      const u = new URL(shown);
      // the site's own icon, and only a saved app's: any other address isn't asked for anything until it's opened
      return [u.host, decision?.ok && decision.trusted ? `${u.origin}/favicon.ico` : ""];
    } catch {
      return [shown, ""];
    }
  }, [shown, decision]);

  // a page starts once the camera is calm, one at a time (lib/calm.ts): never mid-pan, mid-pinch or mid-glide
  const admitted = useCalmAdmit(live);
  // a frame waits for the saved apps (so it never loads with less than it gets), and Foundation itself is never framed
  const refused = decision && !decision.ok ? decision.reason : null;
  // a browser's own "can't reach this page" loads like any page, so a page that has a recording to fall back on is asked first
  const reach = useReachable(onPage && decision?.ok ? decision.url : null);
  const mount = Boolean(url) && frameCtx.ready && Boolean(decision?.ok) && !held && !waiting && (!onPage || reach === "yes") && ((live && admitted) || (everLive && loaded));
  const hold: Exclude<MachinePage, { kind: "live" }> | null =
    page && page.kind !== "live"
      ? page
      : waiting && card?.machine && from
        ? { kind: "starting", word: "Running", tone: "ok", breathing: true, title: `${card.machine.name} is running`, reason: `Waiting for :${from.port} to answer…`, canStart: false, canShow: false }
        : null;
  const failed = !onPage ? null : refused ?? (hold && hold.kind !== "starting" ? hold.title : !shown ? "This card has no address" : reach === "no" ? `${domain} didn't answer` : null);
  const cameUp = mount && loaded;
  useEffect(() => {
    if (failed) onPage?.({ state: "failed", why: failed });
    else if (cameUp) onPage?.({ state: "live" });
    else if (onPage) {
      const t = setTimeout(() => onPage({ state: "failed", why: `${domain} didn't finish opening` }), OPEN_WITHIN_MS);
      return () => clearTimeout(t);
    }
  }, [onPage, failed, cameUp, domain]);
  return (
    <div ref={host} className={`live-frame${engaged ? " is-engaged" : ""}`}>
      {mount && decision?.ok && (
        <iframe
          key={`${url}#${reloads}#${decision.sandbox}`}
          ref={frame}
          src={decision.url}
          title={panel.name}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          // camera, microphone and reading the clipboard only for a saved app (frameSandbox.ts)
          allow={frameAllow(decision, "fullscreen")}
          // always sandboxed; its own origin only for a saved app (frameSandbox.ts, #80)
          sandbox={decision.sandbox}
          referrerPolicy="no-referrer"
        />
      )}
      {(!mount || !loaded) && (
        <div className={`frame-poster${hold ? " is-held" : ""}`}>
          {favicon && !hold && <img className="frame-favicon" alt="" src={favicon} onError={(e) => (e.currentTarget.style.visibility = "hidden")} />}
          <div className="frame-poster-name">{panel.name}</div>
          <div className="frame-poster-domain">{domain || "no address yet"}</div>
          {refused ? <div className="frame-poster-text" data-frame-refused>{refused}</div> : panel.text && <div className="frame-poster-text">{panel.text}</div>}
          {mount && !loaded && <div className="frame-poster-loading" />}
          {hold && from && <MachineHold page={hold} from={from} viewer={viewer} />}
        </div>
      )}
      {!engaged && mount && (
        // a plain click selects the card (the wheel and the pointer stay the grid's); ⌘/Ctrl-click uses the app (lib/cardUse.ts)
        <button
          type="button"
          className="frame-engage"
          aria-label={`Use ${panel.name}`}
          onClick={(e) => {
            if (e.detail !== 0 && !modHeld(e)) return;
            e.preventDefault();
            e.stopPropagation();
            putInUse(panel.id);
          }}
        >
          <span className="f-pill frame-engage-pill">
            {keys("mod+click")} to use · {keys("mod+enter")} full screen
          </span>
        </button>
      )}
      {panel.mcp && !onPage && <AppToolAsks panelId={panel.id} viewer={viewer} />}
    </div>
  );
}

/** a page someone asked for has this long to answer, and this long in all to open */
const ANSWER_WITHIN_MS = 8_000;
const OPEN_WITHIN_MS = 20_000;

/** does anything answer at an address? Only whether: the answer itself is never read, and no cookie goes with the question */
function useReachable(url: string | null): "yes" | "no" | null {
  const [got, setGot] = useState<{ url: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    void fetch(url, { mode: "no-cors", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(ANSWER_WITHIN_MS) })
      .then(() => true, () => false)
      .then((ok) => alive && setGot({ url, ok }));
    return () => void (alive = false);
  }, [url]);
  return got && got.url === url ? (got.ok ? "yes" : "no") : null;
}

/**
 * While a machine's page is on screen, ask the server to read the engine back
 * (as the card does while it's on screen), so a machine stopped or removed
 * outside Foundation reaches the page even with its card out of view.
 */
function useMachineWatch(from: FromMachine | undefined, on: boolean) {
  const card = from?.panel;
  useEffect(() => {
    if (!card || !on) return;
    const boardId = activeBoard()?.boardId ?? "company";
    const read = () => api(`/api/boards/${encodeURIComponent(boardId)}/machines/${card}`).catch(() => {});
    const t = setInterval(read, 5000);
    return () => clearInterval(t);
  }, [card, on]);
}

/**
 * Running again after being held: the engine says running a moment before the
 * server inside answers, so wait (up to 20 s) for the port to answer before
 * the frame loads, rather than load the browser's own "refused" page.
 */
function useMachineReturn(from: FromMachine | undefined, url: string | undefined, held: boolean) {
  const [waiting, setWaiting] = useState(false);
  const wasHeld = useRef(held);
  useEffect(() => {
    const back = wasHeld.current && !held;
    wasHeld.current = held;
    if (!from || !back || !url) return;
    let stop = false;
    setWaiting(true);
    const until = Date.now() + 20_000;
    void (async () => {
      while (!stop && Date.now() < until) {
        // an opaque answer is enough: something is listening (a refused port rejects)
        const ok = await fetch(url, { mode: "no-cors", cache: "no-store" }).then(
          () => true,
          () => false,
        );
        if (ok || stop) break;
        await new Promise((r) => setTimeout(r, 600));
      }
      if (!stop) setWaiting(false);
    })();
    return () => {
      stop = true;
      setWaiting(false);
    };
  }, [held, url]); // eslint-disable-line react-hooks/exhaustive-deps
  return waiting;
}

/** the page of a machine that isn't running: its state pill, what happened, and what a person can do */
function MachineHold({ page, from, viewer }: { page: Exclude<MachinePage, { kind: "live" }>; from: FromMachine; viewer: boolean }) {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      // the card's own Start: a person's browser session on a board they can edit, checked by the server
      await machineAction(from.panel, "start");
    } catch (e) {
      toast((e as Error).message, "bad");
    } finally {
      setBusy(false);
    }
  };
  const show = () => {
    const card = getState().panels[from.panel];
    if (!card) return;
    const hosted = getState().sections[card.sectionId]?.host === card.id;
    requestSnap(hosted ? { kind: "section", id: card.sectionId } : { kind: "object", id: card.id });
  };
  return (
    <div className={`machine-hold is-${page.kind}`} role="status">
      <span className={`machine-state is-${page.tone}`}>
        <span className={`f-dot${page.tone === "idle" ? "" : ` is-${page.tone}`}${page.breathing ? " is-live" : ""}`} />
        {page.word}
      </span>
      <div className="machine-hold-title">{page.title}</div>
      <div className="machine-hold-reason">{page.reason}</div>
      {(page.canStart || page.canShow) && (
        <div className="machine-hold-actions">
          {page.canStart && (
            <button className="f-pill is-accent" disabled={busy} onClick={() => void start()} data-tip="Start the machine again (its disk is kept). This page reloads when it runs.">
              {busy ? "Starting…" : "Start it"}
            </button>
          )}
          {page.canShow && (
            <button className="f-pill" onClick={show} data-tip="Go to the machine's card">
              Show the machine
            </button>
          )}
        </div>
      )}
      {viewer && (page.kind === "stopped" || page.kind === "error") && <div className="machine-hold-note">View only: someone who can edit this board starts it.</div>}
    </div>
  );
}

// ---------- files ----------

/** the file itself: what it can be done with is in its tray (FileTray.tsx), under the card, not in it */
function FilePreview({ panel, paper }: { panel: PanelMeta; paper?: PaperChoice }) {
  const file = fileOf(panel);
  const { name, mime } = file;
  // flowform-server (the Beta line): the room's file, presigned (flowform/media.ts); else the file's own address
  const room = activeBoard()?.roomState() ? activeBoard()!.boardId : null;
  const presigned = useFlowformSrc(room && panel.fileId ? assetSrc(room, panel.fileId) : null);
  const url = room && panel.fileId ? presigned : file.url;
  const look = useCadLook(panel.id);
  const picture = useMemo(() => partsPictureFrom(panel.picture), [panel.picture]);
  const [text, setText] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const live = useOnScreen(host, 0.2);
  // once shown, a 3D preview stays (it's a still; no reason to read the file again)
  const [seenLive, setSeenLive] = useState(false);
  useEffect(() => {
    if (live) setSeenLive(true);
  }, [live]);
  // what a <video> or <iframe> loads: the server URL, or (bearer) a blob once it's been on screen (images use ProgressiveImage)
  const shown = useFileSrc(url, (live || seenLive) && (mime.startsWith("video/") || mime === "application/pdf"));

  useEffect(() => {
    if (!live || text !== null || !url) return;
    if (TEXTY.test(name) || mime.startsWith("text/") || CAD.test(name)) {
      if (CAD.test(name) && panel.fileId) {
        api<{ result: string }>(`/api/boards/${activeBoard()?.boardId ?? "company"}/tools/read_file`, { method: "POST", json: { file_id: panel.fileId } })
          .then((r) => setText(r.result))
          .catch(() => setText(""));
      } else {
        fetchFile(url, { headers: { range: "bytes=0-8191" } })
          .then(async (r) => {
            const t = await r.text();
            // a table file's shape goes to its tray (only its start was read when the range came back full: a server
            // answers 206 for a file shorter than the range too)
            if (TABULAR.test(name)) setCsvShape(panel.id, csvShape(t, /\.tsv$/i.test(name), r.status === 206 && new TextEncoder().encode(t).length >= 8192));
            setText(t);
          })
          .catch(() => setText(""));
      }
    }
  }, [live, url, name, mime, text, panel.fileId, panel.id]);

  // the observed element stays the same through the upload, so the preview starts when it lands
  return (
    <div ref={host} className="file-preview">
      {panel.status === "running" ? (
        <div className="file-uploading">
          <div className="upload-bar" style={{ ["--p" as string]: String(Number(panel.text ?? 0)) }} />
          <span>Uploading {name}…</span>
        </div>
      ) : mime.startsWith("image/") ? (
        picture ? (
          // made of a CAD card: it knows its parts (cad/picture.ts)
          <PartsPicture doc={picture}>
            <ProgressiveImage src={url} alt={name} targetWidth={1024} enabled={live || seenLive} fit="contain" />
          </PartsPicture>
        ) : (
          <ProgressiveImage src={url} alt={name} targetWidth={512} enabled={live || seenLive} fit="contain" />
        )
      ) : mime.startsWith("video/") ? (
        <video src={shown} muted loop playsInline controls preload="metadata" />
      ) : mime === "application/pdf" ? (
        // no sandbox attribute: Chromium's PDF viewer shows nothing in a sandboxed frame. The server answers every
        // file with a CSP sandbox and nosniff, and anything that isn't a passive type (a page, an SVG, a script) as a
        // download of opaque bytes, so this frame can only ever hold the browser's PDF viewer or a download (files.ts)
        live && shown ? <iframe src={shown} title={name} /> : <div className="file-card-glyph">PDF</div>
      ) : CAD.test(name) ? (
        // a model fills the card (the card is the 3D node); a fed card says where its model comes from on top
        <div className={`cad-card${MODEL_EXT.test(name) ? " is-model" : ""}`}>
          {isFed(panel) && <CadFeedStrip panel={panel} />}
          {MODEL_EXT.test(name) && url && (live || seenLive) ? (
            // the part itself (OpenCascade for STEP/IGES, as Vision reads it)
            <Suspense fallback={null}>
              <CadPreview url={url} name={name} look={look} paper={paper?.value} panel={panel} onFacts={(f) => setCadFacts(panel.id, f)} dock={<FileTray panel={panel} paper={paper} />} />
            </Suspense>
          ) : (
            <>
              <div className="cad-glyph">
                <CubeGlyph />
              </div>
              <div className="cad-ext">{name.split(".").pop()?.toUpperCase()}</div>
              {text && <div className="cad-header">{text.slice(0, 220)}</div>}
            </>
          )}
        </div>
      ) : text !== null ? (
        <pre className="file-text">{text.slice(0, 6000)}</pre>
      ) : (
        <div className="file-card-glyph">{name.split(".").pop()?.toUpperCase() ?? "FILE"}</div>
      )}
    </div>
  );
}

// ---------- company connectors ----------

/** FactoryForm's twin (FactoryTwinView.tsx): read while the card is on screen */
function TwinConnectorBody({ panel }: { panel: PanelMeta }) {
  const host = useRef<HTMLDivElement>(null);
  const live = useOnScreen(host, 0.12);
  return (
    <div ref={host} className="connector-body ftwin-host">
      <FactoryTwinBody panel={panel} live={live} />
    </div>
  );
}

interface ConnectorState {
  ok: boolean;
  summary: string;
  url: string;
  metrics: Array<{ label: string; value: string | number; tone?: "ok" | "warn" | "bad" }>;
  strips?: Array<{ label: string; dots: Array<{ name: string; tone: "ok" | "warn" | "bad" | "idle" }> }>;
  lists?: Array<{ title: string; items: Array<{ text: string; tone?: "ok" | "warn" | "bad" }> }>;
  provenance?: string;
  provenanceLabel?: string;
  live?: boolean;
  checkedAt: number;
}

function ConnectorBody({ panel }: { panel: PanelMeta }) {
  const host = useRef<HTMLDivElement>(null);
  const live = useOnScreen(host, 0.12);
  const [st, setSt] = useState<ConnectorState | null>(null);
  useEffect(() => {
    if (!live || !panel.connector) return;
    let stop = false;
    const load = () =>
      api<ConnectorState>(`/api/connectors/${panel.connector}`)
        .then((s) => !stop && setSt(s))
        .catch(() => {});
    void load();
    const t = setInterval(load, 20_000);
    // pushed changes (FactoryForm's event stream) refetch at once
    const off = onConnectorChange(panel.connector, () => void load());
    return () => {
      stop = true;
      clearInterval(t);
      off();
    };
  }, [live, panel.connector]);
  const offline = st && !st.ok;
  const reason = st?.summary.replace(/^offline — /, "") ?? "";
  return (
    <div ref={host} className={`connector-body${offline ? " is-offline" : ""}`}>
      {/* a hosted connector's section header names it; as a card at rest it names itself */}
      {!isHosted(panel) && <div className="connector-name">{panel.name}</div>}
      <div className="connector-head">
        <span className={`connector-status ${!st ? "is-checking" : st.ok ? "is-live" : "is-off"}`}>
          <span className={`f-dot ${!st ? "is-live" : st.ok ? "is-ok is-live" : "is-warn"}`} />
          {!st ? "Checking" : st.ok ? "Live" : "Offline"}
        </span>
        <span className="connector-role">{panel.text}</span>
        {st?.live && (
          <span className="connector-live" title="Updates arrive live from the system's event stream">
            live
          </span>
        )}
        {st?.provenance && (
          <span className="connector-provenance" title={st.provenance}>
            {st.provenanceLabel ?? "demo data"}
          </span>
        )}
      </div>
      {offline ? (
        <div className="connector-offline">
          <div className="connector-offline-title">Not reachable from Foundation</div>
          <div className="connector-offline-reason">{reason}</div>
        </div>
      ) : st && st.metrics.length > 0 ? (
        <>
          <div className="connector-metrics">
            {st.metrics.slice(0, st.strips?.length || st.lists?.length ? 3 : 6).map((m) => (
              <div key={m.label} className={`metric${m.tone ? ` tone-${m.tone}` : ""}`}>
                <div className="metric-value">{m.value}</div>
                <div className="metric-label">{m.label}</div>
              </div>
            ))}
          </div>
          {st.strips?.map((strip) => (
            <div key={strip.label} className="connector-strip" title={strip.label}>
              <span className="connector-strip-label">{strip.label}</span>
              {strip.dots.map((d, i) => (
                <span key={i} className={`strip-dot tone-${d.tone}`} title={d.name} />
              ))}
            </div>
          ))}
          {st.lists?.map((list) => (
            <div key={list.title} className="connector-list">
              <span className="connector-strip-label">{list.title}</span>
              {list.items.map((it, i) => (
                <div key={i} className={`connector-list-item tone-${it.tone ?? "plain"}`}>
                  {it.text}
                </div>
              ))}
            </div>
          ))}
          <div className="connector-summary is-small">{st.summary}</div>
        </>
      ) : st?.ok && st.summary === "reachable" ? (
        // a service with no read API for Foundation yet: say it's up, and where
        <div className="connector-offline is-up">
          <div className="connector-offline-title">Up and answering</div>
          <div className="connector-offline-reason">{hostOf(st.url)} · nothing to read from it here yet; Open shows it</div>
        </div>
      ) : (
        <div className="connector-summary">{st ? st.summary : "Reaching the service…"}</div>
      )}
      <div className="connector-foot">
        <button className="f-pill is-agent" onClick={() => askAgent(offline ? `${panel.name} is offline (${reason}). How do we bring it back?` : `What's happening in ${panel.name} right now? Read it and tell me what needs attention.`)}>
          ✦ {offline ? "How do I connect it?" : "What's going on?"}
        </button>
        {st?.url && /^https?:/.test(st.url) && !offline && (
          <button className="f-pill" onClick={() => window.open(st.url, "_blank", "noopener")}>
            Open ↗
          </button>
        )}
        <button className="f-pill" onPointerDown={(e) => e.stopPropagation()} onClick={() => openNeuron({ kind: "card", id: panel.id })} data-tip="Its lists, each ready to pull into a table or take as CSV, and what is wired to it" data-connector-neuron>
          What it gives
        </button>
        {st && <span className="connector-checked">checked {checkedAgo(st.checkedAt)}</span>}
      </div>
    </div>
  );
}

function hostOf(url: string | undefined) {
  try {
    return url ? new URL(url).host : "";
  } catch {
    return url ?? "";
  }
}

/** "checked 4s ago", "checked 3 min ago", "checked 2 h ago" */
export function checkedAgo(at: number, now = Date.now()) {
  const s = Math.max(1, Math.round((now - at) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}

// ---------- Hermes asks ----------

function AskBody({ panel }: { panel: PanelMeta }) {
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const done = panel.status === "done";
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (!file || !panel.sessionId) return;
    try {
      const up = await uploadFile(file, activeBoard()?.boardId ?? "company", setProgress);
      await api(`/api/asks/${panel.sessionId}/resolve`, { method: "POST", json: { fileId: up.id } });
      toast(`Thanks — ${file.name} is on the board`, "ok");
    } catch (err) {
      toast((err as Error).message, "bad");
    } finally {
      setProgress(null);
    }
  };
  return (
    <div
      className={`ask-body${over ? " is-over" : ""}${done ? " is-done" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <div className="ask-who">
        <span className="f-eyebrow">{done ? "Answered" : "Waiting on"}</span>
        <span className="ask-assignee">{panel.assignee}</span>
      </div>
      <div className="ask-prompt">{panel.text}</div>
      {done ? (
        panel.fileId ? (
          <a className="f-pill" {...fileLink(`/files/${panel.fileId}`)} target="_blank" rel="noreferrer">
            Open the file
          </a>
        ) : (
          <span className="ask-note">Resolved</span>
        )
      ) : progress !== null ? (
        <div className="upload-bar" style={{ ["--p" as string]: String(progress) }} />
      ) : (
        <div className="ask-drop">Drop the file here to answer</div>
      )}
    </div>
  );
}

// ---------- agent jobs ----------

function AgentBody({ panel }: { panel: PanelMeta }) {
  const [output, setOutput] = useState<string>("");
  const [what, setWhat] = useState<JobShown | null>(null);
  const [asking, setAsking] = useState(false);
  const waiting = Boolean(panel.sessionId) && panel.status !== "running" && panel.status !== "done";
  // before Run: what will run, from the job itself
  useEffect(() => {
    if (!panel.sessionId || !waiting) return;
    let live = true;
    api<JobShown>(`/api/jobs/${panel.sessionId}`)
      .then((r) => live && setWhat({ target: r.target, goal: r.goal, program: r.program, shown: r.shown }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [panel.sessionId, waiting]);
  useEffect(() => {
    if (!panel.sessionId || panel.status !== "running") return;
    const t = setInterval(() => {
      api<{ job: { output: string } }>(`/api/jobs/${panel.sessionId}`)
        .then((r) => setOutput(r.job.output))
        .catch(() => {});
    }, 1500);
    return () => clearInterval(t);
  }, [panel.sessionId, panel.status]);
  // Run asks first, showing the whole target and goal; the press names what it showed, and the server runs only that
  const run = () => {
    if (!what) return;
    setAsking(false);
    api(`/api/jobs/${panel.sessionId}/run`, { method: "POST", json: { shown: what.shown } })
      .then(() => toast("Starting…", "agent"))
      .catch((e) => toast((e as Error).message, "bad"));
  };
  return (
    <div className="agent-body">
      <div className="agent-status">
        <span className={`f-dot ${panel.status === "running" ? "is-agent is-live" : panel.status === "done" ? "is-ok" : panel.status === "error" ? "is-bad" : ""}`} />
        <span>{panel.status ?? "idle"}</span>
        {panel.sessionId && panel.status !== "running" && panel.status !== "done" && !asking && (
          <button className="f-pill is-agent" disabled={!what} onClick={() => setAsking(true)}>
            Run
          </button>
        )}
      </div>
      {waiting && what ? (
        <JobWhat what={what} ask={asking ? { onRun: run, onCancel: () => setAsking(false) } : undefined} />
      ) : null}
      {/^https?:\/\/\S+$/.test(output.trim()) ? (
        // a hand-off: the job's output is where the work is happening
        <div className="agent-handoff">
          <p>{panel.text}</p>
          <a className="f-pill is-agent" href={output.trim()} target="_blank" rel="noopener noreferrer">
            Open in Vision Code ↗
          </a>
        </div>
      ) : waiting && what && panel.status !== "error" ? null : (
        <pre className="agent-output">{panel.status === "running" ? output.slice(-4000) || "…" : panel.text}</pre>
      )}
    </div>
  );
}

// ---------- repo drawer ----------

function openRepo(repo: string) {
  window.dispatchEvent(new CustomEvent("foundation:repo", { detail: repo }));
}

function GithubGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden>
      <path
        fill="currentColor"
        d="M8 0C3.58 0 0 3.58 0 8a8 8 0 0 0 5.47 7.59c.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.72 1.23 1.88.87 2.34.67.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.66 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8Z"
      />
    </svg>
  );
}

function CubeGlyph() {
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
      <path d="M28 6 48 17v22L28 50 8 39V17Z" />
      <path d="M8 17l20 11 20-11M28 28v22" />
    </svg>
  );
}
