/**
 * A CAD card as a model that can be used (2026-12-31, Josh: "with the title and subtitle, let's really treat it like a
 * claude artifacts 3d artifact … make the cad really come alive, and also be harnessed by things like the UL system that
 * identifies renders and applies the rules to the system"), on a real grid with an assembly, a table and a checklist.
 *
 *  - its title and subtitle stand on the model, and change where they stand
 *  - Parts: named, pulled apart and back, one picked by pressing it, alone, hidden, shown again; it turns by itself
 *  - the checklist's rules are on the parts, and follow a cell of the table
 *  - Measure: two presses, the length between them
 *  - a picture of it knows its parts, and applies the same rules
 *  - someone who may only read uses all of it and changes none of it
 */
import { mkdirSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { CLIENT, person, selectCard, settle, waitLive } from "./helpers";

const SHOTS = process.env.SHOTS ?? "../../docs/evidence/2026-12-31_cad-parts";
test.describe.configure({ mode: "serial" });

/** four boxes, each a body with its part number: a base, a cover standing on it, a motor and a fan over the cover */
function unit(): Buffer {
  const parts: [string, number[], number[]][] = [
    ["PF-1", [-0.06, 0, -0.04], [0.06, 0.01, 0.04]],
    ["PF-2", [-0.05, 0.012, -0.035], [0.05, 0.05, 0.035]],
    ["PF-3", [-0.02, 0.052, -0.02], [0.02, 0.07, 0.02]],
    ["PF-4", [0.07, 0, -0.02], [0.09, 0.06, 0.02]],
  ];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]];
  const bins: Buffer[] = [];
  const accessors: object[] = [], bufferViews: object[] = [], meshes: object[] = [], nodes: object[] = [];
  parts.forEach(([name, a, b], i) => {
    const p = [[a[0], a[1], a[2]], [b[0], a[1], a[2]], [b[0], b[1], a[2]], [a[0], b[1], a[2]], [a[0], a[1], b[2]], [b[0], a[1], b[2]], [b[0], b[1], b[2]], [a[0], b[1], b[2]]];
    const f = new Float32Array(faces.flatMap(([w, x, y, z]) => [p[w], p[x], p[y], p[w], p[y], p[z]].flat()));
    bufferViews.push({ buffer: 0, byteOffset: i * f.byteLength, byteLength: f.byteLength });
    bins.push(Buffer.from(f.buffer));
    accessors.push({ bufferView: i, componentType: 5126, count: 36, type: "VEC3", min: a, max: b });
    meshes.push({ primitives: [{ attributes: { POSITION: i } }] });
    nodes.push({ name, mesh: i });
  });
  const bin = Buffer.concat(bins);
  let json = JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, accessors, bufferViews, buffers: [{ byteLength: bin.length }] });
  json += " ".repeat((4 - (json.length % 4)) % 4);
  const u32 = (...n: number[]) => Buffer.from(new Uint32Array(n).buffer);
  return Buffer.concat([Buffer.from("glTF"), u32(2, 28 + json.length + bin.length, json.length), Buffer.from("JSON"), Buffer.from(json), u32(bin.length), Buffer.from("BIN\0"), bin]);
}

type Panel = { id: string; name: string; subtitle?: string; picture?: { model: string; parts: { name: string }[] } };
type Win = { __foundation: { getState(): { panels: Record<string, Panel> }; setState(s: object): void } };
const panels = (p: Page) => p.evaluate(() => Object.values((window as unknown as Win).__foundation.getState().panels));
const go = async (p: Page, id: string) => {
  await p.evaluate((i) => (window as unknown as Win).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), id);
  await settle(p, 1400);
};
const view = (p: Page, id: string) => p.evaluate((i) => JSON.parse(localStorage.getItem(`foundation.cad-view.${i}`) ?? "null") as { cam: { yaw: number }; apart?: number; hidden?: string[] } | null, id);

