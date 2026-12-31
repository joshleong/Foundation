/** The points of an outline and every edit a person makes to them (vector/path.ts, vector/penLine.ts, vector/points.ts). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { outlineOf, readOutline, vectorPlaces, type VectorLoop, type VectorNode } from "@foundation/protocol";
import { addPoint, bendLeg, convert, curveThrough, cutAt, eighths, fitLine, gap, islands, joinEnds, kindOf, moved, moveHandle, nearestOn, onLeg, redraw, removePoints, reversed, setClosed, spot, toggle, type Pt } from "../src/vector/path";
import { finish, penSays } from "../src/vector/penLine";
import { countOf, cut, endsToJoin, handlesShown, hitOf, pointActs, targetsOf, type PointAt } from "../src/vector/points";

const circle = readOutline(outlineOf({ id: "o", type: "ellipse", at: 0, x: 0, y: 0, w: 200, h: 200 }))!;
const line = (...pts: Pt[]): VectorLoop => ({ closed: false, points: pts.map(([x, y]) => ({ x, y })) });
const box = (x: number, y: number, s: number): VectorLoop => ({ closed: true, points: [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }] });
/** places along an outline, to say two draw the same line */
const along = (l: VectorLoop, each = 20): Pt[] => l.points.flatMap((_, k) => (k + 1 < l.points.length || l.closed ? Array.from({ length: each }, (_, s) => onLeg(l, k, s / each)) : []));
const off = (from: VectorLoop, to: VectorLoop) => Math.max(...along(from).map((p) => nearestOn([to], p)!.far));
const near = (a: Pt, b: Pt, by = 1e-6) => assert.ok(gap(a, b) <= by, `${a} is not ${b}`);

test("the nearest place on a curve is on it, and a point put there leaves the line where it was", () => {
  const p = nearestOn(circle, [200, 170])!;
  assert.ok(Math.abs(gap(p.at, [100, 100]) - 100) < 0.05);
  const put = addPoint(circle, p);
  assert.equal(put.loops[0]!.points.length, 5);
  near(spot(put.loops[0]!.points[put.at[1]]!), p.at);
  assert.ok(off(circle[0]!, put.loops[0]!) < 1e-4, "the same line");
  assert.equal(kindOf(put.loops[0]!.points[put.at[1]]!) !== "corner", true);
  assert.equal(nearestOn(circle, [100, 100], 20), null, "nothing within reach");
  // a straight leg stays straight
  const s = addPoint([line([0, 0], [100, 0])], { loop: 0, leg: 0, t: 0.25 });
  assert.deepEqual(s.loops[0]!.points[1], { x: 25, y: 0 });
});

test("a point taken away leaves the line as near as one curve can be", () => {
  const put = addPoint(circle, nearestOn(circle, [200, 170])!);
  const back = removePoints(put.loops, [put.at]);
  assert.equal(back[0]!.points.length, 4);
  assert.ok(off(circle[0]!, back[0]!) < 0.2, "a point that wasn't needed costs nothing");
  assert.ok(off(circle[0]!, removePoints(circle, [[0, 1]])[0]!) < 5, "a quarter of a circle gone, the line within 5 of 200");
  assert.deepEqual(removePoints([box(0, 0, 10)], [[0, 1]])[0]!.points, [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], "straight stays straight");
  assert.deepEqual(removePoints([line([0, 0], [5, 5])], [[0, 1]]), [], "one point is no line");
});

test("corner, smooth, symmetric: and a smooth point stays smooth while its handle is pulled, until it is broken", () => {
  const l = [line([0, 0], [30, 30], [90, 0])];
  const smooth = convert(l, [[0, 1]], "smooth")[0]!.points[1]!;
  assert.equal(kindOf(smooth), "smooth");
  assert.equal(kindOf(convert(l, [[0, 1]], "symmetric")[0]!.points[1]!), "symmetric");
  assert.deepEqual(toggle([{ ...l[0]!, points: [l[0]!.points[0]!, smooth, l[0]!.points[2]!] }], [0, 1])[0]!.points[1], { x: 30, y: 30 });
  const all = [{ closed: false, points: [l[0]!.points[0]!, smooth, l[0]!.points[2]!] }];
  const long = gap(smooth.in!, spot(smooth));
  const pulled = moveHandle(all, [0, 1], "out", [30, 70])[0]!.points[1]!;
  near(pulled.in!, [30, 30 - long], 1e-9);
  const broken = moveHandle(all, [0, 1], "out", [30, 70], true)[0]!.points[1]!;
  assert.deepEqual(broken.in, smooth.in);
  assert.equal(kindOf(broken), "corner");
});

