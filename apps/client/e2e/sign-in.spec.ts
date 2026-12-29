/**
 * The sign-in page (login/Login.tsx), with the server's answers and the app's two commands stood in
 * (signInStage.ts): the desktop app opens Google in the profile that was pressed and remembers it, says so when it
 * can't, and a web page, which can't see profiles, hands over the link instead.
 */
import { expect, test } from "@playwright/test";
import { waitLive } from "./helpers";
import { CODE, LINK, stage } from "./signInStage";

const calls = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as { __calls: [string, Record<string, string>][] }).__calls);

test("the desktop app signs in with the profile that was pressed, and offers it first next time", async ({ page }) => {
  await stage(page, { desktop: true });
  await page.goto("/");
  const choice = page.locator("[data-browser-choice]");
  await expect(choice.locator("[data-profile]")).toHaveCount(4);
  await expect(choice).not.toContainText("Last used");
  await choice.getByRole("button", { name: "2 more" }).click();
  await expect(choice.locator("[data-profile]")).toHaveCount(6);
  await choice.locator('[data-profile="chrome/Profile 5"]').focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".signin-code-value")).toHaveText(CODE);
  await expect(page.locator(".signin-code-figure .is-star")).toHaveCount(8);
  expect(await calls(page)).toEqual([["open_in_profile", { browser: "chrome", dir: "Profile 5", url: LINK }]]);

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(choice).toBeVisible();
  await page.reload();
  await expect(choice.locator("[data-profile]").first()).toHaveAttribute("data-profile", "chrome/Profile 5");
  await expect(choice.locator("[data-profile]").first()).toContainText("Last used");
});

test("the desktop app can still use the computer's own browser", async ({ page }) => {
  await stage(page, { desktop: true });
  await page.goto("/");
  await page.getByRole("button", { name: "Default browser" }).click();
  await expect(page.locator(".signin-code-value")).toHaveText(CODE);
  const made = await calls(page);
  expect(made.length).toBe(1);
  expect(made[0][0]).toContain("plugin:opener");
});

test("a browser that won't open says so, and the choice is still there", async ({ page }) => {
  await stage(page, { desktop: true, fail: "Chrome isn't where it was. Try the default browser." });
  await page.goto("/");
  await page.locator('[data-profile="chrome/Default"]').click();
  await expect(page.getByRole("alert")).toContainText("Chrome isn't where it was");
  await expect(page.locator("[data-browser-choice]")).toBeVisible();
  await expect(page.locator('[data-profile="chrome/Default"]')).toBeEnabled();
});

test("on the web, the link is copied for the other profile and nothing opens", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await stage(page);
  await page.goto("/");
  await expect(page.locator("[data-browser-choice]")).toHaveCount(0);
  await page.locator("[data-login-elsewhere]").click();
  await page.locator("[data-login-copy]").click();
  await expect(page.locator("[data-login-copy]")).toContainText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(LINK);
  await expect(page.locator(".signin-code-value")).toHaveText(CODE);
  expect(context.pages().length).toBe(1);
});

test("the ring is drawn, follows the night, and holds still for reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await stage(page, { night: true });
  await page.goto("/");
  await expect(page.locator(".login-btn").first()).toBeVisible();
  const shot = () => page.locator("canvas[data-year-ring]").evaluate((c: HTMLCanvasElement) => {
    const { data } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
    let inked = 0;
    let light = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) (inked++, (light += data[i] > 128 ? 1 : 0));
    return { inked, light, url: c.toDataURL() };
  });
  await expect.poll(async () => (await shot()).inked).toBeGreaterThan(2000);
  const first = await shot();
  expect(first.light / first.inked).toBeGreaterThan(0.5);
  await page.waitForTimeout(700);
  expect((await shot()).url === first.url).toBe(true);
});

test("signed in, the page opens onto the grid and leaves nothing behind", async ({ page }) => {
  await page.goto("/");
  await page.locator(".login-or", { hasText: "Use your email" }).or(page.locator('.login input[type="email"]')).first().click();
  await page.locator('.login input[name="name"]').fill("Ada Lovelace");
  await page.locator('.login input[type="email"]').fill("ada@normal.dev");
  await page.locator(".login-go").click();
  await expect(page.locator("canvas[data-year-ring]")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator(".login")).toHaveCount(0);
  await waitLive(page);
});
