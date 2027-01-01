/**
 * One interface (Josh, 2026-11-15): Settings is a place inside Foundation with the settings first;
 * every tab there is something to set or connect (2026-12-31); a grid dragged onto another becomes its child, in the
 * side menu and on the parent grid; a port under the pointer says what's on it and where it goes; the
 * server's pill is in the top bar.
 */

import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, FRAME, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-31_settings";
let ctx: BrowserContext;
let ada: Page;

test.describe.configure({ mode: "serial" });

type Store = { getState(): { sections: Record<string, { id: string; name: string; host?: string }>; panels: Record<string, { id: string; panel: string; name: string; board?: string; source?: string }>; links: Record<string, unknown> }; setState(p: object): void };
const state = <T>(p: Page, fn: (s: ReturnType<Store["getState"]>) => T) => p.evaluate(`(${fn.toString()})(window.__foundation.getState())`) as Promise<T>;
const boardId = (p: Page) => p.evaluate(() => (window as unknown as { __foundationBoard: () => { boardId: string } | null }).__foundationBoard()?.boardId ?? null);

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
  const res = await ctx.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada Test", email: "ada@normal.dev" } });
  expect(res.ok()).toBeTruthy();
  ada = await ctx.newPage();
});
test.afterAll(async () => {
  await ctx.close();
});

