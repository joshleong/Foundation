/**
 * The tall timeline and a new person's picture (2026-12-28, Josh: "the timeline interface … expand larger have icons and
 * small previews of the images or things that happened, people that joined or huddled"; "when people first login … offer
 * them some images or the ability to choose a profile photo from their desktop"), in a real browser and server:
 *
 *  - the design page draws every kind of stop, day and night, and the band narrow;
 *  - what the grid's own actions write (a note put on another, a pile turned and spread, a mode, a split, an archive, a
 *    wire) is each a line a person would recognise; a picture since removed still shows; expanded is remembered;
 *  - a new person who signs in is offered a picture once, never blocking the grid: a drawn one, a file, a dropped file.
 *
 * Evidence: docs/evidence/2026-12-28_delight-timeline/.
 */

import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-28_delight-timeline";
mkdirSync(SHOTS, { recursive: true });

/** a photo is on its way: the card goes when the server has it */
const gone = { timeout: 60_000 };
/** the PC these run on may be busy with other work: waits are long, and what is slow is said */
const SLOW = 60_000;
test.describe.configure({ timeout: 300_000 });
test.use({ actionTimeout: SLOW });
async function patient(context: BrowserContext, page: Page) {
  context.setDefaultTimeout(SLOW);
  page.on("requestfinished", async (r) => {
    const ms = r.timing().responseEnd;
    if (/\/api\//.test(r.url()) && (ms > 4000 || r.url().includes("photo-offer"))) console.log(`${Math.round(ms)} ms ${r.method()} ${new URL(r.url()).pathname}`);
  });
}

/** the grid's own actions, as its menus and pointers call them */
const act = <T>(page: Page, name: string, ...args: unknown[]) =>
  page.evaluate(async ([name, args]) => {
    const store = (await import(/* @vite-ignore */ "/src/state/store.ts" as string)) as Record<string, (...a: unknown[]) => unknown>;
    return store[name as string](...(args as unknown[]));
  }, [name, args] as const) as Promise<T>;

/** a picture of a printed ring on a bench, drawn */
const ring = (page: Page) =>
  page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 320;
    const g = c.getContext("2d")!;
    g.fillStyle = "hsl(32 30% 82%)";
    g.fillRect(0, 0, 480, 320);
    g.lineWidth = 52;
    g.strokeStyle = "hsl(200 45% 42%)";
    g.arc(240, 160, 92, 0, Math.PI * 2);
    g.stroke();
    return c.toDataURL("image/png").split(",")[1];
  });

for (const scheme of ["light", "dark"] as const) {
  const day = scheme === "light" ? "day" : "night";
  test(`the design page draws the story and the picture card, ${day}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: scheme, deviceScaleFactor: 2 });
    const p = await context.newPage();
    await patient(context, p);
    await p.goto("/#/design/floor");
    const demo = p.locator("[data-tl-story-demo]");
    await demo.scrollIntoViewIfNeeded();
    const band = demo.locator("[data-tl-band]");
    await expect(band).toHaveClass(/is-tall/, { timeout: SLOW });
    await expect(band.locator("[data-tl-stop]")).toHaveCount(20);
    await expect(band.locator('[data-tl-stop-now="true"]')).toHaveAttribute("data-tl-stop", "huddle");
    await expect(band.locator('[data-tl-stop="huddle"] .tl-faces > .face')).toHaveCount(4);
    // held back is said, and its words are nowhere in the page
    await expect(band.locator('[data-tl-stop="chat.answer"]')).toContainText("only Kai sees it");
    await settle(p, 700);
    await band.screenshot({ path: `${SHOTS}/01_tall-${day}.png` });
    const strip = band.locator("[data-tl-story]");
    for (const [k, left] of [["a", 0], ["b", 99_999]] as const) {
      await strip.evaluate((el, left) => el.scrollTo({ left }), left);
      await settle(p, 250);
      await strip.screenshot({ path: `${SHOTS}/02_stops-${k}-${day}.png` });
    }
    // the arrows walk the story; the stop pressed is where the playhead goes
    await band.locator('[data-tl-stop="huddle"] button').focus();
    await p.keyboard.press("ArrowRight");
    await expect(band.locator('[data-tl-stop-now="true"]')).toHaveAttribute("data-tl-stop", "huddle.join");
    await expect(band.locator('[data-tl-stop="huddle.join"] button')).toBeFocused();
    await band.locator("[data-tl-size]").click();
    await expect(strip).toHaveCount(0);
    await band.locator("[data-tl-size]").click();
    for (const w of [260, 400, 560]) {
      await band.evaluate((el, w) => (el.style.width = `${w}px`), w);
      await settle(p, 200);
      expect(await band.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${w}`).toBe(true);
    }
    const cards = p.locator("[data-photo-offer-demo]");
    await cards.scrollIntoViewIfNeeded();
    await cards.locator('[data-portrait="boat"]').first().click();
    await settle(p, 300);
    await cards.screenshot({ path: `${SHOTS}/03_picture-card-${day}.png` });
    await context.close();
  });
}

