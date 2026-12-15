/**
 * A table's edge and a white picture's (2026-12-12, Josh: "The table needs a clearer stroke around the table itself,
 * possibly a larger grey around the sides"; "The images that are white seem to have a partial stroke around them and
 * not complete, it should be complete line (very light) and rely on a light shadow to help provide separation. If
 * re-size happens it would be nice to see the rest of the grey background like on other cards, and just highlight
 * the area in a faded way to re-size it").
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, frame } from "./helpers";

const TAG = process.env.SHOT_TAG ?? "after";
const SHOTS = `../../docs/evidence/2026-12-12_table-picture-edges/${TAG}`;
const st = (page: Page) => page.evaluate(() => (window as unknown as { __foundation: { getState(): unknown } }).__foundation.getState()) as Promise<{ tables: Record<string, unknown>; media: Record<string, { id: string; src: string }> }>;

for (const scheme of ["light", "dark"] as const) {
  test(`edges, in ${scheme}`, async ({ browser }) => {
    test.setTimeout(180_000);
    mkdirSync(SHOTS, { recursive: true });
    const p = await person(browser, "Ada Test", `ada-edge-${scheme}@normal.dev`, "company", { colorScheme: scheme, deviceScaleFactor: 2 });
    const page = p.page;
    const made = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Edges ${Date.now().toString(36)}` } });
    const board = ((await made.json()) as { id: string }).id;
    await page.goto(`/?board=${board}`);
    await page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
    await frame(page, "all");
    const sec = (await page.locator(".section-card[data-section-id]").first().boundingBox())!;
    await page.mouse.click(sec.x + sec.width * 0.75, sec.y + sec.height * 0.8, { button: "right" });
    await page.locator(".context-menu .menu-page").getByRole("button", { name: /^.?\s*Table$/ }).click();
    await settle(page, 900);
    // a white picture with a little drawn on it
    const png = await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 600;
      c.height = 400;
      const g = c.getContext("2d")!;
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, 600, 400);
      g.strokeStyle = "#5a6b80";
      g.lineWidth = 6;
      g.strokeRect(160, 120, 280, 160);
      g.fillStyle = "#1f2a36";
      g.font = "600 30px sans-serif";
      g.fillText("A white drawing", 180, 90);
      return c.toDataURL("image/png").split(",")[1];
    });
    await page.locator('input[type="file"]').first().setInputFiles({ name: "white.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await expect.poll(async () => Object.values((await st(page)).media).filter((m) => m.src.startsWith("/files/")).length, { timeout: 20_000 }).toBe(1);
    await frame(page, "all");
    await page.mouse.move(4, 450);
    await settle(page, 800);
    const table = page.locator(".table-anchor .table-card").first();
    const pic = page.locator(".frame-anchor:has(.media-card) .frame-card").first();
    const near = async (n: string, l: typeof table, pad = 40) => {
      const b = (await l.boundingBox())!;
      await page.screenshot({ path: `${SHOTS}/${n}-${scheme}.png`, clip: { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad - 40), width: b.width + pad * 2, height: b.height + pad * 2 + 40 } });
    };
    await near("01_table-rest", table);
    await near("02_picture-rest", pic);
    await table.hover({ position: { x: 120, y: 120 } });
    await settle(page, 600);
    await near("03_table-hover", table);
    await pic.hover({ position: { x: 60, y: 60 } });
    await settle(page, 600);
    await near("04_picture-hover", pic);
    // the pointer on its right edge, where it is sized
    const b = (await pic.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.move(b.x + b.width + 2, b.y + b.height / 2, { steps: 4 });
    await settle(page, 600);
    await near("05_picture-resize-edge", pic);
    await page.mouse.move(b.x + b.width + 1, b.y + b.height + 1, { steps: 3 });
    await settle(page, 600);
    await near("06_picture-resize-corner", pic);
    await p.context.close();
  });
}