let ada: Page, ctx: BrowserContext, board = "", cad = "", table = "";
const tool = async <T = { id: string }>(name: string, data: object) => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { request_id: `${name}-${Math.random()}`, ...data } });
  const body = await r.json();
  expect(r.ok(), JSON.stringify(body)).toBe(true);
  return body.result as T;
};
/** the cover's flame rating, typed in the table */
const flame = (v: string) => ada.evaluate(([t, x]) => (window as unknown as { __foundation: { workbook: { setCell(t: string, c: number, r: number, v: string): void } } }).__foundation.workbook.setCell(t, 1, 2, x), [table, v]);
const slot = (p: Page, id = cad) => p.locator(`.obj-slot[data-obj-id="${id}"]`);
const act = (p: Page, name: string) => slot(p).locator(`[data-cad-act="${name}"]`);
const label = (p: Page, name: string) => slot(p).locator(`[data-cad-label="${name}"]`);
async function tools(p: Page) {
  const toggle = (await selectCard(slot(p))).locator("[data-card-tools]");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(slot(p).locator(".file-tray")).toBeVisible();
  await settle(p, 400);
}
async function shoot(p: Page, name: string, id = cad) {
  const b = (await slot(p, id).locator(".frame-card").first().boundingBox())!;
  await p.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x: Math.max(0, b.x - 16), y: Math.max(0, b.y - 16), width: b.width + 32, height: b.height + 90 } });
}

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const a = await person(browser, "Ada Test", "ada@normal.dev", "company", { deviceScaleFactor: 2, colorScheme: "light" });
  ada = a.page;
  ctx = a.context;
  board = ((await (await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `CAD parts ${Date.now().toString(36)}` } })).json()) as { id: string }).id;
  await ada.goto(`/?board=${board}`);
  await waitLive(ada);
  await ada.locator('input[type="file"]').first().setInputFiles({ name: "outdoor-unit.glb", mimeType: "model/gltf-binary", buffer: unit() });
  await expect.poll(async () => (await panels(ada)).length, { timeout: 20_000 }).toBe(1);
  cad = (await panels(ada))[0].id;
  table = (await tool("add_table", { name: "Parts", columns: ["Part", "Flame"], rows: [["PF-1", "V-0"], ["PF-2", "HB"], ["PF-3", "V-0"]] })).id;
  await tool("add_checklist", {
    name: "UL rules", rows_from: table, model: { card: cad, by: "Part" },
    items: [{ key: "r", kind: "rule", title: "Plastics near live parts are V-0." }, { kind: "check", verifies: "r", title: "It is V-0.", test: { column: "Flame", op: "is", value: "V-0" } }],
  });
  await go(ada, cad);
  await expect(slot(ada).locator(".cad-stage img")).toHaveCount(1, { timeout: 30_000 });
});
test.afterAll(() => ctx?.close());

test("the title and the subtitle change where they stand", async () => {
  await tools(ada);
  const title = slot(ada).locator("[data-cad-title]");
  await title.getByRole("button", { name: /^Title/ }).click();
  await title.getByRole("textbox", { name: "Title" }).fill("Outdoor unit");
  await ada.keyboard.press("Enter");
  await title.getByRole("button", { name: "Add a subtitle" }).click();
  await title.getByRole("textbox", { name: "Subtitle" }).fill("Two-tonne inverter");
  await ada.keyboard.press("Enter");
  await expect.poll(async () => (await panels(ada)).find((p) => p.id === cad)).toMatchObject({ name: "Outdoor unit.glb", subtitle: "Two-tonne inverter" });
  // Esc leaves what was there
  await title.getByRole("button", { name: /^Subtitle/ }).click();
  await ada.keyboard.type("no");
  await ada.keyboard.press("Escape");
  await expect(title).toContainText("Two-tonne inverter");
});

test("its checklist's rules are on its parts, and follow the table", async () => {
  const pill = slot(ada).locator("[data-cad-rules]");
  await expect(pill).toHaveText("1 part fails");
  await pill.click();
  await expect(label(ada, "PF-2")).toHaveAttribute("data-tone", "fail");
  await expect(label(ada, "PF-2")).toContainText("Flame: HB");
  await expect(label(ada, "PF-1")).toHaveAttribute("data-tone", "pass");
  await expect(label(ada, "PF-4")).not.toHaveAttribute("data-tone");
  await shoot(ada, "01_rules-on-its-parts-day");
  await flame("V-0");
  await expect(pill).not.toContainText("fail");
  await expect(label(ada, "PF-2")).toHaveAttribute("data-tone", "pass");
});

test("its parts come apart, are picked, stand alone and are put away", async () => {
  await tools(ada);
  await act(ada, "parts").click();
  await act(ada, "apart").click();
  await expect.poll(async () => (await view(ada, cad))?.apart).toBe(1);
  await settle(ada, 900);
  await shoot(ada, "02_pulled-apart-day");
  await act(ada, "apart").click();
  await expect.poll(async () => (await view(ada, cad))?.apart ?? 0).toBe(0);
  await settle(ada, 700);

  // pressed in the view itself: the middle of the unit is its cover or its motor
  const stage = (await slot(ada).locator(".cad-stage").boundingBox())!;
  await ada.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2);
  const chip = slot(ada).locator("[data-cad-part]");
  await expect(chip).toHaveCount(1);
  const name = (await chip.getAttribute("data-cad-part"))!;
  expect(name).toMatch(/^PF-\d$/);
  await chip.locator('[data-cad-part-act="only"]').click();
  await settle(ada, 400);
  await shoot(ada, "03_one-part-alone-day");
  await chip.locator('[data-cad-part-act="only"]').click();
  await chip.locator('[data-cad-part-act="hide"]').click();
  await expect(chip).toHaveCount(0);
  await expect(label(ada, name)).toHaveCount(0);
  await act(ada, "show-all").click();
  await expect(label(ada, name)).toHaveCount(1);
  await act(ada, "parts-off").click();
});

