import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { waitLive } from "./helpers";

const shots = fileURLToPath(new URL("../../../docs/evidence/2026-12-30_chatform-windows/", import.meta.url));
const field = (p: Page) => p.locator('[data-chat-composer="channel"] textarea');
const shot = async (p: Page, name: string) => {
  mkdirSync(shots, { recursive: true });
  await p.screenshot({ path: shots + name + ".png", animations: "disabled" });
};

test("ChatForm opens in its own window, shares a draft and returns to a card in Foundation", async ({ page, context }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/chatform/index.html?rafshim");
  await expect(page.locator(".login-title")).toHaveText("ChatForm", { timeout: 25_000 });
  await expect(page.getByRole("button", { name: "Use your email" })).toBeVisible();
  await expect(page.locator("link[rel=manifest]")).toHaveAttribute("href", "/chatform.webmanifest");
  const manifest = await (await page.request.get("/chatform.webmanifest")).json();
  expect(manifest.start_url).toBe("/chatform/index.html#/chat");
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).ok()).toBeTruthy();
  const session = await page.context().newCDPSession(page);
  const app = await session.send("Page.getAppManifest");
  expect(app.errors.filter(e => e.critical)).toEqual([]);
  expect((await session.send("Page.getInstallabilityErrors")).installabilityErrors).toEqual([]);
  await session.detach();
  await shot(page, "01-login-day");
  await page.getByRole("button", { name: "Use your email" }).click();
  await page.locator(".login input[name=name]").fill("Kai Ponte");
  await page.locator(".login input[name=email]").fill("kai.gather@normal.dev");
  await expect(page.locator(".login-team input")).not.toBeChecked();
  await page.locator(".login form button[type=submit]").click();
  await expect(page.locator(".login")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator("[data-gather-save]")).toBeVisible();
  await page.locator('[data-gather-hair="1"]').click();
  await page.locator('[data-gather-hue="2"]').click();
  await page.locator('[data-gather-detail="glasses"]').click();
  await shot(page, "02-avatar-day");
  await page.locator("[data-gather-save]").click();
  await expect(page.locator("[data-gather-save]")).toHaveCount(0);
  await expect.poll(async () => (await (await page.request.get("/api/me")).json()).user?.photo).toBeTruthy();
  await expect(field(page)).toBeVisible();
  await expect(page.locator("[data-top-chat]")).toHaveCount(0);
  const hash = new URL(page.url()).hash;
  const desk = await context.newPage();
  await desk.goto("/" + hash);
  await expect(desk.locator("[data-chat-window]")).toHaveAttribute("href", "/chatform/index.html" + hash);
  await expect(field(desk)).toBeVisible();
  await field(desk).fill("Have a look at the new inlet");
  await expect(field(page)).toHaveValue("Have a look at the new inlet");
  await page.reload();
  await expect(field(page)).toHaveValue("Have a look at the new inlet");
  await expect(page.locator("[data-gather-save]")).toHaveCount(0);
  await page.getByRole("button", { name: "ChatForm team and account" }).click();
  await page.locator("[data-chat-profile]").click();
  await expect(page.locator('[data-gather-detail="glasses"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator("[data-gather-skip]").click();
  await desk.goto("/?board=company#/board");
  await waitLive(desk);
  for (const [name, args] of [
    ["add_section", { name: "Shop floor" }],
    ["add_note", { section: "Shop floor", title: "New inlet", markdown: "Leave room for the gasket." }],
  ] as const) {
    const res = await desk.request.post("/api/boards/company/tools/" + name, { data: { ...args, request_id: "gather-" + name } });
    expect(res.ok(), await res.text()).toBeTruthy();
  }
  const note = await desk.waitForFunction(() => {
    const w = window as unknown as { __foundation: { getState(): { notes: Record<string, { name: string; id: string }> } } };
    return Object.values(w.__foundation.getState().notes).find(n => n.name === "New inlet")?.id;
  });
  const id = await note.jsonValue();
  await field(page).fill("Have a look at the new inlet /?board=company&focus=" + id);
  await field(page).press("Enter");
  const preview = page.locator('[data-grid-reference="' + id + '"]').first();
  await expect(preview).toContainText("Note in Foundation");
  await preview.locator("[data-grid-preview]").click();
  await expect(preview).toContainText("Leave room for the gasket.");
  await shot(page, "03-preview-day");
  const [target] = await Promise.all([context.waitForEvent("page"), preview.locator("[data-card-copy-open]").click()]);
  await waitLive(target);
  const card = target.locator('[data-obj-id="' + id + '"] .frame-card').first();
  await expect(card).toBeVisible();
  await expect(card).toBeInViewport();
  await shot(target, "08-foundation-night");
  await expect(preview).toBeVisible();
  await target.close();
  await page.locator("[data-channel-head]").getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("button", { name: "Let Shiba listen" }).click();
  await expect(page.locator(".chat-listener-off")).toContainText("Shiba");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.locator(".chat-listener-note")).toContainText("Shiba");
  await field(page).fill("What changed?");
  await expect(page.locator(".chat-listener-note")).toContainText("Charges may apply");
  await shot(page, "04-question-day");
  await field(page).press("Enter");
  await expect(page.locator(".chat-msg", { hasText: "What changed?" }).locator("[data-thread-summary]").first()).toContainText("1 reply", { timeout: 20_000 });
  await page.setViewportSize({ width: 390, height: 820 });
  await expect(field(page)).toBeVisible();
  await shot(page, "05-phone-day");
  expect(await page.locator(".chat-strip").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBeTruthy();
  expect(errors).toEqual([]);
});

