/**
 * The bars on a card, where a held card lands, far names and the menu's Huddles (2026-12-22, Josh: "move the context
 * menu to the right … slightly pushing to the right … a very light spring … the full-screen button to the right, as well
 * as putting a line between it and the tools"; "drawing the lines in an animated way between the dots as you move
 * around"; "the titles when zoomed out can have a bit more padding"; "put the huddles in the grids on the first panel").
 *
 *   npm run e2e -w @foundation/client -- card-bars
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { CLIENT, frame, person, settle, waitLive } from "./helpers";
import { bracketStep } from "./stepFile";

const SHOTS = "../../docs/evidence/2026-12-22_card-bars";
type Hooks = Window & { __foundation: { setState(p: object): void; getState(): { panels: Record<string, { panel: string }> } } };
type Theme = "day" | "night";
test.beforeAll(() => mkdirSync(SHOTS, { recursive: true }));

async function start(browser: Browser, who: string, theme: Theme, extra: object = {}) {
  return person(browser, who, `${who.toLowerCase()}-bars-${theme}@normal.dev`, "company", {
    colorScheme: theme === "night" ? "dark" : "light", deviceScaleFactor: 2, extraHTTPHeaders: { origin: CLIENT }, ...extra,
  });
}

async function build(page: Page) {
  const api = page.context().request;
  const { id: board } = await (await api.post(`${CLIENT}/api/boards`, { data: { name: `Card bars ${randomUUID().slice(0, 6)}` } })).json();
  const tool = async (name: string, data: object) => {
    const r = await api.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { ...data, request_id: randomUUID() } });
    expect(r.ok(), await r.text()).toBeTruthy();
    return (await r.json()).result.id as string;
  };
  const place = async (section: string, name: string, type: string, data: Buffer | string) =>
    tool("place_file", { section, file: (await (await api.post(`${CLIENT}/api/files?board=${board}&name=${name}`, { data, headers: { "content-type": type } })).json()).file.id });
  const shop = await tool("add_section", { name: "Machining" });
  const note = await tool("add_note", { section: shop, title: "Fan assembly", markdown: "## Test the new collar\n\nCheck the **12 mm bore** against the shaft.\n\n- Measure runout\n- Photograph the assembly" });
  const model = await place(shop, "Collar.step", "model/step", bracketStep());
  const table = await tool("add_table", { section: await tool("add_section", { name: "Materials" }), name: "Prototype parts", columns: ["Part", "Quantity"], rows: [["Collar", 2], ["Bearing", 4], ["Fan", 1]] });
  const picture = await place(await tool("add_section", { name: "References" }), "Scout.jpg", "image/jpeg", readFileSync("../server/starter/characters/scout-front.jpg"));
  await page.goto(`/?board=${board}`);
  await waitLive(page);
  await settle(page, 800);
  return { board, shop, note, model, table, picture };
}

const cardOf = (page: Page, id: string) => page.locator(`.obj-slot[data-obj-id="${id}"] :is(.frame-card, .table-card)`).first();
async function select(page: Page, id: string, target: string) {
  await page.evaluate((id) => (window as unknown as Hooks).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), id);
  await settle(page, 1350);
  const card = cardOf(page, id);
  await card.locator(target).first().click();
  await expect(card.locator(":scope > .card-pill")).toBeVisible();
  await settle(page, 500);
  return card;
}

for (const theme of ["day", "night"] as const)
  test(`the pill leans past the corner with full screen last, and a part's and a note's tools are out, by ${theme}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await start(browser, "Ada", theme);
    try {
      const ids = await build(page);
      for (const [id, target, name, last] of [
        [ids.note, "[data-rich-note]", "note", ".fs-open"],
        [ids.table, ".cell", "table", "[data-table-sheet]"],
        [ids.picture, ".media-host", "picture", ".fs-open"],
        [ids.model, ".cad-stage", "cad", ".fs-open"],
      ] as const) {
        const card = await select(page, id, target);
        const pill = card.locator(":scope > .card-pill");
        const face = (await card.boundingBox())!;
        const box = (await pill.boundingBox())!;
        const past = box.x + box.width - face.x - face.width;
        expect(past, `${name} reaches past its right edge`).toBeGreaterThan(8);
        expect(past, `${name} stays at its corner`).toBeLessThan(28);
        // tools, the line, then full screen at the far right
        const line = (await pill.locator(".card-pill-line").boundingBox())!;
        const full = (await pill.locator(last).boundingBox())!;
        expect(line.x).toBeLessThan(full.x);
        for (const b of await pill.locator("button:visible").all()) {
          const r = (await b.boundingBox())!;
          if (Math.abs(r.x - full.x) > 1) expect(r.x + r.width, `${name}: every tool is left of the line`).toBeLessThanOrEqual(line.x + 1);
          await b.click({ trial: true, timeout: 3000 });
        }
        const tools = name === "note" || name === "table" ? card.locator(".rich-bar, [data-table-format]").first() : name === "cad" ? card.locator(".frame-tray") : null;
        if (tools) {
          await expect(tools, `${name}'s tools are out when it is selected`).toBeVisible();
          const toggle = card.locator(name === "cad" ? "[data-card-tools]" : "[data-format-toggle]");
          await page.screenshot({ path: `${SHOTS}/${name}-${theme}.png`, clip: { x: Math.max(0, face.x - 40), y: Math.max(0, face.y - 40), width: face.width + 90, height: Math.min(face.height + 160, 900 - Math.max(0, face.y - 40)) } });
          await toggle.click();
          await expect(tools, `${name}'s tools fold`).toBeHidden();
          await toggle.click();
          await expect(tools).toBeVisible();
        }
        if (name === "cad") await expect(card.locator(".frame-header")).not.toContainText("▣");
      }
    } finally {
      await context.close();
    }
  });

test("the pill comes on a light spring, and not at all for someone who asked for less motion", async ({ browser }) => {
  const names: string[] = [];
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    const { context, page } = await start(browser, reducedMotion === "reduce" ? "Rae" : "Ada", "day", { reducedMotion });
    try {
      const ids = await build(page);
      const card = await select(page, ids.note, "[data-rich-note]");
      names.push(await card.locator(":scope > .card-pill").evaluate((el) => { const s = getComputedStyle(el); return `${s.animationName} ${parseFloat(s.animationDuration)}`; }));
    } finally {
      await context.close();
    }
  }
  expect(names[0]).toMatch(/^card-tools-in 0\.[1-6]/);
  expect(names[1]).toMatch(/^none|card-tools-in 0(\.0+1?)?$/);
});

for (const theme of ["day", "night"] as const)
  test(`a held note threads the paper's own dots to where it lands, and far names have room, by ${theme}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const { context, page } = await start(browser, "Ada", theme);
    try {
      const ids = await build(page);
      await frame(page, "section", ids.shop);
      const head = (await page.locator(`.obj-slot[data-obj-id="${ids.note}"] .frame-header`).boundingBox())!;
      const x = head.x + 60, y = head.y + 12;
      const ink = () => page.locator(`.section-card[data-section-id="${ids.shop}"] canvas.dot-threads`).evaluate((el) => {
        const c = el as HTMLCanvasElement;
        if (!c.width || !c.height) return 0;
        const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
        return n;
      });
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 20, y + 20, { steps: 3 });
      await page.mouse.move(x + 210, y + 200, { steps: 12 });
      await expect.poll(ink).toBeGreaterThan(50);
      await settle(page, 500);
      await page.screenshot({ path: `${SHOTS}/threads-${theme}.png` });
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await expect.poll(ink, "the threads go with the card").toBe(0);

      // far out: a name stands inside its band and its card's bar, touching neither edge
      const kept = JSON.parse(readFileSync("../../docs/grids/product-bom.grid.json", "utf8"));
      const { board } = await (await page.context().request.post(`${CLIENT}/api/grids`, { data: { grid: kept, name: `BOM ${theme}`, request_id: randomUUID() } })).json();
      await page.goto(`/?board=${board}`);
      await waitLive(page);
      await frame(page, "all");
      await settle(page, 1500);
      const far = page.locator(".far-name:visible");
      expect(await far.count()).toBeGreaterThan(0);
      for (const n of await far.all()) {
        const [pad, size] = await n.evaluate((el) => { const s = getComputedStyle(el); return [parseFloat(s.paddingLeft), parseFloat(s.fontSize)]; });
        expect(pad, "room beside a far name").toBeGreaterThan(size * 0.2);
      }
      await page.screenshot({ path: `${SHOTS}/far-${theme}.png` });
    } finally {
      await context.close();
    }
  });

test("Huddles head All Grids: a card on this grid, a call live anywhere you can see, and a press goes to it", async ({ browser }) => {
  test.setTimeout(90_000);
  const menu = { pane: true, paneView: "spaces", spacesView: "all", tabs: [], tab: null, search: false };
  const ada = await start(browser, "Ada", "day", { permissions: ["camera", "microphone"] });
  const kai = await start(browser, "Kai", "night");
  try {
    const { board, shop } = await build(ada.page);
    for (const p of [ada, kai]) await p.context.addInitScript((m) => localStorage.setItem("foundation-floor", JSON.stringify(m)), menu);
    await ada.page.goto(`/?board=${board}`);
    await waitLive(ada.page);
    const group = ada.page.locator("[data-side-huddles]");
    // it is the first thing in the list, above the grids
    expect((await group.boundingBox())!.y).toBeLessThan((await ada.page.locator("[data-grid-row]").first().boundingBox())!.y);
    await frame(ada.page, "section", shop);
    await group.locator("[data-side-huddle-add]").click();
    const mine = group.locator("[data-side-huddle]");
    await expect(mine).toContainText("On this grid");
    const id = (await mine.getAttribute("data-side-huddle"))!;

    // Kai is on another grid: nothing there until Ada is in the call
    await kai.page.goto("/?board=company");
    await waitLive(kai.page);
    await expect(kai.page.locator(`[data-side-huddle="${id}"]`)).toHaveCount(0);
    await mine.click();
    await settle(ada.page, 1200);
    await cardOf(ada.page, id).getByRole("button", { name: "Start the huddle" }).click();
    await expect(mine).toHaveClass(/is-live/);
    const theirs = kai.page.locator(`[data-side-huddle="${id}"]`);
    await expect(theirs).toContainText("Ada", { timeout: 25_000 });
    const clip = { x: 0, y: 0, width: 420, height: 560 };
    await ada.page.screenshot({ path: `${SHOTS}/huddles-day.png`, clip });
    await kai.page.screenshot({ path: `${SHOTS}/huddles-night.png`, clip });
    await theirs.click();
    await expect.poll(() => new URL(kai.page.url()).searchParams.get("board")).toBe(board);
    await expect(cardOf(kai.page, id)).toBeInViewport({ timeout: 15_000 });
    // going to it is not joining it
    await expect(theirs).not.toContainText("Kai");
  } finally {
    await ada.context.close();
    await kai.context.close();
  }
});
