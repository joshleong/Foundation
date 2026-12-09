/**
 * 2026-12-05 (Josh): "can we make this an option as well on the vm tool, to remote connect to our tailnet in
 * foundation … so that a remote desktop can be viewed in a Foundation Section and logged into."
 *
 * The VM button's fourth choice makes a remote-desktop card; it lists what Tailscale on the server's computer sees
 * (or says honestly that Tailscale isn't there). With E2E_TAILNET_PEER naming a computer that shares its screen
 * (a Mac with Screen Sharing on), it goes on: picks it, connects through the relay, and the card asks for that
 * computer's own sign-in. Nothing is typed into it. Screenshots go to docs/evidence/2026-12-05_tailnet-remote/.
 *
 *   npm run e2e -w @foundation/client -- tailnet-remote
 *   E2E_TAILNET_PEER="Mac Studio" npm run e2e -w @foundation/client -- tailnet-remote
 */

import { test, expect } from "@playwright/test";
import { person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-05_tailnet-remote";

test("the VM menu's Tailnet choice shows a tailnet computer's screen and asks for its sign-in", async ({ browser }) => {
  test.setTimeout(90_000);
  const { page } = await person(browser, "Admin", "admin@normal.dev");
  await page.setViewportSize({ width: 1440, height: 900 });
  const machines = () => page.evaluate(() => Object.values((window as any).__foundation.getState().panels).filter((p: any) => p.panel === "machine").map((p: any) => ({ id: p.id, wantRemote: Boolean(p.machine?.wantRemote), remote: p.remote ?? null })));
  const before = (await machines()).map((p) => p.id);

  // the section's VM menu: Tailnet is the fourth, its mark two screens, its word Remote
  const card = page.locator(".section-card").first();
  await card.hover({ position: { x: 200, y: 120 } });
  await settle(page, 400);
  // (since 2026-12-09 the VM is on the section's foot bar, which comes out under the pointer on its paper)
  const cb = (await card.boundingBox())!;
  await page.mouse.move(cb.x + cb.width - 40, Math.min(cb.y + cb.height - 60, 840), { steps: 4 });
  await settle(page, 500);
  const vm = card.locator('.section-foot [data-tool="vm"]').first();
  if (await vm.isVisible()) {
    await vm.click();
  } else {
    await card.locator("[data-sec-more]").click();
  }
  const choice = page.locator('.vm-choice[data-vm="tailnet"], .tool-tile[data-vm="tailnet"]').first();
  await expect(choice).toBeVisible();
  await expect(page.locator('.vm-choice[data-vm="tailnet"] .vm-weight')).toHaveClass(/is-remote/);
  await settle(page, 300);
  await page.screenshot({ path: `${SHOTS}/01-vm-menu-day.png` });
  await choice.click();
  await expect.poll(async () => (await machines()).filter((p) => !before.includes(p.id))).toEqual([expect.objectContaining({ wantRemote: true, remote: null })]);

  // the picker: Tailscale's peers, or an honest word that it isn't here
  const pick = page.locator(".remote-pick");
  await expect(pick).toBeVisible();
  await expect(pick.locator(".vm-host")).toBeVisible({ timeout: 15_000 });
  await settle(page, 800);
  await pick.screenshot({ path: `${SHOTS}/02-picker-day.png` });
  await page.evaluate(() => document.documentElement.classList.add("is-night"));
  await settle(page, 1600);
  await pick.screenshot({ path: `${SHOTS}/03-picker-night.png` });
  await page.evaluate(() => document.documentElement.classList.remove("is-night"));

  const want = process.env.E2E_TAILNET_PEER;
  const peers = await pick.locator(".remote-peer-name").allInnerTexts();
  if (!want) {
    // nothing named: the list (or its absence) is checked, the rest needs a real screen
    expect(peers.length > 0 || (await pick.locator(".vm-host").innerText()).length > 0).toBe(true);
    return;
  }
  const target = peers.find((n) => n.toLowerCase().includes(want.toLowerCase()));
  expect(target, `a tailnet computer named like "${want}" among ${peers.join(", ")}`).toBeTruthy();
  await pick.locator(".remote-peer", { hasText: target! }).click();
  await pick.getByRole("button", { name: "Show it here" }).click();
  const body = page.locator(".remote-body");
  await expect(body.locator(".remote-status strong")).toHaveText(target!);
  await expect(body.locator(".vm-state")).toContainText("online", { timeout: 15_000 });

  // Connect: through the relay to its screen, which asks for its own sign-in (nothing is typed)
  await body.getByRole("button", { name: "Connect" }).click();
  const signin = body.locator(".remote-signin");
  await expect(signin).toBeVisible({ timeout: 20_000 });
  await expect(signin.locator("h3")).toHaveText(target!);
  await expect(signin.getByLabel("Remote password")).toBeVisible();
  await settle(page, 600);
  await body.screenshot({ path: `${SHOTS}/04-signin-day.png` });
  await page.evaluate(() => document.documentElement.classList.add("is-night"));
  await settle(page, 1600);
  await body.screenshot({ path: `${SHOTS}/05-signin-night.png` });
  await page.evaluate(() => document.documentElement.classList.remove("is-night"));
  // the server kept which computer, not the card: no address on the board
  const remote = (await machines()).find((p) => !before.includes(p.id))!.remote;
  expect(remote).toEqual(expect.objectContaining({ name: target, protocol: "vnc", port: 5900, state: "online" }));
  expect(JSON.stringify(remote)).not.toMatch(/\b100\.\d+\.\d+\.\d+\b/);
});
