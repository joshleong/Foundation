/** The pencil, whose line becomes as few curves as hold it, and the scissors, which cut a path where they are pressed. */
import type { PointerEvent as Press, RefObject } from "react";
import type { VectorLoop } from "@foundation/protocol";
import { addPoint, fitLine, gap, redraw, spot, type Pt, type Ref } from "./path";
import { cut, nearestLeg, nearestPoint, pointIn, REACH, written, type Target } from "./points";
import { PathMarks } from "./pointsOver";
import { useHover, type Desk } from "./toolsDesk";

/** px on the screen: how closely the curve keeps to the hand, how near a line must start and end to be a redrawing or a loop, and how long a loop is at least */
const HAND = { off: 2, near: 10, loop: 40 };

export function pencilPress(e: Press, desk: Desk, picked: readonly Target[], trace: RefObject<SVGPathElement | null>, made: (l: VectorLoop) => void) {
  const { k } = desk.view;
  const line: Pt[] = [desk.at(e)];
  // the line is drawn straight onto the page: a hand moves faster than the drawing is made
  const show = () => trace.current?.setAttribute("d", line.length > 1 ? `M${line.map((p) => desk.screen(p).map((v) => v.toFixed(1)).join(" ")).join("L")}` : "");
  desk.drag(e, (ev) => {
    const all = ev.getCoalescedEvents?.() ?? [];
    for (const x of all.length ? all : [ev]) line.push(desk.at(x));
    show();
  }, (kept) => {
    trace.current?.setAttribute("d", "");
    const long = line.reduce((s, p, i) => s + (i ? gap(p, line[i - 1]!) : 0), 0) * k;
    if (!kept || long < 4) return;
    for (const t of [...picked].reverse()) {
      const again = redraw(t.loops, line, HAND.off / k, HAND.near / k);
      if (again) return void desk.write({ put: [written(t, again)] });
    }
    made(fitLine(line, HAND.off / k, { closed: long > HAND.loop && gap(line[0]!, line[line.length - 1]!) * k < HAND.near }));
  });
}
export function PencilOver({ desk, picked, trace }: { desk: Desk; picked: readonly Target[]; trace: RefObject<SVGPathElement | null> }) {
  return (
    <>
      <PathMarks targets={picked} view={desk.view} only="lines" />
      <path ref={trace} className="is-pick is-line" data-pencil-trace />
    </>
  );
}

/** where the scissors would cut: the picked paths first, then any other under the pointer */
function cutPlace(p: Pt, picked: readonly Target[], all: readonly Target[], k: number): { t: Target; at: Pt; ref?: Ref; leg?: Parameters<typeof addPoint>[1] } | null {
  for (const from of [picked, all]) {
    const point = nearestPoint(from, p, REACH.point / k, (l, i) => l.closed || (i > 0 && i < l.points.length - 1));
    if (point) return { t: from.find((t) => t.id === point.id)!, at: spot(pointIn(from, point)!), ref: [point.loop, point.point] };
    const leg = nearestLeg(from, p, REACH.point / k);
    if (leg) return { t: from.find((t) => t.id === leg.id)!, at: leg.place.at, leg: leg.place };
  }
  return null;
}
export function scissorsPress(e: Press, desk: Desk, picked: readonly Target[], all: readonly Target[], fresh: () => string) {
  const place = cutPlace(desk.at(e), picked, all, desk.view.k);
  if (!place) return;
  const split = place.leg && addPoint(place.t.loops, place.leg);
  const got = cut(desk.nodes, split ? { ...place.t, loops: split.loops } : place.t, [split ? split.at : place.ref!], fresh);
  if (got && desk.write(got.change)) desk.pick(got.ids ?? [place.t.id]);
}
export function ScissorsOver({ desk, picked, all }: { desk: Desk; picked: readonly Target[]; all: readonly Target[] }) {
  const hover = useHover(desk);
  const place = hover && cutPlace(hover.p, picked, all, desk.view.k);
  const at = place && desk.screen(place.at);
  return (
    <>
      <PathMarks targets={picked} view={desk.view} />
      {at && <circle className="vector-knob is-still is-on" cx={at[0]} cy={at[1]} r="4" data-scissors-at />}
    </>
  );
}