test("what a person does to a grid is told on the tall timeline, with what it looked like, and tall is remembered", async ({ browser }) => {
  const { context, page: p } = await person(browser, "Ada Rowe", "ada-story@normal.dev", "company", { deviceScaleFactor: 2 });
  await patient(context, p);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const board = ((await (await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Story ${Date.now().toString(36)}` } })).json()) as { id: string }).id;
  await p.goto(`/?board=${board}`);
  await waitLive(p);
  const sec = await p.evaluate(() => Object.keys((window as unknown as { __foundation: { getState(): { sections: object } } }).__foundation.getState().sections)[0]);
  const tool = async (name: string, data: object) => {
    const r = await context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
    expect(r.ok(), await r.text()).toBe(true);
    return ((await r.json()) as { result: { id: string } }).result;
  };
  await settle(p, 2300);
  const ids = [];
  for (const [title, markdown] of [["Brief", "# Fan shroud\n\n- wall 2 mm\n- PETG"], ["Decision", "3 mm at the root"], ["Clearance", "**1.5 mm** at the blade tip"]]) ids.push((await tool("add_note", { section: sec, title, markdown })).id);
  const file = ((await (await context.request.post(`${CLIENT}/api/files?board=${board}&name=ring.png`, { data: Buffer.from(await ring(p), "base64"), headers: { "content-type": "image/png" } })).json()) as { file: { id: string } }).file.id;
  const pic = (await tool("place_file", { file, section: sec })).id;
  await p.waitForFunction((id) => !!(window as unknown as { __foundation: { getState(): { media: Record<string, unknown> } } }).__foundation.getState().media[id], pic);
  await settle(p, 2300);
  const step = async (name: string, ...args: unknown[]) => {
    const r = await act(p, name, ...args);
    await settle(p, 2300); // the history keeps a burst every two seconds
    const t = Date.now();
    await context.request.get(`${CLIENT}/api/me`, { timeout: SLOW });
    if (Date.now() - t > 1500) console.log(`after ${name}: the server took ${Date.now() - t} ms to answer`);
    return r;
  };
  expect(await step("stackNote", ids[0], ids[1])).toBe(true);
  expect(await step("stackNote", ids[1], ids[2])).toBe(true);
  const top = (await step("turnPile", ids[2], 1)) as string;
  await step("spreadPile", top);
  await step("setSectionMode", sec, "free");
  await step("splitSection", sec, "v");
  await step("addLink", { from: { panel: ids[0], port: "out" }, to: { panel: ids[1], port: "in" } });
  await step("removeObject", pic);
  const other = await p.evaluate((sec) => Object.keys((window as unknown as { __foundation: { getState(): { sections: object } } }).__foundation.getState().sections).find((id) => id !== sec)!, sec);
  await step("archiveSection", other);

  const all = ((await (await context.request.get(`${CLIENT}/api/boards/${board}/timeline?from=0&to=${Date.now() + 1000}`, { timeout: SLOW })).json()) as { events: Array<{ kind: string; text: string; actor: { name: string; kind: string } }> }).events;
  const told = all.filter((e) => e.actor.name === "Ada Rowe" && e.kind !== "person.here").map((e) => e.text);
  console.log(told.join(" | "));
  for (const words of ["put “Decision” on “Brief”", "put “Clearance” on “Decision”", "turned a pile to “Decision”", "spread out a pile of 3 notes", "wired “Brief” to “Decision”"]) expect(told, words).toContain(words);
  expect(told.some((w) => /^set the section “.*” to Free$/.test(w))).toBe(true);
  expect(told.filter((w) => /^(moved|edited) /.test(w)), "a mode lays its cards out again: that is one act").toEqual([]);
  expect(told.some((w) => /^archived the section/.test(w))).toBe(true);
  expect(told.filter((w) => w.startsWith("put ") || w.startsWith("turned a pile") || w.startsWith("spread")), "one act, one event").toHaveLength(4);
  expect(told.filter((w) => w.startsWith("resized a ")), "nobody pulled a row or a column").toEqual([]);

  await p.mouse.move(4, 450);
  await p.keyboard.press("h");
  const band = p.locator("[data-tl-band]");
  await expect(band.locator("[data-tl-stop]")).toHaveCount(0);
  const low = (await band.boundingBox())!.height;
  await band.locator("[data-tl-size]").click();
  await expect(band.locator('[data-tl-stop="card.pile"]')).toHaveCount(3);
  // at now, the newest stop is the one in view
  await expect(band.locator('[data-tl-stop-now="true"]')).toBeInViewport({ ratio: 0.99 });
  // the picture isn't on the grid any more: it is shown as it was
  await expect(band.locator('[data-tl-stop="card.remove"] img')).toBeVisible({ timeout: SLOW });
  const tall = (await band.boundingBox())!;
  expect(tall.height).toBeGreaterThan(low + 120);
  // the grid's foot rises with it
  expect(await p.evaluate(() => getComputedStyle(document.body).getPropertyValue("--tl-foot"))).toBe(`${Math.round(tall.height)}px`);
  await settle(p, 900);
  await p.screenshot({ path: `${SHOTS}/10_grid-tall-night.png`, scale: "css" });
  await band.locator('[data-tl-stop="card.pile"] button').first().click();
  await expect(p.locator("[data-tl-banner]")).toBeVisible();
  await expect(band.locator('[data-tl-stop-now="true"]')).toContainText("put “Decision” on “Brief”");
  await settle(p, 900);
  // looking wrote nothing, and a short window keeps some grid
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 1280, height: 700 });
  await expect(band).toHaveClass(/is-short/);
  await settle(p, 400);
  expect((await band.boundingBox())!.height).toBeLessThan(330);
  await p.setViewportSize({ width: 1440, height: 900 });

  // the same person, another device, by day
  const twin = await person(browser, "Ada Rowe", "ada-story@normal.dev", board, { colorScheme: "light", deviceScaleFactor: 2 });
  await twin.page.mouse.move(4, 450);
  await twin.page.keyboard.press("h");
  await expect(twin.page.locator("[data-tl-band].is-tall [data-tl-story]")).toBeVisible({ timeout: SLOW });
  const theirs = twin.page.locator("[data-tl-band]");
  await expect(theirs.locator('[data-tl-stop="card.remove"] img')).toBeVisible({ timeout: SLOW });
  await settle(twin.page, 900);
  await twin.page.screenshot({ path: `${SHOTS}/10_grid-tall-day.jpg`, scale: "css", quality: 88 });
  await theirs.locator('[data-tl-stop="card.pile"] button').first().click();
  await settle(twin.page, 900);
  await theirs.screenshot({ path: `${SHOTS}/11_looking-back-day.png`, scale: "css" });
  await twin.context.close();
  expect(errors).toEqual([]);
  await context.close();
});

test("a new person is offered a picture once; it blocks nothing, and a drawn one, a file and a dropped one all work", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light", deviceScaleFactor: 2 });
  const who = { name: "Mei Tanaka", email: `mei-${Date.now().toString(36)}@normal.dev` };
  await context.request.post(`${CLIENT}/auth/dev`, { data: who, timeout: SLOW });
  const me = async () => ((await (await context.request.get(`${CLIENT}/api/me`)).json()) as { user: { photo?: string } }).user;
  const p = await context.newPage();
  await patient(context, p);
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto("/?arrive&board=company");
  const card = p.locator("[data-photo-offer]");
  await expect(card).toBeVisible({ timeout: SLOW });
  await expect(card).toContainText("Welcome, Mei");
  // the page behind still answers a press
  await p.mouse.click(20, 860);
  await expect(card).toBeVisible();
  await expect(card.locator("[data-photo-use]")).toBeDisabled();
  await card.locator('[data-portrait="cat"]').click();
  await expect(card.locator('[data-photo-preview="cat"]')).toBeVisible();
  await settle(p, 500);
  await p.screenshot({ path: `${SHOTS}/20_first-sign-in-day.jpg`, scale: "css", quality: 86 });
  await card.locator("[data-photo-use]").click();
  await expect(card).toHaveCount(0, gone);
  const drawn = (await me()).photo!;
  expect(drawn).toMatch(/^\/files\//);
  // the drawing arrived with its colours, not as unread tokens
  const got = await p.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    return { w: img.width, corner: [...g.getImageData(6, 6, 1, 1).data] };
  }, drawn);
  expect(got).toEqual({ w: 512, corner: [239, 200, 67, 255] });

  // once: signing in again does not ask again
  await p.goto("/?arrive&board=company&again=1");
  await waitLive(p);
  await settle(p, 2500);
  await expect(card).toHaveCount(0);

  // from the profile, with a file, then a dropped one; what isn't a picture says why
  const foot = p.locator("[data-me]");
  if (!(await foot.isVisible())) await p.keyboard.press("Control+b");
  await foot.click();
  await p.locator("[data-profile]").screenshot({ path: `${SHOTS}/21_profile-day.png` });
  await p.locator("[data-profile-pictures]").click();
  await card.locator('input[type="file"]').setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") });
  await expect(card.getByRole("alert")).toContainText("PNG, JPEG, WebP or GIF");
  await card.locator('input[type="file"]').setInputFiles({ name: "ring.png", mimeType: "image/png", buffer: Buffer.from(await ring(p), "base64") });
  await expect(card.locator('[data-photo-preview="file"] img')).toBeVisible();
  await card.locator("[data-photo-use]").click();
  await expect(card).toHaveCount(0, gone);
  const filed = (await me()).photo;
  expect(filed).not.toBe(drawn);
  await foot.click();
  await p.locator("[data-profile-pictures]").click();
  const drop = await p.evaluateHandle(async () => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    c.getContext("2d")!.fillRect(0, 0, 40, 64);
    const blob = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), "image/png"));
    const d = new DataTransfer();
    d.items.add(new File([blob], "dropped.png", { type: "image/png" }));
    return d;
  });
  await card.dispatchEvent("dragover", { dataTransfer: drop });
  await expect(card).toHaveClass(/is-over/);
  await card.dispatchEvent("drop", { dataTransfer: drop });
  await expect(card).toContainText("dropped.png");
  await card.locator("[data-photo-use]").click();
  await expect(card).toHaveCount(0, gone);
  expect((await me()).photo).not.toBe(filed);
  expect(errors).toEqual([]);
  await context.close();
});

test("skipped, it isn't asked again; someone who never signs in through the page is never asked", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark", hasTouch: true, deviceScaleFactor: 2 });
  await context.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ivo Marsh", email: `ivo-${Date.now().toString(36)}@normal.dev` }, timeout: SLOW });
  const p = await context.newPage();
  await patient(context, p);
  const card = p.locator("[data-photo-offer]");
  await p.goto("/?board=company");
  await waitLive(p);
  await settle(p, 1500);
  await expect(card).toHaveCount(0);
  await p.goto("/?arrive&board=company");
  await expect(card).toBeVisible({ timeout: SLOW });
  expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await settle(p, 500);
  await p.screenshot({ path: `${SHOTS}/22_first-sign-in-phone-night.png`, scale: "css" });
  await card.locator("[data-photo-skip]").click();
  await expect(card).toHaveCount(0);
  await p.goto("/?arrive&board=company&again=1");
  await waitLive(p);
  await settle(p, 2500);
  await expect(card).toHaveCount(0);
  await context.close();
});
