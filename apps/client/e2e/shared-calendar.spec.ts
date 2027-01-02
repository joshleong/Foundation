import { expect, test, type Page } from "@playwright/test";
import { CLIENT, waitLive } from "./helpers";

// Keep the suite's disposable accounts and Grid sync. Only the advertised meeting
// capabilities differ. A shared client must not try to use Node's calendar routes.
async function sharedServer(page: Page, links: boolean) {
  const unexpected: string[] = [];
  await page.route("**/api/capabilities", route => route.fulfill({ json: {
    grids: "sync", gridHuddles: "live", gridHuddleLinks: links,
  } }));
  await page.route(/\/auth\/calendar|\/api\/meet\/calendar|\/tools\/(add_section|schedule_meeting)/, route => {
    unexpected.push(new URL(route.request().url()).pathname);
    return route.abort();
  });
  return unexpected;
}

test("shared sign-in stays quiet and Services explains Calendar drafts without requesting account access", async ({ page, context }) => {
  const attempts = await sharedServer(page, true);
  await page.route(/\/auth\/(flowform|google)\/start/, async route => {
    const login = await context.request.post(CLIENT + "/auth/dev", { data: { name: "Taylor", email: "taylor@normal.dev" } });
    expect(login.ok()).toBeTruthy();
    await route.fulfill({ status: 302, headers: { location: "/?arrive" } });
  });
  await page.goto(CLIENT);
  await page.getByRole("link", { name: "Connect with Google" }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click({ timeout: 30_000 });
  await page.locator(".settings-tab", { hasText: "Services" }).click();
  const calendar = page.getByRole("region", { name: "Google Calendar" });
  await expect(calendar).toContainText("Share and schedule");
  await expect(calendar.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Google Calendar" })).toHaveCount(0);
  expect(attempts).toEqual([]);
});

test("a shared editor can add a Huddle without link support and a viewer cannot", async ({ page, context, browser }) => {
  const attempts = await sharedServer(page, false);
  const admin = await browser.newContext({ extraHTTPHeaders: { origin: CLIENT } });
  try {
    await admin.request.post(CLIENT + "/auth/dev", { data: { name: "Admin", email: "admin@normal.dev" } });
    const { id } = await (await admin.request.post(CLIENT + "/api/boards", { data: { name: "Huddle commands" } })).json();
    await context.request.post(CLIENT + "/auth/dev", { data: { name: "Lee", email: "lee@normal.dev" } });
    const { user } = await (await context.request.get(CLIENT + "/api/me")).json();
    await page.goto(CLIENT + "/?board=" + id);
    await waitLive(page);
    await page.keyboard.press("Control+k");
    const add = page.getByRole("option", { name: /^Add a Huddle/ });
    await page.getByRole("combobox", { name: /Search commands/ }).fill("Set up a meeting");
    await expect(add).toBeVisible();
    await expect(page.getByRole("option", { name: /^Set up a meeting/ })).toHaveCount(0);
    await add.click();
    await expect(page.locator(".huddle-body")).toHaveCount(1);

    const changed = await admin.request.post(CLIENT + "/api/boards/" + id + "/people", { data: { userId: user.id, role: "viewer" } });
    expect(changed.ok()).toBeTruthy();
    await page.reload();
    await waitLive(page);
    await expect(page.locator("body.is-viewer")).toHaveCount(1);
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Command bar" })).toBeVisible();
    await expect(add).toHaveCount(0);
    await expect(page.getByRole("option", { name: /^Set up a meeting/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.goto(CLIENT + "/#/settings/services");
    await expect(page.getByText("This shared server keeps no connections.")).toBeVisible();
    await expect(page.getByRole("region", { name: "Google Calendar" })).toHaveCount(0);
    expect(attempts).toEqual([]);
  } finally {
    await admin.close();
  }
});

test("a full Foundation server keeps its meeting setup and Calendar account controls", async ({ page, context }) => {
  const email = "full@normal.dev";
  await context.request.post(CLIENT + "/auth/dev", { data: { name: "Alex", email } });
  await page.route("**/auth/calendar", route => route.fulfill({ json: {
    available: true, managed: false, email, connected: false, revision: null,
  } }));
  await page.goto(CLIENT + "/?board=company");
  await waitLive(page);
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("option", { name: /^Set up a meeting/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /^Add a Huddle/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto(CLIENT + "/#/settings/services");
  await expect(page.getByRole("button", { name: "Connect Google Calendar" })).toBeEnabled();
});
