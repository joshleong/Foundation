/**
 * A section's chrome, as Josh asked for it on 2026-12-09 (and later that day: "when you click the menu option the menu
 * pushes out from the back and makes the section slightly smaller to accommodate"): at rest its panel, with a name that
 * can be edited and, top right, its menu and Archive; the menu pressed, a grey head and foot out from behind it inside
 * its own rectangle, the primitives bar apart from the section's marks, Archive and Delete on the head, what runs in it
 * on the foot; archived and restored with every card; sections picked together with Shift and merged or split, one menu
 * for the bar and a paged one for the paper, an organized or a free-floating section, and a card unlocked to lie over
 * the others. Photographed by day and by night.
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { frame, person, sectionBox, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-09_section-chrome";
let page: Page;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  // a window large enough that every section is near: far out, a name row is its name alone (far-detail.css)
  ({ page } = await person(browser, "Ada Test", "ada-chrome@normal.dev", "company", { viewport: { width: 2560, height: 1600 } }));
  await frame(page, "all");
});

const card = (id: string) => page.locator(`.section-card[data-section-id="${id}"]`);
const state = <T>(fn: string) => page.evaluate(`(${fn})(window.__foundation.getState())`) as Promise<T>;
const sectionIds = () => state<string[]>("(s) => Object.keys(s.sections)");
const park = () => page.mouse.move(2, 400);
/** near enough for its menu, and in the window: far out, a name row is its name alone (far-detail.css) */
const near = async (id: string, p: Page = page) => {
  const at = () => p.locator(`.section-card[data-section-id="${id}"]`).locator("[data-sec-menu]").boundingBox();
  const { width, height } = p.viewportSize()!;
  const inside = (b: Awaited<ReturnType<typeof at>>) => !!b && b.x >= 0 && b.y >= 60 && b.x + b.width <= width && b.y + b.height <= height;
  if (inside(await at())) return;
  await frame(p, "section", id);
  // one taller than the window is centred in it: up to its head
  const menu = await at();
  if (menu && menu.y < 60) {
    await p.mouse.move(width / 2, height / 2);
    await p.mouse.wheel(0, menu.y - 160);
    await settle(p, 600);
  }
};
/** press a section's menu: its head and foot out (only the menu puts them out, since 2026-12-10) */
const openTools = async (id: string) => {
  await near(id);
  if ((await card(id).getAttribute("data-chrome")) !== "open") await card(id).locator("[data-sec-menu]").click();
  await expect(card(id)).toHaveAttribute("data-chrome", "open");
  // it comes out over --dur-lift (2026-12-27, Josh: "a little slower"), and is unclipped once it is out
  await expect(card(id).locator(".section-head")).toHaveCSS("clip-path", "none");
  await settle(page, 300);
};
/** split into two columns from the head (on a narrow section the shape tools fold under one button first) */
/** a press on a section's bar beside its name: on its place, or where that is left out (far out, or narrow), on the strip that stays clear above its buttons */
const pressBar = async (id: string, button: "left" | "right" = "left") => {
  const place = card(id).locator(":scope > .section-header .section-coords");
  if (await place.isVisible()) return place.click({ button });
  const b = (await card(id).locator(":scope > .section-header").boundingBox())!;
  await page.mouse.click(b.x + b.width * 0.6, b.y + 3, { button });
};
const pressBarShift = async (id: string) => {
  await page.keyboard.down("Shift");
  await pressBar(id);
  await page.keyboard.up("Shift");
};
const splitCols = async (id: string) => {
  const btn = card(id).locator('.section-head [aria-label="Split into two columns"]');
  if (!(await btn.isVisible())) await card(id).locator(".section-head .sec-layout-more").click();
  await btn.click();
};
/** how its cards lie: Grid or Free, on the face beside the menu, always there (2026-12-11) */
const layTool = async (id: string, which: "free" | "grid") => {
  await near(id);
  await card(id).locator(`.sec-face-tools [data-sec-lay="${which}"]`).click();
};
const closeTools = async (id: string) => {
  // a card in use in the top row lies over the name row (one carrier forward at a time): let it go first
  await page.mouse.move(2, 400);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await settle(page, 400);
  await near(id);
  if ((await card(id).getAttribute("data-chrome")) === "open") await card(id).locator("[data-sec-menu]").click();
  await expect(card(id)).toHaveAttribute("data-chrome", "rest");
};

