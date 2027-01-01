/**
 * A drawing, open (protocol vectors.ts): its layers, the sheet, and what the picked shapes are made of. It fills the
 * window over the grid, whose camera never moves (as a picture full does, components/ImageView.tsx).
 *
 * A gesture is drawn from a draft and written once, on release, as one step for ⌘Z; the shapes themselves are the
 * board's, so someone else's edit shows while this is open. What an edit does to the shapes is edit.ts.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as Press } from "react";
import {
  matrixBack, matrixTimes, outlineOf, readOutline, through, vectorArtFrom, vectorPlaces, vectorWithin, withOutline, writeOutline,
  VECTOR_NODES_MAX, type VectorAnchor, type VectorArt, type VectorBox, type VectorLoop, type VectorMatrix, type VectorNode,
} from "@foundation/protocol";
import { BackToGrid } from "../components/BackToGrid";
import { contextMenuOpen } from "../components/ContextMenu";
import { uploadFile } from "../lib/api";
import { keys } from "../lib/keys";
import { useWayBack } from "../lib/wayBack";
import { useStoreSlice } from "../state/slices";
import { updatePanel, type PanelMeta } from "../state/store";
import { toast, useUi } from "../state/ui";
import { activeBoard } from "../sync/board";
import { DEFAULT_LOOK, openDrawing, shapeId, useOpenDrawing } from "./drawings";
import { copyOf, cornersIn, group, moveBy, ownBox, pickOf, reorder, resizeAll, resizeTo, snapOf, topmost, turnBy, ungroup, unionOf, type Change } from "./edit";
import { Icon } from "./icons";
import { Inspector } from "./Inspector";
import { Layers } from "./Layers";
import { saveSvg } from "./svgOut";
import { useDrawing } from "./useDrawing";
import { indexAt, layText, lineOf, refit, textOf, wordAt } from "./text";
import { TypeIn, TypeMarks, type Typing } from "./Typing";
import { VectorFace } from "./VectorFace";
import "./vector.css";

type Tool = "pick" | "pen" | "rect" | "ellipse" | "frame" | "line" | "text" | "image";
const TOOLS: ReadonlyArray<{ id: Tool; name: string; key: string }> = [
  { id: "pick", name: "Select", key: "V" },
  { id: "pen", name: "Pen", key: "P" },
  { id: "rect", name: "Rectangle", key: "R" },
  { id: "ellipse", name: "Ellipse", key: "O" },
  { id: "line", name: "Line", key: "L" },
  { id: "text", name: "Text", key: "T" },
  { id: "frame", name: "Frame", key: "F" },
  { id: "image", name: "Picture", key: "I" },
];
/** past this many points an outline is moved and scaled, not edited point by point */
const POINTS_MAX = 1500;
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

interface View {
  k: number;
  x: number;
  y: number;
}
type Point = [number, number];
interface Draft {
  put: VectorNode[];
  lines?: Array<{ x?: number; y?: number }>;
}