test("ChatForm at night and its install affordance", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/chatform/index.html#/chat");
  await expect(page.locator(".login-title")).toHaveText("ChatForm");
  await expect(page.getByRole("button", { name: "Use your email" })).toBeVisible();
  await expect(page.locator(".login-form")).toHaveCSS("opacity", "1");
  await shot(page, "06-login-night");
  await page.request.post("/auth/dev", { data: { name: "Jo Rivers", email: "jo.gather@normal.dev" } });
  await page.reload();
  await page.locator("[data-gather-skip]").click();
  await expect(field(page)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt: async () => window.dispatchEvent(new Event("appinstalled")),
  })));
  await page.locator("[data-install-chat]").click();
  await expect(page.locator("[data-install-chat]")).toHaveCount(0);
  await shot(page, "07-chat-night");
  await page.getByRole("button", { name: "ChatForm team and account" }).click();
  await expect(page.getByRole("dialog", { name: "Team and account" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out of Foundation and ChatForm" }).click();
  await expect(page.locator(".login-title")).toHaveText("ChatForm", { timeout: 20_000 });
});

test("the huddle keeps expressive side gestures in a row and in a camera tile", async ({ page }) => {
  test.setTimeout(100_000);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/?rafshim#/design/chat");
  const row = page.locator(".together-sample-frame").first();
  const welcome = page.locator(".chat-signin .gather-people").first();
  const call = page.locator(".hdemo-stage .hdock").first();
  const tile = call.locator(".huddle-tile:has(.together-limbs)").first();
  mkdirSync(shots, { recursive: true });
  for (const [part, name] of [[welcome, "09-welcome"], [row, "10-huddle-row"], [call, "11-camera"]] as const) {
    await expect(part).toBeVisible({ timeout: 35_000 });
    await part.screenshot({ path: shots + name + ".png", animations: "disabled" });
  }
  await expect(row.locator('[data-presence="here"] [data-pose="curl"]')).toHaveCount(1);
  await expect(row.locator('[data-presence="online"] [data-pose="low"] .together-palm').first()).toBeVisible();
  await expect(tile.locator(".together-palm")).toHaveCount(2);
  await expect(tile.locator('[data-part="pair"]')).toBeVisible();
  await expect(welcome.locator('[data-part="open"]')).toHaveCount(2);
  await expect(welcome.locator('[data-part="rest"]')).toHaveCount(3);
  expect((await call.boundingBox())!.width).toBeGreaterThan(450);
  const portrait = (await tile.locator(".together-stand").boundingBox())!;
  expect(portrait.height).toBeGreaterThan(portrait.width);
  for (const hand of await tile.locator(".together-palm").all()) {
    const box = (await hand.boundingBox())!;
    expect(box.y + box.height).toBeLessThan(portrait.y + portrait.height);
  }
  for (const hand of await welcome.locator(".together-palm").all()) {
    const b = (await hand.boundingBox())!;
    const w = (await welcome.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(w.x);
    expect(b.x + b.width).toBeLessThanOrEqual(w.x + w.width);
  }
  await expect(welcome.locator(".together-palm").first()).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(welcome.locator(".together-palm").first()).toHaveCSS("animation-name", "together-wrist");
});
