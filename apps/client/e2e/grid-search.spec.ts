import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const grid = JSON.parse(readFileSync(new URL("../../../docs/grids/first-swarm.grid.json", import.meta.url), "utf8"));

for (const shared of [true, false]) test(`open an imported Grid by title from Today on a ${shared ? "shared" : "full"} server`, async ({ page, request }) => {
  const theme = shared ? "day" : "night";
  const data = { name: "Studio", email: `studio-search-${theme}@normal.dev` };
  for (const client of [page.request, request]) expect((await client.post("/auth/dev", { data })).ok()).toBeTruthy();
  const name = shared ? "Arc A6.1 · Illustrated assembly" : "Arc A6.2 · Joint study";
  const response = await request.post("/api/grids", { data: { grid, name, request_id: randomUUID() } });
  expect(response.ok(), await response.text()).toBeTruthy();
  const imported = await response.json();
  expect(imported).toMatchObject({ name, cards: grid.cards.length, dropped: 0 });
  const id = imported.board as string;
  await page.addInitScript(night => localStorage.setItem("foundation-night", night), shared ? "0" : "1");
  if (shared) await page.route("**/api/capabilities", route => route.fulfill({ json: { grids: "sync" } }));
  let searches = 0;
  await page.route("**/api/search?*", route => {
    searches++;
    if (shared) return route.fulfill({ status: 404 });
    return route.fulfill({ json: { hits: [
      { id: "board:" + id, title: name, source: "board", snippet: "", score: 1 },
      { id: "board:card", objectId: "card", title: "Assembly details", source: "board", snippet: "Inspect the joints", score: 1 },
    ] } });
  });
  await page.goto("/?rafshim#/today");
  const row = page.locator(`.side-pane [data-grid-row="${id}"]`);
  await expect(row).toBeVisible({ timeout: 45_000 });
  await expect(page.locator("html")).toHaveClass(shared ? /^(?!.*is-night)/ : /is-night/);
  await page.keyboard.press("Control+k");
  const field = page.getByRole("combobox", { name: /Search commands/ });
  await field.fill(shared ? "Illustrated assembly" : "A6.2 joint");
  const first = page.getByRole("option").first();
  await expect(first).toContainText(name);
  await expect(first).toHaveAttribute("aria-selected", "true");
  if (!shared) await expect(page.getByRole("option", { name: /Assembly details/ })).toBeVisible();
  await expect(page.getByRole("option").filter({ hasText: name })).toHaveCount(1);
  await expect(page.locator(".cmd-empty")).toHaveCount(0);
  if (process.env.E2E_GRID_SEARCH_EVIDENCE) {
    await page.getByRole("dialog", { name: "Command bar" }).screenshot({
      path: join(process.env.E2E_GRID_SEARCH_EVIDENCE, theme + ".png"), animations: "disabled",
    });
  }
  await field.press("Enter");
  await expect(row).toHaveClass(/is-current/);
  await expect(page.locator(".today")).toHaveCount(0);
  if (shared) expect(searches).toBe(0);
});

test("search waits for the signed-in list, excludes internal Grids and follows permission changes", async ({ page }) => {
  const data = { name: "Reader", email: "reader-search@normal.dev" };
  expect((await page.request.post("/auth/dev", { data })).ok()).toBeTruthy();
  await page.addInitScript(() => localStorage.setItem("foundation-boards", JSON.stringify([
    { id: "other", name: "Arc · Another account", role: "viewer" },
  ])));
  await page.route("**/api/capabilities", route => route.fulfill({ json: { grids: "sync" } }));
  let state = "offline";
  await page.route("**/api/boards", route => {
    if (state === "offline") return route.fulfill({ status: 503 });
    if (state === "revoked") return route.fulfill({ status: 403 });
    return route.fulfill({ json: { boards: [
      { id: "parent", name: "Design", role: "viewer" },
      { id: "sample", name: "Arc · Current", parent: "parent", role: "viewer" },
      { id: "foundation-plan", name: "Arc · Internal", role: "viewer" },
      { id: "notes", name: "Arc · Notebook", kind: "note", role: "viewer" },
    ] } });
  });
  await page.goto("/?rafshim#/today");
  await expect(page.locator('.side-pane [data-grid-row="other"]')).toBeVisible({ timeout: 45_000 });
  await page.keyboard.press("Control+k");
  const field = page.getByRole("combobox", { name: /Search commands/ });
  await field.fill("Arc");
  const titles = page.getByRole("option").filter({ hasText: "Arc ·" });
  await expect(page.locator(".cmd-empty")).toContainText("Grid list unavailable");
  await expect(titles).toHaveCount(0);
  await field.press("Enter");
  await expect(field).toBeVisible();
  state = "connected";
  await page.evaluate(() => window.dispatchEvent(new Event("foundation:boards")));
  await expect(titles).toHaveCount(1);
  await expect(titles).toContainText("Arc · Current");
  await expect(titles).toContainText("Grid · Design");
  state = "revoked";
  await page.evaluate(() => window.dispatchEvent(new Event("foundation:boards")));
  await expect(titles).toHaveCount(0);
});
