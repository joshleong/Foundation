/**
 * Screens in the room (docs/screens.md), two browsers: a wall that is nobody (#/screen, its own cookies) and
 * Kai at a desk with the Clipboard open. The wall is paired by its code, shown a grid, follows Kai's view as
 * it moves and as Kai presents, goes back to the whole grid, gets a new card live, and rests on Stop. With
 * its own cookie it reads that grid and nothing else.
 * Evidence: docs/evidence/2026-12-25_screens/follow/.
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-25_screens/follow";
mkdirSync(SHOTS, { recursive: true });

/** where a card stands in a page's window: its middle and its size */
async function centreOn(page: Page, id: string) {
  return page.locator(`.obj-slot[data-obj-id="${id}"] .frame-card`).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width };
  });
}

test("a wall is paired, shown a grid, follows a person's view and their Present, and rests", async ({ browser }) => {
  const wallCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, colorScheme: "dark" });
  const wall = await wallCtx.newPage();
  let loads = 0;
  wall.on("load", () => loads++);
  await wall.goto("/#/screen");
  const code = ((await wall.locator(".screen-code").textContent()) ?? "").replace(/\s/g, "");
  expect(code).toMatch(/^[A-Z0-9]{6}$/);

  const { context, page } = await person(browser, "Kai", "kai@normal.dev");
  const post = async (path: string, data: unknown) => {
    const r = await context.request.post(`${CLIENT}${path}`, { headers: { origin: CLIENT }, data });
    expect(r.ok(), `${path}: ${r.status()}`).toBe(true);
    return r.json();
  };
  const board = (await post("/api/boards", { name: "Wall check" })).id as string;
  const note = (title: string) => post(`/api/boards/${board}/tools/add_note`, { title, markdown: `## ${title}\n\n- one\n- two` });
  await note("Goals");
  await note("Risks");
  await page.goto(`/?board=${board}`);
  await expect(page.locator("[data-obj-id]")).toHaveCount(2);

  await page.getByRole("button", { name: "Open Clipboard" }).click();
  await page.getByRole("button", { name: "Pair a screen" }).click();
  await page.getByLabel("The code on the screen").fill(code.toLowerCase());
  await page.getByLabel("What to call this screen").fill("Review wall");
  await page.getByRole("button", { name: "Pair", exact: true }).click();
  const row = page.locator(".scr-row", { hasText: "Review wall" });
  await expect(row).toBeVisible();
  await expect(wall.locator(".screen-name")).toHaveText("Review wall");

  await row.getByRole("button", { name: "Show", exact: true }).click();
  await expect(wall.locator("[data-obj-id]")).toHaveCount(2, { timeout: 20_000 });
  await expect(wall.locator(".hud-room")).toBeHidden();
  await settle(wall, 1500);
  const risks = await wall.locator("[data-obj-id]", { hasText: "Risks" }).first().getAttribute("data-obj-id");
  const whole = (await centreOn(wall, risks!)).w;
  expect(whole).toBeGreaterThan(100);
  const loaded = loads;

  // Follow me: Kai frames one card, and the wall frames it too, larger than in the whole grid
  await row.getByRole("button", { name: "Follow me" }).click();
  await expect(page.locator(".scr-lead")).toContainText("Review wall follows your view");
  await expect(row).toContainText("Following Kai");
  await page.evaluate((id) => (window as unknown as { __foundation: { setState(p: unknown): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), risks);
  await expect.poll(async () => (await centreOn(wall, risks!)).w, { timeout: 15_000 }).toBeGreaterThan(whole * 1.5);
  await settle(wall, 1200);
  const near = await centreOn(wall, risks!);
  expect(Math.abs(near.x - 960)).toBeLessThan(80);
  expect(Math.abs(near.y - 540)).toBeLessThan(80);
  await page.screenshot({ path: `${SHOTS}/01_kai-looks-at-one-card.png` });
  await wall.screenshot({ path: `${SHOTS}/02_wall-follows.png` });

  // Present: the chrome goes on Kai's side, and the wall steps with it
  await page.keyboard.press("p");
  await expect(page.locator(".scr-lead")).toHaveCount(0);
  await expect.poll(async () => (await centreOn(wall, risks!)).w, { timeout: 10_000 }).toBeLessThan(near.w * 0.8);
  await settle(wall, 1200);
  await page.screenshot({ path: `${SHOTS}/03_kai-presents.png` });
  await wall.screenshot({ path: `${SHOTS}/04_wall-follows-present.png` });
  await page.keyboard.press("Escape");
  await expect(page.locator(".scr-lead")).toBeVisible();

  // Stop following: the wall keeps the grid and frames the whole of it; it never reloaded for any of this
  await page.locator(".scr-lead").getByRole("button", { name: "Stop" }).click();
  await expect.poll(async () => Math.abs((await centreOn(wall, risks!)).w - whole), { timeout: 10_000 }).toBeLessThan(4);
  expect(loads).toBe(loaded);
  await note("Today");
  await expect(wall.locator("[data-obj-id]")).toHaveCount(3);

  const asWall = async (path: string, method = "GET") => (await wallCtx.request.fetch(`${CLIENT}${path}`, { method, headers: { origin: CLIENT }, ...(method === "POST" ? { data: {} } : {}) })).status();
  expect(await asWall(`/api/boards/${board}/history?limit=1`)).toBe(200);
  expect(await asWall("/api/boards/company/history?limit=1")).toBe(404);
  for (const path of ["/api/chat/channels", "/api/screens"]) expect(await asWall(path), path).toBe(403);
  expect(await asWall(`/api/boards/${board}/tools/add_note`, "POST")).toBe(403);

  await row.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(wall.locator(".screen-name")).toHaveText("Review wall", { timeout: 15_000 });
  expect(await asWall(`/api/boards/${board}/history?limit=1`)).toBe(404);
  await context.close();
  await wallCtx.close();
});
