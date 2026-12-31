/** Direct selection: the picked paths' points and handles over the sheet, and what a press on them does. */
import { memo, useEffect, useMemo, type PointerEvent as Press } from "react";
import { writeOutline, type VectorBox } from "@foundation/protocol";
import { snapOf, type Change } from "./edit";
import { addPoint, bendLeg, eighths, isEnd, legOf, moveHandle, movePoints, nextOf, onLeg, spot, toggle, type Pt } from "./path";
import { alive, handlesShown, hitOf, pointIn, pointsInside, refsOf, same, written, type PointAt, type Target } from "./points";
import { useHover, type Desk, type View } from "./toolsDesk";
import "./pen.css";

/** px */
const SNAP = 5;
const has = (at: readonly PointAt[], p: PointAt) => at.some((q) => same(p, q));

/** how a target's points come out after an edit of each target's */
const drawn = (targets: readonly Target[], at: readonly PointAt[], to: (t: Target) => ReturnType<typeof movePoints>) => targets.filter((t) => at.some((p) => p.id === t.id)).map((t) => written(t, to(t)));

/** a press in direct selection; false when it is on no point, handle or line */
export function pointsPress(e: Press, desk: Desk, targets: readonly Target[], was: readonly PointAt[], setAt: (at: PointAt[]) => void): boolean {
  const p = desk.at(e);
  const at = alive(targets, was);
  const hit = hitOf(targets, at, p, desk.view.k);
  if (!hit) return false;
  if (hit.kind === "handle") {
    const { id, loop, point, side } = hit.at;
    const t = targets.find((x) => x.id === id)!;
    const from = spot(pointIn(targets, hit.at)!);
    desk.gesture(e, (to, ev) => ({ put: [written(t, moveHandle(t.loops, [loop, point], side, ev.shiftKey ? eighths(from, to) : to, ev.altKey))] }));
    return true;
  }
  if (hit.kind === "leg") {
    const { id, place } = hit;
    const t = targets.find((x) => x.id === id)!;
    const ends = [place.leg, nextOf(t.loops[place.loop]!, place.leg)].map((point): PointAt => ({ id, loop: place.loop, point }));
    setAt(e.shiftKey ? [...at, ...ends.filter((q) => !has(at, q))] : ends);
    desk.gesture(e, (to, ev) => {
      const end = ev.shiftKey ? eighths(p, to) : to;
      return { put: [written(t, bendLeg(t.loops, place.loop, place.leg, place.t, end[0] - p[0], end[1] - p[1]))] };
    });
    return true;
  }
  const on = has(at, hit.at);
  if (e.shiftKey && on) {
    setAt(at.filter((q) => !same(q, hit.at)));
    return true;
  }
  const mine = on ? at : e.shiftKey ? [...at, hit.at] : [hit.at];
  setAt([...mine]);
  const from = spot(pointIn(targets, hit.at)!);
  // it lines up with the sheet, the other shapes' edges and middles, and every point that stays
  const stay: VectorBox[] = [desk.sheet];
  for (const t of targets) t.loops.forEach((l, loop) => l.points.forEach((q, point) => !has(mine, { id: t.id, loop, point }) && stay.push({ x: q.x, y: q.y, w: 0, h: 0 })));
  const moving = new Set(mine.map((q) => q.id));
  for (const n of desk.nodes) if (stay.length < 3000 && !moving.has(n.id) && !n.hidden && n.type !== "group") stay.push(desk.places.get(n.id)!.box);
  desk.gesture(
    e,
    (to, ev) => {
      let [x, y] = [from[0] + to[0] - p[0], from[1] + to[1] - p[1]];
      if (ev.shiftKey) [x, y] = eighths(from, [x, y]);
      const snap = ev.shiftKey || ev.ctrlKey || ev.metaKey ? null : snapOf({ x, y, w: 0, h: 0 }, stay, SNAP / desk.view.k);
      const [dx, dy] = [x + (snap?.dx ?? 0) - from[0], y + (snap?.dy ?? 0) - from[1]];
      return { put: drawn(targets, mine, (t) => movePoints(t.loops, refsOf(t.id, mine), dx, dy)), lines: snap?.lines };
    },
    // a press alone on one of several picks it alone
    (moved) => !moved && !e.shiftKey && setAt([hit.at]),
  );
  return true;
}

/** a double press: on a point, a corner is made smooth or back; on the line, a point is put there. false when it is on neither */
export function pointsDouble(e: { clientX: number; clientY: number }, desk: Desk, targets: readonly Target[], setAt: (at: PointAt[]) => void): boolean {
  const hit = hitOf(targets, [], desk.at(e), desk.view.k);
  if (hit?.kind === "point") {
    const t = targets.find((x) => x.id === hit.at.id)!;
    desk.write({ put: [written(t, toggle(t.loops, [hit.at.loop, hit.at.point]))] });
    setAt([hit.at]);
    return true;
  }
  if (hit?.kind === "leg") {
    const t = targets.find((x) => x.id === hit.id)!;
    const put = addPoint(t.loops, hit.place);
    desk.write({ put: [written(t, put.loops)] });
    setAt([{ id: t.id, loop: put.at[0], point: put.at[1] }]);
    return true;
  }
  return false;
}

