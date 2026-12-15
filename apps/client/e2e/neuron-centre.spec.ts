/**
 * The neuron view shows the primitive at its centre (2026-12-09, Josh: "the neuron view should always show the
 * primitive at the center of the neuron view, to get an idea of what the data is actually going to export and the
 * type"): a table as its header, column types and rows with what it sends out and the type; a picture as itself,
 * with the plain statement that no wire leaves it.
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, frame } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-09_neuron-centre";
let page: Page;

test.describe.configure({ mode: "serial" });

const add = async (what: RegExp) => {
  const sec = page.locator(".section-card[data-section-id]").first();
  const b = (await sec.boundingBox())!;
  await page.mouse.click(b.x + b.width * 0.8, b.y + b.height * 0.85, { button: "right" });
  await page.locator(".context-menu .menu-page").getByRole("button", { name: what }).click();
  await expect(page.locator(".context-menu")).toHaveCount(0);
  await settle(page, 900);
};
const ids = (kind: "tables" | "media") => page.evaluate((k) => Object.keys((window as unknown as { __foundation: { getState(): Record<string, object> } }).__foundation.getState()[k]), kind);

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const p = await person(browser, "Ada Test", "ada-neuron@normal.dev");
  page = p.page;
  const made = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Neuron ${Date.now().toString(36)}` } });
  await page.goto(`/?board=${((await made.json()) as { id: string }).id}`);
  await page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
  await frame(page, "all");
});

test("a table's neuron view has the table at its centre, and says what it sends out and its type", async () => {
  await add(/^.?\s*Table$/);
  const [table] = await ids("tables");
  const t = page.locator(`.obj-slot[data-obj-id="${table}"]`);
  // a header and a row, and a typed column
  await page.evaluate((id) => {
    const w = (window as unknown as { __foundation: { workbook: { setCell(t: string, c: number, r: number, v: string): void } } }).__foundation.workbook;
    [["Part", "Qty"], ["Rim", "4"], ["Hub", "2"]].forEach((row, r) => row.forEach((v, c) => w.setCell(id, c, r, v)));
  }, table);
  await t.locator('.colhead[data-col="B"]').hover();
  await t.locator('.colhead[data-col="B"] [data-col-menu]').click();
  await page.locator(".context-menu").getByRole("button", { name: /Number/ }).click();
  await t.locator(".table-header").click({ button: "right", position: { x: 60, y: 12 } });
  await page.locator(".context-menu").getByRole("button", { name: /Neuron view/ }).click();
  const centre = page.locator('[data-neuron-centre="table"]');
  await expect(centre).toBeVisible({ timeout: 10_000 });
  await expect(centre.locator('[data-neuron-prim="table"]')).toContainText("Part");
  await expect(centre.locator('[data-neuron-prim="table"]')).toContainText("Rim");
  await expect(centre.locator('th[data-neuron-col-type="number"]')).toHaveCount(1);
  const out = centre.locator('[data-neuron-io="out"] li[data-neuron-give="rows"]');
  await expect(out).toHaveAttribute("data-neuron-give-type", "data");
  await expect(out.locator(".neuron-give-shape")).toContainText(/columns/);
  await settle(page, 900);
  await page.screenshot({ path: `${SHOTS}/01_table-at-the-centre-night.png` });
  await page.keyboard.press("Escape");
  await expect(page.locator(".neuron:not(.is-inline)")).toHaveCount(0);
});

test("a picture's neuron view has the picture at its centre, and says no wire leaves it", async () => {
  const b64 = await page.evaluate(async () => {
    const cv = new OffscreenCanvas(320, 220);
    const g = cv.getContext("2d")!;
    g.fillStyle = "#325bb4";
    g.fillRect(0, 0, 320, 220);
    const bytes = new Uint8Array(await (await cv.convertToBlob({ type: "image/png" })).arrayBuffer());
    let s = "";
    for (const x of bytes) s += String.fromCharCode(x);
    return btoa(s);
  });
  await page.locator('input[type="file"]').first().setInputFiles({ name: "blue.png", mimeType: "image/png", buffer: Buffer.from(b64, "base64") });
  await expect.poll(async () => (await ids("media")).length, { timeout: 20_000 }).toBe(1);
  await settle(page, 1500);
  const [pic] = await ids("media");
  await page.locator(`[data-media-id="${pic}"]`).click({ button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /Neuron view/ }).click();
  const centre = page.locator('[data-neuron-centre="media"]');
  await expect(centre).toBeVisible({ timeout: 10_000 });
  await expect(centre.locator('[data-neuron-prim="picture"] img')).toBeVisible();
  await expect(centre.locator('[data-neuron-io-none="out"]')).toBeVisible();
  await settle(page, 900);
  await page.screenshot({ path: `${SHOTS}/02_picture-at-the-centre-night.png` });
  await page.keyboard.press("Escape");
});
