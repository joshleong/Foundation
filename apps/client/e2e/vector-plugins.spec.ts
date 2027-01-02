/**
 * Plugins in the drawing editor (2026-12-30, Josh: "plugins that you can install into the vector tool on the right side
 * panel"): added from the shelf, their dials turned, a menu read from a table, a label on a bag, shapes cut and pasted, and
 * what a drawing goes out as. Made-up content only.
 *
 *   npm run e2e -w @foundation/client -- vector-plugins
 */
import { test, expect, type Browser, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-30_vector-tools";
type Shape = { id: string; type: string; name?: string; in?: string; x: number; y: number; w: number; h: number; made?: { by: string; with: Record<string, unknown> }; text?: { chars: string }; fills?: Array<{ kind: string; color?: string; src?: string }> };
type Panel = { id: string; panel: string; name: string; art?: { w: number; h: number; mm?: boolean; on?: { by: string; shown?: boolean } } };
type Win = { __foundation: { getState(): { panels: Record<string, Panel>; media: Record<string, { name: string; src: string }> }; setState(p: object): void }; __foundationBoard(): { vectorNodes(id: string): Shape[] } };
const shapes = (p: Page, id: string) => p.evaluate((i) => (window as unknown as Win).__foundationBoard().vectorNodes(i), id);
const drawings = (p: Page) => p.evaluate(() => Object.values((window as unknown as Win).__foundation.getState().panels).filter((o) => o.panel === "vector"));
const artOf = (p: Page, id: string) => p.evaluate((i) => (window as unknown as Win).__foundation.getState().panels[i]!.art!, id);
const words = async (p: Page, id: string) => (await shapes(p, id)).flatMap((s) => (s.text ? [s.text.chars] : [])).join(" | ");

async function grid(browser: Browser, scheme: "dark" | "light" = "light") {
  mkdirSync(SHOTS, { recursive: true });
  const who = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme });
  await who.context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = [];
  who.page.on("pageerror", (e) => errors.push(e.message));
  const made = await who.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Plugins ${Date.now().toString(36)}` } });
  const board = ((await made.json()) as { id: string }).id;
  const tool = async (name: string, data: object) => {
    const r = await who.context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
    expect(r.ok(), await r.text()).toBe(true);
    return r.json();
  };
  await tool("add_section", { name: "Brand" });
  return { ...who, board, tool, errors };
}
const paint = (color: string) => [{ kind: "solid", color }];
async function opened(g: Awaited<ReturnType<typeof grid>>, shapes: object[] = [{ id: "sheet", type: "rect", name: "Sheet", at: 0, x: 0, y: 0, w: 640, h: 400, fills: paint("#ffffff") }]) {
  await g.tool("add_drawing", { section: "Brand", name: "Work", w: 640, h: 400, shapes });
  await g.page.goto(`/?board=${g.board}`);
  await waitLive(g.page);
  await expect.poll(async () => (await drawings(g.page)).length).toBeGreaterThan(0);
  const id = (await drawings(g.page)).find((d) => d.name === "Work")!.id;
  await g.page.evaluate((i) => (window as unknown as Win).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), id);
  await settle(g.page, 1500);
  await g.page.locator(`.obj-slot[data-obj-id="${id}"] .vector-card`).dblclick();
  await expect(g.page.locator("[data-vector-editor]")).toBeVisible();
  return id;
}
const tab = (p: Page, name: string) => p.getByRole("tab", { name, exact: true }).click();
const use = async (p: Page, plugin: string) => {
  await tab(p, "Plugins");
  await p.locator(`[data-plugin="foundation.${plugin}"] .vector-plugin-use`).click();
};
const madeBy = async (p: Page, id: string, plugin: string) => (await shapes(p, id)).find((s) => s.made?.by === `foundation.${plugin}`);

test("a menu: added from the shelf, retyped, given a look, read from a table, undone, taken apart", async ({ browser }) => {
  const g = await grid(browser);
  const p = g.page;
  await g.tool("add_table", { section: "Brand", name: "Drinks", columns: ["Section", "Name", "About", "Price"], rows: [["Hot", "Cortado", "Small and strong", "4"], ["", "Hojicha", "Roasted green tea", "5"], ["Cold", "Tonic", "Over ice", "6"]] });
  const id = await opened(g);
  await tab(p, "Plugins");
  await expect(p.locator('[data-plugin="foundation.menu"]')).toBeVisible();
  await p.screenshot({ path: `${SHOTS}/shelf-day.png` });
  await use(p, "menu");
  await expect.poll(async () => (await madeBy(p, id, "menu"))?.type, { timeout: 20_000 }).toBe("group");
  // the first thing on an empty sheet sets its size, in millimetres
  await expect.poll(async () => (await artOf(p, id)).mm).toBe(true);
  await expect(p.locator("[data-vector-made='foundation.menu']")).toBeVisible();
  await settle(p, 500);
  await p.screenshot({ path: `${SHOTS}/menu-day.png` });

  const title = p.locator('[data-dial="title"] :is(input, textarea)');
  await title.fill("Harbour");
  await title.blur();
  await expect.poll(() => words(p, id)).toContain("Harbour");

  await p.locator('[data-dial="items"]').getByRole("button", { name: "From a table…" }).click();
  await p.locator(".context-menu").getByRole("button", { name: "Drinks" }).click();
  await expect.poll(() => words(p, id)).toContain("Hojicha");
  await expect(p.getByText("Reads Drinks")).toBeVisible();
  expect(await words(p, id)).not.toContain("Flat white");
  await p.screenshot({ path: `${SHOTS}/menu-from-table-day.png` });

  // one press, one step back
  await p.locator("[data-vector-stage]").click({ position: { x: 6, y: 6 } });
  await p.keyboard.press("Control+z");
  await expect.poll(() => words(p, id)).not.toContain("Hojicha");

  // a press on a word of it brings up the dial it came from
  const at = (await p.locator(".vector-sheet").boundingBox())!;
  const t = (await shapes(p, id)).find((s) => s.text?.chars === "Harbour")!;
  const art = await artOf(p, id);
  const over = (await madeBy(p, id, "menu"))!;
  await p.mouse.dblclick(at.x + ((over.x + t.x + 6) / art.w) * at.width, at.y + ((over.y + t.y + t.h / 2) / art.h) * at.height);
  await expect(title).toBeFocused();
  await title.blur();

  await p.getByRole("button", { name: "Take apart" }).click();
  await expect.poll(async () => (await shapes(p, id)).some((s) => s.made)).toBe(false);
  expect(await words(p, id)).toContain("Harbour");
  expect(g.errors).toEqual([]);
  await g.context.close();
});

test("a label on a bag: turned, a shape dragged on it, a picture dropped on it, shown so on the grid", async ({ browser }) => {
  const g = await grid(browser);
  const p = g.page;
  const id = await opened(g);
  await use(p, "label");
  await expect.poll(async () => !!(await madeBy(p, id, "label")), { timeout: 20_000 }).toBe(true);
  await p.locator("[data-vector-stage]").click({ position: { x: 6, y: 6 } });
  await p.getByRole("button", { name: "Find more" }).click();
  await use(p, "coffee-bag");
  await expect.poll(async () => (await artOf(p, id)).on?.by).toBe("foundation.coffee-bag");
  const stand = p.locator("[data-vector-stand][data-ready]");
  await expect(stand).toBeVisible({ timeout: 30_000 });
  await settle(p, 2500);
  await p.screenshot({ path: `${SHOTS}/bag-day.png` });

  // a drag beside the label turns the bag; one on it moves the label
  const box = (await stand.boundingBox())!;
  const seen = () => stand.locator("canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL().length);
  const was = await seen();
  await p.mouse.move(box.x + 40, box.y + 60);
  await p.mouse.down();
  await p.mouse.move(box.x + 120, box.y + 60, { steps: 4 });
  await p.mouse.up();
  expect(await seen()).not.toBe(was);
  await p.mouse.move(box.x + 120, box.y + 60);
  await p.mouse.down();
  await p.mouse.move(box.x + 40, box.y + 60, { steps: 4 });
  await p.mouse.up();
  const before = (await madeBy(p, id, "label"))!;
  await p.mouse.move(box.x + box.width / 2 - 10, box.y + box.height * 0.55);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2 + 10, box.y + box.height * 0.5, { steps: 5 });
  await p.mouse.up();
  await expect.poll(async () => { const n = (await madeBy(p, id, "label"))!; return n.x > before.x && n.y < before.y; }).toBe(true);
  await p.keyboard.press("Control+z");

  // a picture let go on it lands there
  const png = readFileSync(new URL("../src-tauri/icons/32x32.png", import.meta.url)).toString("base64");
  await stand.evaluate((el, data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "stamp.png", { type: "image/png" }));
    const r = el.getBoundingClientRect();
    const at = { clientX: r.x + r.width / 2, clientY: r.y + r.height * 0.55, dataTransfer: dt, bubbles: true, cancelable: true };
    el.dispatchEvent(new DragEvent("dragover", at));
    el.dispatchEvent(new DragEvent("drop", at));
  }, png);
  await expect.poll(async () => (await shapes(p, id)).filter((s) => s.type === "image").length, { timeout: 15_000 }).toBe(1);

  await p.getByText("Show it so on the grid").click();
  await expect.poll(async () => (await artOf(p, id)).on?.shown).toBe(true);
  await tab(p, "Files");
  await p.getByRole("button", { name: "Put it on the grid" }).click();
  await expect.poll(() => p.evaluate(() => Object.values((window as unknown as Win).__foundation.getState().media).filter((m) => m.src.includes("/files/")).length), { timeout: 15_000 }).toBe(1);
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  if (await p.locator("[data-vector-editor]").isVisible()) await p.keyboard.press("Escape");
  await expect(p.locator("[data-vector-editor]")).toHaveCount(0);
  await expect(p.locator(".vector-shot")).toBeVisible({ timeout: 30_000 });
  await settle(p, 800);
  await p.screenshot({ path: `${SHOTS}/bag-on-the-grid-day.png` });
  expect(g.errors).toEqual([]);
  await g.context.close();
});

test("picked shapes are repeated and put back; cut, pasted, and pasted onto the grid; the files say what they are", async ({ browser }) => {
  const g = await grid(browser, "dark");
  const p = g.page;
  const id = await opened(g, [
    { id: "dot", type: "ellipse", name: "Dot", at: 1, x: 60, y: 60, w: 40, h: 40, fills: paint("#325bb4") },
    { id: "edge", type: "rect", name: "Edge", at: 0, x: 0, y: 0, w: 640, h: 400, stroke: { paints: paint("#201e19"), w: 1 }, job: "cut" },
  ]);
  await p.locator('[data-vector-layer="dot"] .vector-row-name').click();
  await use(p, "repeat");
  await expect.poll(async () => (await shapes(p, id)).filter((s) => s.type === "ellipse").length, { timeout: 20_000 }).toBe(12);
  expect((await shapes(p, id)).some((s) => s.id === "dot"), "it takes the place of what it was given").toBe(false);
  await p.screenshot({ path: `${SHOTS}/repeat-night.png` });
  await p.getByRole("button", { name: "Put back" }).click();
  await expect.poll(async () => (await shapes(p, id)).filter((s) => s.type === "ellipse").map((s) => [s.x, s.y])).toEqual([[60, 60]]);

  // cut and pasted in the drawing, then onto the grid
  await p.locator("[data-vector-stage]").focus().catch(() => {});
  await p.keyboard.press("ControlOrMeta+x");
  await expect.poll(async () => (await shapes(p, id)).length).toBe(1);
  await p.keyboard.press("ControlOrMeta+v");
  await expect.poll(async () => (await shapes(p, id)).filter((s) => s.type === "ellipse").length).toBe(1);
  expect(await p.evaluate(() => navigator.clipboard.readText())).toMatch(/^<svg/);

  await tab(p, "Files");
  await p.getByRole("button", { name: "What it will do" }).click();
  await expect(p.locator(".vector-sheet-said")).toContainText("Cut: red, 1 outline");
  await expect(p.locator(".vector-sheet-said")).toContainText("Engrave: black, 1 outline");
  const saved = async (name: string) => {
    const [file] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name, exact: true }).click()]);
    return { name: file.suggestedFilename(), text: readFileSync((await file.path())!, "utf8") };
  };
  const svg = await saved("Laser SVG");
  expect(svg.name).toBe("Work laser.svg");
  expect(svg.text).toContain('width="100mm"');
  expect((await saved("Laser DXF")).text).toContain("AC1009");
  expect((await saved("Save as PNG")).name).toBe("Work.png");
  expect((await saved("Email…")).text).toContain("X-Unsent: 1");
  await p.screenshot({ path: `${SHOTS}/files-night.png` });
  await p.getByRole("button", { name: "Picture to chat…" }).click();
  await expect(p.locator(".chat-share")).toBeVisible();
  await settle(p, 400);
  // over the drawing it was asked for from, not under it
  expect(await p.locator(".chat-share").evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + 20)); })).toBe(true);
  await expect.poll(() => p.locator(".chat-share-seen").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(2048);
  await p.screenshot({ path: `${SHOTS}/to-chat-night.png` });
  // sent by a press, to one conversation: the picture itself is what arrives
  await p.locator("[data-share-row]").first().click();
  const [posted] = await Promise.all([p.waitForResponse((r) => /\/api\/chat\/channels\/[^/]+\/messages$/.test(r.url()) && r.request().method() === "POST"), p.locator("[data-share-send]").click()]);
  expect(((await posted.json()) as { message: { files: Array<{ name: string; mime: string }> } }).message.files).toMatchObject([{ name: "Work.png", mime: "image/png" }]);
  await expect(p.locator(".chat-share")).toHaveCount(0);

  while (await p.locator("[data-vector-editor]").isVisible()) await p.keyboard.press("Escape");
  await p.locator(`.section-card`).first().hover();
  await p.keyboard.press("ControlOrMeta+v");
  await expect.poll(async () => (await drawings(p)).length).toBe(2);
  expect(g.errors).toEqual([]);
  await g.context.close();
});

test("the right-click menu in a drawing: shapes joined, one pulled out onto the grid; and the grid's own menus", async ({ browser }) => {
  for (const scheme of ["light", "dark"] as const) {
    const g = await grid(browser, scheme);
    const p = g.page;
    const id = await opened(g, [
      { id: "sheet", type: "rect", name: "Sheet", at: 0, x: 0, y: 0, w: 640, h: 400, fills: paint("#ffffff"), locked: true },
      { id: "a", type: "ellipse", name: "A", at: 1, x: 100, y: 100, w: 120, h: 120, fills: paint("#325bb4") },
      { id: "b", type: "rect", name: "B", at: 2, x: 170, y: 130, w: 140, h: 120, fills: paint("#d9a441") },
    ]);
    const on = async (x: number, y: number) => { const b = (await p.locator(".vector-sheet").boundingBox())!; return [b.x + (x / 640) * b.width, b.y + (y / 400) * b.height] as const; };
    await p.mouse.click(...(await on(120, 160)));
    await p.keyboard.down("Shift");
    await p.mouse.click(...(await on(280, 200)));
    await p.keyboard.up("Shift");
    await p.mouse.click(...(await on(280, 200)), { button: "right" });
    const menu = p.locator(".context-menu");
    await expect(menu).toBeVisible();
    await settle(p, 400);
    await p.screenshot({ path: `${SHOTS}/menu-in-drawing-${scheme === "light" ? "day" : "night"}.png` });
    await menu.getByRole("button", { name: "Unite" }).click();
    await expect.poll(async () => (await shapes(p, id)).map((s) => s.type)).toEqual(["rect", "path"]);
    await p.mouse.click(...(await on(250, 200)), { button: "right" });
    await menu.getByRole("button", { name: "Pull out onto the grid" }).click();
    await expect.poll(async () => (await drawings(p)).length).toBe(2);
    while (await p.locator("[data-vector-editor]").isVisible()) await p.keyboard.press("Escape");
    // the grid's menus, a step larger, each part of them in its own tint
    const sec = (await p.locator(".section-card").first().boundingBox())!;
    await p.mouse.click(Math.min(1300, sec.x + sec.width - 60), Math.min(820, sec.y + sec.height - 60), { button: "right" });
    await expect(menu).toBeVisible();
    await settle(p, 400);
    await p.screenshot({ path: `${SHOTS}/menu-section-${scheme === "light" ? "day" : "night"}.png` });
    const row = (await menu.locator(".menu-item").first().boundingBox())!;
    expect(row.height).toBe(38);
    await p.keyboard.press("Escape");
    await p.locator(`.obj-slot[data-obj-id="${id}"] .vector-card`).click({ button: "right" });
    await expect(menu).toBeVisible();
    await settle(p, 400);
    await p.screenshot({ path: `${SHOTS}/menu-card-${scheme === "light" ? "day" : "night"}.png` });
    expect(g.errors).toEqual([]);
    await g.context.close();
  }
});

test("a script brought from a file is a plugin; one that isn't is said to be none", async ({ browser }) => {
  const g = await grid(browser);
  const p = g.page;
  const id = await opened(g);
  await tab(p, "Plugins");
  const bring = async (name: string, text: string) => {
    const [pick] = await Promise.all([p.waitForEvent("filechooser"), p.getByRole("button", { name: "Add one from a file…" }).click()]);
    await pick.setFiles({ name, mimeType: "text/plain", buffer: Buffer.from(text) });
  };
  await bring("bad.rhai", "fn about() { 1 }");
  await expect(p.locator(".toast", { hasText: "bad.rhai isn't a plugin" })).toBeVisible();
  await bring("moon.rhai", 'fn about() { #{ name: "Moon", kind: "make", about: "A moon.", dials: [#{ id: "r", name: "Size", kind: "number", min: 1, max: 100, value: 40 }] } }\nfn draw(p) { [circle(p.w / 2, p.h / 2, p.r).fill("#d9a441").cut(circle(p.w / 2 + p.r / 2, p.h / 2, p.r))] }');
  await p.locator('[data-plugin="own.moon"] .vector-plugin-use').click();
  await expect.poll(async () => (await shapes(p, id)).some((s) => s.made?.by === "own.moon"), { timeout: 15_000 }).toBe(true);
  await p.reload();
  await waitLive(p);
  expect(await p.evaluate(() => localStorage.getItem("foundation:vector-plugins"))).toContain("own.moon");
  await g.context.close();
});
