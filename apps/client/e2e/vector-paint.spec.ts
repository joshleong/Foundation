/**
 * Paint, layers and asking for a change in the drawing editor (2027-01-01, Josh: "some painting features built in as well
 * as layers … editing via ai which I think we should pipe through nano banana and it's segmentation analysis features").
 * Google here is a stand-in on this computer (server/test/google-standin.mjs): its pictures are an orange sky and plain
 * discs, and nothing is paid. Made-up content only.
 *
 *   npm run e2e -w @foundation/client -- vector-paint
 */
import { test, expect, type Browser, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

// a few of these paint, wait for a second person, or open the whole design page: slow on a busy computer, not stuck
test.setTimeout(240_000);
const SHOTS = "../../docs/evidence/2027-01-01_vector-paint";
type Shape = { id: string; type: string; name?: string; in?: string; at: number; x: number; y: number; w: number; h: number; hidden?: boolean; ink?: { brush: string; erase?: boolean; a?: number; pts: string }; fills?: Array<{ kind: string; src?: string }> };
type Win = { __foundation: { getState(): { panels: Record<string, { id: string; panel: string; name: string }> }; setState(p: object): void }; __foundationBoard(): { vectorNodes(id: string): Shape[] } };
const shapes = (p: Page, id: string) => p.evaluate((i) => (window as unknown as Win).__foundationBoard().vectorNodes(i), id);
const drawings = (p: Page) => p.evaluate(() => Object.values((window as unknown as Win).__foundation.getState().panels).filter((o) => o.panel === "vector"));
const strokes = async (p: Page, id: string) => (await shapes(p, id)).filter((s) => s.ink);
const fill = (color: string) => [{ kind: "solid", color }];
const LOGO = [
  { id: "sheet", type: "rect", name: "Sheet", at: 0, x: 0, y: 0, w: 800, h: 450, fills: fill("#f3ece0") },
  { id: "mark", type: "ellipse", name: "Mark", at: 1, x: 120, y: 130, w: 190, h: 190, fills: fill("#325bb4") },
  { id: "name", type: "text", name: "Name", at: 2, x: 400, y: 180, w: 340, h: 90, fills: fill("#201e19"), text: { chars: "Northvane", size: 64, weight: 600 } },
];

async function opened(browser: Browser, scheme: "dark" | "light" = "light", who = { name: "Ada Test", email: "ada@normal.dev" }) {
  mkdirSync(SHOTS, { recursive: true });
  const g = await person(browser, who.name, who.email, "company", { colorScheme: scheme });
  const errors: string[] = [];
  g.page.on("pageerror", (e) => errors.push(e.message));
  const made = await g.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Paint ${Date.now().toString(36)}` } });
  const board = ((await made.json()) as { id: string }).id;
  const tool = async (name: string, data: object) => {
    const r = await g.context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
    expect(r.ok(), await r.text()).toBe(true);
  };
  await tool("add_section", { name: "Brand" });
  await tool("add_drawing", { section: "Brand", name: "Work", w: 800, h: 450, shapes: LOGO });
  const id = await open(g.page, board);
  return { ...g, board, id, errors };
}
async function open(p: Page, board: string) {
  await p.goto(`/?board=${board}`);
  await waitLive(p);
  await expect.poll(async () => (await drawings(p)).length).toBe(1);
  const id = (await drawings(p))[0]!.id;
  await p.evaluate((i) => (window as unknown as Win).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), id);
  await settle(p, 1500);
  await p.locator(`.obj-slot[data-obj-id="${id}"] .vector-card`).dblclick();
  await expect(p.locator("[data-vector-editor]")).toBeVisible();
  await settle(p, 400);
  return id;
}
const onSheet = async (p: Page, x: number, y: number): Promise<[number, number]> => {
  const b = (await p.locator(".vector-sheet").boundingBox())!;
  return [b.x + (x / 800) * b.width, b.y + (y / 450) * b.height];
};
async function stroke(p: Page, pts: Array<[number, number]>) {
  await p.mouse.move(...(await onSheet(p, ...pts[0]!)));
  await p.mouse.down();
  for (const q of pts.slice(1)) await p.mouse.move(...(await onSheet(p, ...q)), { steps: 8 });
  await p.mouse.up();
}
/** the colour seen at a place of the sheet, off the screen itself */
async function seen(p: Page, x: number, y: number): Promise<number[]> {
  const [cx, cy] = await onSheet(p, x, y);
  const png = (await p.screenshot({ clip: { x: Math.round(cx) - 1, y: Math.round(cy) - 1, width: 3, height: 3 } })).toString("base64");
  return p.evaluate(async (b) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b}`;
    await img.decode();
    const g = Object.assign(document.createElement("canvas"), { width: 3, height: 3 }).getContext("2d")!;
    g.drawImage(img, 0, 0);
    return [...g.getImageData(1, 1, 1, 1).data.slice(0, 3)];
  }, png);
}
const near = (a: number[], b: number[], off = 24) => a.every((v, i) => Math.abs(v - b[i]!) <= off);
const PAPER = [243, 236, 224];
const BLUE = [50, 91, 180];

