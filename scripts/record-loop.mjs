#!/usr/bin/env node
/**
 * Records a page as a short, silent loop for its card on a grid:
 *
 *   node scripts/record-loop.mjs <url> <out> [options]
 *
 *   --size 1280x800       the page's window
 *   --clip x,y,w,h        only this part of it
 *   --seconds 10          how long the loop runs, 8 to 12
 *   --wait 2              seconds to let the page settle first (after it has loaded)
 *   --hide ".a, #b"       elements to hide, as CSS selectors
 *
 * It writes <out>.webm (VP9), <out>.mp4 (H.264) and <out>.webp (the first frame), each video under 4 MB, and prints
 * what it wrote as JSON. The last second fades into the first, so the loop has no seam. Upload the files to the grid,
 * then give them to the card with the set_page_loop tool, or lay the video by itself with place_file and loop: true.
 *
 * It opens the page in a clean browser, signed in as nobody. It needs ffmpeg on this computer (https://ffmpeg.org).
 */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const FPS = 30;
const FADE = 1;
const MOST = 4 * 1024 * 1024;

const die = (why) => {
  console.error(why);
  process.exit(1);
};

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: { size: { type: "string", default: "1280x800" }, clip: { type: "string" }, seconds: { type: "string", default: "10" }, wait: { type: "string", default: "2" }, hide: { type: "string" } },
});
const [url, outArg] = positionals;
if (!url || !outArg) die("Usage: node scripts/record-loop.mjs <url> <out> [--size 1280x800] [--clip x,y,w,h] [--seconds 10] [--wait 2] [--hide selectors]");
if (!/^(https?|file):/.test(url)) die(`“${url}” isn't a page's address: give it with its http:// or https://`);
const [width, height] = opt.size.split("x").map(Number);
if (!(width >= 200 && width <= 3840 && height >= 120 && height <= 2160)) die(`--size ${opt.size}: give a width and a height, as 1280x800`);
const clip = opt.clip?.split(",").map(Number);
if (clip && (clip.length !== 4 || clip.some((n) => !(n >= 0)) || clip[2] < 16 || clip[3] < 16 || clip[0] + clip[2] > width || clip[1] + clip[3] > height)) die(`--clip ${opt.clip}: give x,y,w,h inside ${opt.size}`);
const seconds = Number(opt.seconds);
if (!(seconds >= 8 && seconds <= 12)) die(`--seconds ${opt.seconds}: a loop runs 8 to 12 s`);
const wait = Number(opt.wait);
if (!(wait >= 0 && wait <= 120)) die(`--wait ${opt.wait}: 0 to 120 s`);

const has = spawnSync("ffmpeg", ["-hide_banner", "-encoders"], { encoding: "utf8" });
if (has.error || has.status !== 0) die("ffmpeg isn't on this computer's PATH, and the loop is written with it. Install it (https://ffmpeg.org/download.html), open a new terminal and run this again.");
for (const codec of ["libvpx-vp9", "libx264", "libwebp"]) if (!has.stdout.includes(codec)) die(`This ffmpeg has no ${codec} encoder. Install a full build (https://ffmpeg.org/download.html).`);

const out = resolve(outArg.replace(/\.(webm|mp4|webp)$/i, ""));
mkdirSync(dirname(out), { recursive: true });
const work = mkdtempSync(join(dirname(out), ".loop-"));
const ffmpeg = (...args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "inherit", "inherit"], cwd: work });

const { chromium } = await import("@playwright/test");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(url, { waitUntil: "load", timeout: 60_000 }).catch((e) => {
    throw new Error(`${url} didn't open: ${String(e.message).split("\n")[0]}`);
  });
  if (opt.hide) await page.addStyleTag({ content: `${opt.hide} { visibility: hidden !important; }` });
  await page.waitForTimeout(wait * 1000);

  // the browser's own screencast: a picture each time the page paints, with when
  const frames = [];
  const cdp = await page.context().newCDPSession(page);
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const name = `${String(frames.length).padStart(5, "0")}.jpg`;
    writeFileSync(join(work, name), Buffer.from(data, "base64"));
    frames.push({ name, at: metadata.timestamp });
    void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: width, maxHeight: height });
  await page.waitForTimeout((seconds + FADE + 0.5) * 1000);
  await cdp.send("Page.stopScreencast");
  if (!frames.length) throw new Error("The page painted nothing to record");

  // each picture holds until the next; a still page is one picture held to the end
  const total = seconds + FADE;
  const start = frames[0].at;
  const lines = frames.map((f, i) => `file '${f.name}'\nduration ${Math.max(0.001, (frames[i + 1]?.at ?? Math.max(f.at, start) + total + 1) - f.at).toFixed(4)}`);
  writeFileSync(join(work, "frames.txt"), `ffconcat version 1.0\n${lines.join("\n")}\nfile '${frames.at(-1).name}'\n`);
  const crop = clip ? `crop=${clip[2]}:${clip[3]}:${clip[0]}:${clip[1]},` : "";
  // the browser's pictures are full-range colour. A video that says so fails in Edge's hardware VP9 decoder
  // ("video decode error", measured 2026-12-23 on an RTX 5080), so it is written as video is: BT.709, limited range
  const colour = "scale=trunc(iw/2)*2:trunc(ih/2)*2:in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709";
  // it begins a fade in and ends fading into that fade, so its last frame runs into its first
  const graph =
    `[0:v]fps=${FPS},${crop}${colour},trim=0:${total},setpts=PTS-STARTPTS,split[a][b];` +
    `[a]trim=${FADE}:${total},setpts=PTS-STARTPTS,fps=${FPS},settb=AVTB[body];[b]trim=0:${FADE},setpts=PTS-STARTPTS,fps=${FPS},settb=AVTB[head];` +
    `[body][head]xfade=transition=fade:duration=${FADE}:offset=${seconds - FADE}[v]`;
  ffmpeg("-f", "concat", "-safe", "0", "-i", "frames.txt", "-filter_complex", graph, "-map", "[v]", "-t", String(seconds), "-c:v", "libx264", "-qp", "0", "-preset", "ultrafast", "whole.mkv");

  const small = (file, crf, args) => {
    for (; ; crf += 5) {
      ffmpeg("-i", "whole.mkv", "-an", ...args(crf), file);
      if (statSync(file).size <= MOST) return;
      if (crf > 45) throw new Error(`${file} is still over 4 MB: record less of the page (--clip, --size) or fewer seconds`);
    }
  };
  small(`${out}.webm`, 33, (crf) => ["-c:v", "libvpx-vp9", "-crf", String(crf), "-b:v", "0", "-row-mt", "1", "-pix_fmt", "yuv420p"]);
  small(`${out}.mp4`, 23, (crf) => ["-c:v", "libx264", "-crf", String(crf), "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]);
  ffmpeg("-i", `${out}.webm`, "-frames:v", "1", "-c:v", "libwebp", "-quality", "85", `${out}.webp`);

  const [w, h] = clip ? [clip[2], clip[3]] : [width, height];
  console.log(JSON.stringify({ webm: `${out}.webm`, mp4: `${out}.mp4`, still: `${out}.webp`, w: w - (w % 2), h: h - (h % 2), seconds, recorded: new Date(start * 1000).toISOString(), bytes: Object.fromEntries(["webm", "mp4", "webp"].map((x) => [x, statSync(`${out}.${x}`).size])) }, null, 2));
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
