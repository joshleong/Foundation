/**
 * All Grids, arranged by hand and sorted (2026-12-15, Josh: "I also don't see the left panel all grids section as
 * movable or re-arrangle or re-sortable by different types"): a grid, a kind group and a section under a grid are
 * dragged by their grip to a new place (a line says where), the menu sorts by name or last change and in kind groups
 * or one list, a drag while sorted makes what showed your order, and all of it is kept on the server (no board written).
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-15_menu-arrange";

/** the names of this check's own rows in the side menu, top to bottom */
const names = (page: Page, tag: string) =>
  page.locator(".side-pane [data-grid-row]").evaluateAll((els, t) => els.filter((e) => e.getAttribute("data-space-kind") === "grid").map((e) => e.getAttribute("data-space-name") ?? "").filter((n) => n.endsWith(t)), tag);

/** hold `from` and bring it to `y` (a fraction of the height) of `to`, and let go (a shot of it held first) */
async function dragOnto(page: Page, from: string, to: string, f: number, shot?: string) {
  if (shot) await held(page, from, to, f, shot);
  const a = (await page.locator(from).first().boundingBox())!;
  const b = (await page.locator(to).first().boundingBox())!;
  await page.mouse.move(a.x + 60, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 64, a.y + a.height / 2 + 4, { steps: 3 });
  await page.mouse.move(b.x + 60, b.y + b.height * f, { steps: 8 });
  await settle(page, 250);
  await page.mouse.up();
  await settle(page, 500);
}

/** the line where it would land, drawn while held: Playwright's mouse drag only says dragover at the drop, so the
    shot holds it with the browser's own drag events, then lets go without dropping */
async function held(page: Page, from: string, to: string, f: number, shot: string) {
  const line = await page.evaluate(
    async ([from, to, f]) => {
      const a = document.querySelector(from)!;
      const b = document.querySelector(to)!;
      const dt = new DataTransfer();
      a.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
      await new Promise((r) => setTimeout(r, 80));
      const r = b.getBoundingClientRect();
      b.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 60, clientY: r.top + r.height * f }));
      await new Promise((r) => setTimeout(r, 300));
      return b.className;
    },
    [from, to, f] as const,
  );
  expect(line).toMatch(/is-(before|after)/);
  await page.screenshot({ path: shot, clip: { x: 0, y: 0, width: 360, height: 700 } });
  await page.evaluate((from) => document.querySelector(from)!.dispatchEvent(new DragEvent("dragend", { bubbles: true })), from);
}

