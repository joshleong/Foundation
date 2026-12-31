/** The pen and the curvature tool: what a press does (penLine.ts says which), and the line as it is drawn. */
import type { PointerEvent as Press, ReactNode } from "react";
import { writeOutline, type VectorAnchor, type VectorLoop } from "@foundation/protocol";
import { addPoint, curveThrough, eachPoint, eighths, gap, removePoints, spot, toggle, type Cubic, type CurvePoint, type Pt } from "./path";
import { carryOn, legTo, penSays, type PenLine, type PenSays } from "./penLine";
import { change, REACH, written, type PointAt, type Target } from "./points";
import { PathMarks } from "./pointsOver";
import { useHover, type Desk } from "./toolsDesk";
import "./pen.css";

const across = (about: Pt, p: Pt): Pt => [2 * about[0] - p[0], 2 * about[1] - p[1]];
/** a press on a path that is there changes it at once: the second press of a double one must not take that back */
let changed = { at: [0, 0] as Pt, when: 0 };

export interface PenHands {
  line: PenLine | null;
  picked: readonly Target[];
  all: readonly Target[];
  setLine(l: PenLine): void;
  end(l: PenLine, how: { closed?: boolean; into?: PointAt & { handle?: Pt } }): void;
}
export function penPress(e: Press, desk: Desk, { line, picked, all, setLine, end }: PenHands) {
  const p = desk.at(e);
  const { k } = desk.view;
  const says = penSays(p, line, picked, all, k, e.altKey);
  const was = line?.points ?? [];
  const last = was[was.length - 1];
  const moved = (h: Pt, from: Pt) => gap(h, from) * k > 3;

  if (says.kind === "new") {
    const at = last && e.shiftKey ? eighths(spot(last), p) : p;
    let now: VectorAnchor = { x: at[0], y: at[1] };
    let before = p;
    const show = () => setLine({ ...line, points: [...was, now] });
    show();
    // the pull makes both handles; Alt lets the one behind stay as it is, Space takes the point along
    return desk.drag(e, (ev) => {
      const h = desk.at(ev);
      if (desk.space.current) {
        const by = (q?: Pt): Pt | undefined => q && [q[0] + h[0] - before[0], q[1] + h[1] - before[1]];
        now = { x: now.x + h[0] - before[0], y: now.y + h[1] - before[1], in: by(now.in), out: by(now.out) };
      } else if (now.out || moved(h, spot(now))) {
        const to = ev.shiftKey ? eighths(spot(now), h) : h;
        now = { ...now, out: to, in: ev.altKey ? now.in : across(spot(now), to) };
      }
      before = h;
      show();
    }, () => {});
  }
  if (says.kind === "corner" || says.kind === "carry") {
    // the last point again: its handle forward goes, and a pull makes a new one
    const l = says.kind === "carry" ? carryOn(all, says.from) : line;
    if (!l) return;
    const tip = l.points[l.points.length - 1]!;
    const put = (out?: Pt) => setLine({ ...l, points: [...l.points.slice(0, -1), { x: tip.x, y: tip.y, ...(tip.in ? { in: tip.in } : {}), ...(out ? { out } : {}) }] });
    put();
    return desk.drag(e, (ev) => {
      const h = desk.at(ev);
      if (moved(h, spot(tip))) put(ev.shiftKey ? eighths(spot(tip), h) : h);
    }, () => {});
  }
  if (says.kind === "close" && line) {
    const first = was[0]!;
    let now = first;
    return desk.drag(e, (ev) => {
      const h = ev.shiftKey ? eighths(spot(first), desk.at(ev)) : desk.at(ev);
      if (!moved(h, spot(first))) return;
      const far = gap(h, spot(first));
      const reach = first.out && !ev.altKey ? gap(first.out, spot(first)) / far : 0;
      now = { ...first, in: across(spot(first), h), ...(reach ? { out: [first.x + (h[0] - first.x) * reach, first.y + (h[1] - first.y) * reach] as Pt } : {}) };
      // shown as a last point standing on the first
      setLine({ ...line, points: [now, ...was.slice(1), { x: now.x, y: now.y, in: now.in }] });
    }, (done) => (done ? end({ ...line, points: [now, ...was.slice(1)] }, { closed: true }) : setLine(line)));
  }
  if (says.kind === "join" && line) {
    const meet = spot(all.find((t) => t.id === says.to.id)!.loops[says.to.loop]!.points[says.to.point]!);
    let handle: Pt | undefined;
    return desk.drag(e, (ev) => {
      const h = ev.shiftKey ? eighths(meet, desk.at(ev)) : desk.at(ev);
      if (moved(h, meet)) handle = across(meet, h);
      setLine({ ...line, points: [...was, { x: meet[0], y: meet[1], in: handle }] });
    }, (done) => (done ? end(line, { into: { ...says.to, handle } }) : setLine(line)));
  }

  if (gap(p, changed.at) * k < 6 && performance.now() - changed.when < 400) return;
  changed = { at: p, when: performance.now() };
  if (says.kind === "add") {
    const t = picked.find((x) => x.id === says.id)!;
    desk.write({ put: [written(t, addPoint(t.loops, says.place).loops)] });
  } else if (says.kind === "remove") {
    const t = picked.find((x) => x.id === says.point.id)!;
    desk.write(change(t, removePoints(t.loops, [[says.point.loop, says.point.point]])));
  } else if (says.kind === "convert") {
    const t = picked.find((x) => x.id === says.point.id)!;
    const ref = [says.point.loop, says.point.point] as const;
    desk.gesture(e, (h) => ({ put: [written(t, eachPoint(t.loops, [ref], (q) => ({ x: q.x, y: q.y, out: h, in: across(spot(q), h) })))] }), (pulled) => {
      if (!pulled) desk.write({ put: [written(t, toggle(t.loops, ref))] });
    });
  }
}

