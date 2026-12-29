/**
 * The board painted at a step (plan webkit-frames, state/camera.ts rasterStep): in WebKit, drawn under 45 %, the
 * board takes CSS zoom and the transform carries the rest. Nothing may move for it: every section, card, port and
 * pipeline node sits where it would painted in full (within a pixel), and a press lands on the section under it.
 *
 *   npm run e2e -w @foundation/client -- raster-step
 */

import { test, expect } from "@playwright/test";
import { CLIENT, openKept, person, settle, waitLive } from "./helpers";
test.use({ browserName: "webkit", deviceScaleFactor: 2 });
const NAMES = ["Kuro", "Mochi", "Taro", "Hana", "Pip", "Wren"];
test("drawn small in WebKit, the board is painted at a step and nothing moves: places within a pixel, presses land", async ({ browser }) => {
  test.setTimeout(300_000);
  const { context, page } = await person(browser, "Wren WebKit", "wren.webkit@normal.dev");
  const made = await context.request.post(`${CLIENT}/api/characters/studio`);
  const studio = ((await made.json()) as { id: string }).id;
  for (let i = 0; i < 6; i++) await context.request.post(`${CLIENT}/api/boards/${studio}/characters`, { data: { name: NAMES[i], set: "abstract", form: "mesh", identity: `${NAMES[i]} is small.`, refs: [], height: 0.6 } });
  await page.goto(`/?board=${studio}`);
  await waitLive(page);
  await expect(page.locator("[data-pipe-node]")).not.toHaveCount(0, { timeout: 20_000 });
  await settle(page, 2000);
  await page.locator(".grid-viewport").click({ position: { x: 20, y: 840 } });
  await page.keyboard.press("0");
  await settle(page, 2500);
  const out = await page.evaluate(() => {
    const w = document.querySelector<HTMLElement>(".world")!;
    const q = Number(w.style.zoom || 1);
    const rects = () => [...document.querySelectorAll<HTMLElement>(".world .section-card, .world .frame-anchor, .world .port, .world [data-pipe-node]")].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    const stepped = rects();
    const m = /translate3d\(([-\d.e]+)px, ([-\d.e]+)px, 0(?:px)?\) scale\(([-\d.e]+)\)/.exec(w.style.transform)!;
    const keep = [w.style.zoom, w.style.transform];
    w.style.zoom = "";
    w.style.transform = `translate3d(${+m[1] * q}px, ${+m[2] * q}px, 0) scale(${+m[3] * q})`;
    const full = rects();
    // hit-testing while stepped
    w.style.zoom = keep[0]; w.style.transform = keep[1];
    let hits = 0, tried = 0;
    for (const e of document.querySelectorAll<HTMLElement>(".world .section-card")) { const r = e.getBoundingClientRect(); const x = r.left + 6, y = r.top + r.height - 6; if (x < 0 || y < 0 || x > innerWidth || y > innerHeight - 120) continue; tried++; const at = document.elementFromPoint(x, y); if (at && e.contains(at)) hits++; }
    let worst = 0; for (let i = 0; i < full.length; i++) for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs(full[i][k] - stepped[i][k]));
    return { q, zoom: +m[3] * q, n: full.length, worstPx: worst, tried, hits };
  });
  console.log(JSON.stringify(out));
  expect(out.q).toBeLessThan(1);
  expect(out.worstPx).toBeLessThan(1);
  expect(out.hits).toBe(out.tried);
  await context.close();
});

