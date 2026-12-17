import { expect, test } from "@playwright/test";

test("All Grids picks up another client's imports on Today and on focus without leaving the open Grid", async ({ page, request }) => {
  const data = { name: "Studio", email: "studio-refresh@normal.dev" };
  for (const client of [page.request, request]) expect((await client.post("/auth/dev", { data })).ok()).toBeTruthy();
  const otherClientCreates = async (name: string) => {
    const result = await request.post("/api/boards", { data: { name, kind: "grid" } });
    expect(result.ok()).toBeTruthy();
    return (await result.json()).id as string;
  };
  const row = (id: string) => page.locator(`.side-pane [data-grid-row="${id}"]`);
  await page.clock.install();
  await page.goto("/?rafshim#/today");
  await expect(page.locator(".today")).toBeVisible({ timeout: 45_000 });
  await expect(row("company")).toBeVisible();

  const studio = await otherClientCreates("Design studio · Internal heat exchangers and solar forms");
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
  const review = await otherClientCreates("Design review");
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
  await expect(row(studio)).toHaveClass(/is-current/);
  await expect(rename).toHaveValue("Draft name");
  await expect(rename).toBeFocused();
});
