/**
 * 2026-12-23 (the owner): "a section should be put between sections", "tables can be collapsed", "use more space in
 * general, give the whole thing room to breathe". In a real browser, day and night, on made-up data:
 *
 *  - the + on a lit section line puts a section between its two neighbours, or a low band across the line; one ⌘Z
 *    takes it back; with a line picked, Enter and Shift+Enter do the same; it is as large on screen at any zoom, and
 *    never in the way of dragging the line; a viewer has none
 *  - a table folds to its bar and says its size, a section's menu folds them all, its chart keeps drawing, and a
 *    viewer opens one for themself with nothing written
 *  - more room moves the sections apart, each its own size, and the lines, wires and camera keep up
 *
 *   E2E_SERVER_PORT=5751 E2E_CLIENT_PORT=5752 E2E_SLACK_PORT=5753 E2E_MESHY_PORT=5754 E2E_ANTHROPIC_PORT=5755 E2E_APP_PORT=5756 npm run e2e -w @foundation/client -- room-and-folds
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, layoutProblems, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-23_room-and-folds";

type Sec = { id: string; name: string; c0: number; c1: number; r0: number; r1: number };
type State = { grid: { cols: number[]; rows: number[]; room?: string }; sections: Record<string, Sec>; tables: Record<string, { id: string; name: string; folded?: boolean }>; panels: Record<string, { id: string; name: string }> };
type Store = { getState(): State; setState(p: object): void };

const state = (p: Page) => p.evaluate(() => structuredClone((({ grid, sections, tables, panels }) => ({ grid, sections, tables, panels }))((window as unknown as { __foundation: Store }).__foundation.getState())));
const spans = async (p: Page) => Object.fromEntries(Object.values((await state(p)).sections).map((s) => [s.name, [s.c0, s.c1, s.r0, s.r1]]));

/** Stock over Orders on the left; Costs (a table and its chart) over Sites on the right */
async function board(page: Page, request: Page["request"]) {
  const made = await request.post(`${CLIENT}/api/boards`, { data: { name: `Rotor line ${Date.now().toString(36)}` } });
  const id = ((await made.json()) as { id: string }).id;
  const tool = async (name: string, data: object) => {
    const r = await request.post(`${CLIENT}/api/boards/${id}/tools/${name}`, { data });
    expect(r.ok(), `${name}: ${r.ok() ? "" : await r.text()}`).toBe(true);
  };
  await page.goto(`/?board=${encodeURIComponent(id)}#/board`);
  await waitLive(page);
  const start = Object.values((await state(page)).sections).map((s) => ({ name: s.id }));
  await tool("lay_columns", { columns: [{ width: 1200, sections: [{ name: "Stock" }, { name: "Orders" }] }, { width: 1200, sections: [{ name: "Costs" }, ...(start.length ? start : [{ name: "Sites" }])] }], row_heights: [900, 700] });
  await tool("add_note", { section: "Stock", title: "Bar stock", markdown: "# Bar stock\n\n6061 round, 40 mm: 14 lengths." });
  await tool("add_note", { section: "Orders", title: "Open orders", markdown: "# Open orders\n\nThree this week." });
  await tool("add_table", { section: "Costs", name: "Rotor costs", columns: ["Part", "Cost", "Lead", "Maker", "Note"], rows: [["Hub", 40, 12, "North", ""], ["Blade", 95, 30, "East", ""], ["Shaft", 22, 9, "North", ""], ["Bearing", 14, 5, "West", ""], ["Cover", 31, 11, "East", ""]] });
  await tool("add_chart", { section: "Costs", name: "The blade is most of the cost", table: "Rotor costs", type: "bar", x: "Part", series: ["Cost"], w: 560, h: 340 });
  await settle(page, 1200);
  await see(page);
  return { id, tool };
}

async function see(p: Page, name?: string) {
  await p.mouse.move(4, 450);
  await p.evaluate((n) => {
    const f = (window as unknown as { __foundation: Store }).__foundation;
    const id = n ? Object.values(f.getState().sections).find((x) => x.name === n)!.id : undefined;
    f.setState({ snapRequest: { kind: n ? "section" : "all", id, nonce: Math.random() } });
  }, name);
  await settle(p, 1500);
}

/** onto the row line under Stock, the way a person arrives; answers where */
async function onLine(p: Page) {
  const stock = (await p.locator(".section-card", { hasText: "Bar stock" }).first().boundingBox())!;
  const lines = await p.locator(".gutter-row").all();
  const boxes = (await Promise.all(lines.map((l) => l.boundingBox()))).map((b) => b!);
  const g = boxes.filter((b) => b.x < stock.x + stock.width / 2 && b.y > stock.y + stock.height / 2).sort((a, b) => a.y - b.y)[0];
  const at = { x: g.x + g.width * 0.3, y: g.y + g.height / 2 };
  await p.mouse.move(at.x, at.y - 24, { steps: 4 });
  await p.mouse.move(at.x, at.y, { steps: 4 });
  await settle(p, 350);
  return at;
}
/** 2x, close on a point */
const close = (p: Page, name: string, at: { x: number; y: number }, w = 520, h = 260) =>
  p.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x: Math.max(0, at.x - w / 2), y: Math.max(0, at.y - h / 2), width: w, height: h } });

