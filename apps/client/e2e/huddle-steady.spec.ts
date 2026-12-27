/**
 * A huddle keeps its picture through a zoom (2026-12-26, Josh: "when zooming out it should progressively keep an image of
 * the huddle stable, there still some stability issues with it not in a huddle as well"). From full size to a tenth, the
 * same people stand in the same places on the card: before anyone has started it, in a call, and watching one from outside.
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, waitLive } from "./helpers";

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] } });

const shots = process.env.HUDDLE_SHOTS;
const ZOOMS = [1, 0.7, 0.52, 0.44, 0.3, 0.2, 0.1];

/** the camera, with the card in the middle of the screen */
async function zoomTo(page: Page, id: string, scale: number) {
  await page.evaluate(({ id, scale }) => {
    const el = document.querySelector(`[data-obj-id="${id}"] .huddle-body`)!.getBoundingClientRect();
    const view = document.querySelector(".grid-viewport")!.getBoundingClientRect();
    const m = new DOMMatrix((document.querySelector(".grid-viewport .world") as HTMLElement).style.transform);
    const x = (el.left + el.width / 2 - view.left - m.e) / m.a, y = (el.top + el.height / 2 - view.top - m.f) / m.a;
    (window as unknown as { __foundation: { setState(x: object): void } }).__foundation.setState({
      snapRequest: { kind: "view", scale, x: view.width / 2 - x * scale, y: view.height / 2 - y * scale, nonce: Math.random() },
    });
  }, { id, scale });
  await expect.poll(() => page.evaluate(() => new DOMMatrix((document.querySelector(".grid-viewport .world") as HTMLElement).style.transform).a)).toBeCloseTo(scale, 2);
  await page.waitForTimeout(700);
}

/** everyone drawn on the card, and where, as shares of the card */
const people = (page: Page, id: string) => page.evaluate((id) => {
  const card = document.querySelector(`[data-obj-id="${id}"] .huddle-body`)!;
  const box = card.getBoundingClientRect();
  return [...card.querySelectorAll<HTMLElement>(".together-seat, .huddle-tile")]
    .filter((el) => el.checkVisibility({ opacityProperty: true }) && !el.closest(".huddle-tile")?.parentElement?.closest(".huddle-tile"))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return [r.left - box.left, r.top - box.top, r.width, r.height].map((v, i) => Math.round((v / (i % 2 ? box.height : box.width)) * 100));
    });
}, id);

async function through(page: Page, id: string, name: string) {
  const seen: number[][][] = [];
  for (const z of ZOOMS) {
    await zoomTo(page, id, z);
    if (shots) {
      mkdirSync(shots, { recursive: true });
      const b = (await page.locator(`[data-obj-id="${id}"] .huddle-body`).boundingBox())!;
      await page.screenshot({ path: `${shots}/${name}-${String(Math.round(z * 100)).padStart(3, "0")}.png`, clip: { x: Math.max(0, b.x - 12), y: Math.max(0, b.y - 12), width: Math.min(1400, b.width + 24), height: Math.min(880, b.height + 24) } });
    }
    seen.push(await people(page, id));
  }
  for (const [i, z] of ZOOMS.entries()) {
    console.log(name, z, JSON.stringify(seen[i]));
    expect.soft(seen[i].length, `${name} at ${z}: the same people`).toBe(seen[0].length);
    seen[i].forEach((r, p) => r.forEach((v, k) => expect.soft(Math.abs(v - (seen[0][p]?.[k] ?? 999)), `${name} at ${z}: person ${p} stays`).toBeLessThanOrEqual(2)));
  }
}

for (const scheme of ["light", "dark"] as const) {
  const look = { colorScheme: scheme, reducedMotion: "reduce" } as const;
  const open = async (page: Page, board: string, id: string) => {
    await page.goto(`/?rafshim&board=${board}`);
    await waitLive(page);
    await expect(page.locator(`[data-obj-id="${id}"] .huddle-body`)).toBeAttached();
    await zoomTo(page, id, 1);
  };
  const make = async (context: BrowserContext, name: string) => {
    const { id: board } = await (await context.request.post(CLIENT + "/api/boards", { data: { name } })).json();
    const { result } = await (await context.request.post(`${CLIENT}/api/boards/${board}/tools/open_huddle`, { data: { name: "Airform design review" } })).json();
    return { board, id: result.id as string };
  };

  test(`before anyone starts it, its people keep their places from full size to a tenth, ${scheme}`, async ({ browser }) => {
    const ada = await person(browser, "Ada Test", "ada@normal.dev", "company", look);
    try {
      const { board, id } = await make(ada.context, "Quiet huddle " + scheme);
      await open(ada.page, board, id);
      await expect(ada.page.locator(`[data-obj-id="${id}"] .together-seat`).first()).toBeVisible();
      await through(ada.page, id, `quiet-${scheme}`);
    } finally {
      await ada.context.close();
    }
  });

  test(`in a call, and watching one, the people keep their places from full size to a tenth, ${scheme}`, async ({ browser }) => {
    test.setTimeout(150_000);
    const ada = await person(browser, "Ada Test", "ada@normal.dev", "company", look);
    const kai = await person(browser, "Kai Test", "kai@normal.dev", "company", look);
    try {
      const { board, id } = await make(ada.context, "Live huddle " + scheme);
      await Promise.all([open(ada.page, board, id), open(kai.page, board, id)]);
      await ada.page.locator(`[data-obj-id="${id}"]`).getByRole("button", { name: "Start the huddle" }).click();
      await expect(ada.page.locator('[data-huddle-tile="self"] video')).toBeVisible({ timeout: 15_000 });
      await expect(kai.page.locator('[data-huddle-tile="Ada Test"] video')).toBeVisible({ timeout: 15_000 });
      await through(ada.page, id, `joined-${scheme}`);
      await through(kai.page, id, `watching-${scheme}`);
    } finally {
      await Promise.all([ada.context.close(), kai.context.close()]);
    }
  });
}
