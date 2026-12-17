import { test, expect } from "@playwright/test";
import { person, toggleAgentsPanel } from "./helpers";

const shots = "../../docs/evidence/2026-12-17_council-sight";

// The account, keys and decision services are fixtures. Opening a provider never starts a model run.
for (const colorScheme of ["light", "dark"] as const) {
  test("agent and decision setup by " + colorScheme, async ({ browser }) => {
    const { page, context } = await person(browser, "Admin", "admin@normal.dev", "company", {
      colorScheme, viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2,
    });
    const theme = colorScheme === "light" ? "day" : "night";
    const key = "test-only-connection";
    const stores: unknown[] = [];
    const runs: string[] = [];
    const access = { desktop: true, screen: true, jev: false, claude: false, openai: true, openaiOverride: true };
    try {
      await page.route("**/api/boards/*/voice", route => route.fulfill({ json: access }));
      await page.route("**/api/boards/*/voice/*", route => {
        runs.push(route.request().url());
        return route.abort();
      });
      await page.route("**/api/agents/claude", route => route.fulfill({ json: {
        account: { installed: true, signedIn: true }, api: { configured: access.claude, source: access.claude ? "stored" : null },
        federated: { configured: false },
      } }));
      await page.route("**/api/agents/claude/key", route => {
        stores.push([route.request().method(), route.request().postDataJSON()]);
        access.claude = true;
        return route.fulfill({ json: { ok: true } });
      });
      await page.route("**/api/agents/available", route => route.fulfill({ json: {
        t3: "off",
        agents: [
          { key: "claude", name: "Claude", provider: "claude", ready: true, service: "Claude Code" },
          { key: "claude-api", name: "Claude", provider: "claude", ready: access.claude, service: "Anthropic API" },
          ...["openai", "gemini", "kimi", "amazon"].map(id => ({ key: "api:" + id, name: id, ready: false })),
        ],
      } }));
      await page.goto("/?rafshim#/design/agents");
      for (const width of [260, 400, 560]) {
        const demo = page.locator(`[data-design-assistant-setup="${width}"]`);
        await demo.scrollIntoViewIfNeeded();
        await page.evaluate(() => document.fonts.ready);
        await demo.evaluate(el => { (el as HTMLElement).style.height = "auto"; });
        expect(await demo.locator(".agents-scroll").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await demo.screenshot({ path: `${shots}/setup-specimen-${width}-${theme}.png` });
      }

      await page.goto("/?rafshim&board=company");
      await toggleAgentsPanel(page);
      await page.locator('[data-agents-tab="add"]').click();
      const add = page.locator("[data-add-agent]");
      await expect(add.locator("[data-add-kind]")).toHaveCount(6);
      const review = add.locator(".add-kind-card").filter({ has: page.locator('[data-add-kind="claude"]') }).locator("[data-add-ready]");
      await expect(review).toHaveText("Review Claude");
      await expect(add.locator("[data-decision-provider]")).toHaveCount(3);
      await expect(add.locator('[data-decision-provider="openai"]')).toContainText("Dedicated key");
      const panel = page.locator('[data-agents-pane="add"]');
      const resize = panel.getByRole("separator", { name: "Resize Agents" });
      for (const width of [300, 400, 560]) {
        await resize.press(width === 300 ? "Home" : "End");
        if (width === 400) for (let i = 0; i < 4; i++) await resize.press("Shift+ArrowRight");
        await expect(resize).toHaveAttribute("aria-valuenow", String(width));
        expect(await panel.locator(".agents-scroll").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await panel.screenshot({ path: `${shots}/setup-grid-${width}-${theme}.png`, scale: "css" });
      }

      const card = add.locator(".add-kind-card").filter({ has: page.locator('[data-add-kind="openai"]') });
      await card.hover();
      if (await page.evaluate(() => matchMedia("(hover:hover) and (prefers-reduced-motion:no-preference)").matches)) {
        await expect(card).not.toHaveCSS("transform", "none");
      }
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expect(card).toHaveCSS("transform", "none");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await add.locator('[data-add-kind="openai"]').click();
      await expect(add.locator("[data-add-main] [data-setup-get-key]")).toBeVisible();
      await panel.screenshot({ path: `${shots}/setup-key-${theme}.png`, scale: "css" });
      await add.locator("[data-add-change]").click();

      const desk = page.locator("[data-voice-desk]");
      const model = desk.getByRole("combobox", { name: "Decision model" });
      await add.locator('[data-decision-provider="openai"]').click();
      await expect(model).toHaveValue("openai");
      await expect(desk).toContainText("Dedicated key");
      await page.keyboard.press("Escape");
      await add.locator('[data-decision-provider="claude"]').click();
      await expect(model).toHaveValue("claude");
      const connect = desk.locator("[data-voice-claude]");
      const field = connect.locator("[data-setup-key-input]");
      await expect(field).toHaveAttribute("type", "password");
      await field.fill(key);
      expect(stores).toEqual([]);
      await connect.locator("[data-setup-key-store]").click();
      await expect(desk).toContainText("Claude key saved");
      await expect(desk).not.toContainText(key);
      expect(stores).toEqual([["PUT", { key }]]);
      await page.keyboard.press("Escape");
      await expect(add.locator('[data-decision-provider="claude"]')).toContainText("Anthropic key");
      await page.getByRole("button", { name: "Close agents panel" }).click();

      await page.goto("/#/settings/agents");
      const settings = page.locator(".setup-preferences");
      const openai = settings.locator('[data-settings-vendor="openai"]');
      const input = openai.locator("[data-setup-key-input]");
      await expect(openai).toBeVisible();
      await expect(input).toBeHidden();
      await expect(settings.locator('[data-settings-way="api"] summary')).toContainText("Ready");
      await settings.screenshot({ path: `${shots}/setup-settings-${theme}.png` });
      await openai.locator("summary").click();
      await expect(input).toBeVisible();
      await settings.screenshot({ path: `${shots}/setup-settings-expanded-${theme}.png`, animations: "disabled" });
      await openai.locator("summary").press("Enter");
      await expect(input).toBeHidden();
      await settings.locator('[data-decision-provider="jev"]').click();
      await expect(model).toHaveValue("jev");
      await expect(desk.getByLabel("TypeSafe API key")).toBeVisible();
      expect(runs).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
