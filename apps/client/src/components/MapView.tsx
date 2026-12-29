import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { ChannelNubs } from "./ChannelNubs";
import { CardBar, CardButton, CardMore, CardPill, CardRestore, CardTray, isCardControl } from "./CardChrome";
import { ResizeOutline } from "./ResizeOutline";
import { FLOWFORM } from "../backend/line";
import { openCardMore } from "./cardMenu";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { workbook } from "../engine/workbook";
import { parsePlaceRaw, readPlaces, type MapPlace, type VizSlot } from "@foundation/protocol";
import { LOOKUP_SOURCE, LOOKUP_UNAVAILABLE, lookUpAddress, lookupAvailable } from "./geocode";
import { PlaceGlyph } from "./TableView";
import {
  MapMeta,
  addMapPlace,
  bindMap,
  removeMapPlace,
  updateMapPlace,
  liveObjPos,
  moveMap,
  resizeMap,
  setActiveObject,
  setObjectFloat,
  setObjectFolded,
  toggleMapPitch,
} from "../state/store";
import { parsePairs, tableOptionsSlice, useStoreSlice } from "../state/slices";
import { Spring, Spring2D, presets } from "../physics/spring";
import { countRender } from "../state/renders";
import { startCarry, type Carry } from "../lib/carry";
import { carriesInFlow, flowCarryEnd, flowHover, flowLand, leaveSide, liftToFront, pointerIn } from "../lib/flowCarry";
import { setResizing } from "../state/store";
import { modHeld, putInUse } from "../lib/cardUse";
import { keys } from "../lib/keys";
import { useUi } from "../state/ui";
import { FullscreenBar, FullscreenButton, useFullscreenCard } from "./Fullscreen";

interface Props {
  map: MapMeta;
  /** effective position (flow-layout slot when docked, free when floating) */
  framePos: { x: number; y: number };
  /** this card is the current keyboard/interaction context */
  isActive: boolean;
  getScale(): number;
  /** grid zoom spring — maps are interactive when zoom ≈ 1 */
  zoomSpring: Spring;
}

interface Pt {
  lat: number;
  lng: number;
  label: string;
}

/** Free raster style — OpenStreetMap tiles, no API key required. */
const MAP_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": "#e9e5dd" } },
    { id: "osm", type: "raster", source: "osm" },
  ],
};

/**
 * Pull pins out of a table a person connected: its place cells (a place column, tablecells.ts) when it has any,
 * else rows with Lat and Lng columns (row 0 is the header row).
 */
function extractPoints(tableId: string): Pt[] {
  const t = workbook.getTable(tableId);
  if (!t) return [];
  const placed: Pt[] = [];
  for (const cell of t.cells.values()) {
    const p = parsePlaceRaw(cell.raw);
    if (p) placed.push({ lat: p.lat, lng: p.lng, label: p.name });
  }
  if (placed.length) return placed;
  const val = (c: number, r: number) => {
    const cell = t.cells.get(`${c},${r}`);
    return cell && !cell.error ? cell.value : null;
  };
  let latCol = -1;
  let lngCol = -1;
  let labelCol = -1;
  for (let c = 0; c < t.cols; c++) {
    const h = String(val(c, 0) ?? "").trim().toLowerCase();
    if (latCol < 0 && /^lat/.test(h)) latCol = c;
    else if (lngCol < 0 && /^(lng|lon)/.test(h)) lngCol = c;
    else if (labelCol < 0 && /(name|label|title|person|who|place|city)/.test(h)) labelCol = c;
  }
  if (latCol < 0 || lngCol < 0) return [];
  if (labelCol < 0) {
    for (let c = 0; c < t.cols; c++) {
      if (c !== latCol && c !== lngCol) {
        labelCol = c;
        break;
      }
    }
  }
  const pts: Pt[] = [];
  for (let r = 1; r < t.rows; r++) {
    const lat = Number(val(latCol, r));
    const lng = Number(val(lngCol, r));
    if (
      isFinite(lat) &&
      isFinite(lng) &&
      (lat !== 0 || lng !== 0) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      pts.push({ lat, lng, label: labelCol >= 0 ? String(val(labelCol, r) ?? "") : "" });
    }
  }
  return pts;
}

function makePinElement(label: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "map-pin";
  el.innerHTML =
    '<div class="pin-pulse"></div><div class="pin-dot"></div>' +
    (label ? `<div class="pin-label">${escapeHtml(label)}</div>` : "");
  return el;
}

