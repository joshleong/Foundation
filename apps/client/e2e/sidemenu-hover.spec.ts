/**
 * A card under the pointer comes up on a soft landing (2026-12-13), and a grid in the side menu has a right-click menu:
 * open, rename where it stands (no box), a new grid inside, a copy, its link, bring to the top, archive (never deleted)
 * and Archived grids to bring it back.
 */

import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, frame } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-13_hover-and-grid-menu";

for (const scheme of ["dark", "light"] as const) {
  test(`hover lift and the grid menu, ${scheme}`, async ({ browser }) => {
    test.setTimeout(180_000);
    mkdirSync(SHOTS, { recursive: true });
    const p = await person(browser, "Ada Test", `ada-menu-${scheme}@normal.dev`, "company", { colorScheme: scheme, deviceScaleFactor: 2 });
    const page = p.page;
    const name = `Rig ${Date.now().toString(36)}`;
    const made = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name } });
    const board = ((await made.json()) as { id: string }).id;
    await p.context.request.post(`${CLIENT}/api/boards/${board}/tools/add_note`, { data: { title: "Brief", markdown: "The hub, wall 2 mm." } });
    await p.context.request.post(`${CLIENT}/api/boards/${board}/tools/add_table`, { data: { name: "Parts", columns: ["Part", "Qty"], rows: [["bolt", "4"]] } });
    await page.goto(`/?board=${board}`);
    await page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
    await frame(page, "all");
    await page.mouse.move(4, 450);
    await settle(page, 600);

    // the card under the pointer comes up with a soft shade
    const note = page.locator(".frame-anchor:has(.note-card) .frame-card").first();
    const rest = await note.evaluate((el) => getComputedStyle(el).translate);
    await note.hover({ position: { x: 80, y: 80 } });
    await settle(page, 450);
    const up = await note.evaluate((el) => ({ t: getComputedStyle(el).translate, s: getComputedStyle(el).boxShadow }));
    expect(rest === "none" || rest === "0px").toBe(true);
    expect(up.t).toBe("0px -2px");
    expect(up.s).not.toBe("none");
    const table = page.locator(".table-anchor .table-card").first();
    await table.hover({ position: { x: 120, y: 120 } });
    await settle(page, 450);
    expect(await table.evaluate((el) => getComputedStyle(el).translate)).toBe("0px -2px");
    const b = (await table.boundingBox())!;
    await page.screenshot({ path: `${SHOTS}/01_table-hover-${scheme}.png`, clip: { x: b.x - 40, y: b.y - 80, width: b.width + 80, height: b.height + 140 } });

    // the side menu: open it and right-click this grid
    await page.keyboard.press("Escape");
    if (!(await page.locator(`[data-grid-row="${board}"]`).count())) await page.getByRole("button", { name: "Open side menu" }).click();
    const row = page.locator(`[data-grid-row="${board}"]`);
    await expect(row).toBeVisible({ timeout: 10_000 });
    await row.click({ button: "right" });
    const menu = page.locator(".context-menu");
    for (const item of ["Open", "Rename", "Make a copy", "Copy its link", "Archive…"]) await expect(menu.getByRole("button", { name: new RegExp(`^.{0,3}${item}`) })).toBeVisible();
    await settle(page, 400);
    await page.screenshot({ path: `${SHOTS}/02_grid-menu-${scheme}.png` });

    // rename where it stands: the same words, no box
    await menu.getByRole("button", { name: /Rename/ }).click();
    const input = row.locator(".pane-rename");
    await expect(input).toBeFocused();
    const look = await input.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, outline: getComputedStyle(el).outlineStyle }));
    expect(look).toEqual({ bg: "rgba(0, 0, 0, 0)", outline: "none" });
    await page.screenshot({ path: `${SHOTS}/03_rename-in-place-${scheme}.png`, clip: { x: 0, y: (await row.boundingBox())!.y - 60, width: 360, height: 140 } });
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
    await page.locator("[data-archived-grids]").click();
    await expect(menu.getByRole("button", { name: new RegExp(`${name} hub copy`) })).toBeVisible();
    await settle(page, 400);
    await page.screenshot({ path: `${SHOTS}/04_archived-grids-${scheme}.png` });
    await menu.getByRole("button", { name: new RegExp(`${name} hub copy`) }).click();
    await expect(page.locator(`[data-grid-row][data-space-name="${name} hub copy"]`)).toBeVisible({ timeout: 10_000 });
    await p.context.close();
  });
}
