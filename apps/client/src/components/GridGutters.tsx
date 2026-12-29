/**
 * The section lines: the grab areas that resize the grid's tracks, and what lights while they're used.
 *
 * 2026-12-04, Josh: "the section size changer should be visualized better, highlighting the whole section line
 * that gets affected … it should select all the vertical or horizontal section lines with ctrl + space +
 * selecting a selection line to make it easier to resize everything."
 *
 *   - A line's grab area is still one section's edge (`gutterSegments`), but under the pointer and while it's
 *     dragged **the whole line lights**: every stretch of that boundary, since all of it moves. It is one thin
 *     line from the first track to the last, dashed and lighter across a section that spans it (2026-12-07).
 *   - A click on a line picks it (it stays lit in the selection colour); Shift-click adds or drops one;
 *     ⌃/⌘-click (with Space held, or without) picks every line of that axis.
 *   - Dragging a picked line moves them all: each picked track grows by the same amount, so the grid grows
 *     evenly and the line under the pointer stays under it (lib/gridLines.ts → `dragLines`).
 *   - With lines picked: ← → (columns) or ↑ ↓ (rows) resize them 10 px a press (Shift 50);
 *     ⌃/⌘ with the arrow adds the next line that way; Esc or a press on anything else lets them go.
 *   - The grid's outer edges are lines too (2026-12-09, Josh: "we should be able to expand the sections at the
 *     outer edges of the grid"): the far edge resizes the last track like any line and can be picked; the near
 *     edge (left, top) grows the first track outward, and the camera moves with it so the rest stays put.
 *   - The lit line carries a + (LineBead.tsx, 2026-12-23): a section between these two, or across the whole line.
 *     With a line picked it stays where the line was pressed; Enter adds the one, Shift+Enter the other.
 *
 * Its own component so hovering a line re-renders the lines, not the grid.
 */

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { Spring } from "../physics/spring";
import { clickPick, dragLines, dragNearEdge, edgeSegments, extendPick, grabbableLines, gutterRuns, gutterSegments, type LinePick } from "../lib/gridLines";
import { runOf, type GridTracks } from "@foundation/protocol";
import { sectionStartDefault, startsWith } from "../lib/sectionStart";
import { addSectionOnLine, lineAddSize, getState, resizeTracks, trackBounds, type Section } from "../state/store";
import { setUi, useUi } from "../state/ui";
import { LineBead, type LineAdd } from "./LineBead";

type Axis = "col" | "row";
const NUDGE = 10;
const NUDGE_BIG = 50;
/** the lit line's width and its dash across a section, in screen px (DESIGN.md "Section seams") */
const TRACE_PX = 1.5;
const TRACE_DASH_PX = 4;
/** the + stands this far along the line from where the pointer came onto it (screen px), clear of the knob's half */
const BEAD_AWAY = 34;
/** the pointer gone this much further along the line, the + comes after it */
const BEAD_FOLLOW = 150;
/** how long a line stays lit once the pointer is off it: the grab area is a sliver when zoomed out, and the + is past its edge */
const LINGER_MS = 320;

type Spot = { axis: Axis; index: number; from: number; to: number; at: number };
const spotKey = (s: { axis: Axis; index: number; from: number }) => `${s.axis}${s.index}:${s.from}`;

