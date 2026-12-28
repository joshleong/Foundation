/**
 * Aiming a camera that can move, in a huddle, in a real browser (2026-12-22). Chromium's fake camera turns, tilts
 * and zooms as a gimbal webcam does, and what is read here is what that camera then says (`track.getSettings()`),
 * not what the page asked for.
 *  - Ada's camera can move: pointing at her own picture on the card brings up the camera's pill, and leaving it puts
 *    it away (2026-12-24); the keyboard reaches it too;
 *  - Aim stands beside Camera in the call tray; the arrows, the keyboard, a drag of her picture, zoom and Centre each
 *    move it, the way her mirrored picture says; the devices menu has the same;
 *  - the people in the tray's invite menu stand on its bottom edge;
 *  - with the camera off, and for Kai, whose camera can't move, there is no Aim.
 * Evidence: docs/evidence/2026-12-24_huddle-abstract/ (night for Ada, day for Kai).
 */

import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-24_huddle-abstract";
const OUT_SHOTS = "../../docs/evidence/2026-12-26_huddle-steady";

test.use({
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
  },
});
test.describe.configure({ mode: "serial" });

type At = { pan?: number; tilt?: number; zoom?: number };
const at = (p: Page) =>
  p.evaluate(() => {
    const v = (window as unknown as { __huddle: () => { local: MediaStream | null } | null }).__huddle();
    return (v?.local?.getVideoTracks()[0]?.getSettings() ?? {}) as At;
  });

let board = "";
let huddle = "";
let ada: { context: BrowserContext; page: Page };
let kai: { context: BrowserContext; page: Page };

async function signIn(browser: Browser, name: string, email: string, scheme: "dark" | "light", moves: boolean) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: scheme });
  const res = await context.request.post(`${CLIENT}/auth/dev`, { data: { name, email } });
  expect(res.ok(), await res.text()).toBeTruthy();
  await context.addInitScript(() => localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false })));
  // an ordinary webcam: the browser says nothing of movement
  if (!moves)
    await context.addInitScript(() => {
      const caps = MediaStreamTrack.prototype.getCapabilities;
      MediaStreamTrack.prototype.getCapabilities = function () {
        const { pan: _p, tilt: _t, zoom: _z, ...rest } = caps.call(this) as Record<string, unknown>;
        return rest as MediaTrackCapabilities;
      };
    });
  const page = await context.newPage();
  if (moves) await allowMoving(browser, page);
  return { context, page };
}

/** the person's Allow on "use and move your camera": Chromium's fake prompt allows the camera, never its movement */
async function allowMoving(browser: Browser, page: Page) {
  const one = await page.context().newCDPSession(page);
  const { targetInfo } = await one.send("Target.getTargetInfo");
  const all = await browser.newBrowserCDPSession();
  for (const permission of [{ name: "microphone" }, { name: "camera" }, { name: "camera", panTiltZoom: true }])
    await all.send("Browser.setPermission", { permission, setting: "granted", origin: CLIENT, browserContextId: targetInfo.browserContextId });
}

async function join(p: Page) {
  await p.goto(`/?rafshim&board=${board}`);
  await waitLive(p);
  await p.evaluate((i) => (window as unknown as { __foundation: { setState(x: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), huddle);
  await settle(p, 1200);
  await p.locator(`[data-obj-id="${huddle}"]`).getByRole("button", { name: /^(Join|Start the huddle)$/ }).click();
  await expect(p.locator("[data-huddle-tray]")).toBeVisible({ timeout: 15_000 });
}
const tray = (p: Page) => p.locator("[data-huddle-tray]");
/** the tray and whatever is open above it */
async function close(p: Page, name: string) {
  const all = (await Promise.all([tray(p), tray(p).locator(".huddle-tray-list")].map(async (x) => ((await x.count()) ? x.boundingBox() : null)))).filter((b) => b !== null);
  const x = Math.min(...all.map((b) => b.x)) - 12;
  const y = Math.min(...all.map((b) => b.y)) - 12;
  const right = Math.max(...all.map((b) => b.x + b.width)) + 12;
  const bottom = Math.min(900, Math.max(...all.map((b) => b.y + b.height)) + 12);
  await p.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x, y, width: right - x, height: bottom - y } });
}

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  ada = await signIn(browser, "Ada Test", "ada@normal.dev", "dark", true);
  const made = await ada.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Huddle camera ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  const opened = await ada.context.request.post(`${CLIENT}/api/boards/${board}/tools/open_huddle`, { data: { name: "Design huddle" } });
  const body = (await opened.json()) as { id?: string; result?: { id: string } };
  huddle = body.id ?? body.result!.id;
  kai = await signIn(browser, "Kai Test", "kai@normal.dev", "light", false);
  await join(ada.page);
  await join(kai.page);
});