test("paint: a stroke is there under the hand and kept after, the rubber takes it away, undo gives it back, and another person sees it", async ({ browser }) => {
  const g = await opened(browser);
  const p = g.page;
  await p.keyboard.press("b");
  await expect(p.locator("[data-vector-brushes]")).toBeVisible();
  await p.locator('[data-brush="ink"]').click();
  await p.getByLabel("Brush colour").fill("#c8452f");
  await p.keyboard.press("Enter");
  await p.getByLabel("Width, typed").fill("24");
  await p.keyboard.press("Enter");

  // halfway through a stroke, it shows
  await p.mouse.move(...(await onSheet(p, 100, 380)));
  await p.mouse.down();
  await p.mouse.move(...(await onSheet(p, 400, 380)), { steps: 20 });
  await settle(p, 80);
  expect(near(await seen(p, 250, 380), [200, 69, 47]), "under the hand").toBe(true);
  expect(await strokes(p, g.id), "nothing is written until it lifts").toHaveLength(0);
  await p.mouse.up();
  await expect.poll(async () => (await strokes(p, g.id)).length).toBe(1);
  await settle(p, 200);
  expect(near(await seen(p, 250, 380), [200, 69, 47]), "kept").toBe(true);

  for (const [brush, y, color] of [["bristle", 60, "#2f7d4f"], ["marker", 100, "#d9a441"], ["air", 340, "#7a5cc0"], ["pencil", 420, "#201e19"]] as const) {
    await p.locator(`[data-brush="${brush}"]`).click();
    await p.getByLabel("Brush colour").fill(color);
    await p.keyboard.press("Enter");
    await stroke(p, [[80, y], [300, y - 30], [520, y + 20], [740, y - 10]]);
  }
  await expect.poll(async () => (await strokes(p, g.id)).length).toBe(5);
  const layers = (await shapes(p, g.id)).filter((s) => s.type === "paint");
  expect(layers, "all on the one layer").toHaveLength(1);
  await settle(p, 300);
  await p.screenshot({ path: `${SHOTS}/01_brushes-day.png` });

  // the rubber
  await p.keyboard.press("e");
  await p.locator('[data-brush="ink"]').click();
  await stroke(p, [[250, 350], [250, 410]]);
  await expect.poll(async () => (await strokes(p, g.id)).filter((s) => s.ink!.erase).length).toBe(1);
  await settle(p, 200);
  expect(near(await seen(p, 250, 382), PAPER), `rubbed out to the sheet: ${await seen(p, 250, 382)}`).toBe(true);
  await p.keyboard.press("Control+z");
  await expect.poll(async () => (await strokes(p, g.id)).length).toBe(5);
  await settle(p, 200);
  expect(near(await seen(p, 250, 380), [200, 69, 47]), "undo gives it back").toBe(true);

  // put the brush down: the picture of the layer takes the canvas's place, and a press on paint picks its layer
  await p.keyboard.press("v");
  await settle(p, 1200);
  await expect(p.locator(".vector-sheet foreignObject")).toHaveCount(0);
  expect(near(await seen(p, 250, 380), [200, 69, 47]), "the same, put down").toBe(true);
  await p.mouse.click(...(await onSheet(p, 20, 20)));
  await p.mouse.click(...(await onSheet(p, 250, 380)));
  await expect(p.locator(`[data-vector-layer="${layers[0]!.id}"]`)).toHaveAttribute("aria-selected", "true");
  await p.mouse.click(...(await onSheet(p, 215, 225)));
  await expect(p.locator('[data-vector-layer="mark"]'), "where there is no paint, a press goes through it").toHaveAttribute("aria-selected", "true");

  const bo = await person(browser, "Bo Test", "bo@normal.dev", g.board, { colorScheme: "light" });
  await expect.poll(async () => (await drawings(bo.page)).length).toBe(1);
  await open(bo.page, g.board);
  await settle(bo.page, 1200);
  expect(near(await seen(bo.page, 250, 380), [200, 69, 47]), "and the same to someone else").toBe(true);
  expect(g.errors).toEqual([]);
  await bo.context.close();
  await g.context.close();
});

