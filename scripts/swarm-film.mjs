#!/usr/bin/env node
/**
 * Film a stage's grid while a swarm builds it, or afterwards (scripts/swarm-stage.mjs; docs/grids/README.md).
 *
 *   node scripts/swarm-film.mjs <name> --out <folder> [--minutes M]
 *   node scripts/swarm-film.mjs <name> --out <folder> --replay [--minutes M] [--day]
 *
 * --replay films the build played back ("Watch the build", docs/timeline.md) at 1920×1080 over M minutes (3; 0.25 to
 * 15): it opens `?board=…&watch=build&minutes=M`, records from the first moment of the playing to the last, and leaves
 * `<out>/<name>-replay.mp4` (H.264, 30 fps, no sound; a .webm in VP9 where ffmpeg has no x264) and a still of the end.
 * The frames are the browser's own, each at the time it was drawn, so a slow machine drops frames and never time.
 *
 * Without --replay it films live:
 *
 * Opens the stage's grid in a headless Chromium at 1280×800 as the stage's watcher (dev sign-in; a viewer of the
 * grid, so the film can't change it), records until `<data>/stop` appears or M minutes pass (10 by default), and
 * frames the whole grid every few seconds so new sections come into view. Then it takes a still in night and in day
 * and leaves `<out>/<name>.webm`, `<out>/<name>-night.png` and `<out>/<name>-day.png`.
 *
 * Size: Playwright records at about 1.4 Mbit/s (a minute is about 10 MB). A film over 8 MB is encoded again with
 * ffmpeg (FFMPEG names it; else the one Playwright installed beside its browsers, which has VP9; else `ffmpeg` on the
 * PATH): VP9, no sound, 15 fps, at the bitrate that aims at 6 MB over its length (at most 600 kbit/s).
 * Without ffmpeg the film is left as recorded and the script says it is too large.
 */
import { chromium } from "@playwright/test";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, closeSync, mkdtempSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, readSync, writeSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

const win = process.platform === "win32";
const name = process.argv[2];
const arg = (flag, fallback) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const outArg = arg("--out");
if (!name || name.startsWith("--") || !outArg) {
  console.error("usage: node scripts/swarm-film.mjs <name> --out <folder> [--minutes M] [--replay [--day]]");
  process.exit(2);
}
const replay = process.argv.includes("--replay");
const minutes = Number(arg("--minutes", replay ? "3" : "10")) || (replay ? 3 : 10);
if (replay && !(minutes >= 0.25 && minutes <= 15)) {
  console.error("--minutes: a replay plays over 0.25 to 15 minutes");
  process.exit(2);
}
const out = resolve(outArg);
const data = join(resolve(process.env.FOUNDATION_SWARM_DATA || (win ? "C:\\Dev\\foundation-swarm-data" : join(homedir(), "foundation-swarm-data"))), name);
const stageFile = join(data, "stage.json");
if (!existsSync(stageFile)) {
  console.error(`No stage ${name}: start it first (node scripts/swarm-stage.mjs ${name})`);
  process.exit(2);
}
const stage = JSON.parse(readFileSync(stageFile, "utf8"));
if (!stage.pids) {
  console.error(`The stage ${name} isn't running`);
  process.exit(2);
}
if (replay) {
  await filmReplay();
  process.exit(0);
}
const MAX_BYTES = 8 * 1024 * 1024;
const stopFile = join(data, "stop");
rmSync(stopFile, { force: true });
mkdirSync(out, { recursive: true });
const videoDir = mkdtempSync(join(tmpdir(), "swarm-film-"));

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, colorScheme: "dark", recordVideo: { dir: videoDir, size: { width: 1280, height: 800 } } });
const signed = await context.request.post(`${stage.client}/auth/dev`, { headers: { origin: stage.client }, data: { email: stage.watcher.email, name: stage.watcher.name } });
if (!signed.ok()) throw new Error(`dev sign-in for the watcher: ${signed.status()} ${await signed.text()}`);
// a clean floor: no side pane, no tabs, no search
await context.addInitScript(() => localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false })));
const page = await context.newPage();
const began = Date.now();
await page.goto(`${stage.client}/?board=${encodeURIComponent(stage.board)}`);
const waitLive = () =>
  page.waitForFunction(() => {
    const w = window;
    return !!w.__foundation && Object.keys(w.__foundation.getState().sections).length > 0 && w.__foundationBoard?.()?.status === "live";
  }, undefined, { timeout: 60_000 });