/** the small marks beside the pointer, on 12 units */
const MARKS: Partial<Record<PenSays["kind"], string>> = {
  add: "M6 2v8M2 6h8",
  remove: "M2 6h8",
  convert: "M10 10H2l6-8",
  corner: "M10 10H2l6-8",
  close: "M6 2.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  join: "M3 4.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM9 4.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM4.8 6h2.4",
  carry: "M3 10 9 2",
};
export function Mark({ at, kind }: { at: Pt; kind: PenSays["kind"] }) {
  const d = MARKS[kind];
  return (
    <g transform={`translate(${at[0] + 10} ${at[1] + 10})`} data-pen-says={kind}>
      {d && <rect className="vector-mark-ground" x="-3" y="-3" width="18" height="18" rx="5" />}
      {d && <path className="vector-mark" d={d} />}
    </g>
  );
}

const say = (p: Pt) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
const curveOn = (desk: Desk, c: Cubic) => `M${say(desk.screen(c[0]))}C${c.slice(1).map((q) => say(desk.screen(q))).join(" ")}`;
/** a line that isn't a shape yet, its points on it */
function Drawing({ desk, loop, handles, children }: { desk: Desk; loop: VectorLoop; handles?: boolean; children?: ReactNode }) {
  const { k, x, y } = desk.view;
  const tip = handles ? loop.points[loop.points.length - 1] : undefined;
  return (
    <>
      <path className="is-pick is-line" d={writeOutline([loop])} transform={`matrix(${k} 0 0 ${k} ${x} ${y})`} vectorEffect="non-scaling-stroke" />
      {children}
      {tip && (["in", "out"] as const).map((side) => {
        const h = tip[side];
        if (!h) return null;
        const [[ax, ay], [hx, hy]] = [desk.screen(spot(tip)), desk.screen(h)];
        return (
          <g key={side}>
            <line className="is-pick is-line is-arm" x1={ax} y1={ay} x2={hx} y2={hy} />
            <circle className="vector-knob is-still" cx={hx} cy={hy} r="3.5" />
          </g>
        );
      })}
      {loop.points.map((p, i) => {
        const [px, py] = desk.screen(spot(p));
        return <rect key={i} className={`vector-knob is-still${i === loop.points.length - 1 ? " is-on" : ""}`} x={px - 4} y={py - 4} width="8" height="8" rx={p.in && p.out ? 4 : 1} data-pen-point={i} />;
      })}
    </>
  );
}

