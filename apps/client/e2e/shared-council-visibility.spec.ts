import { expect, test } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

test("the shared Grid Council shows section members and opens the existing profile without a provider", async ({ browser }) => {
  const { context, page } = await person(browser, "Lee Test", "lee-shared-members@normal.dev", "company");
  try {
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Assembly review" } })).json();
    const base = CLIENT + "/api/boards/" + id;
    const { result } = await (await context.request.post(base + "/tools/schedule_meeting", { data: {
      name: "Fan shroud", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "visibility",
    } })).json();
    const add = (place: string, alias: string) => context.request.post(base + "/agents", {
      data: { place, agent: "claude", alias, role: "reviewer", request_id: "seat-" + alias },
    });
    expect((await add(result.section, "Mira")).ok()).toBeTruthy();
    // The disposable full server supplies real document updates. Only the shared catalog is simulated.
    await page.route("**/api/capabilities", route => route.fulfill({ json: {
      grids: "sync", gridHuddles: "live", gridCouncil: "roster", gridHuddleCouncil: true, gridHuddleHelpers: true,
    } }));
    await page.route("**/api/agents/available", route => route.fulfill({ json: {
      agents: [{ key: "claude", name: "Claude", ready: false, tools: false }],
    } }));
    await page.goto(CLIENT + "/" + new URL(result.link).search + "&rafshim");
    await waitLive(page);
    await page.locator("[data-council-open]").click();
    const row = page.locator(".council.is-board");
    const member = row.locator('[data-council-seat="Mira"]');
    await expect(row).toHaveAttribute("data-council", "1");
    await expect(member.locator("[data-council-shared]")).toBeVisible();
    await expect(member.locator(".council-figure img")).toBeVisible();
    await expect(member.locator('[data-agent-icon="Mira"] img')).toBeVisible();
    const face = await member.locator(".council-figure").getAttribute("data-fig-id");
    expect(face).toBeTruthy();
    await expect(page.locator('[data-meeting-suggestion="Mira"] [data-fig-id]')).toHaveAttribute("data-fig-id", face!);
    await member.locator(".council-figure").click();
    const profile = page.locator('[data-agent-info="Mira"]:not([data-agent-sheet])');
    await expect(profile).toBeVisible();
    await expect(profile.locator("[data-agent-role]")).toHaveAttribute("data-agent-role", "reviewer");
    await profile.getByRole("button", { name: "Close agent details" }).click();
    expect((await add("*", "Wren")).ok()).toBeTruthy();
    await expect(row).toHaveAttribute("data-council", "2");
    const toggle = row.locator("[data-council-box-toggle]");
    if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
    await row.locator("[data-council-panel]").click();
    const panel = page.locator("[data-shared-council]");
    await expect(panel.locator("[data-shared-place]")).toHaveCount(2);
    await expect(panel.locator('[data-shared-place="*"]')).toContainText("Wren");
    const section = panel.locator('[data-shared-place="' + result.section + '"]');
    await expect(section).toContainText("Mira");
    await section.getByRole("button", { name: /Mira/ }).click();
    await expect(profile).toBeVisible();
    await expect(page.locator(".council.is-section")).toHaveAttribute("data-council", "1");
    await expect(page.locator('.council.is-section [data-council-seat="Mira"] .council-figure')).toHaveAttribute("data-fig-id", face!);
    await profile.getByRole("button", { name: "Close agent details" }).click();
    await page.locator(".council.is-section [data-council-add]").click();
    const form = page.locator("[data-shared-add]");
    const input = form.locator("[data-add-alias]");
    await input.fill("  mIrA  ");
    await expect(form.getByRole("status")).toContainText("Mira is already on the Council");
    await expect(form.locator("[data-add-submit]")).toHaveCount(0);
    await form.getByRole("button", { name: "Choose another name" }).click();
    await expect(input).toBeFocused();
    await input.fill("Vale");
    await form.getByRole("radio", { name: /Challenger/ }).check();
    await expect(form.getByRole("radio", { name: /Challenger/ })).toBeChecked();
    await input.fill("Mira");
    await form.getByRole("button", { name: "View Mira" }).click();
    await expect(profile).toBeVisible();
    await profile.getByRole("button", { name: "Close agent details" }).click();
    await page.locator(".council.is-section [data-council-add]").click();
    await input.fill("Vale");
    await form.getByRole("radio", { name: /Challenger/ }).check();
    await input.press("Enter");
    await expect(section).toContainText("Vale");
    await expect(section.getByRole("button", { name: /Vale/ })).toContainText("Challenger");
    await expect(section.getByRole("button", { name: /Mira/ })).toHaveCount(1);
  } finally { await context.close(); }
});
