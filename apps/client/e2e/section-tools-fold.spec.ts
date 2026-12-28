/**
 * 2026-12-01 (Josh): "Sometimes the section is so small that the menu items overflow, let's collapse them
 * intelligently and also have a custom drop down … with large icons and illustrations of the features and more
 * space to describe them." A section's tools on the right fold into More as it narrows, never past its edge;
 * More opens a sheet of tiles on the screen. Screenshots go to docs/evidence/2026-12-01_section-tools-fold/.
 *
 *   npm run e2e -w @foundation/client -- section-tools-fold
 */

import { test, expect, type Page } from "@playwright/test";
import { person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-01_section-tools-fold";

/** put a section's head and foot out from its menu, top right (only its menu does, since 2026-12-10) */
async function openHead(page: Page, card: import("@playwright/test").Locator) {
  if ((await card.getAttribute("data-chrome")) !== "open") await card.locator("[data-sec-menu]").click();
  await expect(card).toHaveAttribute("data-chrome", "open");
  await settle(page, 400);
}

type Store = { getState(): { grid: { cols: number[]; rows: number[] }; sections: Record<string, { id: string; c0: number; c1: number; r0: number; r1: number }> }; setState(p: object): void };

/** a section this low keeps its tools on one line; a taller one has them on a ribbon of two (2026-12-27, lib/sectionHead.ts) */
const LOW = 340;
const TALL = 700;

/** make the first section's columns add up to `w` world px and its rows to `h`, then frame it */
async function widen(page: Page, w: number, h = LOW) {
  const id = await page.evaluate(([w, h]) => {
    const f = (window as unknown as { __foundation: Store }).__foundation;
    const st = f.getState();
    const s = Object.values(st.sections)[0];
    const cols = [...st.grid.cols];
    const n = s.c1 - s.c0 + 1;
    for (let c = s.c0; c <= s.c1; c++) cols[c] = Math.round(w / n);
    const rows = [...st.grid.rows];
    for (let r = s.r0; r <= s.r1; r++) rows[r] = Math.round(h / (s.r1 - s.r0 + 1));
    f.setState({ grid: { ...st.grid, cols, rows } });
    return s.id;
  }, [w, h]);
  await settle(page, 900);
  return id;
}

/** how the bar sits in its header: inside it, clear of what's on its left */
const fit = (page: Page, id: string) =>
  page.evaluate((id) => {
    const card = document.querySelector(`.section-card[data-section-id="${id}"]`)!;
    // the tools stand on the head, Shape on its left
    const head = card.querySelector(".section-head")!.getBoundingClientRect();
    const bar = card.querySelector(".section-tools")!.getBoundingClientRect();
    const left = [...card.querySelector(".section-head")!.children]
      .filter((el) => !el.classList.contains("section-tools") && getComputedStyle(el).position !== "absolute")
      .reduce((r, el) => Math.max(r, el.getBoundingClientRect().right), head.left);
    const more = card.querySelector("[data-sec-more]");
    return { inside: bar.right <= head.right + 0.5, clear: bar.left >= left - 0.5, more: more ? Number(more.querySelector(".sec-more-n")!.textContent) : 0, shown: card.querySelectorAll(".section-tools .sec-tool:not(.sec-more)").length };
  }, id);

test("a section's tools fold into More as it narrows, and More opens a sheet of tiles", async ({ browser }) => {
  const { page } = await person(browser, "Admin", "admin@normal.dev");
  await waitLive(page);
  await page.setViewportSize({ width: 1400, height: 900 });

  // wide: everything on the bar, no More
  let id = await widen(page, 1600);
  const card = page.locator(`.section-card[data-section-id="${id}"]`);
  await openHead(page, card);
  await settle(page, 400);
  const wide = await fit(page, id);
  expect(wide.more).toBe(0);
  expect(wide.inside).toBe(true);

  // narrower and narrower: the bar never leaves the header or runs over the name, and folds more each time
  let last = 0;
  for (const w of [760, 560, 440, 360]) {
    id = await widen(page, w);
    await openHead(page, card);
    await settle(page, 400);
    const f = await fit(page, id);
    expect(f.inside, `${w}: inside its header`).toBe(true);
    expect(f.clear, `${w}: clear of the name`).toBe(true);
    // (not always more than wider: under 440 the neuron chip and under 400 Archive and Delete give up their room)
    last = f.more;
    if (w === 440) await page.screenshot({ path: `${SHOTS}/01-folded-440.png` });
  }
  expect(last).toBeGreaterThan(0);

  // More opens the sheet: one tile per folded tool, the first one focused, on the screen inside the window
  id = await widen(page, 440);
  await openHead(page, card);
  const n = (await fit(page, id)).more;
  await card.locator("[data-sec-more]").click();
  const sheet = page.locator(".tool-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(".tool-tile").first()).toBeFocused();
  // one tile per folded tool, but the VM as its three kinds
  const kinds = await sheet.locator(".tool-tile").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.tool));
  expect(new Set(kinds).size).toBe(n);
  if (kinds.includes("vm")) expect(await sheet.locator('.tool-tile[data-tool="vm"]').evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.vm))).toEqual(["docker", "kiri", "qemu", "tailnet"]);
  const box = (await sheet.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1400);
  await expect(sheet.locator(".tool-art svg").first()).toBeVisible();
  await settle(page, 500);
  await page.screenshot({ path: `${SHOTS}/02-sheet-day.png` });
  await page.evaluate(() => document.documentElement.classList.add("is-night"));
  await settle(page, 1600);
  await page.screenshot({ path: `${SHOTS}/03-sheet-night.png` });
  await page.evaluate(() => document.documentElement.classList.remove("is-night"));

  // arrows move, Esc closes and gives More the focus back
  await page.keyboard.press("ArrowRight");
  await expect(sheet.locator(".tool-tile").nth(Math.min(1, n - 1))).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(card.locator("[data-sec-more]")).toBeFocused();

  // a press outside puts it away
  await card.locator("[data-sec-more]").click();
  await expect(sheet).toBeVisible();
  // (clear of the bottom bar: since 2026-12-10 its ⋯ stands at the bar's right end, and a press there opens its menu)
  await page.mouse.click(1300, 560);
  await expect(sheet).toHaveCount(0);

  // a tile does what the button does (2026-12-09: the neuron view is the section's own mark now, never folded;
  // what folds is what you add): a folded note is made (the head comes out a beat after the pointer: let it)
  await openHead(page, card);
  await settle(page, 400);
  await card.locator("[data-sec-more]").click();
  const tile = sheet.locator(".tool-tile").first();
  const kind = await tile.getAttribute("data-tool");
  const made = () => page.evaluate(() => { const s = (window as any).__foundation.getState(); return Object.keys(s.notes).length + Object.keys(s.tables).length + Object.keys(s.maps).length; });
  const had = await made();
  await tile.click();
  await expect(sheet).toHaveCount(0);
  if (kind === "note" || kind === "table" || kind === "map" || kind === "text") await expect.poll(made).toBe(had + 1);
  // and the section's marks are still on its head at this width, inside it
  await expect(card.locator(".section-tools .sec-council")).toBeVisible();
});

