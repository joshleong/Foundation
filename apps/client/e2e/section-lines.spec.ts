/**
 * 2026-12-07 (Josh): "the adjusting of section lines is too strong, it should be a thinner blue line, it should
 * also be very light and possibly dashed when showing over a section that is inbetween it, and it should be
 * contiguous". The line a resize moves is one hairline from the grid's first track to its last: solid in the
 * road between sections, light and dashed across a section that spans it, and over every card on the way.
 * Measured in a real browser, day and night; pictures go to docs/evidence/2026-12-07_section-lines/.
 *
 *   E2E_SERVER_PORT=15630 E2E_CLIENT_PORT=15650 E2E_SLACK_PORT=15640 E2E_MESHY_PORT=15645 npm run e2e -w @foundation/client -- section-lines
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, FRAME, person, settle, waitLive } from "./helpers";

const SHOTS = `../../docs/evidence/2026-12-07_section-lines${process.env.SHOTS_TAG ? "/" + process.env.SHOTS_TAG : ""}`;

type Sec = { id: string; name: string; c0: number; c1: number; r0: number; r1: number };
type Store = { getState(): { sections: Record<string, Sec> }; setState(p: object): void };

/**
 * A 2 × 2 grid whose right-hand section runs the full height, with a live app in it: the row line between the
 * two left sections runs on through the app's section, the case the ask is about.
 */
async function board(page: Page, request: Page["request"]) {
  const made = await request.post(`${CLIENT}/api/boards`, { data: { name: `Lines ${Date.now().toString(36)}` } });
  const id = ((await made.json()) as { id: string }).id;
  const tool = (name: string, data: object) => request.post(`${CLIENT}/api/boards/${id}/tools/${name}`, { data });
  await tool("add_section", { name: "Stock" });
  await tool("add_note", { section: "Stock", title: "Bar stock", markdown: "# Bar stock\n\n6061 round, 40 mm: 14 lengths." });
  await tool("add_section", { name: "Parts" });
  await tool("add_panel", { section: "Parts", panel: "app", name: "Parts", url: FRAME });
  await tool("add_section", { name: "Runs" });
  await tool("add_note", { section: "Runs", title: "Run 118", markdown: "# Run 118\n\nOp 2 of 3, 41 of 60 made." });
  await page.goto(`/?board=${encodeURIComponent(id)}#/board`);
  await waitLive(page);
  await settle(page, 1200);
  // Stock is split into two rows (its own tool): the row line between its halves runs on through the others
  await page.evaluate(() => {
    const st = (window as unknown as { __foundation: Store }).__foundation.getState();
    const stock = Object.values(st.sections).find((x) => x.name === "Stock")!;
    document.querySelector<HTMLElement>(`.section-card[data-section-id="${stock.id}"] [aria-label="Split into two rows"], .section-card[data-section-id="${stock.id}"] [data-tip="Split into two rows"]`)!.click();
  });
  await settle(page, 1500);
  await see(page, { kind: "all" });
  return id;
}

/** the camera onto the whole grid, or onto one section */
async function see(p: Page, target: { kind: "all" } | { kind: "section"; name: string }) {
  await p.mouse.move(4, 450);
  await p.evaluate((t) => {
    const f = (window as unknown as { __foundation: Store }).__foundation;
    const id = t.kind === "section" ? Object.values(f.getState().sections).find((x) => x.name === t.name)!.id : undefined;
    f.setState({ snapRequest: { kind: t.kind, id, nonce: Math.random() } });
  }, target);
  await settle(p, 1600);
}
/** the pointer onto the row line between Stock's halves, the way a person arrives */
async function onLine(p: Page) {
  const g = (await p.locator(".gutter-row").first().boundingBox())!;
  await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2 - 30, { steps: 3 });
  await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2, { steps: 3 });
  await settle(p, 600);
}

/** what is lit along the row line: each piece's box on the screen, whether it is the dashed kind, and its paint */
const lit = (p: Page) =>
  p.evaluate(() => {
    const tone = (v: string) => {
      const probe = document.createElement("i");
      probe.style.background = v;
      document.body.appendChild(probe);
      const c = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return c;
    };
    const frame = document.querySelector<HTMLElement>(".grid-frame")!;
    const world = frame.getBoundingClientRect();
    const edge = getComputedStyle(frame);
    const pieces = [...document.querySelectorAll<HTMLElement>(".gutter-trace-row")]
      .map((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return { x: r.left, right: r.right, h: r.height, through: el.classList.contains("is-through"), color: cs.backgroundColor, image: cs.backgroundImage, shadow: cs.boxShadow, z: Number(cs.zIndex) };
      })
      .sort((a, b) => a.x - b.x);
    const rest = [...document.querySelectorAll<HTMLElement>(".grid-line-h, .grid-line-v")].map((el) => {
      const css = getComputedStyle(el);
      return { width: el.classList.contains("grid-line-h") ? css.height : css.width, color: css.backgroundColor, image: css.backgroundImage };
    });
    return { pieces, rest, frame: { width: edge.borderWidth, color: edge.borderColor, style: edge.borderStyle }, world: { x: world.left, right: world.right }, solid: tone("var(--adjust-line)"), faint: tone("var(--adjust-line-through)"), restTone: tone("var(--color-face-line)") };
  });

