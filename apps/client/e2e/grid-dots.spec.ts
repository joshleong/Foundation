/** The camera owns the dots. A section softens the same grid without adding another pattern. */
import { expect, test, type Page } from "@playwright/test";
import { CLIENT, person, settle } from "./helpers";

const shots = process.env.GRID_DOT_SHOTS;

/** At 160 % three world grid steps (28 × 1.6) span 134 CSS px. Count contrasting
 * pixels across nine dots rather than depending on any one dot's subpixel alignment. */
async function paper(page: Page, x: number) {
  const png = await page.screenshot({ clip: { x, y: 192, width: 134, height: 134 } });
  return page.evaluate(async (src) => {
    const img = new Image();
    img.src = "data:image/png;base64," + src;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const red = ctx.getImageData(0, 0, img.width, img.height).data.filter((_, i) => i % 4 === 0).sort();
    const base = red[Math.floor(red.length / 2)];
    const area = red.filter((v) => Math.abs(v - base) > 8).length / devicePixelRatio ** 2;
    const peak = Math.max(base - red[0], red[red.length - 1] - base);
    return { base, area, peak };
  }, png.toString("base64"));
}

for (const colorScheme of ["light", "dark"] as const) {
  const light = colorScheme === "light";
  const when = light ? "day" : "night";
  test(`the design page uses one dot grid by ${when}`, async ({ browser, browserName }) => {
    const page = await browser.newPage({ colorScheme });
    await page.goto("/?rafshim#/design/floor");
    const sample = page.locator("[data-design-section-flow]");
    await sample.scrollIntoViewIfNeeded({ timeout: 20_000 });
    await expect(page.locator(".floor-demo")).toHaveCSS("background-size", "28px 28px");
    await expect(sample.locator(".section-body")).toHaveCSS("background-image", "none");
    if (shots) await sample.screenshot({ path: `${shots}/${browserName}-design-${when}.png` });
    await page.goto("/?rafshim#/design/agents");
    await expect(page.locator(".crew-demo-board")).toHaveCSS("background-size", "28px 28px", { timeout: 20_000 });
    await page.close();
  });

  for (const deviceScaleFactor of [1, 2]) {
    test(`grid dots stay small and soften through the section at 160% by ${when} (${deviceScaleFactor}×)`, async ({ browser, browserName, request }) => {
      const name = "Ada Paper";
      const email = "ada-paper@normal.dev";
      await request.post(`${CLIENT}/auth/dev`, { data: { name, email } });
      const made = await request.post(`${CLIENT}/api/boards`, { data: { name: "Paper " + Date.now().toString(36) } });
      expect(made.ok()).toBe(true);
      const { page, context } = await person(browser, name, email, (await made.json()).id, { colorScheme, deviceScaleFactor, viewport: { width: 1000, height: 700 } });
      const body = page.locator(".section-body").first();
      await expect(body).toHaveCSS("background-image", "none");
      await settle(page, 1300);
      // Zoom about the left margin, leaving bare grid beside the empty section.
      const from = await page.locator(".world").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
      await page.locator(".grid-viewport").dispatchEvent("wheel", { ctrlKey: true, deltaY: -Math.log(1.6 / from) / 0.0022, clientX: 96, clientY: 110 });
      await settle(page, 1400);
      expect(await page.locator(".world").evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)).toBeCloseTo(1.6);
      const edge = Math.ceil((await body.boundingBox())!.x);
      expect(edge).toBeGreaterThan(230);
      if (shots) await page.screenshot({ path: `${shots}/${browserName}-160-${when}-${deviceScaleFactor}x.png` });
      const grid = await paper(page, 24);
      expect(grid.base > 128).toBe(light);
      expect(grid.area).toBeGreaterThan(5);
      expect(grid.area).toBeLessThan(40);
      const resting = await paper(page, edge + 24);
      expect(resting.area).toBeGreaterThan(0);
      expect(resting.area).toBeLessThan(40);
      expect(resting.peak).toBeLessThan(grid.peak);
      // Dragging lifts the paper into its own stacking context at 92% opacity.
      // Allow slight blending with the floor, but keep the section's tone.
      const section = page.locator(".section-card").first();
      await section.evaluate(el => el.classList.add("section-dragging"));
      const raised = await paper(page, edge + 24);
      expect(Math.abs(raised.base - resting.base)).toBeLessThanOrEqual(2);
      await section.evaluate(el => el.classList.remove("section-dragging"));
      await body.locator(":scope > .section-content").evaluate((el) => el.classList.add("is-docking"));
      await expect(body).toHaveCSS("background-image", "none");
      await context.close();
    });
  }
}
