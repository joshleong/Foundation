import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const evidence = "../../docs/evidence/2026-12-14_panel-glass";
for (const scheme of ["light", "dark"] as const) {
  test(`side panels reveal the grid and retain their controls (${scheme})`, async ({ browser }) => {
    mkdirSync(evidence, { recursive: true });
    const { context, page } = await person(browser, "Panel Test", "admin@normal.dev", "company", { colorScheme: scheme, deviceScaleFactor: 2, viewport: { width: 1720, height: 1000 } });
    await page.goto(`${CLIENT}/?rafshim#/design`);
    await expect(page.locator(".floor-demo")).toBeVisible();
    await page.locator(".floor-demo").screenshot({ path: `${evidence}/specimen-${scheme}.png` });
    await page.goto(`${CLIENT}/?board=company&rafshim`);
    await waitLive(page);
    await page.waitForFunction(() => !!(window as unknown as { __foundation?: object }).__foundation);
    const made = await context.request.post(`${CLIENT}/api/chat/channels`, { data: { kind: "open", name: "design/main", request_id: "panel-glass-conversation" } });
    expect(made.ok()).toBe(true);
    const { channel } = await made.json();
    await context.request.post(`${CLIENT}/api/chat/channels/${channel.id}/messages`, { data: { text: "The design review is ready. Keep the grid visible beside this conversation.", request_id: "panel-glass-message" } });
    await page.evaluate(async (channelId) => {
      const { pinRight } = await import("/src/chat/pinRight.ts");
      const { CHAT_SERVER } = await import("/src/chat/server.ts");
      pinRight(channelId, CHAT_SERVER);
      const { setUi } = await import("/src/state/ui.ts");
      setUi({ pane: true, tool: "chat", search: false, agents: false });
    }, channel.id);
    await expect(page.locator("[data-chat-pinned]")).toHaveAttribute("data-chat-pinned", channel.id);
    await expect(page.locator(".tool-pane")).toBeVisible();
    for (const width of [260, 400, 560]) {
      await page.evaluate(async (w) => {
        const { setUi } = await import("/src/state/ui.ts");
        setUi({ paneW: w, toolW: w });
      }, width);
      await settle(page);
      const panes = page.locator(".floor-pane:is(.side-pane, .tool-pane)");
      await expect(panes).toHaveCount(2);
      for (const pane of await panes.all()) {
        expect(await pane.evaluate((el) => getComputedStyle(el).backdropFilter)).toBe("blur(8px)");
        expect(await pane.evaluate((el) => getComputedStyle(el).backgroundColor)).toContain("0.48");
      }
      const clip = await page.locator(".world-mask").evaluate((el) => getComputedStyle(el).clipPath);
      expect(clip).toMatch(/^inset\((?:0px|[^ ]+ 0px 0px(?: 0px)?)\)$/);
      const close = page.locator(".tool-pane .tool-close");
      await expect(close).toBeVisible();
      expect(await close.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })).toBe(true);
      if (width === 400) {
        const before = await page.addStyleTag({ content: `
          :root:not([data-floor]) .world-mask { clip-path: inset(var(--floor-t) var(--floor-r) 0 0); }
          :root:not([data-theme="room"]):not([data-floor]) .floor-pane.side-pane {
            background: color-mix(in srgb, var(--color-void) 72%, transparent);
            backdrop-filter: var(--glass-blur);
          }
          :root:not([data-theme="room"]):not([data-floor]) .floor-pane.tool-pane {
            background: var(--color-void); backdrop-filter: none;
          }` });
        const oldChat = await page.addStyleTag({ content: ".chat-pinned { background: var(--color-void) !important; } .chat-pinned > :is(.chat-card-head, .chat-card-foot) { background: transparent !important; }" });
        await settle(page, 300);
        await page.screenshot({ path: `${evidence}/before-${scheme}.png` });
        for (const [i, pane] of (await panes.all()).entries()) await pane.screenshot({ path: `${evidence}/before-${scheme}-${i === 0 ? "left" : "right"}.png` });
        await oldChat.evaluate((el) => el.remove());
        await before.evaluate((el) => el.remove());
        await settle(page, 300);
      }
      await page.screenshot({ path: `${evidence}/panels-${scheme}-${width}.png` });
      if (width === 400) {
        for (const [i, pane] of (await panes.all()).entries()) await pane.screenshot({ path: `${evidence}/after-${scheme}-${i === 0 ? "left" : "right"}.png` });
        const withCards = await Promise.all((await panes.all()).map((p) => p.screenshot()));
        const hidden = await page.addStyleTag({ content: ".world { visibility: hidden !important; }" });
        await settle(page, 200);
        for (const [i, pane] of (await panes.all()).entries()) {
          expect((await pane.screenshot()).equals(withCards[i]), "grid cards affect pixels beneath each panel").toBe(false);
        }
        await hidden.evaluate((el) => el.remove());
        const composer = page.locator(".chat-pinned .chat-compose-field").first();
        await composer.fill("Review the layout");
        await expect(composer).toBeFocused();
        await page.locator(".tool-pane").screenshot({ path: `${evidence}/composer-focused-${scheme}.png` });
        await composer.fill("");
        await composer.blur();
        await page.keyboard.press("1");
        await settle(page);
        await page.screenshot({ path: `${evidence}/panels-${scheme}-100-percent.png` });
        for (let i = 0; i < 3; i++) await page.keyboard.press("-");
        await settle(page);
        await page.screenshot({ path: `${evidence}/panels-${scheme}-half-scale.png` });
      }
    }
    await page.locator(".tool-pane .tool-close").click();
    await expect(page.locator(".tool-pane")).toHaveCount(0);
    await context.close();
  });
}
