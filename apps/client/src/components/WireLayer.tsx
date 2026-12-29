import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { workbook } from "../engine/workbook";
import { bindMap, getState, gridSize, objectWorldRect, sourceValueOf, wireBackstage } from "../state/store";
import { pickedCardOf, sheetWiresSlice, useStoreSlice } from "../state/slices";
import { polyline, route, type P } from "../shell/wireGeometry";
import { useCardHover, useLift } from "../shell/portHover";
import { PipeParts, restWidth, writeRoute, writeTunnel } from "../shell/PipeParts";
import { drawnChannels, wirePlan } from "../shell/wirePlan";
import { playFlow } from "../shell/flowPlayer";
import { pipeFlow } from "../shell/pipeFlow";
import { scoreOf } from "../shell/flowScore";
import { TABLE_PORT } from "@foundation/protocol";
import { chainOf } from "../shell/flowChain";
import { PortWires } from "../shell/AgentLayer";
import { FLOWFORM } from "../backend/line";
import { allCrossings, publishRoutes, routeNear, routesVersion, unpublishRoutes, type RouteHit, type WireRoute } from "../shell/routeRegistry";
import { camera, toWorld } from "../state/camera";
import { countRender } from "../state/renders";
import { toast } from "../state/ui";

/**
 * The spreadsheet's data-flow wires, drawn by the same flow-diagram rules as
 * app wires (DESIGN.md §5.1 — 45° roads, straight leads, lanes, tunnels):
 *  - table → map for every map binding (blue)
 *  - table → table for every cross-table formula dependency (green)
 *  - note, card or section → table for every formula that reads one by name (green; engine/gridRefs.ts)
 * Each leaves by the side of its card that faces the other and runs through the
 * gaps between the cards (shell/wirePlan.ts, one plan for both wire layers).
 * Routes are shared with the app-wire layer so over/under is decided across
 * both. The plan is looked at per frame and written only when a route changes:
 * zero React re-renders on the hot path.
 *
 * At rest the layer lies under the sections, seen faintly through their paper and in the gaps between them;
 * it comes over them while the pointer is on one of its ends (a card's nub, ChannelNubs.tsx) or a wire is
 * being moved (DESIGN §5.1.13).
 */

/** a wire in hand leaves its table level with its header */
const HEADER_MID = 26;

interface Edge {
  key: string;
  from: string; // object id (data source); a section's id when a formula reads the section
  to: string; // object id (consumer)
  kind: "map" | "chart" | "ref";
}

/** every formula edge, table → table and card or section → table, as one list and a signature of it */
function formulaDeps() {
  const list = [...workbook.tableDependencies(), ...workbook.objectDependencies()];
  return { list, sig: list.map((e) => `${e.source}>${e.dependent}`).join(",") };
}

type Hover = RouteHit & P & { paper: boolean };

/** the pointer on a card brings its own lines up where they are: a mark on each, so nothing renders as it crosses the grid */
function lightCard(id: string | null) {
  document.querySelectorAll(".pipe[data-over]").forEach((g) => g.removeAttribute("data-over"));
  if (id) document.querySelectorAll(`.pipe:is([data-from="${CSS.escape(id)}"], [data-to="${CSS.escape(id)}"])`).forEach((g) => g.setAttribute("data-over", ""));
}

/** the marks on a picked card's whole chain, taken off and put on: nothing renders, and they come back as lines are drawn anew */
function markChain(card: string | null) {
  document.querySelectorAll("[data-chain]").forEach((g) => g.removeAttribute("data-chain"));
  if (!card) return;
  // its own lines are lit already (rule 7)
  for (const [id, step] of chainOf(card, drawnChannels()))
    if (step > 1) document.querySelectorAll(`.pipe:is([data-line="${CSS.escape(id)}"], [data-wire="${CSS.escape(id)}"])`).forEach((g) => g.setAttribute("data-chain", String(Math.min(step, 4))));
}

/** Picking a card lights the whole way its data came and where it goes on to, fainter with each card between (DESIGN §5.1.7c). */
function useChain() {
  const card = useStoreSlice(pickedCardOf, Object.is);
  // a card brought in, taken off or rewired while it is picked
  const wired = useStoreSlice((st) => (pickedCardOf(st) ? st.links : null), Object.is);
  const sheet = useStoreSlice(sheetWiresSlice);
  useEffect(() => {
    if (FLOWFORM || !card) return;
    const raf = requestAnimationFrame(() => markChain(card));
    return () => {
      cancelAnimationFrame(raf);
      markChain(null);
    };
  }, [card, wired, sheet]);
}

