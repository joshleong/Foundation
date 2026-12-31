/**
 * A drawing, open (protocol vectors.ts): its layers, the sheet, and what the picked shapes are made of. It fills the
 * window over the grid, whose camera never moves (as a picture full does, components/ImageView.tsx).
 *
 * A gesture is drawn from a draft and written once, on release, as one step for ⌘Z; the shapes themselves are the
 * board's, so someone else's edit shows while this is open. What an edit does to the shapes is edit.ts.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as Press, type ReactNode } from "react";
import {
  matrixBack, matrixTimes, through, vectorArtFrom, vectorPlaces, vectorTree, vectorWithin, withOutline,
  VECTOR_INK, VECTOR_NODES_MAX, type VectorBox, type VectorBranch, type VectorLoop, type VectorMatrix, type VectorNode,
} from "@foundation/protocol";
import { BackToGrid } from "../components/BackToGrid";
import { closeContextMenu, openContextMenu } from "../components/ContextMenu";
import { uploadFile } from "../lib/api";
import { keys } from "../lib/keys";
import { useWayBack } from "../lib/wayBack";
import { useStoreSlice } from "../state/slices";
import { updatePanel, type PanelMeta } from "../state/store";
import { toast, useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { asHanded, copyShapes, handedFromFile, pasted, SHAPES_TYPE, fromClipboard } from "./clip";
import { DEFAULT_LOOK, openDrawing, shapeId, useOpenDrawing } from "./drawings";
import { alignTo, angleOf, copyOf, cornersIn, group, moveBy, ownBox, pickOf, reorder, resizeAll, resizeTo, snapOf, topmost, turnBy, ungroup, unionOf, type Change } from "./edit";
import { Inspector } from "./Inspector";
import { handedOf, isSheet, putIn } from "./made";
import { editorMenu } from "./menu";
import type { Editor } from "./PluginPanel";
import { useShelf } from "./plugins";
import { Side } from "./Side";
import { StandView, type StandHandle } from "./stand/StandView";
import { saveSvg } from "./svgOut";
import { useDrawing } from "./useDrawing";
import { curveThrough, type CurvePoint } from "./path";
import { CurveOver, curveDouble, curvePress, PenOver, penPress } from "./pen";
import { PencilOver, pencilPress, ScissorsOver, scissorsPress } from "./penFree";
import { finish, type PenLine } from "./penLine";
import { alive, hasPoints, nearestLeg, pointActs, POINTS_MAX, REACH, targetOf, targetsOf, type PointAt } from "./points";
import { boxed, nudged, pointsDouble, PointsOver, pointsPress } from "./pointsOver";
import { faceOf, lineOf, retype, sizeOfText } from "./text";
import { TOOLS, type Tool } from "./tools";
import { useActs } from "./toolsActs";
import { ActBar, Glyph, ToolBar } from "./toolsBar";
import type { Desk, Draft, View } from "./toolsDesk";
import { VectorFace } from "./VectorFace";
import "./vector.css";
import "./pen.css";

export { Glyph } from "./toolsBar";

/** what the pointer is doing: the tool, and what that tool alone keeps */
type Work =
  | { tool: "pick" | "pencil" | "scissors" | "rect" | "ellipse" | "frame" | "line" | "text" }
  /** direct selection, and the points picked */
  | { tool: "direct"; at: PointAt[] }
  /** the line being drawn, until it is a shape */
  | { tool: "pen"; line: PenLine | null }
  | { tool: "curve"; points: CurvePoint[] };
const PICK: Work = { tool: "pick" };
const startOf = (t: Exclude<Tool, "image">): Work => (t === "direct" ? { tool: t, at: [] } : t === "pen" ? { tool: t, line: null } : t === "curve" ? { tool: t, points: [] } : { tool: t });
/** each handle's side: -1 the left or top, 1 the right or bottom, 0 neither */
const HANDLES: Array<[number, number]> = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
const SNAP = 5;

export function VectorEditorLayer() {
  const id = useOpenDrawing();
  const card = useStoreSlice((s) => (id ? s.panels[id] : undefined), Object.is);
  const gone = !!id && !card;
  useEffect(() => {
    if (gone) openDrawing(null);
  }, [gone]);
  return card?.panel === "vector" ? <VectorEditor key={card.id} card={card} /> : null;
}

type Point = [number, number];

