#!/usr/bin/env node
/**
 * What a stage's grid looks like, as a picture (scripts/swarm-stage.mjs; docs/grids/README.md): an agent that builds a
 * section looks at it before it says it is done.
 *
 *   node scripts/swarm-look.mjs <stage> --out <file.png> [--section "<name>[, <name>…]"] [--day] [--size 1600x1000] [--marks] [--wait ms]
 *
 * Opens the grid as the stage's watcher (a viewer, so looking changes nothing), frames the whole grid or one section and
 * takes one picture, without the agents' marks and list unless --marks. For a section it also prints each card's place on that picture, any two lying over each other and any
 * reaching outside the section.
 */
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const win = process.platform === "win32";
const name = process.argv[2];
const arg = (f, d) => (process.argv.includes(f) ? process.argv[process.argv.indexOf(f) + 1] : d);
const out = arg("--out");
if (!name || name.startsWith("--") || !out) {
  console.error('usage: node scripts/swarm-look.mjs <stage> --out <file.png> [--section "<name>[, <name>…]"] [--day] [--size 1600x1000] [--marks] [--wait ms]');
  process.exit(2);
}
const file = join(resolve(process.env.FOUNDATION_SWARM_DATA || (win ? "C:\\Dev\\foundation-swarm-data" : join(homedir(), "foundation-swarm-data"))), name, "stage.json");
const stage = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
if (!stage?.pids) {
  console.error(`The stage ${name} isn't running`);
  process.exit(2);
}
const [width, height] = arg("--size", "1600x1000").split("x").map(Number);
const browser = await chromium.launch({ headless: true, args: win ? ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] : [] });
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: process.argv.includes("--day") ? "light" : "dark" });
  const signed = await context.request.post(`${stage.client}/auth/dev`, { headers: { origin: stage.client }, data: { email: stage.watcher.email, name: stage.watcher.name } });
  if (!signed.ok()) throw new Error(`dev sign-in for the watcher: ${signed.status()}`);
  await context.addInitScript(() => localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false })));
  if (!process.argv.includes("--marks")) await context.addInitScript(() => {
    localStorage.setItem("foundation-trail-marks", "off");
    addEventListener("DOMContentLoaded", () => document.head.append(Object.assign(document.createElement("style"), { textContent: ".crew-layer, .talk-sheet.is-roster, .crew-guide { visibility: hidden !important }" })));
  });
  const page = await context.newPage();
  await page.goto(`${stage.client}/?board=${encodeURIComponent(stage.board)}`);
  await page.waitForFunction(() => !!window.__foundation && Object.keys(window.__foundation.getState().sections).length > 0 && window.__foundationBoard?.()?.status === "live", undefined, { timeout: 60_000 });
  await page.waitForTimeout(800);
  // several sections, separated by commas, are one picture each in the folder --out names
  const each = arg("--section", "").split(",").map((x) => x.trim()).filter(Boolean);
  const many = each.length > 1;
  for (const wanted of each.length ? each : [undefined]) {
    const to = many ? join(resolve(out), `${wanted.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}.png`) : resolve(out);
    const id = wanted
      ? await page.evaluate((w) => Object.values(window.__foundation.getState().sections).find((s) => s.id === w || s.name.trim().toLowerCase() === w.trim().toLowerCase())?.id, wanted)
      : null;
    if (wanted && !id) throw new Error(`no section “${wanted}”`);
    await page.evaluate((sid) => window.__foundation.setState({ snapRequest: sid ? { kind: "section", id: sid, nonce: Math.random() } : { kind: "all", whole: true, nonce: Math.random() } }), id);
    await page.waitForTimeout(Number(arg("--wait", "6000")));
    mkdirSync(dirname(to), { recursive: true });
    await page.screenshot({ path: to });
    console.log(to);
    if (id) {
      const report = await page.evaluate((sid) => {
        const sec = document.querySelector(`[data-section-id="${sid}"]`);
        if (!sec) return { note: "the section isn't drawn as a DOM element here" };
        const cards = [...sec.querySelectorAll("[data-obj-id]")].map((el) => ({ id: el.dataset.objId, name: ((st) => (st.tables[el.dataset.objId] ?? st.notes[el.dataset.objId] ?? st.media[el.dataset.objId] ?? st.panels[el.dataset.objId] ?? st.maps[el.dataset.objId])?.name)(window.__foundation.getState()), el, r: ([el, ...el.querySelectorAll("*")].find((x) => x.getBoundingClientRect().width > 8) ?? el).getBoundingClientRect() }));
        const over = [];
        cards.forEach((a, i) => cards.slice(i + 1).forEach((b) => {
          if (a.el.contains(b.el) || b.el.contains(a.el)) return;
          const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
          if (w > 3 && h > 3) over.push(`${a.name} × ${b.name}`);
        }));
        const body = sec.getBoundingClientRect();
        const cut = cards.filter((c) => c.r.right > body.right + 2 || c.r.bottom > body.bottom + 2 || c.r.left < body.left - 2).map((c) => c.name);
        return { section: `${Math.round(body.width)}×${Math.round(body.height)} at ${Math.round(body.left)},${Math.round(body.top)}`, outside: cut, cards: cards.map((c) => `${c.name} (${c.id}): ${Math.round(c.r.width)}×${Math.round(c.r.height)} at ${Math.round(c.r.left)},${Math.round(c.r.top)}`), over };
      }, id);
      console.log(JSON.stringify(report, null, 1));
    }
  }
} finally {
  await browser.close();
}