/** The two layers share the pointer so a crossing can only lift one wire. */
export const WireLayers = memo(function WireLayers() {
  useChain();
  const [hover, setHover] = useState<Hover | null>(null);
  useEffect(() => {
    let raf = 0;
    let last: PointerEvent;
    let found: Hover | null = null;
    let over: string | null = null;
    const look = () => {
      raf = 0;
      if (last.buttons) return;
      const t = last.target instanceof Element ? last.target : null;
      const card = t?.closest<HTMLElement>("[data-obj-id]")?.dataset.objId ?? null;
      if (card !== over) lightCard((over = card));
      const p = toWorld(last.clientX - camera.left, last.clientY - camera.top);
      const px = 1 / Math.max(0.05, camera.scale);
      const onPaper = t?.matches(".section-body, .section-cards");
      const onGrid = t?.closest(".grid-viewport") && !t.closest(".port, .nub, .pipe-hit, .wire-layer .pipe");
      let hit = !FLOWFORM && onGrid ? routeNear(p, 10 * px, "ends") : null;
      if (!hit && onGrid && found?.layer === "sheet") {
        const along = routeNear(p, 10 * px, "sheet");
        if (along?.id === found.id) hit = along;
      }
      const paper = !hit && !!onPaper;
      if (paper) hit = routeNear(p, 7 * px, "ports");
      if (!hit && !found) return;
      if (hit && found && hit.id === found.id && hit.layer === found.layer && paper === found.paper) return;
      found = hit && { ...hit, ...p, paper };
      setHover(found);
    };
    const move = (e: PointerEvent) => {
      last = e;
      if (!raf) raf = requestAnimationFrame(look);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      if (raf) cancelAnimationFrame(raf);
      lightCard(null);
    };
  }, []);

  return (
    <>
      <WireLayer found={hover?.layer === "sheet" ? hover.id : null} />
      <PortWires found={hover?.layer === "ports" ? hover : null} />
    </>
  );
});