test("layers: one is added, named, pulled behind another, hidden; the list says what is on each", async ({ browser }) => {
  const g = await opened(browser, "dark");
  const p = g.page;
  await p.getByRole("button", { name: "A new paint layer" }).first().click();
  await stroke(p, [[120, 220], [320, 230]]);
  await expect.poll(async () => (await strokes(p, g.id)).length).toBe(1);
  const layer = (await shapes(p, g.id)).find((s) => s.type === "paint")!;
  const row = (id: string) => p.locator(`[data-vector-layer="${id}"]`);
  await p.keyboard.press("v");
  await row(layer.id).locator(".vector-row-name").dblclick();
  await p.keyboard.type("Shading");
  await p.keyboard.press("Enter");
  await expect(row(layer.id)).toContainText("Shading");
  await expect(row(layer.id).locator(".vector-small img")).toBeVisible();

  // pulled under the mark
  const [from, to] = [(await row(layer.id).boundingBox())!, (await row("mark").boundingBox())!];
  await p.mouse.move(from.x + 90, from.y + from.height / 2);
  await p.mouse.down();
  await p.mouse.move(to.x + 90, to.y + to.height - 4, { steps: 8 });
  await expect(row("mark")).toHaveAttribute("data-drop", "behind");
  await p.screenshot({ path: `${SHOTS}/02_layers-night.png` });
  await p.mouse.up();
  await expect.poll(async () => { const s = await shapes(p, g.id); return s.find((n) => n.id === layer.id)!.at < s.find((n) => n.id === "mark")!.at; }).toBe(true);
  await settle(p, 800);
  expect(near(await seen(p, 215, 225), BLUE), "the mark covers it now").toBe(true);
  await p.keyboard.press("b");
  await settle(p, 400);
  await p.screenshot({ path: `${SHOTS}/07_brush-night.png` });
  await p.keyboard.press("v");
  await settle(p, 800);
  await row("mark").hover();
  await row("mark").getByRole("button", { name: "Hide" }).click();
  await settle(p, 300);
  expect(near(await seen(p, 215, 225), BLUE), "and with the mark hidden, it shows").toBe(false);
  expect(g.errors).toEqual([]);
  await g.context.close();
});

