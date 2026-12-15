import { test, expect } from "@playwright/test";
import { waitLive, settle } from "./helpers";

for (const colorScheme of ["light", "dark"] as const) {
  test(`grid behind the side menu and pinned chat in ${colorScheme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme });
    await page.request.post("/auth/dev", { data: { name: "Ada", email: "ada-glass@normal.dev" } });
    const created = await page.request.post("/api/chat/channels", {
      data: { kind: "open", name: "design-" + colorScheme, request_id: "panel-" + colorScheme },
    });
    expect(created.ok()).toBe(true);
    await page.addInitScript(() => localStorage.setItem("foundation-floor", JSON.stringify({ pane: true, paneW: 260, toolW: 400 })));
    await page.goto("/?rafshim#/design/floor");
    await page.locator(".floor-demo").first().screenshot({ path: info.outputPath("floor.png") });
    await page.goto("/?board=company&rafshim");
    await waitLive(page);
    await page.locator('[data-pane-seg="all"]').click();
    const grid = page.locator('.side-pane [data-grid-row="company"].is-current');
    await grid.hover();
    const gridInk = await grid.locator(".space-open").evaluate((el) => getComputedStyle(el).color);
    for (const mark of await grid.locator(".pane-glyph, .pane-when, .grid-caret, .space-move").all()) {
      if (await mark.isVisible()) expect.soft(await mark.evaluate((el) => getComputedStyle(el).color)).toBe(gridInk);
    }
    await page.locator("[data-pane-more]").click();
    await page.locator('[data-pane-pick="chats"]').click();
    const chat = page.locator(".chat-pinned");
    const field = chat.locator("textarea").first();
    const row = page.locator(".chat-pin.is-current .space-open").first();
    await row.hover();
    const selectedInk = await row.evaluate((el) => getComputedStyle(el).color);
    await expect(row.locator(".pane-label")).toHaveCSS("color", selectedInk);
    await expect(row.locator(".chat-pin-mark")).toHaveCSS("color", selectedInk);
    await page.mouse.move(720, 450);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -225);
    await page.keyboard.up("Control");
    await field.fill("Check the spacing on the grid");
    await field.press("Enter");
    await expect(chat.locator(".chat-msg").first()).toBeVisible();
    await field.fill("I can see the changes");
    await settle(page);
    await expect(page.locator(".world-mask")).toHaveCSS("clip-path", "inset(0px)");
    for (const pane of [page.locator(".side-pane"), page.locator('.tool-pane[data-tool="chat"]')]) {
      await expect(pane).toHaveCSS("backdrop-filter", /blur\(/);
      await expect(pane).toHaveCSS("background-color", /[,/] 0\.[1-6]\d*\)$/);
    }
    await expect(chat).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(chat.locator(".chat-card-foot")).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    // Composite the glass over black in day and white at night, then measure both panes.
    const contrast = await page.locator(".chat-pinned .chat-msg-time, .side-pane .chat-pin:not(.is-current) .pane-label").evaluateAll((labels, scheme) => {
      const ctx = document.createElement("canvas").getContext("2d")!;
      const luminance = () => {
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data.slice(0, 3);
        const linear = (v: number) => v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4;
        return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
      };
      return labels.map((label) => {
        ctx.fillStyle = scheme === "light" ? "black" : "white";
        ctx.fillRect(0, 0, 1, 1);
        ctx.fillStyle = getComputedStyle(label.closest(".floor-pane")!).backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
        const paper = luminance();
        ctx.fillStyle = getComputedStyle(label).color;
        ctx.fillRect(0, 0, 1, 1);
        const ink = luminance();
        return (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05);
      });
    }, colorScheme);
    await expect(chat.locator(".chat-msg-time").first()).toBeVisible();
    await expect(page.locator(".side-pane .chat-pin:not(.is-current) .pane-label").first()).toBeVisible();
    expect(Math.min(...contrast)).toBeGreaterThanOrEqual(4.5);
    await page.screenshot({ path: info.outputPath(colorScheme + ".png") });

    // Resize both panes and zoom back out. The draft stays available above the grid.
    const edge = page.locator(".tool-pane .floor-edge");
    await edge.press("Home");
    await expect(edge).toHaveAttribute("aria-valuenow", "360");
    await edge.press("Enter");
    await expect(edge).toHaveAttribute("aria-valuenow", "560");
    const menu = page.locator(".side-pane .floor-edge");
    await menu.press("End");
    await menu.press("ArrowLeft");
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, 315);
    await page.keyboard.up("Control");
    await settle(page);
    await expect(field).toHaveValue("I can see the changes");
    await page.screenshot({ path: info.outputPath("wide.png") });
  });
}