function VectorEditor({ card }: { card: PanelMeta }) {
  const back = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const viewer = useUi().role === "viewer";
  const sheet = useMemo(() => vectorArtFrom(card.art), [card.art]);
  /** the sheet's size while it is being pulled */
  const [sized, setSized] = useState<VectorArt | null>(null);
  const art = sized ?? sheet;
  const kept = useDrawing(card.id);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tool, setTool] = useState<Tool>("pick");
  const [picked, setPicked] = useState<string[]>([]);
  const [entered, setEntered] = useState<string | undefined>();
  const [typing, setTyping] = useState<Typing | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const [live, setLive] = useState(false);
  const [points, setPoints] = useState<{ id: string; at: Array<[number, number]> } | null>(null);
  const [pen, setPen] = useState<{ points: VectorAnchor[]; to?: Point } | null>(null);
  const [band, setBand] = useState<VectorBox | null>(null);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });

  // the shape being typed in, its box round the words as they are now
  const typed = useMemo(() => {
    const n = typing && (typing.made ?? kept.find((k) => k.id === typing.id && k.text));
    return n ? (typing.text === typing.was ? n : refit(n, typing.text)) : undefined;
  }, [typing, kept]);
  // as they stand, and as they are shown while something is pulled
  const base = useMemo(() => over(kept, typed ? [typed] : []), [kept, typed]);
  const nodes = useMemo(() => over(base, draft?.put ?? []), [base, draft]);
  const places = useMemo(() => vectorPlaces(nodes), [nodes]);
  const chosen = useMemo(() => picked.filter((id) => places.has(id)), [picked, places]);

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
    if (typing) return endTyping();
    if (pen) return endPen(false);
    if (points) return setPoints(null);
    if (tool !== "pick") return setTool("pick");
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
    const k = Math.min((el.clientWidth - 96) / sheet.w, (el.clientHeight - 96) / sheet.h, 8);
    setView({ k, x: (el.clientWidth - sheet.w * k) / 2, y: (el.clientHeight - sheet.h * k) / 2 });
  }, [sheet.w, sheet.h]);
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
  const gesture = (e: Press, make: (to: Point, e: PointerEvent) => Draft | null, after?: () => void, keep: (put: VectorNode[]) => void = (put) => write({ put })) => {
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
        after?.();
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
        setTool("pick");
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

  // ---------- the pen

  function endPen(closed: boolean) {
    const pts = pen?.points ?? [];
    setPen(null);
    if (pts.length > 1) {
      const id = shapeId();
      write({ put: [withOutline({ id, type: "path", name: "Path", at: top(), x: 0, y: 0, w: 0, h: 0, d: "", stroke: DEFAULT_LOOK.line, ...(closed ? { fills: DEFAULT_LOOK.fills } : {}) }, [{ points: pts, closed }])] });
      setPicked([id]);
    }
    setTool("pick");
  }
  const penPress = (e: Press) => {
    const p = at(e);
    const was = pen?.points ?? [];
    const first = was[0];
    if (first && was.length > 1 && Math.hypot(p[0] - first.x, p[1] - first.y) * view.k < 9) return endPen(true);
    const point: VectorAnchor = { x: p[0], y: p[1] };
    setPen({ points: [...was, point] });
    drag(
      e,
      (ev) => {
        const h = at(ev);
        if (Math.hypot(h[0] - p[0], h[1] - p[1]) * view.k > 3) setPen({ points: [...was, { ...point, out: h, in: [2 * p[0] - h[0], 2 * p[1] - h[1]] }] });
      },
      () => {},
    );
  };

  // ---------- picking, moving, sizing, turning

  const stagePress = (e: Press<HTMLDivElement>) => {
    if (e.button === 1 || (e.button === 0 && e.altKey && tool === "pick" && !(e.target as Element).closest("[data-shape]"))) {
      const from = { ...view, cx: e.clientX, cy: e.clientY };
      return drag(e, (ev) => setView({ k: from.k, x: from.x + ev.clientX - from.cx, y: from.y + ev.clientY - from.cy }), () => {});
    }
    if (e.button !== 0) return;
    if (typing && (e.target as Element).closest("[data-vector-words]")) return wordsPress(e);
    (document.activeElement as HTMLElement | null)?.blur();
    endTyping();
    if (tool === "pen") return penPress(e);
    if (tool !== "pick" && tool !== "image") return make(e, tool);
    const hit = (e.target as Element).closest<SVGElement>("[data-shape]")?.dataset.shape;
    const node = hit ? kept.find((n) => n.id === hit) : undefined;
    if (!node || node.locked) {
      // a drag from the paper picks what it goes round
      if (!e.shiftKey) (setPicked([]), setEntered(undefined));
      setPoints(null);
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
          if (b) setPicked(kept.filter((n) => !n.in && !n.locked && !n.hidden && inside(places.get(n.id)?.box, b)).map((n) => n.id));
        },
      );
    }
    const pick = pickOf(kept, node.id, entered, e.ctrlKey || e.metaKey);
    if (points && points.id !== pick) setPoints(null);
    if (e.shiftKey) return setPicked((was) => (was.includes(pick) ? was.filter((x) => x !== pick) : [...was, pick]));
    const moving = chosen.includes(pick) ? chosen : [pick];
    if (!chosen.includes(pick)) setPicked([pick]);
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
    if (tool === "pen") return endPen(false);
    if (viewer || tool !== "pick") return;
    const hit = (e.target as Element).closest<SVGElement>("[data-shape]")?.dataset.shape;
    const n = kept.find((k) => k.id === hit);
    if (!n || n.locked) return;
    const pick = pickOf(kept, n.id, entered);
    if (pick !== n.id) {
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
    if (n.type === "path" || n.type === "rect" || n.type === "ellipse") openPoints(n);
  };
  /** a third press picks the paragraph */
  const triplePress = (e: React.MouseEvent) => {
    if (e.detail !== 3 || !typing || !(e.target as Element).closest("[data-vector-words]")) return;
    const i = letterAt(e);
    const { chars } = typing.text;
    const end = chars.indexOf("\n", i);
    setTyping({ ...typing, a: i ? chars.lastIndexOf("\n", i - 1) + 1 : 0, b: end < 0 ? chars.length : end, back: undefined });
  };
  /** what is inside a shape: a text's words, a group's shapes, an outline's points */
  const openShape = (n: VectorNode) => {
    if (n.type === "text") startTyping(n, 0, n.text!.chars.length);
    else if (n.type === "group") setEntered(n.id);
    else if (n.type !== "image" && n.type !== "frame") openPoints(n);
  };
  const openPoints = (n: VectorNode) => {
    const loops = readOutline(outlineOf(n));
    const count = loops?.reduce((a, l) => a + l.points.length, 0) ?? 0;
    if (!loops || count > POINTS_MAX) return void toast(`This outline has ${count || "too many"} points: ungroup it or draw over it to edit it`, "warn");
    setPicked([n.id]);
    setPoints({ id: n.id, at: [] });
  };

  // ---------- keys

  const remove = () => {
    if (points?.at.length) {
      const n = kept.find((k) => k.id === points.id);
      const loops = n && readOutline(outlineOf(n));
      if (!n || !loops) return;
      const left = loops.map((l, i) => ({ ...l, points: l.points.filter((_, k) => !points.at.some(([a, b]) => a === i && b === k)) })).filter((l) => l.points.length > 1);
      setPoints({ id: n.id, at: [] });
      if (left.length) return void write({ put: [withOutline(n, left)] });
      setPoints(null);
    }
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
    // a slider, a dial or a button of the panel that has the keys keeps the ones it is worked with
    const pop = t?.closest("[data-vector-pop]");
    if (!mod && (pop || t?.closest("[data-vector-side]")) && (/^(arrow|page)|^(home|end|enter|tab| )$/.test(k) || (pop && /^(delete|backspace)$/.test(k)))) return;
    // still typing, and nothing else has the keys: they go to the words
    if (typing) return void (!pop && input.current?.focus({ preventScroll: true }));
    const board = activeBoard();
    const did = (() => {
      if (mod && k === "0") return fit(), true;
      if (mod && (k === "=" || k === "+")) return zoom(1.25), true;
      if (mod && k === "-") return zoom(0.8), true;
      if (mod && k === "a") return setPicked(kept.filter((n) => n.in === entered && !n.locked && !n.hidden).map((n) => n.id)), true;
      if (viewer) return false;
      if (mod && k === "z") return void (e.shiftKey ? board?.redo() : board?.undo()), true;
      if (mod && k === "y") return board?.redo(), true;
      if (mod && k === "d") return duplicate(), true;
      if (mod && k === "g") return e.shiftKey ? doUngroup() : doGroup(), true;
      if (mod) return false;
      if (k === "delete" || k === "backspace") return remove(), true;
      if (k === "enter" && pen) return endPen(false), true;
      if (k === "enter" && one) return openShape(one), true;
      if (k === "]" || k === "[") return write({ put: reorder(kept, chosen, k === "]" ? (e.shiftKey ? "front" : "forward") : e.shiftKey ? "back" : "backward") }), true;
      const step = e.shiftKey ? 10 : 1;
      const move = { arrowleft: [-step, 0], arrowright: [step, 0], arrowup: [0, -step], arrowdown: [0, step] }[k];
      if (move && chosen.length) return write({ put: moveBy(kept, chosen, move[0]!, move[1]!) }), true;
      const to = TOOLS.find((x) => x.key.toLowerCase() === k);
      if (to && !e.altKey) return choose(to.id), true;
      return false;
    })();
    // the grid under it has the same keys: nothing pressed here reaches it
    if (did) e.preventDefault();
    if (k !== "escape" && k !== "tab") e.stopImmediatePropagation();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => act.current(e);
    addEventListener("keydown", on, true);
    return () => removeEventListener("keydown", on, true);
  }, []);
  const choose = (t: Tool) => {
    if (t === "image") return picker.current?.click();
    if (pen) endPen(false);
    endTyping();
    setPoints(null);
    setTool(t);
  };

  const marked = typed && nodes.find((n) => n.id === typed.id && n.text);
  const editing = points ? nodes.find((n) => n.id === points.id) : undefined;
  const screen = (p: Point): Point => [p[0] * view.k + view.x, p[1] * view.k + view.y];
  const onStage = (n: VectorNode) => matrixTimes([view.k, 0, 0, view.k, view.x, view.y], places.get(n.id)!.m);
  const path = (pts: readonly Point[], shut = true) => `M${pts.map((p) => screen(p).map((v) => v.toFixed(1)).join(" ")).join("L")}${shut ? "Z" : ""}`;

  return (
    // the grid under it has the same keys: none pressed on a control here reaches it
    <div className="vector-editor" role="dialog" aria-modal="true" aria-label={`${card.name}, drawing`} data-vector-editor onKeyDown={(e) => e.stopPropagation()}>
      <header className="vector-bar">
        <div>
          <BackToGrid ref={back} onClick={() => openDrawing(null)} />
          <input className="vector-name" aria-label="The drawing's name" key={card.name} defaultValue={card.name} readOnly={viewer} onBlur={(e) => e.target.value.trim() && e.target.value !== card.name && updatePanel(card.id, { name: e.target.value.trim() })} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
        </div>
        {!viewer && (
          <div className="vector-tools" role="toolbar" aria-label="Tools">
            {TOOLS.map((t) => (
              <button key={t.id} type="button" className="top-btn" aria-pressed={tool === t.id} aria-label={t.name} data-tip={`${t.name}  ${t.key}`} data-vector-tool={t.id} onClick={() => choose(t.id)}>
                <Icon of={t.id} />
              </button>
            ))}
          </div>
        )}
        <div className="vector-view">
          <button type="button" className="top-btn" aria-label="Zoom out" data-tip={`Zoom out  ${keys("mod+-")}`} onClick={() => zoom(0.8)}><Icon of="minus" /></button>
          <button type="button" className="vector-zoom" data-tip={`Fit  ${keys("mod+0")}`} onClick={fit}>{Math.round(view.k * 100)}%</button>
          <button type="button" className="top-btn" aria-label="Zoom in" data-tip={`Zoom in  ${keys("mod+=")}`} onClick={() => zoom(1.25)}><Icon of="plus" /></button>
          <button type="button" className="f-pill vector-save" aria-label="Save as SVG" onClick={() => void saveSvg(card.name, kept, sheet)}><Icon of="save" /><span>Save as SVG</span></button>
        </div>
      </header>

      <Layers nodes={kept} picked={chosen} viewer={viewer} onPick={(id, more) => { endTyping(); setPicked((was) => (more ? (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]) : [id])); setEntered(kept.find((n) => n.id === id)?.in); setPoints(null); }} onPut={(n) => write({ put: [n] })} />

      <div ref={stage} className="vector-stage" data-tool={tool} data-vector-stage onPointerDown={stagePress} onDoubleClick={doublePress} onClick={triplePress} onFocus={(e) => setLive((e.target as Element) === input.current)} onBlur={() => setLive(false)} onPointerMove={pen ? (e) => setPen((p) => p && { ...p, to: at(e) }) : undefined}>
        <div className="vector-sheet" style={{ left: view.x, top: view.y, width: art.w * view.k, height: art.h * view.k }}>
          <VectorFace nodes={nodes} art={art} />
        </div>
        <svg className="vector-over" aria-hidden>
          {draft?.lines?.map((l, i) => (l.x !== undefined ? <line key={i} className="is-guide" x1={l.x * view.k + view.x} x2={l.x * view.k + view.x} y1="0" y2="100%" /> : <line key={i} className="is-guide" y1={l.y! * view.k + view.y} y2={l.y! * view.k + view.y} x1="0" x2="100%" />))}
          {chosen.length > 1 && chosen.map((id) => <path key={id} className="is-pick is-faint" d={path(cornersIn(places.get(id)!.m, ownBox(nodes, nodes.find((n) => n.id === id)!)))} />)}
          {frame && !editing && !typed && <Handles m={frame.m} box={frame.box} screen={screen} path={path} bare={viewer || !!nodes.find((n) => n.id === chosen[0])?.locked} onSize={beginSize} onTurn={beginTurn} />}
          {marked && <path className="is-pick is-faint" d={path(cornersIn(places.get(marked.id)!.m, { x: 0, y: 0, w: marked.w, h: marked.h }))} />}
          {marked && <TypeMarks typing={typing!} n={marked} place={onStage(marked)} live={live} />}
          {editing && <Points n={editing} place={places.get(editing.id)!.m} screen={screen} chosen={points!.at} onChoose={(p) => setPoints({ id: editing.id, at: p })} begin={(e, from, make) => {
            const back = matrixBack(places.get(editing.id)!.m);
            const taken = through(back, ...at(e));
            gesture(e, (to, ev) => {
              const p = through(back, to[0], to[1]);
              return { put: [withOutline(kept.find((k) => k.id === editing.id)!, make([from[0] + p[0] - taken[0], from[1] + p[1] - taken[1]], ev))] };
            });
          }} onWrite={(loops) => write({ put: [withOutline(editing, loops)] })} />}
          {pen && <PenLine points={pen.points} to={pen.to} k={view.k} x={view.x} y={view.y} screen={screen} />}
          {band && <path className="is-band" d={path([[band.x, band.y], [band.x + band.w, band.y], [band.x + band.w, band.y + band.h], [band.x, band.y + band.h]])} />}
        </svg>
        {typed && <TypeIn typing={typing!} n={typed} place={onStage(typed)} input={input} onChange={setTyping} onDone={endTyping} />}
        {!kept.length && !typing && <p className="vector-empty">Press a tool, then the sheet, to draw.</p>}
      </div>

      <Inspector nodes={nodes} base={base} picked={chosen} art={art} viewer={viewer} typing={typed ? typing : null} put={put} onOpen={openShape}
        onArt={(to, pulling) => { setSized(pulling ? to : null); if (!pulling) updatePanel(card.id, { art: to }); }}
        onGroup={doGroup} onUngroup={doUngroup} onDuplicate={duplicate} onRemove={remove} />
      <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden onChange={(e) => { void addPicture(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}

/** these shapes with some of them changed, or new */
const over = (list: VectorNode[], put: readonly VectorNode[]): VectorNode[] => {
  if (!put.length) return list;
  const by = new Map(put.map((n) => [n.id, n]));
  const had = new Set(list.map((n) => n.id));
  return [...list.map((n) => by.get(n.id) ?? n), ...[...by.values()].filter((n) => !had.has(n.id))];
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

/** an outline's points and handles. A press picks one, a drag moves it, a double press makes a corner a curve or back, and one on the line adds a point */
function Points({ n, place, screen, chosen, onChoose, begin, onWrite }: { n: VectorNode; place: VectorMatrix; screen(p: Point): Point; chosen: Array<[number, number]>; onChoose(p: Array<[number, number]>): void; /** follow a press on something that stands at `from` */ begin(e: Press, from: Point, make: (to: Point, e: PointerEvent) => VectorLoop[]): void; onWrite(loops: VectorLoop[]): void }) {
  const loops = useMemo(() => readOutline(outlineOf(n)) ?? [], [n]);
  const s = (x: number, y: number) => screen(through(place, x, y));
  const with_ = (i: number, k: number, p: VectorAnchor) => loops.map((l, a) => (a === i ? { ...l, points: l.points.map((q, b) => (b === k ? p : q)) } : l));
  const has = (i: number, k: number) => chosen.some(([a, b]) => a === i && b === k);
  const shifted = (p: VectorAnchor, dx: number, dy: number): VectorAnchor => ({ x: p.x + dx, y: p.y + dy, ...(p.in ? { in: [p.in[0] + dx, p.in[1] + dy] } : {}), ...(p.out ? { out: [p.out[0] + dx, p.out[1] + dy] } : {}) });
  const movePoint = (e: Press, i: number, k: number) => {
    e.stopPropagation();
    const mine: Array<[number, number]> = has(i, k) ? chosen : e.shiftKey ? [...chosen, [i, k]] : [[i, k]];
    onChoose(mine);
    const from = loops[i]!.points[k]!;
    begin(e, [from.x, from.y], (to) => loops.map((l, a) => ({ ...l, points: l.points.map((q, b) => (mine.some(([c, d]) => c === a && d === b) ? shifted(q, to[0] - from.x, to[1] - from.y) : q)) })));
  };
  const moveHandle = (e: Press, i: number, k: number, side: "in" | "out") => {
    e.stopPropagation();
    const p = loops[i]!.points[k]!;
    const other = side === "in" ? "out" : "in";
    const o = p[other];
    // a smooth point stays smooth unless Alt breaks it
    const smooth = !!o && Math.abs((p[side]![0] - p.x) * (o[1] - p.y) - (p[side]![1] - p.y) * (o[0] - p.x)) < 0.02 * Math.hypot(p[side]![0] - p.x, p[side]![1] - p.y) * Math.hypot(o[0] - p.x, o[1] - p.y);
    begin(e, p[side]!, (to, ev) => {
      const next: VectorAnchor = { ...p, [side]: to };
      const d = Math.hypot(to[0] - p.x, to[1] - p.y);
      if (o && smooth && !ev.altKey && d) {
        const long = Math.hypot(o[0] - p.x, o[1] - p.y);
        next[other] = [p.x - ((to[0] - p.x) / d) * long, p.y - ((to[1] - p.y) / d) * long];
      }
      return with_(i, k, next);
    });
  };
  const bend = (i: number, k: number) => {
    const l = loops[i]!;
    const p = l.points[k]!;
    if (p.in || p.out) return onWrite(with_(i, k, { x: p.x, y: p.y }));
    const a = l.points[k - 1] ?? (l.closed ? l.points[l.points.length - 1]! : p);
    const b = l.points[k + 1] ?? (l.closed ? l.points[0]! : p);
    const [dx, dy] = [(b.x - a.x) / 6, (b.y - a.y) / 6];
    onWrite(with_(i, k, { x: p.x, y: p.y, in: [p.x - dx, p.y - dy], out: [p.x + dx, p.y + dy] }));
  };
  const addOn = (i: number, k: number) => {
    // the middle of the leg, split so the line keeps its shape (de Casteljau)
    const l = loops[i]!;
    const [a, b] = [l.points[k]!, l.points[(k + 1) % l.points.length]!];
    const half = (p: Point, q: Point): Point => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const [p0, p1, p2, p3]: [Point, Point, Point, Point] = [[a.x, a.y], a.out ?? [a.x, a.y], b.in ?? [b.x, b.y], [b.x, b.y]];
    const [q0, q1, q2] = [half(p0, p1), half(p1, p2), half(p2, p3)];
    const [r0, r1] = [half(q0, q1), half(q1, q2)];
    const mid = half(r0, r1);
    const curved = !!(a.out || b.in);
    const pts = l.points.map((p, x) => (!curved ? p : x === k ? { ...p, out: q0 } : x === (k + 1) % l.points.length ? { ...p, in: q2 } : p));
    pts.splice(k + 1, 0, { x: mid[0], y: mid[1], ...(curved ? { in: r0, out: r1 } : {}) });
    onWrite(loops.map((x, j) => (j === i ? { ...x, points: pts } : x)));
    onChoose([[i, k + 1]]);
  };
  return (
    <>
      {loops.flatMap((l, i) =>
        l.points.map((p, k) => {
          const q = l.points[k + 1] ?? (l.closed ? l.points[0] : undefined);
          if (!q) return null;
          const c = [p.out ?? [p.x, p.y], q.in ?? [q.x, q.y], [q.x, q.y]].map((v) => s(v[0]!, v[1]!).join(" ")).join(" ");
          const d = `M${s(p.x, p.y).join(" ")}C${c}`;
          return (
            <g key={`${i}.${k}`}>
              <path className="is-pick" d={d} />
              <path className="vector-leg" d={d} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => (e.stopPropagation(), addOn(i, k))} />
            </g>
          );
        }),
      )}
      {loops.flatMap((l, i) =>
        l.points.map((p, k) => {
          const [x, y] = s(p.x, p.y);
          const on = has(i, k);
          return (
            <g key={`p${i}.${k}`}>
              {on && (["in", "out"] as const).map((side) => {
                const h = p[side];
                if (!h) return null;
                const [hx, hy] = s(h[0], h[1]);
                return (
                  <g key={side}>
                    <line className="is-pick is-faint" x1={x} y1={y} x2={hx} y2={hy} />
                    <circle className="vector-knob" cx={hx} cy={hy} r="4" data-vector-curve={side} onPointerDown={(e) => moveHandle(e, i, k, side)} />
                  </g>
                );
              })}
              <rect className={`vector-knob${on ? " is-on" : ""}`} x={x - 4} y={y - 4} width="8" height="8" rx={p.in || p.out ? 4 : 1} data-vector-point={`${i},${k}`} onPointerDown={(e) => movePoint(e, i, k)} onDoubleClick={(e) => (e.stopPropagation(), bend(i, k))} />
            </g>
          );
        }),
      )}
    </>
  );
}

function PenLine({ points, to, k, x, y, screen }: { points: VectorAnchor[]; to?: Point; k: number; x: number; y: number; screen(p: Point): Point }) {
  const all = to ? [...points, { x: to[0], y: to[1] }] : points;
  return (
    <>
      <path className="is-pick" d={writeOutline([{ points: all, closed: false }])} transform={`matrix(${k} 0 0 ${k} ${x} ${y})`} vectorEffect="non-scaling-stroke" />
      {points.map((p, i) => {
        const [px, py] = screen([p.x, p.y]);
        return <rect key={i} className="vector-knob is-still" x={px - 4} y={py - 4} width="8" height="8" rx="1" />;
      })}
    </>
  );
}