test("asking: what a key is for, an area changed and nothing outside it, things found and taken out, a split into layers", async ({ browser }) => {
  const admin = await opened(browser, "light", { name: "Admin Test", email: "admin@normal.dev" });
  const p = admin.page;
  const api = admin.context.request;
  await p.getByRole("tab", { name: "AI" }).click();
  await expect(p.locator(".v-shut")).toContainText("needs a Google key");
  await p.screenshot({ path: `${SHOTS}/03_no-key-day.png` });
  const key = await api.put(`${CLIENT}/api/agents/vendors/gemini/key`, { data: { key: `AIza${"e".repeat(35)}` } });
  expect(key.ok(), await key.text()).toBe(true);
  try {
    await p.getByRole("tab", { name: "Shape" }).click();
    await p.getByRole("tab", { name: "AI" }).click();
    await expect(p.locator(".v-shut")).toHaveCount(0);

    // what is in it, by name; the smallest thing under a press is the area
    await p.locator('[data-vector-ask="find"]').click();
    await expect(p.locator(".v-found button")).toHaveText(["blue mark", "company name"]);
    await p.getByRole("radio", { name: "Draw a box round it" }).click();
    await p.mouse.click(...(await onSheet(p, 215, 225)));
    await expect(p.locator(".vector-area")).toHaveCount(1);
    await p.screenshot({ path: `${SHOTS}/04_found-day.png` });

    // an area of its own: only that changes
    await stroke(p, [[420, 60], [620, 150]]);
    await p.getByLabel("What should change").fill("An orange sky");
    await p.locator('[data-vector-ask="change"]').click();
    await expect(p.locator('[data-vector-job][data-state="going"]')).toBeVisible();
    await expect(p.locator('[data-vector-job][data-state="done"]')).toBeVisible({ timeout: 20_000 });
    const made = (await shapes(p, admin.id)).find((s) => s.name === "An orange sky")!;
    expect(made.type).toBe("image");
    expect(made.x >= 418 && made.y >= 58 && made.x + made.w <= 622 && made.y + made.h <= 152, `inside the line: ${JSON.stringify(made)}`).toBe(true);
    await settle(p, 800);
    expect(near(await seen(p, 520, 105), PAPER), "inside, it changed").toBe(false);
    expect(near(await seen(p, 660, 105), PAPER, 2) && near(await seen(p, 625, 105), PAPER, 2) && near(await seen(p, 215, 225), BLUE, 2), "outside, not a pixel").toBe(true);
    await p.screenshot({ path: `${SHOTS}/05_changed-day.png` });
    // before and after
    await p.getByRole("button", { name: "Show how it was" }).click();
    await settle(p, 300);
    expect(near(await seen(p, 520, 105), PAPER)).toBe(true);
    await p.getByRole("button", { name: "Show the change" }).click();

    // a thing taken out is a layer of its own, where it was
    await p.getByRole("button", { name: "blue mark" }).click();
    await p.locator('[data-vector-ask="cut"]').click();
    await expect(p.locator('[data-vector-job][data-state="done"]')).toHaveCount(2, { timeout: 20_000 });
    const cut = (await shapes(p, admin.id)).find((s) => s.name === "blue mark")!;
    expect(Math.abs(cut.x + cut.w / 2 - 240) < 12 && Math.abs(cut.y + cut.h / 2 - 225) < 12, `the disc of the stand-in, where it drew it: ${JSON.stringify(cut)}`).toBe(true);

    await p.locator('[data-vector-ask="layers"]').click();
    await expect(p.locator('[data-vector-job][data-state="done"]')).toHaveCount(3, { timeout: 20_000 });
    const all = await shapes(p, admin.id);
    const group = all.find((s) => s.type === "group")!;
    expect(all.filter((s) => s.in === group.id).map((s) => s.name)).toEqual(["Background", "Layer 1", "Layer 2"]);
    await settle(p, 500);
    await p.screenshot({ path: `${SHOTS}/06_split-day.png` });

    // said no: in words, and nothing is put in
    const before = all.length;
    await p.getByLabel("What should change").fill("refuse this");
    await p.locator('[data-vector-ask="change"]').click();
    await expect(p.locator('[data-vector-job][data-state="failed"]')).toContainText("I can't make that picture", { timeout: 20_000 });
    expect((await shapes(p, admin.id)).length).toBe(before);

    // the area and the grid's own file, free
    const sent = (await (await api.get(`http://127.0.0.1:${process.env.E2E_GOOGLE_PORT}/_seen`)).json()) as Array<{ body: { store: boolean; input: Array<{ annotations?: unknown[] }> } }>;
    await p.locator('[data-vector-ask="lift"]').click();
    await expect.poll(async () => (await shapes(p, admin.id)).some((s) => s.name?.endsWith("a part"))).toBe(true);
    expect(((await (await api.get(`http://127.0.0.1:${process.env.E2E_GOOGLE_PORT}/_seen`)).json()) as unknown[]).length, "lifting asks nobody").toBe(sent.length);
    expect(sent.every((s) => s.body.store === false)).toBe(true);

    expect(admin.errors).toEqual([]);
  } finally {
    await api.delete(`${CLIENT}/api/agents/vendors/gemini/key`, { data: { confirm: true } });
    await admin.context.close();
  }
});

