/**
 * A model on the server's own computer as an agent (2026-12-24, card harness-local-model), in a real browser on the real
 * routes, with a stand-in model server on loopback: an admin connects it from the add flow (an address that is refused,
 * one where nothing answers, then the right one), picks its model and seats it; ChatForm lists it as here and ready; and
 * Settings → Agents shows it, and forgets it after asking. What it answers is the server's own test
 * (apps/server/test/local-model.test.ts): this server's agents are scripted.
 */

import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test, expect, type Page } from "@playwright/test";
import { CLIENT, person, settle, toggleAgentsPanel } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-24_local-model";

const models = createServer((req, res) => {
  res.writeHead(req.url === "/v1/models" ? 200 : 404, { "content-type": "application/json" });
  res.end(JSON.stringify(req.url === "/v1/models" ? { data: [{ id: "qwen3:8b" }, { id: "llama3.2:3b" }, { id: "nomic-embed-text" }] } : {}));
});
let address = "";
test.beforeAll(async () => {
  await new Promise<void>((ok) => models.listen(0, "127.0.0.1", ok));
  address = `http://127.0.0.1:${(models.address() as AddressInfo).port}/v1`;
});
test.afterAll(() => new Promise<void>((ok) => void models.close(() => ok())));

const add = (p: Page) => p.locator("[data-add-agent]");

test("an admin connects a model on this computer, seats it, finds it in ChatForm, and forgets it", async ({ browser }) => {
  const { page: p, context: c } = await person(browser, "Admin", "admin@normal.dev");
  await toggleAgentsPanel(p);
  await p.locator('[data-agents-tab="add"]').click();
  const tile = add(p).locator('[data-add-kind="local"]');
  await expect(tile).toContainText("needs its address");
  await tile.click();
  const setup = add(p).locator("[data-setup-local]");
  const field = setup.locator("[data-setup-local-address]");
  await expect(field).toHaveValue("http://127.0.0.1:11434/v1");
  await field.fill("http://example.com/v1");
  await setup.locator("[data-setup-local-connect]").click();
  await expect(setup.locator("[data-setup-local-fault]")).toContainText("a number on your own network");
  await field.fill("http://127.0.0.1:9/v1");
  await setup.locator("[data-setup-local-connect]").click();
  await expect(setup.locator("[data-setup-local-fault]")).toContainText("Is the model server running?");
  await settle(p, 300);
  await add(p).screenshot({ path: `${SHOTS}/01_nothing-answers-night.png` });
  await field.fill(address);
  await field.press("Enter");
  await expect(setup).toHaveAttribute("data-setup-local", "on");
  await expect(setup.locator("[data-setup-local-fault]")).toHaveCount(0);
  await expect(setup).toContainText("Ready · qwen3:8b");
  await settle(p, 300);
  await add(p).screenshot({ path: `${SHOTS}/02_connected-night.png` });

  await add(p).getByRole("button", { name: "Next" }).click();
  await expect(add(p).locator("[data-setup-model]")).toHaveCount(2); // the embedding model isn't for talking to
  await add(p).locator('[data-setup-model="llama3.2:3b"]').click();
  await add(p).locator('[data-add-step="character"] button').click();
  await add(p).getByRole("button", { name: "Next" }).click();
  await add(p).locator("[data-add-alias]").fill("Hearth");
  await settle(p, 300);
  await add(p).screenshot({ path: `${SHOTS}/03_name-night.png` });
  await add(p).locator("[data-add-submit]").click();
  await expect(p.getByRole("status").filter({ hasText: /Hearth \(Local\) is on the council/ })).toHaveCount(1);

  await p.goto("/?rafshim#/chat/agents");
  const row = p.locator('[data-agent-row="Local"]');
  await expect(row).toContainText("on this computer");
  await expect(row).toHaveAttribute("data-tip", "qwen3:8b, on the server's own computer or network"); // the server's default, not the seat's own
  await settle(p, 400);
  await p.screenshot({ path: `${SHOTS}/04_chatform-agents-night.png` });

  await p.goto("/?rafshim#/settings/agents");
  const way = p.locator('[data-settings-vendor="local"]');
  await way.locator("summary").click();
  await expect(way.locator("[data-setup-model]")).toHaveCount(2);
  await settle(p, 300);
  await way.screenshot({ path: `${SHOTS}/05_settings-night.png` });
  await way.getByRole("button", { name: "Forget…" }).click();
  await way.locator("[data-setup-local-forget]").click();
  await expect(way.locator("[data-setup-local]")).toHaveAttribute("data-setup-local", "off");
  expect((await (await c.request.get(`${CLIENT}/api/agents/local`)).json()).local.configured).toBe(false);
  await c.close();
});

test("#/design → Agent setup: to connect, connected, and nothing answering, at 260 and 400 px, day and night", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const { page: p, context: c } = await person(browser, "Admin", "admin@normal.dev", "company", { colorScheme: scheme });
    await p.setViewportSize({ width: 1440, height: 1600 });
    await p.goto("/?rafshim#/design/agents");
    const demo = p.locator("[data-design-local-model]");
    await demo.scrollIntoViewIfNeeded();
    await settle(p, 500);
    await demo.screenshot({ path: `${SHOTS}/10_design-${scheme === "light" ? "day" : "night"}.png` });
    for (const pane of await demo.locator(".agents-scroll").all()) expect(await pane.evaluate((n) => n.scrollWidth - n.clientWidth)).toBeLessThanOrEqual(0);
    await c.close();
  }
});
