/**
 * The server selector (src/server/ServerPanel.tsx; DESIGN §5 "Server switch"), as a person uses it:
 *  1. The company's servers are stand-ins here (nothing reaches a real one): the list says which answer, counts the
 *     grids of one this device is signed in to, says to sign in to another, and says so when one can't be reached.
 *  2. A person adds a server by address and name, uses it, signs in there, sees its grids, and comes back. The other
 *     server is this one at its LAN address, opened by the admin's switch, as on a teammate's computer.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { networkInterfaces } from "node:os";
import { COMPANY_SERVERS_DEFAULT } from "../src/server/model";
import { CLIENT } from "./helpers";

test.use({ launchOptions: { args: ["--disable-gpu"] } });

const VIRTUAL = /vEthernet|WSL|VirtualBox|VMware|Hyper-V|docker|vboxnet|veth|virbr|^br-|utun|Loopback/i;
const LAN_IP = Object.entries(networkInterfaces())
  .flatMap(([iface, list]) => (VIRTUAL.test(iface) ? [] : (list ?? [])))
  .find((n) => n.family === "IPv4" && !n.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address))?.address;

const PILL = ".server-switch-pill";
const PANEL = "#server-switch-panel";

/** where the build says each company server is; the stand-ins answer in their place */
const at = (id: string) => COMPANY_SERVERS_DEFAULT.find((c) => c.id === id)!.url;
const OFFICE = at("office");
const CLOUD = at("cloud");

async function here(browser: Browser, name = "Ada Admin", email = "admin@normal.dev") {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: "light" });
  const seen: Array<{ url: string; auth: string | undefined }> = [];
  const open = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization" };
  await context.route((u) => COMPANY_SERVERS_DEFAULT.some((c) => c.url === u.origin), (route) => {
    const r = route.request();
    seen.push({ url: r.url(), auth: r.headers().authorization });
    if (r.url().startsWith(CLOUD)) return route.abort();
    if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: open });
    if (r.url().endsWith("/api/health")) return route.fulfill({ json: { ok: true, name: "foundation" }, headers: open });
    if (r.url().endsWith("/api/boards") && r.headers().authorization === "Bearer office-session") return route.fulfill({ json: { boards: [{ id: "company", name: "Office wall" }, { id: "x", name: "Robot cell", role: "viewer" }] }, headers: open });
    return route.fulfill({ status: 401, json: {}, headers: open });
  });
  const res = await context.request.post(`${CLIENT}/auth/dev`, { data: { name, email } });
  if (!res.ok()) throw new Error(await res.text());
  await context.addInitScript((office) => {
    localStorage.setItem("foundation-floor", JSON.stringify({ pane: true, tabs: [], tab: null, search: false }));
    localStorage.setItem(`foundation-bearer:${office}`, "office-session");
  }, OFFICE);
  const page = await context.newPage();
  await page.goto("/?rafshim&board=company");
  await expect(page.locator(`.side-pane ${PILL}`)).toBeVisible({ timeout: 30_000 });
  return { context, page, seen };
}
const row = (page: Page, name: string) => page.locator(PANEL).locator(".server-item", { hasText: name });

test("the servers as a map: which answer, what is on them, and what each says when it can't", async ({ browser }) => {
  const { context, page, seen } = await here(browser);
  await expect(page.locator(`.side-pane ${PILL}`)).toContainText("This computer");
  await page.locator(`.side-pane ${PILL}`).click();
  await expect(row(page, "This computer")).toContainText("In use");
  await expect(row(page, "This computer")).toContainText(/\d+ grids?/);
  await expect(row(page, "Office")).toContainText("2 grids");
  await expect(row(page, "Cloud")).toContainText("Can’t reach it");
  await expect(row(page, "Cloud").getByRole("button", { name: /^Use/ })).toHaveCount(0);
  await expect(row(page, "Form Industries")).toContainText("Sign in to see its grids");
  // names first: no address is on the list
  await expect(page.locator(PANEL)).not.toContainText(/localhost|ts\.net|vercel/);
  // the session went to the server it belongs to, and no other was asked for its grids
  expect(seen.filter((s) => s.auth).every((s) => s.url.startsWith(OFFICE))).toBe(true);
  expect(seen.filter((s) => s.url.endsWith("/api/boards")).every((s) => s.url.startsWith(OFFICE))).toBe(true);

  // one step behind: its grids by name; the address only once Details is unfolded
  await row(page, "Office").locator(".server-item-open").click();
  const panel = page.locator(PANEL);
  await expect(panel.locator(".server-grids")).toContainText("Robot cell");
  await expect(panel.locator(".server-back")).toBeFocused();
  await expect(panel.locator("dd code").first()).toBeHidden();
  await panel.getByText("Details").click();
  await expect(panel.locator("dd code").first()).toContainText(new URL(OFFICE).host);
  // Esc goes back a step, to the row it came from, and then away
  await page.keyboard.press("Escape");
  await expect(row(page, "Office").locator(".server-item-open")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.locator(`.side-pane ${PILL}`)).toBeFocused();
  await context.close();
});

