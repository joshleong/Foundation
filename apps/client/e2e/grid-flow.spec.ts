/**
 * The organized grid, what you see is where it goes (2026-12-12, Josh: "The grid layout can be better visualized in
 * terms of the other rows underneath as well, I don't see a ghost of the place where the object will land or the flow
 * system"), and the Text that hugs its words and grows with them, added from the section's right-click rather than
 * the bottom bar ("The text object doesn't outline the actual text well, and doesn't grow when you add text, I don't
 * think it should be a top level item on the bottom bar, but something in the context menu").
 *
 *   E2E_SERVER_PORT=15592 E2E_CLIENT_PORT=15591 E2E_SLACK_PORT=15593 E2E_MESHY_PORT=15594 E2E_APP_PORT=15595 E2E_ANTHROPIC_PORT=15596 npm run e2e -w @foundation/client -- grid-flow
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { frame, person, sectionBox, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-12_grid-wysiwyg";
let page: Page;
let sec = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  ({ page } = await person(browser, "Ada Flow", "ada-flow@normal.dev"));
  await frame(page, "all");
  sec = (await sectionBox(page, "Design")).id;
});

type Card = { id: string; name: string; sectionId: string; float: boolean; side?: string; pinned?: boolean; line?: boolean; bornAt: number; flowAt?: number; w: number; h: number; text?: string };
const cards = () =>
  page.evaluate((sec) => {
    const st = (window as unknown as { __foundation: { getState(): Record<string, Record<string, Card>> } }).__foundation.getState();
    return [...Object.values(st.notes), ...Object.values(st.tables), ...Object.values(st.media), ...Object.values(st.panels)].filter((o) => o.sectionId === sec);
  }, sec) as Promise<Card[]>;
/** the section's flow, in the order it lays its cards out */
const flow = async () => (await cards()).filter((o) => !o.float && !o.side && !o.pinned).sort((a, b) => (a.flowAt ?? a.bornAt) - (b.flowAt ?? b.bornAt));
const inUse = () => page.evaluate((id) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ activeSectionId: id, focusLevel: "section", snapRequest: { kind: "section", id, nonce: Math.random() } }), sec);

test("carried in a grid section, a card stays in the flow: a ghost marks where it lands, the others make room, and it lands there", async () => {
  await inUse();
  await settle(page, 1200);
  // enough cards to wrap, made with the bar's Note
  while ((await flow()).length < 4) {
    await page.locator('[data-tool-where="bar"][data-tool-id="note"]').click();
    await settle(page, 400);
    await page.keyboard.press("Escape");
  }
  await inUse();
  await settle(page, 1400);
  const sectionCard = page.locator(`.section-card[data-section-id="${sec}"]`);
  // the grid drawn: its shelves, the rows still to come, and the next card's slot
  // at rest, in use, the places aren't drawn (their bands read as a broken edge round a white card, Josh 2026-12-12);
  // the pointer on Grid shows them
  await expect(sectionCard.locator(".flow-lattice")).toHaveCSS("opacity", "0");
  await sectionCard.locator('[data-sec-lay="grid"]').hover();
  await expect(sectionCard.locator(".flow-lattice")).toHaveCSS("opacity", "1");
  await expect(sectionCard.locator("[data-flow-next]")).toHaveCount(1);
  expect(Number(await sectionCard.locator(".flow-lattice").getAttribute("data-flow-rows"))).toBeGreaterThan(Number(await sectionCard.locator(".flow-lattice").getAttribute("data-flow-lattice")));
  // the rows it can flow into, numbered in the order they fill (Josh, 2026-12-12: "I'd like to see the other rows where it can flow into as well")
  expect(await sectionCard.locator("[data-flow-slot]").count()).toBeGreaterThan(0);
  await expect(sectionCard.locator("[data-flow-slot]").first()).toHaveText("2");
  await expect(sectionCard.locator(".flow-thread path")).toHaveCount(1);

  const before = await flow();
  const moving = before.find((o) => !o.line)!;
  const anchor = page.locator(`.obj-slot[data-obj-id="${moving.id}"] .frame-anchor`);
  await page.evaluate((id) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ activeObjectId: id, focusLevel: "object" }), moving.id);
  await anchor.hover();
  await settle(page, 500);
  const grip = (await anchor.locator(".frame-header .grip").boundingBox())!;
  const box = (await sectionCard.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 40, grip.y + 40, { steps: 6 });
  // to the far end of the last row: past every other card
  const last = before.filter((o) => o.id !== moving.id).at(-1)!;
  const lb = (await page.locator(`.obj-slot[data-obj-id="${last.id}"] .frame-card`).boundingBox())!;
  await page.mouse.move(lb.x + lb.width - 8, lb.y + lb.height / 2, { steps: 20 });
  await settle(page, 400);
  await expect(sectionCard.locator(".section-content")).toHaveClass(/is-carrying/);
  await expect(sectionCard.locator("[data-flow-carry]")).toHaveCount(1);
  await expect(sectionCard.locator("[data-flow-next]")).toHaveCount(0);
  // it stays in the flow while it's carried (it isn't made a floating card)
  expect((await cards()).find((o) => o.id === moving.id)!.float).toBe(false);
  const ghost = await page.evaluate(() => (window as unknown as { __foundation: { getState(): { flowCarry: { index: number } | null } } }).__foundation.getState().flowCarry);
  expect(ghost?.index).toBe(before.length - 1);
  await page.screenshot({ path: `${SHOTS}/01_carried-ghost-lands-here-night.png`, clip: box });
  await page.mouse.up();
  await settle(page, 900);
  const after = await flow();
  expect(after.map((o) => o.id)).toEqual([...before.filter((o) => o.id !== moving.id).map((o) => o.id), moving.id]);
  expect((await cards()).find((o) => o.id === moving.id)).toMatchObject({ float: false });
  await expect(sectionCard.locator("[data-flow-carry]")).toHaveCount(0);
  // it stands in its slot: the last place the flow lays out
  const slot = await page.evaluate((id) => (window as unknown as { __foundation: { getState(): { flowCarry: unknown } } }).__foundation.getState().flowCarry === null && !!document.querySelector(`.obj-slot[data-obj-id="${id}"]`), moving.id);
  expect(slot).toBe(true);
  await page.screenshot({ path: `${SHOTS}/02_landed-night.png`, clip: box });
});