test.afterAll(async () => {
  for (const x of [ada, kai]) await x?.context.close();
});

test("the people in the invite menu stand on its bottom edge", async () => {
  for (const p of [ada.page, kai.page]) {
    await tray(p).getByRole("button", { name: /^Invite/ }).first().click();
    const list = tray(p).locator(".huddle-tray-list");
    await expect(list.locator(".together-stand").first()).toBeVisible();
    await settle(p, 500);
    const floor = await list.evaluate((el) => el.getBoundingClientRect().bottom);
    for (const bottom of await list.locator(".together-stand").evaluateAll((all) => all.map((x) => x.getBoundingClientRect().bottom)))
      expect(Math.abs(bottom - floor)).toBeLessThan(2.5);
  }
  await settle(ada.page, 500);
  await close(ada.page, "01_tray-night");
  await close(kai.page, "01_tray-day");
  for (const p of [ada.page, kai.page]) await p.keyboard.press("Escape");
});

test("my own picture, pointed at, brings up the camera's pill", async () => {
  const p = ada.page;
  const own = p.locator(`[data-obj-id="${huddle}"] [data-huddle-tile="self"]`);
  const pill = own.locator("[data-camera-pill]");
  await expect(own.locator("video")).toBeVisible();
  await p.mouse.move(2, 2);
  await expect(pill).toHaveCSS("opacity", "0");
  await own.hover({ position: { x: 20, y: 20 } });
  await expect(pill).toHaveCSS("opacity", "1");
  await settle(p, 500);
  await own.screenshot({ path: `${SHOTS}/02_my-picture-pointed-at-night.png` });
  // all of it inside the picture
  const [frame, line] = [(await own.boundingBox())!, (await pill.boundingBox())!];
  expect(line.x).toBeGreaterThanOrEqual(frame.x);
  expect(line.x + line.width).toBeLessThanOrEqual(frame.x + frame.width);
  // in a call of two there is room for zoom as well
  await expect(pill.getByRole("button", { name: "Zoom in" })).toBeVisible();
  const before = await at(p);
  await pill.getByRole("button", { name: "Look left" }).click();
  await expect.poll(async () => (await at(p)).pan!).toBeGreaterThan(before.pan!);
  await pill.getByRole("button", { name: "Centre the camera" }).click();
  await p.mouse.move(2, 2);
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(pill).toHaveCSS("opacity", "0");
  await pill.getByRole("button", { name: "Look up" }).focus();
  await expect(pill).toHaveCSS("opacity", "1");
  await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  // a camera that can't move has none
  await expect(kai.page.locator(`[data-obj-id="${huddle}"] [data-huddle-tile="self"] video`)).toBeVisible();
  await expect(kai.page.locator("[data-camera-pill]")).toHaveCount(0);
});