test("a picture's card: painted on, rubbed out; a layer with many strokes is kept as a picture and looks the same; paint is in the PNG", async ({ browser }) => {
  const g = await opened(browser);
  const p = g.page;
  // many strokes at once, as an evening's painting would leave
  const post = async (name: string, data: object) => {
    const r = await g.context.request.post(`${CLIENT}/api/boards/${g.board}/tools/${name}`, { data });
    expect(r.ok(), await r.text()).toBe(true);
  };
  const many = Array.from({ length: 245 }, (_, i) => ({ id: `s${i}`, type: "stroke", in: "layer", at: i + 1, x: 0, y: 0, w: 0, h: 0, ink: { brush: "ink", size: 40, color: i < 120 ? "#2f7d4f" : "#7a5cc0", pts: `${400 + (i % 120) * 50} ${i < 120 ? 3400 : 3900} 100 40 0 100` } }));
  await post("edit_drawing", { card: g.id, put: [{ id: "layer", type: "paint", name: "Much", at: 9, x: 0, y: 0, w: 800, h: 450, paint: { w: 2048, h: 1152 } }, ...many] });
  await expect.poll(async () => (await strokes(p, g.id)).length).toBe(245);
  await settle(p, 1500);
  const green = await seen(p, 300, 332);
  expect(near(green, [47, 125, 79]), `${green}`).toBe(true);
  await p.keyboard.press("b");
  await p.locator('[data-vector-layer="layer"] .vector-row-name').click();
  await stroke(p, [[100, 420], [200, 420]]);
  await expect.poll(async () => (await strokes(p, g.id)).length, { timeout: 15_000 }).toBe(66);
  await settle(p, 1200);
  expect(near(await seen(p, 300, 332), green, 4), "the oldest are a picture now, and nobody can tell").toBe(true);
  await p.keyboard.press("Control+z");
  await expect.poll(async () => (await strokes(p, g.id)).length, "an undo is the last stroke, not the keeping").toBe(65);

  // what goes out has the paint in it
  await p.getByRole("tab", { name: "Files" }).click();
  const [file] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Save as PNG" }).click()]);
  const png = (await (await import("node:fs/promises")).readFile((await file.path())!)).toString("base64");
  const out = await p.evaluate(async (b) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b}`;
    await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d")!;
    c.drawImage(img, 0, 0);
    return [...c.getImageData(Math.round((300 / 800) * img.width), Math.round((332 / 450) * img.height), 1, 1).data.slice(0, 3)];
  }, png);
  expect(near(out, [47, 125, 79]), `in the file: ${out}`).toBe(true);
  // and a picture of it, on the grid
  await p.getByRole("button", { name: "Put it on the grid" }).click();
  const media = () => p.evaluate(() => Object.values((window as unknown as { __foundation: { getState(): { media: Record<string, { id: string }> } } }).__foundation.getState().media).map((m) => m.id));
  await expect.poll(async () => (await media()).length).toBe(1);
  await p.getByRole("button", { name: "Back to the grid" }).click();

  const pic = (await media())[0]!;
  await p.evaluate((i) => (window as unknown as Win).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), pic);
  await settle(p, 1500);
  const face = (await p.locator(`.obj-slot[data-obj-id="${pic}"] img`).first().boundingBox())!;
  await p.mouse.click(face.x + face.width / 2, face.y + face.height / 2);
  await p.locator('[data-media-act="more"]').first().click();
  await expect(p.locator(".context-menu, [role=menu]").getByRole("button", { name: /Change with AI/ })).toBeVisible();
  await p.locator(".context-menu, [role=menu]").getByRole("button", { name: /Paint on it/ }).click();
  await expect(p.locator("[data-vector-brushes]"), "a drawing of its own, the brush in hand").toBeVisible();
  const made = (await drawings(p)).find((d) => d.id !== g.id)!;
  // the rubber on the picture itself: the first press makes it paint, the next rubs
  const row = p.locator("[data-vector-layer]").first();
  await row.locator(".vector-row-name").click();
  await p.keyboard.press("e");
  const box = (await p.locator(".vector-sheet").boundingBox())!;
  const mid: [number, number] = [box.x + box.width / 2, box.y + box.height / 4];
  await p.mouse.click(...mid);
  await expect.poll(async () => (await shapes(p, made.id))[0]!.type).toBe("paint");
  await settle(p, 800);
  await p.mouse.move(mid[0] - 60, mid[1]);
  await p.mouse.down();
  await p.mouse.move(mid[0] + 60, mid[1], { steps: 8 });
  await p.mouse.up();
  await expect.poll(async () => (await strokes(p, made.id)).length).toBe(1);
  await settle(p, 400);
  await p.screenshot({ path: `${SHOTS}/08_picture-rubbed-day.png` });
  expect(g.errors).toEqual([]);
  await g.context.close();
});

for (const scheme of ["light", "dark"] as const)
  test(`the two panels on the design page, ${scheme}`, async ({ browser }) => {
    const g = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme, deviceScaleFactor: 2, viewport: { width: 1440, height: 2000 } });
    await g.page.goto("/#/design");
    const demo = g.page.locator("[data-paint-demo]");
    await demo.scrollIntoViewIfNeeded({ timeout: 120_000 });
    await settle(g.page, 1500);
    for (const el of await demo.locator(".v-part, .v-row, .v-job").all()) expect(await el.evaluate((n) => n.scrollWidth - n.clientWidth), "nothing is cut").toBeLessThanOrEqual(1);
    await g.page.mouse.move(5, 5);
    await demo.screenshot({ path: `${SHOTS}/09_panels-${scheme === "dark" ? "night" : "day"}.png` });
    await g.context.close();
  });
