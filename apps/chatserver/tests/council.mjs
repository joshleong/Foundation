// Two windows on a scratch shared server. Vite proxies to the local Rust server (docs/shared-grids.md).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import * as Y from "yjs";

const port = Number(process.env.FOUNDATION_CLIENT_PORT);
assert(Number.isInteger(port) && port > 0 && port < 65536, "Set FOUNDATION_CLIENT_PORT to the local Vite port");
const baseURL = `http://localhost:${port}`;
const board = "roster-" + randomUUID();
const out = process.env.COUNCIL_SHOTS;
const browser = await chromium.launch();
const failures = [];

async function person(name, colorScheme) {
  const context = await browser.newContext({ baseURL, colorScheme, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const res = await context.request.post("/auth/dev", { headers: { origin: baseURL }, data: { name, email: name.toLowerCase() + "@example.com" } });
  assert.equal(res.status(), 200, "Use a scratch server with dev login");
  const page = await context.newPage();
  page.on("pageerror", (e) => failures.push(e.message));
  page.setDefaultTimeout(15000);
  await page.addInitScript(() => localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null })));
  return page;
}

async function seed(page) {
  const d = new Y.Doc();
  d.getMap("grid").set("tracks", { cols: [1560], rows: [1160] });
  d.getMap("sections").set("review", { id: "review", name: "Design review", c0: 0, c1: 0, r0: 0, r1: 0 });
  const seat = { key: "claude", name: "Claude", provider: "claude", where: "cloud", service: "Shared council seat", tools: false, by: "import:desktop", byName: "Desktop import", at: Date.now() };
  d.getMap("agents").set("*", [
    { ...seat, id: "s1", alias: "Maple", avatarKey: "mesh:anime:aoi" },
    { ...seat, id: "s2", alias: "Aster", role: "lead", avatarKey: "mesh:animals:mochi" },
    { ...seat, id: "s3", alias: "Wren", avatarKey: "mesh:abstract:quad" },
    { ...seat, id: "s4", alias: "Robin", key: "t3:sample", avatarKey: "mesh:animals:mochi" },
  ]);
  d.getMap("agents").set("review", [{ ...seat, id: "s5", alias: "Cedar", role: "builder", avatarKey: "mesh:anime:midori" }]);
  const res = await page.request.post("/api/boards/import", {
    headers: { origin: baseURL },
    data: { name: "Studio", id: board, request_id: board, update: Buffer.from(Y.encodeStateAsUpdate(d)).toString("base64") },
  });
  assert.equal(res.status(), 200, "tester@example.com must be a scratch server admin");
}

async function shot(selector, name) {
  if (!out) return;
  await selector.scrollIntoViewIfNeeded();
  await selector.page().mouse.move(6, 6);
  await selector.page().waitForTimeout(550);
  await selector.screenshot({ path: `${out}/${name}.png` });
}

async function open(page, members = 5) {
  page.on("request", (req) => {
    const path = new URL(req.url()).pathname;
    if (/^\/api\/(agent$|agents\/claude|t3host|boards\/[^/]+\/council)/.test(path)) failures.push(path);
  });
  await page.goto(`/?rafshim&board=${board}`);
  await page.waitForFunction(() => window.__foundationBoard?.()?.status === "live");
  await page.locator("[data-council-open]").click();
  await expect(page.locator(`[data-council="${members}"] button.council-figure img`)).toHaveCount(members, { timeout: 15000 });
  await expect(page.locator('button.council-figure[aria-label^="Cedar,"]')).toBeVisible();
  await expect(page.locator('[data-fig-id="mesh:animals:mochi"]')).toHaveCount(2);
  await expect(page.locator("[data-council-shared]")).toHaveCount(members);
  await expect(page.locator("[data-council-offline], .hud-talk")).toHaveCount(0);
  await expect(page.locator("[data-council-say]")).toHaveCount(0);
}

