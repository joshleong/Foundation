import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { CLIENT, person, waitLive } from "./helpers";

for (const scheme of ["light", "dark"] as const) {
  test("Find in grids opens a result by keyboard and keeps the other branches folded, " + scheme, async ({ browser }) => {
    const { context, page } = await person(browser, "Ada Test", "ada-find-" + scheme + "@normal.dev", "company", { colorScheme: scheme });
    try {
      const tag = randomUUID().slice(0, 8);
      const response = await context.request.post(CLIENT + "/api/boards", { data: { name: "Show " + tag } });
      const { id } = await response.json();
      const create = async (tool: string, data: object) => {
        const r = await context.request.post(`${CLIENT}/api/boards/${id}/tools/${tool}`, { data: { ...data, request_id: randomUUID() } });
        expect(r.ok(), await r.text()).toBe(true);
        return (await r.json()).result.id;
      };
      const section = await create("add_section", { name: "Set list " + tag });
      const note = await create("add_note", { section, title: "Programme " + tag, markdown: "Welcome" });
      const sheet = await create("add_table", { section, name: "Attendance " + tag, columns: ["Doors", "Seats"], rows: [["18:00", 36]] });
      await page.goto("/?board=" + id + "&rafshim");
      await waitLive(page);
      const find = page.getByRole("combobox", { name: "Find in grids" });
      if (!await find.isVisible()) await page.getByRole("button", { name: "Open side menu" }).click();
      const reveal = page.locator(`[data-grid-reveal="${id}"]`);
      await expect(reveal).toHaveAttribute("aria-expanded", "false");
      await expect(reveal).toHaveText("2", { timeout: 15_000 });
      const matches = page.getByRole("listbox", { name: "Search results" });
      await find.fill("Missing " + tag);
      await expect(page.getByText("No matching grids, notes or tables")).toBeVisible();
      await find.fill("SET LIST " + tag);
      await expect(matches.getByRole("option")).toHaveCount(2);
      await expect(matches.getByRole("option").first()).toContainText("Show " + tag);
      await find.press("ArrowDown");
      await expect(matches.getByRole("option", { selected: true })).toContainText("Attendance");
      await find.press("ArrowUp");
      await expect(matches.getByRole("option", { selected: true })).toContainText("Programme");
      await find.press("Escape");
      await expect(find).toHaveValue("");
      await expect(reveal).toHaveAttribute("aria-expanded", "false");
      await find.fill("Programme " + tag);
      await find.press("Enter");
      await expect(page.locator(`.note-page[data-grid-note="${note}"]`)).toBeVisible();
      await page.locator(".note-page [data-way-back]").click();
      await find.fill("Attendance " + tag);
      await find.press("Enter");
      await expect(page.locator(`.sheet-page[data-sheet="${sheet}"]`)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(find).toHaveValue("");
      await expect(find).toBeVisible();
      for (const width of [220, 272, 420]) {
        const spill = await page.locator(".side-pane").evaluate((pane, width) => {
          const before = pane.style.width;
          pane.style.width = width + "px";
          const r = pane.getBoundingClientRect();
          const overflow = Array.from(pane.querySelectorAll(".pane-pick button, .grid-find, .grid-reveal, .pane-scroll"))
            .some((el) => el.getBoundingClientRect().right > r.right + 1);
          pane.style.width = before;
          return overflow;
        }, width);
        expect(spill).toBe(false);
      }
    } finally {
      await context.close();
    }
  });
}

test("Find in grids keeps an arrow choice through refresh and never opens its replacement", async ({ page }) => {
  const data = { name: "Studio", email: "studio-navigator-refresh@normal.dev" };
  expect((await page.request.post("/auth/dev", { data })).ok()).toBeTruthy();
  await page.addInitScript(() => localStorage.setItem("foundation-boards", JSON.stringify([
    { id: "old", name: "Bench from another sign-in", role: "viewer" },
  ])));
  await page.route("**/api/capabilities", (route) => route.fulfill({ json: { grids: "sync" } }));
  let order: string[] | null = null;
  await page.route("**/api/boards", (route) => {
    if (route.request().method() !== "GET") return route.continue();
    if (!order) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { boards: order.map((id) => ({ id, name: "Bench " + id, role: "viewer" })) } });
  });
  await page.goto("/?rafshim#/today");
  const find = page.getByRole("combobox", { name: "Find in grids" });
  await expect(find).toBeVisible({ timeout: 45_000 });
  await find.fill("Bench");
  const list = page.getByRole("listbox", { name: "Search results" });
  const active = list.getByRole("option", { selected: true });
  await expect(page.locator(".grid-find-count")).toHaveText("Grid list unavailable");
  await expect(list.getByRole("option")).toHaveCount(0);
  async function refresh(ids: string[]) {
    order = ids;
    await page.evaluate(() => window.dispatchEvent(new Event("foundation:boards")));
    await expect(list.getByRole("option")).toHaveCount(ids.length);
  }
  await refresh(["A", "B"]);
  await find.press("ArrowDown");
  await expect(active).toContainText("Bench B");
  await refresh(["C", "A", "B"]);
  await expect(active).toContainText("Bench B");
  expect(await find.getAttribute("aria-activedescendant")).toBe(await active.getAttribute("id"));
  await refresh(["C", "A"]);
  await expect(active).toHaveCount(0);
  expect(await find.getAttribute("aria-activedescendant")).toBeNull();
  await find.press("Enter");
  await expect(find).toHaveValue("Bench");
  await expect(page.locator(".today")).toBeVisible();
  await find.press("ArrowDown");
  await expect(active).toContainText("Bench C");
  await find.press("ArrowUp");
  await expect(active).toContainText("Bench A");
  await find.press("Tab");
  const clear = page.getByRole("button", { name: "Clear search" });
  await expect(clear).toBeFocused();
  await expect(clear).toHaveCSS("outline-style", "solid");
  await expect(page.locator(".grid-find")).toHaveCSS("outline-style", "none");
  await clear.press("Enter");
  await expect(find).toHaveValue("");
  await expect(find).toBeFocused();
});
