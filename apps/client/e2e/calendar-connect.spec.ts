import { test, expect } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

test("returning from sign-in keeps the invitation, calendar access is optional and can be changed later", async ({ page, context, browser }) => {
  const host = await person(browser, "Host", "host@normal.dev");
  const { id } = await (await host.context.request.post(CLIENT + "/api/boards", { data: { name: "Meeting space" } })).json();
  const { result } = await (await host.context.request.post(CLIENT + "/api/boards/" + id + "/tools/schedule_meeting", {
    data: { name: "Review", starts_at: "2090-06-01T09:00:00-10:00", request_id: "review" },
  })).json();
  await host.context.close();

  const email = "guest@normal.dev";
  let connected = false;
  let started = 0;
  const status = () => ({ available: true, managed: false, email, connected, revision: connected ? "example" : null });
  await page.route(/\/auth\/(flowform|google)\/start/, async (route) => {
    const login = await context.request.post(CLIENT + "/auth/dev", { data: { name: "Guest", email } });
    expect(login.ok()).toBeTruthy();
    await route.fulfill({ status: 302, headers: { location: "/?arrive" } });
  });
  await page.route("**/auth/calendar", (route) => route.fulfill({ json: status() }));
  await page.route("**/auth/calendar/begin", (route) => {
    started++;
    return route.fulfill({ json: { url: CLIENT + "/auth/calendar/return" } });
  });
  await page.route("**/auth/calendar/complete", (route) => {
    connected = true;
    return route.fulfill({ json: status() });
  });
  await page.route("**/auth/calendar/disconnect", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ confirm: true, revision: "example" });
    connected = false;
    return route.fulfill({ json: status() });
  });

  await page.goto(CLIENT + "/" + new URL(result.link).search + "&discard=this");
  await page.getByRole("link", { name: "Connect with Google" }).click();
  const prompt = page.getByRole("dialog", { name: "Google Calendar" });
  await expect(prompt).toContainText(email, { timeout: 30000 });
  await page.screenshot({ path: "../../docs/evidence/2026-12-14_live-sections/calendar.jpg", quality: 88 });
  await prompt.getByRole("button", { name: "Not now" }).click();
  await expect(prompt).toHaveCount(0);
  expect(started).toBe(0);
  await waitLive(page);
  await expect(page.locator('[data-obj-id="' + result.id + '"]')).toBeInViewport();
  const search = new URL(page.url()).searchParams;
  expect(search.get("board")).toBe(id);
  expect(search.has("discard")).toBe(false);
  expect(search.has("arrive")).toBe(false);
  await page.goto(CLIENT + "/#/settings/services");
  const settings = page.getByRole("region", { name: "Google Calendar" });
  await settings.getByRole("button", { name: "Connect Google Calendar" }).click();
  await expect(settings).toContainText("Connected as");
  expect(started).toBe(1);
  await settings.getByRole("button", { name: "Disconnect" }).click();
  expect(connected).toBe(true);
  await settings.getByRole("button", { name: "Confirm disconnect" }).click();
  await expect(settings.getByRole("button", { name: "Connect Google Calendar" })).toBeEnabled();
  expect(connected).toBe(false);
});