/**
 * 2026-12-27 (Josh): "give it a little more room, perhaps two rows … into a more ribbon like interface". On a section
 * with the height for it: the tools' names go first, all at once, then the tiles' words; nothing folds into More at a
 * width where the one line above had to, and nothing on it ever runs past its edge.
 */
test("a taller section's ribbon gives up its names before any tool, and never runs past its edge", async ({ browser }) => {
  const { page } = await person(browser, "Admin", "admin@normal.dev");
  await waitLive(page);
  await page.setViewportSize({ width: 1400, height: 900 });
  const named: boolean[] = [];
  for (const w of [1600, 1240, 1100, 900, 760, 560, 440, 360]) {
    const id = await widen(page, w, TALL);
    const card = page.locator(`.section-card[data-section-id="${id}"]`);
    await openHead(page, card);
    await expect(card).toHaveClass(/has-ribbon/);
    const at = await card.locator(".section-head").evaluate((el) => {
      const edge = el.getBoundingClientRect();
      const drawn = [...el.querySelectorAll("button")].filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect());
      const over = drawn.some((a, i) => drawn.some((b, j) => i < j && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1));
      return { past: drawn.filter((b) => b.right > edge.right + 0.5 || b.left < edge.left - 0.5 || b.bottom > edge.bottom + 0.5).length, over, named: !!el.querySelector(".has-words"), more: !!el.querySelector("[data-sec-more]") };
    });
    expect(at.past, `${w}: every tool inside it`).toBe(0);
    expect(at.over, `${w}: none over another`).toBe(false);
    if (at.named || w >= 440) expect(at.more, `${w}: no tool folded away`).toBe(false);
    named.push(at.named);
  }
  expect(named[0]).toBe(true);
  expect(named.at(-1)).toBe(false);
  // once they go they stay gone as it narrows
  expect(named).toEqual([...named].sort((a, b) => Number(b) - Number(a)));
});

