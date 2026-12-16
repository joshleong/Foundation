/**
 * The board painted at a step (plan webkit-frames, state/camera.ts rasterStep): in WebKit, drawn under 45 %, the
 * board takes CSS zoom and the transform carries the rest. Nothing may move for it: every section, card, port and
 * pipeline node sits where it would painted in full (within a pixel), and a press lands on the section under it.
 *
 *   npm run e2e -w @foundation/client -- raster-step
 */

import { test, expect } from "@playwright/test";
import { CLIENT, person, settle, waitLive } from "./helpers";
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
