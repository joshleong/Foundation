/**
 * Tables and maps on the grid: a table's title, selection tools and raised row and
 * column headers, columns that hold more than text (a picture, a checkbox), a picture in a cell that is easy to
 * leave ("it was very difficult to get back to the grid, the preview took over the screen, please test for this in
 * the future"), and a map that stands alone with a line to look an address up. The lookup itself is not made here
 * (it leaves Foundation; apps/server/test/geocode.test.ts holds it against a stand-in).
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, selectCard, settle, frame } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-09_tables-maps";
let page: Page;

test.describe.configure({ mode: "serial" });

type St = { tables: Record<string, { id: string; colTypes?: (string | null)[] }>; maps: Record<string, { id: string; sourceTableId: string | null; places?: unknown[] }>; sections: Record<string, { id: string }> };
const st = () => page.evaluate(() => (window as unknown as { __foundation: { getState(): unknown } }).__foundation.getState()) as Promise<St>;
const snapTo = async (id: string) => {
  await page.evaluate((id) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), id);
  await settle(page, 1400);
};
/** the paper's menu, page Add, one row */
const add = async (what: RegExp) => {
  const sec = page.locator(".section-card[data-section-id]").first();
  const b = (await sec.boundingBox())!;
  await page.mouse.click(b.x + b.width * 0.8, b.y + b.height * 0.85, { button: "right" });
  await page.locator(".context-menu .menu-page").getByRole("button", { name: what }).click();
  await expect(page.locator(".context-menu")).toHaveCount(0);
  await settle(page, 900);
};
async function png(colour: string): Promise<Buffer> {
  const b64 = await page.evaluate(async (c) => {
    const cv = new OffscreenCanvas(320, 220);
    const g = cv.getContext("2d")!;
    g.fillStyle = c;
    g.fillRect(0, 0, 320, 220);
    g.fillStyle = "#f6f3ec";
    g.fillRect(30, 30, 110, 80);
    const bytes = new Uint8Array(await (await cv.convertToBlob({ type: "image/png" })).arrayBuffer());
    let s = "";
    for (const x of bytes) s += String.fromCharCode(x);
    return btoa(s);
  }, colour);
  return Buffer.from(b64, "base64");
}

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const p = await person(browser, "Ada Test", "ada-tables@normal.dev");
  page = p.page;
  const made = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Tables ${Date.now().toString(36)}` } });
  await page.goto(`/?board=${((await made.json()) as { id: string }).id}`);
  await page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
  await frame(page, "all");
});

let table = "";
test("a table keeps its title and raised headers at rest, with actions in the selection pill", async () => {
  await add(/^.?\s*Table$/);
  table = Object.keys((await st()).tables)[0];
  expect(table).toBeTruthy();
  await snapTo(table);
  await page.mouse.click(2, 500);
  await settle(page, 600);
  const t = page.locator(`.obj-slot[data-obj-id="${table}"]`);
  const look = await t.evaluate((el) => {
    const css = (sel: string, pseudo?: string) => getComputedStyle(el.querySelector(sel)!, pseudo);
    const probe = (v: string) => {
      const d = document.createElement("i");
      d.style.background = v;
      document.body.append(d);
      const c = getComputedStyle(d).backgroundColor;
      d.remove();
      return c;
    };
    return {
      bar: css(".table-header").backgroundColor,
      underlay: css(".table-header", "::before").content,
      col: css(".colhead").backgroundColor,
      row: css(".rownum").backgroundColor,
      corner: css(".corner").backgroundColor,
      raise: probe("var(--color-raise)"),
      name: el.querySelector(".table-header")!.textContent,
    };
  });
  expect(look.underlay).toBe("none");
  expect(look.bar, "the title rests on the table's own paper").toBe("rgba(0, 0, 0, 0)");
  expect(look.col).toBe(look.raise);
  expect(look.row).toBe(look.raise);
  expect(look.corner).toBe(look.raise);
  expect(look.name).toContain("Table");
  await page.screenshot({ path: `${SHOTS}/01_table-at-rest-night.png` });
  await t.locator(".table-header").hover();
  await expect(t.locator(".card-pill")).toBeHidden();
  const pill = await selectCard(t);
  await expect(pill.locator("[data-format-toggle]")).toBeVisible();
  await expect(pill.locator("[data-table-sheet]")).toBeVisible();
  await pill.locator("[data-card-more]").click();
  await expect(page.locator(".context-menu").getByRole("button", { name: /Pin to section/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".context-menu")).toHaveCount(0);
});

test("a column holds what it is told to: a checkbox is ticked, a picture is put in", async () => {
  const t = page.locator(`.obj-slot[data-obj-id="${table}"]`);
  const setType = async (col: string, label: RegExp) => {
    await t.locator(`.colhead[data-col="${col}"]`).hover();
    await t.locator(`.colhead[data-col="${col}"] [data-col-menu]`).click();
    await page.locator(".context-menu").getByRole("button", { name: label }).click();
    await expect(page.locator(".context-menu")).toHaveCount(0);
  };
  await setType("B", /Checkbox/);
  await setType("C", /Picture/);
  expect((await st()).tables[table].colTypes?.slice(1, 3)).toEqual(["checkbox", "image"]);
  const check = t.locator("[data-cell-check]").first();
  await check.click();
  await expect(check).toHaveAttribute("aria-checked", "true");
  // a picture, picked: it is uploaded (archived) and drawn in the cell
  const chooser = page.waitForEvent("filechooser");
  await t.locator("[data-cell-add-picture]").first().click();
  await (await chooser).setFiles({ name: "part.png", mimeType: "image/png", buffer: await png("#325bb4") });
  await expect(t.locator(".cell img").first()).toBeVisible({ timeout: 20_000 });
  await page.mouse.move(2, 500);
  await settle(page, 800);
  await page.screenshot({ path: `${SHOTS}/02_column-types-night.png` });
});

test("a picture in a cell: a click only selects it; the preview opens on purpose and is left by Esc, by Back and by its scrim, the grid as it was", async () => {
  const t = page.locator(`.obj-slot[data-obj-id="${table}"]`);
  const cell = t.locator(".cell", { has: page.locator("img") }).first();
  const cam = () => page.locator(".world").evaluate((e) => (e as HTMLElement).style.transform);
  const before = await cam();
  await cell.click();
  await settle(page, 500);
  await expect(page.locator("[data-cell-preview]"), "selecting the cell opens nothing").toHaveCount(0);
  const open = async () => {
    await cell.hover();
    await cell.locator("[data-cell-preview-open]").click();
    await expect(page.locator("[data-cell-preview]")).toBeVisible();
  };
  await open();
  await expect(page.locator("[data-cell-preview-back]")).toBeFocused();
  await expect(page.locator("[data-cell-preview-back]")).toContainText(/Back to the grid/);
  await settle(page, 500);
  await page.screenshot({ path: `${SHOTS}/03_cell-picture-preview-night.png` });
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-cell-preview]")).toHaveCount(0);
  expect(await cam(), "Esc leaves the grid where it was").toBe(before);
  await open();
  await page.locator("[data-cell-preview-back]").click();
  await expect(page.locator("[data-cell-preview]")).toHaveCount(0);
  await open();
  await page.mouse.click(12, 300);
  await expect(page.locator("[data-cell-preview]")).toHaveCount(0);
  expect(await cam()).toBe(before);
});

test("a map stands alone: no table is tied to it, and it has a line to look an address up that says where the words go", async () => {
  await frame(page, "all");
  await add(/^.?\s*Map$/);
  const map = Object.values((await st()).maps)[0];
  expect(map.sourceTableId, "a new map is tied to no table, though one exists").toBeNull();
  await snapTo(map.id);
  const m = page.locator(`.obj-slot[data-obj-id="${map.id}"]`);
  await expect(m.locator("[data-map-source]")).toHaveValue("");
  await page.mouse.click(2, 500);
  await m.locator(".map-card").hover();
  const search = m.locator("[data-map-search]");
  await expect(m.locator(".card-pill")).toBeHidden();
  await expect(search).toBeHidden();
  const pill = await selectCard(m);
  await expect(pill.locator(".fs-open")).toBeVisible();
  await expect(pill.locator("[data-card-more]")).toBeVisible();
  const places = pill.locator("[data-map-tools]");
  await places.click();
  await expect(places).toHaveAttribute("aria-expanded", "true");
  await expect(m.locator("[data-map-tray] .map-3d")).toBeVisible();
  await expect(search).toBeVisible();
  expect(`${await search.getAttribute("placeholder")} ${await search.getAttribute("data-tip")} ${await search.getAttribute("aria-label")}`).toMatch(/OpenStreetMap/);
  await settle(page, 900);
  await page.screenshot({ path: `${SHOTS}/04_map-alone-night.png` });
  await places.click();
  await expect(search).toBeHidden();
});
