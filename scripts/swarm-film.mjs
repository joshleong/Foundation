#!/usr/bin/env node
/**
 * Film a stage's grid while a swarm builds it (scripts/swarm-stage.mjs; docs/grids/README.md).
 *
 *   node scripts/swarm-film.mjs <name> --out <folder> [--minutes M]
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
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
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
  console.error("usage: node scripts/swarm-film.mjs <name> --out <folder> [--minutes M]");
  process.exit(2);
}
const minutes = Number(arg("--minutes", "10")) || 10;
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
