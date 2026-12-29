/**
 * 2026-12-11 (Josh): "take the VNC feature away and use just tailscale and jetkvm to do the remoting."
 *
 * The VM button's fourth choice makes a JetKVM card. Tailscale and the JetKVM are stood in for at the browser's edge
 * (no real one is asked): the picker lists only JetKVMs, and Open puts the address the server gives in a new window.
 * The server's own rules are in apps/server/test/tailnet.test.ts.
 *
 *   npm run e2e -w @foundation/client -- jetkvm
 */
import { test, expect } from "@playwright/test";
import { openSectionTools, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-14_jetkvm";

test("a JetKVM is picked from the tailnet and opens in a window of its own", async ({ browser }) => {
  test.setTimeout(90_000);
  const { page } = await person(browser, "Admin", "admin@normal.dev");
  await page.setViewportSize({ width: 1440, height: 900 });
  const remote = { name: "jetkvm", dns: "jetkvm.tail0.ts.net", os: "linux", protocol: "jetkvm", state: "online", setUp: true };
  await page.route("**/api/boards/*/remotes/jetkvm/peers", (r) => r.fulfill({ json: { available: true, note: "1 JetKVM on the tailnet", tailnet: "tail0.ts.net", peers: [
    { id: "k", name: "jetkvm", dns: "jetkvm.tail0.ts.net", os: "linux", online: true, ips: [], kvm: { setUp: true } },
    { id: "p", name: "office-pc", dns: "office-pc.tail0.ts.net", os: "windows", online: true, ips: [] },
  ] } }));
  let picked: any;
  await page.route("**/remotes/*/configure", (r) => { picked = r.request().postDataJSON(); return r.fulfill({ json: { remote } }); });
  await page.route("**/remotes/*/open", (r) => r.fulfill({ json: { url: "http://jetkvm.tail0.ts.net/" } }));
  await page.route(/\/remotes\/[^/]+$/, (r) => r.fulfill({ json: { remote } }));
  await page.context().route("http://jetkvm.tail0.ts.net/", (r) => r.fulfill({ contentType: "text/html", body: "<title>JetKVM</title>" }));

  const card = page.locator(".section-card").first();
  await openSectionTools(page, card);
  // a section an app fills has no foot: its VM is in the ribbon, or under More where that has no room for it
  const vm = card.locator('.section-foot [data-tool="vm"], .section-tools [data-tool="vm"]').first();
  if (await vm.isVisible()) await vm.click();
  else await card.locator("[data-sec-more]").click();
  const choice = page.locator('.vm-choice[data-vm="tailnet"], .tool-tile[data-vm="tailnet"]').first();
  await expect(choice).toContainText("JetKVM");
  await choice.click();

  // the picker: the JetKVM only, already chosen; the PC isn't offered
  const pick = page.locator(".remote-pick");
  await expect(pick.locator(".remote-peer-name")).toHaveText(["jetkvm"]);
  await page.evaluate(() => document.documentElement.classList.remove("is-night"));
  await settle(page, 1600);
  await pick.screenshot({ path: `${SHOTS}/01-picker-day.png` });
  await pick.getByRole("button", { name: "Use this one" }).click();
  await expect.poll(() => picked?.peer).toBe("k");
  expect(picked.request_id).toBeTruthy();

  // what the server would write on the board
  await page.evaluate((remote) => {
    const s = (window as any).__foundation;
    const id = (Object.values(s.getState().panels) as any[]).find((p) => p.machine?.wantRemote)!.id;
    const panels = s.getState().panels;
    s.setState({ panels: { ...panels, [id]: { ...panels[id], remote, machine: undefined } } });
  }, remote);
  const body = page.locator(".remote-card");
  await expect(body).toContainText("Online");
  await settle(page, 600);
  const day = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-panel"));
  await body.screenshot({ path: `${SHOTS}/02-card-day.png` });
  const popup = page.waitForEvent("popup");
  await body.getByRole("button", { name: /Open/ }).click();
  const win = await popup;
  await expect.poll(() => win.url()).toBe("http://jetkvm.tail0.ts.net/");
  await page.evaluate(() => document.documentElement.classList.add("is-night"));
  await settle(page, 1600);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-panel"))).not.toBe(day);
  await body.screenshot({ path: `${SHOTS}/03-card-night.png` });
});
