/**
 * Search over the grid (2026-12-31, Josh: "the search box becomes large up into the middle menu, and when you search
 * things it fades the background out a little more, or offers search suggestions on top of that, and really is able to
 * render and bring up the primitives as visual as they are in the grid"), and the bar beside it: the search icon in the
 * middle of its button, the view a run of its own, no hand button, the council last.
 *
 *   npm run e2e -w @foundation/client -- search-stage
 */
import { mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { CLIENT, openKept, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-31_search-stage";

for (const when of ["day", "night"] as const) {
  test(`search swells out of the bar and shows cards as themselves, ${when}`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const { page, context } = await person(browser, "Ada Test", `ada-stage-${when}@normal.dev`, "company", { colorScheme: when === "day" ? "light" : "dark", deviceScaleFactor: 2 });
    await openKept(context, page, "product-bom", `Product ${when}`);
    const board = new URL(page.url()).searchParams.get("board")!;
    const picture = readFileSync(new URL("../../../docs/evidence/2026-12-30_bar-icons/places-day.png", import.meta.url));
    const { file } = await (await context.request.post(`${CLIENT}/api/files?board=${board}&name=${encodeURIComponent("Parts tray.png")}`, { data: picture, headers: { "content-type": "image/png" } })).json();
    const put = await context.request.post(`${CLIENT}/api/boards/${board}/tools/place_file`, { data: { file: file.id } });
    expect(put.ok(), await put.text()).toBe(true);
    const shot = (name: string) => page.screenshot({ path: `${SHOTS}/${name}-${when}.png`, scale: "css" });

    // the bar
    const hud = page.locator("[data-hud]");
    const mid = (sel: string) => hud.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const [button, glyph] = [await mid(".hud-search"), await mid(".hud-search svg")];
    expect(Math.hypot(button[0] - glyph[0], button[1] - glyph[1]), "the icon is in the middle of its button").toBeLessThan(0.6);
    expect(await hud.locator('[data-tool-run="view"] [data-place-tool]').evaluateAll((els) => els.map((e) => e.getAttribute("data-place-tool")))).toEqual(["all", "actual", "present"]);
    await expect(hud.locator(".hud-right > button:last-child")).toHaveAttribute("data-council-open");
    await expect(page.getByRole("button", { name: /with your hands/ })).toHaveCount(0);
    const b = (await hud.boundingBox())!;
    await page.screenshot({ path: `${SHOTS}/bar-${when}.png`, clip: { x: b.x - 8, y: b.y - 8, width: b.width + 16, height: b.height + 16 } });

    // open: the field stands where the pill stood, and this grid's cards are there before a word
    const pill = (await hud.locator("[data-tool-pill]").boundingBox())!;
    await page.keyboard.press("ControlOrMeta+f");
    const stage = page.locator(".search-stage");
    const field = stage.locator(".search-field");
    await expect(field).toBeFocused();
    await settle(page, 500);
    const line = (await stage.locator(".find-line").boundingBox())!;
    expect(Math.abs(line.y + line.height - pill.y - pill.height)).toBeLessThan(2);
    expect(Math.abs(line.x + line.width / 2 - pill.x - pill.width / 2)).toBeLessThan(2);
    await expect(stage.locator(".find-tile .find-face > *").first()).toBeVisible();
    await shot("idle");

    // words: the grid fades further, and what is found is drawn
    const shade = () => page.locator(".search-shade").evaluate((e) => Number(getComputedStyle(e, "::before").opacity));
    const before = await shade();
    await field.fill("parts");
    await expect.poll(shade).toBeGreaterThan(before + 0.2);
    await expect(stage.locator(".find-tile.is-next")).toHaveCount(1);
    await expect(stage.locator(".find-tile .rp-cells, .find-tile .note-rendered, .find-tile img").first()).toBeVisible();
    await settle(page, 700);
    await shot("found");

    // a section of that name is offered over the field, and goes there
    const section = await page.evaluate(() => Object.values((window as unknown as { __foundation: { getState(): { sections: Record<string, { id: string; name: string }> } } }).__foundation.getState().sections)[0]);
    await field.fill(section.name);
    const offer = stage.locator("[data-search-suggestions]").getByRole("button", { name: section.name }).first();
    await expect(offer).toBeVisible();
    await expect(stage.locator(".thinking-dots")).toHaveCount(0, { timeout: 15_000 });
    await settle(page, 400);
    await shot("suggestions");
    await offer.click();
    await expect(stage).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __foundation: { getState(): { snapRequest: { id?: string } | null } } }).__foundation.getState().snapRequest?.id)).toBe(section.id);

    // carried out of Search: it stands aside while the card is held, comes back on Esc, and a press on the grid closes it
    await page.keyboard.press("ControlOrMeta+f");
    await field.fill("parts");
    const tile = stage.locator(".find-tile").first();
    await expect(tile).toBeVisible();
    await settle(page, 500);
    const t = (await tile.boundingBox())!;
    await page.mouse.move(t.x + 60, t.y + 60);
    await page.mouse.down();
    await page.mouse.move(t.x + 100, t.y + 20, { steps: 4 });
    await expect.poll(() => stage.evaluate((e) => getComputedStyle(e).opacity)).toBe("0");
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect.poll(() => stage.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
    await page.mouse.click(200, 120);
    await expect(stage).toHaveCount(0);

    // nothing found says so and offers to make it
    await page.keyboard.press("ControlOrMeta+f");
    await field.fill("zzqqxx");
    await expect(stage.locator("[data-search-empty]")).toBeVisible({ timeout: 15_000 });
    await shot("nothing");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(stage).toHaveCount(0);

    // narrow: it keeps to the window, one card across
    await page.setViewportSize({ width: 400, height: 800 });
    await settle(page, 400);
    await page.keyboard.press("ControlOrMeta+f");
    await field.fill("parts");
    await expect(stage.locator(".find-tile").first()).toBeVisible();
    await settle(page, 600);
    const s = (await stage.boundingBox())!;
    expect(s.x).toBeGreaterThanOrEqual(0);
    expect(s.x + s.width).toBeLessThanOrEqual(400);
    expect(s.y).toBeGreaterThanOrEqual(44);
    await shot("narrow");
    await context.close();
  });
}
