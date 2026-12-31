/**
 * A card lifts under the pointer and settles on leave. A grid in the side menu has a right-click menu:
 * open, rename where it stands (no box), a new grid inside, a copy, its link, bring to the top, archive (never deleted)
 * and Archived grids to bring it back.
 */

import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { CLIENT, person, settle, frame } from "./helpers";

function appearance(el: Element) {
  const { translate, transform, boxShadow, borderColor } = getComputedStyle(el);
  const { x, y, width, height } = el.getBoundingClientRect();
  return { translate, transform, boxShadow, borderColor, x, y, width, height };
}

for (const scheme of ["dark", "light"] as const) {
  test(`cards lift on hover and grids keep their menu, ${scheme}`, async ({ browser }, info) => {
    test.setTimeout(180_000);
    const p = await person(browser, "Ada Test", `ada-menu-${scheme}@normal.dev`, "company", { colorScheme: scheme, deviceScaleFactor: 2, extraHTTPHeaders: { origin: CLIENT } });
    const page = p.page;
    const name = `Rig ${Date.now().toString(36)}`;
    const made = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name } });
    expect(made.ok(), await made.text()).toBeTruthy();
    const board = ((await made.json()) as { id: string }).id;
    const add = async (tool: string, data: object) => {
      const result = await p.context.request.post(`${CLIENT}/api/boards/${board}/tools/${tool}`, { data: { ...data, request_id: randomUUID() } });
      expect(result.ok(), await result.text()).toBeTruthy();
    };
    await add("add_note", { title: "Brief", markdown: "The hub, wall 2 mm." });
    await add("add_table", { name: "Parts", columns: ["Part", "Qty"], rows: [["bolt", "4"]] });
    await page.goto(`/?board=${board}`);
    await page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
    await frame(page, "all");
    await page.mouse.move(4, 450);
    await settle(page, 600);

    const note = page.locator(".frame-anchor:has(.note-card) .frame-card").first();
    const table = page.locator(".table-anchor .table-card").first();
    for (const card of [note, table]) {
      const before = await card.evaluate(appearance);
      await card.hover();
      await expect(card).toHaveCSS("translate", "0px -2px");
      const hover = await card.evaluate(appearance);
      expect(hover.y).toBeLessThan(before.y);
      expect(hover.boxShadow).not.toBe(before.boxShadow);
      expect(hover).toEqual({ ...before, y: hover.y, translate: "0px -2px", boxShadow: hover.boxShadow });
      await expect(card.locator(":scope > .card-pill")).toBeHidden();
      await page.mouse.move(4, 450);
      await expect.poll(() => card.evaluate(appearance)).toEqual(before);
    }
    await table.hover();
    await settle(page, 450);
    const b = (await table.boundingBox())!;
    await page.screenshot({ path: info.outputPath(`01_table-hover-${scheme}.png`), clip: { x: b.x - 40, y: b.y - 80, width: b.width + 80, height: b.height + 140 } });

    // the side menu: open it and right-click this grid
    await page.keyboard.press("Escape");
    if (!(await page.locator(`[data-grid-row="${board}"]`).count())) await page.getByRole("button", { name: "Open side menu" }).click();
    const row = page.locator(`[data-grid-row="${board}"]`);
    await expect(row).toBeVisible({ timeout: 10_000 });
    await row.click({ button: "right" });
    const menu = page.locator(".context-menu");
    for (const item of ["Open", "Rename", "Make a copy", "Copy its link", "Archive…"]) await expect(menu.getByRole("button", { name: new RegExp(`^.{0,3}${item}`) })).toBeVisible();
    await settle(page, 400);
    await page.screenshot({ path: info.outputPath(`02_grid-menu-${scheme}.png`) });

    // rename where it stands: the same words, no box
    await menu.getByRole("button", { name: /Rename/ }).click();
    const input = row.locator(".pane-rename");
    await expect(input).toBeFocused();
    const look = await input.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, outline: getComputedStyle(el).outlineStyle }));
    expect(look).toEqual({ bg: "rgba(0, 0, 0, 0)", outline: "none" });
    await page.screenshot({ path: info.outputPath(`03_rename-in-place-${scheme}.png`), clip: { x: 0, y: (await row.boundingBox())!.y - 60, width: 360, height: 140 } });
    await page.keyboard.type(`${name} hub`);
    await page.keyboard.press("Enter");
    await expect(row).toHaveAttribute("data-space-name", `${name} hub`, { timeout: 8000 });

    // a copy, as a new grid
    await row.click({ button: "right" });
    await menu.getByRole("button", { name: /Make a copy/ }).click();
    await expect(page.locator(`[data-grid-row][data-space-name="${name} hub copy"]`)).toBeVisible({ timeout: 15_000 });

    // archive it: asked first, then off the list, and back from Archived grids
    await page.locator(`[data-grid-row][data-space-name="${name} hub copy"]`).click({ button: "right" });
    await menu.getByRole("button", { name: /Archive…/ }).click();
    await menu.getByRole("button", { name: /Archive it/ }).click();
    await expect(page.locator(`[data-grid-row][data-space-name="${name} hub copy"]`)).toHaveCount(0, { timeout: 8000 });
    // Archived grids opens in the panel, its grids as rows with Restore (2026-12-21)
    await page.locator("[data-archived-grids]").click();
    const restore = page.locator("[data-archived-row]").getByRole("button", { name: `Restore ${name} hub copy` });
    await expect(restore).toBeVisible();
    await settle(page, 400);
    await page.screenshot({ path: info.outputPath(`04_archived-grids-${scheme}.png`) });
    await restore.click();
    await expect(page.locator(`[data-grid-row][data-space-name="${name} hub copy"]`)).toBeVisible({ timeout: 10_000 });
    await p.context.close();
  });
}