for (const scheme of ["dark", "light"] as const) {
  test(`All Grids moves by hand and sorts, ${scheme}`, async ({ browser }) => {
    test.setTimeout(180_000);
    mkdirSync(SHOTS, { recursive: true });
    const p = await person(browser, "Ada Test", `ada-arrange-${scheme}@normal.dev`, "company", { colorScheme: scheme, deviceScaleFactor: 2, viewport: { width: 1440, height: 1600 } });
    const page = p.page;
    // (tall: the mouse can only hold a row that is in the window, and other specs leave their grids in the list)
    const tag = ` ${Date.now().toString(36)}`;
    const made: Record<string, string> = {};
    for (const [name, kind] of [["Alpha", "grid"], ["Bravo", "grid"], ["Charlie", "grid"], ["Deck", "deck"]] as const) {
      const r = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name: name + tag, kind } });
      made[name] = ((await r.json()) as { id: string }).id;
    }
    for (const s of ["Design", "Apps", "Daily digest"]) await p.context.request.post(`${CLIENT}/api/boards/${made.Bravo}/tools/add_note`, { data: { section: s, title: `${s} brief`, markdown: "words" } });
    // Charlie changed last: it is first by last change
    await p.context.request.post(`${CLIENT}/api/boards/${made.Charlie}/tools/add_note`, { data: { title: "Latest", markdown: "now" } });
    await page.goto(`/?board=${made.Bravo}`);
    await page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
    if (!(await page.locator(".side-pane [data-grid-row]").count())) await page.getByRole("button", { name: "Open side menu" }).click();
    const row = (n: string) => `.side-pane [data-grid-row="${made[n]}"]`;
    await expect(page.locator(row("Alpha"))).toBeVisible({ timeout: 10_000 });
    expect(await names(page, tag)).toEqual(["Alpha", "Bravo", "Charlie"].map((n) => n + tag));

    // The current grid keeps its solid fill and matching controls when the pointer crosses the row.
    const current = page.locator(row("Bravo"));
    await expect(current).toHaveClass(/is-current/);
    const label = current.locator(".pane-label");
    const ink = await label.evaluate((el) => getComputedStyle(el).color);
    const fill = await current.locator(".space-open").evaluate((el) => getComputedStyle(el).backgroundColor);
    for (const target of [null, label, current.locator(".grid-reveal"), current.locator(".space-move")]) {
      if (target) await target.hover();
      await expect(current.locator(".space-open")).toHaveCSS("background-color", fill);
      for (const part of [".pane-label", ".grid-reveal", ".pane-glyph", ".pane-when", ".space-move"]) {
        await expect(current.locator(part)).toHaveCSS("color", ink);
      }
    }

    // a row moves by itself: no grip is drawn (2026-12-21), its tip says it moves
    await page.locator(row("Alpha")).hover();
    const tip = page.locator('.f-tip.is-on[role="tooltip"]');
    await expect(tip).toContainText("Alpha" + tag);
    await expect(tip).toHaveCSS("opacity", "1");
    expect(await tip.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(page.locator(".side-pane .menu-grip")).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/01_row-and-sort-line-${scheme}.png`, clip: { x: 0, y: 0, width: 360, height: 700 } });

    // a grid by its top edge: a line where it lands, then it stands there, kept on the server
    await dragOnto(page, row("Charlie"), row("Alpha"), 0.1, `${SHOTS}/02_held-line-above-alpha-${scheme}.png`);
    await expect.poll(() => names(page, tag)).toEqual(["Charlie", "Alpha", "Bravo"].map((n) => n + tag));
    await expect
      .poll(async () => {
        const order = ((await (await p.context.request.get(`${CLIENT}/api/prefs`)).json()) as { maps: Record<string, Record<string, string[]>> }).maps["menu.grid-order"][""] ?? [];
        return order.indexOf(made.Charlie) < order.indexOf(made.Alpha) && order.includes(made.Charlie);
      })
      .toBe(true);

    // a kind group by its name: Presentations above Grids
    const head = (k: string) => `.side-pane [data-grid-kind="${k}"] > .grid-kind-head`;
    await dragOnto(page, head("deck"), head("grid"), 0.15);
    await expect.poll(() => page.locator(".side-pane [data-grid-kind]").evaluateAll((els) => els.map((e) => e.getAttribute("data-grid-kind")))).toEqual(expect.arrayContaining(["deck", "grid"]));
    const kinds = await page.locator(".side-pane [data-grid-kind]").evaluateAll((els) => els.map((e) => e.getAttribute("data-grid-kind")));
    expect(kinds.indexOf("deck")).toBeLessThan(kinds.indexOf("grid"));

    // a section under the open grid: Design above Apps
    const sec = (s: string) => `.side-pane [data-grid-contents="${made.Bravo}"] [data-menu-section="${s}"]`;
    await current.locator(".grid-reveal").click();
    await expect(page.locator(sec("Design"))).toBeVisible();
    await dragOnto(page, `${sec("Design")} .grid-note-where-btn`, sec("Apps"), 0.1, `${SHOTS}/03_section-held-${scheme}.png`);
    await expect.poll(() => page.locator(`.side-pane [data-grid-contents="${made.Bravo}"] [data-menu-section]`).evaluateAll((els) => els.map((e) => e.getAttribute("data-menu-section")))).toEqual(["Design", "Apps", "Daily digest"]);

    // sorted by name, then by last change, then one list; your order is still there underneath
    const pick = async (label: RegExp) => {
      await page.locator(".side-pane .grid-sort").click();
      await page.locator(".context-menu").getByRole("button", { name: label }).click();
      await settle(page, 400);
    };
    await pick(/^.{0,3}Name/);
    await expect.poll(() => names(page, tag)).toEqual(["Alpha", "Bravo", "Charlie"].map((n) => n + tag));
    await pick(/Recently changed/);
    expect((await names(page, tag))[0]).toBe("Charlie" + tag);
    await pick(/One list/);
    await expect(page.locator(".side-pane [data-grid-kind]")).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/04_sorted-one-list-${scheme}.png`, clip: { x: 0, y: 0, width: 360, height: 700 } });
    await pick(/Your order/);
    await pick(/By kind/);
    await expect.poll(() => names(page, tag)).toEqual(["Charlie", "Alpha", "Bravo"].map((n) => n + tag));

    // The rows spring to their sorted places. Get stable drag coordinates before aiming at the top edge.
    await pick(/^.{0,3}Name/);
    for (const n of ["Charlie", "Alpha"]) await page.locator(row(n)).hover({ trial: true });
    await dragOnto(page, row("Charlie"), row("Alpha"), 0.1);
    await expect(page.locator(".side-pane .grid-sort")).toHaveAttribute("data-grid-sort", "manual");
    await expect.poll(() => names(page, tag)).toEqual(["Charlie", "Alpha", "Bravo"].map((n) => n + tag));

    // all of it comes back from the server on a device that never saw it
    // (the personal disclosure gets opened again below)
    await page.evaluate(() => ["foundation-grid-order", "foundation-grid-sort", "foundation-grid-kinds-folded"].forEach((k) => localStorage.removeItem(k)));
    await page.reload();
    // the check's own clean floor shuts the menu on every load
    await page.getByRole("button", { name: "Open side menu" }).click();
    await expect(page.locator(row("Alpha"))).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => names(page, tag)).toEqual(["Charlie", "Alpha", "Bravo"].map((n) => n + tag));
    await current.locator(".grid-reveal").click();
    await expect.poll(() => page.locator(`.side-pane [data-grid-contents="${made.Bravo}"] [data-menu-section]`).evaluateAll((els) => els.map((e) => e.getAttribute("data-menu-section")))).toEqual(["Design", "Apps", "Daily digest"]);
    await p.context.close();
  });
}