export const nudged = (targets: readonly Target[], at: readonly PointAt[], dx: number, dy: number): Change => ({ put: drawn(targets, at, (t) => movePoints(t.loops, refsOf(t.id, at), dx, dy)) });
/** the points a box goes round, with the ones already picked when it adds to them */
export const boxed = (targets: readonly Target[], b: VectorBox, was: readonly PointAt[]) => [...was, ...pointsInside(targets, b).filter((p) => !has(was, p))];

const on = (v: View, p: Pt): Pt => [p[0] * v.k + v.x, p[1] * v.k + v.y];
/** paths' outlines and their points, as they stand; or only one of them, so handles go between */
export const PathMarks = memo(function PathMarks({ targets, at = [], view, only }: { targets: readonly Target[]; at?: readonly PointAt[]; view: View; only?: "lines" | "points" }) {
  const lines = useMemo(() => targets.map((t) => ({ id: t.id, d: writeOutline(t.loops) })), [targets]);
  const picked = useMemo(() => new Set(at.map((p) => `${p.id} ${p.loop} ${p.point}`)), [at]);
  return (
    <>
      {only !== "points" && lines.map((l) => <path key={l.id} className="is-pick is-line" d={l.d} transform={`matrix(${view.k} 0 0 ${view.k} ${view.x} ${view.y})`} vectorEffect="non-scaling-stroke" />)}
      {only !== "lines" && targets.flatMap((t) => t.loops.flatMap((l, i) => l.points.map((p, k) => {
        const [x, y] = on(view, spot(p));
        const chosen = picked.has(`${t.id} ${i} ${k}`);
        const r = chosen ? 5 : 4;
        return <rect key={`${t.id} ${i} ${k}`} className={`vector-knob is-still${chosen ? " is-on" : ""}${isEnd(l, k) ? " is-end" : ""}`} x={x - r} y={y - r} width={r * 2} height={r * 2} rx={p.in || p.out ? r : 1} data-vector-point={`${i},${k}`} data-of={t.id} data-on={chosen || undefined} />;
      })))}
    </>
  );
});

export function PointsOver({ desk, targets, at }: { desk: Desk; targets: readonly Target[]; at: readonly PointAt[] }) {
  const there = useMemo(() => alive(targets, at), [targets, at]);
  const handles = useMemo(() => handlesShown(targets, there), [targets, there]);
  const arms = handles.map((h) => ({ h, from: desk.screen(spot(pointIn(targets, h)!)), to: desk.screen(pointIn(targets, h)![h.side]!), key: `${h.id} ${h.loop} ${h.point} ${h.side}` }));
  return (
    <>
      <PathMarks targets={targets} view={desk.view} only="lines" />
      <Under desk={desk} targets={targets} at={there} />
      {arms.map(({ key, from, to }) => <line key={key} className="is-pick is-line is-arm" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />)}
      <PathMarks targets={targets} at={there} view={desk.view} only="points" />
      {arms.map(({ key, h, to }) => <circle key={key} className="vector-knob is-still" cx={to[0]} cy={to[1]} r="3.5" data-vector-curve={h.side} data-of={`${h.loop},${h.point}`} />)}
    </>
  );
}
/** what a press would take, said by the pointer and by the line under it */
function Under({ desk, targets, at }: { desk: Desk; targets: readonly Target[]; at: readonly PointAt[] }) {
  const hover = useHover(desk);
  const hit = hover && !hover.down ? hitOf(targets, at, hover.p, desk.view.k) : null;
  const kind = hit?.kind;
  const { stage } = desk;
  useEffect(() => {
    const el = stage.current;
    if (!el || !kind) return;
    el.dataset.over = kind;
    return () => void delete el.dataset.over;
  }, [stage, kind]);
  if (hit?.kind !== "leg") return null;
  const l = targets.find((t) => t.id === hit.id)!.loops[hit.place.loop]!;
  const c = legOf(l, hit.place.leg)!.map((p) => desk.screen(p).map((v) => v.toFixed(1)).join(" "));
  const [x, y] = desk.screen(onLeg(l, hit.place.leg, hit.place.t));
  return (
    <>
      <path className="is-pick is-line is-under" d={`M${c[0]}C${c.slice(1).join(" ")}`} />
      <circle className="vector-knob is-still" cx={x} cy={y} r="2.5" />
    </>
  );
}
