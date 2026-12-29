/**
 * Rune's look, live (docs/rune-script.md): a saved apps/rune/ui/*.rhai file redraws the running board
 * with no Rust build and no page reload, a script that doesn't compile leaves the last good look up and
 * says where, and the fix recovers. Headed, on the GPU, against the dev server and a hot build:
 *
 *   npm run rune:build -- --dev
 *   PERF_GPU=1 E2E_CLIENT_PORT=15450 npm run e2e -w @foundation/client -- rune-scripts
 */

import { test, expect, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CLIENT, settle, waitLive } from "./helpers";

const OUT = "../../docs/evidence/2026-12-26_rune-script";
const KIT = "../rune/ui/kit.rhai";
const hot = existsSync("public/rune/rune.json") && JSON.parse(readFileSync("public/rune/rune.json", "utf8")).hot === true;

test.skip(!process.env.PERF_GPU, "PERF_GPU=1 runs this headed, on the machine's GPU (Rune needs WebGPU)");
test.skip(!hot, "needs a hot build of the Rune renderer: npm run rune:build -- --dev");
test.skip(!!process.env.E2E_BUILD, "scripts are live only under the dev server");
test.use({
  headless: false,
  channel: process.env.PERF_CHANNEL ?? "msedge",
  launchOptions: { args: ["--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows"] },
});

type Scripts = { generation: number; components: string[]; error: { file?: string; line?: number; message: string } | null } | null;
type Hook = { camera: { x: number; y: number; scale: number; left: number; top: number }; scene(): { sections: Array<{ x: number; y: number }> } };
const scripts = (page: Page) => page.evaluate(() => (window as unknown as { __runeScripts(): Scripts }).__runeScripts());

test("a saved script redraws the board without a reload, and a broken one leaves the last good look", async ({ page }) => {
  test.setTimeout(120_000);
  const source = readFileSync(KIT, "utf8");
  expect(source).toContain("const R_PANE = 8.0;");
  mkdirSync(OUT, { recursive: true });
  try {
    const res = await page.context().request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada", email: "ada@normal.dev" } });
    expect(res.ok()).toBe(true);
    await page.addInitScript(() => {
      localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false }));
      localStorage.setItem("foundation-night", "1");
    });
    await page.goto("/?board=company&engine=rune");
    await waitLive(page);
    await page.waitForSelector(".rune-mark.is-ready", { timeout: 30_000 });
    await expect.poll(async () => (await scripts(page))?.generation ?? -1, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
    await settle(page, 1200);
    const first = (await scripts(page))!;
    expect(first.error).toBeNull();
    expect(first.components).toEqual(["card", "drop_target", "empty_cell", "grid_chrome", "section"]);
    // the page that is here now: a reload would lose this
    await page.evaluate(() => ((window as unknown as { __stayed: boolean }).__stayed = true));

    // a section's top-left corner, where its radius shows
    const corner = await page.evaluate(() => {
      const h = (window as unknown as { __foundationRune: Hook }).__foundationRune;
      const s = h.scene().sections[0]!;
      return { x: Math.max(0, h.camera.left + h.camera.x + s.x * h.camera.scale - 30), y: Math.max(0, h.camera.top + h.camera.y + s.y * h.camera.scale - 30), width: 140, height: 140 };
    });
    await page.screenshot({ path: `${OUT}/01-radius-8.png`, clip: corner });

    writeFileSync(KIT, source.replace("const R_PANE = 8.0;", "const R_PANE = 40.0;"));
    // one save can reach the page as more than one update (Windows says a write twice): each is a swap
    await expect.poll(async () => (await scripts(page))?.generation, { timeout: 15_000 }).toBeGreaterThan(first.generation);
    await settle(page, 800);
    const wide = (await scripts(page))!;
    expect(wide.error).toBeNull();
    await page.screenshot({ path: `${OUT}/02-radius-40.png`, clip: corner });

    writeFileSync(KIT, source.replace("const R_PANE = 8.0;", "const R_PANE = 40.0;\nfn broken( {"));
    await expect.poll(async () => (await scripts(page))?.error?.file, { timeout: 15_000 }).toBe("kit.rhai");
    const broken = (await scripts(page))!;
    expect(broken.error!.line).toBeGreaterThan(0);
    // nothing was swapped in: the generation is the last good one's
    expect(broken.generation).toBe(wide.generation);
    await settle(page, 800);
    await page.screenshot({ path: `${OUT}/03-broken-keeps-40.png`, clip: corner });

    writeFileSync(KIT, source);
    await expect.poll(async () => (await scripts(page))?.generation, { timeout: 15_000 }).toBeGreaterThan(wide.generation);
    expect((await scripts(page))!.error).toBeNull();
    await settle(page, 800);
    await page.screenshot({ path: `${OUT}/04-radius-8-again.png`, clip: corner });
    expect(await page.evaluate(() => (window as unknown as { __stayed?: boolean }).__stayed)).toBe(true);
  } finally {
    writeFileSync(KIT, source);
  }
});
