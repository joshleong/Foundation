/**
 * A section's chrome, as Josh asked for it on 2026-12-09: its head always out with a name that can be edited, the
 * primitives bar apart from the section's marks, what runs in it on a foot bar, sections picked together with Shift
 * and merged or split, one menu for the bar and a paged one for the paper, an organized or a free-floating section,
 * and a card unlocked to lie over the others. Photographed by day and by night.
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { frame, person, sectionBox, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-09_section-chrome";
let page: Page;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  ({ page } = await person(browser, "Ada Test", "ada-chrome@normal.dev"));
  await frame(page, "all");
});

const card = (id: string) => page.locator(`.section-card[data-section-id="${id}"]`);
const state = <T>(fn: string) => page.evaluate(`(${fn})(window.__foundation.getState())`) as Promise<T>;
const sectionIds = () => state<string[]>("(s) => Object.keys(s.sections)");
const park = () => page.mouse.move(2, 400);

test("a section's head is out at rest: its tools stand on the carrier, nothing slides in", async () => {
  await park();
  await settle(page, 400);
  const { id } = await sectionBox(page, "Design");
  const at = await card(id).evaluate((el) => {
    const cs = (sel: string) => getComputedStyle(el.querySelector(sel)!);
    const head = getComputedStyle(el.querySelector(".section-header")!, "::before");
    return {
      tools: Number(cs(".section-tools").opacity),
      toolsMove: cs(".section-tools").translate,
      toolsBorder: cs(".section-tools").borderTopWidth,
      layout: Number(cs(".sec-layout").opacity),
      layoutPaper: cs(".sec-layout").backgroundColor,
      headClip: head.clipPath,
      headPaper: head.backgroundColor,
      add: el.querySelectorAll(".sec-add .sec-tool").length,
      marks: [...el.querySelectorAll(".sec-meta .section-rest > *")].map((m) => m.textContent?.trim()),
      footTools: [...el.querySelectorAll(".section-foot .sec-foot-tool")].map((m) => m.getAttribute("data-tool")),
      inBar: [...el.querySelectorAll(".section-tools [data-tool]")].map((m) => m.getAttribute("data-tool")),
    };
  });
  expect(at.tools).toBeGreaterThan(0.5);
  expect(at.layout).toBeGreaterThan(0.5);
  expect(at.toolsMove === "none" || at.toolsMove === "0px").toBeTruthy();
  expect(at.toolsBorder).toBe("0px");
  // straight on the grey: no paper of their own
  expect(at.layoutPaper).toBe("rgba(0, 0, 0, 0)");
  expect(at.headClip).toBe("none");
  expect(at.headPaper).not.toBe("rgba(0, 0, 0, 0)");
  expect(at.add).toBeGreaterThan(2);
  // the marks are apart from the primitives bar, and what runs in the section is on its foot
  expect(at.marks).toEqual(expect.arrayContaining(["In · out"]));
  expect(at.footTools).toEqual(expect.arrayContaining(["vm", "app"]));
  expect(at.inBar).not.toContain("vm");
  await page.screenshot({ path: `${SHOTS}/01_head-at-rest-night.png` });
});

test("the name is edited in place: a click opens it, Enter keeps, Esc drops", async () => {
  const { id } = await sectionBox(page, "Design");
  await card(id).locator(".section-name").click();
  const field = card(id).locator(".section-name-input");
  await expect(field).toBeFocused();
  await field.fill("Design studio");
  await page.screenshot({ path: `${SHOTS}/02_renaming-night.png` });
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

test("the foot bar slides up under the pointer, with a VM and an app", async () => {
  const box = await sectionBox(page, "Design");
  const foot = card(box.id).locator(".section-foot");
  await park();
  await settle(page, 500);
  expect(await foot.evaluate((el) => getComputedStyle(el).clipPath)).toMatch(/inset\(100%/);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 60);
  await expect.poll(() => foot.evaluate((el) => getComputedStyle(el).clipPath)).toBe("inset(0px)");
  await page.screenshot({ path: `${SHOTS}/03_foot-bar-night.png` });
  await foot.locator('[data-tool="vm"]').click();
  await expect(page.locator(".vm-menu .vm-choice")).toHaveCount(4);
  await page.screenshot({ path: `${SHOTS}/04_foot-vm-menu-night.png` });
  await page.keyboard.press("Escape");
  await expect(page.locator(".vm-menu")).toHaveCount(0);
});

let fresh = "";
test("over the bar the menu is the section's own; over the paper it is pages of what goes there", async () => {
  const design = await sectionBox(page, "Design");
  const before = await sectionIds();
  await card(design.id).locator('[aria-label="Split into two columns"]').click();
  await settle(page, 1200);
  await frame(page, "all");
  fresh = (await sectionIds()).find((x) => !before.includes(x))!;
  expect(fresh).toBeTruthy();

  // the bar
  await card(fresh).locator(".section-coords").click({ button: "right" });
  const menu = page.locator(".context-menu");
  await expect(menu.getByRole("button", { name: /Rename/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Free-floating" })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Neuron view/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Remove section/ })).toBeVisible();
  await expect(menu.locator(".menu-pages")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/05_bar-menu-night.png` });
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
  expect(await menu.locator(".menu-page .menu-item").count()).toBeLessThanOrEqual(7);
  await expect(menu.locator(".menu-page-head .menu-heading")).toContainText("Add");
  const tall = (await menu.boundingBox())!.height;
  expect(tall).toBeLessThan(430);
  await page.screenshot({ path: `${SHOTS}/06_paper-menu-page-1-night.png` });
  // the dots, the wheel and the keys turn the page; the box keeps its height
  await menu.locator('[data-menu-dot="1"]').click();
  await expect(pages).toHaveAttribute("data-menu-page", "1");
  await expect(menu.locator(".menu-page-head .menu-heading")).toContainText("Live");
  await settle(page, 300);
  expect(Math.abs((await menu.boundingBox())!.height - tall)).toBeLessThan(2);
  await page.screenshot({ path: `${SHOTS}/07_paper-menu-page-2-night.png` });
  await pages.hover();
  await page.mouse.wheel(0, 120);
  await expect(pages).toHaveAttribute("data-menu-page", "2");
  await expect(menu).toBeVisible();
  await menu.locator(".menu-page .menu-item").first().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(pages).toHaveAttribute("data-menu-page", "1");
  // the section's own actions are no longer a row along its bottom
  await expect(menu.locator(".menu-iconrow")).toHaveCount(0);
  // the keys walk it: Home is the council, down goes into the page, Enter does the row (a note is made there)
  await menu.locator('[data-menu-dot="0"]').click();
  await page.keyboard.press("Home");
  await expect(menu.locator("button:focus")).toContainText("Council");
  await page.keyboard.press("ArrowDown");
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
  await card(design.id).locator(".section-coords").click();
  await card(fresh).locator(".section-coords").click({ modifiers: ["Shift"] });
  await expect(page.locator(".section-card.is-picked")).toHaveCount(2);
  const bar = page.locator("[data-picked-bar]");
  await expect(bar).toHaveAttribute("data-picked-bar", "2");
  await expect(bar.locator("[data-picked-merge]")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/08_two-picked-night.png` });
  // the right-click on one of them is theirs
  await card(fresh).locator(".section-coords").click({ button: "right" });
  await expect(page.locator(".context-menu").getByRole("button", { name: "Merge 2 sections into one" })).toBeVisible();
  await expect(page.locator(".context-menu").getByRole("button", { name: /Split each into two rows/ })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/09_picked-menu-night.png` });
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
    await card(far[0]).locator(".section-coords").click();
    await card(far[1]).locator(".section-coords").click({ modifiers: ["Shift"] });
    await expect(page.locator("[data-picked-why]")).toContainText("rectangle");
    await page.screenshot({ path: `${SHOTS}/10_no-rectangle-night.png` });
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-picked-bar]")).toHaveCount(0);
  }
});

test("a section is an organized grid or free-floating, and a card is unlocked from its menu", async () => {
  const design = await sectionBox(page, "Design");
  const floats = () => state<boolean[]>(`(s) => Object.values(s.notes).filter((n) => n.sectionId === ${JSON.stringify(design.id)} && !n.about).map((n) => !!n.float)`);
  expect((await floats()).length).toBeGreaterThan(0);
  await card(design.id).locator('[data-sec-lay="free"]').click();
  await expect(card(design.id)).toHaveClass(/is-free/);
  expect((await floats()).every(Boolean)).toBeTruthy();
  await expect(card(design.id).locator('[data-sec-lay="free"]')).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: `${SHOTS}/11_free-floating-night.png` });
  await card(design.id).locator('[data-sec-lay="grid"]').click();
  expect((await floats()).some(Boolean)).toBeFalsy();

  // one card unlocked: it floats over the others, which close up under it
  const noteId = await state<string>(`(s) => Object.values(s.notes).find((n) => n.sectionId === ${JSON.stringify(design.id)} && !n.about).id`);
  const anchor = page.locator(`.obj-slot[data-obj-id="${noteId}"] .frame-anchor`);
  await anchor.hover();
  await settle(page, 500);
  await anchor.locator(".frame-header .grip").click({ button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /Unlock: float over the other cards/ }).click();
  await expect(page.locator(".context-menu")).toHaveCount(0);
  expect(await state<{ float: boolean; free?: boolean }>(`(s) => ({ float: s.notes[${JSON.stringify(noteId)}].float, free: s.notes[${JSON.stringify(noteId)}].free })`)).toEqual({ float: true, free: true });
  await anchor.hover();
  await settle(page, 500);
  await anchor.locator(".frame-header .grip").click({ button: "right" });
  await expect(page.locator(".context-menu").getByRole("button", { name: /Lock: the other cards make room for it/ })).toBeVisible();
  // it lies over the card the flow closed up under it
  expect(await page.locator(`.obj-slot[data-obj-id="${noteId}"]`).getAttribute("data-free")).toBe("");
  await page.screenshot({ path: `${SHOTS}/12_card-menu-lock-night.png` });
  await page.keyboard.press("Escape");
});

test("by day", async ({ browser }) => {
  const day = await person(browser, "Ada Test", "ada-chrome@normal.dev", "company", { colorScheme: "light" });
  await frame(day.page, "all");
  await day.page.mouse.move(2, 400);
  await settle(day.page, 600);
  await day.page.screenshot({ path: `${SHOTS}/01_head-at-rest-day.png` });
  const box = await sectionBox(day.page, "Design");
  await day.page.mouse.move(box.x + box.width / 2, box.y + box.height - 60);
  await settle(day.page, 600);
  await day.page.screenshot({ path: `${SHOTS}/03_foot-bar-day.png` });
  await day.page.locator(`.section-card[data-section-id="${box.id}"] .section-coords`).click({ button: "right" });
  await settle(day.page, 400);
  await day.page.screenshot({ path: `${SHOTS}/05_bar-menu-day.png` });
  await day.page.keyboard.press("Escape");
  // close up, at the size it is worked at: the head at rest, then under the pointer with the foot out
  for (const [p, name] of [[day.page, "day"], [page, "night"]] as const) {
    await frame(p, "section", box.id);
    await p.mouse.move(2, 400);
    await settle(p, 700);
    await p.screenshot({ path: `${SHOTS}/13_close-up-at-rest-${name}.png` });
    const b = (await p.locator(`.section-card[data-section-id="${box.id}"]`).boundingBox())!;
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await settle(p, 700);
    await p.screenshot({ path: `${SHOTS}/14_close-up-under-the-pointer-${name}.png` });
  }
  await day.context.close();
});