test("pulled out on the grid, the pill folds over a small picture, opens over a large one, and covers the resize edge", async () => {
  const p = ada.page;
  const room = p.locator(`[data-obj-id="${huddle}"] .meeting-stack`);
  await room.getByRole("button", { name: "Drag my video to the grid" }).press("Enter");
  await p.getByText("Place on grid", { exact: true }).click();
  const flight = p.locator(".meeting-flight").filter({ has: p.locator('[data-meeting-portal="me"]') });
  const mine = flight.locator('[data-meeting-portal="me"]');
  const pill = flight.locator("[data-camera-pill]");
  const key = (name: string) => pill.getByRole("button", { name, exact: true });
  const width = async () => Math.round((await mine.boundingBox())!.width);
  // about a third of the huddle it came from
  const from = (await room.boundingBox())!.width;
  await expect.poll(width).toBe(Math.round(Math.min(360, Math.max(144, from * 0.36))));
  const look = async (name: string) => {
    await p.mouse.move(2, 2);
    await mine.hover({ position: { x: 60, y: 30 } });
    await settle(p, 500);
    const box = (await mine.boundingBox())!;
    await p.screenshot({ path: `${OUT_SHOTS}/${name}.png`, clip: { x: box.x - 90, y: box.y - 30, width: box.width + 180, height: box.height + 70 } });
  };
  await look("camera-pulled-out-night");
  // whatever of the pill lies over the video's edge is the pill's: no key there gives way to a resize
  const uncovered = () => pill.evaluate((el) => {
    const keys = [...el.querySelectorAll("button")].filter((b) => b.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    if (!keys.length) return ["no keys"];
    return keys.flatMap((b) => {
      const r = b.getBoundingClientRect();
      return [0.2, 0.5, 0.8].map((y) => document.elementFromPoint(r.left + r.width / 2, r.top + r.height * y)).filter((hit) => !b.contains(hit))
        .map((hit) => `${b.ariaLabel} is under ${hit?.className ?? "nothing"} at ${Math.round(r.left)},${Math.round(r.top)}`);
    });
  });
  const grip = flight.locator('.map-resize[data-dir="se"]');
  await grip.press("Home");
  await expect.poll(width).toBe(120);
  await look("camera-smallest-night");
  await expect(key("Aim the camera")).toBeVisible();
  await expect(key("Look left")).toBeHidden();
  await expect(key("Zoom in")).toBeHidden();
  expect((await pill.boundingBox())!.width).toBeLessThanOrEqual(120);
  await expect.poll(uncovered).toEqual([]);
  await key("Aim the camera").click();
  await expect(key("Look left")).toBeVisible();
  await expect(key("Zoom in")).toBeVisible();
  await settle(p, 500);
  await expect.poll(uncovered).toEqual([]);
  await key("Aim the camera").press("Escape");
  await expect(key("Look left")).toBeHidden();
  await grip.press("End");
  await expect.poll(width).toBe(480);
  await look("camera-largest-night");
  await expect(key("Aim the camera")).toBeHidden();
  for (const name of ["Look left", "Look up", "Look down", "Look right", "Zoom in", "Zoom out"]) await expect(key(name)).toBeVisible();
  await expect.poll(uncovered).toEqual([]);
  await mine.press("Enter");
  await p.getByText("Return to room", { exact: true }).click();
  await expect(flight).toHaveCount(0);
});

test("a camera that can move is aimed from the tray", async () => {
  const p = ada.page;
  const start = await at(p);
  expect(typeof start.pan, `the fake camera moves: ${JSON.stringify(start)}`).toBe("number");
  await tray(p).locator("[data-huddle-aim]").click();
  const aim = tray(p).locator("[data-camera-aim]");
  await expect(aim).toBeVisible();
  await settle(p, 600);
  await close(p, "03_aiming-night");
  await p.screenshot({ path: `${SHOTS}/03_aiming-on-the-grid-night.png` });

  await aim.getByRole("button", { name: "Centre the camera" }).click();
  await settle(p, 300);
  const mid = await at(p);
  // her picture is mirrored: its left is the camera's right, so looking left pans up in number
  await aim.getByRole("button", { name: "Look left" }).click();
  await expect.poll(async () => (await at(p)).pan!).toBeGreaterThan(mid.pan!);
  await aim.getByRole("button", { name: "Look right" }).click();
  await expect.poll(async () => (await at(p)).pan!).toBe(mid.pan!);
  await aim.getByRole("button", { name: "Look up" }).click();
  await expect.poll(async () => (await at(p)).tilt!).toBeGreaterThan(mid.tilt!);

  // the keyboard, on the picture
  const picture = aim.getByRole("application");
  await picture.focus();
  await p.keyboard.press("ArrowDown");
  await expect.poll(async () => (await at(p)).tilt!).toBe(mid.tilt!);

  // held, an arrow keeps going until it is let go
  const left = (await aim.getByRole("button", { name: "Look left" }).boundingBox())!;
  await p.mouse.move(left.x + left.width / 2, left.y + left.height / 2);
  await p.mouse.down();
  await p.waitForTimeout(900);
  await p.mouse.up();
  await settle(p, 200);
  const held = (await at(p)).pan!;
  expect(held - mid.pan!).toBeGreaterThan(15); // more than the one press's 15
  await p.waitForTimeout(400);
  expect((await at(p)).pan).toBe(held);
  await aim.getByRole("button", { name: "Centre the camera" }).click();
  await expect.poll(async () => (await at(p)).pan!).toBe(mid.pan!);

  // the picture follows the pointer: dragged right, the camera looks to the picture's left
  const box = (await picture.boundingBox())!;
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 12 });
  await p.mouse.up();
  await expect.poll(async () => (await at(p)).pan!).toBeGreaterThan(mid.pan!);

  for (let i = 0; i < 4; i++) await aim.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(async () => (await at(p)).zoom!).toBeGreaterThan(mid.zoom!);
  await settle(p, 300);
  await close(p, "04_aimed-and-zoomed-night");
});

