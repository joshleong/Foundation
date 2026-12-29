import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { CLIENT, frame, person, waitLive } from "./helpers";

async function found(context: BrowserContext) {
  const post = async (url: string, data: object) => {
    const response = await context.request.post(CLIENT + url, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  };
  const { id } = await post("/api/boards", { name: "Harbour works" });
  const base = "/api/boards/" + id;
  const tool = async (name: string, data: object) => (await post(base + "/tools/" + name, { ...data, request_id: name })).result;
  const { id: city } = await tool("found_city", { name: "Harbour", section: "Section 1" });
  return { post, id, base, tool, city };
}

test("a small empty city keeps its name and entrance clear", async ({ browser }) => {
  const { page, context } = await person(browser, "Ada Test", "admin@normal.dev");
  try {
    const { id, tool, city } = await found(context);
    // A grid section rounds sizes to whole cells. A free section keeps the exact size.
    await tool("arrange_section", { section: "Section 1", mode: "free" });
    await tool("size_card", { id: city, w: 240, h: 140 });
    await page.goto("/?rafshim&board=" + id);
    await waitLive(page);
    await frame(page, "object", city);
    const plate = page.locator(`[data-city-plate="${city}"]`);
    await plate.click();
    await expect(plate.locator(".city-title")).toBeVisible();
    await expect(plate.locator(".city-open")).toBeHidden();
    if (process.env.CITY_MEMORY_SHOTS) await plate.screenshot({ path: process.env.CITY_MEMORY_SHOTS + "/small.png" });
    await plate.getByRole("button", { name: "Go in" }).click();
    await expect(page.locator(".city-within")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("a city memory follows the original card on the Grid and loses its link when the card goes", async ({ browser, browserName }) => {
  const { context, page } = await person(browser, "Ada Test", "admin@normal.dev", "company", { colorScheme: browserName === "webkit" ? "light" : "dark" });
  try {
    const { post, id, base, tool, city } = await found(context);
    await post(base + "/agents", { place: "*", agent: "claude", alias: "Wren", request_id: "seat" });
    await tool("settle_in_city", { card: city, seat: "Wren" });

    // The scripted citizen leaves a note. Only its public run gives the memory a card id.
    const day = base + "/cities/" + city + "/day";
    const run = async (ask: string) => {
      await post(day, { ask, request_id: ask });
      await expect.poll(async () => (await (await context.request.get(CLIENT + day)).json()).day?.ended, { timeout: 20_000 }).toBeTruthy();
    };
    // Both notes have the same title. Only the second is the public one.
    const notes = async () => {
      const { sections } = await (await context.request.get(CLIENT + base + "/outline")).json();
      const items: Array<{ kind: string; id: string }> = sections[0].items;
      return items.filter((item) => item.kind === "note").map((item) => item.id);
    };
    await run("Look privately, then go elsewhere");
    const [other] = await notes();
    expect(other).toBeTruthy();
    await run("Go elsewhere");
    const note = (await notes()).find((id) => id !== other);
    expect(note).toBeTruthy();
    await page.goto("/?rafshim&board=" + id);
    await waitLive(page);
    const enter = async (page: Page) => {
      await frame(page, "object", city);
      const plate = page.locator(`[data-city-plate="${city}"]`);
      await plate.click();
      await plate.getByRole("button", { name: "Go in" }).click();
    };
    await enter(page);
    const work = page.locator('.city-memory[data-kind="work"]');
    const memory = work.filter({ hasText: "Wren's errand" });
    const show = memory.getByRole("button", { name: /Show on Grid/ });
    await expect(work).toHaveCount(2);
    await expect(work.filter({ hasText: "away from the city" })).toBeVisible();
    await expect(work.filter({ hasText: "away from the city" }).getByRole("button")).toHaveCount(0);
    await expect(show).toBeVisible();
    if (process.env.CITY_MEMORY_SHOTS) {
      await show.scrollIntoViewIfNeeded();
      await memory.locator("..").screenshot({ path: process.env.CITY_MEMORY_SHOTS + "/memories-" + browserName + ".png" });
    }
    await tool("update_card", { id: note, section: "Docks", name: "Dock survey" });
    await expect(show).toHaveAccessibleName(/Dock survey/);
    await show.press("Enter");
    await expect(page.locator(".city-within")).toHaveCount(0);
    const selected = `[data-obj-id="${note}"] .ctx-active`;
    await expect(page.locator(selected)).toBeInViewport();

    // A viewer can follow it too, including in a window that denies native full screen.
    const viewer = await person(browser, "Vic Viewer", "vic.city@normal.dev");
    try {
      const { user } = await (await viewer.context.request.get(CLIENT + "/api/me")).json();
      await post(base + "/people", { userId: user.id, role: "viewer" });
      await viewer.page.goto("/?rafshim&board=" + id);
      await waitLive(viewer.page);
      await expect(viewer.page.locator("body.is-viewer")).toBeVisible();
      await viewer.page.evaluate(() => { Object.defineProperty(document, "fullscreenEnabled", { value: false }); });
      await enter(viewer.page);
      const inside = viewer.page.locator(".is-expanded-file .city-within");
      await expect(inside).toBeVisible();
      await expect(inside.getByRole("button", { name: "Start the day" })).toHaveCount(0);
      await inside.getByRole("button", { name: /Show on Grid, Dock survey/ }).click();
      await expect(inside).toHaveCount(0);
      await expect(viewer.page.locator(selected)).toBeInViewport();
    } finally {
      await viewer.context.close();
    }

    await enter(page);
    await expect(show).toBeVisible();
    await tool("delete_card", { id: note, confirm: true });
    await expect(show).toHaveCount(0);
    await expect(memory).toBeVisible();
  } finally {
    await context.close();
  }
});
