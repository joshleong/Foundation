import { test } from "node:test";
import assert from "node:assert/strict";
import { followGridVideo } from "../src/lib/gridVideo";
import { camera, FAR_ZOOM, publishCamera } from "../src/state/camera";
import { placePicture } from "../src/lib/mediaStack";
import { snapLodTier } from "../src/lib/imageCache";

test("autoplay respects visibility, zoom, mute changes and cleanup without replaying on every camera frame", () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const before = camera.scale;
  const zoom = (scale: number) => publishCamera(0, 0, scale, null);
  const calls: string[] = [];
  const clip = {
    muted: false, paused: true,
    async play() { this.paused = false; calls.push("play"); },
    pause() { this.paused = true; calls.push("pause"); },
  };
  const video = clip as unknown as HTMLVideoElement;
  let stop: (() => void) | undefined;
  try {
    Object.defineProperty(globalThis, "document", { value: page, configurable: true });
    zoom(1);
    followGridVideo(video, true, true, false);
    assert.equal(clip.muted, true);
    assert.deepEqual(calls, []);
    stop = followGridVideo(video, true, true, true);
    zoom(0.9);
    zoom(0.8);
    zoom(FAR_ZOOM / 2);
    stop?.();
    stop = followGridVideo(video, true, false, true);
    assert.equal(clip.muted, false);
    assert.deepEqual(calls, ["play", "pause"]);
    page.hidden = true;
    zoom(1);
    assert.equal(clip.paused, true);
    page.hidden = false;
    page.dispatchEvent(new Event("visibilitychange"));
    assert.equal(clip.paused, false);
    page.hidden = true;
    page.dispatchEvent(new Event("visibilitychange"));
    assert.equal(clip.paused, true);
    stop?.();
    page.hidden = false;
    page.dispatchEvent(new Event("visibilitychange"));
    zoom(0.1);
    zoom(1);
    assert.deepEqual(calls, ["play", "pause", "play", "pause"]);
  } finally {
    stop?.();
    zoom(before);
    if (oldDocument) Object.defineProperty(globalThis, "document", oldDocument);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

test("a cropped card needs enough source pixels for the visible detail", () => {
  const frame = { w: 500, h: 375 };
  const photo = { w: 4096, h: 3072 };
  const crop = { x: 0.5, y: 0.5, w: 0.25, h: 0.25 };
  const width = placePicture(frame, photo, crop, "cover").image.width;
  assert.equal(snapLodTier(width), 2048);
  assert.equal(snapLodTier(width * 2), "orig");
  assert.equal(snapLodTier(placePicture(frame, photo, undefined, "contain").image.width), 512);
});
