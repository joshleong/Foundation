/**
 * A data line takes the plain flow-diagram road, and shows its path from its ends (2026-12-14, Josh: "The data flow
 * lines don't have to go in-between the sections, they can go through in an obvious pathing way as if it's a normal
 * flow diagram, it should show it's path when rolling over the line near the termination points and at the
 * termination points").
 *
 *  1. three sections in a row, a note in the first wired to a split in the last: the line runs straight through the
 *     middle section, not round it through the gaps
 *  2. at rest it lies under the sections; the pointer at its terminal, or on its road near either end, lifts it over
 *     them whole; in its middle, under the paper, it only brightens where it is
 *  day and night; pictures go to docs/evidence/2026-12-14_data-paths/.
 */

import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-14_data-paths";

type Store = { getState(): { sections: Record<string, { id: string; name: string }> }; setState(p: object): void };

let ada: Page;
let ctx: BrowserContext;
let board = "";

const tool = async <T = unknown>(name: string, data: object): Promise<T> => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { request_id: `${name}-${Math.random()}`, ...data } });
  if (!r.ok()) throw new Error(`${name}: ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { result: T }).result;
};

async function look(night: boolean) {
  for (let i = 0; i < 2 && (await ada.evaluate(() => document.documentElement.classList.contains("is-night"))) !== night; i++) {
    const orb = ada.locator(".side-pane .night-orb").first();
    const folded = !(await orb.isVisible());
    if (folded) await ada.locator(".pane-fold").click();
    await orb.click();
    if (folded) await ada.locator(".pane-fold").click();
    await settle(ada, 200);
  }
  await expect.poll(() => ada.evaluate(() => document.documentElement.classList.contains("is-night")), { timeout: 5000 }).toBe(night);
  await settle(ada, 300);
}

/** the wire's road on the screen, sampled every 4 px, and its two ends */
const road = () =>
  ada.locator(".port-layer:not(.port-over) > .pipe .pipe-hit").first().evaluate((p) => {
    const path = p as SVGPathElement;
    const m = path.getScreenCTM()!;
    const len = path.getTotalLength();
    const at = (l: number) => {
      const q = path.getPointAtLength(l);
      return { x: q.x * m.a + q.y * m.c + m.e, y: q.x * m.b + q.y * m.d + m.f };
    };
    const pts = [];
    for (let l = 0; l <= len; l += 4) pts.push(at(l));
    return { pts, start: at(0), end: at(len), mid: at(len / 2), nearEnd: at(len - 40 * m.a), nearStart: at(40 * m.a) };
  });

const lifted = () => ada.evaluate(() => document.querySelector(".port-layer:not(.port-over)")?.classList.contains("is-lifted") ?? false);

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const a = await person(browser, "Ada Test", "ada@normal.dev", "company", { viewport: { width: 1440, height: 860 } });
  ada = a.page;
  ctx = a.context;
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Paths ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  await tool("add_section", { name: "Source" });
  await tool("add_section", { name: "Middle" });
  await tool("add_section", { name: "Sink" });
  const note = (await tool<{ id: string }>("add_note", { section: "Source", title: "Shift notes", markdown: "Line 2 running normally.\nUrgent: coolant low." })).id;
  await tool("add_note", { section: "Middle", title: "In the way", markdown: "A card the line used to go round." });
  const split = (await tool<{ id: string }>("add_node", { section: "Sink", op: "split" })).id;
  await tool("connect", { from_panel: note, from_port: "text", to_panel: split, to_port: "in" });
});

test.afterAll(async () => {
  await ctx.close();
});

for (const when of ["night", "day"] as const) {
  test(`a data line runs straight through the section between, and shows its path from its ends (${when})`, async () => {
    await ada.goto(`/?board=${board}`);
    await waitLive(ada);
    await look(when === "night");
    await ada.evaluate(() => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "all", nonce: Math.random() } }));
    await settle(ada, 1500);
    await ada.mouse.move(5, 5);
    await settle(ada, 300);

    // 1 · through, not round: the road crosses the middle section
    const middle = await ada.locator('[data-section-id]').filter({ hasText: "Middle" }).first().boundingBox();
    expect(middle).not.toBeNull();
    const r = await road();
    const inside = r.pts.filter((p) => p.x > middle!.x + 8 && p.x < middle!.x + middle!.width - 8 && p.y > middle!.y + 8 && p.y < middle!.y + middle!.height - 8);
    expect(inside.length, "the line passes through the middle section").toBeGreaterThan(10);
    expect(await lifted()).toBe(false);
    await ada.screenshot({ path: `${SHOTS}/01_at-rest-under-the-sections-${when}.png` });

    // 2 · at the terminal: the whole line comes over the sections
    await ada.mouse.move(r.end.x + 3, r.end.y + 2, { steps: 4 });
    await expect.poll(lifted).toBe(true);
    await expect(ada.locator(".port-layer:not(.port-over) > .pipe.is-hover")).toHaveCount(1);
    await ada.screenshot({ path: `${SHOTS}/02_at-the-terminal-${when}.png` });
    await ada.mouse.move(5, 5, { steps: 4 });
    await expect.poll(lifted, { timeout: 3000 }).toBe(false);

    // on its road near the source
    await ada.mouse.move(r.nearStart.x, r.nearStart.y + 3, { steps: 4 });
    await expect.poll(lifted).toBe(true);
    await ada.screenshot({ path: `${SHOTS}/03_near-the-source-${when}.png` });
    await ada.mouse.move(5, 5, { steps: 4 });
    await expect.poll(lifted, { timeout: 3000 }).toBe(false);

    // on its road near the terminal
    await ada.mouse.move(r.nearEnd.x, r.nearEnd.y - 3, { steps: 4 });
    await expect.poll(lifted).toBe(true);
    await ada.mouse.move(5, 5, { steps: 4 });
    await expect.poll(lifted, { timeout: 3000 }).toBe(false);

    // its middle, under the middle section's paper: found, brightened where it is, not lifted
    const mid = inside[Math.floor(inside.length / 2)];
    await ada.mouse.move(mid.x, mid.y + 2, { steps: 4 });
    await expect(ada.locator(".port-layer:not(.port-over) > .pipe.is-hover")).toHaveCount(1);
    expect(await lifted()).toBe(false);
    await ada.screenshot({ path: `${SHOTS}/04_middle-under-the-paper-${when}.png` });
    await ada.mouse.move(5, 5);
  });
}
