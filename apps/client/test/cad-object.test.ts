/**
 * The CAD object's maths (cad/camera.ts, cad/section.ts, cad/stroke.ts, cad/view.ts): where the part is looked at from,
 * where it is cut and what the cut's outline is, a stroke as it is kept, and a kept view read back as untrusted.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { AXES, HOME, ISO, axisVec, ballOf, between, eyeOf, facing, fitted, lay, lookAlong, lookFrom, project, stand, turned, unturned, type AxisEnd, type Vec3 } from "../src/cad/camera";
import { CUT_MAX, CUT_MIN, clampCut, crossings, cutFacing, cutPlace, cutPlane } from "../src/cad/section";
import { keptStroke, nearLine, thinned } from "../src/cad/stroke";
import { parseView } from "../src/cad/view";
import { middleOf, pinOf, says, shifted, toward } from "../src/cad/move";

const ENDS: AxisEnd[] = ["+x", "+y", "+z", "-x", "-y", "-z"];
const near = (a: readonly number[], b: readonly number[], eps = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < eps);
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

test("standing a part up is a rotation: its axis goes up, nothing is mirrored, and lay undoes it", () => {
  for (const up of ENDS) {
    assert.ok(near(stand(up, axisVec(up)), [0, 1, 0]), `${up} stands up`);
    const [x, y, z] = [stand(up, [1, 0, 0]), stand(up, [0, 1, 0]), stand(up, [0, 0, 1])];
    assert.ok(near(cross(x, y), z), `${up} keeps the file right-handed`);
    const v: Vec3 = [0.3, -1.7, 2.2];
    assert.ok(near(lay(up, stand(up, v)), v), `${up} lays back`);
  }
});

test("turned and unturned are each other's way back, and the eye is what turns to face the screen", () => {
  const cam = { yaw: 0.9, pitch: -0.4 };
  for (const up of ENDS) {
    const v: Vec3 = [1.5, -0.25, 0.75];
    assert.ok(near(unturned(cam, up, turned(cam, up, v)), v));
    assert.ok(near(turned(cam, up, eyeOf(cam, up)), [0, 0, 1]));
  }
});

test("pressing an axis end looks from that side: that axis points at the eye", () => {
  for (const up of ENDS)
    for (const end of ENDS) {
      const seen = turned(lookAlong(up, end), up, axisVec(end));
      assert.ok(near(seen, [0, 0, 1], 1e-9), `${end} faces the eye when standing on ${up}: ${seen}`);
      assert.equal(facing(lookAlong(up, end), up), end);
    }
  // from above, the plan keeps its bearings: x runs right
  assert.ok(near(turned(lookAlong("+z", "+z"), "+z", [1, 0, 0]), [1, 0, 0]));
  // and a direction is looked from, whatever its length
  assert.deepEqual(lookFrom("+y", [0, 0, 5]), { yaw: 0, pitch: 0 });
});

test("the isometric corner shows the three axes at one length", () => {
  const lengths = AXES.map((a) => {
    const v = turned(ISO, "+z", axisVec(`+${a}`));
    return Math.hypot(v[0], v[1]);
  });
  for (const l of lengths) assert.ok(Math.abs(l - lengths[0]) < 1e-9, String(lengths));
});

test("a glide goes the short way round, and lands where it was going", () => {
  const a = { ...HOME, yaw: 3 };
  const b = { ...HOME, yaw: -3 };
  const half = between(a, b, 0.5);
  assert.ok(Math.abs(Math.abs(half.yaw) - Math.PI) < 0.01, `through the back, not the front: ${half.yaw}`);
  const end = between(a, b, 1);
  assert.ok(Math.abs(Math.cos(end.yaw) - Math.cos(-3)) < 1e-9 && Math.abs(Math.sin(end.yaw) - Math.sin(-3)) < 1e-9);
});

test("the frame: the middle of the part is the middle of the frame, and Fit fills it without cutting the part off", () => {
  const box = { min: [0, 0, 0] as Vec3, max: [120, 30, 10] as Vec3 };
  const ball = ballOf(box);
  for (const lens of [1, 0]) {
    const cam = { ...HOME, lens };
    const mid = project(cam, "+z", ball, 1.5, ball.centre);
    assert.ok(near([mid.x, mid.y], [0.5, 0.5], 1e-9));
    const fit = fitted(cam, "+z", box, 1.5);
    assert.ok(fit.zoom > 1, "a long thin part gets closer");
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => project(fit, "+z", ball, 1.5, [i & 1 ? 120 : 0, i & 2 ? 30 : 0, i & 4 ? 10 : 0]));
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    assert.ok(Math.min(...xs) > 0.02 && Math.max(...xs) < 0.98 && Math.min(...ys) > 0.02 && Math.max(...ys) < 0.98, `inside the frame (${lens ? "perspective" : "parallel"})`);
    assert.ok(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) > 0.8, "and filling it");
  }
});

test("a cut: where it is, which side stays, and turned on it faces the eye", () => {
  const box = { min: [-10, 0, 5] as Vec3, max: [30, 20, 15] as Vec3 };
  const cut = { axis: "x" as const, at: 0.25, flip: false, fill: true };
  assert.deepEqual(cutPlace(cut, box), { at: 0, along: 10, whole: 40 });
  const keep = (c: typeof cut, p: Vec3) => {
    const { normal, constant } = cutPlane(c, box);
    return normal[0] * p[0] + normal[1] * p[1] + normal[2] * p[2] + constant >= 0;
  };
  assert.equal(keep(cut, [-5, 10, 10]), true);
  assert.equal(keep(cut, [5, 10, 10]), false);
  assert.equal(keep({ ...cut, flip: true }, [5, 10, 10]), true);
  assert.equal(clampCut(-1), CUT_MIN);
  assert.equal(clampCut(2), CUT_MAX);
  // looked at from +x, the +x half goes, so the face is toward the eye; from −x, the other half
  assert.equal(cutFacing("x", lookAlong("+z", "+x"), "+z").flip, false);
  assert.equal(cutFacing("x", lookAlong("+z", "-x"), "+z").flip, true);
});

test("the cut's outline: a box crossed half way is a closed square", () => {
  // a unit cube's twelve triangles
  const p = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]];
  const index = quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
  const segs = crossings(p.flat(), index, [0, 0, -1], 0.5);
  // the four side faces, two triangles each, one segment a triangle
  assert.equal(segs.length / 6, 8);
  for (let i = 2; i < segs.length; i += 3) assert.ok(Math.abs(segs[i] - 0.5) < 1e-12);
  let length = 0;
  for (let i = 0; i < segs.length; i += 6) length += Math.hypot(segs[i + 3] - segs[i], segs[i + 4] - segs[i + 1]);
  assert.ok(Math.abs(length - 4) < 1e-9, `the square's perimeter: ${length}`);
  // a plane past the part crosses nothing
  assert.deepEqual(crossings(p.flat(), index, [0, 0, 1], 3), []);
});

test("a stroke is thinned to the points that make its line, and kept short whatever was drawn", () => {
  const line = Array.from({ length: 200 }, (_, i) => [i, 0, 0]).flat();
  assert.deepEqual(thinned(line, 0.01), [0, 0, 0, 199, 0, 0]);
  const zig = Array.from({ length: 5000 }, (_, i) => [i * 0.01, Math.sin(i * 0.37) * 0.3, Math.cos(i * 0.11)]).flat();
  const kept = keptStroke(zig, 25);
  assert.ok(kept.length <= 400 * 3 && kept.length % 3 === 0, String(kept.length));
  assert.ok(kept.every((v) => Number.isFinite(v)));
  assert.ok(nearLine(5, 3, [{ x: 0, y: 0 }, { x: 10, y: 0 }]) === 3);
});

test("a kept view is read as untrusted: what isn't one is the default", () => {
  assert.deepEqual(parseView(null), parseView("not json"));
  const v = parseView(JSON.stringify({ cam: { yaw: 1, pitch: 9, zoom: 99, panX: 0, panY: 0, lens: 0.2 }, up: "+z", cut: { axis: "q", at: 0.5 }, notesOff: "yes" }));
  assert.equal(v.up, "+z");
  assert.equal(v.cut, null);
  assert.equal(v.notesOff, false);
  assert.ok(v.cam.pitch <= Math.PI / 2 && v.cam.zoom <= 12 && v.cam.lens === 0);
  assert.equal(parseView(JSON.stringify({ up: "+w" })).up, null);
  const cut = parseView(JSON.stringify({ cut: { axis: "y", at: 7, flip: true } })).cut;
  assert.deepEqual(cut, { axis: "y", at: CUT_MAX, flip: true, fill: true });
});

test("a drawn note moves whole: every point by one step, toward the eye along it, and keeps what it says", () => {
  const n = { id: "a", kind: "ink" as const, on: "surface" as const, ink: "rose" as const, points: [0, 0, 0, 10, 0, 0, 10, 5, 0], from: [0, 0, 1] as Vec3, text: "Chamfer", by: "Ada", at: 1 };
  const m = shifted(n, [1, 2, 3]);
  assert.deepEqual(m.points, [1, 2, 3, 11, 2, 3, 11, 7, 3]);
  assert.equal(m.text, "Chamfer");
  assert.deepEqual(n.points, [0, 0, 0, 10, 0, 0, 10, 5, 0], "the note itself is left as it was");
  assert.deepEqual(toward([0, 0, 1], 50, 0.03), [0, 0, 1.5]);
  assert.deepEqual(toward([0, 0, 1], 50, -0.03), [-0, -0, -1.5]);
  assert.deepEqual(middleOf(n), [5, 2.5, 0]);
  assert.deepEqual(pinOf(n), [10, 5, 0], "a stroke says it at its end");
  assert.equal(says(n), true);
  assert.equal(says({ ...n, text: undefined }), false);
  assert.equal(says({ ...n, text: undefined, voice: { fileId: "f", ms: 900, mime: "audio/webm" } }), true);
});
