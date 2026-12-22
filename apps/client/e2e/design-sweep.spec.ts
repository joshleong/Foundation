/**
 * The whole design page, read top to bottom at the full window and at half its width (what a 200 % zoom leaves):
 * no control is cut by a container that does not scroll, lies past the window, or has something else over its
 * centre. geometry.spec.ts holds named surfaces to their own boxes; this finds what nobody thought to name (its
 * first run found a specimen drawn 46,000 px below the window).
 *
 * KNOWN is a ratchet: a fault not listed fails, and so does an entry that no longer happens (take it out).
 */
import { test, expect, type Page } from "@playwright/test";
import { CLIENT, person, settle } from "./helpers";
import { controlFaults, faultLine } from "./page-sweep";

/** faults that stay for now, by the line the check prints, each with its reason */
const KNOWN: Array<{ line: string; why: string }> = [];

const READING = {
  // the council's specimens place their thoughts from a WebGL scene, which a headless browser does not draw;
  // the CAD view's gizmo is a solid figure seen from the camera: one of its six ends passing behind another is the view
  skip: ".design-page .council, .cad-gizmo",
  // in a narrow ChatForm an open thread lies over the conversation, with a pane's shadow (chat.css, container chat)
  sheets: ".chat-tab-chat .chat-thread",
};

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
    const known = new Set(KNOWN.map((k) => k.line));
    expect(found.filter((line) => !known.has(line)), "a control is cut, off the window or covered").toEqual([]);
    await context.close();
  });
}

test("every known fault still happens", () => {
  for (const k of KNOWN) expect(everFound.has(k.line), `"${k.line}" no longer happens: take it out of KNOWN`).toBe(true);
});