test("the devices menu aims it too, and says the same", async () => {
  const p = ada.page;
  const zoomed = await tray(p).getByLabel("Zoom", { exact: true }).textContent();
  // folded away, the tray leaves the card's own controls clear
  await tray(p).locator("[data-huddle-aim]").click();
  await expect(tray(p).locator("[data-camera-aim]")).toHaveCount(0);
  await settle(p, 400);
  await p.locator(`[data-obj-id="${huddle}"] [data-huddle-devices]`).click();
  const pop = p.getByRole("dialog", { name: "Devices" });
  await expect(pop.locator("[data-camera-pill]")).toBeVisible();
  // every row in sight, nothing to scroll for
  expect(await pop.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  expect(await pop.getByLabel("Zoom", { exact: true }).textContent()).toBe(zoomed);
  await settle(p, 400);
  await pop.screenshot({ path: `${SHOTS}/05_devices-night.png` });
  await pop.getByRole("combobox", { name: "Microphone" }).click();
  await settle(p, 400);
  await p.screenshot({ path: `${SHOTS}/05_devices-choosing-night.png` });
  await p.keyboard.press("Escape");
  await expect(pop).toBeVisible(); // Escape closes the list first
  await p.keyboard.press("Escape");
});

test("off the grid, the corner tray aims it still", async () => {
  const p = ada.page;
  await p.evaluate(() => (window.location.hash = "#/chat"));
  await expect(tray(p)).toHaveCount(1); // the docked one has sunk back
  await expect(tray(p)).toHaveClass(/is-floating/);
  await tray(p).locator("[data-huddle-aim]").click();
  await settle(p, 600);
  await close(p, "06_off-the-grid-night");
  await p.evaluate(() => (window.location.hash = "#/"));
  await expect(tray(p)).toHaveCount(1);
  await expect(tray(p)).toHaveClass(/is-docked/);
});

test("camera off, or one that can't move: no Aim", async () => {
  await expect(tray(kai.page).locator("[data-huddle-aim]")).toHaveCount(0);
  await tray(ada.page).locator("[data-huddle-aim]").click();
  await expect(tray(ada.page).locator("[data-camera-aim]")).toBeVisible();
  await tray(ada.page).locator('[data-huddle-device="cam"]').click();
  await expect(tray(ada.page).locator("[data-huddle-aim]")).toHaveCount(0);
  await expect(tray(ada.page).locator("[data-camera-aim]")).toHaveCount(0);
});

test("the specimens, day and night", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const x = await signIn(browser, "Ada Test", "ada@normal.dev", scheme, true);
    await x.page.goto("/?rafshim#/design/chat");
    const day = scheme === "light" ? "day" : "night";
    for (const [name, label] of [["people-at-the-foot", "two in the call, one invited, one coming, one who can't now"], ["follow-me", "an Insta360 Link in the desktop app, following"]]) {
      const one = x.page.getByLabel(`Call tray: ${label} (design)`);
      await one.scrollIntoViewIfNeeded({ timeout: 30_000 });
      if (name === "people-at-the-foot") await one.evaluate((el) => (el.style.height = "340px"));
      if (name === "people-at-the-foot") await one.getByRole("button", { name: /^Invite/ }).first().click();
      await settle(x.page, 600);
      // side by side, inside the menu: shoulders overlap, faces never do
      if (name === "people-at-the-foot") {
        const menu = (await one.locator(".huddle-tray-list").boundingBox())!;
        const seats = await one.locator(".together-stand").evaluateAll((all) => all.map((s) => s.getBoundingClientRect()).map((b) => [b.left, b.right, b.width]));
        expect(seats.length).toBe(7);
        seats.forEach(([left, right, width], i) => {
          expect(left).toBeGreaterThanOrEqual(menu.x);
          expect(right).toBeLessThanOrEqual(menu.x + menu.width);
          if (i) expect(left - seats[i - 1][0]).toBeGreaterThan(width * 0.6);
        });
      }
      await one.screenshot({ path: `${SHOTS}/10_specimen-${name}-${day}.png` });
    }
    await x.context.close();
  }
});