/** one of the map's own places: a press on it (while the map is in use) opens it in the drawer */
function makePlacePin(p: MapPlace, picked: boolean, onPick: () => void): HTMLElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "map-place-pin" + (picked ? " is-picked" : "");
  el.setAttribute("aria-label", p.name);
  el.dataset.mapPlace = p.id;
  el.style.setProperty("--pin", `var(--viz-${p.color ?? 6})`);
  el.innerHTML = `<span class="pin-dot"></span><span class="pin-label">${escapeHtml(p.name)}</span>`;
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onPick();
  });
  return el;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export const MapView = memo(function MapView({ map: meta, framePos, isActive, getScale, zoomSpring }: Props) {
  countRender("MapView");
  // the table picker's ids and names only: a keystroke or a drag elsewhere doesn't render the map
  const tableOptions = useStoreSlice(tableOptionsSlice);
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const lastFitKey = useRef("");
  const [pointCount, setPointCount] = useState(0);
  const ui = useUi();
  const canWrite = ui.role !== "viewer";
  const fullscreen = useFullscreenCard() === meta.id;
  const folded = !!meta.folded && !fullscreen;

  // ----- drag by header (same spring physics as tables) -----
  const pos = useMemo(
    () => new Spring2D(framePos.x, framePos.y, presets.drag),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [meta.id],
  );
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const apply = (x: number, y: number) => {
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      liveObjPos.set(meta.id, { x, y });
    };
    apply(pos.x.value, pos.y.value);
    const unsub = pos.onChange(apply);
    return () => {
      unsub();
      liveObjPos.delete(meta.id);
    };
  }, [pos, meta.id]);
  useEffect(() => {
    if (!dragRef.current.active) pos.to(framePos.x, framePos.y);
  }, [framePos.x, framePos.y, pos]);

  const dragRef = useRef({ active: false, moved: false, fromFlow: false, startX: 0, startY: 0, origX: 0, origY: 0, carry: null as Carry | null });

  const onHeaderPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      if (isCardControl(e.target)) return;
      e.stopPropagation();
      if (!canWrite || fullscreen) return;
      const d = dragRef.current;
      d.active = true;
      d.moved = false;
      d.startX = e.clientX;
      d.startY = e.clientY;
      d.origX = pos.x.goal;
      d.origY = pos.y.goal;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch { /* synthetic */ }
    },
    [pos, canWrite, fullscreen],
  );
  const onHeaderPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const d = dragRef.current;
      if (!d.active) return;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return;
        d.moved = true;
        rootRef.current?.classList.add("dragging");
        d.fromFlow = carriesInFlow(meta.id);
        if (!meta.float && !d.fromFlow) setObjectFloat(meta.id, true);
        if (!d.fromFlow) liftToFront(meta.id);
        // off a side of a Flow section it is a card of the flow again, carried from where it stood
        const off = leaveSide(meta.id);
        if (off) {
          d.origX = off.x;
          d.origY = off.y;
          pos.set(off.x, off.y);
        }
        // out of its section, it lifts out and can land in another (lib/carry.ts)
        const anchor = rootRef.current;
        const card = anchor?.querySelector<HTMLElement>(".map-card");
        if (anchor && card) d.carry = startCarry(meta.id, anchor, card, e.clientX, e.clientY);
      }
      if (d.carry?.move(e.clientX, e.clientY)) return;
      const s = getScale();
      const nx = d.origX + (e.clientX - d.startX) / s;
      const ny = d.origY + (e.clientY - d.startY) / s;
      if (d.fromFlow && d.moved) flowHover(meta.id, nx, ny, pointerIn(rootRef.current, e.clientX, e.clientY));
      pos.to(nx, ny);
    },
    [pos, getScale, meta.id, meta.float],
  );
  const onHeaderPointerUp = useCallback((e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    if (!d.moved) return;
    rootRef.current?.classList.remove("dragging");
    const carry = d.carry;
    d.carry = null;
    const flowTo = d.fromFlow ? flowCarryEnd(meta.id) : null;
    if (carry && (e.type === "pointercancel" ? (carry.cancel(), false) : carry.end(e.clientX, e.clientY))) {
      pos.set(d.origX, d.origY);
      return;
    }
    if (d.fromFlow) {
      // into the flow, at the place it was carried to (or back to its own); it glides into its slot
      const rest = flowLand(meta.id, d.moved && flowTo && e.type !== "pointercancel" ? true : false) ?? { x: d.origX, y: d.origY };
      pos.to(rest.x, rest.y);
      return;
    }
    moveMap(meta.id, pos.x.goal, pos.y.goal);
  }, [pos, meta.id]);

  // ----- resize handle -----
  const resizeRef = useRef({ active: false, startX: 0, startY: 0, origW: 0, origH: 0 });
  const onResizeDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      rootRef.current?.classList.add("is-resizing");
      setResizing(meta.id);
      const d = resizeRef.current;
      d.active = true;
      d.startX = e.clientX;
      d.startY = e.clientY;
      d.origW = meta.w;
      d.origH = meta.h;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch { /* synthetic */ }
    },
    [meta.id, meta.w, meta.h],
  );
  const onResizeMove = useCallback(
    (e: React.PointerEvent) => {
      const d = resizeRef.current;
      if (!d.active) return;
      const s = getScale();
      resizeMap(
        meta.id,
        d.origW + (e.clientX - d.startX) / s,
        d.origH + (e.clientY - d.startY) / s,
      );
    },
    [meta.id, getScale],
  );
  const onResizeUp = useCallback(() => {
    if (!resizeRef.current.active) return;
    resizeRef.current.active = false;
    rootRef.current?.classList.remove("is-resizing");
    setResizing(null);
  }, []);

  // ----- maplibre init -----
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const m = new maplibregl.Map({
      container: body,
      style: MAP_STYLE,
      center: [-30, 25],
      zoom: 1.4,
      pitch: meta.pitched ? 50 : 0,
      attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true, powerPreference: "high-performance" },
    });
    m.dragRotate.enable();
    m.touchZoomRotate.enable();
    mapRef.current = m;
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(body);
    return () => {
      ro.disconnect();
      markersRef.current.forEach((mk) => mk.remove());
      markersRef.current = [];
      m.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta.id]);

  // ----- 3D pitch toggle -----
  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    m.easeTo({ pitch: meta.pitched ? 50 : 0, duration: 900, easing: easeSpringy });
  }, [meta.pitched]);

  // ----- its own places (protocol MapPlace), and the drawer that lists them -----
  const places = useMemo(() => readPlaces(meta.places), [meta.places]);
  const [picked, setPicked] = useState<string | null>(null);
  const [tools, setTools] = useState<"closed" | "search" | "list">("closed");
  const toolsOut = fullscreen || (isActive && !folded && tools !== "closed");
  const drawer = toolsOut && tools === "list";
  const focusNext = useRef<string | null>(null);
  const placeMarkers = useRef<maplibregl.Marker[]>([]);
  const pick = useCallback((id: string | null) => {
    setPicked(id);
    if (id) setTools("list");
  }, []);
  const closeList = () => {
    setTools("search");
    setPicked(null);
  };

  /** frame every pin on it: its own places and the connected table's */
  const frame = useCallback(
    (pts: Array<{ lat: number; lng: number }>) => {
      const m = mapRef.current;
      if (!m || !pts.length) return;
      if (pts.length === 1) m.easeTo({ center: [pts[0].lng, pts[0].lat], zoom: 13, duration: 1100, easing: easeSpringy });
      else {
        const b = new maplibregl.LngLatBounds();
        for (const p of pts) b.extend([p.lng, p.lat]);
        m.fitBounds(b, { padding: 70, maxZoom: 13, duration: 1200, easing: easeSpringy });
      }
    },
    [],
  );

  // ----- markers from the connected table -----
  const tablePts = useRef<Pt[]>([]);
  const refreshMarkers = useCallback(() => {
    const m = mapRef.current;
    if (!m) return;
    const pts = meta.sourceTableId ? extractPoints(meta.sourceTableId) : [];
    tablePts.current = pts;
    setPointCount(pts.length);
    markersRef.current.forEach((mk) => mk.remove());
    markersRef.current = pts.map((p) =>
      new maplibregl.Marker({ element: makePinElement(p.label), anchor: "center" })
        .setLngLat([p.lng, p.lat])
        .addTo(m),
    );
  }, [meta.sourceTableId]);

  useEffect(() => {
    refreshMarkers();
    if (!meta.sourceTableId) return;
    return workbook.subscribe(meta.sourceTableId, () => refreshMarkers());
  }, [meta.sourceTableId, refreshMarkers]);

  // ----- markers for its own places -----
  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    placeMarkers.current.forEach((mk) => mk.remove());
    placeMarkers.current = places.map((p) =>
      new maplibregl.Marker({ element: makePlacePin(p, p.id === picked, () => pick(p.id)), anchor: "bottom" }).setLngLat([p.lng, p.lat]).addTo(m),
    );
    return () => {
      placeMarkers.current.forEach((mk) => mk.remove());
      placeMarkers.current = [];
    };
  }, [places, picked, pick]);

  // ----- framing: a place just found is flown to; otherwise the map frames all when the set of pins changes -----
  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    const all = [...places, ...tablePts.current];
    const key = (meta.sourceTableId ?? "none") + "|" + all.map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).sort().join(";");
    const next = focusNext.current && places.find((p) => p.id === focusNext.current);
    if (next) {
      focusNext.current = null;
      lastFitKey.current = key;
      m.easeTo({ center: [next.lng, next.lat], zoom: Math.max(m.getZoom(), 14), duration: 1100, easing: easeSpringy });
      return;
    }
    if (all.length > 0 && key !== lastFitKey.current) {
      lastFitKey.current = key;
      frame(all);
    }
  }, [places, pointCount, meta.sourceTableId, frame]);

  // ----- the search line: words → the server's lookup → a place, framed and opened -----
  const [query, setQuery] = useState("");
  const [looking, setLooking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const search = useCallback(async () => {
    const q = query.trim();
    if (!q || looking) return;
    if (!lookupAvailable) return setSaid(LOOKUP_UNAVAILABLE);
    setLooking(true);
    setSaid(null);
    try {
      const { hits, source } = await lookUpAddress(q);
      const hit = hits[0];
      if (!hit) return setSaid(`Nothing found for “${q}” (looked up with ${source})`);
      const made = addMapPlace(meta.id, { name: hit.name, query: q, address: hit.address, lat: hit.lat, lng: hit.lng });
      if (made) {
        focusNext.current = made.id;
        pick(made.id);
      }
      setQuery("");
      setSaid(`Looked up with ${source}`);
    } catch (e) {
      setSaid((e as Error).message);
    } finally {
      setLooking(false);
    }
  }, [query, looking, meta.id, pick]);

  const flyTo = useCallback((p: MapPlace) => {
    mapRef.current?.easeTo({ center: [p.lng, p.lat], zoom: Math.max(mapRef.current.getZoom(), 13), duration: 900, easing: easeSpringy });
  }, []);

  // ----- in use: only when asked (⌘/Ctrl-click, or full screen), never by zooming close (lib/cardUse.ts) -----
  const engaged = ui.engaged === meta.id || fullscreen;
  void zoomSpring;

  const engage = useCallback(
    (e: React.PointerEvent) => {
      if (!modHeld(e)) return; // a plain press selects the card; the grid keeps the pointer
      e.stopPropagation();
      putInUse(meta.id);
    },
    [meta.id],
  );

  const tables = useMemo(() => parsePairs(tableOptions).map(([id, name]) => ({ id, name })), [tableOptions]);

  return (
    <div ref={rootRef} className={"map-anchor" + (folded ? " is-folded" : "")} style={{ width: meta.w }}>
      <motion.div
        className={"map-card fs-able" + (isActive ? " ctx-active" : "")}
        style={{ width: meta.w }}
        initial={{ scale: 0.55, opacity: 0, y: 60, rotate: 1.5 }}
        animate={{ scale: 1, opacity: 1, y: 0, rotate: 0 }}
        transition={{ type: "spring", stiffness: 230, damping: 19, mass: 1.05 }}
        onPointerDownCapture={() => setActiveObject(meta.id)}
        onFocus={() => setActiveObject(meta.id)}
      >
        <ChannelNubs id={meta.id} />
        {fullscreen && <FullscreenBar id={meta.id} title={meta.name} />}
        <CardBar
          kind="map"
          title={
            <>
              <div className="table-name map-title">{meta.name}</div>
              <select
                className="map-bind"
                disabled={!canWrite}
                value={meta.sourceTableId ?? ""}
                onChange={(e) => bindMap(meta.id, e.target.value || null)}
                onPointerDown={(e) => e.stopPropagation()}
                title="Connect a table: its place column, or its Lat and Lng columns, become pins"
                aria-label="Connect a table"
                data-map-source
              >
                <option value="">No table</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <span className="map-count">
                {meta.sourceTableId
                  ? pointCount > 0
                    ? `${pointCount} pin${pointCount === 1 ? "" : "s"}`
                    : "no places in it"
                  : ""}
              </span>
            </>
          }
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
          onPointerCancel={onHeaderPointerUp}
        />
        {!fullscreen && (isActive || folded) && (
          <CardPill label="Map tools" getScale={getScale} full={!folded && <FullscreenButton id={meta.id} />}>
            {folded && canWrite && <CardRestore onClick={() => setObjectFolded(meta.id, false)} />}
            {!folded && (
              <CardButton
                label="Places"
                tip="Search, frame and list places"
                aria-expanded={toolsOut}
                data-map-tools
                onClick={() => {
                  setTools(toolsOut ? "closed" : canWrite && lookupAvailable ? "search" : "list");
                  setPicked(null);
                }}
              >
                <PlaceGlyph />
              </CardButton>
            )}
            <CardMore onClick={(e) => openCardMore(meta.id, e.currentTarget)} />
          </CardPill>
        )}

        <div className="map-body-wrap" hidden={folded} style={{ height: meta.h }}>
          <div ref={bodyRef} className="map-body" />
          {drawer && (
            <PlacesDrawer
              mapId={meta.id}
              places={places}
              picked={picked}
              canWrite={canWrite}
              onPick={(p) => {
                pick(p.id);
                flyTo(p);
              }}
              onClose={closeList}
              onRemoved={() => setPicked(null)}
            />
          )}
          {!engaged && (
            <button
              type="button"
              className="map-shield"
              aria-label={`Use ${meta.name} map`}
              onPointerDown={engage}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  putInUse(meta.id);
                }
              }}
            >
              <span className="map-shield-hint">
                {keys("mod+click")} to use · {keys("mod+enter")} full screen
              </span>
            </button>
          )}
        </div>

        <CardTray kind="map" className={toolsOut ? "is-out" : undefined} inert={!toolsOut} onPointerDown={(e) => e.stopPropagation()} data-map-tray>
          <input
            className="map-search"
            type="search"
            value={query}
            disabled={!canWrite || !lookupAvailable || looking}
            placeholder={!lookupAvailable ? "Address search isn't on this line yet" : !canWrite ? "View only" : `Find a place · looked up with ${LOOKUP_SOURCE}`}
            aria-label="Find a place or an address to put on the map"
            data-tip={lookupAvailable ? `What you type is sent to ${LOOKUP_SOURCE} to find the place` : LOOKUP_UNAVAILABLE}
            data-map-search
            onChange={(e) => {
              setQuery(e.target.value);
              if (said) setSaid(null);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") {
                e.preventDefault();
                void search();
              } else if (e.key === "Escape") {
                setQuery("");
                setSaid(null);
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
          {said && (
            <span className="map-said" role="status" data-map-said>
              {said}
            </span>
          )}
          <span className="map-tray-sep" aria-hidden />
          {canWrite && (
            <CardButton
              className={"map-3d" + (meta.pitched ? " on" : "")}
              label={meta.pitched ? "Return to 2D" : "Tilt into 3D"}
              aria-pressed={meta.pitched}
              onClick={() => toggleMapPitch(meta.id)}
            >
              3D
            </CardButton>
          )}
          <CardButton
            label="Frame every place"
            data-map-frame
            disabled={!places.length && !pointCount}
            onClick={() => frame([...places, ...tablePts.current])}
          >
            <FrameGlyph />
          </CardButton>
          <CardButton
            className={"map-places-btn" + (drawer ? " on" : "")}
            aria-pressed={drawer}
            label={`Places on this map: ${places.length}`}
            tip="The places on this map"
            data-map-places
            onClick={() => (drawer ? closeList() : setTools("list"))}
          >
            <ListGlyph /> <span className="map-places-n">{places.length}</span>
          </CardButton>
        </CardTray>

        {canWrite && !folded && !fullscreen && (
          <div
            className="map-resize"
            role="separator"
            aria-label={`Resize ${meta.name}`}
            onPointerDown={onResizeDown}
            onPointerMove={onResizeMove}
            onPointerUp={onResizeUp}
            onPointerCancel={onResizeUp}
            onLostPointerCapture={onResizeUp}
          />
        )}
        {canWrite && !folded && !fullscreen && !FLOWFORM && (
          <>
            {isActive && <div className="pill-resize" aria-hidden onPointerDown={onResizeDown} onPointerMove={onResizeMove} onPointerUp={onResizeUp} onPointerCancel={onResizeUp} onLostPointerCapture={onResizeUp} />}
            <ResizeOutline />
          </>
        )}
      </motion.div>
    </div>
  );
});

