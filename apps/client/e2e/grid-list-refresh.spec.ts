import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const grid = JSON.parse(readFileSync(new URL("../../../docs/grids/first-swarm.grid.json", import.meta.url), "utf8"));

test("All Grids picks up another client's imports on Today and on focus without leaving the open Grid", async ({ page, request }) => {
  const data = { name: "Studio", email: "studio-refresh@normal.dev" };
  for (const client of [page.request, request]) expect((await client.post("/auth/dev", { data })).ok()).toBeTruthy();
  const otherClientImports = async (name: string) => {
    const result = await request.post("/api/grids", { data: { grid, name, request_id: randomUUID() } });
    expect(result.ok(), await result.text()).toBeTruthy();
    const imported = await result.json();
    expect(imported).toMatchObject({ name, cards: grid.cards.length, dropped: 0 });
    return imported.board as string;
  };
  const row = (id: string) => page.locator(`.side-pane [data-grid-row="${id}"]`);
  const ordering = () => page.locator(".side-pane [data-grid-row]").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-grid-row")));
  await page.clock.install();
  await page.goto("/?rafshim#/today");
  await expect(page.locator(".today")).toBeVisible({ timeout: 45_000 });
  await expect(row("company")).toBeVisible();

  const studio = await otherClientImports("Design studio · Internal heat exchangers and solar forms");
  await page.clock.fastForward(31_000);
  await expect(row(studio)).toBeVisible();
  const opened = page.waitForResponse("/api/boards");
  await row(studio).locator(".space-open").click();
  await opened;
  await expect(row(studio)).toHaveClass(/is-current/);
  await expect(page.locator(".today")).toHaveCount(0);

  await row(studio).locator(".space-open").dblclick();
  const rename = row(studio).locator("input");
  await rename.fill("Draft name");
  const order = await ordering();
  const review = await otherClientImports("Design review");
  let reads = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/boards" && r.method() === "GET") reads++;
  });
  await page.clock.fastForward(31_000);
  await expect(row(review)).toHaveCount(0);
  expect(reads).toBe(0);
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  await expect(row(review)).toBeVisible();
  expect(reads).toBe(1);
  expect((await ordering()).filter((id) => id !== review)).toEqual(order);
  await expect(row(studio)).toHaveClass(/is-current/);
  await expect(rename).toHaveValue("Draft name");
  await expect(rename).toBeFocused();
});
