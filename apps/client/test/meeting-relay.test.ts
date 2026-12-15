import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { receiveRelay, type RelayPacket } from "../src/lib/meetingRelay";

test("relay drops early deltas, oversize VP8 frames and late packets before starting a decoder", () => {
  const errors: string[] = [];
  const receiver = receiveRelay(() => assert.fail("unexpected media"), (error) => errors.push(error));
  const delta: RelayPacket = { kind: "video", key: false, time: 0, data: "AQ==" };
  receiver.push(delta);
  receiver.push({ ...delta, key: true, data: Buffer.from([0, 0, 0, 157, 1, 42, 128, 7, 56, 4]).toString("base64") });
  receiver.push({ ...delta, kind: "audio", data: "A".repeat(180004) });
  receiver.stop();
  receiver.stop();
  receiver.push({ ...delta, kind: "audio" });
  assert.deepEqual(errors, []);
});

// Set FOUNDATION_RELAY_SMOKE=1 with Playwright Chromium installed. No devices or network needed.
test("VP8 and Opus loop back through live tracks and respect mute and stop", {
  skip: process.env.FOUNDATION_RELAY_SMOKE !== "1",
}, async () => {
  const require = createRequire(import.meta.url);
  const { chromium }: typeof import("@playwright/test") = require("@playwright/test");
  const { buildSync }: typeof import("esbuild") = require("esbuild");
  const script = buildSync({
    entryPoints: [fileURLToPath(new URL("../src/lib/meetingRelay.ts", import.meta.url))],
    bundle: true, write: false, format: "iife", globalName: "relay",
  }).outputFiles[0].text;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: "<button>Join</button>" }));
    await page.goto("http://localhost:1430/");
    await page.addScriptTag({ content: script });
    await page.click("button");
    const result = await page.evaluate(async () => {
      const { relay } = window as Window & { relay: typeof import("../src/lib/meetingRelay") };
      const context = new AudioContext();
      const mic = context.createMediaStreamDestination();
      const tone = context.createOscillator();
      tone.connect(mic);
      tone.start();
      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext("2d")!;
      const timer = setInterval(() => {
        ctx.fillStyle = "hsl(" + (performance.now() / 10) % 360 + " 80% 50%)";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }, 50);
      const local = new MediaStream([...canvas.captureStream(20).getVideoTracks(), ...mic.stream.getAudioTracks()]);
      const video = document.createElement("video");
      video.muted = true;
      document.body.append(video);
      const analyser = context.createAnalyser();
      const errors: string[] = [];
      let remote = new MediaStream();
      const receiver = relay.receiveRelay((stream) => {
        if (!remote.getAudioTracks().length && stream.getAudioTracks().length)
          context.createMediaStreamSource(stream).connect(analyser);
        remote = stream;
        video.srcObject = stream;
        void video.play().catch(() => {});
      }, (message) => errors.push(message));
      const count = { video: 0, audio: 0, key: 0 };
      const stop = relay.sendRelay(local, (packet) => {
        if (packet.time < 0 || !Number.isSafeInteger(packet.time) || packet.data.length > 180000)
          errors.push("Invalid packet at " + packet.time);
        count[packet.kind]++;
        if (packet.kind === "video" && packet.key) count.key++;
        receiver.push(packet);
      }, (message) => errors.push(message));
      let level = 0;
      const samples = new Float32Array(1024);
      for (let i = 0; i < 50; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        analyser.getFloatTimeDomainData(samples);
        level = Math.max(level, ...samples);
        if (level > 0.01 && count.key >= 2 && video.getVideoPlaybackQuality().totalVideoFrames >= 4) break;
      }
      const dimensions = [video.videoWidth, video.videoHeight];
      const frames = video.getVideoPlaybackQuality().totalVideoFrames;
      local.getTracks().forEach((track) => { track.enabled = false; });
      const before = { ...count };
      await new Promise((resolve) => setTimeout(resolve, 300));
      const muted = { ...count };
      local.getTracks().forEach((track) => { track.enabled = true; });
      await new Promise((resolve) => setTimeout(resolve, 500));
      stop();
      receiver.stop();
      const after = { ...count };
      await new Promise((resolve) => setTimeout(resolve, 100));
      const retained = local.getTracks().every((track) => track.readyState === "live");
      local.getTracks().forEach((track) => track.stop());
      clearInterval(timer);
      tone.stop();
      await context.close();
      return { errors, dimensions, frames, level, before, muted, after, count, retained,
        states: remote.getTracks().map((track) => track.readyState) };
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.dimensions, [640, 360]);
    assert.ok(result.level > 0.01 && result.frames >= 4 && result.before.key >= 2);
    assert.deepEqual(result.muted, result.before);
    assert.ok(result.after.audio > result.before.audio && result.after.video > result.before.video);
    assert.deepEqual(result.after, result.count);
    assert.ok(result.retained);
    assert.deepEqual(result.states, ["ended", "ended"]);
  } finally {
    await browser.close();
  }
});