test("Settings is a place in the shell: the side menu stays, the settings come first, and a choice takes effect", async () => {
  await ada.goto("/?rafshim#/today");
  await ada.locator('.side-pane [data-place="settings"]').click();
  await expect(ada).toHaveURL(/#\/settings$/);
  const space = ada.locator(".settings-space");
  await expect(space).toHaveAttribute("data-settings-tab", "general");
  await expect(ada.locator(".side-pane")).toBeVisible();
  await expect(ada.locator(".top-bar [data-place-tab=settings]")).toBeVisible();
  await expect(space.locator(".settings-tab")).toHaveText(["General", "Notifications", "Agents", "Avatars", "Services", "Places", "Updates"]);
  await expect(space.locator(".settings-tab.is-current")).toHaveText("General");
  // the server this app uses is in the side menu, above Settings (2026-11-17)
  await expect(ada.locator(".side-pane [data-server-where=pane] .server-switch-pill")).toBeVisible();
  await expect(ada.locator(".top-tools [data-tip='Agent layer (A)']")).toHaveCount(0);

  // the colour scheme: night, then day, and the choice is the page's
  const scheme = space.getByRole("radiogroup", { name: "Colour scheme" });
  await scheme.getByRole("radio", { name: "Night" }).click();
  await expect(ada.locator("html")).toHaveClass(/is-night/);
  await settle(ada, 1600);
  await ada.screenshot({ path: `${SHOTS}/settings-general-night.png` });
  await scheme.getByRole("radio", { name: "Day" }).click();
  await expect(ada.locator("html")).not.toHaveClass(/is-night/);
  await expect(scheme.getByRole("radio", { name: "Day" })).toHaveAttribute("aria-checked", "true");

  await settle(ada, 1600);
  await ada.screenshot({ path: `${SHOTS}/settings-general-day.png` });

  // Agents and Avatars are tabs of their own
  await space.locator(".settings-tab", { hasText: "Agents" }).click();
  // what agents may do on a machine's desktop is this person's, kept by the server
  const use = space.getByRole("radiogroup", { name: "Using a machine's desktop" });
  await expect(use.getByRole("radio", { name: "Ask me on each machine" })).toHaveAttribute("aria-checked", "true");
  await use.getByRole("radio", { name: "Never" }).click();
  await expect.poll(async () => ((await (await ctx.request.get(`${CLIENT}/api/prefs`)).json()) as { prefs: { computer_use: string } }).prefs.computer_use).toBe("never");
  await use.getByRole("radio", { name: "Ask me on each machine" }).click();
  await expect.poll(async () => ((await (await ctx.request.get(`${CLIENT}/api/prefs`)).json()) as { prefs: { computer_use: string } }).prefs.computer_use).toBe("ask");
  // a setting can't be made up
  expect((await ctx.request.post(`${CLIENT}/api/prefs`, { data: { key: "computer_use", value: "always" } })).status()).toBe(400);

  // 2026-11-24: Claude run by Foundation (its three ways), an MCP client of your own, and T3's agents apart
  await expect(space.locator("[data-settings-claude] [data-settings-way]")).toHaveCount(3);
  await expect(space.locator("[data-settings-mcp]")).toContainText("Connect Claude Code or another MCP client");
  await expect(space).toContainText("This computer's agents");
  await ada.screenshot({ path: `${SHOTS}/settings-agents.png` });
  await space.locator(".settings-tab", { hasText: "Avatars" }).click();
  await expect(space.locator('[data-avatar-agent="Claude"]')).toBeVisible();
  await expect(space.locator('[data-avatar-agent="Claude"] .provider-mark[data-provider="claude"]')).toBeVisible();
  await ada.screenshot({ path: `${SHOTS}/settings-avatars.png` });
});

test("every tab is something to set: what was moved is where it says, an old link lands on General, and People is an admin's", async ({ browser }) => {
  const at = async (p: Page, hash: string) => {
    await p.evaluate((h) => void (window.location.hash = h), hash);
    return p.locator(".settings-space");
  };
  let space = await at(ada, "#/settings/notifications");
  await expect(space.getByRole("radiogroup", { name: "A sound for mentions and direct messages" })).toBeVisible();

  space = await at(ada, "#/settings/services");
  await expect(space.getByRole("button", { name: "Connect Flowform" })).toBeVisible();
  await expect(space.getByRole("button", { name: "Connect HyperForm" })).toBeVisible();
  await settle(ada, 600);
  await ada.screenshot({ path: `${SHOTS}/settings-services.png` });
  // a page with no tab of its own: its row opens it, its tab stays current, and it has a way back
  await space.locator(".set-row", { hasText: "JetKVM" }).getByRole("button", { name: "Set up" }).click();
  await expect(space).toHaveAttribute("data-settings-tab", "remote");
  await expect(space.locator(".settings-tab.is-current")).toHaveText("Services");
  await space.locator(".set-back").click();
  await expect(space).toHaveAttribute("data-settings-tab", "services");

  await space.locator(".settings-tab", { hasText: "Updates" }).click();
  await expect(space.getByRole("button", { name: "Check for updates" })).toBeVisible();
  await expect(space.locator(".releases-item").first()).toBeVisible();

  // the plan and the design language left Settings (2026-12-31): an old link opens General, over the grid that was open
  for (const old of ["plan", "design"]) await expect(await at(ada, `#/settings/${old}`)).toHaveAttribute("data-settings-tab", "general");
  expect(await boardId(ada)).toBe("company");

  // a member isn't offered People, and its address isn't a way in
  await expect(await at(ada, "#/settings/people")).toHaveAttribute("data-settings-tab", "general");
  const admin = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
  await admin.request.post(`${CLIENT}/auth/dev`, { data: { name: "Admin Test", email: "admin@normal.dev" } });
  const boss = await admin.newPage();
  await boss.goto("/?rafshim#/settings/people");
  await expect(boss.locator(".settings-tab.is-current")).toHaveText("People");
  await expect(boss.locator('[data-person-email="ada@normal.dev"]')).toBeVisible();
  await admin.close();
});

test("the plan and the design language open from the command bar", async () => {
  const run = async (query: string, label: string) => {
    await ada.keyboard.press("Control+k");
    await ada.locator(".cmd-field input").fill(query);
    await ada.locator(".cmd-row", { hasText: label }).first().click();
  };
  await ada.goto("/?board=company&rafshim#/board");
  await waitLive(ada);
  await run("Plan grid", "Open the Plan grid");
  // the first time, the server lays out a card for every open one
  await expect.poll(() => boardId(ada), { timeout: 30_000 }).toBe("foundation-plan-grid");
  await run("Design lang", "tokens, type, motion");
  await expect(ada).toHaveURL(/#\/design$/);
});

/**
 * Drag a row of the side menu onto something, as a hand does when the list is longer than the pane: the row is picked
 * up first, then what it goes onto is brought into view (a browser scrolls a list under a held drag at its edge; here
 * it is scrolled into view), then it is let go there. locator.dragTo brings the target into view between the press and
 * the first move, so in a long list (the whole suite's grids) the row under the pointer when the drag starts is
 * another grid's. (Local to this spec: e2e/helpers.ts could hold it.)
 */
async function dragRow(page: Page, from: Locator, to: Locator) {
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 6, a.y + a.height / 2 + 6, { steps: 4 });
  await to.scrollIntoViewIfNeeded();
  const b = (await to.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
}

test("a grid dragged onto another becomes its child: in All Grids, and as a section on the parent grid that opens it", async () => {
  const stamp = Date.now().toString(36);
  const make = async (name: string) => ((await (await ctx.request.post(`${CLIENT}/api/boards`, { data: { name } })).json()) as { id: string }).id;
  const fans = await make(`Fans ${stamp}`);
  const rim = await make(`Rim drive ${stamp}`);
  await ada.goto(`/?board=${fans}&rafshim`);
  await waitLive(ada);
  await ada.locator(".side-pane .pane-seg-btn", { hasText: "All Grids" }).click();
  const row = (id: string) => ada.locator(`.side-pane [data-grid-row="${id}"]`);
  await expect(row(rim)).toBeVisible();

  await dragRow(ada, row(rim), row(fans));
  // in the menu: under its parent, one step in
  const kid = ada.locator(`.side-pane .grid-node:has(> [data-grid-row="${fans}"]) .grid-node [data-grid-row="${rim}"]`);
  await expect(kid).toBeVisible();
  const boards = ((await (await ctx.request.get(`${CLIENT}/api/boards`)).json()) as { boards: Array<{ id: string; parent: string | null }> }).boards;
  expect(boards.find((b) => b.id === rim)!.parent).toBe(fans);
  // on the parent grid: a section that stands for it
  const link = ada.locator(`[data-grid-link="${rim}"]`);
  await expect(link).toBeVisible({ timeout: 10_000 });
  await expect(link).toContainText(`Rim drive ${stamp}`);
  await expect(link).toContainText("1 section");
  expect(await state(ada, (s) => Object.values(s.sections).filter((x) => x.host).length)).toBe(1);
  await settle(ada, 1200);
  await ada.screenshot({ path: `${SHOTS}/grid-of-grids.png` });

  // a loop is refused, in words
  const loop = await ctx.request.post(`${CLIENT}/api/boards/${fans}`, { data: { parent: rim } });
  expect(loop.status()).toBe(400);
  expect(((await loop.json()) as { error: string }).error).toMatch(/is inside .* already/);

  // the card opens the child
  await link.locator(".grid-link-open").click();
  await expect.poll(() => boardId(ada)).toBe(rim);
  await expect(ada.locator(`.side-pane [data-grid-row="${rim}"]`)).toHaveClass(/is-current/);

  // back to the top: the grid it was in keeps its card, as a preview and a link to where it went (2026-11-17; e2e/sub-grid.spec.ts)
  await dragRow(ada, row(rim), ada.locator(".side-pane .pane-seg-btn", { hasText: "All Grids" }));
  await expect.poll(async () => ((await (await ctx.request.get(`${CLIENT}/api/boards`)).json()) as { boards: Array<{ id: string; parent: string | null }> }).boards.find((b) => b.id === rim)!.parent).toBeNull();
  await row(fans).locator(".space-open").click();
  await expect.poll(() => boardId(ada)).toBe(fans);
  await waitLive(ada);
  const left = ada.locator(`[data-grid-link="${rim}"]`);
  await expect(left).toHaveAttribute("data-grid-moved", "top", { timeout: 15_000 });
  await expect(left.locator("[data-grid-where]")).toContainText("now at the top of All Grids");
});

test("a port under the pointer says what's on it and where it goes, and lights its wire; there is no layer to switch on", async () => {
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Wires ${Date.now().toString(36)}` } });
  const board = ((await made.json()) as { id: string }).id;
  const tool = async (name: string, data: object) => ((await (await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data })).json()) as { result: unknown }).result;
  await tool("add_section", { name: "Flow" });
  await tool("add_note", { section: "Flow", title: "Keep them cards", markdown: "so the apps are cards, not the section's app" });
  await tool("add_panel", { section: "Flow", panel: "app", name: "Maker", url: FRAME, ports: [{ name: "parts", dir: "out", type: "bom" }] });
  await tool("add_panel", { section: "Flow", panel: "app", name: "Taker", url: FRAME, ports: [{ name: "bom", dir: "in", type: "bom" }] });
  await ada.goto(`/?board=${board}&rafshim`);
  await waitLive(ada);
  const ids = await state(ada, (s) => Object.fromEntries(Object.values(s.panels).map((p) => [p.name, p.id])));
  await tool("connect", { from_panel: ids.Maker, from_port: "parts", to_panel: ids.Taker, to_port: "bom", label: "parts list" });
  await tool("send_to_port", { panel: ids.Maker, port: "parts", value: { rows: 12, name: "Rim drive BOM" } });
  await expect.poll(() => state(ada, (s) => Object.keys(s.links).length)).toBe(1);
  await ada.evaluate((id) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), ids.Maker);
  await settle(ada, 1500);

  const out = ada.locator(`.port.port-out[data-panel="${ids.Maker}"]`);
  await expect(out).toHaveCount(1);
  const pipe = ada.locator(".port-layer .pipe").first();
  await expect(pipe).not.toHaveClass(/is-hover/);
  const b = (await out.boundingBox())!;
  await ada.mouse.move(b.x - 40, b.y - 40);
  await ada.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  // the port's card is on the page's top layer since 2026-11-24 (portHover.tsx PortCard), not inside the pill
  const label = ada.locator(`.port-card[data-port-card^="${ids.Maker}:"]`);
  await expect(label).toBeVisible();
  await expect(label).toContainText("parts");
  await expect(label).toContainText("output");
  await expect(label).toContainText("Rim drive BOM");
  await expect(label.locator(".port-link").first()).toContainText("Taker");
  await expect(label.locator(".port-link").first()).toContainText("into its bom");
  await expect(pipe).toHaveClass(/is-hover/);
  // lit, its layer is over the cards; at rest it lies under the sections (2026-12-03)
  await expect(ada.locator(".port-layer.is-lifted")).toHaveCount(1);
  await settle(ada, 500);
  await ada.screenshot({ path: `${SHOTS}/port-hover.png` });
  // the A key no longer switches a layer on
  await ada.mouse.move(700, 870);
  await expect(ada.locator(".port-layer.is-lifted")).toHaveCount(0);
  await ada.keyboard.press("a");
  await expect(ada.locator(".app.shell")).not.toHaveClass(/agent-layer-on/);
  await expect(ada.locator(".frame-header .icon-btn.is-agent")).toHaveCount(0);
});

test("#/design shows settings' rows, a grid inside a grid and the provider beads, day and night", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
    await c.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada Test", email: "ada@normal.dev" } });
    const p = await c.newPage();
    await p.goto("/#/design");
    const demo = p.locator("[data-design-settings]");
    await demo.scrollIntoViewIfNeeded();
    await expect(demo.locator(".set-row")).toHaveCount(5);
    await expect(demo.locator(".provider-mark")).toHaveCount(9);
    await expect(demo.locator(".grid-link-name")).toContainText("Rim drive");
    await settle(p, 900);
    await demo.screenshot({ path: `${SHOTS}/design-settings-${scheme === "light" ? "day" : "night"}.png` });
    await c.close();
  }
});