for (const scheme of ["light", "dark"] as const) {
  const when = scheme === "light" ? "day" : "night";
  test(`the line a resize moves is one thin line, dashed across a section it runs through (${when})`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const { context, page } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme });
    await board(page, context.request);
    await page.screenshot({ path: `${SHOTS}/00_at-rest-${when}.png` });
    await onLine(page);
    await page.screenshot({ path: `${SHOTS}/01_line-under-the-pointer-${when}.png` });

    if (!process.env.SHOTS_TAG) {
      const l = await lit(page);
      // one line, first track to last: Section 1 (through), the road between Stock's halves, Parts and Runs (through)
      expect(l.pieces.map((x) => x.through)).toEqual([true, false, true]);
      expect(Math.abs(l.pieces[0].x - l.world.x)).toBeLessThan(1);
      expect(Math.abs(l.pieces[2].right - l.world.right)).toBeLessThan(1);
      for (let i = 1; i < l.pieces.length; i++) expect(Math.abs(l.pieces[i].x - l.pieces[i - 1].right), "no gap between pieces").toBeLessThan(0.5);
      for (const x of l.pieces) {
        // a hairline on the screen whatever the zoom, with no halo
        expect(Math.abs(x.h - 1.5)).toBeLessThan(0.1);
        expect(x.shadow).toBe("none");
        expect(x.z).toBeGreaterThan(4);
      }
      // solid in the road; dashed, in the lighter tone, across a section
      expect(l.pieces[1].color).toBe(l.solid);
      expect(l.pieces[1].image).toBe("none");
      for (const x of [l.pieces[0], l.pieces[2]]) {
        expect(x.image).toContain("repeating-linear-gradient");
        expect(x.image).toContain(l.faint.replace(/^color\(|\)$/g, ""));
      }
      // The hit targets used to paint a second line that stopped short of the corners.
      await expect(page.locator(".gutter .gutter-line")).toHaveCount(0);
      expect(l.frame).toEqual({ width: "1px", color: l.restTone, style: "solid" });
      expect(l.rest.length).toBeGreaterThan(0);
      for (const r of l.rest) expect(r).toEqual({ width: "1px", color: l.restTone, image: "none" });
      // picked, it is the same hairline in the selection colour
      await page.locator(".gutter-row .gutter-knob").first().click();
      await settle(page, 300);
      const p = await lit(page);
      expect(p.pieces.map((x) => x.through)).toEqual([true, false, true]);
      for (const x of p.pieces) expect(Math.abs(x.h - 1.5)).toBeLessThan(0.1);
      await page.screenshot({ path: `${SHOTS}/03_picked-${when}.png` });
      await page.keyboard.press("Escape");
    }

    // closer: where the line leaves the road and crosses the app's section
    await page.setViewportSize({ width: 2200, height: 900 });
    await see(page, { kind: "section", name: "Stock" });
    await onLine(page);
    await page.screenshot({ path: `${SHOTS}/02_across-the-app-${when}.png` });
    await context.close();
  });
}

for (const scheme of ["light", "dark"] as const) {
  const when = scheme === "light" ? "day" : "night";
  test(`the design page shows the line: solid in the road, dashed across a section (${when})`, async ({ browser }) => {
    test.skip(!!process.env.SHOTS_TAG, "the old line had no entry on the design page");
    mkdirSync(SHOTS, { recursive: true });
    const { context, page } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme });
    await page.goto("/#/design/more");
    const demo = page.locator('[data-design-section="Section lines"]');
    await demo.scrollIntoViewIfNeeded();
    await settle(page, 500);
    for (const kind of ["hot", "picked"]) {
      const pieces = await demo.locator(`[data-section-lines-demo="${kind}"] .gutter-trace`).evaluateAll((els) => els.map((el) => ({ h: el.getBoundingClientRect().height, image: getComputedStyle(el).backgroundImage })));
      expect(pieces.map((x) => x.h)).toEqual([1.5, 1.5]);
      expect(pieces[0].image).toBe("none");
      expect(pieces[1].image).toContain("repeating-linear-gradient");
    }
    await demo.screenshot({ path: `${SHOTS}/04_design-page-${when}.png` });
    await context.close();
  });
}
