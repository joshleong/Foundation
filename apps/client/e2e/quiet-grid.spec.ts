/**
 * The quieter grid (2026-12-27, Josh): the side menu's lists say as many of their names as fit and each grid says who is
 * on it, who was, whose it is and where it lives; a section is its name until it is rolled over; its menu is a ribbon
 * with its council and what flows in and out; and a card set down leaves one faint ripple on the lines. By day and night.
 *
 *   npm run e2e -w @foundation/client -- quiet-grid
 */

import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { CLIENT, frame, openSectionTools, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-27_quiet-grid";
const FLOOR = JSON.stringify({ pane: true, paneView: "spaces", spacesView: "all", tabs: [], tab: null, search: false });

const make = async (page: Page, name: string) => ((await (await page.context().request.post(`${CLIENT}/api/boards`, { data: { name, kind: "grid" } })).json()) as { id: string }).id;
const tool = async (page: Page, board: string, name: string, data: object) => {
  const r = await page.context().request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { ...data, request_id: randomUUID() } });
  if (!r.ok()) throw new Error(`${name}: ${await r.text()}`);
  return ((await r.json()) as { result: { id: string } }).result.id;
};
const go = async (page: Page, board: string) => {
  await page.goto(`/?board=${board}`);
  await waitLive(page);
};

test.beforeAll(() => {
  mkdirSync(SHOTS, { recursive: true });
});

