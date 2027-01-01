/**
 * The dots a wait is drawn with (DESIGN.md §5 Loading): on the design page by day and night, and over a grid that is
 * still coming, where they stand on the paper's own dots. Evidence: docs/evidence/2026-12-31_forming-dots/.
 */
import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";

const SHOTS = "../../docs/evidence/2026-12-31_forming-dots";
mkdirSync(SHOTS, { recursive: true });

for (const theme of ["day", "night"])
  test(`the three sizes form, ripple and change shape · ${theme}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.addInitScript((n) => localStorage.setItem("foundation-night", n), theme === "day" ? "0" : "1");
    await page.goto("/?rafshim#/design");
    const demo = page.locator("[data-design-loading]");
    await demo.scrollIntoViewIfNeeded({ timeout: 60_000 });
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(750);
      await demo.screenshot({ path: `${SHOTS}/${theme}-${i + 1}.png` });
      seen.add(await demo.locator(".is-page canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL()));
    }
    expect(seen.size).toBe(6);
  });

test("over a grid still coming, every dot drawn is one of the paper's", async ({ page }) => {
  expect((await page.request.post("/auth/dev", { data: { name: "Ada", email: "ada@normal.dev" } })).ok()).toBe(true);
  const { id } = await (await page.request.post("/api/boards", { data: { name: "Slow grid", kind: "grid" } })).json();
  await page.goto("/?rafshim&board=company#/board");
  await expect(page.locator(`.side-pane [data-grid-row="company"]`)).toHaveClass(/is-current/, { timeout: 45_000 });
  // its socket opens and says nothing
  await page.routeWebSocket(new RegExp(`/sync/${id}`), () => {});
  await page.locator(`.side-pane [data-grid-row="${id}"] .space-open`).click();
  const canvas = page.locator(".grid-viewport .loading.is-page canvas");
  await expect(canvas).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1900);
  await page.screenshot({ path: `${SHOTS}/opening-a-grid.png` });
  const off = await canvas.evaluate((c: HTMLCanvasElement) => {
    const dpr = c.width / c.clientWidth;
    const u = (window as unknown as { __foundationBg: { uniforms: { offsetX: number; offsetY: number; scale: number } } }).__foundationBg.uniforms;
    const cam = { x: u.offsetX, y: u.offsetY, scale: u.scale };
    const { data } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
    const pitch = 28 * cam.scale;
    let n = 0;
    let worst = 0;
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++) {
        if (data[(y * c.width + x) * 4 + 3] < 200) continue;
        n++;
        const d = (v: number, o: number) => Math.abs(((((v / dpr - o) / pitch) % 1) + 1.5) % 1 - 0.5) * pitch;
        worst = Math.max(worst, Math.hypot(d(x + 0.5, cam.x + 14 * cam.scale), d(y + 0.5, cam.y + 14 * cam.scale)));
      }
    return { n, worst };
  });
  expect(off.n).toBeGreaterThan(50);
  // every inked pixel is within one dot's radius (6 px at most) of a dot of the paper
  expect(off.worst).toBeLessThan(7);
  await expect(page.getByText("Opening Slow grid")).toBeVisible();
});
