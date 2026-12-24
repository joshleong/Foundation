/**
 * Aiming a camera that can move (lib/cameraMove.ts), on a fake track with an Insta360 Link 2's own numbers (read
 * from one on 2026-12-22): what counts as movable, places kept inside what the camera can do, a drag that never
 * queues, a nudge that is smaller when zoomed in, and its own tracking ended before it is aimed by hand.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { CameraMover, moverOf, rangeOf, snap } from "../src/lib/cameraMove";

const LINK = { pan: { min: -522000, max: 522000, step: 3600 }, tilt: { min: -324000, max: 360000, step: 3600 }, zoom: { min: 100, max: 400, step: 1 } };

function camera(caps: object = LINK, at: Record<string, number> = { pan: 0, tilt: 0, zoom: 100 }) {
  const sent: Array<Record<string, number>> = [];
  const gate: { hold: Promise<void> | null; fail: string | null } = { hold: null, fail: null };
  const track = {
    kind: "video",
    label: "Insta360 Link 2 (2e1a:4c04)",
    getCapabilities: () => caps,
    getSettings: () => ({ ...at }),
    applyConstraints: async (c: { advanced: Array<Record<string, number>> }) => {
      sent.push(c.advanced[0]);
      await gate.hold;
      if (gate.fail) throw Object.assign(new Error(gate.fail), { name: gate.fail });
      Object.assign(at, c.advanced[0]);
    },
  } as unknown as MediaStreamTrack;
  return { track, sent, gate, at };
}
const still = { followOf: async () => null, setFollow: async (_l: string, on: boolean) => on };
const mover = (track: MediaStreamTrack, native = still) => new CameraMover(track, rangeOf(track)!, native);

test("a camera that can't move has no mover; one that only zooms has zoom alone", () => {
  assert.equal(moverOf(camera({ width: { min: 1, max: 1920 } }, {}).track), null);
  // it says it could, but the person didn't let Foundation move it: no position, so no controls
  assert.equal(rangeOf(camera(LINK, {}).track), null);
  assert.equal(rangeOf(camera({ pan: {}, zoom: { min: 1, max: 1, step: 0 } }, { pan: 0, zoom: 1 }).track), null);
  assert.deepEqual(Object.keys(rangeOf(camera({ zoom: LINK.zoom }, { zoom: 100 }).track)!), ["zoom"]);
  assert.equal(moverOf({ kind: "video", getSettings: () => ({}) } as unknown as MediaStreamTrack), null);
  assert.equal(moverOf(undefined), null);
});

test("one mover for one track, wherever it is drawn", () => {
  const { track } = camera();
  assert.equal(moverOf(track), moverOf(track));
});

test("a place outside what the camera can do is the nearest one inside it", async () => {
  assert.equal(snap(5000, LINK.pan), 3600);
  const { track, sent } = camera();
  await mover(track).move({ pan: 9e9, tilt: -9e9, zoom: 9000 });
  assert.deepEqual(sent, [{ pan: 522000, tilt: -324000, zoom: 400 }]);
  await mover(track).move({ pan: Number.NaN });
  assert.equal(sent.length, 1);
});

test("a drag never queues: while the camera is on its way the latest place wins", async () => {
  const { track, sent, gate } = camera();
  const m = mover(track);
  let go!: () => void;
  gate.hold = new Promise((r) => (go = r));
  const first = m.move({ pan: 3600 });
  for (let i = 2; i <= 50; i++) void m.move({ pan: 3600 * i });
  void m.move({ tilt: 7200 });
  assert.equal(m.snapshot().at.pan, 180000, "the controls show where it is going at once");
  go();
  await first;
  assert.deepEqual(sent, [{ pan: 3600 }, { pan: 180000, tilt: 7200 }]);
});

test("a nudge is about 3°, and smaller when zoomed in; Centre looks ahead, zoomed out", async () => {
  const { track, sent } = camera();
  const m = mover(track);
  await m.nudge(1, 0);
  await m.nudge(0, -1);
  assert.deepEqual(sent.splice(0), [{ pan: 10800 }, { tilt: -10800 }]);
  await m.move({ zoom: 300 });
  assert.equal(m.times, 3);
  await m.nudge(1, 0);
  assert.deepEqual(sent.splice(0), [{ zoom: 300 }, { pan: 14400 }]);
  await m.centre();
  assert.deepEqual(sent, [{ pan: 0, tilt: 0, zoom: 100 }]);
});

test("a camera whose numbers have no 0 centres in the middle", async () => {
  const { track, sent } = camera({ pan: { min: 100, max: 400, step: 1 } }, { pan: 100 });
  await mover(track).centre();
  assert.deepEqual(sent, [{ pan: 250 }]);
});

test("aiming by hand ends its own tracking first; zooming leaves it on", async () => {
  const { track, sent } = camera();
  const log: string[] = [];
  const m = mover(track, { followOf: async () => true, setFollow: async (_l, on) => (log.push(`follow ${on}, sent ${sent.length}`), on) });
  await Promise.resolve();
  assert.equal(m.snapshot().follow, true);
  await m.move({ zoom: 200 });
  assert.deepEqual(log, []);
  await m.nudge(1, 0);
  assert.deepEqual(log, ["follow false, sent 1"]);
  assert.equal(m.snapshot().follow, false);
});

test("a move the camera refuses says so and goes back to where it is; the next one can work", async () => {
  const { track, gate } = camera();
  const m = mover(track);
  gate.fail = "NotAllowedError";
  await m.move({ pan: 36000 });
  assert.equal(m.snapshot().at.pan, 0);
  assert.match(m.snapshot().error!, /isn't letting/);
  gate.fail = null;
  await m.move({ pan: 36000 });
  assert.equal(m.snapshot().at.pan, 36000);
  assert.equal(m.snapshot().error, null);
});
