/**
 * Recorded loops in a real browser against the real server (packages/protocol/src/loops.ts, src/panels/RecordedPage.tsx,
 * src/lib/loops.ts):
 *
 *  - an agent's tool gives a page card its recording, and the page isn't loaded: not by the tool, not by looking at it;
 *  - a person's press loads it under the recording, Escape brings the recording back, and the page is let go;
 *  - a page that doesn't answer leaves the recording playing, and the card says why;
 *  - a video laid as a loop is bare and silent; of many on the screen only a few play, and far away none do;
 *  - someone who asks for less motion gets the still, and a press to play it;
 *  - the design page draws every state, day and night.
 *
 * The page is made up. Evidence: docs/evidence/2026-12-23_page-loops/.
 */

import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { LOOPS_AT_ONCE } from "../src/lib/loopPolicy";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-23_page-loops";
const PAGE = "http://line.example.test/";
const HTML = `<!doctype html><title>Sample line</title><body style="margin:0;font:18px system-ui;background:#f4f2ec;color:#23211c"><h1 style="padding:24px">Sample assembly line, live</h1>`;
const design = (name: string) => readFileSync(new URL(`../src/design/${name}`, import.meta.url));
const night = (scheme: string) => (scheme === "light" ? "day" : "night");

let board = "";
let card = "";
let bare = "";
let small = "";
const post = async (ctx: BrowserContext, path: string, data: unknown, headers: Record<string, string> = {}) => {
  const r = await ctx.request.post(`${CLIENT}${path}`, { data, headers });
  expect(r.ok(), `${path}: ${await r.text()}`).toBe(true);
  return r.json();
};
const tool = async (ctx: BrowserContext, name: string, data: object) => ((await post(ctx, `/api/boards/${board}/tools/${name}`, data)) as { result: { id: string } }).result;
const upload = async (ctx: BrowserContext, name: string, type: string) => {
  const got = (await post(ctx, `/api/files?board=${board}&name=${name}`, design(name), { "content-type": type })) as { id?: string; file?: { id: string } };
  return got.id ?? got.file!.id;
};
const open = async (ctx: BrowserContext, old?: Page) => {
  await old?.close();
  const page = await ctx.newPage();
  await page.goto(`/?board=${board}`);
  await waitLive(page);
  return page;
};
const snap = async (page: Page, to: object) => {
  await page.evaluate((to) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { ...to, nonce: Math.random() } }), to);
  await settle(page, 1800);
};
/** how wide each loop on the screen is drawn */
const widths = (page: Page) => page.locator("[data-loop]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight).map((r) => r.width));
/** Ctrl and the wheel, a little at a time, until the loops on the screen are as asked */
const zoomUntil = async (page: Page, by: number, done: (widths: number[]) => boolean) => {
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  for (let n = 0; n < 24 && !done(await widths(page)); n++) {
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, by);
    await page.keyboard.up("Control");
    await settle(page, 350);
  }
  expect(done(await widths(page)), `loops drawn ${(await widths(page)).map(Math.round)}`).toBe(true);
};
const videos = (page: Page) => page.evaluate(() => [...document.querySelectorAll("video")].map((v) => ({ playing: !v.paused, muted: v.muted })));

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const { context } = await person(browser, "Admin", "admin@normal.dev");
  board = ((await post(context, "/api/boards", { name: `Loops ${Date.now().toString(36)}` })) as { id: string }).id;
  for (const name of ["Apps", "Film", "Many", "Cards"]) await tool(context, "add_section", { name });
  const [file, still] = [await upload(context, "loop-specimen.webm", "video/webm"), await upload(context, "loop-specimen.webp", "image/webp")];
  card = (await tool(context, "add_panel", { section: "Apps", panel: "app", name: "Sample line", url: PAGE, w: 720, h: 480 })).id;
  await tool(context, "set_page_loop", { card, file, still, recorded: "2026-12-23T12:00:00Z" });
  // beside a note the page is a card with its own bar, not the whole section
  await tool(context, "add_note", { section: "Cards", title: "Sample line", markdown: "Made-up data." });
  small = (await tool(context, "add_panel", { section: "Cards", panel: "app", name: "Sample line", url: PAGE, w: 640, h: 420 })).id;
  await tool(context, "set_page_loop", { card: small, file, still, recorded: "2026-12-23T12:00:00Z" });
  bare = (await tool(context, "place_file", { file, still, loop: true, section: "Film", w: 1200, h: 360 })).id;
  for (let n = 0; n < LOOPS_AT_ONCE + 2; n++) await tool(context, "place_file", { file, still, loop: true, section: "Many", w: 480, h: 200 });
  await context.close();
});