function VectorEditor({ card }: { card: PanelMeta }) {
  const root = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const trace = useRef<SVGPathElement>(null);
  const space = useRef(false);
  const viewer = useUi().role === "viewer";
  const art = useMemo(() => vectorArtFrom(card.art), [card.art]);
  const kept = useDrawing(card.id);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [work, setWork] = useState<Work>(PICK);
  const { tool } = work;
  const [picked, setPicked] = useState<string[]>([]);
  const [entered, setEntered] = useState<string | undefined>();
  const [typing, setTyping] = useState<string | null>(null);
  /** every shape by its line alone (Ctrl+Shift+Y) */
  const [outlines, setOutlines] = useState(false);
  const [band, setBand] = useState<VectorBox | null>(null);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  /** the dial a press on the sheet asked for */
  const [dial, setDial] = useState<{ dial: string; n: number } | null>(null);
  /** what it stands on is there, but the flat sheet is what is worked on */
  const [flat, setFlat] = useState(false);
  const [stand, setStand] = useState<StandHandle | null>(null);
  const shelf = useShelf();
  const thing = art.on && !flat ? shelf.all.find((p) => p.id === art.on!.by) : undefined;
  const onThing = art.on?.by;
  useEffect(() => setFlat(false), [onThing]);

  const nodes = useMemo(() => {
    if (!draft) return kept;
    const by = new Map(draft.put.map((n) => [n.id, n]));
    const gone = new Set(draft.drop);
    const was = new Set(kept.map((n) => n.id));
    return [...kept.filter((n) => !gone.has(n.id)).map((n) => by.get(n.id) ?? n), ...draft.put.filter((n) => !was.has(n.id))];
  }, [kept, draft]);
  // by their lines alone, shapes don't mix with what is under them
  const seen = useMemo(() => (outlines ? nodes.map((n) => (n.blend ? { ...n, blend: undefined } : n)) : nodes), [outlines, nodes]);
  const places = useMemo(() => vectorPlaces(nodes), [nodes]);
  const chosen = useMemo(() => picked.filter((id) => places.has(id)), [picked, places]);
  // the picked paths' points, and every path's where a tool can end on it or cut it
  const pointed = tool === "direct" || tool === "pen" || tool === "pencil" || tool === "scissors";
  const targets = useMemo(() => (pointed && !viewer ? targetsOf(nodes, places, chosen) : []), [pointed, viewer, nodes, places, chosen]);
  const every = tool === "pen" || tool === "scissors" || outlines;
  const all = useMemo(() => (every ? targetsOf(nodes, places) : []), [every, nodes, places]);

  const write = (c: Change) => {
    if (!c.put.length && !c.drop?.length) return true;
    if (new Set([...kept.map((n) => n.id), ...c.put.map((n) => n.id)]).size - (c.drop?.length ?? 0) > VECTOR_NODES_MAX) {
      toast(`A drawing holds at most ${VECTOR_NODES_MAX} shapes`, "warn");
      return false;
    }
    return activeBoard()?.putVectors(card.id, c.put, c.drop) ?? false;
  };

  // Esc steps out one thing at a time, then leaves
  useWayBack(() => {
    // a menu open over the editor goes first
    if (document.querySelector(".menu-backdrop")) return closeContextMenu();
    if (work.tool === "pen" && work.line) return endPen(work.line);
    if (work.tool === "curve" && work.points.length) return endCurve(work.points, false);
    if (work.tool === "direct" && work.at.length) return setWork({ tool: "direct", at: [] });
    if (tool !== "pick") return setWork(PICK);
    if (picked.length) {
      const up = kept.find((n) => n.id === picked[0])?.in;
      setPicked(entered && up === entered ? [entered] : []);
      return setEntered(undefined);
    }
    openDrawing(null);
  }, back);

  // ---------- the view

  const fit = useCallback(() => {
    const el = stage.current;
    if (!el) return;
    const k = Math.min((el.clientWidth - 96) / art.w, (el.clientHeight - 96) / art.h, 8);
    setView({ k, x: (el.clientWidth - art.w * k) / 2, y: (el.clientHeight - art.h * k) / 2 });
  }, [art.w, art.h]);
  useLayoutEffect(fit, [fit]);
  const zoom = useCallback((by: number, at?: Point) => {
    const el = stage.current;
    if (!el) return;
    const [cx, cy] = at ?? [el.clientWidth / 2, el.clientHeight / 2];
    setView((v) => {
      const k = Math.min(64, Math.max(0.02, v.k * by));
      return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k };
    });
  }, []);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.004)), [e.clientX - r.left, e.clientY - r.top]);
      else setView((v) => ({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) }));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoom]);

  /** a press on the screen, in the drawing's own space */
  const at = (e: { clientX: number; clientY: number }): Point => {
    const r = stage.current!.getBoundingClientRect();
    return [(e.clientX - r.left - view.x) / view.k, (e.clientY - r.top - view.y) / view.k];
  };
  /** follow the pointer until it lets go; `done(false)` when the press was taken away */
  const drag = (e: Press, move: (e: PointerEvent) => void, done: (kept: boolean) => void) => {
    e.preventDefault();
    const id = e.pointerId;
    const on = (ev: PointerEvent) => ev.pointerId === id && move(ev);
    const off = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      removeEventListener("pointermove", on);
      removeEventListener("pointerup", off);
      removeEventListener("pointercancel", off);
      done(ev.type === "pointerup");
    };
    addEventListener("pointermove", on);
    addEventListener("pointerup", off);
    addEventListener("pointercancel", off);
  };
  /** a gesture on shapes: `make` says what they become; written once, on release */
  const gesture = (e: Press, make: (to: Point, e: PointerEvent) => Draft | null, after?: (moved: boolean) => void) => {
    const start: Point = [e.clientX, e.clientY];
    let last: Draft | null = null;
    drag(
      e,
      (ev) => {
        if (!last && Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) < 3) return;
        last = make(at(ev), ev) ?? last;
        setDraft(last);
      },
      (done) => {
        if (last && done) write({ put: last.put });
        setDraft(null);
        after?.(!!last);
      },
    );
  };

  // ---------- making

  const top = () => Math.max(0, ...kept.filter((n) => !n.in).map((n) => n.at)) + 1;
  const make = (e: Press, type: "rect" | "ellipse" | "frame" | "line" | "text") => {
    const from = at(e);
    const id = shapeId();
    const place = (to: Point, ev?: { shiftKey: boolean }): VectorNode => {
      let [dx, dy] = [to[0] - from[0], to[1] - from[1]];
      if (type === "line") {
        if (ev?.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
        return withOutline({ id, type: "path", name: "Line", at: top(), x: from[0], y: from[1], w: 0, h: 0, d: "", stroke: DEFAULT_LOOK.line }, [{ closed: false, points: [{ x: 0, y: 0 }, { x: dx, y: dy }] }]);
      }
      if (ev?.shiftKey) [dx, dy] = [Math.sign(dx || 1) * Math.max(Math.abs(dx), Math.abs(dy)), Math.sign(dy || 1) * Math.max(Math.abs(dx), Math.abs(dy))];
      const box = { x: Math.min(from[0], from[0] + dx), y: Math.min(from[1], from[1] + dy), w: Math.abs(dx), h: Math.abs(dy) };
      if (type === "text") return { id, type, at: top(), ...box, fills: DEFAULT_LOOK.ink, text: { chars: "", size: Math.max(4, Math.round(art.h / 16)), wrap: true } };
      return { id, type, name: type === "rect" ? "Rectangle" : type === "ellipse" ? "Ellipse" : "Frame", at: top(), ...box, fills: type === "frame" ? undefined : DEFAULT_LOOK.fills, ...(type === "frame" ? { clip: true } : {}) };
    };
    let made = false;
    gesture(
      e,
      (to, ev) => ((made = true), { put: [place(to, ev)] }),
      () => {
        // a press without a drag: a shape of an ordinary size, or a line of words that grows as they are typed
        const side = Math.min(art.w, art.h) / 5;
        if (!made && type !== "line") {
          const n = place([from[0] + side, from[1] + side]);
          write({ put: [n.text ? { ...n, w: 8, h: lineOf(n.text), text: { ...n.text, wrap: undefined } } : n] });
        } else if (!made) return;
        setPicked([id]);
        setWork(PICK);
        if (type === "text") setTyping(id);
      },
    );
  };
  const addPicture = async (file: File | undefined) => {
    if (!file) return;
    try {
      const size = await createImageBitmap(file).then((b) => ({ w: b.width, h: b.height }), () => ({ w: art.w / 2, h: art.h / 2 }));
      const up = await uploadFile(file, activeBoard()?.boardId ?? "company");
      const k = Math.min(1, (art.w * 0.6) / size.w, (art.h * 0.6) / size.h);
      const [w, h] = [size.w * k, size.h * k];
      const id = shapeId();
      write({ put: [{ id, type: "image", name: file.name, at: top(), x: (art.w - w) / 2, y: (art.h - h) / 2, w, h, fills: [{ kind: "image", src: new URL(up.url, location.origin).pathname, fit: "cover" }] }] });
      setPicked([id]);
    } catch (e) {
      toast(`${file.name} wasn't added: ${(e as Error).message}`, "bad");
    }
  };

  // ---------- what comes in

  /** shapes or a picture, put in where asked or in the middle of what is seen, no larger than most of the sheet */
  const bringIn = async (got: ReturnType<typeof handedFromFile>, where?: Point) => {
    try {
      const a = await got;
      const h = a && asHanded(a);
      if (!h) return void toast("There are no shapes and no picture in that", "warn");
      const k = Math.min(1, (art.w * 0.6) / h.w, (art.h * 0.6) / h.h);
      const fits = "nodes" in a && k > 0.4 ? 1 : k;
      const el = stage.current;
      const mid = where ?? (el && !thing ? [(el.clientWidth / 2 - view.x) / view.k, (el.clientHeight / 2 - view.y) / view.k] : [art.w / 2, art.h / 2]);
      const c = putIn(kept, h, [mid[0]! - h.w / 2, mid[1]! - h.h / 2], shapeId);
      const box = { x: mid[0]! - h.w / 2, y: mid[1]! - h.h / 2, w: h.w, h: h.h };
      const put = fits === 1 ? c.put : resizeAll(c.put, c.ids, box, { x: mid[0]! - (h.w * fits) / 2, y: mid[1]! - (h.h * fits) / 2, w: h.w * fits, h: h.h * fits });
      if (write({ put })) setPicked(c.ids);
    } catch (e) {
      toast(`That didn't come in: ${(e as Error).message}`, "bad");
    }
  };
  const copy = (cut: boolean, data?: DataTransfer | null) => {
    const h = handedOf(kept, chosen);
    if (!h) return false;
    copyShapes(h, data);
    if (cut && !viewer) (write({ put: [], drop: [...vectorWithin(kept, chosen)] }), setPicked([]));
    return true;
  };
  const clipboard = useRef<(e: ClipboardEvent) => void>(() => {});
  clipboard.current = (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.type !== "paste") {
      if (copy(e.type === "cut", e.clipboardData)) (e.preventDefault(), e.stopPropagation());
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const d = e.clipboardData;
    if (viewer || !d) return;
    void bringIn(pasted({ text: d.getData("text/plain"), shapes: d.getData(SHAPES_TYPE), files: [...d.files], marker: d.getData("application/x-foundation-cards") }));
  };
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const on = (e: ClipboardEvent) => clipboard.current(e);
    for (const t of ["copy", "cut", "paste"] as const) el.addEventListener(t, on);
    return () => {
      for (const t of ["copy", "cut", "paste"] as const) el.removeEventListener(t, on);
    };
  }, []);

  // ---------- the pens

  const sheet = useMemo(() => ({ x: 0, y: 0, w: art.w, h: art.h }), [art.w, art.h]);
  const desk: Desk = { nodes: kept, places, view, sheet, stage, space, at, screen: (p) => [p[0] * view.k + view.x, p[1] * view.k + view.y], drag, gesture, write, pick: setPicked };
  const lineLook = (closed: boolean): VectorNode => ({ id: shapeId(), type: "path", name: "Path", at: top(), x: 0, y: 0, w: 0, h: 0, d: "", stroke: DEFAULT_LOOK.line, ...(closed ? { fills: DEFAULT_LOOK.fills } : {}) });
  /** a drawn line as a shape of its own, picked */
  const addLine = (loop: VectorLoop) => {
    const n = withOutline(lineLook(loop.closed), [loop]);
    if (loop.points.length > 1 && write({ put: [n] })) setPicked([n.id]);
  };
  function endPen(line: PenLine, how: Parameters<typeof finish>[3] = {}) {
    const got = finish(kept, places, line, how, lineLook);
    if (got && write(got.change)) setPicked([got.id]);
    setWork(PICK);
  }
  function endCurve(points: CurvePoint[], closed: boolean) {
    addLine(curveThrough(points, closed));
    setWork(PICK);
  }
  const takeBack = () => {
    if (work.tool === "curve") return setWork({ tool: "curve", points: work.points.slice(0, -1) });
    if (work.tool !== "pen" || !work.line) return;
    const points = work.line.points.slice(0, -1);
    // a path carried on goes back to how it was, and no further
    setWork({ tool: "pen", line: points.length < (work.line.from?.had ?? 1) ? null : { ...work.line, points } });
  };

  // ---------- picking, moving, sizing, turning

  const pan = (e: Press) => {
    const from = { ...view, cx: e.clientX, cy: e.clientY };
    drag(e, (ev) => setView({ k: from.k, x: from.x + ev.clientX - from.cx, y: from.y + ev.clientY - from.cy }), () => {});
  };
  const stagePress = (e: Press<HTMLDivElement>) => {
    if (e.button === 1 || (e.button === 0 && e.altKey && tool === "pick" && !(e.target as Element).closest("[data-shape]"))) return pan(e);
    if (e.button !== 0) return;
    // what was being typed is done, and the keyboard is the editor's
    root.current?.focus({ preventScroll: true });
    if (space.current) return pan(e);
    if (work.tool === "pen") return penPress(e, desk, { line: work.line, picked: targets, all, setLine: (line) => setWork({ tool: "pen", line }), end: endPen });
    if (work.tool === "curve") return curvePress(e, desk, { points: work.points, setPoints: (points) => setWork({ tool: "curve", points }), end: endCurve });
    if (work.tool === "pencil") return pencilPress(e, desk, targets, trace, addLine);
    if (work.tool === "scissors") return scissorsPress(e, desk, targets, all, shapeId);
    const direct = work.tool === "direct";
    if (work.tool === "direct" && !viewer && pointsPress(e, desk, targets, work.at, (to) => setWork({ tool: "direct", at: to }))) return;
    if (work.tool !== "pick" && work.tool !== "direct") return make(e, work.tool);
    // by its line alone, a shape is pressed near its line
    const hit = (outlines && nearestLeg(all, at(e), REACH.leg / view.k)?.id) || (e.target as Element).closest<SVGElement>("[data-shape]")?.dataset.shape;
    const node = hit ? kept.find((n) => n.id === hit) : undefined;
    if (!node || node.locked) {
      // a drag from the paper picks what it goes round
      const held = work.tool === "direct" && e.shiftKey ? alive(targets, work.at) : [];
      if (direct && !e.shiftKey) setWork({ tool: "direct", at: [] });
      if (!direct && !e.shiftKey) (setPicked([]), setEntered(undefined));
      const from = at(e);
      let box: VectorBox | null = null;
      return drag(
        e,
        (ev) => {
          const to = at(ev);
          box = { x: Math.min(from[0], to[0]), y: Math.min(from[1], to[1]), w: Math.abs(to[0] - from[0]), h: Math.abs(to[1] - from[1]) };
          setBand(box);
        },
        () => {
          setBand(null);
          const b = box;
          if (direct) {
            // in the picked paths; with none of them there, in every path it goes round
            const mine = b ? boxed(targets, b, held) : held;
            const any = b && !mine.length ? boxed(targetsOf(kept, places), b, []) : [];
            if (any.length) setPicked([...new Set(any.map((p) => p.id))]);
            else if (!b && !e.shiftKey && !(work.tool === "direct" && work.at.length)) setPicked([]);
            return setWork({ tool: "direct", at: any.length ? any : mine });
          }
          if (b) setPicked(kept.filter((n) => !n.in && !n.locked && !n.hidden && inside(places.get(n.id)?.box, b)).map((n) => n.id));
        },
      );
    }
    const pick = pickOf(kept, node.id, entered, direct || e.ctrlKey || e.metaKey);
    if (e.shiftKey) return setPicked((was) => (was.includes(pick) ? was.filter((x) => x !== pick) : [...was, pick]));
    const moving = chosen.includes(pick) ? chosen : [pick];
    if (!chosen.includes(pick)) {
      setPicked([pick]);
      if (direct) setWork({ tool: "direct", at: [] });
    }
    if (!viewer) beginMove(e, moving);
  };
  const beginMove = (e: Press, ids: string[]) => {
    const from = at(e);
    const mine = vectorWithin(kept, ids);
    const box = unionOf(topmost(kept, ids).flatMap((n) => places.get(n.id)?.box ?? []));
    const others = [{ x: 0, y: 0, ...art }, ...kept.filter((n) => !mine.has(n.id) && !n.hidden && !(n.type === "frame" && kept.some((k) => mine.has(k.id) && k.in === n.id))).slice(0, 400).flatMap((n) => places.get(n.id)?.box ?? [])];
    gesture(e, (to, ev) => {
      let [dx, dy] = [to[0] - from[0], to[1] - from[1]];
      if (ev.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      const snap = box && !ev.ctrlKey && !ev.metaKey ? snapOf({ ...box, x: box.x + dx, y: box.y + dy }, others, SNAP / view.k) : null;
      return { put: moveBy(kept, ids, dx + (snap?.dx ?? 0), dy + (snap?.dy ?? 0)), lines: snap?.lines };
    });
  };

  const one = chosen.length === 1 ? nodes.find((n) => n.id === chosen[0]) : undefined;
  /** the box the handles stand on: a shape's own, turned with it; several shapes' together, upright */
  const frame = useMemo((): { m: VectorMatrix; box: VectorBox } | null => {
    if (one) return { m: places.get(one.id)!.m, box: ownBox(nodes, one) };
    const all = unionOf(chosen.map((id) => places.get(id)!.box));
    return all && { m: [1, 0, 0, 1, 0, 0], box: all };
  }, [one, chosen, nodes, places]);

  const beginSize = (e: Press, sx: number, sy: number) => {
    e.stopPropagation();
    if (!frame) return;
    const { m, box } = frame;
    const back = matrixBack(m);
    const ratio = one?.type === "image" || one?.type === "group" || chosen.length > 1;
    gesture(e, (to, ev) => {
      const p = through(back, to[0], to[1]);
      const least = 1 / view.k;
      let [w, h] = [sx ? Math.max(least, sx > 0 ? p[0] - box.x : box.x + box.w - p[0]) : box.w, sy ? Math.max(least, sy > 0 ? p[1] - box.y : box.y + box.h - p[1]) : box.h];
      // a corner of a picture or of several shapes keeps their shape, and Shift does the other thing
      if (sx && sy && ratio !== ev.shiftKey && box.w && box.h) {
        const k = Math.max(w / box.w, h / box.h);
        [w, h] = [box.w * k, box.h * k];
      }
      const next = { x: sx < 0 ? box.x + box.w - w : box.x, y: sy < 0 ? box.y + box.h - h : box.y, w, h };
      return { put: one ? resizeTo(kept, kept.find((n) => n.id === one.id) ?? one, next) : resizeAll(kept, chosen, box, next) };
    });
  };
  const beginTurn = (e: Press) => {
    e.stopPropagation();
    if (!frame) return;
    const { m, box } = frame;
    const mid = through(m, box.x + box.w / 2, box.y + box.h / 2);
    const from = at(e);
    const start = Math.atan2(from[1] - mid[1], from[0] - mid[0]);
    const stood = one ? Math.atan2(m[1], m[0]) : 0;
    gesture(e, (to, ev) => {
      let by = Math.atan2(to[1] - mid[1], to[0] - mid[0]) - start;
      if (ev.shiftKey) by = Math.round((stood + by) / (Math.PI / 12)) * (Math.PI / 12) - stood;
      return { put: turnBy(kept, chosen, by, mid) };
    });
  };

  const doublePress = (e: React.MouseEvent) => {
    if (work.tool === "pen") return work.line ? endPen(work.line) : undefined;
    if (work.tool === "curve") return curveDouble(e, desk, { points: work.points, setPoints: (points) => setWork({ tool: "curve", points }) });
    if (viewer || (tool !== "pick" && tool !== "direct")) return;
    if (tool === "direct" && pointsDouble(e, desk, targets, (to) => setWork({ tool: "direct", at: to }))) return;
    const hit = (e.target as Element).closest<SVGElement>("[data-shape]")?.dataset.shape;
    const n = kept.find((k) => k.id === hit);
    if (!n || n.locked) return;
    const pick = pickOf(kept, n.id, entered);
    if (kept.find((k) => k.id === pick)?.made) return openMade(pick, n);
    if (tool === "direct") return n.type === "text" ? (setWork(PICK), setTyping(n.id)) : undefined;
    if (pick !== n.id) {
      // into the group, on what was pressed
      setEntered(pick);
      return setPicked([pickOf(kept, n.id, pick)]);
    }
    if (n.type === "text") return setTyping(n.id);
    if (hasPoints(n)) openPoints(n);
  };
  /** what a plugin made is opened by its dials, on the one the pressed shape (or what holds it) belongs to */
  const openMade = (group: string, pressed?: VectorNode) => {
    let dial: string | undefined;
    for (let n = pressed; n && !dial && n.id !== group; n = kept.find((k) => k.id === n!.in)) dial = n.edits;
    setPicked([group]);
    setDial((d) => ({ dial: dial ?? "", n: (d?.n ?? 0) + 1 }));
  };
  const openPoints = (n: VectorNode) => {
    if (!targetOf(n, places.get(n.id)!.m)) return void toast(`This outline has more than ${POINTS_MAX} points: simplify it, ungroup it or draw over it to edit it`, "warn");
    setPicked([n.id]);
    setWork({ tool: "direct", at: [] });
  };

  const typed = typing ? nodes.find((n) => n.id === typing && n.text) : undefined;
  const { acts, run } = useActs({
    desk, targets, chosen, write,
    at: work.tool === "direct" ? work.at : null,
    quiet: viewer || !!typed || (tool !== "direct" && tool !== "pick"),
    onPoints: ({ at, ids }) => {
      if (ids) setPicked(ids);
      setWork((w) => (w.tool === "direct" ? { tool: "direct", at } : w));
    },
    onShapes: setPicked,
  });

  // ---------- keys

  const remove = () => {
    if (work.tool === "direct" && alive(targets, work.at).length) return run("remove");
    if (!chosen.length) return;
    write({ put: [], drop: [...vectorWithin(kept, chosen)] });
    setPicked([]);
  };
  const doGroup = () => {
    const id = shapeId();
    const c = group(kept, chosen, id);
    if (c && write(c)) setPicked([id]);
  };
  const doUngroup = () => {
    const c = ungroup(kept, chosen);
    if (c.put.length && write(c)) setPicked(c.ids);
  };
  const duplicate = () => {
    const c = copyOf(kept, chosen, shapeId, 12 / view.k);
    if (c.put.length && write(c)) setPicked(c.ids);
  };
  const act = useRef<(e: KeyboardEvent) => void>(() => {});
  act.current = (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    // a menu open over the editor has the keys (its backdrop goes as it closes; the menu itself fades)
    if (document.querySelector(".menu-backdrop")) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    // a button that has the keyboard is pressed by it
    const button = !!t?.closest?.('[role="toolbar"]') && (k === "enter" || k === " ");
    const drawing = (work.tool === "pen" && !!work.line) || (work.tool === "curve" && work.points.length > 0);
    const board = activeBoard();
    const did = (() => {
      if (mod && k === "0") return fit(), true;
      if (mod && (k === "=" || k === "+")) return zoom(1.25), true;
      if (mod && k === "-") return zoom(0.8), true;
      if (mod && k === "a") return setPicked(kept.filter((n) => n.in === entered && !n.locked && !n.hidden).map((n) => n.id)), true;
      if (button) return false;
      if (k === " ") return (space.current = true);
      if (mod && e.shiftKey && k === "y") return setOutlines((on) => !on), true;
      if (viewer) return false;
      if (drawing && ((mod && k === "z" && !e.shiftKey) || k === "backspace")) return takeBack(), true;
      if (drawing && k === "enter") return work.tool === "pen" ? endPen(work.line!) : work.tool === "curve" && endCurve(work.points, false), true;
      if (mod && (k === "j" || e.code === "KeyJ")) return run(e.altKey ? "average" : "join"), true;
      if (mod && k === "z") return void (e.shiftKey ? board?.redo() : board?.undo()), true;
      if (mod && k === "y") return board?.redo(), true;
      if (mod && k === "d") return duplicate(), true;
      if (mod && k === "g") return e.shiftKey ? doUngroup() : doGroup(), true;
      if (mod) return false;
      if (k === "delete" || k === "backspace") return remove(), true;
      if (k === "enter" && one) return one.made ? openMade(one.id) : one.type === "text" ? setTyping(one.id) : one.type === "group" ? setEntered(one.id) : hasPoints(one) && openPoints(one), true;
      if (k === "]" || k === "[") return write({ put: reorder(kept, chosen, k === "]" ? (e.shiftKey ? "front" : "forward") : e.shiftKey ? "back" : "backward") }), true;
      const step = e.shiftKey ? 10 : 1;
      const move = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[k];
      const mine = work.tool === "direct" ? alive(targets, work.at) : [];
      if (move && mine.length) return write(nudged(targets, mine, move[0]!, move[1]!)), true;
      if (move && chosen.length) return write({ put: moveBy(kept, chosen, move[0]!, move[1]!) }), true;
      const act = work.tool === "direct" && !e.altKey && pointActs.find((a) => a.key === k && a.enabled(targets, mine));
      if (act) return act.amount ? stage.current?.querySelector<HTMLElement>(`[data-vector-act="${act.id}"]`)?.click() : run(act.id), true;
      const to = TOOLS.find((x) => x.key.toLowerCase() === (e.shiftKey ? "shift+" : "") + k);
      if (to && !e.altKey) return choose(to.id), true;
      return false;
    })();
    // the grid under it has the same keys: nothing pressed here reaches it
    if (did) e.preventDefault();
    if (k !== "escape" && k !== "tab") e.stopImmediatePropagation();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => act.current(e);
    const up = (e: KeyboardEvent | FocusEvent) => (!("key" in e) || e.key === " ") && (space.current = false);
    addEventListener("keydown", on, true);
    addEventListener("keyup", up, true);
    addEventListener("blur", up);
    return () => {
      removeEventListener("keydown", on, true);
      removeEventListener("keyup", up, true);
      removeEventListener("blur", up);
    };
  }, []);
  // the app's own keys (V talks, P presents, Ctrl+J opens a session) stand down while the caret is in the editor
  // (`data-holds-keys`, lib/keysHeld.ts): it comes back here when the button or the menu that had it goes
  useEffect(() => {
    const home = () => document.activeElement === document.body && root.current?.focus({ preventScroll: true });
    home();
    const left = () => setTimeout(home);
    addEventListener("focusout", left);
    return () => removeEventListener("focusout", left);
  });
  const choose = (t: Tool) => {
    if (t === "image") return picker.current?.click();
    if (work.tool === "pen" && work.line) endPen(work.line);
    if (work.tool === "curve" && work.points.length) endCurve(work.points, false);
    setWork(startOf(t));
  };

  const setArt = (a: typeof art) => void updatePanel(card.id, { art: a });
  const editor: Editor = { card, nodes: kept, art, picked: chosen, viewer, write, preview: setDraft, pick: setPicked, setArt };
  const menu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const hit = (e.target as Element).closest<SVGElement>("[data-shape]")?.dataset.shape;
    const node = hit ? kept.find((n) => n.id === hit) : undefined;
    const id = node && !node.locked ? pickOf(kept, node.id, entered) : undefined;
    const ids = id && !chosen.includes(id) ? [id] : id || !node ? chosen : [];
    if (id && !chosen.includes(id)) setPicked([id]);
    const where = at(e);
    openContextMenu(e.clientX, e.clientY, editorMenu({
      editor: { ...editor, picked: ids }, run: (c) => write(c),
      copy: (cut) => { const h = handedOf(kept, ids); if (h) { copyShapes(h); if (cut) (write({ put: [], drop: [...vectorWithin(kept, ids)] }), setPicked([])); } },
      paste: () => void bringIn(fromClipboard(), where), dials: (g) => openMade(g), group: doGroup, ungroup: doUngroup, duplicate, remove,
      undo: () => void activeBoard()?.undo(), redo: () => void activeBoard()?.redo(),
    }), { kind: ids.length > 1 ? `${ids.length} shapes` : ids.length ? "Shape" : "Sheet", el: null });
  };
  /** a press on the drawing where it stands: the topmost thing there, whole */
  const pressOn = (p: Point, more: boolean): string | null => {
    const hit = [...kept].reverse().find((n) => !n.in && !n.locked && !n.hidden && !isSheet(n, art) && inside({ x: p[0], y: p[1], w: 0, h: 0 }, places.get(n.id)?.box ?? { x: 0, y: 0, w: -1, h: -1 }));
    if (!hit) return setPicked([]), null;
    setPicked((was) => (more ? [...new Set([...was, hit.id])] : [hit.id]));
    return hit.id;
  };

  const { screen } = desk;
  const path = (pts: readonly Point[], shut = true) => `M${pts.map((p) => screen(p).map((v) => v.toFixed(1)).join(" ")).join("L")}${shut ? "Z" : ""}`;

  return (
    <div ref={root} className="vector-editor" tabIndex={-1} data-holds-keys role="dialog" aria-modal="true" aria-label={`${card.name}, drawing`} data-vector-editor>
      <header className="vector-bar">
        <BackToGrid ref={back} onClick={() => openDrawing(null)} />
        <input className="vector-name" aria-label="The drawing's name" key={card.name} defaultValue={card.name} readOnly={viewer} onBlur={(e) => e.target.value.trim() && e.target.value !== card.name && updatePanel(card.id, { name: e.target.value.trim() })} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        {!viewer && (
          <ToolBar now={tool} onChoose={choose} />
        )}
        <div className="vector-view">
          {art.on && (
            <div className="vector-seg vector-flat" role="radiogroup" aria-label="How the drawing is seen">
              <button type="button" role="radio" aria-checked={!!thing} onClick={() => setFlat(false)}>Standing</button>
              <button type="button" role="radio" aria-checked={!thing} onClick={() => setFlat(true)}>Flat</button>
            </div>
          )}
          <button type="button" className="top-btn" aria-label="Zoom out" data-tip={`Zoom out  ${keys("mod+-")}`} onClick={() => zoom(0.8)}>−</button>
          <button type="button" className="vector-zoom" data-tip={`Fit  ${keys("mod+0")}`} onClick={fit}>{Math.round(view.k * 100)}%</button>
          <button type="button" className="top-btn" aria-label="Zoom in" data-tip={`Zoom in  ${keys("mod+=")}`} onClick={() => zoom(1.25)}>+</button>
          <button type="button" className="f-pill" onClick={() => void saveSvg(card.name, kept, art)}>Save as SVG</button>
        </div>
      </header>

      <Layers nodes={kept} picked={chosen} viewer={viewer} onPick={(row, more) => { const id = pickOf(kept, row, undefined, true); setPicked((was) => (more ? (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]) : [id])); setEntered(kept.find((n) => n.id === id)?.in); setWork((w) => (w.tool === "direct" ? { tool: "direct", at: [] } : w)); }} onPut={(n) => write({ put: [n] })} />

      <div ref={stage} className="vector-stage" data-tool={tool} data-outlines={outlines || undefined} data-vector-stage onPointerDown={stagePress} onDoubleClick={doublePress} onContextMenu={menu}
        onDragOver={viewer ? undefined : (e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
        onDrop={viewer ? undefined : (e) => { const f = e.dataTransfer.files[0]; if (!f) return; e.preventDefault(); e.stopPropagation(); void bringIn(handedFromFile(f), at(e)); }}>
        <div className="vector-sheet" style={{ left: view.x, top: view.y, width: art.w * view.k, height: art.h * view.k }}>
          <VectorFace nodes={seen} art={art} hide={typed?.id} />
        </div>
        <svg className="vector-over" aria-hidden>
          {draft?.lines?.map((l, i) => (l.x !== undefined ? <line key={i} className="is-guide" x1={l.x * view.k + view.x} x2={l.x * view.k + view.x} y1="0" y2="100%" /> : <line key={i} className="is-guide" y1={l.y! * view.k + view.y} y2={l.y! * view.k + view.y} x1="0" x2="100%" />))}
          {chosen.length > 1 && tool === "pick" && chosen.map((id) => <path key={id} className="is-pick is-faint" d={path(cornersIn(places.get(id)!.m, ownBox(nodes, nodes.find((n) => n.id === id)!)))} />)}
          {frame && tool === "pick" && !typed && <Handles m={frame.m} box={frame.box} screen={screen} path={path} bare={viewer || !!nodes.find((n) => n.id === chosen[0])?.locked} onSize={beginSize} onTurn={beginTurn} />}
          {/* a picked thing without points of its own still shows that it is picked */}
          {tool === "direct" && chosen.filter((id) => !targets.some((t) => t.id === id)).map((id) => <path key={id} className="is-pick" d={path(cornersIn(places.get(id)!.m, ownBox(nodes, nodes.find((n) => n.id === id)!)))} />)}
          {work.tool === "direct" && !viewer && <PointsOver desk={desk} targets={targets} at={work.at} />}
          {work.tool === "pen" && <PenOver desk={desk} line={work.line} picked={targets} all={all} />}
          {work.tool === "curve" && <CurveOver desk={desk} points={work.points} />}
          {work.tool === "pencil" && <PencilOver desk={desk} picked={targets} trace={trace} />}
          {work.tool === "scissors" && <ScissorsOver desk={desk} picked={targets} all={all} />}
          {band && <path className="is-band" d={path([[band.x, band.y], [band.x + band.w, band.y], [band.x + band.w, band.y + band.h], [band.x, band.y + band.h]])} />}
        </svg>
        {typed && <TypeIn n={typed} m={places.get(typed.id)!.m} view={view} onDone={(chars) => {
          setTyping(null);
          if (!chars.trim()) return write({ put: [], drop: [typed.id] }), setPicked([]);
          const text = retype(typed.text!, chars);
          if (text !== typed.text) write({ put: [{ ...typed, text, ...sizeOfText(text, typed.w) }] });
        }} />}
        {acts.length > 0 && <ActBar label={tool === "direct" ? "Points" : "Shapes"} groups={acts} onRun={run} />}
        {!kept.length && <p className="vector-empty">Press a tool, then the sheet, to draw.</p>}
        {thing && (
          <div className="vector-stand-over" onPointerDown={(e) => { e.stopPropagation(); root.current?.focus({ preventScroll: true }); }} onDoubleClick={(e) => e.stopPropagation()}>
            <StandView plugin={thing} art={art} nodes={nodes} viewer={viewer} onPress={pressOn} hold={setStand} onTrouble={(why) => toast(why, "warn")}
              onMove={(ids, dx, dy, done) => { const put = moveBy(kept, ids, dx, dy); if (done) (write({ put }), setDraft(null)); else setDraft({ put }); }}
              onFile={(f, p) => void bringIn(handedFromFile(f), p)} />
          </div>
        )}
      </div>

      <Side ed={editor} stand={stand} open={dial}><Inspector nodes={nodes} picked={chosen} places={places} art={art} viewer={viewer} write={write} onArt={setArt}
        turn={(deg) => { const f = frame; if (f && one) write({ put: turnBy(kept, [one.id], ((deg - angleOf(one)) * Math.PI) / 180, through(f.m, f.box.x + f.box.w / 2, f.box.y + f.box.h / 2)) }); }}
        size={(to) => one && write({ put: resizeTo(kept, one, { ...ownBox(kept, one), ...to }) })}
        move={(dx, dy) => write({ put: moveBy(kept, chosen, dx, dy) })}
        align={(side) => write({ put: alignTo(kept, chosen, side, art) })} order={(to) => write({ put: reorder(kept, chosen, to) })} onGroup={doGroup} onUngroup={doUngroup} onRemove={remove} /></Side>
      <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden onChange={(e) => { void addPicture(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}

const inside = (b: VectorBox | undefined, r: VectorBox) => !!b && b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h;
function Handles({ m, box, screen, path, bare, onSize, onTurn }: { m: VectorMatrix; box: VectorBox; screen(p: Point): Point; path(p: readonly Point[]): string; bare: boolean; onSize(e: Press, sx: number, sy: number): void; onTurn(e: Press): void }) {
  const place = (sx: number, sy: number) => screen(through(m, box.x + (box.w * (sx + 1)) / 2, box.y + (box.h * (sy + 1)) / 2));
  const [mid, up] = [place(0, 0), place(0, -1)];
  const long = Math.hypot(up[0] - mid[0], up[1] - mid[1]);
  const dir: Point = long > 0.5 ? [(up[0] - mid[0]) / long, (up[1] - mid[1]) / long] : [0, -1];
  const knob: Point = [up[0] + dir[0] * 22, up[1] + dir[1] * 22];
  return (
    <>
      <path className="is-pick" d={path(cornersIn(m, box))} />
      {!bare && (
        <>
          <line className="is-pick" x1={up[0]} y1={up[1]} x2={knob[0]} y2={knob[1]} />
          <circle className="vector-knob is-turn" cx={knob[0]} cy={knob[1]} r="5" data-vector-turn onPointerDown={onTurn} />
          {HANDLES.filter(([sx, sy]) => (box.w > 0 || !sx) && (box.h > 0 || !sy)).map(([sx, sy]) => {
            const [x, y] = place(sx, sy);
            // the pointer says which way the edge goes, as it stands on the screen
            const turn = (Math.round(((Math.atan2(y - mid[1], x - mid[0]) * 180) / Math.PI + 360) / 45) % 4) as 0 | 1 | 2 | 3;
            return <rect key={`${sx}${sy}`} className="vector-knob" cursor={["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][turn]} x={x - 4} y={y - 4} width="8" height="8" rx="1.5" data-vector-handle={`${sx},${sy}`} onPointerDown={(e) => onSize(e, sx, sy)} />;
          })}
        </>
      )}
    </>
  );
}

/** the words, typed where they stand */
function TypeIn({ n, m, view, onDone }: { n: VectorNode; m: VectorMatrix; view: View; onDone(chars: string): void }) {
  const t = n.text!;
  const ref = useRef<HTMLTextAreaElement>(null);
  const [chars, setChars] = useState(t.chars);
  const size = useMemo(() => sizeOfText({ ...t, chars, breaks: undefined, runs: undefined }, n.w), [t, chars, n.w]);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const all = matrixTimes([view.k, 0, 0, view.k, view.x, view.y], m);
  const ink = n.fills?.find((p) => p.kind === "solid");
  return (
    <textarea
      ref={ref}
      className="vector-typing"
      aria-label="Words"
      data-vector-typing
      value={chars}
      wrap={t.wrap ? "soft" : "off"}
      spellCheck
      onChange={(e) => setChars(e.target.value)}
      onBlur={() => onDone(chars)}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      style={{ transform: `matrix(${all.join(",")})`, width: Math.max(n.w, size.w) + t.size, height: Math.max(n.h, size.h), fontFamily: faceOf(t.font), fontSize: t.size, fontWeight: t.weight, fontStyle: t.italic ? "italic" : undefined, lineHeight: `${lineOf(t)}px`, letterSpacing: t.letter, textAlign: t.align, color: ink?.kind === "solid" ? ink.color : VECTOR_INK }}
    />
  );
}

const TYPE_GLYPH: Record<VectorNode["type"], string> = { frame: "⌗", group: "❏", rect: "▭", ellipse: "◯", path: "✎", text: "T", image: "▨" };
export const nameOf = (n: VectorNode) => n.name || (n.text ? n.text.chars.trim().split("\n")[0]!.slice(0, 60) : "") || n.type[0]!.toUpperCase() + n.type.slice(1);
/** the most rows shown at once under one parent */
const ROWS_STEP = 200;

const Layers = memo(function Layers({ nodes, picked, viewer, onPick, onPut }: { nodes: VectorNode[]; picked: string[]; viewer: boolean; onPick(id: string, more: boolean): void; onPut(n: VectorNode): void }) {
  const tree = useMemo(() => vectorTree(nodes), [nodes]);
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const [shown, setShown] = useState<Record<string, number>>({});
  // what is picked on the sheet is shown in the list
  const holds = useMemo(() => {
    const by = new Map(nodes.map((n) => [n.id, n]));
    const out = new Set(opened);
    for (const id of picked) for (let up = by.get(id)?.in, k = 0; up && k < 60; up = by.get(up)?.in, k++) out.add(up);
    return out;
  }, [nodes, picked, opened]);
  const rows = (list: VectorBranch[], deep: number, under: string): ReactNode => {
    const most = shown[under] ?? ROWS_STEP;
    const front = [...list].reverse();
    return (
      <>
        {front.slice(0, most).map(({ node: n, kids }) => (
          <li key={n.id} role="none">
            <div className="vector-row" role="treeitem" aria-selected={picked.includes(n.id)} aria-expanded={kids.length ? holds.has(n.id) : undefined} data-hidden={n.hidden || undefined} aria-level={deep + 1} data-vector-layer={n.id}>
              {Array.from({ length: Math.min(8, deep) }, (_, i) => <i key={i} className="vector-in" />)}
              <button type="button" className="vector-fold" tabIndex={-1} aria-label={holds.has(n.id) ? "Fold" : "Open"} disabled={!kids.length} onClick={() => setOpened((was) => { const next = new Set(was); if (!next.delete(n.id)) next.add(n.id); return next; })}>
                {kids.length ? (holds.has(n.id) ? "▾" : "▸") : ""}
              </button>
              <button type="button" className="vector-row-name" onClick={(e) => onPick(n.id, e.shiftKey || e.ctrlKey || e.metaKey)}>
                <span aria-hidden>{TYPE_GLYPH[n.type]}</span> {nameOf(n)}
              </button>
              {!viewer && (
                <>
                  <button type="button" className="vector-eye" aria-pressed={!!n.locked} aria-label={n.locked ? "Unlock" : "Lock"} data-tip={n.locked ? "Unlock" : "Lock"} onClick={() => onPut({ ...n, locked: !n.locked })}>
                    <Glyph d={n.locked ? "M4.5 7.5h7v5h-7zM6 7.5V5.5a2 2 0 0 1 4 0v2" : "M4.5 7.5h7v5h-7zM6 7.5V5a2 2 0 0 1 3.8-.8"} />
                  </button>
                  <button type="button" className="vector-eye" aria-pressed={!!n.hidden} aria-label={n.hidden ? "Show" : "Hide"} data-tip={n.hidden ? "Show" : "Hide"} onClick={() => onPut({ ...n, hidden: !n.hidden })}>
                    <Glyph d={n.hidden ? "M2.5 8S4.5 4.5 8 4.5 13.5 8 13.5 8 11.5 11.5 8 11.5 2.5 8 2.5 8zM3 13 13 3" : "M2.5 8S4.5 4.5 8 4.5 13.5 8 13.5 8 11.5 11.5 8 11.5 2.5 8 2.5 8zM8 6.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z"} />
                  </button>
                </>
              )}
            </div>
            {kids.length > 0 && holds.has(n.id) && <ul role="group">{rows(kids, deep + 1, n.id)}</ul>}
          </li>
        ))}
        {front.length > most && (
          <li role="none">
            <button type="button" className="vector-more" onClick={() => setShown((s) => ({ ...s, [under]: most + ROWS_STEP }))}>{front.length - most} more</button>
          </li>
        )}
      </>
    );
  };
  return (
    <nav className="vector-layers" aria-label="Layers">
      <h2>Layers</h2>
      <ul role="tree" aria-multiselectable>{rows(tree, 0, "")}</ul>
    </nav>
  );
}, (a, b) => a.nodes === b.nodes && a.picked === b.picked && a.viewer === b.viewer);