const WireLayer = memo(function WireLayer({ found }: { found: string | null }) {
  countRender("WireLayer");
  // which wires exist and where their ends live, not the cards themselves: moving or typing renders nothing
  const slice = useStoreSlice(sheetWiresSlice);
  const [formulaEdges, setFormulaEdges] = useState(formulaDeps);
  // lit: the pointer is on the wire's own end, or on the nub of a card it leaves or enters
  const onCard = useCardHover();
  const pickedCard = useStoreSlice(pickedCardOf, Object.is);
  const [direct, setHotKey] = useState<string | null>(null);
  const hotKey = direct ?? found;
  const [moving, setMoving] = useState(false);
  const groupRefs = useRef(new Map<string, SVGGElement>());
  const hotUntil = useRef(new Map<string, number>()); // source tableId -> ts
  const svgRef = useRef<SVGSVGElement>(null);
  const highlightRef = useRef<SVGRectElement>(null);

  /** live rebind drag: pull a map wire's consumer end onto another map */
  const rebind = useRef<{
    edgeKey: string;
    tableId: string;
    oldMapId: string;
    x: number;
    y: number;
    hoverMapId: string | null;
  } | null>(null);

  const worldPoint = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const r = svg.getBoundingClientRect();
    const size = gridSize(getState().grid);
    const scale = size.w > 0 ? r.width / size.w : 1;
    return { x: (clientX - r.left) / scale, y: (clientY - r.top) / scale };
  }, []);

  const beginRebind = useCallback(
    (e: React.PointerEvent, edge: Edge) => {
      if (edge.kind !== "map") return;
      e.stopPropagation();
      e.preventDefault();
      const pt = worldPoint(e.clientX, e.clientY);
      if (!pt) return;
      rebind.current = {
        edgeKey: edge.key,
        tableId: edge.from,
        oldMapId: edge.to,
        x: pt.x,
        y: pt.y,
        hoverMapId: null,
      };
      document.body.classList.add("rewiring");
      setMoving(true);
      const move = (ev: PointerEvent) => {
        const p = worldPoint(ev.clientX, ev.clientY);
        const rb = rebind.current;
        if (!p || !rb) return;
        rb.x = p.x;
        rb.y = p.y;
        rb.hoverMapId = null;
        for (const m of Object.values(getState().maps)) {
          const rect = objectWorldRect(m);
          if (rect && p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h) {
            rb.hoverMapId = m.id;
            break;
          }
        }
      };
      const up = () => {
        const rb = rebind.current;
        rebind.current = null;
        setMoving(false);
        document.body.classList.remove("rewiring");
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        if (highlightRef.current) highlightRef.current.style.display = "none";
        if (rb?.hoverMapId && rb.hoverMapId !== rb.oldMapId) {
          bindMap(rb.hoverMapId, rb.tableId); // the connection moves…
          bindMap(rb.oldMapId, null); // …away from the old map
        } else if (rb && !rb.hoverMapId) {
          // let go away from any map: the map lets go of the table (2026-11-24: a wire can be taken off; ⌘Z puts it back)
          const st = getState();
          bindMap(rb.oldMapId, null);
          toast(`Disconnected ${st.tables[rb.tableId]?.name ?? "the table"} → ${st.maps[rb.oldMapId]?.name ?? "the map"} · ⌘Z puts it back`);
        }
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    },
    [worldPoint],
  );

  // refresh the edge list + pulse wires when data flows
  useEffect(() => {
    return workbook.subscribeAll((tableId) => {
      // the same edges are the same list: a keystroke in a cell doesn't restart the wires
      const next = formulaDeps();
      setFormulaEdges((was) => (was.sig === next.sig ? was : next));
      if (tableId) hotUntil.current.set(tableId, performance.now() + 900);
    });
  }, []);

  const edges = useMemo((): Edge[] => {
    // the grid's channels that aren't wires, from the one list (shell/channels.ts)
    return drawnChannels().flatMap((c) => (c.how === "wire" ? [] : [{ key: c.id, from: c.from, to: c.to, kind: c.how === "formula" ? ("ref" as const) : c.how }]));
  }, [slice.maps, slice.charts, slice.tables, slice.others, formulaEdges]);

  // ----- imperative per-frame geometry -----
  useEffect(() => {
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    const written = new Map<string, WireRoute>();
    const thin = restWidth();
    let lastPlan = -1;
    let lastVersion = -1;
    let bound = false; // a map's wire was in hand at the last frame

    const tick = () => {
      if (disposed) return;
      cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      const now = performance.now();
      thin(svgRef.current, camera.scale);
      const plan = wirePlan();
      const held = rebind.current;
      if (plan.version !== lastPlan || held || bound) {
        lastPlan = plan.version;
        bound = !!held;
        const routes = new Map<string, WireRoute>();
        for (const edge of edges) {
          const g = groupRefs.current.get(edge.key);
          let r = plan.routes.get(edge.key);
          if (!g) continue;
          g.style.display = r ? "" : "none";
          if (!r) continue;
          const mine = held?.edgeKey === edge.key ? held : null;
          g.classList.toggle("rebinding", !!mine);
          if (mine) {
            const src = objectWorldRect(getState().tables[edge.from])!;
            const pts = route({ x: src.x + src.w, y: src.y + HEADER_MID * src.s }, { x: mine.x, y: mine.y }, { src, leadOut: 0 });
            const d = polyline(pts);
            r = { pts, d, clip: null, own: { pts, d, starts: true, ends: true } };
          }
          routes.set(edge.key, r);
          if (written.get(edge.key) === r) continue;
          written.set(edge.key, r);
          writeRoute(g, r);
        }
        publishRoutes("sheet", routes);
      }
      // packets flow for a moment after the source table changes
      for (const edge of edges) groupRefs.current.get(edge.key)?.classList.toggle("is-sending", (hotUntil.current.get(edge.from) ?? 0) > now);

      // over / under, decided across every wire layer
      if (routesVersion() !== lastVersion) {
        lastVersion = routesVersion();
        const crossings = allCrossings();
        for (const edge of edges) {
          const g = groupRefs.current.get(edge.key);
          const r = written.get(edge.key);
          if (g && r) writeTunnel(g, r.pts, crossings.get(edge.key) ?? []);
        }
      }

      // drop-target highlight while rebinding
      const hl = highlightRef.current;
      if (hl) {
        const rb = rebind.current;
        const hoverMap = rb?.hoverMapId ? getState().maps[rb.hoverMapId] : null;
        const hr = hoverMap && objectWorldRect(hoverMap);
        if (hr) {
          hl.style.display = "";
          hl.setAttribute("x", String(hr.x - 6));
          hl.setAttribute("y", String(hr.y - 6));
          hl.setAttribute("width", String(hr.w + 12));
          hl.setAttribute("height", String(hr.h + 12));
        } else {
          hl.style.display = "none";
        }
      }
      raf = requestAnimationFrame(tick);
      timer = setTimeout(tick, 80); // hidden-window fallback
    };
    tick();
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      unpublishRoutes("sheet");
    };
    // the loop reads every card's place from the store each frame; only a new set of wires restarts it
  }, [edges]);

  // what the lit lines carry, in motion (shell/flowScore.ts); Beta's lines keep the one they had
  const any = edges.length > 0;
  useEffect(() => {
    if (FLOWFORM || !any || !svgRef.current) return;
    return playFlow(svgRef.current, pipeFlow((g) => {
      const from = g.dataset.from ?? "";
      const table = !!getState().tables[from];
      return scoreOf(table ? "rows" : getState().notes[from] ? "text" : "json", sourceValueOf({ panel: from, port: TABLE_PORT }));
    }));
  }, [any]);

  const size = gridSize(slice.grid);
  const isHot = (e: Edge) => hotKey === e.key || Boolean(onCard && (onCard.dir === "out" ? e.from === onCard.id : e.to === onCard.id));
  const isPicked = (e: Edge) => pickedCard !== null && (e.from === pickedCard || e.to === pickedCard);
  // a picked card's channels brighten where they are, under the sections (they don't come over them)
  const lifted = useLift(moving || edges.some(isHot));
  if (!any) return null;
  const state = getState();
  const sectionOf = (id: string) => (state.tables[id] ?? state.maps[id] ?? state.notes[id] ?? state.panels[id] ?? state.media[id])?.sectionId ?? (state.sections[id] ? id : undefined);
  const nameOf = (id: string) => (state.tables[id] ?? state.maps[id] ?? state.notes[id] ?? state.panels[id] ?? state.media[id] ?? state.sections[id])?.name ?? "a card";

  return (
    <svg
      ref={svgRef}
      className={`wire-layer${lifted ? " is-lifted" : ""}`}
      width={size.w}
      height={size.h}
      viewBox={`0 0 ${size.w} ${size.h}`}
      style={{ overflow: "visible" }}
    >
      {edges.map((e) => (
        <g
          key={e.key}
          className={`pipe wire-group is-live ${e.kind}${isHot(e) ? " is-hover" : ""}${isPicked(e) ? " is-picked" : ""}${wireBackstage(state, sectionOf(e.from), sectionOf(e.to)) ? " is-backstage" : ""}`}
          data-line={e.key}
          data-from={e.from}
          data-to={e.to}
          onPointerEnter={() => setHotKey(e.key)}
          onPointerLeave={() => setHotKey((k) => (k === e.key ? null : k))}
          style={{ ["--wire-tone" as string]: e.kind === "ref" ? "var(--color-wire-formula)" : "var(--color-pulse)" }}
          ref={(el) => {
            if (el) groupRefs.current.set(e.key, el);
            else groupRefs.current.delete(e.key);
          }}
        >
          <title>{e.kind === "map" ? `${nameOf(e.from)} → ${nameOf(e.to)}: rows with Lat/Lng become pins` : e.kind === "chart" ? `${nameOf(e.from)} → ${nameOf(e.to)}: its columns, drawn as they stand` : `${nameOf(e.from)} → ${nameOf(e.to)}: a formula in ${nameOf(e.to)} reads ${nameOf(e.from)}`}</title>
          <PipeParts id={e.key} />
          <circle className="pipe-end" />
          <circle
            className={"pipe-end" + (e.kind === "map" ? " port-grab" : "")}
            onPointerDown={(ev) => beginRebind(ev, e)}
          >
            {e.kind === "map" && <title>Drag to another map to move this connection, or off any map to disconnect it</title>}
          </circle>
        </g>
      ))}
      <rect ref={highlightRef} className="rebind-highlight" rx={14} style={{ display: "none" }} />
    </svg>
  );
});
