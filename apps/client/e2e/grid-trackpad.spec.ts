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
      // the glide moves by drawn frames, so a busy computer takes longer than any fixed wait
      let zoom = await view(page);
      await expect.poll(async () => { const was = zoom.width; await settle(page, 300); zoom = await view(page); return zoom.width === was && zoom.width > flick.width; }, { timeout: 15_000 }).toBe(true);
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

const zoomOf = (page: Page) => page.locator(".world").evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a);
const SHOTS = "../../docs/evidence/2026-12-22_mac-trackpad-zoom";

for (const engine of ["webkit", "chromium"] as const) {
  test(`on a Mac two fingers pan from the first step, and their drift never zooms in ${engine}`, async ({ playwright }) => {
    const browser = await playwright[engine].launch();
    try {
      const { page } = await person(browser, "Mac Test", "grid-mac@normal.dev", "company", { deviceScaleFactor: 2 });
      // a Mac that has never chosen what the wheel does
      await page.addInitScript(() => {
        localStorage.removeItem("foundation-wheel");
        Object.defineProperty(navigator, "platform", { get: () => "MacIntel" });
        Object.defineProperty(navigator, "userAgentData", { get: () => undefined });
      });
      await page.reload();
      await expect(page.locator(".grid-frame").first()).toBeVisible({ timeout: 20_000 });
      await settle(page, 1800);
      const start = await view(page);

      // a second of panning down, with the fingers slowly spreading, as a hand does
      const spread = await page.locator(".grid-viewport").evaluate(async (el, webkit) => {
        const at = { clientX: 720, clientY: 410, bubbles: true, cancelable: true };
        const gesture = (name: string, scale: number) => el.dispatchEvent(Object.assign(new MouseEvent(name, at), { scale }));
        let scale = 1;
        if (webkit) gesture("gesturestart", 1);
        for (let i = 0; i < 60; i++) {
          el.dispatchEvent(new WheelEvent("wheel", { ...at, deltaY: 3 }));
          scale *= 1.003;
          if (webkit) gesture("gesturechange", scale);
          else el.dispatchEvent(new WheelEvent("wheel", { ...at, ctrlKey: true, deltaY: -Math.log(1.003) / 0.011 }));
          await new Promise(r => setTimeout(r, 12));
        }
        if (webkit) gesture("gestureend", scale);
        return scale;
      }, engine === "webkit");
      expect(spread).toBeGreaterThan(1.15);
      await settle(page, 400);
      const panned = await view(page);
      expect(panned.width, "the zoom never moved").toBeCloseTo(start.width, 1);
      expect(panned.y).toBeCloseTo(start.y - 180, 0);

      // and a pinch meant as one, straight after, zooms
      await page.locator(".grid-viewport").evaluate(async (el, webkit) => {
        const at = { clientX: 720, clientY: 410, bubbles: true, cancelable: true };
        const gesture = (name: string, scale: number) => el.dispatchEvent(Object.assign(new MouseEvent(name, at), { scale }));
        if (webkit) gesture("gesturestart", 1);
        for (let i = 1; i <= 20; i++) {
          if (webkit) gesture("gesturechange", 1.03 ** i);
          else el.dispatchEvent(new WheelEvent("wheel", { ...at, ctrlKey: true, deltaY: -Math.log(1.03) / 0.011 }));
          await new Promise(r => setTimeout(r, 8));
        }
        if (webkit) gesture("gestureend", 1.03 ** 20);
      }, engine === "webkit");
      await settle(page, 300);
      expect((await view(page)).width / panned.width).toBeGreaterThan(1.5);
    } finally {
      await browser.close();
    }
  });

  for (const colorScheme of ["light", "dark"] as const) {
    test(`the grid zooms in to 400 % and stays sharp by ${colorScheme === "light" ? "day" : "night"} in ${engine}`, async ({ playwright }) => {
      const browser = await playwright[engine].launch();
      try {
        const { page } = await person(browser, "Deep Test", "grid-deep@normal.dev", "company", { colorScheme });
        await settle(page, 1600);
        const title = (await page.locator(".section-card .frame-card, .section-card .table-card").first().boundingBox())!;
        const at = { clientX: title.x + 24, clientY: title.y + 16 };
        for (let i = 0; i < 8; i++) await page.locator(".grid-viewport").dispatchEvent("wheel", { ...at, ctrlKey: true, deltaY: -400 });
        await settle(page, 1600);
        expect(await zoomOf(page)).toBeCloseTo(4, 2);
        await page.screenshot({ path: `${SHOTS}/400-${colorScheme === "light" ? "day" : "night"}-${engine}.png` });
        // and back out: the limit is a place to turn round, not to stick
        await page.locator(".grid-viewport").dispatchEvent("wheel", { ...at, ctrlKey: true, deltaY: 400 });
        await settle(page, 1200);
        expect(await zoomOf(page)).toBeLessThan(2);
      } finally {
        await browser.close();
      }
    });
  }
}