for (const scheme of ["light", "dark"] as const) {
  const tag = scheme === "light" ? "day" : "night";

  test(`a grid's row says who is there, who was, whose it is and its server, and gives them up as the menu narrows, by ${tag}`, async ({ browser }) => {
    const look = { colorScheme: scheme, deviceScaleFactor: 2, viewport: { width: 1280, height: 900 } };
    const ada = await person(browser, "Ada Lovelace", `ada-quiet-${tag}@normal.dev`, "company", look);
    const kai = await person(browser, "Kai Mori", `kai-quiet-${tag}@normal.dev`, "company", look);
    try {
      const plan = await make(ada.page, `Weekly plan ${tag}`);
      const roof = await make(ada.page, `Solar roof ${tag}`);
      await ada.context.addInitScript((f) => localStorage.setItem("foundation-floor", f), FLOOR);
      // Kai looks at the roof and leaves it for the plan, and stays there
      await go(kai.page, roof);
      await settle(kai.page, 1200);
      await go(kai.page, plan);
      await go(ada.page, "company");
      const row = (id: string) => ada.page.locator(`.side-pane [data-grid-row="${id}"]`).first();
      await expect(row(plan).locator("[data-alive]")).toHaveAttribute("data-alive", "people");
      await expect(row(plan).locator("[data-grid-owner]")).toHaveAttribute("aria-label", "Yours");
      await expect(row(roof).locator("[data-alive]")).toHaveCount(0);
      await expect(row(roof).locator("[data-grid-lately]")).toHaveAttribute("aria-label", /Kai Mori/, { timeout: 20_000 });
      await expect(row(roof).locator("[data-grid-server]")).toHaveCount(1);

      const pane = ada.page.locator(".side-pane");
      const shown = async (w: number) => {
        await pane.evaluate((el, w) => ((el as HTMLElement).style.width = `${w}px`), w);
        await settle(ada.page, 500);
        await ada.page.screenshot({ path: `${SHOTS}/grids-${w}-${tag}.png`, clip: { x: 0, y: 0, width: w + 24, height: 620 } });
        return pane.evaluate((el, id) => {
          const row = el.querySelector(`[data-grid-row="${id}"]`)!;
          const on = (s: string) => !!row.querySelector<HTMLElement>(s)?.offsetWidth;
          const edge = el.getBoundingClientRect().right;
          return {
            server: on("[data-grid-server]"), owner: on("[data-grid-owner]"), was: on("[data-grid-lately]"),
            name: row.querySelector<HTMLElement>(".pane-label")!.offsetWidth,
            past: [...el.querySelectorAll<HTMLElement>(".pane-views button, [data-grid-row] *")].filter((e) => e.offsetWidth && e.getBoundingClientRect().right > edge).length,
            names: [...el.querySelectorAll<HTMLElement>(".pane-views button")].filter((b) => b.innerText.trim()).length,
          };
        }, roof);
      };
      const wide = await shown(440);
      const mid = await shown(300);
      const thin = await shown(232);
      expect(wide).toMatchObject({ server: true, owner: true, was: true, past: 0 });
      expect(thin).toMatchObject({ server: false, owner: false, was: false, past: 0 });
      expect(mid.past).toBe(0);
      // more of the lists say their names the wider it is, and a grid's own name always has room
      expect(wide.names).toBeGreaterThan(mid.names);
      expect(mid.names).toBeGreaterThanOrEqual(thin.names);
      for (const w of [wide, mid, thin]) expect(w.name).toBeGreaterThan(70);
      // the dot on its mark stays however narrow it is
      await expect(row(plan).locator('[data-alive="people"]')).toBeVisible();
    } finally {
      await ada.context.close();
      await kai.context.close();
    }
  });

  test(`a section is its name, then its head, then its ribbon, and a card set down leaves one ripple, by ${tag}`, async ({ browser }) => {
    const { context, page } = await person(browser, "Ada Lovelace", `ada-ribbon-${tag}@normal.dev`, "company", { colorScheme: scheme, deviceScaleFactor: 2, viewport: { width: 1500, height: 900 } });
    try {
      const board = await make(page, `Workshop ${tag}`);
      const supply = await tool(page, board, "add_section", { name: "Supply" });
      const shop = await tool(page, board, "add_section", { name: "Machining and fixtures" });
      const table = (section: string, name: string) => tool(page, board, "add_table", { section, name, columns: ["Part", "Quantity"], rows: [["Collar", 2], ["Bearing", 4]] });
      const ends = [await table(supply, "Parts"), await table(supply, "Stock"), await table(shop, "Queue")];
      const note = await tool(page, board, "add_note", { section: shop, title: "Fan assembly", markdown: "Check the **12 mm bore** against the shaft." });
      await go(page, board);
      const card = page.locator(`.section-card[data-section-id="${shop}"]`);
      const shot = async (name: string, h = 190) => {
        const b = (await card.boundingBox())!;
        await page.screenshot({ path: `${SHOTS}/${name}-${tag}.png`, clip: { x: Math.max(0, b.x - 8), y: Math.max(0, b.y - 8), width: Math.min(1500 - Math.max(0, b.x - 8), b.width + 16), height: h } });
      };
      await page.evaluate(([a, b, c]) => {
        const f = (window as unknown as { __foundation: { getState(): { grid: { cols: number[]; rows: number[] } }; setState(p: object): void } }).__foundation;
        // both sections side by side in the window
        const g = f.getState().grid;
        f.setState({ grid: { ...g, cols: g.cols.map(() => 1300), rows: g.rows.map(() => 800) }, links: Object.fromEntries([[a, c], [b, c]].map(([from, to], i) => [`w${i}`, { id: `w${i}`, from: { panel: from, port: "rows" }, to: { panel: to, port: "rows" } }])) });
      }, ends);
      await frame(page, "section", shop);
      await page.mouse.move(2, 450);
      await settle(page, 600);
      const head = card.locator(":scope > .section-header");
      await expect(head.locator(".sec-face-tools")).toHaveCSS("opacity", "0");
      await shot("section-1-rest");
      await head.locator(".section-name").hover();
      await expect(head.locator(".sec-face-tools")).toHaveCSS("opacity", "1");
      // the pill stands clear of both edges of its row
      const [row, pill] = [(await head.boundingBox())!, (await head.locator(".sec-face-lay").boundingBox())!];
      expect(Math.min(pill.y - row.y, row.y + row.height - pill.y - pill.height) / row.height).toBeGreaterThan(0.13);
      await settle(page, 300);
      await shot("section-2-rolled-over");
      await openSectionTools(page, card);
      await expect(card.locator(".sec-council.sec-tile")).toBeVisible();
      await expect(card.locator("[data-flow-in]")).toHaveAttribute("data-flow-in", "2");
      await expect(card.locator("[data-sec-flows]")).toHaveAttribute("aria-label", /2 in, 0 out/);
      await settle(page, 400);
      await shot("section-3-ribbon");
      // the council's tile is the council's way in
      await card.locator(".sec-council").click();
      await expect(card.locator(".sec-council")).toHaveAttribute("aria-pressed", "true");
      await card.locator(".sec-council").click();
      await expect(card.locator(".sec-council")).toHaveAttribute("aria-pressed", "false");
      await card.locator("[data-sec-menu]").click();
      await expect(card).toHaveAttribute("data-chrome", "rest");

      // a card carried and set down
      await settle(page, 900);
      // how much ink is on the threads' canvas, read as it is drawn: a page's own frame at a time
      const ink = (ms: number) => card.locator("canvas.dot-threads").first().evaluate((el, ms) => new Promise<{ t: number; ink: number }[]>((done) => {
        const small = new OffscreenCanvas(160, 120).getContext("2d", { willReadFrequently: true })!;
        const read: { t: number; ink: number }[] = [];
        const from = performance.now();
        const next = () => {
          const c = el as HTMLCanvasElement;
          small.clearRect(0, 0, 160, 120);
          if (c.width && c.height) small.drawImage(c, 0, 0, 160, 120);
          read.push({ t: performance.now() - from, ink: small.getImageData(0, 0, 160, 120).data.reduce((n, v, i) => (i % 4 === 3 ? n + v : n), 0) });
          if (performance.now() - from < ms) requestAnimationFrame(next);
          else done(read);
        };
        next();
      }), ms);
      const inkNow = async () => (await ink(0))[0].ink;
      const grip = (await page.locator(`.obj-slot[data-obj-id="${note}"] .frame-header`).boundingBox())!;
      const x = grip.x + 60, y = grip.y + 12;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 20, y + 20, { steps: 3 });
      await page.mouse.move(x + 260, y + 230, { steps: 14 });
      await expect.poll(inkNow).toBeGreaterThan(1000);
      await settle(page, 500);
      await page.screenshot({ path: `${SHOTS}/placing-1-held-${tag}.png` });
      const held = await inkNow();
      const film = ink(1100);
      await page.mouse.up();
      const after = await film;
      // the held card's threads are gone 420 ms after it is let go; what still shows then is the ripple, and it goes too
      const letGo = after.find((f) => f.ink < held * 0.97)!;
      const ripple = Math.max(...after.filter((f) => f.t - letGo.t > 440).map((f) => f.ink));
      expect(ripple, "a ripple after they are gone").toBeGreaterThan(50);
      expect(ripple, "far fainter than the held card's threads").toBeLessThan(held * 0.35);
      expect(after.at(-1)!.ink, "then nothing").toBe(0);
      await expect(card.locator(".flow-carry")).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
}

test("under a finger the lists' marks are 44 px, no name is squeezed and nothing lies over New, down to the narrowest phone and a tablet's menu", async ({ browser }) => {
  for (const width of [320, 360, 375, 393, 430, 720]) {
    const { page, context } = await person(browser, "Ada Lovelace", "ada-quiet-touch@normal.dev", "company", { viewport: { width, height: 700 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    try {
      await waitLive(page);
      await page.locator(".top-bar .pane-fold").tap();
      await expect(page.locator(".side-pane .pane-views")).toBeVisible();
      await settle(page, 700);
      const read = () => page.evaluate(() => {
        const box = (e: Element) => e.getBoundingClientRect();
        const views = [...document.querySelectorAll<HTMLElement>(".side-pane .pane-view")];
        const strip = box(document.querySelector(".side-pane .pane-views")!);
        return {
          narrowest: Math.min(...views.map((v) => box(v).width)),
          over: views.filter((v, i) => views[i + 1] && box(v).right > box(views[i + 1]!).left + 0.5).length,
          squeezed: views.filter((v) => v.matches(".is-named") && (box(v.querySelector(".pane-view-name")!).right > box(v).right - 4 || box(v.querySelector("svg")!).left < box(v).left + 4)).length,
          past: Math.round(Math.max(...views.map((v) => box(v).right)) - strip.right),
          gap: box(document.querySelector(".side-pane .pane-new")!).left - strip.right,
          on: ((b) => b.left >= strip.left - 0.5 && b.right <= strip.right + 0.5)(box(document.querySelector(".side-pane .pane-view.is-on")!)),
        };
      });
      const at = await read();
      expect(at.narrowest, `${width}: a finger's mark`).toBeGreaterThanOrEqual(44);
      expect(at.over, `${width}: no mark over the next`).toBe(0);
      expect(at.squeezed, `${width}: a name has its room`).toBe(0);
      expect(at.gap, `${width}: New stands clear of the strip`).toBeGreaterThanOrEqual(0);
      // a phone shows them all; a tablet's narrow menu scrolls to the one that shows
      if (width < 720) expect(at.past, `${width}: every mark in the strip`).toBeLessThanOrEqual(0);
      else {
        await page.locator(".side-pane .pane-view.is-on").press("End");
        await settle(page, 500);
        expect((await read()).on, "the last list's mark is brought into view").toBe(true);
      }
    } finally {
      await context.close();
    }
  }
});

test("a section split narrow keeps its menu inside its edge: what it opens into goes first, then its clock, then the modes not in force", async ({ browser }) => {
  const { page, context } = await person(browser, "Ada Lovelace", "ada-quiet-narrow@normal.dev");
  try {
    await waitLive(page);
    const board = await make(page, "Narrow sections");
    await go(page, board);
    for (const width of [560, 420, 360, 265, 240, 210]) {
      const id = await page.evaluate((w) => {
        type S = { c0: number; c1: number };
        const f = (window as unknown as { __foundation: { getState(): { grid: { cols: number[] }; sections: Record<string, S> }; setState(p: object): void } }).__foundation;
        const { grid, sections } = f.getState();
        const [id, s] = Object.entries(sections)[0]!;
        f.setState({ grid: { ...grid, cols: grid.cols.map((c, i) => (i >= s.c0 && i <= s.c1 ? w / (s.c1 - s.c0 + 1) : c)) } });
        return id;
      }, width);
      await settle(page, 500);
      await frame(page, "section", id);
      const card = page.locator(`.section-card[data-section-id="${id}"]`);
      const box = (await card.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await settle(page, 500);
      const at = await card.evaluate((el) => {
        const edge = el.getBoundingClientRect().right;
        const shown = [...el.querySelectorAll<HTMLElement>(":scope > .section-header button")].filter((b) => b.offsetWidth);
        return { past: shown.filter((b) => b.getBoundingClientRect().right > edge).length, menu: shown.some((b) => b.matches("[data-sec-menu]")), modes: shown.filter((b) => b.matches("[data-sec-lay]")).length, vm: shown.some((b) => b.dataset.tool === "vm") };
      });
      expect(at, `${width} px`).toEqual({ past: 0, menu: true, modes: width > 245 ? 3 : 1, vm: width > 400 });
    }
  } finally {
    await context.close();
  }
});