test("a Text is on the section's right-click, not the bottom bar; its outline hugs its words, it grows as they're typed, and a double-click writes in it", async () => {
  await page.mouse.move(2, 400);
  await expect(page.locator('[data-tool-where="bar"][data-tool-id="text"]')).toHaveCount(0);
  await inUse();
  await settle(page, 1200);
  // on the section's empty paper (a point in its body with no card on it)
  const spot = await page.evaluate((id) => {
    const body = document.querySelector(`.section-card[data-section-id="${id}"] .section-body`)!.getBoundingClientRect();
    for (let y = body.bottom - 20; y > body.top + 20; y -= 24)
      for (let x = body.right - 20; x > body.left + 20; x -= 24) {
        if (x > innerWidth - 10 || y > innerHeight - 120) continue;
        const el = document.elementFromPoint(x, y);
        if (el?.closest(`.section-card[data-section-id="${id}"]`) && !el.closest(".obj-slot, .section-header, .section-head, .section-foot, .sec-face-tools, button")) return { x, y };
      }
    return null;
  }, sec);
  expect(spot).not.toBeNull();
  await page.mouse.click(spot!.x, spot!.y, { button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /^T\s*Text$/ }).click();
  // a new Text takes its maker's caret
  await expect(page.locator(".text-field")).toBeFocused();
  const text = page.locator(".frame-card.text-card:has(.text-field)");
  const w0 = (await text.evaluate((el) => (el as HTMLElement).offsetWidth));
  await page.keyboard.type("Launch day");
  await settle(page, 300);
  const w1 = await text.evaluate((el) => (el as HTMLElement).offsetWidth);
  await page.keyboard.type(" is Thursday");
  await settle(page, 300);
  const w2 = await text.evaluate((el) => (el as HTMLElement).offsetWidth);
  expect(w1).not.toBe(w0);
  expect(w2).toBeGreaterThan(w1 + 40);
  // the size the section's flow lays it out at follows, so the cards round it make room
  const id = await text.evaluate((el) => (el.closest("[data-obj-id]") as HTMLElement).dataset.objId!);
  const made = page.locator(`.obj-slot[data-obj-id="${id}"] .frame-card.text-card`);
  const stored = (await cards()).find((o) => o.id === id)!;
  expect(Math.abs(stored.w - w2)).toBeLessThanOrEqual(1);
  await page.keyboard.press("Enter");
  await settle(page, 300);
  // its outline hugs the ink: a little air on every side, not the line's leading
  const gaps = await made.evaluate((card) => {
    const words = card.querySelector(".text-words")!;
    const z = card.getBoundingClientRect().width / (card as HTMLElement).offsetWidth;
    const cs = getComputedStyle(words);
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    (ctx as unknown as { letterSpacing: string }).letterSpacing = cs.letterSpacing;
    const m = ctx.measureText(words.textContent ?? "");
    const base = card.querySelector(".text-baseline") as HTMLElement;
    const line = card.querySelector(".text-line")!.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const baseline = (line.top - c.top) / z + base.offsetTop;
    const cap = ctx.measureText("H").actualBoundingBoxAscent;
    return { top: baseline - Math.max(cap, m.actualBoundingBoxAscent), bottom: (c.height / z) - (baseline + m.actualBoundingBoxDescent), px: parseFloat(cs.fontSize) };
  });
  expect(gaps.top).toBeGreaterThan(0);
  expect(gaps.top).toBeLessThan(gaps.px * 0.2);
  expect(gaps.bottom).toBeGreaterThan(0);
  expect(gaps.bottom).toBeLessThan(gaps.px * 0.2);
  // a double-click puts the caret back in it (it doesn't fly the camera to it)
  const tb = (await made.boundingBox())!;
  await page.mouse.dblclick(tb.x + tb.width / 2, tb.y + tb.height / 2);
  await expect(page.locator(".text-field")).toBeFocused();
  await made.hover();
  await page.screenshot({ path: `${SHOTS}/03_text-hugs-its-words-night.png`, clip: { x: tb.x - 30, y: tb.y - 50, width: tb.width + 60, height: tb.height + 80 } });
  await page.keyboard.press("Escape");
});