for (const scheme of ["light", "dark"] as const) {
  const when = scheme === "light" ? "day" : "night";

  test(`a section put on the line between two (${when})`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const { context, page } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme, deviceScaleFactor: 2 });
    await board(page, context.request);
    const before = await state(page);

    let at = await onLine(page);
    const here = page.locator('[data-line-add="here"]');
    const across = page.locator('[data-line-add="across"]');
    await expect(here).toHaveCount(1);
    await expect(across).toHaveCount(1);
    const bead = (await here.boundingBox())!;
    expect(Math.abs(bead.width - 26), "26 px on the screen at this zoom").toBeLessThan(1);
    expect(Math.abs(bead.y + bead.height / 2 - at.y), "on the line").toBeLessThan(2);
    // clear of the knob that drags the line
    const knob = (await page.locator(".gutter-row:hover .gutter-knob").boundingBox())!;
    expect(bead.x > knob.x + knob.width || bead.x + bead.width < knob.x).toBe(true);
    await here.hover();
    await settle(page, 300);
    await close(page, `01_between-two-${when}`, { x: bead.x + 60, y: bead.y });
    await across.hover();
    await settle(page, 300);
    if (scheme === "light") await page.screenshot({ path: `${SHOTS}/02_across-the-line-${when}.png`, scale: "css" });

    // one press, one section, one undo; the camera stays where the person was looking
    const corner = (await page.locator(".section-card", { hasText: "Bar stock" }).first().boundingBox())!;
    await here.click();
    await settle(page, 900);
    const made = await spans(page);
    const fresh = Object.keys(made).find((n) => !(Object.values(before.sections).some((s) => s.name === n)))!;
    expect(made.Stock).toEqual([0, 0, 0, 0]);
    expect(made[fresh]).toEqual([0, 0, 1, 1]);
    expect(made.Orders).toEqual([0, 0, 2, 2]);
    const after = (await page.locator(".section-card", { hasText: "Bar stock" }).first().boundingBox())!;
    expect(Math.abs(after.y - corner.y) + Math.abs(after.x - corner.x)).toBeLessThan(2);
    expect(await layoutProblems(page)).toMatchObject({ cellClash: [], overlap: [], offGrid: [] });
    await page.keyboard.press("Control+z");
    await settle(page, 700);
    expect(await state(page)).toEqual(before);

    // the keys, with the line picked: Shift+Enter is the band across it
    await see(page);
    at = await onLine(page);
    await page.mouse.click(at.x, at.y);
    await page.mouse.move(at.x, at.y - 160, { steps: 4 });
    await settle(page, 600);
    await expect(here, "it stays while its line is picked").toHaveCount(1);
    await page.keyboard.press("Shift+Enter");
    await settle(page, 900);
    const band = await state(page);
    expect(band.grid.rows).toEqual([before.grid.rows[0], 340, before.grid.rows[1]]);
    expect(Object.values(band.sections).find((s) => s.r0 === 1)).toMatchObject({ c0: 0, c1: 1, r1: 1 });
    await page.keyboard.press("Control+z");
    await settle(page, 700);
    expect(await state(page)).toEqual(before);

    // the line still drags, from where the pointer meets it
    await see(page);
    at = await onLine(page);
    await page.mouse.down();
    await page.mouse.move(at.x, at.y + 40, { steps: 6 });
    await expect(page.locator(".line-bead"), "none while it is dragged").toHaveCount(0);
    await page.mouse.up();
    expect((await state(page)).grid.rows[0]).toBeGreaterThan(before.grid.rows[0]);
    await context.close();
  });

  test(`tables fold to their bars, and the chart keeps drawing (${when})`, async ({ browser }) => {
    const { context, page } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme, deviceScaleFactor: 2 });
    const { id } = await board(page, context.request);
    await see(page, "Costs");
    const table = page.locator(".table-anchor").first();
    const chart = page.locator("[data-obj-id] .frame-card", { hasText: "The blade is most of the cost" }).first();
    const open = (await table.boundingBox())!;
    // it eases: a frame at a time the sheet is less, never gone at once
    const heights = await table.evaluate(async (el) => {
      const wrap = el.querySelector<HTMLElement>(".sheet-wrap")!;
      const seen = [wrap.offsetHeight];
      el.querySelector<HTMLElement>("[data-table-fold]")!.click();
      const until = performance.now() + 2000;
      while (performance.now() < until && !wrap.hidden) {
        await new Promise(requestAnimationFrame);
        seen.push(wrap.offsetHeight);
      }
      return seen;
    });
    expect(heights.at(-1)).toBe(0);
    expect(heights.some((h) => h > 0 && h < heights[0])).toBe(true);
    await expect(table).toHaveClass(/is-folded/);
    await settle(page, 900);
    await expect(table.locator(".sheet")).toBeHidden();
    await expect(table.locator(".table-size")).toHaveText("5 rows, 5 columns");
    await expect(table.locator("[data-table-fold]")).toHaveAttribute("aria-expanded", "false");
    const bar = (await table.boundingBox())!;
    expect(bar.height).toBeLessThan(open.height / 2);
    await expect(chart).toBeVisible();
    await page.mouse.move(4, 450);
    await settle(page, 500);
    const now = (await table.boundingBox())!;
    await close(page, `03_folded-${when}`, { x: now.x + now.width / 2, y: now.y + 90 }, 700, 300);
    const folded = Object.values((await state(page)).tables)[0];
    expect(folded.folded).toBe(true);

    // the section's menu opens them all again
    const costs = Object.values((await state(page)).sections).find((s) => s.name === "Costs")!.id;
    await page.locator(`.section-card[data-section-id="${costs}"] .section-header`).first().click({ button: "right", position: { x: 60, y: 10 } });
    await page.locator(".context-menu").getByRole("button", { name: "Open its table" }).click();
    await settle(page, 900);
    await expect(table.locator(".sheet")).toBeVisible();
    await table.locator("[data-table-fold]").click();
    await settle(page, 700);

    if (scheme === "light") {
      // someone who can only look opens it for themself; the grid is not written
      const vic = await person(browser, "Vic Viewer", "vic.fold@normal.dev", "company", { colorScheme: scheme });
      const vicId = ((await (await vic.context.request.get(`${CLIENT}/api/me`)).json()) as { user: { id: string } }).user.id;
      const boss = await person(browser, "Admin", "admin@normal.dev");
      const set = await boss.context.request.post(`${CLIENT}/api/boards/${id}/people`, { data: { userId: vicId, role: "viewer" } });
      expect(set.ok(), await set.text()).toBe(true);
      await boss.context.close();
      await vic.page.goto(`/?board=${id}#/board`);
      await waitLive(vic.page);
      await see(vic.page, "Costs");
      const theirs = vic.page.locator(".table-anchor").first();
      await expect(theirs).toHaveClass(/is-folded/);
      await theirs.locator("[data-table-fold]").click();
      await settle(vic.page, 900);
      await expect(theirs.locator(".sheet")).toBeVisible();
      expect(Object.values((await state(vic.page)).tables)[0].folded).toBe(true);
      expect(Object.values((await state(page)).tables)[0].folded).toBe(true);
      await expect(table).toHaveClass(/is-folded/);
      await see(vic.page);
      await onLine(vic.page);
      await expect(vic.page.locator(".line-bead"), "a viewer has no +").toHaveCount(0);
      await vic.context.close();
    }
    await context.close();
  });

  test(`more room between the sections (${when})`, async ({ browser }) => {
    const { context, page } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme, deviceScaleFactor: 1 });
    const { tool } = await board(page, context.request);
    const rects = () =>
      page.evaluate(() => {
        const f = (window as unknown as { __foundation: Store & { sectionCardRect(g: object, s: object): { x: number; y: number; w: number; h: number } } }).__foundation;
        const st = f.getState();
        return Object.fromEntries(Object.values(st.sections).map((s) => [s.name, f.sectionCardRect(st.grid, s)]));
      });
    const close0 = await rects();
    // its own setting, on the grid's ⓘ
    await page.keyboard.press("Control+i");
    const pick = page.locator("[data-grid-room]");
    await expect(pick).toHaveValue("close");
    await pick.selectOption("wide");
    await settle(page, 700);
    if (scheme === "light") await page.locator(".space-info").screenshot({ path: `${SHOTS}/04_the-setting-${when}.png` });
    await page.keyboard.press("Control+i");
    await see(page);
    const wide = await rects();
    for (const n of Object.keys(close0)) expect([wide[n].w, wide[n].h], n).toEqual([close0[n].w, close0[n].h]);
    expect(wide.Orders.y - (wide.Stock.y + wide.Stock.h)).toBe(192);
    expect(await layoutProblems(page)).toMatchObject({ cellClash: [], overlap: [], offGrid: [] });
    // the line still runs in the middle of the road, and its + with it
    const at = await onLine(page);
    const bead = (await page.locator('[data-line-add="here"]').boundingBox())!;
    expect(Math.abs(bead.y + bead.height / 2 - at.y)).toBeLessThan(2);
    await page.locator('[data-line-add="here"]').hover();
    await settle(page, 300);
    if (scheme === "dark") await page.screenshot({ path: `${SHOTS}/05_wide-${when}.png` });
    // an agent sets it back, and the grid is the one it was
    await tool("space_sections", { room: "close" });
    await settle(page, 900);
    expect(await rects()).toEqual(close0);
    expect((await state(page)).grid.room).toBeUndefined();
    await context.close();
  });
}