for (const scheme of ["light", "dark"] as const)
  test(`a page rests on its recording, opens on a press, and says why when it can't: ${night(scheme)}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const { context, page: first } = await person(browser, "Admin", "admin@normal.dev", board, { deviceScaleFactor: 2, colorScheme: scheme });
    let asked = 0;
    let down = false;
    await context.route(`${PAGE}**`, async (r) => {
      asked++;
      if (down) return r.abort();
      if (r.request().isNavigationRequest()) await new Promise((k) => setTimeout(k, 1500));
      return r.fulfill({ contentType: "text/html", body: HTML, headers: { "access-control-allow-origin": "*" } });
    });
    const page = await open(context, first);
    const at = page.locator(`[data-obj-id="${card}"]`).first();
    const rec = at.locator("[data-recorded]");
    const use = at.locator("[data-recorded-use]");
    const press = rec.locator("[data-loop-press]");
    const shot = async (name: string, of = at) => {
      const b = (await of.boundingBox())!;
      const [x, y] = [Math.max(0, b.x - 20), Math.max(0, b.y - 20)];
      await page.screenshot({ path: `${SHOTS}/${name}-${night(scheme)}.png`, clip: { x, y, width: Math.min(1440 - x, b.width + 40), height: Math.min(900 - y, b.height + 40) } });
    };
    const away = () => page.mouse.move(700, 5);

    // at rest: the recording, marked as one, and no page
    await snap(page, { kind: "object", id: card });
    await away();
    await expect(rec).toHaveAttribute("data-recorded", "rest");
    await expect(rec.locator("[data-loop]")).toHaveAttribute("data-loop", "playing", { timeout: 15_000 });
    await expect(use).toContainText(/Recorded .*23.* · press to use it live/);
    await expect(press).toHaveCSS("opacity", "0");
    expect((await videos(page)).every((v) => v.muted)).toBe(true);
    expect([asked, await page.locator("iframe").count()]).toEqual([0, 0]);
    await shot("rest");

    // under the pointer: pause, and still no page
    await use.hover();
    await expect(press).toHaveCSS("opacity", "1");
    await settle(page, 300);
    await shot("hover");
    expect(asked).toBe(0);

    // pressed: the recording stays until the page has come
    await use.click();
    await expect(rec).toHaveAttribute("data-recorded", "opening");
    await expect(page.locator("iframe")).toHaveCount(1);
    await shot("opening");
    await expect(rec).toHaveAttribute("data-recorded", "live", { timeout: 15_000 });
    await settle(page, 600);
    await shot("live");

    // left: the recording at once, and the page is let go a little later
    await page.keyboard.press("Escape");
    await expect(rec).toHaveAttribute("data-recorded", "rest");
    await expect(page.locator("iframe")).toHaveCount(0, { timeout: 15_000 });

    // by the keyboard, and nothing answers: the recording plays on, and the card says why
    down = true;
    await use.focus();
    await page.keyboard.press("Enter");
    await expect(rec).toHaveAttribute("data-recorded", "failed", { timeout: 15_000 });
    await expect(use).toContainText("line.example.test didn't answer");
    await expect(page.locator("iframe")).toHaveCount(0);
    await away();
    await settle(page, 400);
    await shot("unreachable");

    // a video laid as a loop: only the moving picture
    await snap(page, { kind: "object", id: bare });
    await away();
    const film = page.locator(`[data-obj-id="${bare}"]`);
    await expect(film.locator("[data-loop]")).toHaveAttribute("data-loop", "playing", { timeout: 15_000 });
    await settle(page, 400);
    await shot("bare", film.locator("[data-loop]"));

    // a page that shares its section: its name is on its bar, and the recording is under it
    await snap(page, { kind: "object", id: small });
    await away();
    const one = page.locator(`.frame-card:has([data-recorded])`).filter({ has: page.locator(".frame-header") });
    await expect(one.locator("[data-loop]")).toHaveAttribute("data-loop", "playing", { timeout: 15_000 });
    const [bar, face] = [(await one.locator(".frame-header").boundingBox())!, (await one.locator("[data-loop]").boundingBox())!];
    expect(face.y, "the recording starts under the bar").toBeGreaterThanOrEqual(bar.y + bar.height - 1);
    await settle(page, 400);
    await shot("card", one);
    await context.close();
  });

test("far away, every loop is its still", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    // a small window, because zooming out stops where the whole grid shows
    const { context, page: first } = await person(browser, "Admin", "admin@normal.dev", board, { viewport: { width: 860, height: 540 }, deviceScaleFactor: 2, colorScheme: scheme });
    const page = await open(context, first);

    await snap(page, { kind: "all" });
    await zoomUntil(page, 60, (w) => w.length > 0 && Math.max(...w) < 160);
    await page.mouse.move(430, 5);
    await expect(page.locator('[data-loop="playing"]')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator("video")).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/far-${night(scheme)}.png` });
    await context.close();
  }
});

