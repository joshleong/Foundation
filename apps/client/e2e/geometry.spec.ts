/**
 * The geometry check (plan: design-geometry-check, DESIGN.md §9): on the design page and on a board with both side
 * panes open, every control a person can see lies inside its container and the window and is on top at its centre.
 * The design page is read whole, at the full window and at half its width (what a 200 % zoom leaves); the board at
 * pane widths of 260, 400 and 560 px, at 100 % and zoomed out.
 *
 * KNOWN is a ratchet: a fault not listed fails, and so does an entry that no longer happens (take it out).
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";
import { controlFaults, faultLine } from "./geometry";

/** faults that stay for now, by the line the check prints, each with its reason */
const KNOWN: Array<{ line: string; why: string }> = [];

const READING = {
  // the council's specimens place their thoughts from a WebGL scene, which a headless browser does not draw
  // and the CAD view's gizmo is a solid figure seen from the camera: one of its six ends passing behind another is the view
  skip: ".design-page .council, .cad-gizmo",
  // in a narrow ChatForm an open thread lies over the conversation, with a pane's shadow (chat.css, container chat)
  sheets: ".chat-tab-chat .chat-thread",
};

const evidence = "../../docs/evidence/2026-12-17_geometry-check";

/** the design page from top to bottom, a window's height at a time */
async function readWhole(page: Page): Promise<string[]> {
  const main = page.locator(".design-main");
  const steps = await main.evaluate((el) => Math.ceil(el.scrollHeight / (el.clientHeight * 0.8)));
  const seen = new Set<string>();
  for (let i = 0; i < steps; i++) {
    await main.evaluate((el, n) => (el.scrollTop = n * el.clientHeight * 0.8), i);
    await settle(page, 120);
    for (const f of await controlFaults(page, READING)) seen.add(faultLine(f));
  }
  return [...seen].sort();
}

function held(found: string[]) {
  const known = new Set(KNOWN.map((k) => k.line));
  expect(found.filter((line) => !known.has(line)), "a control is cut, off the window or covered").toEqual([]);
}

const everFound = new Set<string>();

for (const width of [1440, 720]) {
  test(`every control on the design page is whole and on top (${width} px wide)`, async ({ browser }) => {
    test.setTimeout(480_000);
    const { context, page } = await person(browser, "Geometry", "admin@normal.dev", "company", { viewport: { width, height: 900 } });
    await page.goto(`${CLIENT}/?rafshim#/design`);
    await expect(page.locator(".design-main")).toBeVisible();
    await settle(page, 1500);
    const found = await readWhole(page);
    found.forEach((line) => everFound.add(line));
    held(found);
    if (width === 1440 && process.env.GEOMETRY_EVIDENCE) {
      mkdirSync(evidence, { recursive: true });
      await page.locator(".cardmenu-demo").scrollIntoViewIfNeeded();
      await settle(page, 400);
      await page.screenshot({ path: `${evidence}/card-menu-specimen-after.png` });
    }
    await context.close();
  });
}

test("every control on a board with both side panes open is whole and on top", async ({ browser }) => {
  test.setTimeout(180_000);
  const { context, page } = await person(browser, "Geometry", "admin@normal.dev", "company");
  await page.goto(`${CLIENT}/?board=company&rafshim`);
  await waitLive(page);
  const setUi = (patch: Record<string, unknown>) =>
    page.evaluate(async (p) => {
      const ui = await import("/src/state/ui.ts");
      ui.setUi(p);
    }, patch);
  await setUi({ pane: true, tool: "chat", search: false, agents: false });
  await expect(page.locator(".floor-pane:is(.side-pane, .tool-pane)")).toHaveCount(2);
  let controls = 0;
  for (const w of [260, 400, 560]) {
    await setUi({ paneW: w, toolW: w });
    for (const zoomedOut of [false, true]) {
      await page.keyboard.press("1");
      if (zoomedOut) for (let i = 0; i < 3; i++) await page.keyboard.press("-");
      await settle(page);
      controls += await page.locator(".floor-pane button:visible, .world button:visible").count();
      const found = (await controlFaults(page, READING)).map(faultLine);
      found.forEach((line) => everFound.add(line));
      held(found);
    }
  }
  expect(controls, "the check had controls to read, in the panes and on the grid").toBeGreaterThan(60);
  await context.close();
});

test("every known fault still happens", () => {
  for (const k of KNOWN) expect(everFound.has(k.line), `"${k.line}" no longer happens: take it out of KNOWN`).toBe(true);
});
