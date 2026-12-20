import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { AppState } from "../src/state/store";
import { geometry } from "./control-geometry";
import { settle, waitLive } from "./helpers";

type GridWindow = Window & { __foundation: {
  getState(): AppState;
  setState(patch: Partial<AppState>): void;
  setSectionMode(id: string, mode: "free"): void;
} };

const widths = [260, 400, 560];
const scales = [1, 0.5];

test("geometry catches a cut edge, an obstruction and a window spill", async ({ page }) => {
  await page.setContent(`
    <style>body { margin: 0; height: 100vh; }</style>
    <div style="overflow:hidden;width:60px"><button style="width:70px">Cut</button></div>
    <button style="position:relative">Blocked<span style="position:absolute;inset:0"></span></button>
    <div id="cover" style="position:absolute;top:21px;left:0;width:100px;height:21px"></div>
    <button style="position:fixed;right:-2px">Spill</button>
    <button hidden>Hidden</button><button style="display:block;margin-top:30px"><span>Child</span></button>`);
  const { failures, checked } = await geometry(page.locator("body"));
  expect(checked).toBe(4);
  expect(failures).toEqual(["Cut clipped by DIV", "Blocked covered by DIV", "Spill outside panel", "Spill outside window"]);
});

test.use({ viewport: { width: 1900, height: 1320 } });
for (const colorScheme of ["light", "dark"] as const) {
  test(`design controls and simulated runs stay reachable in ${colorScheme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/?rafshim#/design/foundations");
    const layers = page.locator(".design-layers");
    await expect(layers).toContainText("--z-port-card");
    await layers.screenshot({ path: info.outputPath("layers.png") });
    await page.goto("/?rafshim#/design/controls");
    await expect(page.locator(".keys-section")).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready);
    const search = page.locator(".design-search input");
    for (const query of ["", "FactoryForm's twin"]) {
      if (query) await search.fill(query);
      const surface = page.locator(query ? ".ftwin-specimen .frame-card" : "#design-controls, .keys-row, .keys-section, .adapt-panel");
      await expect(surface.first()).toBeVisible();
      for (const scale of scales) {
        for (const item of await surface.all()) {
          await item.evaluate((el, scale) => {
            el.style.zoom = String(scale);
            el.scrollIntoView({ block: "center" });
          }, scale);
          const { checked, failures } = await geometry(item);
          if (query && scale === 1 && await item.locator(".ftwin-run:not(.is-empty)").count()) {
            await item.screenshot({ path: info.outputPath(`specimen-${(await item.boundingBox())!.width}.png`) });
          }
          expect.soft(failures, `${query || "controls"} at ${scale}×`).toEqual([]);
          if (await item.locator(".ftwin-run:not(.is-empty), .section-empty").count()) expect(checked).toBeGreaterThan(0);
        }
      }
    }
    const runs = page.locator(".ftwin-run:not(.is-empty)");
    await expect(runs.first().getByRole("progressbar")).toHaveAttribute("aria-valuetext", "17.4 s of 42.0 s");
    await expect(runs.nth(1)).toContainText("duration unknown");
    await expect(runs.nth(1).getByRole("progressbar")).toHaveCount(0);
  });

  test(`a seeded grid shares one twin read and keeps controls reachable in ${colorScheme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme });
    const post = async (url: string, data: object) => {
      const r = await page.request.post(url, { data });
      expect(r.ok(), await r.text()).toBe(true);
      return r.json();
    };
    await post("/auth/dev", { name: "Ada", email: `ada-geometry-${colorScheme}@normal.dev` });
    const { id } = await post("/api/boards", { name: "Station study" });
    const add = (tool: string, data: object) => post(`/api/boards/${id}/tools/${tool}`, { ...data, request_id: randomUUID() });
    await add("add_note", { title: "Station readings", markdown: "Check the simulated cycle." });
    for (const name of ["Assembly", "Inspection"]) await add("add_panel", { name, panel: "connector", connector: "factoryform-twin" });
    let reads = 0;
    await page.route("**/api/connectors/factoryform-twin", async (route) => {
      reads++;
      if (reads === 2) return route.abort();
      await route.fulfill({ json: {
        ok: true, live: true, summary: "", checkedAt: Date.now(), provenance: "demo stations",
        detail: { twin: { ok: true, twins: [{ id: "fixture" }], alertsOpen: 0, stale: false, pages: { app: "/" },
          run: { task: "Clamp the unit", station: "Fixture", simulated: true, state: "running", t: reads === 1 ? 12 : 45, seconds: 42, step: null } } },
      } });
    });
    await page.addInitScript(() => {
      localStorage.setItem("foundation-floor", JSON.stringify({ pane: true, paneW: 260 }));
      // Supply events on demand through the same stream reader as the server.
      const original = window.fetch;
      window.fetch = (input, init) => {
        if (!String(input).endsWith("/api/connectors/events")) return original(input, init);
        return Promise.resolve(new Response(new ReadableStream({
          start(controller) {
            window.addEventListener("fixture:refresh", () => controller.enqueue(
              new TextEncoder().encode('data: {"id":"factoryform-twin"}\n\n'),
            ));
          },
        })));
      };
    });
    await page.goto(`/?board=${id}&rafshim`);
    await waitLive(page);
    await expect(page.locator(".ftwin-run")).toHaveCount(2);
    expect.soft(reads).toBe(1);
    await page.evaluate(() => {
      const store = (window as unknown as GridWindow).__foundation;
      store.setSectionMode(Object.keys(store.getState().sections)[0], "free");
    });
    for (const width of widths) {
      for (const scale of scales) {
        await page.evaluate(({ width, scale }) => {
          const store = (window as unknown as GridWindow).__foundation;
          const panels = { ...store.getState().panels };
          Object.keys(panels).forEach((id, i) => {
            panels[id] = { ...panels[id], w: width, h: 380, x: i * (width + 40), y: 390 };
          });
          store.setState({ panels, snapRequest: { kind: "view", x: 280, y: 52, scale, nonce: Math.random() } });
        }, { width, scale });
        await settle(page);
        const card = page.locator(".panel-card").first();
        expect((await card.boundingBox())!.width).toBeCloseTo(width * scale, 0);
        const { failures, checked } = await geometry(page.locator("body"));
        const link = card.getByRole("link", { name: "Open FactoryForm" });
        await link.click({ trial: true });
        await link.focus();
        await expect(link).toBeFocused();
        console.log(`${width} px, ${scale}×, ${checked} controls`);
        expect(checked).toBeGreaterThan(10);
        expect.soft(failures, `${width} px at ${scale}×`).toEqual([]);
        await card.screenshot({ path: info.outputPath(`run-${width}-${scale}.png`) });
      }
    }
    const refresh = () => page.evaluate(() => window.dispatchEvent(new Event("fixture:refresh")));
    await refresh();
    await expect(page.locator(".ftwin [role=status]")).toHaveCount(2);
    await expect(page.locator(".ftwin .is-live")).toHaveCount(0);
    await refresh();
    await expect(page.locator(".ftwin-time")).toHaveText(["45.0 s of 42.0 s", "45.0 s of 42.0 s"]);
    await expect(page.locator(".ftwin-bar").first()).toHaveAttribute("aria-valuenow", "42");
    expect(reads).toBe(3);
  });
}