try {
  const day = await person("Tester", "light");
  const night = await person("Jamie", "dark");
  await seed(day);
  for (const [page, theme] of [[day, "day"], [night, "night"]]) {
    if (out) {
      await page.goto("/?rafshim#/design/agents");
      for (const w of [260, 400, 560]) {
        const panel = page.locator(`[data-design-shared-add="${w}"]`);
        await shot(panel, `design-${w}-${theme}`);
        assert(await panel.evaluate((p) => p.scrollWidth <= p.clientWidth + 1), "No horizontal overflow");
      }
    }
    await open(page);
    await shot(page.locator("[data-council]"), "council-" + theme);
    await page.locator("[data-council-add]").click();
    await expect(page.getByRole("radio", { name: "Claude", exact: true })).toBeChecked();
    await page.locator("[data-add-alias]").fill("Rowan");
    await page.locator('[data-add-role] [data-role-pick="reviewer"]').click();
    await shot(page.locator("[data-agents-pane]"), "add-" + theme);
  }
  await night.locator('[data-agents-tab="council"]').click();
  await day.locator("[data-add-alias]").press("Enter");
  const row = (p) => p.locator("[data-shared-council] button").filter({ hasText: "Rowan" });
  for (const [page, theme] of [[day, "day"], [night, "night"]]) {
    await expect(row(page)).toContainText("Reviewer", { timeout: 12000 });
    await expect(page.locator('[data-shared-place="review"]')).toContainText("Cedar");
    await shot(page.locator("[data-agents-pane]"), "roster-" + theme);
  }
  await row(night).click();
  const profile = night.locator('[data-agent-info="Rowan"]:not([data-agent-sheet])');
  await profile.locator('[data-role-pick="builder"]').click();
  await expect(row(day)).toContainText("Builder", { timeout: 12000 });
  night.once("dialog", (d) => d.dismiss());
  await profile.locator(".agent-info-off").click();
  await expect(row(day)).toHaveCount(1);
  night.once("dialog", (d) => d.accept());
  await profile.locator(".agent-info-off").click();
  await expect(row(day)).toHaveCount(0, { timeout: 12000 });
  await day.locator('[data-shared-place="review"] button').click();
  await expect(day.locator('[data-agent-info="Cedar"]')).toBeVisible();
  await day.locator("[data-council-add]").click();
  await expect(day.locator("[data-shared-add]")).toHaveAttribute("data-add-place", "review");
  await day.getByRole("radio", { name: "Gemini", exact: true }).check();
  await day.locator("[data-add-submit]").click();
  await expect(day.locator('[data-shared-place="review"] .council-talk-seat')).toHaveCount(2);
  await day.reload();
  await day.waitForFunction(() => window.__foundationBoard?.()?.status === "live");
  await day.locator("[data-council-open]").click();
  const tools = day.locator("[data-council-box-toggle]");
  if (await tools.getAttribute("aria-expanded") === "false") await tools.click();
  await day.locator("[data-council-panel]").click();
  await expect(day.locator('[data-shared-place="review"] .council-talk-seat')).toHaveCount(2);
  await expect(day.locator('[data-shared-place="*"] .council-talk-seat')).toHaveCount(4);
  // A desktop can update before the shared server does. No /claude probe or install prompt on either.
  await night.route("**/api/capabilities", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    delete json.gridCouncil;
    await route.fulfill({ response, json });
  });
  await night.goto("/?rafshim#/settings/agents");
  await night.reload();
  await expect(night.locator("[data-settings-shared-agents]")).toContainText("This computer");
  await expect(night.locator("[data-settings-claude]")).toHaveCount(0);
  await open(night, 6); // The four Grid members, Cedar and Gemini.
  await night.locator("[data-council-add]").click();
  await expect(night.locator("[data-add-agent]")).toContainText("needs an update");
  await expect(night.locator("[data-add-submit]")).toHaveCount(0);
  assert.deepEqual(failures, []);
  console.log("Two clients, grid and section, portraits, keyboard add, role, cancelled and confirmed removal, reload, no runtime requests: passed.");
} finally {
  await browser.close();
}
