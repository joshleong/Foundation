/**
 * The bar's tools as small models, and the tray the media one opens into (2026-12-27, Josh: "new 3d illustrative cad
 * style icons that animate", "the media icon perhaps opens up liquid glass morphism like to more options, or a place to
 * upload icons into the clipboard").
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-27_physical-polish";
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="teal"/></svg>`;
let page: Page;
let context: BrowserContext;

async function open(browser: import("@playwright/test").Browser, dark: boolean) {
  ({ page, context } = await person(browser, "Tray Test", "tray@normal.dev", "company", { colorScheme: dark ? "dark" : "light", deviceScaleFactor: 2 }));
  const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Tray ${Date.now()}` } });
  await page.goto(`${CLIENT}/?board=${(await made.json()).id}`);
  await waitLive(page);
}
test.afterEach(async () => context?.close());
const media = () => page.locator('[data-tool-where="bar"][data-tool-id="media"]');
const tray = () => page.locator("[data-media-tray]");

for (const mode of ["day", "night"]) {
  test(`the bar and its tray, ${mode}`, async ({ browser }) => {
    await open(browser, mode === "night");
    await expect(page.locator("[data-tool-pill] [data-tool-art]")).toHaveCount(6);
    // each model inside its own button: none overlaps the next
    expect(await page.locator("[data-tool-where='bar']").evaluateAll((els) => els.every((e) => {
      const [b, a] = [e.getBoundingClientRect(), e.querySelector("svg")!.getBoundingClientRect()];
      return a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
    }))).toBe(true);
    await page.locator("[data-tool-pill]").screenshot({ path: `${SHOTS}/bar-${mode}.png` });
    await media().click();
    await expect(tray()).toBeVisible();
    await expect(media()).toHaveAttribute("aria-expanded", "true");
    await page.locator("[data-tray-files]").setInputFiles([{ name: "gear.svg", mimeType: "image/svg+xml", buffer: Buffer.from(ICON) }, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") }]);
    await expect(tray().locator("[data-tray-clip] img")).toHaveCount(1);
    await expect(tray().getByRole("status")).toContainText("1 on the clipboard. 1 not kept");
    await settle(page, 500);
    const b = (await tray().boundingBox())!;
    const m = (await media().boundingBox())!;
    expect(b.y + b.height, "it stands clear of its button").toBeLessThan(m.y);
    expect(b.x).toBeGreaterThanOrEqual(0);
    await expect(page.locator(".f-tip.is-on"), "its tooltip does not lie over it").toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/tray-${mode}.png`, clip: { x: b.x - 80, y: b.y - 40, width: b.width + 160, height: b.height + 120 } });
  });
}

test("the tray by hand and by keys: a clip goes on the grid, a file is still two presses away, Escape gives the button back", async ({ browser }) => {
  await open(browser, false);
  const pictures = () => page.evaluate(() => Object.keys((window as unknown as { __foundation: { getState(): { media: object } } }).__foundation.getState().media).length);
  await media().focus();
  await page.keyboard.press("Enter");
  await expect(tray().locator("[data-tray-way]").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(tray()).toHaveCount(0);
  await expect(media()).toBeFocused();
  // pressed again, it closes; so does a press anywhere else
  await media().click();
  await media().click();
  await expect(tray()).toHaveCount(0);
  await media().click();
  await page.mouse.click(20, 400);
  await expect(tray()).toHaveCount(0);
  // a picture kept, then put on the section
  await media().click();
  await page.locator("[data-tray-files]").setInputFiles({ name: "gear.svg", mimeType: "image/svg+xml", buffer: Buffer.from(ICON) });
  await expect(tray().locator("[data-tray-clip]")).toHaveCount(1);
  expect(await pictures(), "keeping it put nothing on the grid").toBe(0);
  await tray().locator("[data-tray-clip]").click();
  await expect(tray()).toHaveCount(0);
  await expect.poll(pictures, { timeout: 15_000 }).toBe(1);
  // the file picker
  await media().click();
  const chooser = page.waitForEvent("filechooser");
  await tray().locator('[data-tray-way="media"]').click();
  await (await chooser).setFiles({ name: "note.svg", mimeType: "image/svg+xml", buffer: Buffer.from(ICON) });
  await expect.poll(pictures, { timeout: 15_000 }).toBe(2);
  // the recorder opens and waits: nothing is recording
  await media().click();
  await tray().locator('[data-tray-way="voice"]').click();
  await expect(tray()).toHaveCount(0);
});

test("a part of the screen is recorded from the tray: the browser asks which screen, and the clipboard beside it says so", async ({ browser }) => {
  await open(browser, true);
  await page.evaluate(() => (navigator.mediaDevices.getDisplayMedia = () => new Promise(() => {})));
  await media().click();
  await settle(page, 500);
  await tray().screenshot({ path: "../../docs/evidence/2026-12-30_record-area/04_media-tray-night.png" });
  await tray().locator('[data-tray-way="record-area"]').click();
  await expect(tray()).toHaveCount(0);
  const live = page.locator('[data-tool-body="capture"] [data-live]');
  await expect(live).toHaveAttribute("data-live", "choosing");
  await live.getByRole("button", { name: "Cancel" }).click();
  await expect(live).toHaveCount(0);
});

test("with less motion asked for, nothing on the bar moves", async ({ browser }) => {
  await open(browser, false);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await media().hover();
  expect(await media().locator(".tool-model *").evaluateAll((els) => [...new Set(els.map((e) => getComputedStyle(e).animationName))])).toEqual(["none"]);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(() => media().locator(".art-accent").evaluate((e) => getComputedStyle(e).animationName)).toBe("art-rise");
});
