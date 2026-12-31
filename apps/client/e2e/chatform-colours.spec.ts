import { expect, test, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";

const shots = fileURLToPath(new URL("../../../docs/evidence/2026-12-30_chatform-palette/", import.meta.url));

async function figuresReady(page: Page) {
  await page.locator(".gather-people .together-clay").first().evaluate(async layer => {
    const src = getComputedStyle(layer, "::after").backgroundImage;
    const sheet = new Image();
    sheet.src = src.slice(5, -2);
    await Promise.all([document.fonts.ready, sheet.decode()]);
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

test("team card, portrait palette and gesture colours in the design gallery", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/?rafshim#/design/chat");
  const choice = page.locator(".chat-team-choice").first();
  await expect(choice).toBeVisible({ timeout: 45_000 });
  const swatches = page.locator(".gather-design [data-gather-hue]");
  await expect(swatches).toHaveCount(8);
  const group = page.locator(".chat-signin .gather-people").first();
  await expect(group).toBeVisible();
  const coats = await group.locator('[data-part="face"]').evaluateAll(es => es.map(e => getComputedStyle(e).backgroundColor));
  expect(new Set(coats).size).toBe(5);
  await swatches.last().click();
  await expect(swatches.last()).toHaveAttribute("aria-pressed", "true");
  await choice.click();
  await expect(choice.getByRole("checkbox")).toBeChecked();
  await figuresReady(page);
  await page.locator(".hdemo-stage .hdock").first().screenshot({ path: shots + "Call.png" });
  await page.locator(".together-sample-frame").first().screenshot({ path: shots + "Invitation.png" });
  await page.locator(".gather-design").first().screenshot({ path: shots + "Portrait.png" });
});

test("the whole team card works with a pointer and keyboard, with no change until sign-in", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 720, height: 790 }, deviceScaleFactor: 2, colorScheme: "light", reducedMotion: "reduce" });
  try {
    const page = await ctx.newPage();
    await page.goto("/chatform/index.html#/chat");
    const card = page.locator(".chat-team-choice");
    const box = card.getByRole("checkbox", { name: "Join the Form Industries team" });
    await expect(box).toBeVisible({ timeout: 35_000 });
    await expect(box).not.toBeChecked();
    await figuresReady(page);
    await expect(page.locator(".login-form")).toHaveCSS("opacity", "1");
    await page.screenshot({ path: shots + "Sign-in.png" });
    await card.click({ position: { x: 49, y: 45 } });
    await expect(box).toBeChecked();
    await expect(card.locator("path")).toHaveCSS("stroke-dashoffset", "0px");
    await page.screenshot({ path: shots + "Join.png" });
    await page.keyboard.press("Space");
    await expect(box).not.toBeChecked();
    await expect(card).toHaveCSS("outline-style", "solid");
    expect(await page.evaluate(() => localStorage.getItem("chatform-server"))).toBeNull();
    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload();
    await expect(box).toBeVisible();
    await box.check();
    await expect(box).toBeChecked();
    await figuresReady(page);
    await page.screenshot({ path: shots + "Night.png" });
    await page.setViewportSize({ width: 360, height: 690 });
    await expect(card).toBeInViewport();
    await expect(page.getByRole("button", { name: "Use your email" })).toBeInViewport();
    await page.screenshot({ path: shots + "Phone.png" });
  } finally { await ctx.close(); }
});
