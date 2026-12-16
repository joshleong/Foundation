import { expect, test, type Locator } from "@playwright/test";
import { ASK_ALL, person, waitLive } from "./helpers";

async function barFits(hud: Locator) {
  return hud.evaluate((bar) => {
    const room = bar.parentElement!.getBoundingClientRect();
    const row = document.querySelector(".council.is-board .council-row")?.getBoundingClientRect();
    const line = document.querySelector(".council.is-board .council-tools-say")?.getBoundingClientRect();
    const controls = Array.from(bar.querySelectorAll(".hud-search, .tool-btn, .hud-right > button"));
    const seen: DOMRect[] = [];
    for (const control of controls) {
      const r = control.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (r.left < room.left || r.right > room.right || !control.contains(document.elementFromPoint(x, y))) return false;
      if (seen.some((b) => b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom)) return false;
      if (row && r.right > row.left && r.top < (line ?? row).bottom) return false;
      seen.push(r);
    }
    return true;
  });
}

async function layout(council: Locator) {
  return council.evaluate((root) => {
    const rect = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
    const bars = Array.from(root.querySelectorAll("[data-council-bar]"), (e) => e.getBoundingClientRect());
    const line = rect(".council-tools-say");
    const row = rect(".council-row");
    const tools = rect("[data-council-tools]");
    const covered = Array.from(root.querySelectorAll(".council-tool, .council-tools-say .council-say-text, .council-tools-say button")).filter((e) => {
      const r = e.getBoundingClientRect();
      return !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    return {
      separated: bars.slice(1).every((b, i) => b.left - bars[i].right >= 7.99),
      grounded: Array.from(root.querySelectorAll("[data-council-seat] .council-crop, .council-stage")).every((e) => Math.abs(e.getBoundingClientRect().bottom - line.top) < 1),
      spansRow: line.left <= row.left + 1 && line.right >= row.right - 1,
      inside: line.left >= 0 && line.right < tools.left && tools.right <= innerWidth && line.bottom <= innerHeight,
      covered: covered.map((e) => e.getAttribute("aria-label")),
    };
  });
}

test("four agents stand on the shared line with separate name pills and reachable tools", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada Test", "ada@normal.dev");
  const made = await context.request.post("/api/boards", { data: { name: "Council spacing" } });
  const { id } = await made.json();
  for (const alias of ["Willow", "Midori", "Wren", "Mochi"]) {
    const seat = await context.request.post(`/api/boards/${id}/agents`, { data: { place: "*", agent: "claude", alias, request_id: `layout-${alias}` } });
    expect(seat.ok()).toBe(true);
  }
  await page.goto(`/?board=${id}`);
  await waitLive(page);
  await page.keyboard.press("Space");
  const council = page.locator(".council.is-board");
  const hud = page.locator("[data-hud]");
  await expect(council.locator("[data-council-bar]")).toHaveCount(4);
  await expect(council.locator(ASK_ALL)).toBeFocused();
  for (const width of [1440, 1200, 1060, 560, 400, 260]) {
    await page.setViewportSize({ width, height: 840 });
    await expect.poll(() => barFits(hud), { message: `Bar beside or below the council at ${width}px` }).toBe(true);
    await expect.poll(() => layout(council), { message: `Council at ${width}px` }).toMatchObject({
      separated: true,
      grounded: true,
      spansRow: true,
      inside: true,
      covered: [],
    });
    const last = council.locator("[data-council-bar]").last();
    await last.scrollIntoViewIfNeeded();
    await expect(last, `The last name is fully visible after scrolling at ${width}px`).toBeInViewport({ ratio: 0.99 });
    if (width === 400) {
      await hud.locator(".hud-search").click();
      const search = page.locator(".search-pop");
      await expect(search).toBeVisible();
      const seat = await council.locator(".council-row").boundingBox();
      await expect.poll(() => search.evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThan(seat!.y);
      await page.setViewportSize({ width, height: 390 });
      await expect(council).toBeHidden();
      await expect.poll(() => search.evaluate((e) => e.clientHeight)).toBeGreaterThan(180);
      await page.keyboard.press("Escape");
      await expect(search).toHaveCount(0);
      await expect(council).toBeVisible();
    }
  }
  await council.locator("[data-council-all]").click();
  await expect(council.locator(ASK_ALL)).toHaveCount(0);
  await page.setViewportSize({ width: 600, height: 840 });
  await council.locator("[data-council-panel]").click();
  await expect(page.locator(".agents-pane")).toBeVisible();
  await expect.poll(() => barFits(hud), { message: "The open pane leaves only 240px" }).toBe(true);
  await hud.locator(".hud-search").click();
  const popup = page.locator(".search-pop");
  await expect(popup).toBeVisible();
  await expect.poll(() => popup.evaluate((e) => {
    const box = e.getBoundingClientRect();
    return box.top >= document.querySelector(".top-bar")!.getBoundingClientRect().bottom
      && box.right <= document.querySelector(".agents-pane")!.getBoundingClientRect().left
      && box.bottom <= document.querySelector(".council.is-board .council-row")!.getBoundingClientRect().top;
  })).toBe(true);
  await page.keyboard.press("Escape");
  await expect(popup).toHaveCount(0);
  await council.locator("[data-council-panel]").click();
  await expect(page.locator(".agents-pane")).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 840 });
  await council.locator("[data-council-all]").click();
  await expect(council.locator(ASK_ALL)).toBeFocused();
  await council.locator(".council-figure").nth(2).click({ position: { x: 50, y: 64 } });
  await expect(council.locator(ASK_ALL)).toHaveCount(0);
  await expect(council.getByRole("textbox", { name: "Say something to Wren" })).toBeFocused();
  await page.keyboard.press("Escape");
  await council.locator("[data-council-close]").click();
  await expect(council).toHaveCount(0);
  await context.close();
});

test("the customised toolbar folds between search and the right buttons and restores every tool", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada Test", "ada@normal.dev", "company", { hasTouch: true });
  const bar = ["note", "text", "media", "table", "map", "voice", "app", "slack", "huddle"];
  await page.evaluate((bar) => localStorage.setItem("foundation-toolbar", JSON.stringify({ bar, favs: ["table", "voice"] })), bar);
  await page.reload();
  await waitLive(page);
  const hud = page.locator("[data-hud]");
  const more = hud.getByRole("button", { name: "More tools", exact: true });
  await expect(hud.locator('[data-tool-where="bar"]')).toHaveCount(bar.length);
  for (const width of [900, 760, 600, 400, 320, 260]) {
    await page.setViewportSize({ width, height: 840 });
    await expect.poll(() => barFits(hud), { message: `Touch bar at ${width}px` }).toBe(true);
    await expect(hud.locator(".hud-talk .f-kbd")).toBeHidden();
  }
  await more.click();
  await expect(page.locator(".context-menu").getByRole("button", { name: /Huddle/ })).toBeVisible();
  await expect.poll(() => page.locator(".context-menu").evaluate((e) => e.getBoundingClientRect().right)).toBeLessThanOrEqual(260);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 840 });
  await expect(more).toHaveCount(0);
  await expect(hud.locator('[data-tool-where="bar"]')).toHaveCount(bar.length);
  await expect(hud.locator('[data-tool-where="fav"]')).toHaveCount(2);
  await context.close();
});
