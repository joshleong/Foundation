/**
 * Reaching someone who isn't looking (docs/reach.md), in a real browser: Bob turns their phone on from Settings, closes
 * Foundation, and is told when Ada writes; Ada asks Bob into a huddle from its card and sees how it reached them; the
 * email's button brings Bob to that huddle.
 *
 * The push services and the mail service are this file's own server (playwright.config.ts, FOUNDATION_TEST_REACH_URL):
 * nothing leaves. A browser under test has no push service to subscribe to, so its answer is stood in for, and what a
 * push would do is asked of Chromium itself (`ServiceWorker.deliverPushMessage`): the worker, its question to the
 * server and the notification are the real ones. A real phone's lock screen isn't checked here.
 *
 * Pictures, day and night: docs/evidence/2026-12-24_chatform-reach/ (REACH_SHOTS=0 skips them).
 */

import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = process.env.REACH_SHOTS === "0" ? "" : fileURLToPath(new URL("../../../docs/evidence/2026-12-24_chatform-reach/", import.meta.url));
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}${name}.png` }); };

const ADDRESS = "https://fcm.googleapis.com/fcm/send/e2e-phone";
const pushes: string[] = [];
const mails: Array<{ to: string[]; subject: string; text: string; html: string }> = [];
let out: Server;
test.beforeAll(async () => {
  out = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const u = new URL(req.url!, "http://x");
      if (u.pathname === "/push") pushes.push(`${u.searchParams.get("to")} ${body.length} ${String(req.headers.authorization).slice(0, 8)}`);
      if (u.pathname === "/emails") mails.push(JSON.parse(body));
      res.writeHead(200, { "content-type": "application/json" }).end("{}");
    });
  });
  await new Promise<void>((done) => out.listen(Number(process.env.E2E_REACH_PORT), "127.0.0.1", done));
});
test.afterAll(() => void out.close());

// the slim headless browser reports notifications as blocked whatever it is granted; the whole one doesn't
test.use({ channel: "chromium" });

const post = (c: BrowserContext, path: string, data: unknown) => c.request.post(CLIENT + path, { data });

test("a phone with Foundation closed is told, and a huddle's invitation says how it arrived and leads back", async ({ browser }) => {
  test.setTimeout(240_000);
  const ada = await person(browser, "Ada Reach", "ada-reach@normal.dev", "company", { colorScheme: "light" });
  const bob = await person(browser, "Bob Reach", "bob-reach@normal.dev", "company", { colorScheme: "light", viewport: { width: 1200, height: 900 } });
  await bob.context.grantPermissions(["notifications"], { origin: CLIENT });
  await bob.context.addInitScript((address) => {
    const sub = { endpoint: address, options: {}, unsubscribe: async () => (localStorage.removeItem("e2e-sub"), true) } as unknown as PushSubscription;
    PushManager.prototype.subscribe = async function () { localStorage.setItem("e2e-sub", "1"); return sub; };
    PushManager.prototype.getSubscription = async function () { return localStorage.getItem("e2e-sub") ? sub : null; };
  }, ADDRESS);
  const bobId = ((await (await bob.context.request.get(CLIENT + "/api/me")).json()) as { user: { id: string } }).user.id;

  // Settings: this device, by a press on it
  await bob.page.goto(CLIENT + "/#/settings/notifications");
  await bob.page.reload();
  const row = bob.page.getByRole("radiogroup", { name: "Tell this device while Foundation is closed" });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.getByRole("radio", { name: "Tell me" }).click();
  await expect(bob.page.locator("[data-reach-here]")).toContainText("even while Foundation is closed. Signing out");
  await expect(bob.page.locator("[data-reach-remove]")).toHaveCount(1);
  await bob.page.locator("[data-reach-here]").scrollIntoViewIfNeeded();
  await settle(bob.page);
  await shot(bob.page, "settings-day");
  await bob.page.emulateMedia({ colorScheme: "dark" });
  await bob.page.evaluate(() => localStorage.setItem("foundation-night", "1"));
  await bob.page.reload();
  await expect(bob.page.locator("[data-reach-mail=ready]")).toBeVisible({ timeout: 30_000 });
  await bob.page.locator("[data-reach-here]").scrollIntoViewIfNeeded();
  await settle(bob.page);
  await shot(bob.page, "settings-night");
  await bob.page.locator("[data-reach-try]").click();
  await expect.poll(() => pushes.length).toBe(1);
  expect(pushes[0]).toBe(`${ADDRESS} 0 vapid t=`);

  // closed: no window, no socket
  await bob.page.close();
  await expect.poll(async () => ((await (await ada.context.request.get(CLIENT + "/api/chat")).json()) as { online: string[] }).online.includes(bobId), { timeout: 50_000 }).toBe(false); // a window that went without a word is found out by the socket's beat
  const { channel } = (await (await post(ada.context, "/api/chat/channels", { kind: "dm", members: [bobId] })).json()) as { channel: { id: string } };
  await post(ada.context, `/api/chat/channels/${channel.id}/messages`, { text: "The bearing is here, shall I press it in?" });
  await expect.poll(() => pushes.length, { timeout: 10_000 }).toBe(2);

  // what the push does on the device, by the browser's own hand
  const blank = await bob.context.newPage();
  await blank.goto(CLIENT + "/icons/foundation-192.png");
  const cdp = await bob.context.newCDPSession(blank);
  const reg = new Promise<string>((ok) => cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { const r = e.registrations.find((x) => x.scopeURL.startsWith(CLIENT)); if (r) ok(r.registrationId); }));
  // Chromium's own word that it displayed one. Asking `getNotifications()` as it goes up can make Chromium drop it from
  // that list for good though it was displayed (43 of 480 asked at once, none of 480 after this event).
  const shown: string[] = [];
  cdp.on("BackgroundService.backgroundServiceEventReceived", ({ backgroundServiceEvent: e }) => {
    const said = Object.fromEntries(e.eventMetadata.map((m) => [m.key, m.value]));
    if (e.eventName === "Notification displayed") shown.push(`${said.Title} | ${said.Body}`);
  });
  await cdp.send("BackgroundService.startObserving", { service: "notifications" });
  await cdp.send("BackgroundService.setRecording", { service: "notifications", shouldRecord: true });
  await cdp.send("ServiceWorker.enable");
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: CLIENT, registrationId: await reg, data: "" });
  await expect.poll(() => shown, { timeout: 15_000 }).toEqual(["Ada Reach wrote to you | The bearing is here, shall I press it in?"]);

  // a huddle on a grid: asked from its card, told at once by phone and by email
  const { id: board } = (await (await post(ada.context, "/api/boards", { name: "Reach review" })).json()) as { id: string };
  await post(ada.context, `/api/boards/${board}/tools/add_section`, { name: "Review", request_id: "reach-s" });
  const made = (await (await post(ada.context, `/api/boards/${board}/tools/open_huddle`, { section: "Review", name: "Design review", request_id: "reach-h" })).json()) as { result: { id: string } };
  await ada.page.goto(`${CLIENT}/?board=${board}&focus=${made.result.id}`);
  await waitLive(ada.page);
  const seat = ada.page.locator(`[data-huddle-invite="${bobId}"]`).first();
  await expect(seat).toBeVisible({ timeout: 30_000 });
  await seat.click();
  await expect.poll(() => mails.length, { timeout: 15_000 }).toBe(1);
  expect(mails[0].to).toEqual(["bob-reach@normal.dev"]);
  expect(mails[0].subject).toBe("Ada Reach is asking you into Design review");
  await expect(seat.locator(".together-word")).toHaveText("Emailed", { timeout: 15_000 });
  await settle(ada.page);
  await shot(ada.page, "invited-day");

  // the email itself, then its button
  const letter = await bob.context.newPage();
  await letter.setViewportSize({ width: 720, height: 620 });
  await letter.setContent(mails[0].html, { waitUntil: "domcontentloaded" });
  await shot(letter, "email");
  const link = await letter.getByRole("link", { name: "Join the huddle" }).getAttribute("href");
  expect(link).toBe(`${CLIENT}/?board=${board}&focus=${made.result.id}`);
  const back = await bob.context.newPage();
  await back.goto(link!);
  await waitLive(back);
  await expect(back.locator(`[data-object-id="${made.result.id}"], [data-panel-id="${made.result.id}"]`).first()).toBeVisible({ timeout: 30_000 });
  await settle(back);
  await shot(back, "back-in-the-huddle-night");

  // the same button on a phone that isn't signed in: signing in comes back to the huddle, and it can be joined there
  const phone = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true, colorScheme: "light", permissions: ["microphone", "camera"] });
  const pocket = await phone.newPage();
  await pocket.goto(`${link!}&fakecam`);
  await expect(pocket.locator("[data-panel-id], [data-obj-id]")).toHaveCount(0);
  await settle(pocket);
  await shot(pocket, "phone-signed-out");
  expect((await phone.request.post(`${CLIENT}/auth/dev`, { headers: { origin: CLIENT }, data: { name: "Bob Reach", email: "bob-reach@normal.dev" } })).ok()).toBe(true);
  await pocket.reload();
  await waitLive(pocket);
  const join = pocket.getByRole("button", { name: /^(Join|Start the huddle)$/ }).first();
  await expect(join).toBeInViewport({ timeout: 30_000 });
  await expect.poll(async () => (await join.boundingBox())!.height, { message: "a finger's height", timeout: 10_000 }).toBeGreaterThanOrEqual(43);
  await settle(pocket);
  await shot(pocket, "phone-huddle-day");
  await join.tap();
  await expect(pocket.getByRole("button", { name: /Leave/ }).first()).toBeInViewport({ timeout: 30_000 });
  // and out of it again, from the bar under the thumb
  const tray = pocket.locator("[data-huddle-tray]");
  await expect(tray.getByRole("button", { name: "Leave" })).toBeInViewport({ ratio: 1 });
  await expect(tray.getByRole("button", { name: /^(Mic|Mute|Unmute)/ })).toBeInViewport({ ratio: 1 });
  await expect(tray.getByRole("button", { name: /^Camera/ })).toBeInViewport({ ratio: 1 });
  await expect(pocket.locator("[data-hud-right] > :last-child")).toBeInViewport({ ratio: 1 }); // nothing pushed off the edge
  await settle(pocket);
  await shot(pocket, "phone-in-the-huddle-day");
  await tray.getByRole("button", { name: "Leave" }).tap();
  await expect(tray).toHaveCount(0);
  await phone.close();

  // the way out of the emails, from the email, in a browser that is signed in: its page says no origin, and it works
  await letter.goto(await letter.getByRole("link", { name: "Stop these emails" }).getAttribute("href").then((x) => x!));
  await letter.getByRole("button", { name: "Stop these emails" }).click();
  await expect(letter.getByText("Done. ChatForm won't email you.")).toBeVisible();
  expect((await (await bob.context.request.get(`${CLIENT}/api/chat/reach`)).json()).prefs.email).toBe(false);
  await ada.context.close();
  await bob.context.close();
});