/**
 * 2026-12-02 (Josh): "The VM feature should probably just be one button, with the ability to run a Docker, Kiri
 * or QEMU VM in the drop down, possibly with light, medium and heavy icons." One VM button on a wide section's
 * bar; its menu offers the three lightest first; Docker makes a machine card set to Docker, QEMU the full-OS setup.
 * Screenshots go to docs/evidence/2026-12-02_vm-button/.
 */
test("one VM button: Docker, Kiri or QEMU, light to heavy", async ({ browser }) => {
  const VM_SHOTS = "../../docs/evidence/2026-12-02_vm-button";
  const { page } = await person(browser, "Admin", "admin@normal.dev");
  await waitLive(page);
  await page.setViewportSize({ width: 1400, height: 900 });
  const id = await widen(page, 1600);
  const card = page.locator(`.section-card[data-section-id="${id}"]`);
  await openHead(page, card);
  await settle(page, 400);

  // one button for all of it, none of the old two
  // (since 2026-12-09 it stands on the section's foot bar, with Open an app)
  const vm = card.locator('.section-foot [data-tool="vm"], .section-tools [data-tool="vm"]');
  await expect(vm).toHaveCount(1);
  await openHead(page, card);
  await settle(page, 500);
  await expect(card.locator('.section-tools [aria-label*="WildOS"], .section-foot [aria-label*="WildOS"]')).toHaveCount(0);

  const panels = () => page.evaluate(() => Object.values((window as any).__foundation.getState().panels).filter((p: any) => p.panel === "machine").map((p: any) => ({ id: p.id, engine: p.machine?.engine ?? null, wantVm: Boolean(p.machine?.wantVm) })));
  const before = (await panels()).map((p) => p.id);

  await vm.click();
  const menu = page.locator(".vm-menu");
  await expect(menu).toBeVisible();
  await expect(vm).toHaveAttribute("aria-expanded", "true");
  // and a JetKVM on the tailnet (jetkvm.spec.ts)
  // (the apps a machine can host follow as rows of their own, data-hosted)
  await expect(menu.locator(".vm-choice[data-vm]")).toHaveCount(4);
  expect(await menu.locator(".vm-choice[data-vm]").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.vm))).toEqual(["docker", "kiri", "qemu", "tailnet"]);
  expect(await menu.locator(".vm-choice[data-vm] .vm-weight-word").allInnerTexts()).toEqual(["Light", "Medium", "Heavy", "Remote"]);
  // the weight: one, two, three of three bars in the accent
  for (const [i, w] of [1, 2, 3].entries()) await expect(menu.locator(`.vm-choice >> nth=${i}`).locator(".vm-weight")).toHaveClass(new RegExp(`is-${w}`));
  await expect(menu.locator(".vm-choice").first()).toBeFocused();
  const box = (await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(1400);
  await settle(page, 400);
  await page.screenshot({ path: `${VM_SHOTS}/01-menu-day.png` });
  await page.evaluate(() => document.documentElement.classList.add("is-night"));
  await settle(page, 1600);
  await page.screenshot({ path: `${VM_SHOTS}/02-menu-night.png` });
  await page.evaluate(() => document.documentElement.classList.remove("is-night"));

  // arrows move down it, Esc closes and gives the button the focus back
  await page.keyboard.press("ArrowDown");
  await expect(menu.locator(".vm-choice").nth(1)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(vm).toBeFocused();

  // Docker: a machine card set to Docker, nothing started
  await openHead(page, card);
  await settle(page, 500);
  await vm.click();
  await menu.locator('.vm-choice[data-vm="docker"]').click();
  await expect(menu).toHaveCount(0);
  await expect.poll(async () => (await panels()).filter((p) => !before.includes(p.id))).toEqual([expect.objectContaining({ engine: "docker", wantVm: false })]);

  // QEMU: the full-OS setup
  const mid = (await panels()).map((p) => p.id);
  // the camera went to the new card: back to the section, and pick this one by keys
  await page.reload();
  await waitLive(page);
  await widen(page, 1600);
  await openHead(page, card);
  await settle(page, 500);
  await settle(page, 400);
  await vm.click();
  await expect(menu.locator(".vm-choice").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(menu.locator('.vm-choice[data-vm="tailnet"]')).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(menu.locator('.vm-choice[data-vm="qemu"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(0);
  await expect.poll(async () => (await panels()).filter((p) => !mid.includes(p.id))).toEqual([expect.objectContaining({ wantVm: true })]);
  await settle(page, 600);
  await page.screenshot({ path: `${VM_SHOTS}/03-after-picks.png` });
});
