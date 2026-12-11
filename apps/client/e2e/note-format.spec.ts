/**
 * A note's formatting (plan note-format-menu; 2026-12-05, Josh: "the body, heading drop down is not rendered thoughtful
 * with icons … there needs to be more formatting options and the insert of images in line and emojis as well"; "The
 * right click context menu is too wide inside the notes and doesn't have features for adding emojis or inserting
 * images inline. It also has features that are more relevant to the top bar, like framing or neuron view."):
 *
 *  1. The style picker is a menu of marks, each block written as itself; Checklist turns the caret's line into a box
 *     to tick, kept as `- [ ]`.
 *  2. Highlight and inline code wrap the words picked (the spaces at their ends stay outside), kept as ==…== and `…`.
 *  3. A picture pasted into the words is uploaded and goes in at the caret, kept as ![name](/files/…).
 *  4. The right-click in the words is theirs: marks, styles, lists, emoji and a picture, the clipboard; framing and the
 *     neuron view are on the card's bar, and its right-click there is the card's.
 *
 *   npm run e2e -w @foundation/client -- note-format
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-06_note-format";

type Note = { id: string; text: string };
type Store = { getState(): { notes: Record<string, Note> }; setState(p: object): void };
const text = (p: Page, id: string) => p.evaluate((i) => (window as unknown as { __foundation: Store }).__foundation.getState().notes[i].text, id);
/** pick `word` in the note's words, as a double-click would */
const pick = (p: Page, id: string, word: string) =>
  p.evaluate(
    ([id, word]) => {
      const host = document.querySelector<HTMLElement>(`[data-rich-note="${id}"]`)!;
      host.focus();
      const walk = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const at = n.textContent!.indexOf(word);
        if (at < 0) continue;
        const r = document.createRange();
        r.setStart(n, at);
        r.setEnd(n, at + word.length);
        getSelection()!.removeAllRanges();
        getSelection()!.addRange(r);
        return true;
      }
      return false;
    },
    [id, word] as const,
  );
const night = (p: Page, on: boolean) => p.evaluate((n) => document.documentElement.classList.toggle("is-night", n), on);

test.describe.configure({ mode: "serial" });

