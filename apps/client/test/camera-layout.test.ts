import { test } from "node:test";
import assert from "node:assert/strict";
import { positions, videoLayout, type Position } from "../src/capture/videoLayout";

test("every camera position fits the actual recording, including narrow regions and portrait cameras", () => {
  for (const [width, height] of [[1920, 1080], [360, 640], [12, 12], [2000, 64]]) {
    for (const [cw, ch] of [[640, 360], [480, 640], [1280, 960]]) {
      for (const position of Object.keys(positions) as Position[]) {
        const output = videoLayout(width, height, cw, ch, position);
        const { screen, camera } = output;
        for (const r of [screen, camera]) {
          assert.ok(r.w > 0 && r.h > 0);
          assert.ok(r.x >= -1e-8 && r.y >= -1e-8 && r.x + r.w <= output.width + 1e-8 && r.y + r.h <= output.height + 1e-8);
        }
        assert.ok(Math.abs(camera.w - camera.h * cw / ch) < 2);
        assert.ok(Math.abs(screen.w - screen.h * width / height) < 2);
        if (position === "beside") {
          assert.equal(screen.w, camera.x);
          assert.equal(screen.h, camera.h);
          assert.equal(camera.x + camera.w, output.width);
        } else {
          assert.deepEqual(screen, { x: 0, y: 0, w: width, h: height });
          assert.equal(camera.x > width / 2, position.endsWith("right"));
          assert.equal(camera.y > height / 2, position.startsWith("bottom"));
          const small = videoLayout(width, height, cw, ch, position, "Small");
          const large = videoLayout(width, height, cw, ch, position, "Large");
          assert.ok(small.camera.w < camera.w && large.camera.w > camera.w);
        }
      }
    }
  }
});

test("a side-by-side clip uses both halves and fits the encoder", () => {
  const fit = videoLayout(3840, 2160, 1280, 720, "beside");
  assert.deepEqual([fit.width, fit.height], [3840, 1080]);
  assert.deepEqual(fit.screen, { x: 0, y: 0, w: 1920, h: 1080 });
  assert.deepEqual(fit.camera, { x: 1920, y: 0, w: 1920, h: 1080 });
});