test("a section at rest is its panel and its name; rolled over, its place, count and menu; no grey, no tools", async () => {
  const { id } = await sectionBox(page, "Design");
  await near(id);
  await park();
  await settle(page, 400);
  await expect(card(id)).toHaveAttribute("data-chrome", "rest");
  const at = await card(id).evaluate((el) => {
    const cs = (sel: string) => getComputedStyle(el.querySelector(sel)!);
    const r = (sel: string) => el.querySelector(sel)!.getBoundingClientRect();
    return {
      headVisible: cs(".section-head").visibility,
      headClip: cs(".section-head").clipPath,
      headInert: (el.querySelector(".section-head") as HTMLElement).inert,
      foot: el.querySelectorAll(".section-foot").length,
      run: [...el.querySelectorAll(".section-header [data-sec-run] button")].map((b) => b.getAttribute("data-tool") ?? "neuron"),
      nameRowPaper: cs(".section-header").backgroundColor,
      menu: r("[data-sec-menu]"),
      archive: el.querySelectorAll("[data-sec-archive-rest]").length,
      card: el.getBoundingClientRect(),
      expanded: el.querySelector("[data-sec-menu]")!.getAttribute("aria-expanded"),
    };
  });
  expect(at.headVisible).toBe("hidden");
  // away: clipped to nothing behind the panel's edge (above it, where it peeks from)
  expect(at.headClip).toMatch(/inset\(0px 0px 100%|inset\(100% 0px 0px/);
  expect(at.headInert).toBe(true);
  // 2026-12-28 (Josh: "bring up neuron view, or the option to load a full app or vm back to the top level again")
  expect(at.foot).toBe(0);
  expect(at.run).toEqual(["neuron", "app", "vm"]);
  expect(at.nameRowPaper).toBe("rgba(0, 0, 0, 0)");
  expect(at.expanded).toBe("false");
  // top right, at least 24 px to press (at the camera's scale)
  expect(at.menu.right).toBeGreaterThan(at.card.right - 80);
  // no Archive at rest (2026-12-10, Josh: "remove the archive button from the default top right of the section")
  expect(at.archive).toBe(0);
  // at rest only its name shows, and no line under it (2026-12-27, Josh: "don't really show anything but the title of the
  // section until rolling over the section", and the line "until you roll over that region")
  const header = card(id).locator(":scope > .section-header");
  const extras = [".section-coords", ".sec-face-tools"];
  await expect(header.locator(".section-name")).toHaveCSS("opacity", "1");
  for (const sel of extras) await expect(header.locator(sel)).toHaveCSS("opacity", "0");
  await expect(header).toHaveCSS("border-bottom-color", "rgba(0, 0, 0, 0)");
  // and the pointer resting on it puts no tools out (2026-12-10, Josh: "the section menu is triggering randomly")
  const b = (await card(id).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await settle(page, 700);
  await expect(card(id)).toHaveAttribute("data-chrome", "rest");
  for (const sel of extras) await expect(header.locator(sel)).toHaveCSS("opacity", "1");
  await expect(header).toHaveCSS("border-bottom-color", "rgba(0, 0, 0, 0)");
  await header.locator(".section-name").hover();
  await expect(header).not.toHaveCSS("border-bottom-color", "rgba(0, 0, 0, 0)");
  // the keyboard brings them too
  await park();
  await expect(header.locator(".sec-face-tools")).toHaveCSS("opacity", "0");
  await header.locator("[data-sec-menu]").focus();
  await expect(header.locator(".sec-face-tools")).toHaveCSS("opacity", "1");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await park();
  await page.screenshot({ path: `${SHOTS}/01_at-rest-night.png` });
});

test("the name row has a divider and lifts without outlining the selected section", async () => {
  const { id } = await sectionBox(page, "Design");
  const section = card(id);
  const header = section.locator(":scope > .section-header");
  const other = (await sectionIds()).find((key) => key !== id)!;
  await near(other);
  await card(other).locator(":scope > .section-header .section-coords").click();
  await near(id);
  await park();
  await expect(header).toHaveCSS("border-bottom-style", "solid");
  await expect(header).toHaveCSS("border-bottom-width", "1px");
  await expect(header).toHaveCSS("opacity", "0.9");
  const edge = await section.evaluate((el) => getComputedStyle(el).borderColor);
  await header.locator(".section-coords").click();
  await park();
  await expect(section).toHaveClass(/ctx-active/);
  await expect(header).toHaveCSS("opacity", "1");
  await expect(header).toHaveCSS("translate", "0px -2px");
  await expect(section).toHaveCSS("border-color", edge);
  await expect.poll(() => section.evaluate((el) => {
    const depth = getComputedStyle(el, "::after");
    return depth.opacity === "1" && depth.boxShadow !== "none" && depth.borderStyle === "none";
  })).toBe(true);
});

test("the menu pushes the head and foot out from behind the panel, inside its own rectangle; again, or Esc, puts them back", async () => {
  const { id } = await sectionBox(page, "Design");
  const before = (await card(id).boundingBox())!;
  const others = await state<Record<string, [number, number, number, number]>>("(s) => Object.fromEntries(Object.values(s.sections).map((x) => [x.id, [x.c0, x.r0, x.c1, x.r1]]))");
  await openTools(id);
  const at = await card(id).evaluate((el) => {
    const cs = (sel: string) => getComputedStyle(el.querySelector(sel)!);
    const r = (sel: string) => el.querySelector(sel)!.getBoundingClientRect();
    return {
      headClip: cs(".section-head").clipPath,
      headH: r(".section-head").height,
      nameTop: r(".section-header").top - el.getBoundingClientRect().top,
      add: el.querySelectorAll(".section-head .sec-add .sec-tool").length,
      marks: [...el.querySelectorAll(".section-head .sec-meta .section-rest > *")].map((m) => m.textContent?.trim()),
      ends: [...el.querySelectorAll(".section-head .sec-ends .sec-word")].map((m) => m.textContent?.trim()),
      inBar: [...el.querySelectorAll(".section-tools [data-tool]")].map((m) => m.getAttribute("data-tool")),
      press: r(".section-head .sec-tool").height,
      words: cs(".section-head .sec-word").fontSize,
      expanded: el.querySelector("[data-sec-menu]")!.getAttribute("aria-expanded"),
    };
  });
  expect(at.headClip).toBe("none");
  expect(at.expanded).toBe("true");
  // the head is a ribbon of two rows (100 px at the camera's scale, its tools 32; 2026-12-27, Josh: "give it a little more
  // room, perhaps two rows"), and the face's edge moved in by it
  expect(at.headH / at.press).toBeCloseTo(100 / 32, 1);
  expect(at.nameTop).toBeGreaterThan(at.headH * 0.8);
  expect(at.add).toBeGreaterThan(2);
  // its council and what flows in and out lead it, each a tile that says how much there is
  expect(at.marks).toEqual([expect.stringMatching(/^Council/), expect.stringMatching(/^In · out/)]);
  expect(at.ends).toEqual(["Archive", "Delete"]);
  expect(at.inBar).not.toContain("vm");
  expect(at.words).toBe("14px");
  // the section's rectangle and every neighbour's place are as they were
  const after = (await card(id).boundingBox())!;
  expect(Math.abs(after.height - before.height)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  expect(await state("(s) => Object.fromEntries(Object.values(s.sections).map((x) => [x.id, [x.c0, x.r0, x.c1, x.r1]]))")).toEqual(others);
  await park();
  await page.screenshot({ path: `${SHOTS}/02_tools-out-night.png` });
  // one at a time: another section's menu puts this one back
  const otherId = (await sectionIds()).find((x) => x !== id)!;
  await near(otherId);
  await card(otherId).locator("[data-sec-menu]").click();
  await expect(card(id)).toHaveAttribute("data-chrome", "rest");
  await expect(card(otherId)).toHaveAttribute("data-chrome", "open");
  await closeTools(otherId);
  // Esc with the keyboard in it
  await openTools(id);
  await card(id).locator(".section-head [data-sec-archive]").focus();
  await page.keyboard.press("Escape");
  await expect(card(id)).toHaveAttribute("data-chrome", "rest");
  await expect(card(id).locator("[data-sec-menu]")).toBeFocused();
});

test("its menu pushes its head in, inside the panel, and what's on it zooms out a little; leaving with the pointer keeps it, the menu puts it away", async () => {
  await park();
  await settle(page, 500);
  const { id } = await sectionBox(page, "Design");
  await expect(card(id)).toHaveAttribute("data-chrome", "rest");
  await openTools(id);
  const at = await card(id).evaluate((el) => {
    const r = (sel: string) => el.querySelector(sel)!.getBoundingClientRect();
    return { card: el.getBoundingClientRect().toJSON(), head: r(".section-head").toJSON(), scale: Number(getComputedStyle(el.querySelector(".section-body")!).scale) };
  });
  // 2026-12-10 (Josh: "should still be part of the larger section card … push back into the section"): nothing past
  // the panel's edges, and the paper zoomed out a little to the room left
  expect(at.head.top).toBeGreaterThanOrEqual(at.card.top - 2);
  expect(at.scale).toBeLessThan(1);
  expect(at.scale).toBeGreaterThanOrEqual(0.98); // a little: never further than 98% (2026-12-10)
  await page.screenshot({ path: `${SHOTS}/02b_head-pushed-in-night.png` });
  await park();
  await settle(page, 700);
  await expect(card(id)).toHaveAttribute("data-chrome", "open");
  await closeTools(id);
});

test("the name is edited in place: a click opens it, Enter keeps, Esc drops", async () => {
  const { id } = await sectionBox(page, "Design");
  await card(id).locator(".section-name").click();
  const field = card(id).locator(".section-name-input");
  await expect(field).toBeFocused();
  await field.fill("Design studio");
  await page.screenshot({ path: `${SHOTS}/03_renaming-night.png` });
  await field.press("Enter");
  await expect(card(id).locator(".section-name")).toHaveText("Design studio");
  await card(id).locator(".section-name").click();
  await card(id).locator(".section-name-input").fill("thrown away");
  await card(id).locator(".section-name-input").press("Escape");
  await expect(card(id).locator(".section-name")).toHaveText("Design studio");
  expect(await state<string>(`(s) => s.sections[${JSON.stringify(id)}].name`)).toBe("Design studio");
  // a drag by the name still moves nothing when it is only a press
  await card(id).locator(".section-name").click();
  await card(id).locator(".section-name-input").fill("Design");
  await card(id).locator(".section-name-input").blur();
  await expect(card(id).locator(".section-name")).toHaveText("Design");
});

test("its neuron view, an app and a VM are one press each on its face; the VM's menu starts nothing by itself", async () => {
  await park();
  const box = await sectionBox(page, "Design");
  // close enough to read: zoomed far out a header is its name alone (far-detail.css)
  await page.evaluate((id) => (window as unknown as { __foundation: { setState(x: object): void } }).__foundation.setState({ snapRequest: { kind: "section", id, nonce: Math.random() } }), box.id);
  await settle(page, 1300);
  const run = card(box.id).locator(".section-header [data-sec-run]");
  await expect(card(box.id)).toHaveAttribute("data-chrome", "rest");
  await run.locator('[data-tool="vm"]').click();
  await expect(page.locator(".vm-menu .vm-choice[data-vm]")).toHaveCount(4);
  expect(await state<number>("(s) => Object.values(s.panels).filter((p) => p.panel === 'machine').length")).toBe(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".vm-menu")).toHaveCount(0);
  await expect(run.locator('[data-tool="vm"]')).toBeFocused();
  await run.locator('[data-tool="app"]').click();
  await expect(page.locator(".cmd")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".cmd")).toHaveCount(0);
  await frame(page, "all");
  await settle(page, 1000);
});

test("Archive takes a section off the grid with every card kept; the grid's ⓘ lists it and Restore brings it back", async () => {
  // a section of its own to archive, with a note in it
  const design = await sectionBox(page, "Design");
  const before = await sectionIds();
  await openTools(design.id);
  await splitCols(design.id);
  await settle(page, 1200);
  await frame(page, "all");
  const spare = (await sectionIds()).find((x) => !before.includes(x))!;
  await page.evaluate(`window.__foundation.setState({ activeSectionId: ${JSON.stringify(spare)} })`);
  const cards = () => state<number>("(s) => [s.notes, s.tables, s.maps, s.media, s.panels].reduce((n, r) => n + Object.keys(r).length, 0)");
  const had = await cards();
  // Archive on the head, beside Delete
  await closeTools(design.id);
  await openTools(spare);
  await card(spare).locator(".section-head .sec-ends").getByRole("button", { name: /^Archive/ }).click();
  await expect(card(spare)).toHaveCount(0);
  expect(await state<boolean>(`(s) => !!s.archivedSections[${JSON.stringify(spare)}] && !s.sections[${JSON.stringify(spare)}]`)).toBe(true);
  expect(await cards()).toBe(had);
  // the grid's ⓘ (Ctrl+I): Archived sections, each with its cards' count and Restore
  await park();
  await page.keyboard.press("Control+i");
  const row = page.locator(`.space-info [data-archived-section="${spare}"]`);
  await expect(row).toBeVisible({ timeout: 4000 });
  await settle(page, 500);
  await page.screenshot({ path: `${SHOTS}/06_archived-in-info-night.png` });
  await row.locator("[data-restore-section]").click();
  await page.keyboard.press("Control+i");
  await expect.poll(() => state<boolean>(`(s) => !!s.sections[${JSON.stringify(spare)}]`)).toBe(true);
  await expect(card(spare)).toHaveCount(1);
  expect(await cards()).toBe(had);
  await settle(page, 900);
  await frame(page, "all");
  // Delete on the head asks first
  await openTools(spare);
  await card(spare).locator("[data-sec-delete]").click();
  await expect(card(spare).locator(".confirm-pop")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/07_delete-asks-night.png` });
  await card(spare).locator(".confirm-pop .confirm-btn.danger").click();
  await expect(card(spare)).toHaveCount(0);
  await frame(page, "all");
});

let fresh = "";
test("over the bar the menu is the section's own; over the paper it is pages of what goes there", async () => {
  const design = await sectionBox(page, "Design");
  const before = await sectionIds();
  await openTools(design.id);
  await splitCols(design.id);
  await settle(page, 1200);
  await frame(page, "all");
  fresh = (await sectionIds()).find((x) => !before.includes(x))!;
  expect(fresh).toBeTruthy();
  await closeTools(design.id);

  // the bar, by its name: a section this narrow leaves its place out
  await near(fresh);
  await card(fresh).locator(".section-name").click({ button: "right" });
  const menu = page.locator(".context-menu");
  await expect(menu.getByRole("button", { name: /Rename/ })).toBeVisible();
  // its mode, the same three as on its face (2026-12-14: Grid, Flow, Free; they were Organized grid and Free-floating)
  await expect(menu.getByRole("button", { name: /Flow$/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Free$/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Neuron view/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Archive/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Delete…/ })).toBeVisible();
  await expect(menu.locator(".menu-pages")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/08_bar-menu-night.png` });
  await page.keyboard.press("Escape");

  // the paper of a blank section
  const b = (await card(fresh).boundingBox())!;
  await expect(menu).toHaveCount(0);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7, { button: "right" });
  await settle(page, 500);
  const pages = menu.locator(".menu-pages");
  await expect(pages).toBeVisible();
  const n = Number(await pages.getAttribute("data-menu-pages"));
  expect(n).toBeGreaterThan(2);
  await expect(menu.locator(".menu-dot")).toHaveCount(n);
  expect(await menu.locator(".menu-page .menu-item").count()).toBeLessThanOrEqual(14);
  await expect(menu.locator(".menu-page-head .menu-heading")).toContainText("Add");
  const tall = (await menu.boundingBox())!.height;
  expect(tall).toBeLessThan(430);
  await page.screenshot({ path: `${SHOTS}/09_paper-menu-page-1-night.png` });
  // the dots, the wheel and the keys turn the page; the box keeps its height
  await menu.locator('[data-menu-dot="1"]').click();
  await expect(pages).toHaveAttribute("data-menu-page", "1");
  await expect(menu.locator(".menu-page-head .menu-heading")).toContainText("Live");
  await settle(page, 300);
  expect(Math.abs((await menu.boundingBox())!.height - tall)).toBeLessThan(2);
  await page.screenshot({ path: `${SHOTS}/10_paper-menu-page-2-night.png` });
  await pages.hover();
  await page.mouse.wheel(0, 120);
  await expect(pages).toHaveAttribute("data-menu-page", "2");
  await expect(menu).toBeVisible();
  await menu.locator(".menu-page .menu-item").first().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(pages).toHaveAttribute("data-menu-page", "1");
  // [ and ] turn it too, and the arrows sit at the bottom right, beside the index
  await page.keyboard.press("]");
  await expect(pages).toHaveAttribute("data-menu-page", "2");
  await page.keyboard.press("[");
  await expect(pages).toHaveAttribute("data-menu-page", "1");
  const foot = (await menu.locator(".menu-page-foot").boundingBox())!;
  const next = (await menu.getByRole("button", { name: "The next page" }).boundingBox())!;
  expect(next.x + next.width).toBeGreaterThan(foot.x + foot.width - 12);
  expect(next.y).toBeGreaterThan((await menu.locator(".menu-page").boundingBox())!.y);
  // the section's own actions are no longer a row along its bottom
  await expect(menu.locator(".menu-iconrow")).toHaveCount(0);
  // the keys walk it: Home is the council, down goes into the page, Enter does the row (a note is made there)
  await menu.locator('[data-menu-dot="0"]').click();
  await page.keyboard.press("Home");
  await expect(menu.locator("button:focus")).toContainText("Ping");
  await page.keyboard.press("ArrowDown");
  await expect(menu.locator("button:focus")).toContainText("Note");
  const notes = () => state<number>("(s) => Object.keys(s.notes).length");
  const n0 = await notes();
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(0);
  await expect.poll(notes).toBe(n0 + 1);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});