let page: Page;
let id = "";

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const a = await person(browser, "Ada Test", "ada@normal.dev");
  page = a.page;
  await page.setViewportSize({ width: 1280, height: 860 });
  const made = await a.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Format ${Date.now().toString(36)}` } });
  const board = ((await made.json()) as { id: string }).id;
  const tool = (name: string, data: object) => a.context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
  await tool("add_section", { name: "Notes" });
  await tool("add_note", { section: "Notes", title: "Shipping plan", markdown: "Shipping plan\n\nThe fan shroud goes to the printer on Monday, with the rev C drawing.\n\nOrder filament" });
  await page.goto(`/?board=${board}`);
  await expect.poll(async () => page.evaluate(() => Object.keys((window as unknown as { __foundation: Store }).__foundation.getState().notes).length), { timeout: 30_000 }).toBe(1);
  id = await page.evaluate(() => Object.keys((window as unknown as { __foundation: Store }).__foundation.getState().notes)[0]);
  await page.mouse.move(4, 450);
  await page.evaluate((i) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), id);
  await settle(page, 1500);
});

test("1 · the style picker is a menu of marks, each style as itself; Checklist makes a box to tick", async () => {
  const words = page.locator(`[data-rich-note="${id}"]`);
  await words.click();
  await pick(page, id, "Order filament");
  const btn = page.locator(".rich-kind-btn");
  await expect(btn).toHaveAttribute("data-kind", "p");
  await btn.click();
  const menu = page.locator(".rich-kinds");
  await expect(menu).toBeVisible();
  // every block a note keeps, each with its mark and its line
  await expect(menu.locator(".rich-kind-row")).toHaveCount(9);
  await expect(menu.locator(".rich-kind-row .rich-kind-mark")).toHaveCount(9);
  expect(await menu.locator(".rich-kind-label").allInnerTexts()).toEqual(["Body", "Title", "Heading", "Subheading", "Quote", "Code block", "Checklist", "Bulleted list", "Numbered list"]);
  // written in their own look: a title larger than body, code in mono
  const size = (k: string) => menu.locator(`.rich-kind-label.is-${k}`).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(await size("h1")).toBeGreaterThan(await size("p"));
  expect(await menu.locator(".rich-kind-label.is-pre").evaluate((el) => getComputedStyle(el).fontFamily)).not.toBe(await menu.locator(".rich-kind-label.is-p").evaluate((el) => getComputedStyle(el).fontFamily));
  // it isn't cut by the card or the floor: whole on the screen
  const box = (await menu.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(860);
  await settle(page, 300);
  await page.screenshot({ path: `${SHOTS}/01_style-picker-night.png` });
  await night(page, false);
  await settle(page, 1200);
  await page.screenshot({ path: `${SHOTS}/02_style-picker-day.png` });
  await night(page, true);
  await menu.locator('[data-kind="todo"]').click();
  await expect(menu).toHaveCount(0);
  await expect.poll(() => text(page, id)).toContain("- [ ] Order filament");
  await expect(btn).toHaveAttribute("data-kind", "todo");
  // a heading the same way, and the words keep the caret
  await pick(page, id, "Shipping plan");
  await btn.click();
  await page.locator('.rich-kinds [data-kind="h2"]').click();
  await expect.poll(() => text(page, id)).toMatch(/^## Shipping plan/);
  await expect(words).toBeFocused();
});

test("2 · highlight and inline code wrap the words picked, the spaces outside, and come off again", async () => {
  await pick(page, id, "rev C ");
  await page.locator('.rich-bar button[aria-label="Highlight the selected words"]').click();
  await expect.poll(() => text(page, id)).toContain("the ==rev C== drawing");
  await expect(page.locator(`[data-rich-note="${id}"] mark`)).toHaveText("rev C");
  // the caret in it: the button says so, and a second press takes it off
  await expect(page.locator('.rich-bar button[aria-label="Highlight the selected words"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator('.rich-bar button[aria-label="Highlight the selected words"]').click();
  await expect.poll(() => text(page, id)).toContain("the rev C drawing");
  await pick(page, id, "rev C");
  await page.locator('.rich-bar button[aria-label="Highlight the selected words"]').click();
  await expect.poll(() => text(page, id)).toContain("==rev C==");
  // inline code: in the line or under More
  await pick(page, id, "printer");
  const code = page.locator('.rich-bar button[aria-label="Code: the selected words in mono"]');
  if (!(await code.isVisible())) await page.locator(".rich-bar [data-rich-more]").click();
  await code.click();
  await expect.poll(() => text(page, id)).toContain("the `printer` on Monday");
});

test("3 · a picture pasted into the words goes in at the caret as an archived upload", async () => {
  await pick(page, id, "Monday");
  await page.evaluate(async (i) => {
    const c = document.createElement("canvas");
    c.width = 240;
    c.height = 120;
    const g = c.getContext("2d")!;
    const grd = g.createLinearGradient(0, 0, 240, 120);
    grd.addColorStop(0, "#3b6ef5");
    grd.addColorStop(1, "#f5c542");
    g.fillStyle = grd;
    g.fillRect(0, 0, 240, 120);
    g.fillStyle = "#fff";
    g.font = "bold 22px sans-serif";
    g.fillText("Fan shroud rev C", 24, 68);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"));
    const host = document.querySelector<HTMLElement>(`[data-rich-note="${i}"]`)!;
    const sel = getSelection()!;
    sel.collapseToEnd();
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "shroud-sketch.png", { type: "image/png" }));
    host.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, id);
  await expect.poll(() => text(page, id), { timeout: 10_000 }).toMatch(/!\[shroud-sketch\]\(\/files\/f_[0-9a-f]{16}\)/);
  const img = page.locator(`[data-rich-note="${id}"] img.md-img`);
  await expect(img).toHaveCount(1);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBe(240);
  // it went into the words, not onto the section as a card of its own
  expect(await page.locator(".obj-slot").count()).toBe(1);
  await settle(page, 400);
  await page.screenshot({ path: `${SHOTS}/03_picture-and-marks-night.png` });
});

test("4 · the right-click in the words is theirs; framing and the neuron view are on the card's bar", async () => {
  await pick(page, id, "Shipping");
  const at = (await page.locator(`[data-rich-note="${id}"] h2`).boundingBox())!;
  await page.mouse.click(at.x + 20, at.y + at.height / 2, { button: "right" });
  const menu = page.locator(".context-menu");
  await expect(menu).toBeVisible();
  const labels = await menu.locator("[aria-label], .menu-item, button").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") || e.getAttribute("data-tip") || e.textContent || ""));
  const said = labels.join(" | ");
  for (const want of ["Bold", "Highlight", "Code", "Checklist", "Divider", "Emoji", "Picture from this computer", "Paste"]) expect(said, want).toContain(want);
  for (const not of ["Frame it", "Neuron view", "Remove this note", "Dock to the section"]) expect(said, not).not.toContain(not);
  // narrow: no wider than the words' own rows need
  expect((await menu.boundingBox())!.width).toBeLessThan(320);
  await settle(page, 300);
  await page.screenshot({ path: `${SHOTS}/04_words-menu-night.png` });
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  // the card's bar (picked: a note's bar comes with its selection) is its name, full screen, ⋯ and ✕; Neuron view and
  // Grid or Free float are in the ⋯ menu (2026-12-10), and its right-click is the card's own menu
  const slot = page.locator(`.obj-slot[data-obj-id="${id}"]`);
  await slot.locator(".frame-card").click({ position: { x: 24, y: 24 } });
  await expect(slot.locator(".frame-header [data-card-more]")).toBeVisible();
  await expect(slot.locator(".frame-header .frame-it-btn")).toHaveCount(0);
  await slot.locator("[data-card-more]").click();
  await expect(page.locator(".context-menu").getByRole("button", { name: /Free float/ })).toBeVisible();
  await expect(page.locator(".context-menu").getByRole("button", { name: /Neuron view/ })).toBeVisible();
  // where it lies, in two words (2026-12-10, Josh: "it should be grid or free float so that the note can be placed above
  // images and not create a reflow"): Free float lifts it over the others, Grid puts it back in the flow
  const lies = () => page.evaluate((id) => { const n = (window as any).__foundation.getState().notes[id]; return { float: !!n.float, free: !!n.free }; }, id);
  const was = (await slot.locator(".frame-card").first().boundingBox())!;
  await page.locator(".context-menu").getByRole("button", { name: /Free float/ }).click();
  await expect.poll(lies).toEqual({ float: true, free: true });
  await settle(page, 600);
  const now = (await slot.locator(".frame-card").first().boundingBox())!;
  // it stays where it was: nothing moves for it, itself included
  expect(Math.abs(now.y - was.y), `moved ${was.y} → ${now.y}`).toBeLessThan(2);
  expect(Math.abs(now.x - was.x)).toBeLessThan(2);
  await page.screenshot({ path: `${SHOTS}/05b_free-float-night.png` });
  await settle(page, 600);
  const more = async () => {
    // its bar takes the pointer once the card has it (a pointer reaches ⋯ over the card)
    await slot.locator(".frame-card").first().hover({ position: { x: 24, y: 60 } });
    if (!(await slot.locator("[data-card-more]").isVisible())) await slot.locator(".frame-card").first().click({ position: { x: 24, y: 24 } });
    await slot.locator("[data-card-more]").click();
  };
  await more();
  await expect(page.locator(".context-menu").getByRole("button", { name: /Free float/ })).toHaveAttribute("aria-pressed", "true");
  await page.locator(".context-menu").getByRole("button", { name: /^Grid/ }).click();
  await expect.poll(lies).toEqual({ float: false, free: false });
  await more();
  await page.keyboard.press("Escape");
  await settle(page, 300);
  await page.screenshot({ path: `${SHOTS}/05_card-bar-frame-neuron-night.png` });
  const head = (await slot.locator(".frame-header .frame-title").boundingBox())!;
  await page.mouse.click(head.x + 10, head.y + head.height / 2, { button: "right" });
  await expect(menu).toBeVisible();
  await expect(menu).toContainText("Free float");
  await expect(menu).toContainText("Remove");
  await page.keyboard.press("Escape");
});
