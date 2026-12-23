#!/usr/bin/env node
/**
 * Watch a stage's grid being built and check it (docs/timeline.md "Watching a build"; docs/grids/README.md).
 *
 *   node scripts/swarm-watch.mjs <name> [--build] [--minutes M] [--shots <folder>] [--day]
 *
 * `--build` runs scripts/swarm-example.mjs on the stage first (three agents, a small made-up grid). Then it opens
 * `?board=<grid>&watch=build` as the stage's watcher in a headless Chromium, lets it play, and fails unless:
 *  - every card, section and wire that was ever added came on in the order it was added;
 *  - nothing was drawn before its own change, and every change was reached;
 *  - at the end the grid shows exactly what the live grid holds;
 *  - watching wrote nothing (the server's copy is byte for byte what it was).
 * It says how many frames were slow. No model is called and nothing is spent.
 */
import { chromium } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const win = process.platform === "win32";
const name = process.argv[2];
const arg = (flag, fallback) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
if (!name || name.startsWith("--")) {
  console.error("usage: node scripts/swarm-watch.mjs <name> [--build] [--minutes M] [--shots <folder>] [--day]");
  process.exit(2);
}
const data = join(resolve(process.env.FOUNDATION_SWARM_DATA || (win ? "C:\\Dev\\foundation-swarm-data" : join(homedir(), "foundation-swarm-data"))), name);
const stage = JSON.parse(readFileSync(join(data, "stage.json"), "utf8"));
const minutes = Number(arg("--minutes", "0.5"));
const shots = arg("--shots");
if (shots) mkdirSync(shots, { recursive: true });
if (process.argv.includes("--build")) {
  const r = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), "swarm-example.mjs"), name, "--pace", "500"], { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
  await new Promise((r) => setTimeout(r, 4000)); // the last burst is kept
}

