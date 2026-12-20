import { expect, test, type Page } from "@playwright/test";
import { person, settle } from "./helpers";

const view = (page: Page) => page.locator(".grid-frame").first().evaluate(el => {
  const { x, y, width } = el.getBoundingClientRect();
  return { x, y, width };
});

test("a small wheel step zooms at the pointer by default", async ({ browser }) => {
  const { page, context } = await person(browser, "Wheel Test", "wheel-default@normal.dev");
  try {
    await page.evaluate(() => localStorage.removeItem("foundation-wheel"));
    await settle(page, 1600);
    const start = await view(page);
    await page.mouse.move(720, 410);
    await page.mouse.wheel(0, -24);
    await settle(page, 1000);
    const zoom = await view(page);
    expect(zoom.width).toBeGreaterThan(start.width * 1.01);
    expect((720 - zoom.x) / zoom.width).toBeCloseTo((720 - start.x) / start.width, 3);
    expect((410 - zoom.y) / zoom.width).toBeCloseTo((410 - start.y) / start.width, 3);
    await page.mouse.wheel(0, 24);
    await expect.poll(async () => (await view(page)).width / start.width).toBeCloseTo(1, 3);
  } finally {
    await context.close();
  }
});

for (const engine of ["webkit", "chromium"] as const) {
  test(`in Auto a vertical swipe pans, a fast swipe keeps its first step, a notch and a pinch zoom in ${engine}`, async ({ playwright }) => {
    const browser = await playwright[engine].launch();
    try {
      const { page } = await person(browser, "Grid Test", "grid-gestures@normal.dev", "company", { deviceScaleFactor: 2 });
      await page.evaluate(() => localStorage.setItem("foundation-wheel", "auto"));
      await settle(page, 1600);
      const grid = page.locator(".grid-viewport");
      // Chromium can scale injected mouse deltas with devicePixelRatio. Compare with the actual CSS pixels delivered.
      const steps = await page.evaluateHandle(() => {
        const sum = { x: 0, y: 0 };
        window.addEventListener("wheel", e => {
          sum.x += e.deltaX;
          sum.y += e.deltaY;
        }, { capture: true });
        return sum;
      });
      const start = await view(page);
      await page.mouse.move(720, 410);
      await page.mouse.wheel(0, 8);
      await page.mouse.wheel(2, 16);
      await page.mouse.wheel(6, 12);
      await expect.poll(async () => (await steps.jsonValue()).x).toBeGreaterThan(2);
      const swipe = await steps.jsonValue();
      expect(swipe.y).toBeGreaterThan(0);
      await expect.poll(async () => (await view(page)).y).toBeCloseTo(start.y - swipe.y, 1);
      await settle(page, 90);
      const moved = await view(page);
      expect(moved.x).toBeCloseTo(start.x - swipe.x, 1);
      expect(moved.width).toBeCloseTo(start.width, 1);
      await expect(grid).not.toHaveClass(/wheeling/, { timeout: 80 });

      await settle(page, 200);
      await grid.evaluate(el => {
        for (const deltaY of [100, 81, 45, 2]) el.dispatchEvent(new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true }));
      });
      await settle(page, 250);
      const flick = await view(page);
      expect(flick.y).toBeCloseTo(moved.y - 228, 1);
      expect(flick.width).toBeCloseTo(start.width, 1);

      await page.mouse.wheel(0, -100);
      await settle(page, 1000);
      const zoom = await view(page);
      expect(zoom.width).toBeGreaterThan(flick.width * 1.1);
      const anchored = (p: typeof start) => (720 - p.x) / p.width;
      expect(anchored(zoom)).toBeCloseTo(anchored(flick), 3);

      if (engine === "webkit") {
        await grid.evaluate(el => {
          for (const [name, scale] of [["gesturestart", 1], ["gesturechange", 1.005], ["gesturechange", 0.9], ["gesturechange", 0.8], ["gestureend", 0.8]] as const) {
            const event = new MouseEvent(name, { clientX: 720, clientY: 410, bubbles: true, cancelable: true });
            el.dispatchEvent(Object.assign(event, { scale }));
          }
        });
      } else {
        await grid.dispatchEvent("wheel", { clientX: 720, clientY: 410, ctrlKey: true, deltaY: -Math.log(0.8) / 0.011 });
      }
      await expect.poll(async () => (await view(page)).width / zoom.width).toBeCloseTo(0.8, 3);
      expect(anchored(await view(page))).toBeCloseTo(anchored(zoom), 3);
    } finally {
      await browser.close();
    }
  });
}