test("of many loops on the screen, only a few play", async ({ browser }) => {
  const { context, page: first } = await person(browser, "Admin", "admin@normal.dev", board, { viewport: { width: 2000, height: 1300 } });
  const page = await open(context, first);
  const id = await page.evaluate(() => Object.values((window as unknown as { __foundation: { getState(): { sections: Record<string, { id: string; name: string }> } } }).__foundation.getState().sections).find((s) => s.name === "Many")!.id);
  await snap(page, { kind: "section", id });
  // more on the screen, and wide enough, than may play
  const enough = (w: number[]) => w.filter((x) => x >= 210).length > LOOPS_AT_ONCE;
  if (!enough(await widths(page))) await zoomUntil(page, (await widths(page)).length > LOOPS_AT_ONCE ? -40 : 40, enough);
  await expect(page.locator('[data-loop="playing"]')).toHaveCount(LOOPS_AT_ONCE, { timeout: 20_000 });
  await settle(page, 1500);
  expect((await videos(page)).filter((v) => v.playing).length).toBe(LOOPS_AT_ONCE);
  await context.close();
});

test("someone who asks for less motion gets the still, and a press to play it", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const { context, page: first } = await person(browser, "Admin", "admin@normal.dev", board, { deviceScaleFactor: 2, colorScheme: scheme, reducedMotion: "reduce" });
    const page = await open(context, first);
    await snap(page, { kind: "object", id: card });
    await page.mouse.move(700, 5);
    const rec = page.locator(`[data-obj-id="${card}"]`).first().locator("[data-recorded]");
    await expect(rec.locator("[data-loop]")).toHaveAttribute("data-loop", "still");
    await expect(rec.locator("[data-loop-press]")).toHaveCSS("opacity", "1");
    expect(await videos(page)).toEqual([]);
    const b = (await page.locator(`[data-obj-id="${card}"]`).first().boundingBox())!;
    await page.screenshot({ path: `${SHOTS}/less-motion-${night(scheme)}.png`, clip: { x: Math.max(0, b.x), y: Math.max(0, b.y), width: Math.min(1400, b.width), height: Math.min(860, b.height) } });
    await rec.locator("[data-loop-press]").click();
    await expect(rec.locator("[data-loop]")).toHaveAttribute("data-loop", "playing");
    await context.close();
  }
});

test("the design page draws every state, day and night", async ({ browser }: { browser: Browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({ viewport: { width: 1840, height: 1100 }, deviceScaleFactor: 2, colorScheme: scheme });
    await context.request.post(`${CLIENT}/auth/dev`, { data: { name: "Admin", email: "admin@normal.dev" } });
    const page = await context.newPage();
    await page.goto("/#/design/cards");
    const demos = page.locator("[data-loop-specimen]");
    await expect(demos).toHaveCount(7, { timeout: 30_000 });
    await demos.first().scrollIntoViewIfNeeded();
    await settle(page, 1500);
    const tiny = await demos.evaluateAll((els) => els.flatMap((el) => [...el.querySelectorAll<HTMLElement>(".recorded-pill span, .loop-press")].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 11).map((e) => e.textContent)));
    expect(tiny, "words under 11 px").toEqual([]);
    for (const [n, row] of [demos.first(), demos.nth(4)].entries()) {
      await row.scrollIntoViewIfNeeded();
      await settle(page, 1500);
      for (const still of await row.locator("xpath=..").locator(".f-prog-img").all()) await expect(still).toHaveCSS("opacity", "1");
      await row.locator("xpath=..").screenshot({ path: `${SHOTS}/design-${n + 1}-${night(scheme)}.png` });
    }
    await context.close();
  }
});