await waitLive();
const frameAll = () => page.evaluate(() => window.__foundation.setState({ snapRequest: { kind: "all", whole: true, nonce: Math.random() } }));
console.log(`Filming ${stage.grid} until ${stopFile} appears or ${minutes} min pass…`);
const until = Date.now() + minutes * 60_000;
while (Date.now() < until && !existsSync(stopFile)) {
  await frameAll();
  await page.waitForTimeout(3000);
}
await frameAll();
await page.waitForTimeout(2500);
await page.screenshot({ path: join(out, `${name}-night.png`) });
// day: the theme is read when the page loads
await page.emulateMedia({ colorScheme: "light" });
await page.reload();
await waitLive();
await page.waitForTimeout(1500);
await frameAll();
await page.waitForTimeout(2500);
await page.screenshot({ path: join(out, `${name}-day.png`) });
const seconds = (Date.now() - began) / 1000;
const video = page.video();
await context.close();
await browser.close();
const recorded = await video.path();
const webm = join(out, `${name}.webm`);
rmSync(webm, { force: true });
renameSync(recorded, webm);
rmSync(videoDir, { recursive: true, force: true });

async function filmReplay() {
  const W = 1920;
  const H = 1080;
  const FPS = 30;
  mkdirSync(out, { recursive: true });
  const dir = mkdtempSync(join(tmpdir(), "swarm-film-"));
  // drawn on the machine's own graphics card where there is one: a large grid is many layers
  const browser = await chromium.launch({ headless: true, args: ["--use-angle=default", "--enable-gpu"] });
  try {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, colorScheme: process.argv.includes("--day") ? "light" : "dark" });
    const signed = await context.request.post(`${stage.client}/auth/dev`, { headers: { origin: stage.client }, data: { email: stage.watcher.email, name: stage.watcher.name } });
    if (!signed.ok()) throw new Error(`dev sign-in for the watcher: ${signed.status()} ${await signed.text()}`);
    await context.addInitScript(() => {
      localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false }));
      // a film has nobody to press the strip's buttons
      addEventListener("DOMContentLoaded", () => document.head.append(Object.assign(document.createElement("style"), { textContent: ".bw-controls { display: none !important }" })));
    });
    const page = await context.newPage();
    await page.goto(`${stage.client}/?board=${encodeURIComponent(stage.board)}&watch=build&minutes=${minutes}`);
    await page.waitForSelector("[data-tl-watch=playing], [data-tl-watch=error]", { timeout: 120_000 });
    const why = await page.evaluate(() => (document.querySelector("[data-tl-watch=error]") ? document.querySelector(".bw-line")?.textContent : null));
    if (why) throw new Error(why);
    console.log(`Filming the build of ${stage.grid} over ${minutes} min at ${W}×${H}…`);
    // each frame's bytes one after another in a file, and when each was drawn
    const kept = join(dir, "frames");
    const to = openSync(kept, "w");
    const frames = [];
    const cdp = await context.newCDPSession(page);
    cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
      const last = frames.at(-1);
      if (last && metadata.timestamp - last.at < 0.9 / FPS) return;
      const bytes = Buffer.from(data, "base64");
      writeSync(to, bytes);
      frames.push({ at: metadata.timestamp, size: bytes.length });
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
    await page.waitForSelector("[data-tl-watch=done]", { timeout: minutes * 60_000 + 60_000 });
    await page.waitForTimeout(2_000);
    await page.screenshot({ path: join(out, `${name}-replay.png`) });
    await cdp.send("Page.stopScreencast");
    // a last frame may still be on its way
    cdp.removeAllListeners("Page.screencastFrame");
    closeSync(to);
    if (frames.length < 2) throw new Error("the browser gave no frames");

    const given = process.env.FFMPEG ?? "ffmpeg";
    const x264 = /libx264/.test(spawnSync(given, ["-hide_banner", "-encoders"], { encoding: "utf8" }).stdout ?? "");
    const film = join(out, `${name}-replay.${x264 ? "mp4" : "webm"}`);
    const encode = x264 ? ["-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart"] : ["-c:v", "libvpx-vp9", "-b:v", "6M", "-deadline", "good", "-cpu-used", "4"];
    const ff = spawn(x264 ? given : findFfmpeg(), ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-", "-an", ...encode, film], { stdio: ["pipe", "inherit", "inherit"] });
    const ended = once(ff, "close");
    ff.stdin.on("error", () => {});
    const from = openSync(kept, "r");
    const start = frames[0].at;
    let sent = 0;
    for (const [i, f] of frames.entries()) {
      const bytes = Buffer.alloc(f.size);
      readSync(from, bytes, 0, f.size, null);
      // a frame stands until the next one was drawn
      const until = Math.round((((frames[i + 1]?.at ?? f.at + 1 / FPS) - start) * FPS));
      for (; sent < until; sent++) if (!ff.stdin.write(bytes)) await Promise.race([once(ff.stdin, "drain"), ended]);
    }
    closeSync(from);
    ff.stdin.end();
    const [code] = await ended;
    if (code !== 0) throw new Error(`ffmpeg stopped with ${code}`);
    console.log(`${film} (${(statSync(film).size / 1048576).toFixed(1)} MB, ${(sent / FPS).toFixed(1)} s, ${frames.length} frames drawn, ${(frames.length / (sent / FPS)).toFixed(0)} a second)\n${join(out, `${name}-replay.png`)}`);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

/** FFMPEG, else the ffmpeg Playwright installed beside its browsers (it has VP9), else `ffmpeg` on the PATH */
function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const browsers = process.env.PLAYWRIGHT_BROWSERS_PATH || (win ? join(process.env.LOCALAPPDATA ?? "", "ms-playwright") : process.platform === "darwin" ? join(homedir(), "Library", "Caches", "ms-playwright") : join(homedir(), ".cache", "ms-playwright"));
  const found = existsSync(browsers)
    ? readdirSync(browsers)
        .filter((d) => /^ffmpeg-\d+$/.test(d))
        .sort((a, b) => Number(b.slice(7)) - Number(a.slice(7)))
        .map((d) => readdirSync(join(browsers, d)).filter((f) => /^ffmpeg/.test(f)).map((f) => join(browsers, d, f))[0])
        .find(Boolean)
    : undefined;
  return found ?? "ffmpeg";
}

