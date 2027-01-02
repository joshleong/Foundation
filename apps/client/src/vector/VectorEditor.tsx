/**
 * A drawing, open (protocol vectors.ts): its layers, the sheet, and what the picked shapes are made of. It fills the
 * window over the grid, whose camera never moves (as a picture full does, components/ImageView.tsx).
 *
 * A gesture is drawn from a draft and written once, on release, as one step for ⌘Z; the shapes themselves are the
 * board's, so someone else's edit shows while this is open. What an edit does to the shapes is edit.ts.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as Press } from "react";
import {
  matrixBack, matrixTimes, paintSizeFor, strokesOf, through, vectorArtFrom, vectorPlaces, vectorWithin, withOutline,
  VECTOR_NODES_MAX, type VectorArt, type VectorBox, type VectorLoop, type VectorMatrix, type VectorNode,
} from "@foundation/protocol";
import { BackToGrid } from "../components/BackToGrid";
import { closeContextMenu, contextMenuOpen, openContextMenu } from "../components/ContextMenu";
import { uploadFile } from "../lib/api";
import { IS_MAC, keys } from "../lib/keys";
import { useWayBack } from "../lib/wayBack";
import { useStoreSlice } from "../state/slices";
import { updatePanel, type PanelMeta } from "../state/store";
import { toast, useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { AreaOver, areaPress, type Area, type AreaBy, type Found, type Ring } from "./ai/area";
import { asHanded, copyShapes, handedFromFile, pasted, SHAPES_TYPE, fromClipboard } from "./clip";
import { DEFAULT_LOOK, openDrawing, shapeId, takeHand, useOpenDrawing } from "./drawings";
import { copyOf, cornersIn, group, moveBy, ownBox, pickOf, placeIn, reachable, reorder, resizeAll, resizeTo, snapOf, topmost, turnBy, ungroup, unionOf, type Change } from "./edit";
import { Icon } from "./icons";
import { Inspector } from "./Inspector";
import { Layers } from "./Layers";
import { handedOf, isSheet, putIn } from "./made";
import { editorMenu } from "./menu";
import type { Editor } from "./PluginPanel";
import { useShelf } from "./plugins";
import { Side } from "./Side";
import { StandView, type StandHandle } from "./stand/StandView";
import { saveSvg } from "./svgOut";
import { useDrawing } from "./useDrawing";
import { BrushPanel } from "./paint/BrushPanel";
import { paintAt } from "./paint/layer";
import { asPaint, isPaint, PaintOver, usePainter } from "./paint/painter";
import { brushSet, setBrush, widthOf, withWidth } from "./paint/settings";
import { curveThrough, type CurvePoint } from "./path";
import { CurveOver, curveDouble, curvePress, PenOver, penPress } from "./pen";
import { PencilOver, pencilPress, ScissorsOver, scissorsPress } from "./penFree";
import { finish, type PenLine } from "./penLine";
import { alive, hasPoints, nearestLeg, pointActs, POINTS_MAX, REACH, targetOf, targetsOf, type PointAt } from "./points";
import { boxed, nudged, pointsDouble, PointsOver, pointsPress } from "./pointsOver";
import { indexAt, layText, lineOf, refit, textOf, wordAt } from "./text";
import { TOOLS, type Tool } from "./tools";
import { useActs } from "./toolsActs";
import { ActBar, ToolBar } from "./toolsBar";
import type { Desk, Draft, View } from "./toolsDesk";
import { TypeIn, TypeMarks, type Typing } from "./Typing";
import { LivePaint, VectorFace } from "./VectorFace";
import "./vector.css";
import "./pen.css";
import "./paint/paint.css";

/** what the pointer is doing: the tool, and what that tool alone keeps */
type Work =
  | { tool: "pick" | "pencil" | "scissors" | "rect" | "ellipse" | "frame" | "line" | "text" | "brush" | "rubber" | "area" }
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
  const paper = useMemo(() => vectorArtFrom(card.art), [card.art]);
  /** the sheet's size while it is being pulled */
  const [sized, setSized] = useState<VectorArt | null>(null);
  const art = sized ?? paper;
  const kept = useDrawing(card.id);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [work, setWork] = useState<Work>(PICK);
  const { tool } = work;
  const [picked, setPicked] = useState<string[]>([]);
  const [entered, setEntered] = useState<string | undefined>();
  const [typing, setTyping] = useState<Typing | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [live, setLive] = useState(false);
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
  /** the part of the drawing that is meant, the things found in it, and the line being drawn round one (ai/area.tsx) */
  const [area, setArea] = useState<Area>([]);
  const [ring, setRing] = useState<Ring | null>(null);
  const [areaBy, setAreaBy] = useState<AreaBy>("hand");
  const [found, setFound] = useState<Found[]>([]);
  const [overFound, setOverFound] = useState<string | null>(null);
  const thing = art.on && !flat ? shelf.all.find((p) => p.id === art.on!.by) : undefined;
  const onThing = art.on?.by;
  useEffect(() => setFlat(false), [onThing]);

  // the shape being typed in, its box round the words as they are now
  const typed = useMemo(() => {
    const n = typing && (typing.made ?? kept.find((k) => k.id === typing.id && k.text));
    return n ? (typing.text === typing.was ? n : refit(n, typing.text)) : undefined;
  }, [typing, kept]);
  // as they stand, and as they are shown while something is pulled
  const base = useMemo(() => over(kept, typed ? [typed] : []), [kept, typed]);
  const nodes = useMemo(() => over(base, draft?.put ?? [], draft?.drop), [base, draft]);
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

  // ---------- typing

  const startTyping = (n: VectorNode, a: number, b: number, made?: VectorNode) => {
    setWork(PICK);
    const text = textOf(n);
    setTyping({ id: n.id, made, was: text, text, a, b });
  };
  /** the words written once, as one step; a text left empty goes */
  const endTyping = () => {
    if (!typing) return;
    setTyping(null);
    if (!typed) return;
    if (!typing.text.chars.trim()) {
      setPicked([]);
      if (!typing.made) write({ put: [], drop: [typing.id] });
    } else if (typing.made || typing.text !== typing.was) write({ put: [typed] });
  };
  const leaving = useRef(endTyping);
  leaving.current = endTyping;
  const board = useRef(activeBoard());
  useEffect(() => () => void (activeBoard() === board.current && leaving.current()), []);

  /** shapes changed from the panel: shown as they are pulled (`live`), then written. The words being typed keep theirs until the typing ends */
  const put = (list: VectorNode[], live = false) => {
    if (live) return setDraft({ put: list });
    setDraft(null);
    const n = list.find((k) => k.id === typing?.id);
    if (!typing || !typed || !n?.text) return void write({ put: list });
    if (typing.made) return setTyping({ ...typing, made: n, text: n.text, was: n.text });
    const words = (Object.keys({ ...typed, ...n }) as Array<keyof VectorNode>).every((k) => ["text", "x", "y", "w", "h"].includes(k) || typed[k] === n[k]) && n.text !== typing.text;
    if (words) return setTyping({ ...typing, text: n.text });
    if (write({ put: list })) setTyping({ ...typing, text: n.text, was: n.text });
  };
  /** a press on the words being typed: the character under it */
  const letterAt = (e: { clientX: number; clientY: number }): number => {
    const t = typing!.text;
    const [x, y] = through(matrixBack(places.get(typed!.id)!.m), ...at(e));
    return indexAt(t, layText(t, typed!.w, typed!.h), x, y, typed!.w);
  };
  const wordsPress = (e: Press) => {
    const still = e.shiftKey ? (typing!.back ? typing!.b : typing!.a) : letterAt(e);
    const reach = (ev: { clientX: number; clientY: number }) => {
      const i = letterAt(ev);
      setTyping((t) => t && { ...t, a: Math.min(still, i), b: Math.max(still, i), back: i < still, next: undefined });
    };
    reach(e);
    drag(e, reach, () => input.current?.focus({ preventScroll: true }));
  };

  // Esc steps out one thing at a time, then leaves
  useWayBack(() => {
    // a menu open over the editor goes first
    if (contextMenuOpen()) return closeContextMenu();
    if (typing) return endTyping();
    if (work.tool === "pen" && work.line) return endPen(work.line);
    if (work.tool === "curve" && work.points.length) return endCurve(work.points, false);
    if (work.tool === "direct" && work.at.length) return setWork({ tool: "direct", at: [] });
    if (tool === "area" && area.length) return setArea([]);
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
    const k = Math.min((el.clientWidth - 96) / paper.w, (el.clientHeight - 96) / paper.h, 8);
    setView({ k, x: (el.clientWidth - paper.w * k) / 2, y: (el.clientHeight - paper.h * k) / 2 });
  }, [paper.w, paper.h]);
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
  /** a gesture on shapes: `make` says what they become; written once, on release (unless `keep` has another use for them) */
  const gesture = (e: Press, make: (to: Point, e: PointerEvent) => Draft | null, after?: (moved: boolean) => void, keep: (put: VectorNode[]) => void = (put) => write({ put })) => {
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
        if (last && done) keep(last.put);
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
    const size = Math.max(4, Math.round(art.h / 16));
    const place = (to: Point, ev?: { shiftKey: boolean }): VectorNode => {
      let [dx, dy] = [to[0] - from[0], to[1] - from[1]];
      if (type === "line") {
        if (ev?.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
        return withOutline({ id, type: "path", name: "Line", at: top(), x: from[0], y: from[1], w: 0, h: 0, d: "", stroke: DEFAULT_LOOK.line }, [{ closed: false, points: [{ x: 0, y: 0 }, { x: dx, y: dy }] }]);
      }
      if (ev?.shiftKey) [dx, dy] = [Math.sign(dx || 1) * Math.max(Math.abs(dx), Math.abs(dy)), Math.sign(dy || 1) * Math.max(Math.abs(dx), Math.abs(dy))];
      const box = { x: Math.min(from[0], from[0] + dx), y: Math.min(from[1], from[1] + dy), w: Math.abs(dx), h: Math.abs(dy) };
      if (type === "text") return { id, type, at: top(), ...box, fills: DEFAULT_LOOK.ink, text: { chars: "", size, wrap: true, fixed: true } };
      return { id, type, name: type === "rect" ? "Rectangle" : type === "ellipse" ? "Ellipse" : "Frame", at: top(), ...box, fills: type === "frame" ? undefined : DEFAULT_LOOK.fills, ...(type === "frame" ? { clip: true } : {}) };
    };
    let made: VectorNode | undefined;
    gesture(
      e,
      (to, ev) => ({ put: [(made = place(to, ev))] }),
      () => {
        if (!made && type === "line") return;
        setPicked([id]);
        setWork(PICK);
        if (type === "text") {
          // words go on the board once there are some. A drag holds them to its box; a press starts a line that grows, its middle where the press was
          const n = made ?? { ...place(from), y: from[1] - size * 0.6, w: 8, h: lineOf({ chars: "", size }), text: { chars: "", size } };
          startTyping(n, 0, 0, n);
        } else if (!made) {
          // a press without a drag: a shape of an ordinary size
          const side = Math.min(art.w, art.h) / 5;
          write({ put: [place([from[0] + side, from[1] + side])] });
        }
      },
      type === "text" ? () => {} : undefined,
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
  const desk: Desk = { nodes: kept, live: () => activeBoard()?.vectorNodes(card.id) ?? kept, places, view, sheet, stage, space, at, screen: (p) => [p[0] * view.k + view.x, p[1] * view.k + view.y], drag, gesture, write, pick: setPicked };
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

  // ---------- paint

  const painter = usePainter({ desk, card: card.id, chosen, art, viewer, tool, top });
  const [brushes, setBrushes] = useState(0);
  useEffect(() => {
    if (painter.on) setBrushes((n) => n + 1);
  }, [painter.on]);
  const newPaint = () => {
    endTyping();
    const id = shapeId();
    if (!write({ put: [{ id, type: "paint", name: `Paint ${kept.filter((n) => n.type === "paint").length + 1}`, at: top(), x: 0, y: 0, w: art.w, h: art.h, paint: paintSizeFor(art.w, art.h) }] })) return;
    setPicked([id]);
    setWork({ tool: "brush" });
  };
  /** a picture or a layer of paint taken up with the brush: a picture becomes paint, as it looks */
  const paintOn = async (n: VectorNode) => {
    try {
      if (!isPaint(n) && !write({ put: [await asPaint(n)] })) return;
      setPicked([n.id]);
      setWork({ tool: "brush" });
    } catch (e) {
      toast((e as Error).message, "bad");
    }
  };
  // opened with the brush in hand ("Paint on it" on a picture's card): on a layer of its own over the picture
  const handed = useRef(false);
  useEffect(() => {
    if (handed.current || !kept.length) return;
    handed.current = true;
    if (takeHand() === "brush" && !viewer) setWork({ tool: "brush" });
  }, [kept.length, viewer]);

  // ---------- picking, moving, sizing, turning

  /** the shape under a press: by its line alone when that is all that shows, and a layer of paint where it has paint */
  const hitAt = (e: { clientX: number; clientY: number; target: EventTarget | null }): string | undefined => {
    const p = at(e);
    const shape = (outlines && nearestLeg(all, p, REACH.leg / view.k)?.id) || (e.target as Element).closest<SVGElement>("[data-shape]")?.dataset.shape;
    if (!kept.some(isPaint)) return shape;
    const order = reachable(kept);
    for (let i = order.length - 1; i >= 0 && order[i]!.id !== shape; i--) {
      const n = order[i]!;
      if (!isPaint(n)) continue;
      const [x, y] = through(matrixBack(places.get(n.id)!.m), ...p);
      if (paintAt(n, strokesOf(kept, n.id), x / n.w, y / n.h)) return n.id;
    }
    return shape;
  };

  const pan = (e: Press) => {
    const from = { ...view, cx: e.clientX, cy: e.clientY };
    drag(e, (ev) => setView({ k: from.k, x: from.x + ev.clientX - from.cx, y: from.y + ev.clientY - from.cy }), () => {});
  };
  const stagePress = (e: Press<HTMLDivElement>) => {
    if (e.button === 1 || (e.button === 0 && e.altKey && tool === "pick" && !(e.target as Element).closest("[data-shape]"))) return pan(e);
    // on a Mac, Ctrl and a press is a right press
    if (e.button !== 0 || (IS_MAC && e.ctrlKey)) return;
    if (typing && !space.current && (e.target as Element).closest("[data-vector-words]")) return wordsPress(e);
    // what was being typed is done, and the keyboard is the editor's
    endTyping();
    root.current?.focus({ preventScroll: true });
    if (space.current) return pan(e);
    if (work.tool === "pen") return penPress(e, desk, { line: work.line, picked: targets, all, setLine: (line) => setWork({ tool: "pen", line }), end: endPen });
    if (work.tool === "curve") return curvePress(e, desk, { points: work.points, setPoints: (points) => setWork({ tool: "curve", points }), end: endCurve });
    if (work.tool === "pencil") return pencilPress(e, desk, targets, trace, addLine);
    if (work.tool === "scissors") return scissorsPress(e, desk, targets, all, shapeId);
    if (painter.on) return painter.press(e);
    if (work.tool === "area") return areaPress(e, desk, { by: areaBy, area, found, set: setArea, draft: setRing });
    const direct = work.tool === "direct";
    if (work.tool === "direct" && !viewer && pointsPress(e, desk, targets, work.at, (to) => setWork({ tool: "direct", at: to }))) return;
    if (work.tool !== "pick" && work.tool !== "direct") return work.tool === "brush" || work.tool === "rubber" ? undefined : make(e, work.tool);
    const hit = hitAt(e);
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
    const ratio = one?.type === "image" || one?.type === "paint" || one?.type === "group" || chosen.length > 1;
    // the edge goes as far as the hand does, wherever on its handle it was taken
    const taken = through(back, ...at(e));
    const off: Point = [box.x + (box.w * (sx + 1)) / 2 - taken[0], box.y + (box.h * (sy + 1)) / 2 - taken[1]];
    gesture(e, (to, ev) => {
      const q = through(back, to[0], to[1]);
      const p: Point = [q[0] + off[0], q[1] + off[1]];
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
    if (typing && (e.target as Element).closest("[data-vector-words]")) {
      const [a, b] = wordAt(typing.text.chars, letterAt(e));
      return setTyping({ ...typing, a, b, back: undefined });
    }
    if (work.tool === "pen") return work.line ? endPen(work.line) : undefined;
    if (work.tool === "curve") return curveDouble(e, desk, { points: work.points, setPoints: (points) => setWork({ tool: "curve", points }) });
    if (viewer || (tool !== "pick" && tool !== "direct")) return;
    if (tool === "direct" && pointsDouble(e, desk, targets, (to) => setWork({ tool: "direct", at: to }))) return;
    const hit = hitAt(e);
    const n = kept.find((k) => k.id === hit);
    if (!n || n.locked) return;
    if (isPaint(n) && tool === "pick") return void paintOn(n);
    const pick = pickOf(kept, n.id, entered);
    if (kept.find((k) => k.id === pick)?.made) return openMade(pick, n);
    if (tool === "direct" && n.type !== "text") return;
    if (tool !== "direct" && pick !== n.id) {
      // into the group, on what was pressed
      setEntered(pick);
      return setPicked([pickOf(kept, n.id, pick)]);
    }
    if (n.type === "text") {
      // the caret goes where the press was
      const i = indexAt(n.text!, layText(n.text!, n.w, n.h), ...through(matrixBack(places.get(n.id)!.m), ...at(e)), n.w);
      setPicked([n.id]);
      return startTyping(n, i, i);
    }
    if (hasPoints(n)) openPoints(n);
  };
  /** a third press picks the paragraph */
  const triplePress = (e: React.MouseEvent) => {
    if (e.detail !== 3 || !typing || !(e.target as Element).closest("[data-vector-words]")) return;
    const i = letterAt(e);
    const { chars } = typing.text;
    const end = chars.indexOf("\n", i);
    setTyping({ ...typing, a: i ? chars.lastIndexOf("\n", i - 1) + 1 : 0, b: end < 0 ? chars.length : end, back: undefined });
  };
  /** what is inside a shape: the dials it was made with, a text's words, a group's shapes, an outline's points */
  const openShape = (n: VectorNode) => {
    if (n.made) openMade(n.id);
    else if (n.type === "text") startTyping(n, 0, n.text!.chars.length);
    else if (n.type === "group") setEntered(n.id);
    else if (hasPoints(n)) openPoints(n);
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
    // a menu open over the editor has the keys
    if (contextMenuOpen()) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    // a tab, a slider, a dial or a button of the panel that has the keys keeps the ones it is worked with
    const pop = t?.closest("[data-vector-pop]");
    if (!mod && (pop || t?.closest("[data-vector-side]")) && (/^(arrow|page)|^(home|end|enter|tab| )$/.test(k) || (pop && /^(delete|backspace)$/.test(k)))) return;
    // still typing, and nothing else has the keys: they go to the words
    if (typing) return void (!pop && input.current?.focus({ preventScroll: true }));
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
      if (k === "enter" && one) return openShape(one), true;
      if (painter.on && (k === "]" || k === "[" || k === "}" || k === "{")) return setBrush(withWidth(brushSet(), painter.rub, widthOf(brushSet(), painter.rub) * (k === "]" || k === "}" ? 1.15 : 1 / 1.15))), true;
      if (painter.on && !painter.rub && /^\d$/.test(k)) {
        const s = brushSet();
        return setBrush({ of: { ...s.of, [s.brush]: { ...s.of[s.brush], a: k === "0" ? 1 : Number(k) / 10 } } }), true;
      }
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
    endTyping();
    setWork(startOf(t));
  };

  const setArt = (a: typeof art) => void updatePanel(card.id, { art: a });
  const editor: Editor = { card, nodes: kept, art, picked: chosen, viewer, write, preview: setDraft, pick: setPicked, setArt };
  const menu = (e: React.MouseEvent, row?: string) => {
    e.preventDefault();
    e.stopPropagation();
    // words being typed are done first: what the menu does is done to the shapes as they then are
    if (typing) return endTyping(), void setTimeout(() => opening.current(e, row));
    const hit = row ?? hitAt(e);
    const node = hit ? kept.find((n) => n.id === hit) : undefined;
    const id = node && (row || !node.locked) ? pickOf(kept, node.id, entered, !!row) : undefined;
    const ids = id && !chosen.includes(id) ? [id] : id || !node ? chosen : [];
    if (id && !chosen.includes(id)) setPicked([id]);
    const where = at(e);
    openContextMenu(e.clientX, e.clientY, editorMenu({
      editor: { ...editor, picked: ids }, run: (c) => write(c),
      copy: (cut) => { const h = handedOf(kept, ids); if (h) { copyShapes(h); if (cut) (write({ put: [], drop: [...vectorWithin(kept, ids)] }), setPicked([])); } },
      paste: () => void bringIn(fromClipboard(), where), dials: (g) => openMade(g), group: doGroup, ungroup: doUngroup, duplicate, remove,
      undo: () => void activeBoard()?.undo(), redo: () => void activeBoard()?.redo(),
      paint: (n) => void paintOn(n),
    }), { kind: ids.length > 1 ? `${ids.length} shapes` : ids.length ? "Shape" : "Sheet", el: null });
  };
  const opening = useRef(menu);
  opening.current = menu;
  /** a press on the drawing where it stands: the topmost thing there, whole */
  const pressOn = (p: Point, more: boolean): string | null => {
    const hit = [...kept].reverse().find((n) => !n.in && !n.locked && !n.hidden && !isSheet(n, art) && inside({ x: p[0], y: p[1], w: 0, h: 0 }, places.get(n.id)?.box ?? { x: 0, y: 0, w: -1, h: -1 }));
    if (!hit) return setPicked([]), null;
    setPicked((was) => (more ? [...new Set([...was, hit.id])] : [hit.id]));
    return hit.id;
  };

  const marked = typed && nodes.find((n) => n.id === typed.id && n.text);
  const onStage = (n: VectorNode) => matrixTimes([view.k, 0, 0, view.k, view.x, view.y], places.get(n.id)!.m);
  const { screen } = desk;
  const path = (pts: readonly Point[], shut = true) => `M${pts.map((p) => screen(p).map((v) => v.toFixed(1)).join(" ")).join("L")}${shut ? "Z" : ""}`;

  return (
    // the grid under it has the same keys: none pressed on a control here reaches it
    <div ref={root} className="vector-editor" tabIndex={-1} data-holds-keys role="dialog" aria-modal="true" aria-label={`${card.name}, drawing`} data-vector-editor onKeyDown={(e) => e.stopPropagation()}>
      <header className="vector-bar">
        <div>
          <BackToGrid ref={back} onClick={() => openDrawing(null)} />
          <input className="vector-name" aria-label="The drawing's name" key={card.name} defaultValue={card.name} readOnly={viewer} onBlur={(e) => e.target.value.trim() && e.target.value !== card.name && updatePanel(card.id, { name: e.target.value.trim() })} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        </div>
        {!viewer && <ToolBar now={tool} onChoose={choose} />}
        <div className="vector-view">
          {art.on && (
            <div className="vector-seg vector-flat" role="radiogroup" aria-label="How the drawing is seen">
              <button type="button" role="radio" aria-checked={!!thing} onClick={() => setFlat(false)}>Standing</button>
              <button type="button" role="radio" aria-checked={!thing} onClick={() => setFlat(true)}>Flat</button>
            </div>
          )}
          <button type="button" className="top-btn" aria-label="Zoom out" data-tip={`Zoom out  ${keys("mod+-")}`} onClick={() => zoom(0.8)}><Icon of="minus" /></button>
          <button type="button" className="vector-zoom" data-tip={`Fit  ${keys("mod+0")}`} onClick={fit}>{Math.round(view.k * 100)}%</button>
          <button type="button" className="top-btn" aria-label="Zoom in" data-tip={`Zoom in  ${keys("mod+=")}`} onClick={() => zoom(1.25)}><Icon of="plus" /></button>
          <button type="button" className="f-pill vector-save" aria-label="Save as SVG" onClick={() => void saveSvg(card.name, kept, paper)}><Icon of="save" /><span>Save as SVG</span></button>
        </div>
      </header>

      <Layers nodes={kept} picked={chosen} viewer={viewer} onPick={(row, more) => { endTyping(); const id = pickOf(kept, row, undefined, true); setPicked((was) => (more ? (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]) : [id])); setEntered(kept.find((n) => n.id === id)?.in); setWork((w) => (w.tool === "direct" ? { tool: "direct", at: [] } : w)); }} onPut={(n) => write({ put: [n] })} onDrop={(ids, to) => write({ put: placeIn(kept, ids, to) })} onMenu={(e, id) => menu(e, id)} onPaint={newPaint} />

      <div ref={stage} className="vector-stage" data-tool={tool} data-outlines={outlines || undefined} data-vector-stage onPointerDown={stagePress} onDoubleClick={doublePress} onClick={triplePress} onContextMenu={menu} onFocus={(e) => setLive((e.target as Element) === input.current)} onBlur={() => setLive(false)}
        onDragOver={viewer ? undefined : (e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
        onDrop={viewer ? undefined : (e) => { const f = e.dataTransfer.files[0]; if (!f) return; e.preventDefault(); e.stopPropagation(); void bringIn(handedFromFile(f), at(e)); }}>
        <div className="vector-sheet" style={{ left: view.x, top: view.y, width: art.w * view.k, height: art.h * view.k }}>
          <LivePaint.Provider value={painter.face}>
            <VectorFace nodes={seen} art={art} />
          </LivePaint.Provider>
        </div>
        {/* an engine that misplaces a canvas inside a drawing has it over the drawing while it is painted on */}
        {painter.face?.apart && painter.layer && <div className="vector-live" style={{ width: painter.layer.w, height: painter.layer.h, transform: `matrix(${onStage(painter.layer).join()})`, opacity: painter.layer.opacity, mixBlendMode: painter.layer.blend }} ref={(el) => void (el && painter.face!.canvas.parentElement !== el && el.replaceChildren(painter.face!.canvas))} />}
        <svg className="vector-over" aria-hidden>
          {draft?.lines?.map((l, i) => (l.x !== undefined ? <line key={i} className="is-guide" x1={l.x * view.k + view.x} x2={l.x * view.k + view.x} y1="0" y2="100%" /> : <line key={i} className="is-guide" y1={l.y! * view.k + view.y} y2={l.y! * view.k + view.y} x1="0" x2="100%" />))}
          {chosen.length > 1 && tool === "pick" && chosen.map((id) => <path key={id} className="is-pick is-faint" d={path(cornersIn(places.get(id)!.m, ownBox(nodes, nodes.find((n) => n.id === id)!)))} />)}
          {frame && tool === "pick" && !typed && <Handles m={frame.m} box={frame.box} screen={screen} path={path} bare={viewer || !!nodes.find((n) => n.id === chosen[0])?.locked} onSize={beginSize} onTurn={beginTurn} />}
          {marked && <path className="is-pick is-faint" d={path(cornersIn(places.get(marked.id)!.m, { x: 0, y: 0, w: marked.w, h: marked.h }))} />}
          {marked && <TypeMarks typing={typing!} n={marked} place={onStage(marked)} live={live} />}
          {/* a picked thing without points of its own still shows that it is picked */}
          {tool === "direct" && chosen.filter((id) => !targets.some((t) => t.id === id)).map((id) => <path key={id} className="is-pick" d={path(cornersIn(places.get(id)!.m, ownBox(nodes, nodes.find((n) => n.id === id)!)))} />)}
          {work.tool === "direct" && !viewer && <PointsOver desk={desk} targets={targets} at={work.at} />}
          {work.tool === "pen" && <PenOver desk={desk} line={work.line} picked={targets} all={all} />}
          {work.tool === "curve" && <CurveOver desk={desk} points={work.points} />}
          {work.tool === "pencil" && <PencilOver desk={desk} picked={targets} trace={trace} />}
          {work.tool === "scissors" && <ScissorsOver desk={desk} picked={targets} all={all} />}
          {(area.length > 0 || ring || found.length > 0) && <AreaOver area={area} draft={ring} found={found} over={overFound} view={view} />}
          {painter.on && <PaintOver desk={desk} rub={painter.rub} art={art} target={painter.target} path={path} />}
          {band && <path className="is-band" d={path([[band.x, band.y], [band.x + band.w, band.y], [band.x + band.w, band.y + band.h], [band.x, band.y + band.h]])} />}
        </svg>
        {typed && <TypeIn typing={typing!} n={typed} place={onStage(typed)} input={input} onChange={setTyping} onDone={endTyping} />}
        {acts.length > 0 && <ActBar label={tool === "direct" ? "Points" : "Shapes"} groups={acts} onRun={run} />}
        {!kept.length && !typing && <p className="vector-empty">Press a tool, then the sheet, to draw.</p>}
        {thing && (
          <div className="vector-stand-over" onPointerDown={(e) => { e.stopPropagation(); root.current?.focus({ preventScroll: true }); }} onDoubleClick={(e) => e.stopPropagation()}>
            <StandView plugin={thing} art={art} nodes={nodes} viewer={viewer} onPress={pressOn} hold={setStand} onTrouble={(why) => toast(why, "warn")}
              onMove={(ids, dx, dy, done) => { const put = moveBy(kept, ids, dx, dy); if (done) (write({ put }), setDraft(null)); else setDraft({ put }); }}
              onFile={(f, p) => void bringIn(handedFromFile(f), p)} />
          </div>
        )}
      </div>

      <Side ed={editor} stand={stand} open={dial} shape={{ name: painter.on ? (painter.rub ? "Rubber" : "Brush") : "Shape", n: brushes }}
        ask={{ area, setArea, by: areaBy, take: (by) => { choose("area"); setAreaBy(by); }, on: tool === "area", found, setFound, setOver: setOverFound }}>
        {painter.on ? <BrushPanel rub={painter.rub} art={art} nodes={kept} target={painter.target} onNew={newPaint} /> : <Inspector nodes={nodes} base={base} picked={chosen} art={art} viewer={viewer} typing={typed ? typing : null} put={put} onOpen={openShape}
          onArt={(to, pulling) => { setSized(pulling ? to : null); if (!pulling) setArt(to); }}
          onGroup={doGroup} onUngroup={doUngroup} onDuplicate={duplicate} onRemove={remove} onPaint={(n) => void paintOn(n)} />}
      </Side>
      <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden onChange={(e) => { void addPicture(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}

/** these shapes with some of them changed, new or gone */
const over = (list: VectorNode[], put: readonly VectorNode[], drop: readonly string[] = []): VectorNode[] => {
  if (!put.length && !drop.length) return list;
  const by = new Map(put.map((n) => [n.id, n]));
  const had = new Set(list.map((n) => n.id));
  const gone = new Set(drop);
  return [...list.filter((n) => !gone.has(n.id)).map((n) => by.get(n.id) ?? n), ...[...by.values()].filter((n) => !had.has(n.id))];
};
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
