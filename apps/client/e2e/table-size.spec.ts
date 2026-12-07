/**
 * A table pulled to a size on the grid by its corner (2026-12-06, plan card table-ribbon; Josh: "Tables are
 * not-resizable on the grid"): the card keeps the size, its cells scroll inside under their letters and numbers,
 * the size is the board's (TableDoc.w/h), and a double-click on the corner gives it back to its cells.
 *
 *   npm run e2e -w @foundation/client -- table-size
 */
import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-06_table-size";
type T = { id: string; w?: number; h?: number; cols: number; rows: number };
type Store = { getState(): { tables: Record<string, T> }; setState(p: object): void };

test("a table's corner sizes its card; its cells scroll inside; a double-click gives the size back", async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const { page: ada, context } = await person(browser, "Ada Test", "ada@normal.dev");
  const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Size ${Date.now().toString(36)}` } });
  const board = ((await made.json()) as { id: string }).id;
  const tool = (name: string, data: object) => context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
  await tool("add_section", { name: "Stock" });
  const rows = Array.from({ length: 14 }, (_, i) => [`Part ${i + 1}`, String(10 + i), "bin " + (i % 4)]);
  await tool("add_table", { section: "Stock", name: "On hand", columns: ["Part", "Count", "Where"], rows });
  await ada.goto(`/?board=${board}`);
  const tables = () => ada.evaluate(() => Object.values((window as unknown as { __foundation: Store }).__foundation.getState().tables));
  await expect.poll(async () => (await tables()).length, { timeout: 30_000 }).toBe(1);
  const t0 = (await tables())[0];
  expect(t0.w).toBeUndefined();
  await ada.mouse.move(4, 450);
  await ada.evaluate((i) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), t0.id);
  await settle(ada, 1500);

  const anchor = ada.locator(".table-anchor").first();
  const card = anchor.locator(".table-card");
  const before = (await card.boundingBox())!;
  await card.hover();
  const corner = anchor.locator(".table-resize");
  await expect(corner).toBeVisible();
  const c = (await corner.boundingBox())!;
  await ada.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await ada.mouse.down();
  await ada.mouse.move(c.x - 120, c.y - before.height * 0.45, { steps: 8 });
  await ada.mouse.up();
  await settle(ada, 400);

  const t1 = (await tables())[0];
  expect(t1.w).toBeGreaterThan(100);
  expect(t1.h).toBeGreaterThan(100);
  const after = (await card.boundingBox())!;
  expect(after.width).toBeLessThan(before.width - 60);
  expect(after.height).toBeLessThan(before.height * 0.75);
  // its cells scroll inside, the letters held at the top
  const sheet = anchor.locator(".sheet");
  expect(await sheet.evaluate((el) => el.scrollHeight > el.clientHeight + 20)).toBe(true);
  await sheet.evaluate((el) => (el.scrollTop = 120));
  const head = await anchor.locator(".colhead").first().boundingBox();
  const top = await sheet.boundingBox();
  expect(Math.abs(head!.y - top!.y)).toBeLessThan(3);
  // the size is the board's: it is there after a reload
  await ada.reload();
  await expect.poll(async () => (await tables())[0]?.w, { timeout: 30_000 }).toBe(t1.w);
  await ada.mouse.move(4, 450);
  await ada.evaluate((i) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), t0.id);
  await settle(ada, 1500);
  await ada.locator(".table-anchor .table-card").first().hover();
  await settle(ada, 300);
  await ada.screenshot({ path: `${SHOTS}/01_sized-scrolls-inside-night.png` });

  // a double-click on the corner: as large as its cells again
  await ada.locator(".table-anchor .table-resize").first().dblclick();
  await expect.poll(async () => (await tables())[0].w).toBeUndefined();
  await settle(ada, 300);
  await ada.screenshot({ path: `${SHOTS}/02_back-to-its-cells-night.png` });
  await context.close();
});