test("a curve follows the pointer where it is pressed; a straight leg goes whole", () => {
  for (const t of [0.1, 0.3, 0.5, 0.8]) {
    const from = onLeg(circle[0]!, 0, t);
    const bent = bendLeg(circle, 0, 0, t, 12, -7)[0]!;
    near(onLeg(bent, 0, t), [from[0] + 12, from[1] - 7], 1e-6);
    near(spot(bent.points[0]!), spot(circle[0]!.points[0]!));
    assert.notEqual(kindOf(bent.points[0]!), "corner", "its ends stay smooth");
  }
  assert.deepEqual(bendLeg([box(0, 0, 10)], 0, 0, 0.5, 3, 4)[0]!.points.slice(0, 3), [{ x: 3, y: 4 }, { x: 13, y: 4 }, { x: 10, y: 10 }]);
});

test("cut, join, close, turn round", () => {
  const open = cutAt(circle, [0, 2])!;
  assert.deepEqual([open.length, open[0]!.closed, open[0]!.points.length], [1, false, 5]);
  near(spot(open[0]!.points[0]!), spot(open[0]!.points[4]!));
  assert.ok(off(circle[0]!, open[0]!) < 1e-4);
  const shut = joinEnds(open, [0, 0], [0, 4])!;
  assert.deepEqual([shut.loops[0]!.closed, shut.loops[0]!.points.length], [true, 4], "ends that touch are one point again");
  assert.equal(cutAt([line([0, 0], [5, 0], [9, 0])], [0, 0]), null, "an end can't be cut");
  const two = cutAt([line([0, 0], [5, 0], [9, 0])], [0, 1])!;
  assert.deepEqual(two.map((l) => l.points.length), [2, 2]);
  // whichever ends are named, the line runs through both
  for (const [a, b, first, last] of [[1, 0, 0, 30], [0, 0, 10, 30], [1, 1, 0, 20], [0, 1, 10, 20]] as const) {
    const j = joinEnds([line([0, 0], [10, 0]), line([20, 0], [30, 0])], [0, a], [1, b])!;
    assert.equal(j.loops.length, 1);
    assert.deepEqual([j.loops[0]!.points[0]!.x, j.loops[0]!.points[3]!.x], [first, last]);
    assert.deepEqual(j.at.map((r) => r[1]), [1, 2]);
  }
  assert.deepEqual(reversed(reversed(circle[0]!)), circle[0]);
  assert.equal(setClosed([line([0, 0], [5, 5], [9, 0])], new Set([0]), true)[0]!.closed, true);
});

test("a drawn line is few curves within its tolerance; corners stay corners; a loop closes smoothly", () => {
  const wave = Array.from({ length: 200 }, (_, i): Pt => [i * 2, 60 * Math.sin(i / 32) + (i % 2 ? 0.4 : -0.4)]);
  const loose = fitLine(wave, 2);
  assert.ok(wave.every((p) => nearestOn([loose], p)!.far <= 2.05), "within 2 of the hand");
  assert.ok(loose.points.length <= 6, `${loose.points.length} points for two humps`);
  assert.ok(fitLine(wave, 0.6).points.length >= loose.points.length, "closer up it keeps more");
  const legs = [...Array.from({ length: 50 }, (_, i): Pt => [i * 2, 0]), ...Array.from({ length: 50 }, (_, i): Pt => [100, i * 2])];
  const corner = fitLine(legs, 2);
  assert.deepEqual([corner.points.length, kindOf(corner.points[1]!)], [3, "corner"]);
  near(spot(corner.points[1]!), [100, 0], 2.5);
  const ring = fitLine(Array.from({ length: 120 }, (_, i): Pt => [100 + 80 * Math.cos((i / 120) * 6.2832), 100 + 80 * Math.sin((i / 120) * 6.2832)]), 2, { closed: true });
  assert.ok(ring.closed && ring.points.length <= 6, `${ring.points.length}`);
  assert.ok(ring.points.every((p) => kindOf(p) !== "corner"), "no corner at the seam");
  assert.ok(along(ring).every((p) => Math.abs(gap(p, [100, 100]) - 80) < 2.5));
});