export function PenOver({ desk, line, picked, all }: { desk: Desk } & Pick<PenHands, "line" | "picked" | "all">) {
  const hover = useHover(desk);
  const says = hover && !hover.down ? penSays(hover.p, line, picked, all, desk.view.k, hover.alt) : null;
  const leg = line && says && says.kind !== "corner" ? legTo(line, hover!.p, says, all) : null;
  return (
    <>
      {!line && <PathMarks targets={picked} view={desk.view} />}
      {leg && <path className="is-pick is-line is-next" d={curveOn(desk, leg)} data-pen-next />}
      {line && <Drawing desk={desk} loop={{ points: line.points, closed: false }} handles />}
      {says && <Mark at={desk.screen(hover!.p)} kind={says.kind} />}
    </>
  );
}

// ---------- the curvature tool: points, and a curve that passes gently through them

export interface CurveHands {
  points: CurvePoint[];
  setPoints(p: CurvePoint[]): void;
  end(p: CurvePoint[], closed: boolean): void;
}
const pointAt = (desk: Desk, points: readonly CurvePoint[], p: Pt) => {
  const near = points.map((q, i) => ({ i, far: gap(q.at, p) })).sort((a, b) => a.far - b.far)[0];
  return near && near.far <= REACH.point / desk.view.k ? near.i : -1;
};
export function curvePress(e: Press, desk: Desk, { points, setPoints, end }: CurveHands) {
  const p = desk.at(e);
  const hit = pointAt(desk, points, p);
  const i = hit < 0 ? points.length : hit;
  const all = hit < 0 ? [...points, { at: p }] : points;
  if (hit < 0) setPoints(all);
  let pulled = false;
  desk.drag(e, (ev) => {
    const to = desk.at(ev);
    if (!pulled && gap(to, p) * desk.view.k < 3) return;
    pulled = true;
    setPoints(all.map((q, x) => (x === i ? { ...q, at: to } : q)));
  }, (done) => {
    if (done && !pulled && hit === 0 && points.length > 2) end(points, true);
  });
}
/** a double press: the point there is a corner, or gentle again */
export function curveDouble(e: { clientX: number; clientY: number }, desk: Desk, { points, setPoints }: Pick<CurveHands, "points" | "setPoints">) {
  const hit = pointAt(desk, points, desk.at(e));
  if (hit >= 0) setPoints(points.map((q, i) => (i === hit ? { ...q, corner: !q.corner } : q)));
}
export function CurveOver({ desk, points }: { desk: Desk; points: CurvePoint[] }) {
  const hover = useHover(desk);
  const on = hover && !hover.down ? pointAt(desk, points, hover.p) : -1;
  const closing = on === 0 && points.length > 2;
  const next = !hover || hover.down || !points.length ? null : closing ? curveThrough(points, true) : on < 0 ? curveThrough([...points, { at: hover.p }], false) : null;
  const { k, x, y } = desk.view;
  return (
    <>
      {next && <path className="is-pick is-line is-next" d={writeOutline([next])} transform={`matrix(${k} 0 0 ${k} ${x} ${y})`} vectorEffect="non-scaling-stroke" data-pen-next />}
      {points.length > 0 && <Drawing desk={desk} loop={curveThrough(points, false)} />}
      {closing && <Mark at={desk.screen(hover!.p)} kind="close" />}
    </>
  );
}