// the board steps in one frame and its cards after it, a section a frame (lib/boardStep.ts, 2026-12-28)
test("as the board steps, each section's cards hold where they stand, take a press, and let go once it rests", async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page } = await person(browser, "Wren WebKit", "wren.stands@normal.dev");
  await openKept(context, page, "product-bom", "Stands");
  await settle(page, 1500);
  const seen = await page.evaluate(async () => {
    const { camera, driveCamera } = (await import(/* @vite-ignore */ "/src/state/camera.ts" as string)) as { camera: { x: number; y: number; scale: number }; driveCamera(x: number, y: number, scale: number): void };
    const all = (what: string) => [...document.querySelectorAll<HTMLElement>(`.world ${what}`)];
    const held = () => all(".section-stand").filter((e) => e.style.zoom).length;
    const rects = () => all(".obj-slot > *, .section-body, .port").map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
    // a card on top at its own middle, as a press would find it
    const hits = () => all(".obj-slot").map((slot) => {
      const r = slot.firstElementChild!.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x < 0 || y < 80 || x > innerWidth || y > innerHeight - 120) return "off";
      const at = document.elementFromPoint(x, y);
      return at?.closest<HTMLElement>(".obj-slot")?.dataset.objId ?? at?.className ?? "none";
    });
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const out = [];
    const { x, y, scale } = camera;
    for (const s of [0.6, 0.4, 0.2, 0.1, 0.6, 0.2, 0.9]) {
      const painted = Number(document.querySelector<HTMLElement>(".world")!.style.zoom || 1);
      driveCamera(x * (s / scale), y * (s / scale), s);
      const moved = { held: held(), rects: rects(), hits: hits() };
      for (let i = 0; i < 40 && (i < 6 || held()); i++) await wait(50);
      const rest = { held: held(), rects: rects(), hits: hits() };
      let worst = 0;
      rest.rects.forEach((r, i) => r.forEach((v, k) => (worst = Math.max(worst, Math.abs(v - moved.rects[i]![k]!)))));
      out.push({ s, painted, held: moved.held, left: rest.held, worst: Math.round(worst * 100) / 100, cards: rest.hits.length, hits: rest.hits.filter((h) => h !== "off").length, wrong: rest.hits.filter((h, i) => h !== moved.hits[i]).length });
    }
    return out;
  });
  console.table(seen);
  expect(seen.filter((s) => s.held > 0).length, "steps at which cards were held").toBeGreaterThan(3);
  for (const s of seen) {
    expect(s.left, `held at rest, ${s.s}`).toBe(0);
    // a border is a whole pixel at the size it is painted at, and drawn larger so is what that puts off: two of those at most
    expect(s.worst, `px off while held, ${s.s}`).toBeLessThan(Math.max(1, s.s / s.painted));
    expect(s.wrong, `presses that land elsewhere while held, ${s.s}`).toBe(0);
  }
  expect(Math.max(...seen.map((s) => s.hits))).toBeGreaterThan(5);
  await context.close();
});

// WebKit's `text-wrap: pretty` broke a paragraph anew at every size it was painted at (App.css .section-stand)
test("a note keeps its lines as the board steps", async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page } = await person(browser, "Wren WebKit", "wren.lines@normal.dev");
  await openKept(context, page, "product-bom", "Lines");
  await settle(page, 1500);
  const seen = await page.evaluate(async () => {
    const { camera, driveCamera } = (await import(/* @vite-ignore */ "/src/state/camera.ts" as string)) as { camera: { x: number; y: number; scale: number }; driveCamera(x: number, y: number, scale: number): void };
    const { x, y, scale } = camera;
    const at = async (s: number) => {
      driveCamera(x * (s / scale), y * (s / scale), s);
      await new Promise((r) => setTimeout(r, 1500));
      const lines = [...document.querySelectorAll(".world .note-rendered p")].map((p) => {
        const words = document.createRange();
        words.selectNodeContents(p);
        // a line's boxes share a top, to within a few pixels of the board
        return new Set([...words.getClientRects()].map((r) => Math.round(r.top / s / 6))).size;
      });
      return { painted: Number(document.querySelector<HTMLElement>(".world")!.style.zoom || 1), lines };
    };
    return [await at(0.9), await at(0.45), await at(0.24), await at(0.45), await at(0.9)];
  });
  console.log(JSON.stringify(seen.map((s) => [s.painted, s.lines.join(" ")])));
  const [full] = seen;
  expect(full!.lines.filter((n) => n > 2).length, "notes of more than two lines").toBeGreaterThan(5);
  expect(new Set(seen.map((s) => s.painted)).size, "sizes the board was painted at").toBeGreaterThan(1);
  for (const s of seen) {
    const off = s.lines.map((n, i) => Math.abs(n - full!.lines[i]!));
    // a letter's width is rounded where it is painted at a few pixels: a long note may turn one line there, and no more
    expect(Math.max(...off), `lines gained or lost, painted at ${s.painted}`).toBeLessThanOrEqual(s.painted < 0.5 ? 1 : 0);
  }
  await context.close();
});