test("sections picked with Shift are merged from the bar or the right-click, cards and all; ones that make no rectangle say why", async () => {
  // (the note the menu's Enter made was framed: back out to the whole grid)
  await frame(page, "all");
  const design = await sectionBox(page, "Design");
  const cards = () => state<number>("(s) => [s.notes, s.tables, s.maps, s.media, s.panels].reduce((n, r) => n + Object.keys(r).length, 0)");
  const had = await cards();
  const count = (await sectionIds()).length;
  await pressBar(design.id);
  await pressBarShift(fresh);
  await expect(page.locator(".section-card.is-picked")).toHaveCount(2);
  const bar = page.locator("[data-picked-bar]");
  await expect(bar).toHaveAttribute("data-picked-bar", "2");
  await expect(bar.locator("[data-picked-merge]")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/11_two-picked-night.png` });
  // the right-click on one of them is theirs
  await pressBar(fresh, "right");
  await expect(page.locator(".context-menu").getByRole("button", { name: /Merge 2/ })).toBeVisible();
  await expect(page.locator(".context-menu").getByRole("button", { name: /Split rows/ })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/12_picked-menu-night.png` });
  await page.keyboard.press("Escape");
  await expect(page.locator(".section-card.is-picked")).toHaveCount(2);
  await bar.locator("[data-picked-merge]").click();
  await settle(page, 900);
  expect((await sectionIds()).length).toBe(count - 1);
  expect(await cards()).toBe(had);
  await expect(bar).toHaveCount(0);
  await expect(page.locator(".section-card.is-picked")).toHaveCount(0);

  // two that touch only at a corner, or not at all: no merge, and why
  const far = await state<[string, string] | null>(`(s) => {
    const all = Object.values(s.sections);
    for (const a of all) for (const b of all) {
      if (a.id >= b.id) continue;
      const box = { c0: Math.min(a.c0, b.c0), r0: Math.min(a.r0, b.r0), c1: Math.max(a.c1, b.c1), r1: Math.max(a.r1, b.r1) };
      const area = (x) => (x.c1 - x.c0 + 1) * (x.r1 - x.r0 + 1);
      if (area(a) + area(b) !== area(box)) return [a.id, b.id];
    }
    return null;
  }`);
  if (far) {
    await pressBar(far[0]);
    await pressBarShift(far[1]);
    await expect(page.locator("[data-picked-why]")).toContainText("rectangle");
    await page.screenshot({ path: `${SHOTS}/13_no-rectangle-night.png` });
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-picked-bar]")).toHaveCount(0);
  }
});

