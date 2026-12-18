/** These provider and T3 responses are local fixtures. Opening setup never starts a run. */
import { expect, test } from "@playwright/test";
import { person, toggleAgentsPanel } from "./helpers";

test("a ready seat opens for review, Jev opens voice, and one OpenAI key covers both uses", async ({ browser }) => {
  const { page, context } = await person(browser, "Admin", "admin@normal.dev");
  const vendor = { vendor: "openai", label: "ChatGPT", company: "OpenAI", model: "fixture", keyPage: "https://platform.openai.com/api-keys", keyHint: "sk-…", configured: false };
  const runs: string[] = [];
  const submitted: unknown[] = [];
  const key = "fixture-for-setup-only";
  const addresses: string[] = [];
  page.on("request", (request) => addresses.push(request.url()));
  try {
    await page.route("**/api/agents/available", (route) => route.fulfill({ json: {
      t3: "running",
      agents: [{ key: "t3:codex", name: "Codex", provider: "chatgpt", ready: true, where: "cloud", service: "Test session" }],
    } }));
    await page.route("**/api/t3host/**", (route) => {
      if (route.request().method() !== "GET") runs.push(route.request().url());
      return route.fulfill({ json: {} });
    });
    await page.route("**/api/agents/vendors", (route) => route.fulfill({ json: { vendors: [vendor] } }));
    await page.route("**/api/agents/vendors/openai/key", (route) => {
      submitted.push([route.request().method(), route.request().postDataJSON()]);
      vendor.configured = true;
      return route.fulfill({ json: { vendor } });
    });
    await page.route("**/api/boards/*/voice**", (route) => {
      if (route.request().method() !== "GET") runs.push(route.request().url());
      return route.fulfill({ json: { desktop: false, screen: false, jev: false, openai: vendor.configured } });
    });

    await toggleAgentsPanel(page);
    await page.locator('[data-agents-tab="add"]').click();
    const add = page.locator("[data-add-agent]");
    await expect(add.locator("[data-add-kind]")).toHaveCount(6);
    const ready = add.locator("[data-add-ready]");
    await expect(ready).toHaveText("Review ChatGPT in T3");
    await ready.click();
    await expect(add).toHaveAttribute("data-add-on", "name");
    const session = add.getByRole("checkbox", { name: /Start a session/ });
    await expect(session).not.toBeChecked();
    await session.check();
    await expect(add.locator("[data-add-submit]")).toHaveText("Add and ask");
    await add.locator("[data-add-change]").click();
    await ready.click();
    await expect(session).not.toBeChecked();
    await add.locator("[data-add-change]").click();
    await add.locator('[data-add-kind="openai"]').click();
    await expect(add.locator("[data-add-main] [data-setup-get-key]")).toHaveText("Get a key from OpenAI");
    await expect(add.locator("[data-setup-key-guide]")).toContainText("API account");
    await expect(add.locator("[data-add-next]")).toBeDisabled();
    await add.locator("[data-add-change]").click();

    await add.locator("[data-add-jev]").click();
    const desk = page.locator("[data-voice-desk]");
    const model = desk.getByRole("combobox", { name: "Decision model" });
    await expect(model).toHaveValue("jev");
    await expect(desk.getByLabel("TypeSafe API key")).toBeVisible();
    await model.selectOption("openai");
    const connect = desk.locator("[data-voice-openai]");
    await expect(connect.locator("[data-setup-get-key]")).toBeVisible();
    const input = connect.locator("[data-setup-key-input]");
    await expect(input).toHaveAttribute("type", "password");
    await input.fill(key);
    expect(submitted).toEqual([]);
    await connect.locator("[data-setup-key-store]").click();
    await expect(connect).toHaveCount(0);
    await expect(model).toHaveValue("openai");
    await expect(desk.locator("[data-setup-forget]")).toHaveCount(0);
    await expect(desk).not.toContainText(key);
    expect(submitted).toEqual([["PUT", { key }]]);
    expect(addresses.some((url) => url.includes(key))).toBe(false);
    expect(runs).toEqual([]);
  } finally {
    await context.close();
  }
});