test("a stretch drawn again takes the place of what it runs along, and nothing else", () => {
  // over the top of the circle, dipping in
  const dent = Array.from({ length: 60 }, (_, i): Pt => { const x = 40 + i * 2; const top = 100 - Math.sqrt(1e4 - (x - 100) ** 2); return [x, top + 30 * Math.sin((i / 59) * Math.PI)]; });
  for (const hand of [dent, [...dent].reverse()]) {
    const got = redraw(circle, hand, 2, 10)!;
    assert.ok(got[0]!.closed);
    assert.ok(hand.every((p) => nearestOn(got, p)!.far < 3), "it goes where the hand went");
    for (const p of [[200, 100], [100, 200], [0, 100]] as Pt[]) assert.ok(nearestOn(got, p)!.far < 0.01, "the rest is as it was");
    assert.ok(nearestOn(got, [100, 0])!.far > 15, "the old stretch is gone");
  }
  assert.equal(redraw(circle, [[300, 0], [320, 10], [340, 0]], 2, 10), null);
  const l = redraw([line([0, 0], [100, 0], [200, 0])], Array.from({ length: 30 }, (_, i): Pt => [50 + i * 3, 20 * Math.sin((i / 29) * Math.PI)]), 1, 8)!;
  assert.deepEqual([l[0]!.closed, spot(l[0]!.points[0]!), spot(l[0]!.points[l[0]!.points.length - 1]!)], [false, [0, 0], [200, 0]]);
});

test("a curve through points passes through them all, smoothly but at its corners", () => {
  const pts: Pt[] = [[0, 0], [50, 40], [110, 10], [160, 60]];
  const gentle = curveThrough(pts.map((at) => ({ at })), false);
  assert.deepEqual(gentle.points.map(spot), pts);
  assert.ok(gentle.points.slice(1, -1).every((p) => kindOf(p) !== "corner"));
  // four points of a circle make the circle
  const round = curveThrough([[200, 100], [100, 200], [0, 100], [100, 0]].map((p) => ({ at: p as Pt })), true);
  assert.ok(along(round).every((p) => Math.abs(gap(p, [100, 100]) - 100) < 0.1));
  const sharp = curveThrough(pts.map((at, i) => ({ at, corner: i === 1 })), false);
  assert.equal(kindOf(sharp.points[1]!), "corner");
  assert.deepEqual(curveThrough([{ at: [0, 0] }, { at: [9, 9] }], false).points, [{ x: 0, y: 0 }, { x: 9, y: 9 }]);
});

test("pieces are told apart, a hole with what it is in", () => {
  const got = islands([box(0, 0, 100), box(20, 20, 40), box(30, 30, 5), box(200, 0, 10), box(300, 0, 0.01)], 0.01);
  assert.deepEqual(got.map((g) => g.map((l) => l.points[0]!.x)), [[0, 20], [200], [30]]);
});

test("Shift keeps an eighth of a turn", () => {
  near(eighths([0, 0], [10, 1]), [10, 0], 1e-9);
  near(eighths([0, 0], [10, 8]), [9, 9], 1e-9);
});

// ---------- in a drawing

const path = (id: string, at: number, d: string, more: Partial<VectorNode> = {}): VectorNode => ({ id, type: "path", at, x: 0, y: 0, w: 100, h: 100, d, ...more });
const see = (nodes: VectorNode[], ids?: string[]) => targetsOf(nodes, vectorPlaces(nodes), ids);
const act = (id: string) => pointActs.find((a) => a.id === id)!;
let count = 0;
const with_ = { fresh: () => `new${count++}`, engine: null as never };
const loopsOf = (n: VectorNode) => moved(readOutline(outlineOf(n))!, [n.m?.[0] ?? 1, n.m?.[1] ?? 0, n.m?.[2] ?? 0, n.m?.[3] ?? 1, n.x, n.y]);

test("points are where the shape stands, through its group's turn; what is locked, hidden or a plugin's has none", () => {
  const nodes: VectorNode[] = [
    { id: "g", type: "group", at: 0, x: 100, y: 0, w: 0, h: 0, m: [0, 1, -1, 0] },
    path("a", 0, "M0 0L10 0", { in: "g" }),
    path("shut", 1, "M0 0L10 0", { locked: true }),
    { id: "m", type: "group", at: 2, x: 0, y: 0, w: 0, h: 0, made: { by: "foundation.repeat", v: 1, with: {} } },
    path("dot", 0, "M0 0L10 0", { in: "m" }),
  ];
  const all = see(nodes);
  assert.deepEqual(all.map((t) => t.id), ["a"]);
  assert.deepEqual(all[0]!.loops[0]!.points.map(spot), [[100, 0], [100, 10]]);
  assert.equal(see(nodes, ["g"])[0], all[0], "an unchanged shape is read once");
});

