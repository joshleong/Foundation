import { expect, test, type Locator } from "@playwright/test";
import { geometry } from "./control-geometry";
import { randomUUID } from "node:crypto";
import { CLIENT, person, settle, waitLive } from "./helpers";

const widths = [260, 400, 560];
const zooms = [1, 1.25];
const shots = "../../docs/evidence/2026-12-19_grid-filters/";

// Measure transformed CSS pixels. An intentional scroll viewport may hide a row
// at its edge, but any control a person can see must own its visible centre.
async function verify(root: Locator, state: string) {
  const report = await geometry(root, ".grid-browse, .grid-results");
  expect(report.checked, state).toBeGreaterThan(3);
  expect(report.failures, state).toEqual([]);
}

test("navigator controls fit and receive presses on Design and on a shared grid", async ({browser}) => {
  test.setTimeout(180_000);
  const { page, context } = await person(browser, "Ada Test", "ada-navigator-layout@normal.dev", "company", {
    viewport: { width: 1680, height: 1100 }, colorScheme: "light", extraHTTPHeaders: { origin: CLIENT },
  });
  try {
    await page.goto("/?rafshim#/design/floor");
    const samples = page.locator("[data-design-menu-arrange] .side-pane");
    await expect(samples).toHaveCount(3, { timeout: 25_000 });
    for (const demo of await samples.all()) {
      for (const w of widths) for (const z of zooms) {
        await demo.evaluate((el, [w,z]) => {
          el.style.width = w + "px";
          el.style.zoom = String(z);
          el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
        }, [w,z]);
        await verify(demo, "Design " + w + " at " + z);
      }
      await demo.evaluate((el) => { el.style.width = "260px"; el.style.zoom = ""; });
    }
    const api = context.request;
    const created = await api.post(CLIENT + "/api/boards", { data: {name: "Assembly bench and finish review for the garden concert stage"} });
    const { id } = await created.json();
    const put = async (name:string, data:object) => {
      const response = await api.post(CLIENT + "/api/boards/" + id + "/tools/" + name,
        {data: { ...data, request_id: randomUUID() }});
      expect(response.ok(), await response.text()).toBeTruthy();
      return (await response.json()).result.id;
    };
    const section = await put("add_section", {name:"Workshop"});
    await put("add_note", {title:"Finish samples", section, markdown:"Check the grain in daylight."});
    await put("add_table", {name:"Sample register", section, columns:["Wood","Coats"], rows:[["Ash","2"]]});
    await put("add_table", {name:"Order history", section, columns:["Wood","Sheets"], rows:[["Birch","8"]]});
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.evaluate((theme) => localStorage.setItem("foundation-night", theme === "dark" ? "1" : "0"), scheme);
      await page.goto("/?rafshim&board=" + id);
      await waitLive(page);
      const pane = page.locator(".side-pane.floor-pane");
      const find = pane.getByRole("combobox", {name:"Find in grids"});
      if (!await find.isVisible()) await page.getByRole("button", {name:"Open side menu"}).click();
      await expect(find).toBeVisible();
      await settle(page, 750);
      await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("is-night"))).toBe(scheme === "dark");
      const reveal = pane.locator('[data-grid-reveal="' + id + '"]');
      await expect(reveal).toHaveText("3", {timeout:15000});
      await reveal.click();
      for (const w of widths) for (const z of zooms) {
        await pane.evaluate((el,[w,z]) => {
          el.style.width = w + "px";
          el.style.zoom = String(z);
          el.style.height = Math.floor((innerHeight - 110) / z) + "px";
        },[w,z]);
        await settle(page, 250);
        await verify(pane, "Grid " + w + " at " + z);
        await find.fill("Workshop");
        const options = pane.getByRole("option");
        await expect(options).toHaveCount(3);
        await expect(pane.locator("[data-archived-grids]")).toBeHidden();
        await verify(pane, "Matches " + w + " at " + z);
        const filters = pane.getByRole("group", {name:"Filter results by type"});
        await filters.getByRole("button", {name:"Tables"}).click();
        await expect(options).toHaveCount(2);
        await expect(find).toBeFocused();
        await expect(options.first()).toHaveAttribute("aria-selected", "true");
        await find.press("ArrowDown");
        await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
        await expect(options.nth(1).locator(".grid-enter")).toBeVisible();
        await expect(options.nth(0).locator(".grid-enter")).toHaveCount(0);
        const sectionName = options.nth(1).locator("small bdi:last-child");
        await expect(sectionName).toHaveText("Workshop");
        expect(await sectionName.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await expect(pane.locator(".grid-find")).toHaveCSS("outline-width", "2px");
        await expect(find).toHaveCSS("outline-style", "none");
        await verify(pane, "Filtered " + w + " at " + z);
        if (w === 400 && z === 1) await pane.screenshot({path: shots + scheme + "-filters.png"});
        await find.press("Escape");
        await expect(find).toHaveValue("Workshop");
        await expect(options).toHaveCount(3);
        await find.press("Escape");
        await expect(reveal).toHaveAttribute("aria-expanded","true");
      }
    }
  } finally { await context.close(); }
});
