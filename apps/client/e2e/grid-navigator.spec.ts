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