test("a section is a grid or free, switched on its face; the grid shows its cells and the next card's place; a card is unlocked from its menu", async () => {
  const design = await sectionBox(page, "Design");
  const floats = () => state<boolean[]>(`(s) => Object.values(s.notes).filter((n) => n.sectionId === ${JSON.stringify(design.id)} && !n.about).map((n) => !!n.float)`);
  expect((await floats()).length).toBeGreaterThan(0);
  // at rest, without opening the tools: the switch is on the face, Grid pressed, and the grid draws its lattice
  await expect(card(design.id)).toHaveAttribute("data-chrome", "rest");
  await expect(card(design.id).locator('.sec-face-tools [data-sec-lay="grid"]')).toHaveAttribute("aria-checked", "true");
  // its cells (2026-12-13: a lattice of cells, section-layout.spec.ts), and where a new note goes
  const lattice = card(design.id).locator(".flow-lattice");
  await expect(lattice).toHaveCount(1);
  expect(Number(await lattice.getAttribute("data-flow-cols"))).toBeGreaterThan(0);
  await expect(lattice.locator("[data-flow-next]")).toHaveCount(1);
  await layTool(design.id, "free");
  await expect(card(design.id)).toHaveClass(/is-free/);
  expect((await floats()).every(Boolean)).toBeTruthy();
  await expect(card(design.id).locator('.sec-face-tools [data-sec-lay="free"]')).toHaveAttribute("aria-checked", "true");
  await expect(lattice).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/14_free-floating-night.png` });
  await layTool(design.id, "grid");
  expect((await floats()).some(Boolean)).toBeFalsy();
  await expect(lattice).toHaveCount(1);
  // the pointer leaves the switch and nothing keeps the focus, as after the tools are put away
  await page.mouse.move(2, 400);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await settle(page, 400);

  // one card unlocked: it floats over the others, which close up under it
  const noteId = await state<string>(`(s) => Object.values(s.notes).find((n) => n.sectionId === ${JSON.stringify(design.id)} && !n.about).id`);
  const anchor = page.locator(`.obj-slot[data-obj-id="${noteId}"] .frame-anchor`);
  // a note's bar comes with its selection, not the pointer (2026-12-09, App.css "A note's chrome comes with its
  // selection"): a press on the note picks it, and its bar is out
  const pickNote = async () => {
    await anchor.locator(".frame-card").first().click({ position: { x: 24, y: 24 } });
    await expect(anchor.locator(".frame-header")).toBeVisible();
    await settle(page, 500);
  };
  await pickNote();
  await anchor.locator(".frame-header .grip").click({ button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /Free float/ }).click();
  await expect(page.locator(".context-menu")).toHaveCount(0);
  expect(await state<{ float: boolean; free?: boolean }>(`(s) => ({ float: s.notes[${JSON.stringify(noteId)}].float, free: s.notes[${JSON.stringify(noteId)}].free })`)).toEqual({ float: true, free: true });
  await pickNote();
  await anchor.locator(".frame-header .grip").click({ button: "right" });
  await expect(page.locator(".context-menu").getByRole("button", { name: /^Grid/ })).toBeVisible();
  // it lies over the card the flow closed up under it
  expect(await page.locator(`.obj-slot[data-obj-id="${noteId}"]`).getAttribute("data-free")).toBe("");
  await page.screenshot({ path: `${SHOTS}/15_card-menu-lock-night.png` });
  await page.keyboard.press("Escape");
});

test("by day", async ({ browser }) => {
  const day = await person(browser, "Ada Test", "ada-chrome@normal.dev", "company", { colorScheme: "light", viewport: { width: 2560, height: 1600 } });
  await frame(day.page, "all");
  await day.page.mouse.move(2, 400);
  await settle(day.page, 600);
  await day.page.screenshot({ path: `${SHOTS}/01_at-rest-day.png` });
  const box = await sectionBox(day.page, "Design");
  const dayCard = day.page.locator(`.section-card[data-section-id="${box.id}"]`);
  await near(box.id, day.page);
  await dayCard.locator("[data-sec-menu]").click();
  await expect(dayCard).toHaveAttribute("data-chrome", "open");
  await day.page.mouse.move(2, 400);
  await settle(day.page, 600);
  await day.page.screenshot({ path: `${SHOTS}/02_tools-out-day.png` });
  await dayCard.locator("[data-sec-menu]").click();
  await dayCard.locator(".section-coords").click({ button: "right" });
  await settle(day.page, 400);
  await day.page.screenshot({ path: `${SHOTS}/08_bar-menu-day.png` });
  await day.page.keyboard.press("Escape");
  // close up, at the size it is worked at: at rest, then with its menu pressed
  for (const [p, name] of [[day.page, "day"], [page, "night"]] as const) {
    await frame(p, "section", box.id);
    await near(box.id, p);
    await p.mouse.move(2, 400);
    await settle(p, 700);
    await p.screenshot({ path: `${SHOTS}/16_close-up-at-rest-${name}.png` });
    const c = p.locator(`.section-card[data-section-id="${box.id}"]`);
    await c.locator("[data-sec-menu]").click();
    await p.mouse.move(2, 400);
    await settle(p, 700);
    await p.screenshot({ path: `${SHOTS}/17_close-up-tools-out-${name}.png` });
    await c.locator("[data-sec-menu]").click();
  }
  await day.context.close();
});