const browser = await chromium.launch(process.env.PERF_GPU ? { args: ["--use-angle=default", "--enable-gpu"] } : {});
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, colorScheme: process.argv.includes("--day") ? "light" : "dark" });
const signed = await context.request.post(`${stage.client}/auth/dev`, { headers: { origin: stage.client }, data: { email: stage.watcher.email, name: stage.watcher.name } });
if (!signed.ok()) throw new Error(`dev sign-in for the watcher: ${signed.status()}`);
await context.addInitScript(() => localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false })));
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const writes = [];
// a CSV card shows its file by asking for its text: that tool only reads (tools.ts, read_file)
page.on("request", (r) => r.method() !== "GET" && /\/api\/boards\//.test(r.url()) && !/\/tools\/read_file$/.test(new URL(r.url()).pathname) && writes.push(`${r.method()} ${new URL(r.url()).pathname}`));
const history = async () => {
  const r = await context.request.get(`${stage.server}/api/boards/${encodeURIComponent(stage.board)}/history?from=${Date.now() + 1000}&to=${Date.now() + 2000}`);
  return r.ok() ? (await r.body()).subarray(-64).toString("hex") : `(${r.status()})`;
};
await page.goto(`${stage.client}/?board=${encodeURIComponent(stage.board)}&watch=build&minutes=${minutes}`);
await page.waitForSelector("[data-tl-watch=playing], [data-tl-watch=error]", { timeout: 60_000 });
if (await page.locator("[data-tl-watch=error]").count()) throw new Error(await page.locator("[data-tl-watch=error] .bw-line").innerText());
const before = await page.evaluate(() => JSON.stringify([...window.__foundationBoard().doc.store.clients].map(([c, s]) => [c, s.length]).sort()));
const kept = await history();
// what is on the screen after each change, read from the page itself, a frame at a time
await page.evaluate(() => {
  const log = (window.__seen = { first: {}, ks: [], early: [], slow: 0, frames: 0 });
  const w = window.__watch.get();
  const at = (list, k) => { let s; for (const x of list ?? []) if (x.k <= k) s = x; return s; };
  let last = performance.now();
  let was = null;
  const look = (now) => {
    log.frames++;
    if (now - last > 50) log.slow++;
    last = now;
    const now_k = window.__watch.k();
    if (now_k === null) return;
    // the page is told of a move a frame after the playhead makes it: what it shows now is of the frame before
    const k = was;
    was = now_k;
    if (k !== null && log.ks.at(-1) !== k) {
      log.ks.push(k);
      const on = new Map();
      for (const el of document.querySelectorAll(".section-card[data-build=in]")) on.set(el.dataset.sectionId ?? el.dataset.miniSectionId, "sections");
      for (const el of document.querySelectorAll(".obj-slot[data-build=in], .hosted-app[data-build=in]")) on.set(el.dataset.objId, "cards");
      for (const el of document.querySelectorAll(".bw-section [data-rp-obj]")) on.set(el.dataset.rpObj, "cards");
      for (const el of document.querySelectorAll("[data-wire][data-build=in]")) on.set(el.dataset.wire, "wires");
      for (const [id, kind] of on) {
        log.first[id] ??= k;
        const s = at(w.read.script[kind].get(id), k);
        const later = at(w.read.script[kind].get(id), now_k);
        const there = (x) => (kind === "cards" ? x?.section : x?.there);
        if (k < w.read.script.n && !there(s) && !there(later)) log.early.push(`${id} at ${k}`);
      }
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
const until = Date.now() + (minutes * 60 + 90) * 1000;
let shot = 0;
while (Date.now() < until && !(await page.locator("[data-tl-watch=done]").count())) {
  if (shots && shot < 40) await page.screenshot({ path: join(shots, `${String(shot++).padStart(2, "0")}.png`) });
  await page.waitForTimeout(shots ? 1500 : 250);
}
await page.waitForSelector("[data-tl-watch=done]", { timeout: 5000 });
await page.waitForTimeout(2500);
if (shots) await page.screenshot({ path: join(shots, "end.png") });
const got = await page.evaluate(() => {
  const w = window.__watch.get();
  const st = window.__foundation.getState();
  const wantCards = [];
  const adds = { sections: [], cards: [], wires: [] };
  for (const kind of ["sections", "cards", "wires"]) for (const [id, list] of w.read.script[kind]) { const s = list.find((x) => (kind === "cards" ? x.section : x.there)); if (s) adds[kind].push([id, s.k]); }
  for (const m of [st.tables, st.maps, st.notes, st.media, st.panels]) for (const o of Object.values(m)) wantCards.push(o.id);
  const shown = [...document.querySelectorAll(".obj-slot[data-build=in], .hosted-app[data-build=in]")].filter((e) => getComputedStyle(e).opacity !== "0").map((e) => e.dataset.objId);
  return { seen: window.__seen, n: w.read.script.n, adds, wantCards: wantCards.sort(), shown: [...new Set(shown)].sort(), old: document.querySelectorAll(".bw-section [data-rp-obj]").length, counts: document.querySelector("[data-bw-counts]").dataset.bwCounts, sections: Object.keys(st.sections).length, links: st.links ? Object.keys(st.links).length : null, steps: w.plan.steps.length, shots: w.plan.shots.length, captions: w.plan.captions.length, after: JSON.stringify([...window.__foundationBoard().doc.store.clients].map(([c, s]) => [c, s.length]).sort()) };
});
const bad = [];
const ok = (yes, words) => (yes ? console.log(`ok    ${words}`) : (bad.push(words), console.log(`FAIL  ${words}`)));
const late = [];
let count = 0;
for (const kind of ["sections", "cards", "wires"])
  for (const [id, k] of got.adds[kind]) {
    count++;
    // a slow frame may show two changes at once: a thing is due by the first look at or after its own change
    const due = got.seen.ks.find((x) => x >= k);
    if (got.seen.first[id] === undefined || got.seen.first[id] > due) late.push(`${kind} ${id}: added at ${k}, drawn at ${got.seen.first[id] ?? "never"}`);
  }
ok(!late.length, `each of the ${count} sections, cards and wires added came on with its own change${late.length ? `\n      ${late.slice(0, 8).join("\n      ")}` : ""}`);
ok(!got.seen.early.length, `nothing was drawn before its change${got.seen.early.length ? `: ${got.seen.early.slice(0, 5).join(", ")}` : ""}`);
ok(got.seen.ks.every((k, i) => !i || k > got.seen.ks[i - 1]) && got.seen.ks.at(-1) === got.n, `the changes went by in order, to the last (${got.seen.ks.length} looks at ${got.n} changes)`);
ok(JSON.stringify(got.wantCards) === JSON.stringify(got.shown) && !got.old, `at the end the grid shows the live grid's ${got.wantCards.length} cards, and only them`);
ok(got.before === undefined && got.after === before, "this window's copy of the grid is as it was");
ok(!writes.length && kept === (await history()), `watching wrote nothing${writes.length ? `: ${writes.join(", ")}` : ""}`);
ok(!errors.length, `no error on the page${errors.length ? `: ${errors[0]}` : ""}`);
console.log(`${got.steps} steps, ${got.captions} captions, ${got.shots} shots, counts ${got.counts}; ${got.seen.slow} of ${got.seen.frames} frames over 50 ms`);
await browser.close();
process.exit(bad.length ? 1 : 0);