test("the pen says what a press will do, and a finished line joins what it met", () => {
  const nodes = [path("a", 0, "M0 0L50 0L100 0"), path("b", 1, "M200 0L300 0L300 50", { fills: [{ kind: "solid", color: "#325bb4" }] })];
  const all = see(nodes);
  const a = all.slice(0, 1);
  const says = (p: Pt, line: Parameters<typeof penSays>[1] = null, alt = false) => penSays(p, line, a, all, 1, alt).kind;
  assert.deepEqual([says([25, 2]), says([50, 1]), says([50, 1], null, true), says([100, 1]), says([25, 40]), says([250, 0])], ["add", "remove", "convert", "carry", "new", "new"]);
  const l = { points: [{ x: 0, y: 90 }, { x: 60, y: 90 }] };
  assert.deepEqual([says([0, 91], l), says([60, 91], l), says([200, 1], l), says([25, 2], l)], ["close", "corner", "join", "new"]);
  const look = () => path("fresh", 9, "");
  const joined = finish(nodes, vectorPlaces(nodes), { points: loopsOf(nodes[0]!)[0]!.points, from: { id: "a", loop: 0, had: 3 } }, { into: { id: "b", loop: 0, point: 2 } }, look)!;
  assert.deepEqual([joined.id, joined.change.drop], ["a", ["b"]]);
  assert.deepEqual(loopsOf(joined.change.put[0]!)[0]!.points.map(spot), [[0, 0], [50, 0], [100, 0], [300, 50], [300, 0], [200, 0]]);
  const met = finish(nodes, vectorPlaces(nodes), l, { into: { id: "b", loop: 0, point: 0 } }, look)!;
  assert.deepEqual([met.id, loopsOf(met.change.put[0]!)[0]!.points.length], ["b", 5]);
  assert.equal(finish(nodes, vectorPlaces(nodes), { points: [{ x: 1, y: 1 }] }, {}, look), null);
});

test("a press finds a point before a handle before the line; neighbours show the handles that face a picked point", () => {
  const nodes: VectorNode[] = [{ id: "o", type: "ellipse", at: 0, x: 0, y: 0, w: 200, h: 200 }];
  const t = see(nodes);
  const at: PointAt[] = [{ id: "o", loop: 0, point: 0 }];
  assert.deepEqual(handlesShown(t, at).map((h) => `${h.point}${h.side}`).sort(), ["0in", "0out", "1in", "3out"]);
  assert.equal(hitOf(t, at, [201, 101], 1)!.kind, "point");
  assert.equal(hitOf(t, at, [200, 155], 1)!.kind, "handle");
  assert.equal(hitOf(t, [], [200, 155], 1)?.kind, undefined, "a handle that doesn't show can't be pressed");
  assert.equal(hitOf(t, at, [172, 171], 1)!.kind, "leg");
  assert.equal(hitOf(t, at, [100, 100], 1), null);
});

test("what the bar does to picked points: join two paths, bring together, cut in two, turn round, take away", async () => {
  const nodes = [path("a", 0, "M0 0L100 0"), path("b", 1, "M100 50L200 50L200 0", { name: "Front" })];
  const t = see(nodes);
  const p = (id: string, point: number): PointAt => ({ id, loop: 0, point });
  const j = (await act("join").run(nodes, t, [p("a", 1), p("b", 0)], with_))!;
  assert.deepEqual([j.change.put[0]!.name, j.change.drop], ["Front", ["a"]], "the front one's look");
  assert.equal(countOf(loopsOf(j.change.put[0]!)), 5);
  assert.deepEqual(endsToJoin(t, []), [p("a", 1), p("b", 0)], "with no point picked, the nearest ends");
  assert.equal(act("join").enabled(t, [p("b", 1), p("a", 0)]), false, "a middle point has nothing to join");
  const m = (await act("average").run(nodes, t, [p("a", 1), p("b", 0)], with_))!;
  assert.deepEqual(m.change.put.map((n) => loopsOf(n)[0]!.points.map(spot)), [[[0, 0], [100, 25]], [[100, 25], [200, 50], [200, 0]]]);
  const c = (await act("cut").run(nodes, t, [p("b", 1)], with_))!;
  assert.equal(c.change.put.length, 2);
  assert.ok(c.change.put[1]!.at > 1 && c.change.put[0]!.id === "b", "the first keeps its place, the second is just in front");
  const r = (await act("reverse").run(nodes, t, [p("b", 0)], with_))!;
  assert.deepEqual([loopsOf(r.change.put[0]!)[0]!.points.map(spot)[0], r.at[0]!.point], [[200, 0], 2]);
  const gone = (await act("remove").run(nodes, t, [p("a", 0)], with_))!;
  assert.deepEqual(gone.change.drop, ["a"]);
  // a closed one cut at two places is two shapes, together the same line
  const ring: VectorNode[] = [{ id: "o", type: "ellipse", at: 0, x: 0, y: 0, w: 200, h: 200 }];
  const two = cut(ring, see(ring)[0]!, [[0, 3], [0, 1]], with_.fresh)!;
  assert.deepEqual(two.change.put.map((n) => countOf(loopsOf(n))), [3, 3]);
  assert.ok(two.change.put.every((n) => along(loopsOf(n)[0]!).every((q) => Math.abs(gap(q, [100, 100]) - 100) < 0.05)));
});
