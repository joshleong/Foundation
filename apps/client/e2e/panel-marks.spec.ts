/**
 * The side menu, marked and pinned (2026-12-24, Josh: "offer more icons for the left panel to help organize better …
 * better ways to visualize and organize"): the lists are one press each, a grid takes an icon and a colour, pins stand
 * first in their own order, folds are remembered, and the arrow keys walk the rows. It is each person's own menu: it is
 * kept with them on the server and no board is written.
 */

import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-24_side-panel";

for (const scheme of ["dark", "light"] as const) {
  test(`the side menu's marks, pins and keys, ${scheme}`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const p = await person(browser, "Ada Test", `ada-marks-${scheme}@normal.dev`, "company", { colorScheme: scheme, deviceScaleFactor: 2, viewport: { width: 1280, height: 1100 } });
    const page = p.page;
    const tag = ` ${Date.now().toString(36)}`;
    const made: Record<string, string> = {};
    for (const [name, parent] of [["Solar roof", ""], ["Inverter", "Solar roof"], ["Weekly plan", ""], ["Zeppelin", ""]] as const) {
      const r = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name: name + tag, kind: "grid", ...(parent ? { parent: made[parent] } : {}) } });
      made[name] = ((await r.json()) as { id: string }).id;
    }
    await page.goto(`/?board=${made["Weekly plan"]}`);
    await page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
    if (!(await page.locator(".side-pane [data-grid-row]").count())) await page.getByRole("button", { name: "Open side menu" }).click();
    const row = (n: string) => page.locator(`.side-pane [data-grid-row="${made[n]}"]`);
    const pin = (n: string) => page.locator(`.side-pane [data-pin-row="${made[n]}"]`);
    const shot = (name: string, width = 640) => page.screenshot({ path: `${SHOTS}/${name}-${scheme}.png`, clip: { x: 0, y: 0, width, height: 760 } });
    await expect(row("Solar roof")).toBeVisible();

    // the name suggests the icon; a name that says nothing keeps the grid's own mark
    await expect(row("Solar roof").locator('[data-icon="sun"]')).toBeVisible();
    await expect(row("Zeppelin").locator("[data-icon]")).toHaveCount(0);

    // Icon and colour…: found by a word, set at once, and kept for this person
    await row("Zeppelin").click({ button: "right" });
    await page.getByRole("menu").getByRole("button", { name: /Icon and colour/ }).click();
    const picker = page.locator("[data-icon-picker]");
    await picker.getByLabel("Find an icon").fill("robot");
    await page.keyboard.press("Enter");
    await picker.getByRole("button", { name: "Teal" }).click();
    await expect(row("Zeppelin").locator('[data-icon="bot"][data-tint="teal"]')).toBeVisible();
    await picker.getByLabel("Find an icon").fill("");
    await settle(page, 300);
    await shot("02_icon-and-colour");
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(row("Zeppelin").locator(".space-open")).toBeFocused();

    // pinned, twice: they stand first, in the order pinned, and Alt with an arrow puts them in another
    for (const n of ["Zeppelin", "Solar roof"]) {
      await row(n).click({ button: "right" });
      await page.getByRole("menu").getByRole("button", { name: /Pin to the top/ }).click();
      await expect(pin(n)).toBeVisible();
    }
    const pins = () => page.locator(".side-pane [data-pin-row]").evaluateAll((els) => els.map((e) => e.getAttribute("data-pin-row")));
    expect(await pins()).toEqual([made.Zeppelin, made["Solar roof"]]);
    await pin("Solar roof").locator(".space-open").focus();
    await page.keyboard.press("Alt+ArrowUp");
    await expect.poll(pins).toEqual([made["Solar roof"], made.Zeppelin]);

    // the keys: left folds, right opens and steps in, left steps out
    const roof = row("Solar roof").locator(".space-open");
    const caret = row("Solar roof").locator(".grid-caret");
    await roof.focus();
    if ((await caret.getAttribute("aria-expanded")) === "true") await page.keyboard.press("ArrowLeft");
    await expect(row("Inverter")).toHaveCount(0);
    await page.keyboard.press("ArrowRight");
    await expect(row("Inverter")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(row("Inverter").locator(".space-open")).toBeFocused();
    await shot("01_pinned-marked-and-keys", 420);
    await page.keyboard.press("ArrowLeft");
    await expect(roof).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(row("Inverter")).toHaveCount(0);

    // all of it is there after a reload, and the server has it for this person's other computers
    await page.waitForTimeout(800);
    await page.reload();
    // (a check's page starts with the menu folded: helpers.ts)
    if (!(await page.locator(".side-pane .pane-views").count())) await page.getByRole("button", { name: "Open side menu" }).click();
    await expect(pin("Zeppelin").locator('[data-icon="bot"][data-tint="teal"]')).toBeVisible({ timeout: 30_000 });
    expect(await pins()).toEqual([made["Solar roof"], made.Zeppelin]);
    await expect(row("Inverter")).toHaveCount(0);
    const kept = (await (await p.context.request.get(`${CLIENT}/api/prefs`)).json()) as { lists: Record<string, string[]>; maps: Record<string, Record<string, string[]>> };
    expect(kept.lists["menu.pinned"]).toEqual([made["Solar roof"], made.Zeppelin]);
    expect(kept.maps["menu.grid-marks"][made.Zeppelin]).toEqual(["bot", "teal"]);

    // each list is one press, and the arrows walk them
    for (const v of ["recent", "notes", "tables", "sessions", "chats", "all"]) {
      await page.locator(`[data-pane-seg="${v === "chats" ? "sessions" : v}"]`).focus();
      if (v === "chats") await page.keyboard.press("ArrowRight");
      else await page.locator(`[data-pane-seg="${v}"]`).click();
      await expect(page.locator(`[data-pane-seg="${v}"]`)).toHaveAttribute("aria-selected", "true");
      const strip = await page.locator(".pane-views").evaluate((el) => el.scrollWidth <= el.clientWidth);
      expect(strip, `${v}: the strip fits`).toBe(true);
    }
    // nothing it draws is smaller to hit than 24 px
    const small = await page.locator(".pane-views button, .pane-scroll .space-open").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 24 || e.getBoundingClientRect().width < 24).length);
    expect(small).toBe(0);
    await p.context.close();
  });
}