export function GridGutters({
  grid,
  sections,
  xo,
  yo,
  inset,
  zoom,
  onPan,
}: {
  grid: GridTracks;
  sections: Section[];
  xo: number[];
  yo: number[];
  inset: number;
  zoom: Spring;
  /** moves the camera by screen px: a drag of the near edge keeps what's past the first track where it was */
  onPan?: (dx: number, dy: number) => void;
}) {
  const [hot, setHot] = useState<{ axis: Axis; index: number } | null>(null);
  const [pick, setPick] = useState<LinePick | null>(null);
  const pickRef = useRef(pick);
  pickRef.current = pick;

  // where the + stands: on the line under the pointer, and on a picked one where it was pressed
  const writes = useUi().role !== "viewer";
  const [spot, setSpot] = useState<Spot | null>(null);
  const [kept, setKept] = useState<Spot | null>(null);
  const leaving = useRef(0);
  useEffect(() => () => clearTimeout(leaving.current), []);
  /** beside the pointer, on the side the line has more of; it stays put until the pointer is well away */
  const spotBy = useCallback(
    (e: React.PointerEvent, g: Omit<Spot, "at">, was: Spot | null): Spot => {
      const col = g.axis === "col";
      const r = e.currentTarget.getBoundingClientRect();
      const s = zoom.value;
      const p = (col ? e.clientY - r.top : e.clientX - r.left) / s;
      const long = (col ? r.height : r.width) / s;
      if (was && spotKey(was) === spotKey(g) && Math.abs(was.at - p) * s < BEAD_FOLLOW) return was;
      const away = 22 + BEAD_AWAY / s;
      return { ...g, at: Math.max(20 / s, Math.min(long - 20 / s, p < long / 2 ? p + away : p - away)) };
    },
    [zoom],
  );
  const add = useCallback((s: Spot, across: boolean) => {
    const start = across ? "empty" : sectionStartDefault();
    const id = addSectionOnLine({ axis: s.axis, line: s.index, from: s.from, to: s.to }, { across, start: start === "app" ? "empty" : start });
    setPick(null);
    setKept(null);
    setSpot(null);
    setHot(null);
    // an app is picked in the command bar, for the section just made (it is the one in use)
    if (id && start === "app") setUi({ command: true });
  }, []);

  const drag = useRef({ active: false, moved: false, axis: "col" as Axis, index: 0, start: 0, orig: [] as number[], first: 0, key: "", mods: { all: false, add: false } });

  const linesOf = useCallback((axis: Axis) => {
    const st = getState();
    return grabbableLines(st.grid, Object.values(st.sections), axis);
  }, []);

  const onDown = useCallback((e: React.PointerEvent, axis: Axis, index: number, key: string) => {
    // the left button; on a Mac ⌃-click may arrive as the right one
    if (e.button !== 0 && !(e.button === 2 && e.ctrlKey)) return;
    e.stopPropagation();
    e.preventDefault();
    const st = getState();
    const d = drag.current;
    d.active = true;
    d.moved = false;
    d.axis = axis;
    d.index = index;
    d.key = key;
    d.start = axis === "col" ? e.clientX : e.clientY;
    d.orig = [...(axis === "col" ? st.grid.cols : st.grid.rows)];
    d.first = d.orig[0];
    d.mods = { all: e.ctrlKey || e.metaKey, add: e.shiftKey };
    setHot({ axis, index });
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch { /* synthetic */ }
  }, []);

  const onMove = useCallback(
    (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d.active) return;
      const px = (d.axis === "col" ? e.clientX : e.clientY) - d.start;
      if (!d.moved) {
        if (Math.abs(px) < 3) return;
        d.moved = true;
        setSpot(null);
        document.body.classList.add(d.axis === "col" ? "resizing-h" : "resizing-v");
        // a line that isn't picked is moved alone, and the pick goes
        const p = pickRef.current;
        if (p && (p.axis !== d.axis || !p.lines.includes(d.index))) setPick(null);
      }
      const [min, max] = trackBounds(d.axis);
      if (d.index < 0) {
        // the near edge: the first track grows outward, and everything after it would slide the other way,
        // so the camera takes back what the track grew this frame
        resizeTracks(d.axis, dragNearEdge(d.orig, px / zoom.value, min, max));
        const now = (d.axis === "col" ? getState().grid.cols : getState().grid.rows)[0];
        const grew = (now - d.first) * zoom.value;
        d.first = now;
        if (grew) onPan?.(d.axis === "col" ? -grew : 0, d.axis === "row" ? -grew : 0);
        return;
      }
      const p = pickRef.current;
      const together = p && p.axis === d.axis && p.lines.includes(d.index) ? p.lines : null;
      resizeTracks(d.axis, dragLines(d.orig, d.index, px / zoom.value, together, min, max));
    },
    [zoom, onPan],
  );

  const onUp = useCallback(
    (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d.active) return;
      d.active = false;
      document.body.classList.remove("resizing-h", "resizing-v");
      if (!d.moved && d.index >= 0) setPick((p) => clickPick(p, d.axis, d.index, d.mods, linesOf(d.axis)));
      // still over the line it let go of: it stays lit as the pointer's
      const over = (e.target as Element | null)?.closest?.(".gutter");
      if (!over || e.type === "pointercancel") setHot(null);
    },
    [linesOf],
  );

  // the knob rides along the stretch, following the pointer
  const knobRefs = useRef(new Map<string, HTMLDivElement>());
  const onHover = useCallback(
    (e: React.PointerEvent, key: string, axis: Axis) => {
      if (drag.current.active) return;
      const knob = knobRefs.current.get(key);
      if (!knob) return;
      const gr = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const s = zoom.value;
      if (axis === "col") knob.style.top = `${(e.clientY - gr.top) / s - 22}px`;
      else knob.style.left = `${(e.clientX - gr.left) / s - 22}px`;
    },
    [zoom],
  );

  // with lines picked: arrows resize them, ⌃/⌘+arrow picks the next, Esc or a press elsewhere lets go
  useEffect(() => {
    if (!pick) return;
    const key = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const p = pickRef.current;
      if (!p) return;
      if (e.key === "Enter" && kept && writes && !e.ctrlKey && !e.metaKey && !e.altKey && !el?.closest("button, a, [role=button]")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        add(kept, e.shiftKey);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setPick(null);
        return;
      }
      const dir =
        p.axis === "col"
          ? ({ ArrowLeft: -1, ArrowRight: 1 } as const)[e.key as "ArrowLeft"]
          : ({ ArrowUp: -1, ArrowDown: 1 } as const)[e.key as "ArrowUp"];
      if (!dir) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.ctrlKey || e.metaKey) {
        setPick(extendPick(p, linesOf(p.axis), dir));
        return;
      }
      if (document.body.classList.contains("is-viewer")) return;
      const st = getState();
      const list = p.axis === "col" ? st.grid.cols : st.grid.rows;
      const step = (e.shiftKey ? NUDGE_BIG : NUDGE) * dir;
      resizeTracks(p.axis, new Map(p.lines.map((i) => [i, list[i] + step])));
    };
    const press = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.(".gutter")) setPick(null);
    };
    window.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", press, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", press, true);
    };
  }, [pick, linesOf, kept, writes, add]);

  // a pick of lines that no longer divide anything (a section merged, a track removed) keeps the ones that do
  const live = pick ? pick.lines.filter((l) => grabbableLines(grid, sections, pick.axis).includes(l)) : [];
  const picked = (axis: Axis, index: number) => !!pick && pick.axis === axis && live.includes(index);
  const isHot = (axis: Axis, index: number) => !!hot && hot.axis === axis && hot.index === index;

  return (
    <>
      {/* the whole of each lit line, first track to last: solid in the road between sections, dashed and
          lighter across a section that spans it (2026-12-07, Josh: "it should be contiguous") */}
      {[...gutterRuns(grid, sections), ...edgeLines(grid)]
        .filter((g) => isHot(g.axis, g.index) || picked(g.axis, g.index))
        .map((g) => {
          const col = g.axis === "col";
          // a hairline on the screen at any zoom, its dashes too (read when it lights; it doesn't follow a zoom while lit)
          const w = { "--w": `${TRACE_PX / zoom.value}px`, "--dash": `${TRACE_DASH_PX / zoom.value}px` } as CSSProperties;
          const style: CSSProperties = col
            ? { ...w, left: xo[g.index + 1], top: yo[g.from], height: yo[g.to + 1] - yo[g.from] }
            : { ...w, top: yo[g.index + 1], left: xo[g.from], width: xo[g.to + 1] - xo[g.from] };
          return (
            <div
              key={`t${g.axis}${g.index}:${g.from}`}
              className={`gutter-trace gutter-trace-${g.axis}${g.interior ? " is-through" : ""}${picked(g.axis, g.index) ? " is-picked" : ""}`}
              style={style}
            />
          );
        })}
      {/* the grab areas, one per stretch of boundary between two sections (or empty cells).
          A boundary running inside a merged section has none: the grid is resized from the lines
          between sections only (2026-11-24, Josh) */}
      {[...gutterSegments(grid, sections).filter((g) => !g.interior), ...edgeSegments(grid, sections)]
        .map((g) => {
          const key = `${g.axis}${g.index}:${g.from}`;
          const col = g.axis === "col";
          const off = col ? yo : xo;
          const long = off[g.to + 1] - off[g.from] - inset * 2;
          const stay = kept && spotKey(kept) === key && picked(g.axis, g.index) ? kept : null;
          const bead = !writes ? null : spot && spotKey(spot) === key ? spot : stay;
          // what each + would make: a track opened on the line, the section standing in it
          const making = (from: number, to: number, across: boolean): LineAdd => {
            const deep = lineAddSize({ axis: g.axis, line: g.index }, across) - inset * 2;
            const k = g.index + 1;
            const wide = off[to + 1] - off[from] - inset * 2;
            const at = { a: 7 + inset, b: off[from] - off[g.from] };
            return {
              box: col ? { left: at.a, top: at.b, width: deep, height: wide } : { left: at.b, top: at.a, width: wide, height: deep },
              span: col ? { c0: k, c1: k, r0: from, r1: to } : { c0: from, c1: to, r0: k, r1: k },
              starts: startsWith(across ? "empty" : sectionStartDefault()),
            };
          };
          const run = bead ? runOf(grid, sections, { axis: g.axis, line: g.index, from: g.from, to: g.to }) : g;
          return (
            <div
              key={key}
              className={`gutter gutter-${g.axis}`}
              style={
                col
                  ? { left: xo[g.index + 1] - 7, top: yo[g.from] + inset, height: yo[g.to + 1] - yo[g.from] - inset * 2 }
                  : { top: yo[g.index + 1] - 7, left: xo[g.from] + inset, width: xo[g.to + 1] - xo[g.from] - inset * 2 }
              }
              onPointerEnter={(e) => {
                clearTimeout(leaving.current);
                if (drag.current.active) return;
                setHot({ axis: g.axis, index: g.index });
                if (e.pointerType !== "touch") setSpot(stay ?? spotBy(e, { axis: g.axis, index: g.index, from: g.from, to: g.to }, spot));
              }}
              onPointerLeave={() => {
                if (drag.current.active) return;
                clearTimeout(leaving.current);
                leaving.current = window.setTimeout(() => {
                  setHot(null);
                  setSpot(null);
                }, LINGER_MS);
              }}
              onPointerMove={(e) => {
                onHover(e, key, g.axis);
                if (!drag.current.active && !stay && spot && spotKey(spot) === key) setSpot(spotBy(e, spot, spot));
              }}
              onContextMenu={(e) => {
                // ⌃-click on a Mac is the right button's menu: on a line it picks the axis instead
                if (e.ctrlKey) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
            >
              <div
                className="gutter-knob"
                ref={(el) => {
                  if (el) knobRefs.current.set(key, el);
                  else knobRefs.current.delete(key);
                }}
                title={
                  g.index < 0
                    ? col
                      ? "Drag to widen the first column outward"
                      : "Drag to heighten the first row outward"
                    : col
                    ? "Drag to resize the column · click to pick the line · ⌃/⌘-click picks every column line"
                    : "Drag to resize the row · click to pick the line · ⌃/⌘-click picks every row line"
                }
                onPointerDown={(e) => onDown(e, g.axis, g.index, key)}
                onPointerMove={onMove}
                onPointerUp={(e) => {
                  if (!drag.current.moved) setKept(spot && spotKey(spot) === key ? spot : spotBy(e, { axis: g.axis, index: g.index, from: g.from, to: g.to }, null));
                  onUp(e);
                }}
                onPointerCancel={onUp}
              />
              {bead && (
                <LineBead
                  axis={g.axis}
                  at={Math.min(bead.at, long)}
                  zoom={zoom.value}
                  here={making(g.from, g.to, false)}
                  across={run.from < g.from || run.to > g.to ? making(run.from, run.to, true) : null}
                  pushes={sections.some((s) => (col ? s.c1 : s.r1) > g.index)}
                  kept={!!stay}
                  onAdd={(what) => add({ ...g, at: 0 }, what === "across")}
                />
              )}
            </div>
          );
        })}
    </>
  );
}

/** each outer edge as one whole line, first track to last: what lights while one of its stretches is used */
function edgeLines(grid: GridTracks) {
  const out: Array<{ axis: Axis; index: number; from: number; to: number; interior: boolean }> = [];
  for (const axis of ["col", "row"] as const) {
    const n = (axis === "col" ? grid.cols : grid.rows).length;
    const along = (axis === "col" ? grid.rows : grid.cols).length;
    if (n && along) for (const index of [-1, n - 1]) out.push({ axis, index, from: 0, to: along - 1, interior: false });
  }
  return out;
}