let size = statSync(webm).size;
if (size > MAX_BYTES) {
  const ffmpeg = findFfmpeg();
  // VP9's rate control overshoots a short film's target by about a fifth: aim at 6 MB to land under 8
  const kbps = Math.max(80, Math.min(600, Math.floor((6 * 8 * 1024) / seconds)));
  const smaller = join(out, `${name}.small.webm`);
  const r = spawnSync(ffmpeg, ["-y", "-loglevel", "error", "-i", webm, "-an", "-r", "15", "-c:v", "libvpx-vp9", "-b:v", `${kbps}k`, "-deadline", "good", "-cpu-used", "4", smaller], { stdio: "inherit" });
  if (r.status === 0 && existsSync(smaller)) {
    rmSync(webm);
    renameSync(smaller, webm);
    size = statSync(webm).size;
    console.log(`Encoded again: VP9 at ${kbps} kbit/s, 15 fps, no sound.`);
  } else console.warn(`The film is ${(size / 1048576).toFixed(1)} MB, over 8 MB, and ffmpeg (${ffmpeg}) couldn't make it smaller.`);
}
console.log(`${webm} (${(size / 1048576).toFixed(2)} MB, ${Math.round(seconds)} s)\n${join(out, `${name}-night.png`)}\n${join(out, `${name}-day.png`)}`);