test("every control in it is inside the menu, whole, and 24 px or more, at the menu's narrowest", async ({ browser }) => {
  const { context, page } = await here(browser);
  await page.locator(`.side-pane ${PILL}`).click();
  await expect(row(page, "Office")).toContainText("2 grids");
  for (const width of [220, 272, 420]) {
    await page.locator(".side-pane").evaluate((el, w) => ((el as HTMLElement).style.width = `${w}px`), width);
    await page.waitForTimeout(300);
    const bad = await page.locator(PANEL).evaluate((panel) => {
      const p = panel.getBoundingClientRect();
      return [...panel.querySelectorAll("button, input, summary")].flatMap((el) => {
        const r = el.getBoundingClientRect();
        return r.left < p.left - 1 || r.right > p.right + 1 || r.height < 24 || r.width < 24 ? [`${el.className} ${Math.round(r.width)}×${Math.round(r.height)}`] : [];
      });
    });
    expect(bad, `at ${width}`).toEqual([]);
    expect(await page.locator(PANEL).evaluate((el) => el.scrollWidth - el.clientWidth), `at ${width}`).toBeLessThanOrEqual(1);
  }
  await context.close();
});

test("add a server by name, use it, sign in there, see its grids, and come back", async ({ browser }) => {
  test.skip(!LAN_IP, "this computer has no private LAN address");
  test.setTimeout(150_000);
  const { context, page } = await here(browser);
  const on = await context.request.post(`${CLIENT}/api/server/network`, { data: { on: true } });
  expect(on.ok(), await on.text()).toBe(true);
  try {
    const urls = ((await on.json()) as { network: { urls: Array<{ url: string }> } }).network.urls;
    const url = urls.find((u) => u.url.includes(LAN_IP!))!.url;
    const inv = await context.request.post(`${CLIENT}/api/server/invites`, { data: { email: "mia.lan@normal.dev", name: "Mia" } });
    const { code } = (await inv.json()) as { code: string };

    const panel = page.locator(PANEL);
    await page.locator(`.side-pane ${PILL}`).click();
    await panel.getByRole("button", { name: "Add a server" }).click();
    await panel.getByLabel("Address").fill("ftp://files");
    await panel.getByRole("button", { name: "Look for it" }).click();
    await expect(panel.getByRole("alert")).toContainText("https:// or http://");
    await panel.getByLabel("Address").fill(url);
    await panel.getByLabel("Name, if you like").fill("Workshop");
    await panel.getByRole("button", { name: "Look for it" }).click();
    await expect(panel.locator(".server-title")).toHaveText("Workshop");
    await expect(panel).toContainText("You aren’t signed in there");
    await panel.getByRole("button", { name: "Use it and sign in" }).click();

    // the app reloads onto it: the sign-in page, with the server named in the corner
    await expect(page.locator(PILL)).toContainText("Workshop", { timeout: 30_000 });
    await expect(page.locator(".login-or", { hasText: "Server ·" })).toHaveText("Server · Workshop");
    await page.locator(PILL).click();
    await expect(row(page, "Workshop")).toContainText("Sign in to see its grids");
    await page.keyboard.press("Escape");
    const form = page.locator("[data-login-invite-form]");
    await form.locator('input[type="email"]').fill("mia.lan@normal.dev");
    await form.locator('input[aria-label="Invitation code"]').fill(code);
    await form.locator("button.login-go").click();

    const pill = page.locator(`.side-pane ${PILL}`);
    await expect(pill).toContainText("Workshop", { timeout: 45_000 });
    await expect(pill).toBeVisible();
    await page.waitForTimeout(1500);
    await pill.click();
    await expect(row(page, "Workshop")).toContainText("In use");
    await expect(row(page, "Workshop")).toContainText(/\d+ grids?/);
    // the way to it is lit: down the line, and across
    await expect(row(page, "Workshop").locator(".server-rail-arm")).toHaveAttribute("data-lit", "");

    // and back, by the added server's neighbour on the list: this computer's own port isn't the harness's, so by hand
    await page.evaluate(() => localStorage.removeItem("foundation-server"));
    await page.reload();
    await expect(pill).toContainText("This computer", { timeout: 45_000 });
    await pill.click();
    // signed in to both now: the other says what it has for Mia
    await expect(row(page, "Workshop")).toContainText(/\d+ grids?/);
    await row(page, "Workshop").locator(".server-item-open").click();
    await panel.getByText("Details").click();
    await panel.getByRole("button", { name: "Take off this list" }).click();
    await expect(row(page, "This computer")).toBeVisible();
    await expect(row(page, "Workshop")).toHaveCount(0);
  } finally {
    await context.request.post(`${CLIENT}/api/server/network`, { data: { on: false } });
    await context.close();
  }
});
