/**
 * Data read where it lands (2026-12-24, Josh: "We use too many tables instead of images, and simulations, we don't render
 * the flow of information in a beautiful way between the primitives"): a table's times run as a line of steps, a line's
 * one short answer is a figure, a low logic node is whole, a folded note hangs nothing off its corner, a value's chip
 * keeps off the cards it passes over, and picking a card lights the whole way its data came. Made-up numbers.
 */
import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-24_grid-reads";

for (const scheme of ["dark", "light"] as const)
  test(`a table runs, its answer is a figure, and a pick traces it back, ${scheme}`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const p = await person(browser, "Ada Test", `ada-reads-${scheme}@normal.dev`, "company", { colorScheme: scheme, deviceScaleFactor: 2, viewport: { width: 1440, height: 900 } });
    const { page } = p;
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const board = ((await (await p.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Reads ${Date.now().toString(36)}`, kind: "grid" } })).json()) as { id: string }).id;
    const tool = async (name: string, data: object) => {
      const r = await p.context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { ...(name === "connect" || name === "size_card" ? {} : { request_id: `${name}-${Math.random()}` }), ...data } });
      if (!r.ok()) throw new Error(`${name}: ${await r.text()}`);
      return ((await r.json()) as { result: { id: string } }).result;
    };
    const section = "Line one";
    const table = (await tool("add_table", { section, name: "Steps", folded: true, columns: ["Step", "Minutes"], rows: [["Cut", 3.1], ["Bend", 3.4], ["Weld", 5.2], ["Paint", 3.8], ["Fit", 4.4], ["Test", 2.6]] })).id;
    const chart = (await tool("add_chart", { section, name: "Welding holds the line up", table: "Steps", type: "process", x: "Step", series: ["Minutes"], unit: "min", w: 752, h: 368 })).id;
    const filter = (await tool("add_node", { section, op: "filter", name: "Over four", params: { where: "Minutes > 4" } })).id;
    const count = (await tool("add_node", { section, op: "count", name: "How many", params: { of: "rows" } })).id;
    const note = (await tool("add_note", { section, title: "Steps over four minutes", markdown: "0" })).id;
    const page2 = (await tool("add_note", { section, title: "About", markdown: "A made-up line." })).id;
    await tool("connect", { from_panel: table, from_port: "rows", to_panel: filter, to_port: "in" });
    await tool("connect", { from_panel: filter, from_port: "out", to_panel: count, to_port: "in" });
    await tool("connect", { from_panel: count, from_port: "out", to_panel: note, to_port: "text" });
    for (const [id, c, r, w, h, folded] of [[chart, 0, 0, 752, 368], [table, 0, 4], [filter, 0, 5, 272, 80], [count, 4, 5, 272, 80], [note, 8, 4, 272, 176], [page2, 8, 0, 272, 176, true]] as const)
      await tool("size_card", { id, cell: { c, r }, ...(w ? { w, h } : {}), ...(folded ? { folded } : {}) });

    await page.goto(`/?board=${board}`);
    await page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
    const card = (id: string) => page.locator(`.obj-slot[data-obj-id="${id}"], [data-obj-id="${id}"]`).first();
    await expect(card(chart).locator(".chart-run")).toBeVisible();
    await page.evaluate(() => {
      const s = (window as unknown as { __foundation: { getState(): { sections: Record<string, { id: string; name: string }> }; setState(x: object): void } }).__foundation;
      s.setState({ snapRequest: { kind: "section", id: Object.values(s.getState().sections).find((x) => x.name === "Line one")!.id } });
    });
    await settle(page);

    // the answer, as a figure
    await expect(card(note).locator(".note-inner[data-reading] .note-rendered")).toHaveText("2");
    expect(await card(note).locator(".note-rendered").evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(40);
    await expect(card(page2).locator("[data-reading]")).toHaveCount(0);

    // a low node: nothing cut, its rule there to read and change
    for (const id of [filter, count]) {
      const cut = await card(id).locator(".node-card").evaluate((el) => { const b = el.getBoundingClientRect(); return [...el.querySelectorAll("*")].filter((c) => { const r = c.getBoundingClientRect(); return r.height > 0 && (r.bottom > b.bottom + 1 || r.top < b.top - 1); }).length; });
      expect(cut).toBe(0);
    }
    await expect(card(filter).locator('[data-node-param="where"]')).toHaveValue("Minutes > 4");

    // folded: its tools wait for the pointer
    const pill = card(page2).locator(".card-pill");
    const seen = () => pill.evaluate((el) => Number(getComputedStyle(el).opacity));
    await page.mouse.move(5, 500);
    await expect.poll(seen).toBe(0);
    await card(page2).locator(".frame-header").hover();
    await expect.poll(seen).toBe(1);
    await page.mouse.move(5, 500);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${SHOTS}/01_at-rest-${scheme}.png` });

    // picked: its own line, then the ones before it, each a step further
    const chain = () => page.evaluate(() => [...document.querySelectorAll<SVGGElement>(".pipe[data-chain]")].map((g) => `${g.dataset.from}>${g.dataset.to}:${g.dataset.chain}`).sort());
    expect(await chain()).toEqual([]);
    await card(note).locator(".frame-header").click({ position: { x: 40, y: 10 } });
    await expect.poll(chain).toEqual([`${filter}>${count}:2`, `${table}>${filter}:3`].sort());
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/02_picked-${scheme}.png` });
    await page.mouse.click(1300, 700);
    await page.keyboard.press("Escape");
    await expect.poll(chain).toEqual([]);

    // Run: from an empty line, by a press alone, and back to rest
    const units = () => card(chart).locator(".chart-run-art path").evaluateAll((els) => els.map((e) => e.getAttribute("d")).join("|"));
    const rest = await units();
    await page.waitForTimeout(300);
    expect(await units()).toBe(rest);
    await card(chart).locator(".chart-run").click();
    await page.waitForTimeout(3500);
    const later = await units();
    expect(later).not.toBe(rest);
    await page.screenshot({ path: `${SHOTS}/03_running-${scheme}.png` });
    await expect.poll(units).not.toBe(later);
    await card(chart).getByRole("button", { name: "Stop" }).click();
    await expect.poll(units).toBe(rest);
    expect(errors).toEqual([]);
    await p.context.close();
  });
