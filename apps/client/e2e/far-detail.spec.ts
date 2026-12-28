/**
 * A grid drawn small (lib/farDetail.ts): a table, a note and a panel too small to read are drawn as their shape,
 * not as their words. Checked in WebKit (the Mac app's engine, where the board is painted at a step) and Chromium,
 * by day and by night.
 *
 *   npm run e2e -w @foundation/client -- far-detail
 */

import { test, expect, chromium, webkit } from "@playwright/test";
import { readFileSync } from "node:fs";
import { CLIENT, frame, openKept, person, selectCard, settle, waitLive } from "./helpers";

const SHOTS = process.env.FAR_SHOTS ?? "../../docs/evidence/2026-12-18_far-detail";
const KEPT = JSON.parse(readFileSync(new URL("../../../docs/grids/product-bom.grid.json", import.meta.url), "utf8"));

for (const browserName of ["webkit", "chromium"] as const) {
  test.describe(browserName, () => {
    for (const colorScheme of ["light", "dark"] as const) {
      test(`drawn small, cards keep their shape and drop their words (${colorScheme})`, async () => {
        test.setTimeout(180_000);
        const browser = await (browserName === "webkit" ? webkit : chromium).launch();
        const tag = `${browserName}-${colorScheme}`;
        const { context, page } = await person(browser, "Ada Far", `ada-far-${tag}@normal.dev`, "company", { colorScheme, deviceScaleFactor: 2 });
        const made = await context.request.post(`${CLIENT}/api/grids`, { data: { grid: KEPT, name: `Far ${tag}`, request_id: `far-${tag}-${Date.now()}` } });
        expect(made.ok(), await made.text()).toBe(true);
        const id = ((await made.json()) as { board: string }).board;
        await page.goto(`/?board=${id}`);
        await waitLive(page);
        await settle(page, 1500);
        await frame(page, "all");
        await settle(page, 1500);
        // the words fade out before the bars come: every section has turned, and is at rest
        await expect(page.locator(".section-card[data-section-id]:not([data-far]), [data-far-turn]")).toHaveCount(0, { timeout: 15_000 });
        await page.screenshot({ path: `${SHOTS}/${tag}_1-all.png` });
        // a card is read a frame, so on a slow screen the last of many tables is handed over a while after the first
        await expect(page.locator(".section-card .sheet:not([data-inked])")).toHaveCount(0, { timeout: 15_000 });
        // far out: every section says so, its tables are drawn from their marks, and wire chips rest
        const far = await page.evaluate(() => {
          const secs = [...document.querySelectorAll<HTMLElement>(".section-card[data-section-id]")];
          const name = getComputedStyle(document.querySelector(".section-name")!);
          return {
            sections: secs.length,
            far: secs.filter((s) => s.dataset.far === "1" && s.dataset.farHead === "1").length,
            sheets: document.querySelectorAll(".section-card .sheet").length,
            drawn: [...document.querySelectorAll(".section-card .sheet[data-inked]")].filter((s) => s.previousElementSibling?.matches("canvas.ink[data-shown]")).length,
            nameOnScreen: parseFloat(name.fontSize) * document.querySelector(".section-name")!.getBoundingClientRect().height / (document.querySelector<HTMLElement>(".section-name")!.offsetHeight || 1),
            chips: [...document.querySelectorAll<HTMLElement>(".flow-chip")].filter((c) => getComputedStyle(c).visibility !== "hidden" && getComputedStyle(c).opacity !== "0").length,
            rects: [...document.querySelectorAll<HTMLElement>(".cell, .obj-slot, .table-header")].slice(0, 400).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }),
          };
        });
        expect(far.far, "every section drawn small is marked").toBe(far.sections);
        expect(far.drawn, "every table is drawn from its marks (src/ink)").toBe(far.sheets);
        expect(far.nameOnScreen, "a section's name still reads (px on screen)").toBeGreaterThan(7);
        expect(far.chips, "wire chips rest").toBe(0);
        // a panel of words: its name over its top edge, its words drawn by their size
        const panel = await page.evaluate(() => {
          const name = document.querySelector<HTMLElement>(".panel-card > .far-name");
          const inner = [...document.querySelectorAll<HTMLElement>(".section-card .panel-inner")].filter((p) => p.offsetWidth);
          return { name: name ? getComputedStyle(name).display : "none", text: name?.textContent ?? "", panels: inner.length, drawn: inner.filter((p) => p.dataset.inked === "words" && p.nextElementSibling?.matches("canvas.ink.is-words[data-shown]")).length };
        });
        expect(panel.name, "a logic panel shows its name").toBe("block");
        expect(panel.text.length).toBeGreaterThan(0);
        expect(panel.panels).toBeGreaterThan(0);
        expect(panel.drawn, "every panel's words are drawn from their marks").toBe(panel.panels);
        // a name is drawn at its section's step: the number reaches a table's name and a panel's
        const names = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".section-card[data-far]")].flatMap((sec) => {
            // the step's size (lib/farDetail.ts nameScale)
            const k = Math.round(4 ** (Number(sec.dataset.farK ?? 0) / 12) * 100) / 100;
            const px = (el: Element, pseudo?: string) => parseFloat(getComputedStyle(el, pseudo).fontSize) / k;
            return [
              ...[...sec.querySelectorAll(".table-anchor:not(.is-pinned) .table-header[data-far-name]")].map((e) => ({ of: "table", k, px: px(e, "::after") })),
              ...[...sec.querySelectorAll(".frame-card > .far-name")].map((e) => ({ of: "panel", k, px: px(e) })),
            ];
          }),
        );
        expect(new Set(names.map((n) => n.of)).size, "tables and panels both wear names").toBe(2);
        expect(names.some((n) => n.k > 1), "drawn larger than written").toBe(true);
        for (const n of names) expect(n.px, `${n.of}, ${n.k} times its size`).toBeCloseTo(13, 1);
        // the mark is paint only: with it taken off, nothing has moved or changed size
        const worst = await page.evaluate((before) => {
          const secs = [...document.querySelectorAll<HTMLElement>(".section-card[data-far]")];
          for (const s of secs) delete s.dataset.far;
          const now = [...document.querySelectorAll<HTMLElement>(".cell, .obj-slot, .table-header")].slice(0, 400).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
          for (const s of secs) s.dataset.far = "1";
          let w = 0;
          for (let i = 0; i < now.length; i++) for (let k = 0; k < 4; k++) w = Math.max(w, Math.abs(now[i][k] - before[i][k]));
          return w;
        }, far.rects);
        expect(worst, "no cell, card or bar moves with the mark").toBeLessThan(0.01);
        // one section framed: read as it was written
        const first = await page.evaluate(() => document.querySelector<HTMLElement>(".section-card")!.dataset.sectionId!);
        await frame(page, "section", first);
        await settle(page, 1200);
        await expect(page.locator(`.section-card[data-section-id="${first}"]:not([data-far], [data-far-head], [data-far-turn])`)).toHaveCount(1, { timeout: 15_000 });
        await page.screenshot({ path: `${SHOTS}/${tag}_2-section.png` });
        const near = await page.evaluate((id) => {
          const sec = document.querySelector<HTMLElement>(`.section-card[data-section-id="${id}"]`)!;
          return { far: sec.dataset.far ?? "", head: sec.dataset.farHead ?? "", ink: [...sec.querySelectorAll<HTMLElement>(".sheet, .panel-inner")].filter((e) => e.offsetWidth).map((e) => ({ scale: e.getBoundingClientRect().width / e.offsetWidth, drawn: e.hasAttribute("data-inked") })), tools: getComputedStyle(sec.querySelector(".sec-face-tools")!).display };
        }, first);
        expect(near.far + near.head, "framed, the section is read as written").toBe("");
        // who draws a card is its size alone (src/ink/look.ts), framed or not; between the two sizes it stays as it was
        expect(near.ink.length).toBeGreaterThan(0);
        for (const c of near.ink) if (c.scale < 0.62 || c.scale > 0.66) expect(c.drawn, `drawn from its marks at ${c.scale}`).toBe(c.scale < 0.62);
        expect(near.tools).not.toBe("none");
        expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".section-card:not([data-far]) .far-name")].every((n) => getComputedStyle(n).display === "none")), "read as written, no panel wears the label").toBe(true);
        // the section with the most on it: its logic panels, small even when it is framed
        const last = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".section-card[data-section-id]")].at(-1)!.dataset.sectionId!);
        await frame(page, "section", last);
        await settle(page, 1200);
        await page.screenshot({ path: `${SHOTS}/${tag}_4-panels.png` });
        // wire chips (lib/chipPile.ts): no chip's words lie on a card or a section's name row, and no folded dot lies on another chip's words
        const chips = await page.evaluate(() => {
          const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
          const shown = [...document.querySelectorAll<HTMLElement>(".flow-chip")].filter((c) => { const cs = getComputedStyle(c); return cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0"; });
          const words = shown.filter((c) => c.dataset.mark === undefined).map((c) => c.firstElementChild!.getBoundingClientRect());
          const dots = shown.filter((c) => c.dataset.mark !== undefined).map((c) => c.firstElementChild!.getBoundingClientRect());
          const cards = [...document.querySelectorAll<HTMLElement>(".obj-slot > *, .section-header")].map((e) => e.getBoundingClientRect());
          return { shown: shown.length, onCard: words.filter((w) => cards.some((c) => hit(w, c))).length, dotOnWords: dots.filter((d) => words.some((w) => hit(d, w))).length };
        });
        expect(chips.shown, "this section's wires carry chips").toBeGreaterThan(0);
        expect(chips.onCard, "no chip's words on a card or a name row").toBe(0);
        expect(chips.dotOnWords, "no folded dot on another chip's words").toBe(0);
        // half way out, with the wheel
        await frame(page, "all");
        await page.mouse.move(720, 450);
        await page.keyboard.down("Control");
        for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -120); await settle(page, 120); }
        await page.keyboard.up("Control");
        await settle(page, 1500);
        await page.screenshot({ path: `${SHOTS}/${tag}_3-mid.png` });
        await context.close();
        await browser.close();
      });
    }
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`the specimen on the design page (${colorScheme})`, async ({ browser }) => {
    const { context, page } = await person(browser, "Ada Far", `ada-far-design-${colorScheme}@normal.dev`, "company", { colorScheme, deviceScaleFactor: 2 });
    await page.goto("/#/design/cards");
    const demo = page.locator("[data-far-demo]");
    await demo.scrollIntoViewIfNeeded();
    await settle(page, 600);
    const sizes = page.locator("[data-ink-sizes]");
    await sizes.scrollIntoViewIfNeeded();
    await expect(sizes.locator(".sheet[data-inked]")).toHaveCount(5);
    await sizes.screenshot({ path: `${SHOTS}/design-sizes-${colorScheme}.png` });
    const kinds = page.locator("[data-ink-kinds]");
    await kinds.scrollIntoViewIfNeeded();
    // a chart's bars rise as it comes into view (chart.css)
    await settle(page, 1500);
    await expect(kinds.locator('[data-inked="words"]')).toHaveCount(9);
    await kinds.screenshot({ path: `${SHOTS}/design-kinds-${colorScheme}.png` });
    await demo.scrollIntoViewIfNeeded();
    await demo.screenshot({ path: `${SHOTS}/design-${colorScheme}.png` });
    const header = demo.locator(".table-header");
    const name = await header.evaluate(el => getComputedStyle(el, "::after").content);
    expect(name).not.toBe("none");
    await header.hover();
    expect(await header.evaluate(el => getComputedStyle(el, "::after").content)).toBe(name);
    await header.evaluate(el => el.closest(".table-card")!.classList.add("ctx-active"));
    expect(await header.evaluate(el => getComputedStyle(el, "::after").content)).toBe("none");
    const panel = demo.locator(".panel-card");
    await panel.evaluate(el => {
      const field = document.createElement("input");
      el.querySelector(".panel-inner")!.append(field);
      field.focus();
    });
    await expect(panel.locator(".far-name")).toBeHidden();
    const field = panel.locator("input");
    await expect(field).toBeFocused();
    expect(await field.evaluate(el => getComputedStyle(el).webkitTextFillColor)).not.toBe("rgba(0, 0, 0, 0)");
    await field.blur();
    await expect(panel.locator(".far-name")).toBeVisible();
    await panel.evaluate(el => el.requestFullscreen());
    await expect(panel.locator(".far-name")).toBeHidden();
    await expect(panel.locator(".panel-inner")).not.toHaveAttribute("data-inked");
    await page.evaluate(() => document.exitFullscreen());
    await context.close();
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`a note drawn small is carried by its label, and picked, by its name row (${colorScheme})`, async ({ browser }) => {
    const { context, page } = await person(browser, "Ada Far", `ada-far-carry-${colorScheme}@normal.dev`, "company", { colorScheme, deviceScaleFactor: 2 });
    const grid = ((await (await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Far carry ${Date.now().toString(36)}` } })).json()) as { id: string }).id;
    const tool = async (name: string, data: object) => (await (await context.request.post(`${CLIENT}/api/boards/${grid}/tools/${name}`, { data })).json()).result as { id: string };
    const section = (await tool("add_section", { name: "Small", request_id: "s" })).id;
    for (const n of [1, 2, 3, 4, 5, 6]) await tool("add_note", { section, title: `Brief ${n}`, markdown: "Check the housing.", request_id: `n${n}` });
    await page.goto(`/?board=${grid}`);
    await waitLive(page);
    await frame(page, "all");
    await settle(page, 900);
    const sec = page.locator(`.section-card[data-section-id="${section}"]`);
    // drawn small, whatever the camera did since: the section wears the mark, and still does when a step ends
    const small = async () => {
      await page.mouse.move(720, 450);
      for (let i = 0; i < 40 && (await sec.getAttribute("data-far")) === null; i++) {
        await page.keyboard.down("Control");
        await page.mouse.wheel(0, 12);
        await page.keyboard.up("Control");
        await settle(page, 150);
      }
      await settle(page, 900);
      await expect(sec).toHaveAttribute("data-far", /./);
    };
    const note = (n: number) => {
      const slot = sec.locator(".obj-slot:has(.note-card)", { hasText: `Brief ${n}` });
      return { slot, row: slot.locator(".frame-card > .frame-header"), label: slot.locator(".frame-card > .far-name") };
    };
    const carry = async (from: { x: number; y: number }) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 60, from.y + 60, { steps: 8 });
      await expect(sec.locator("[data-flow-carry]")).toHaveCount(1);
      await expect(sec).toHaveAttribute("data-far", /./);
      await page.mouse.up();
      await expect(sec.locator("[data-flow-carry]")).toHaveCount(0);
      await settle(page, 600);
    };

    // at rest the label says its name; picked, a note wears no label: its own row is drawn, with its grip
    await small();
    const picked = note(2);
    await expect(picked.label).toBeVisible();
    await expect(picked.row).toHaveCSS("opacity", "0");
    await sec.screenshot({ path: `${SHOTS}/carry-${colorScheme}_1-rest.png` });
    await selectCard(picked.slot);
    await settle(page, 500);
    await expect(sec).toHaveAttribute("data-far", /./);
    await expect(picked.label).toBeHidden();
    await expect(picked.row).toHaveCSS("opacity", "1");
    await sec.screenshot({ path: `${SHOTS}/carry-${colorScheme}_2-picked.png` });
    const grip = (await picked.row.locator(".grip").boundingBox())!;
    await carry({ x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 });

    // one nobody picked is carried by its label
    await page.reload();
    await waitLive(page);
    await frame(page, "all");
    await settle(page, 900);
    await small();
    const rest = note(6);
    await expect(rest.label).toBeVisible();
    const top = (await rest.label.boundingBox())!;
    await carry({ x: top.x + top.width / 2, y: top.y + top.height / 2 });
    await context.close();
  });
}

// WebKit draws a canvas after the script is done with it, so every card at once was a 30 to 70 ms frame (2026-12-27)
test("in the Mac's engine a zoom paints one small card a frame, and each is sharp once it rests", async () => {
  test.setTimeout(120_000);
  const browser = await webkit.launch();
  const { context, page } = await person(browser, "Ada Far", "ada-far-zoom@normal.dev", "company", { deviceScaleFactor: 2 });
  await openKept(context, page, "product-bom", "Far zoom");
  await frame(page, "all");
  await expect(page.locator(".section-card .sheet:not([data-inked])")).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate(async () => {
    const { onCamera } = (await import(/* @vite-ignore */ "/src/state/camera.ts" as string)) as { onCamera(fn: () => void): void };
    const w = window as unknown as { __paints: Array<{ n: number; still: number }> };
    w.__paints = [];
    let n = 0;
    let still = 99;
    onCamera(() => (still = 0));
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...a) {
      if (this.canvas instanceof HTMLCanvasElement && this.canvas.classList.contains("ink")) n++;
      return clear.apply(this, a);
    };
    const each = () => {
      w.__paints.push({ n, still: still++ });
      n = 0;
      requestAnimationFrame(each);
    };
    requestAnimationFrame(each);
  });
  await page.mouse.move(720, 450);
  await page.keyboard.down("Control");
  for (let i = 0; i < 80; i++) {
    await page.mouse.wheel(0, i < 40 ? -6 : 6);
    await page.waitForTimeout(16);
  }
  await page.keyboard.up("Control");
  await settle(page, 1200);
  const moving = await page.evaluate(() => (window as unknown as { __paints: Array<{ n: number; still: number }> }).__paints.filter((f) => f.still < 3).map((f) => f.n));
  expect(moving.filter(Boolean).length, "cards are painted on the way").toBeGreaterThan(10);
  expect(Math.max(...moving), "cards painted in one frame").toBe(1);
  // at rest each has the screen's own pixels
  const off = await page.locator("canvas.ink[data-shown]").evaluateAll((all) => all.map((c) => (c as HTMLCanvasElement).width - c.getBoundingClientRect().width * devicePixelRatio));
  expect(off.length).toBeGreaterThan(5);
  for (const px of off) expect(Math.abs(px), "px off its own size").toBeLessThan(1.5);
  await context.close();
  await browser.close();
});
