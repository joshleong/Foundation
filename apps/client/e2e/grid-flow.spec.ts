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

const SHOTS = process.env.FLOW_SHOTS ?? "../../docs/evidence/2026-12-12_grid-wysiwyg";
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

// The flow this spec first held (a carried card in the flow, the numbered rows) became the cells on 2026-12-13:
// section-layout.spec.ts holds them now.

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
  await page.keyboard.press("ControlOrMeta+Enter");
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
