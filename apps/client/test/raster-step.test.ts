/**
 * The step the board is painted at when it is drawn small (state/camera.ts rasterStep, plan webkit-frames):
 * never below the zoom, 1 from 50 % up, and steady near a boundary.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { RASTER_STEPS, largeBoardStep, paintsScaledLayersInFull, rasterStep } from "../src/state/camera";

test("at 50 % and above the board is painted as before", () => {
  for (const z of [0.5, 0.61, 1, 2.4]) assert.equal(rasterStep(z, 1), 1);
  // and it comes back to 1 from any step
  for (const from of RASTER_STEPS) assert.equal(rasterStep(0.8, from), 1);
});

test("the step is never below the zoom, whatever it was", () => {
  for (const from of RASTER_STEPS) for (let z = 0.02; z < 3; z += 0.013) assert.ok(rasterStep(z, from) >= Math.min(z, 1), `zoom ${z} from ${from}`);
});

test("zooming out, it falls a step once the zoom is well under it", () => {
  assert.equal(rasterStep(0.46, 1), 1);
  assert.equal(rasterStep(0.44, 1), 0.5);
  assert.equal(rasterStep(0.18, 1), 0.25);
  assert.equal(rasterStep(0.1, 1), 0.125);
  assert.equal(rasterStep(0.03, 1), 0.125);
});

test("a zoom resting near a boundary doesn't flip the step back and forth", () => {
  let step = 1;
  const seen: number[] = [];
  for (const z of [0.52, 0.49, 0.51, 0.48, 0.5, 0.47, 0.52]) seen.push((step = rasterStep(z, step)));
  assert.deepEqual(seen, [1, 1, 1, 1, 1, 1, 1]);
  step = 0.5;
  for (const z of [0.24, 0.26, 0.23, 0.25, 0.27]) assert.equal((step = rasterStep(z, step)), 0.5);
});

test("while the camera moves, zooming in stays on its step until twice it, and takes the right one at rest", () => {
  assert.equal(rasterStep(0.4, 0.25, true), 0.25);
  assert.equal(rasterStep(0.5, 0.25, true), 0.25);
  assert.equal(rasterStep(0.51, 0.25, true), 1);
  assert.equal(rasterStep(0.4, 0.25), 0.5);
  // zooming out is the same moving or not: painting less is what keeps the gesture's frames
  assert.equal(rasterStep(0.18, 1, true), 0.25);
});

test("only WebKit takes the step: the Mac app and Safari, not Chrome, Edge or the Windows app", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  assert.equal(paintsScaledLayersInFull(mac), true);
  assert.equal(paintsScaledLayersInFull(`${mac} Version/26.0 Safari/605.1.15`), true);
  assert.equal(paintsScaledLayersInFull("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36"), false);
  assert.equal(paintsScaledLayersInFull("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0"), false);
  assert.equal(paintsScaledLayersInFull("Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0"), false);
  assert.equal(paintsScaledLayersInFull(""), false);
});

test("a board too large for Chromium to paint whole takes its step once the camera rests, and rises in a gesture only past twice it", () => {
  assert.equal(largeBoardStep(0.11, 1, true), 1, "zooming out keeps its frames");
  assert.equal(largeBoardStep(0.11, 1, false), 0.125);
  assert.equal(largeBoardStep(0.2, 0.125, true), 0.125, "soft while it moves");
  assert.equal(largeBoardStep(0.3, 0.125, true), 0.5);
  assert.equal(largeBoardStep(0.8, 0.125, false), 1);
});
