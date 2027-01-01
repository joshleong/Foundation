/**
 * A card of this grid as Search shows it: the card itself, small. A note is its words on its paper, a table its cells on
 * its own tracks, a picture the picture, a chart the chart, a drawing its shapes, a part the part, another grid that
 * grid in miniature (2026-12-31, Josh: "render and bring up the primitives as visual as they are in the grid"). Read
 * from the open document through the faces a replay draws (panels/ReplayView.tsx OldCard), so nothing here can edit a
 * card, run a page or open a room. An app's page is its recording's first picture when it has one, else its mark and name.
 */
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { boardMaps, pageLoopFrom, type SearchHit } from "@foundation/protocol";
import { ProgressiveImage } from "../components/ProgressiveImage";
import { api } from "../lib/api";
import { pictureOf } from "../lib/hits";
import { GridPreview, type Outline } from "../panels/GridLinkCard";
import { NodeBody } from "../panels/NodeView";
import { PlanCardBody } from "../panels/PlanCardView";
import { OldCard } from "../panels/ReplayView";
import { KanbanBody } from "../panels/SystemCards";
import { ToolBody } from "../panels/ToolView";
import { getState, objectPixelSize, type AnyObject, type PanelMeta } from "../state/store";
import { activeBoard } from "../sync/board";
import { HitPicture } from "./Clipboard";

/** a card is never drawn smaller than this: past it, its top left corner is what shows, and its words can be read */
const LEAST = 0.55;
/** a note of a few words or a number is those words, large, on paper the size of its place */
const FEW_WORDS = 60;
const FEW_SCALE = 2;

/** the cards drawn by their own live face: each only reads until it is pressed, and here none can be */
const LIVE: Record<string, ComponentType<{ panel: PanelMeta }>> = {
  node: NodeBody,
  tool: ToolBody,
  kanban: KanbanBody,
  plancard: PlanCardBody,
  checklist: lazy(() => import("../panels/ChecklistView").then((m) => ({ default: m.ChecklistBody }))),
};

/** the card of the open grid a result stands for, if it is one */
export function cardOf(h: SearchHit): AnyObject | undefined {
  const st = getState();
  const id = h.source === "board" ? h.objectId : undefined;
  return id ? (st.notes[id] ?? st.tables[id] ?? st.media[id] ?? st.maps[id] ?? st.panels[id]) : undefined;
}

export const hasFace = (h: SearchHit) => !!pictureOf(h) || !!cardOf(h);

const PANEL: Record<string, string> = { app: "App", link: "Page", cad: "CAD", grid: "Grid", vector: "Drawing", vm: "Machine" };
/** worth the largest place: a card with more to see than its name or a number */
export function fillsRoom(h: SearchHit): boolean {
  const o = cardOf(h);
  if (!o) return !!pictureOf(h);
  return "text" in o && !("panel" in o) ? o.text.trim().length > 120 : !("panel" in o && o.panel === "node");
}

/** what it is, as a person says it */
export function kindWord(h: SearchHit): string {
  const o = cardOf(h);
  if (!o) return { file: "File", app: "App", slack: "Slack", github: "GitHub", huddle: "Huddle", chat: "Chat", activity: "Activity", board: "Grid", flowform: "Flowform" }[h.source];
  if ("cols" in o) return "Table";
  if ("sourceTableId" in o) return "Map";
  if ("text" in o) return "Note";
  if ("media" in o) return o.media === "image" ? "Picture" : o.media === "audio" ? "Sound" : "Video";
  return PANEL[o.panel] ?? o.panel.charAt(0).toUpperCase() + o.panel.slice(1);
}

/** another grid, in miniature: what the server says it holds, to those who can open it */
function GridFace({ board }: { board: string }) {
  const [outline, setOutline] = useState<Outline | null>(null);
  useEffect(() => {
    let here = true;
    api<Outline>(`/api/boards/${encodeURIComponent(board)}/outline`).then((o) => here && setOutline(o), () => {});
    return () => void (here = false);
  }, [board]);
  return outline && <GridPreview outline={outline} />;
}

function CardFace({ card }: { card: AnyObject }) {
  const box = useRef<HTMLSpanElement>(null);
  const [{ room, tall }, setRoom] = useState({ room: 0, tall: 0 });
  // a part's still loads its model and a grid's asks the server: only for what has been scrolled to
  const [seen, setSeen] = useState(false);
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setRoom({ room: el.clientWidth, tall: el.clientHeight });
    const size = new ResizeObserver(measure);
    const view = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setSeen(true), { rootMargin: "120px" });
    size.observe(el);
    view.observe(el);
    measure();
    return () => (size.disconnect(), view.disconnect());
  }, []);
  const doc = activeBoard()?.doc;
  const o = useMemo(() => (doc ? boardMaps(doc).objects.get(card.id) : undefined), [doc, card]);
  const few = "text" in card && !("panel" in card) && card.text.trim().length <= FEW_WORDS;
  const { w, h } = few ? { w: room / FEW_SCALE, h: tall / FEW_SCALE } : objectPixelSize(card);
  const scale = few ? FEW_SCALE : Math.min(1, Math.max(LEAST, room / w));
  const Live = "panel" in card ? LIVE[card.panel] : undefined;
  const still = o?.kind === "panel" ? pageLoopFrom(o.loop)?.still : undefined;
  const child = o?.kind === "panel" && o.panel === "grid" ? o.board : undefined;
  const picture = o?.kind === "media" && o.media === "image";
  return (
    <span ref={box} className={`find-face${picture ? " is-picture" : h * scale > tall + 1 ? " is-long" : ""}`} inert aria-hidden>
      {seen && room > 0 && o && doc && (
        still ? <ProgressiveImage src={still} alt="" fit="cover" targetWidth={512} />
        : typeof child === "string" ? <GridFace board={child} />
        : picture ? <OldCard o={o} doc={doc} size={{ w: room, h: room }} />
        : (
          <span className="find-card" style={{ width: w, height: h, transform: `scale(${scale})`, left: Math.max(0, (room - w * scale) / 2), top: Math.max(0, (tall - h * scale) / 2) }}>
            {Live && "panel" in card ? (
              <span className={`frame-card panel-card kind-${card.panel} find-live`}>
                <span className={`panel-body panel-${card.panel}`}>
                  <span className="panel-inner card-fill"><Suspense fallback={null}><Live panel={card} /></Suspense></span>
                </span>
              </span>
            ) : <OldCard o={o} doc={doc} size={{ w, h }} />}
          </span>
        )
      )}
    </span>
  );
}

export function FindFace({ hit }: { hit: SearchHit }) {
  const card = cardOf(hit);
  if (card) return <CardFace card={card} />;
  return <span className="find-face is-picture"><HitPicture hit={hit} width={512} /></span>;
}
