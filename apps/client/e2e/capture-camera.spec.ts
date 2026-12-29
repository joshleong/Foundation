/** Synthetic sources, real MediaRecorder, IndexedDB, thumbnail and WebM playback. */
import { test, expect, type Locator, type Page } from "@playwright/test";

async function setup(page: Page, denyFirst = false) {
  await page.addInitScript((deny) => {
    const tracks: MediaStreamTrack[] = [];
    Object.assign(window, { captureTracks: tracks });
    function source(deviceId?: string) {
      const canvas = document.createElement("canvas");
      canvas.width = deviceId ? 320 : 640;
      canvas.height = deviceId ? 180 : 360;
      const ctx = canvas.getContext("2d")!;
      const stream = canvas.captureStream(24);
      const [track] = stream.getVideoTracks();
      tracks.push(track);
      if (deviceId) {
        const settings = track.getSettings();
        track.getSettings = () => ({ ...settings, deviceId });
      }
      let x = 0;
      function paint() {
        if (track.readyState === "ended") return;
        ctx.fillStyle = deviceId === "room" ? "red" : deviceId ? "lime" : "blue";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        if (deviceId) {
          ctx.fillStyle = "white";
          ctx.fillRect((x += 6) % 300, 8, 20, 12);
          requestAnimationFrame(paint);
        } else if (x++ < 12) requestAnimationFrame(paint);
      }
      paint();
      return stream;
    }
    Object.assign(navigator.mediaDevices, {
      enumerateDevices: async () => ["room", "desk"].map((deviceId) => ({ kind: "videoinput", deviceId, label: deviceId + " camera" })),
      getDisplayMedia: async () => source(),
      getUserMedia: async (opts: { video: { deviceId?: { exact: string } } }) => {
        if (deny) {
          deny = false;
          throw new DOMException("Camera blocked", "NotAllowedError");
        }
        return source(opts.video.deviceId?.exact ?? "room");
      },
    });
  }, denyFirst);
  // the camera is what is checked here: no microphone, no computer's sound, no countdown
  await page.addInitScript(() => localStorage.setItem("foundation.record", JSON.stringify({ mic: false, sound: false, words: false, countdown: 0 })));
  await page.goto("/?rafshim#/design/cards");
  const board = page.locator("[data-capture-demo-board]");
  await board.scrollIntoViewIfNeeded();
  const press = (name: string) => board.getByRole("button", { name, exact: true }).click();
  const record = () => board.locator("[data-record]").click();
  const states = () => page.evaluate(() => (window as unknown as { captureTracks: MediaStreamTrack[] }).captureTracks.map((t) => t.readyState));
  return { board, press, record, states };
}

async function checkComposite(media: Locator, width: number, split = false) {
  const result = await media.evaluate(async (node, side) => {
    const el = node as HTMLVideoElement | HTMLImageElement;
    if (el instanceof HTMLVideoElement) {
      // a seek ends on a painted frame; play() can answer before there is one
      const seeked = new Promise((resolve) => el.addEventListener("seeked", resolve, { once: true }));
      el.currentTime = 0.5;
      await seeked;
    } else await el.decode();
    const c = document.createElement("canvas");
    c.width = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
    c.height = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(el, 0, 0);
    const pixel = (p: number) => Array.from(ctx.getImageData(c.width * p, c.height * p, 1, 1).data);
    return { size: [c.width, c.height], screen: pixel(0.4), camera: pixel(side ? 0.75 : 0.85) };
  }, split);
  expect(result.size).toEqual([width, width * 9 / (split ? 32 : 16)]);
  expect(result.screen[2]).toBeGreaterThan(200);
  expect(result.camera[split ? 1 : 0]).toBeGreaterThan(200);
  expect(result.camera[2]).toBeLessThan(50);
}

for (const split of [false, true]) {
  test(`a camera ${split ? "beside" : "over"} a still screen survives the saved video and thumbnail`, async ({ page }) => {
    const { board, press, record, states } = await setup(page);
    expect(await states()).toEqual([]);
    await press("Recording options");
    await press("Your camera, in recordings");
    const device = board.getByRole("combobox", { name: "Camera device" });
    await expect(device).toContainText("room camera");
    if (split) {
      await device.selectOption("desk");
      await board.getByRole("combobox", { name: "Camera position" }).selectOption("beside");
      await expect.poll(states).toEqual(["ended", "live"]);
    }
    await record();
    await expect(board.getByRole("button", { name: "Stop and keep" })).toBeVisible();
    await expect.poll(states).toEqual(split ? ["ended", "live", "live"] : ["live", "live"]);
    await page.waitForTimeout(800);
    await press("Pause");
    const paused = await board.locator("time").innerText();
    await page.waitForTimeout(1100);
    expect(await board.locator("time").innerText()).toBe(paused);
    await press("Resume");
    await page.waitForTimeout(800);
    await press("Stop and keep");
    await expect(board.locator('[data-talk-kind="video"]')).toBeVisible();
    await expect.poll(states).not.toContain("live");
    await page.reload();
    await board.getByRole("tab", { name: /Recordings/ }).click();
    await expect(board.locator(".clip-line")).toContainText("+ camera");
    await checkComposite(board.locator(".clip-face img"), 640, split);
    await board.locator(".clip-face").click();
    await checkComposite(board.locator(".ce-video"), split ? 1280 : 640, split);
    await expect(board.getByRole("link", { name: "Download the video" })).toHaveAttribute("download", /\.webm$/);
  });
}

test("denied camera blocks the take until recovery and discard releases both sources", async ({ page }) => {
  const { board, press, record, states } = await setup(page, true);
  await press("Recording options");
  await press("Your camera, in recordings");
  await expect(board.getByRole("alert")).toContainText("blocked");
  await expect(board.locator("[data-record]")).toBeDisabled();
  expect(await states()).toEqual([]);
  await press("Retry");
  await expect(board.getByLabel("Camera preview")).toBeVisible();
  await record();
  await press("Throw it away");
  await press("Throw it away?");
  await expect.poll(states).toEqual(["ended", "ended"]);
  await expect(board.locator("[data-record]")).toBeEnabled();
  await page.reload();
  await expect(board).toBeVisible();
  await expect(board.locator("[data-clip]")).toHaveCount(0);
});

test("unplugging the camera keeps the partial clip and stops the screen", async ({ page }) => {
  const { board, press, record, states } = await setup(page);
  await press("Recording options");
  await press("Your camera, in recordings");
  await record();
  await expect(board.getByRole("button", { name: "Stop and keep" })).toBeVisible();
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const [camera] = (window as unknown as { captureTracks: MediaStreamTrack[] }).captureTracks;
    camera.stop();
    camera.dispatchEvent(new Event("ended"));
  });
  await expect(board.getByRole("alert")).toContainText("Camera disconnected");
  await expect.poll(states).toEqual(["ended", "ended"]);
  await expect(board.locator('[data-talk-kind="video"]')).toBeVisible();
});
