/**
 * The bottom bar's icons and their tags (2026-12-30, Josh: "a simpler design for each icon in the style of the rest of
 * foundation, and just animate them slightly with a pop of color and a tag to indicate what they do that floats above
 * it"). Pictures at 3x, by day and by night.
 *
 *   npm run e2e -w @foundation/client -- bar-icons.spec
 */
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-30_bar-icons";
const accent = (p: Page, i: number) => p.locator("[data-tool-pill] .tool-icon .art-accent").nth(i).evaluate((e) => {
  const s = getComputedStyle(e);
  return { fill: s.fill, stroke: s.stroke, moves: s.animationName };
});

for (const when of ["day", "night"] as const) {
  test(`the bar's icons are lines at rest, one part takes the accent, and a tag stands over each, ${when}`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const { page, context } = await person(browser, "Ada Test", "ada-bar@normal.dev", "company", { colorScheme: when === "day" ? "light" : "dark", deviceScaleFactor: 3 });
    const made = await (await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Bar ${when}` } })).json();
    await page.goto(`${CLIENT}/?board=${made.id}`);
    await waitLive(page);
    await settle(page, 600);
    const pill = page.locator("[data-tool-pill]");
    const b = (await pill.boundingBox())!;
    const shot = (name: string) => page.screenshot({ path: `${SHOTS}/${name}-${when}.png`, clip: { x: b.x - 40, y: b.y - 44, width: b.width + 80, height: b.height + 52 } });
    await shot("rest");
    const buttons = pill.locator(".tool-btn:has(.tool-icon)");
    const n = await buttons.count();
    expect(n).toBe(10);
    const tag = page.locator(".f-tip.is-on.is-tag");
    for (let i = 0; i < n; i++) {
      const rest = await accent(page, i);
      expect(rest.moves).toBe("none");
      const btn = buttons.nth(i);
      await btn.hover();
      await expect(tag).toHaveText((await btn.getAttribute("data-tip"))!);
      await settle(page, 450);
      expect((await accent(page, i)).stroke, "it takes the accent").not.toBe(rest.stroke);
      const [t, at] = [(await tag.boundingBox())!, (await btn.boundingBox())!];
      expect(t.y + t.height, "the tag stands over its button").toBeLessThan(at.y);
      expect(Math.abs(t.x + t.width / 2 - at.x - at.width / 2), "in the middle of it").toBeLessThan(1.5);
      const id = (await btn.getAttribute("data-tool-id")) ?? (await btn.getAttribute("data-place-tool"));
      if (id === "note" || id === "table" || id === "slack") await shot(id);
      await page.mouse.move(4, 400);
      await expect(tag).toHaveCount(0);
      await expect.poll(async () => (await accent(page, i)).stroke).toBe(rest.stroke);
    }
    // the keyboard gets the same tag
    await buttons.nth(n - 2).focus();
    await page.keyboard.press("Tab");
    await expect(tag).toHaveText((await buttons.nth(n - 1).getAttribute("data-tip"))!);
    // with less motion asked for, the colour and the tag stay and nothing moves
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: when === "day" ? "light" : "dark" });
    await buttons.nth(3).hover();
    await expect(tag).toBeVisible();
    expect((await accent(page, 3)).moves).toBe("none");
    // every icon large, on the design page
    await page.goto(`${CLIENT}/#/design/floor`);
    const design = page.locator("[data-design-tool-art]");
    await expect(design).toBeVisible({ timeout: 40_000 });
    // the bar in each place it knows: far out, a section, a card
    await page.locator("[data-design-hud]").screenshot({ path: `${SHOTS}/places-${when}.png` });
    await context.close();
  });
}