test("it turns by itself until it is stopped", async () => {
  const spin = slot(ada).locator('[data-cad-view="spin"]');
  const still = () => slot(ada).locator(".cad-stage").screenshot();
  await spin.click();
  const a = await still();
  await settle(ada, 700);
  expect((await still()).equals(a)).toBe(false);
  await spin.click();
  await expect(spin).not.toHaveAttribute("data-on", "turning");
});

test("two presses measure it", async () => {
  await tools(ada);
  await act(ada, "measure").click();
  const s = (await slot(ada).locator(".cad-stage").boundingBox())!;
  await ada.mouse.click(s.x + s.width * 0.47, s.y + s.height * 0.55);
  await expect(slot(ada).locator("[data-cad-measure]")).toHaveAttribute("data-cad-measure", "1");
  await ada.mouse.click(s.x + s.width * 0.56, s.y + s.height * 0.58);
  const length = slot(ada).locator("[data-cad-length]");
  await expect(length).toBeVisible();
  const mm = Number(await length.getAttribute("data-cad-length"));
  expect(mm).toBeGreaterThan(0);
  await shoot(ada, "04_measured-day");
  await act(ada, "measure-off").click();
  await expect(length).toHaveCount(0);
});

test("a picture of it knows its parts and applies the rules", async () => {
  await flame("HB");
  await tools(ada);
  await act(ada, "parts").click();
  await act(ada, "picture").click();
  await expect.poll(async () => (await panels(ada)).find((p) => p.picture)?.picture?.model, { timeout: 20_000 }).toBe(cad);
  const pic = (await panels(ada)).find((p) => p.picture)!;
  expect(pic.picture!.parts.map((p) => p.name)).toContain("PF-2");
  // whoever reads the picture is told the same
  const read = await tool<{ rules: { parts: { part: string; stands: string }[] }[] }>("read_card", { id: pic.id });
  expect(read.rules[0].parts.find((p) => p.part === "PF-2")?.stands).toBe("fails");
  await go(ada, pic.id);
  const spot = slot(ada, pic.id).locator('[data-picture-part="PF-2"]');
  await expect(spot).toHaveAttribute("data-tone", "fail");
  await expect(slot(ada, pic.id)).toContainText("1 part fails");
  await spot.hover();
  await expect(slot(ada, pic.id)).toContainText("Fails Flame: HB");
  await shoot(ada, "05_picture-names-its-parts-day", pic.id);
  await ada.emulateMedia({ colorScheme: "dark" });
  await ada.reload();
  await waitLive(ada);
  await go(ada, pic.id);
  await expect(spot).toHaveAttribute("data-tone", "fail");
  await spot.hover();
  await settle(ada, 600);
  await shoot(ada, "05_picture-names-its-parts-night", pic.id);
  await go(ada, cad);
  await expect(slot(ada).locator(".cad-stage img")).toHaveCount(1, { timeout: 30_000 });
  await settle(ada, 800);
  await shoot(ada, "01_rules-on-its-parts-night");
  await ada.emulateMedia({ colorScheme: "light" });
  // the table is put right: the picture says so too, without being taken again
  await flame("V-0");
  await expect(slot(ada, pic.id).locator('[data-picture-part="PF-2"]')).toHaveAttribute("data-tone", "pass");
});

test("someone who may only read uses it and changes nothing", async ({ browser }) => {
  const v = await person(browser, "Vic Test", "vic@normal.dev");
  const me = ((await (await v.context.request.get(`${CLIENT}/api/me`)).json()) as { user: { id: string } }).user.id;
  const boss = await person(browser, "Admin", "admin@normal.dev");
  const r = await boss.context.request.post(`${CLIENT}/api/boards/${board}/people`, { data: { userId: me, role: "viewer" } });
  expect(r.ok(), await r.text()).toBe(true);
  await boss.context.close();
  await v.page.goto(`/?board=${board}`);
  await waitLive(v.page);
  await go(v.page, cad);
  await expect(slot(v.page).locator(".cad-stage img")).toHaveCount(1, { timeout: 30_000 });
  await tools(v.page);
  const title = slot(v.page).locator("[data-cad-title]");
  await expect(title).toContainText("Two-tonne inverter");
  await expect(title.getByRole("button", { name: /^(Title|Subtitle)/ })).toHaveCount(0);
  await act(v.page, "parts").click();
  await expect(label(v.page, "PF-2")).toBeVisible();
  await expect(act(v.page, "picture")).toHaveCount(0);
  await v.context.close();
});