const SLOTS: VizSlot[] = [6, 1, 2, 3, 4, 5, 7, 8];

/**
 * The map's places, in a drawer over the map's left edge (Google Maps' list, without directions): each a dot in its
 * colour, its name and its address; the picked one open with its note, its colour and Remove (which asks first).
 * A member edits; a viewer reads.
 */
function PlacesDrawer({
  mapId,
  places,
  picked,
  canWrite,
  onPick,
  onClose,
  onRemoved,
}: {
  mapId: string;
  places: MapPlace[];
  picked: string | null;
  canWrite: boolean;
  onPick(p: MapPlace): void;
  onClose(): void;
  onRemoved(): void;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <div className="map-drawer" role="region" aria-label="Places on this map" data-map-drawer onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div className="map-drawer-head">
        <span className="map-drawer-title">Places</span>
        <span className="map-drawer-n">{places.length}</span>
        <button type="button" className="icon-btn" aria-label="Close the list" data-tip="Close the list" onClick={onClose}>
          ✕
        </button>
      </div>
      {places.length === 0 && <p className="map-drawer-empty">Type an address or a place in the line under the map to put it here.</p>}
      <ul className="map-drawer-list">
        {places.map((p) => {
          const open = p.id === picked;
          return (
            <li key={p.id} className={"map-place" + (open ? " is-open" : "")} style={{ ["--pin" as string]: `var(--viz-${p.color ?? 6})` }} data-map-place-row={p.id}>
              <button type="button" className="map-place-head" aria-expanded={open} onClick={() => onPick(p)}>
                <span className="map-place-dot" aria-hidden />
                <span className="map-place-name">{p.name}</span>
              </button>
              {p.address && <span className="map-place-address">{p.address}</span>}
              {open && (
                <div className="map-place-card" data-map-place-card={p.id}>
                  {canWrite ? (
                    <>
                      <input
                        className="map-place-field"
                        key={`n:${p.name}`}
                        defaultValue={p.name}
                        aria-label="Name"
                        data-map-place-name
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                        }}
                        onBlur={(e) => updateMapPlace(mapId, p.id, { name: e.target.value })}
                      />
                      <textarea
                        className="map-place-field map-place-note"
                        key={`t:${p.note ?? ""}`}
                        defaultValue={p.note ?? ""}
                        placeholder="A note about this place"
                        aria-label="Note"
                        rows={3}
                        data-map-place-note
                        onKeyDown={(e) => e.stopPropagation()}
                        onBlur={(e) => updateMapPlace(mapId, p.id, { note: e.target.value })}
                      />
                      <div className="map-place-colors" role="radiogroup" aria-label="Colour">
                        {SLOTS.map((s) => (
                          <button
                            key={s}
                            type="button"
                            role="radio"
                            aria-checked={(p.color ?? 6) === s}
                            aria-label={`Colour ${s}`}
                            className="map-place-color"
                            style={{ ["--pin" as string]: `var(--viz-${s})` }}
                            onClick={() => updateMapPlace(mapId, p.id, { color: s })}
                          />
                        ))}
                      </div>
                      {asking === p.id ? (
                        <div className="map-place-ask" role="alertdialog" aria-label={`Remove ${p.name}?`}>
                          <span>
                            Remove <b>{p.name}</b> from the map?
                          </span>
                          <button
                            type="button"
                            className="confirm-btn danger"
                            data-map-place-remove-confirm
                            onClick={() => {
                              setAsking(null);
                              removeMapPlace(mapId, p.id);
                              onRemoved();
                            }}
                          >
                            Remove
                          </button>
                          <button type="button" className="confirm-btn" onClick={() => setAsking(null)}>
                            Keep
                          </button>
                        </div>
                      ) : (
                        <button type="button" className="map-place-remove" data-map-place-remove onClick={() => setAsking(p.id)}>
                          Remove…
                        </button>
                      )}
                    </>
                  ) : (
                    p.note && <p className="map-place-note-read">{p.note}</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FrameGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
    </svg>
  );
}

function ListGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
      <path d="M6 4h7.5M6 8h7.5M6 12h7.5" />
      <circle cx="3" cy="4" r=".8" fill="currentColor" />
      <circle cx="3" cy="8" r=".8" fill="currentColor" />
      <circle cx="3" cy="12" r=".8" fill="currentColor" />
    </svg>
  );
}

/** overshooting ease that reads as springy inside maplibre's easing hook */
function easeSpringy(t: number): number {
  const s = 1.35;
  const u = t - 1;
  return u * u * ((s + 1) * u + s) + 1;
}
