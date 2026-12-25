/**
 * The way back from everything that covers the grid (plan: table-cell-preview-way-back, part 4; Josh, 2026-12-09:
 * "it was very difficult to get back to the grid, the preview took over the screen, please test for this in the
 * future"). The rule (lib/wayBack.ts, DESIGN §5 "Way back"): anything that takes over the screen says how to leave,
 * leaves on Esc, and puts the person back exactly where they were: the camera where it was, the keyboard where it was.
 *
 * Each overlay is opened and left twice, by the key and by the pointer:
 *   1. a picture full (ImageView)
 *   2. the neuron view (its place picker leaves on Esc by the same hook, alone: the topmost overlay hears Esc first)
 *   3. a table as a sheet (SheetPage): Esc leaves even with the keyboard off the sheet
 *   4. a note full size (GridNoteFull): Esc first lets go of the words being written, then leaves
 * A picture in a table's cell is held to the same in table-map.spec.ts; a card in the browser's own full screen
 * leaves by the browser's Esc and its "Back to the grid" (card-use.spec.ts).
 *
 *   npm run e2e -w @foundation/client -- way-back
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, selectCard, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-09_way-back";
const PICTURE = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#6f8f6a"/><circle cx="160" cy="100" r="54" fill="#e9e4d8"/></svg>')}`;
const PIC = "med_wayback_pic";

type Obj = { id: string; name: string; sectionId: string };
type Store = { getState(): { tables: Record<string, Obj>; notes: Record<string, Obj>; sections: Record<string, Obj>; media: Record<string, unknown> }; setState(p: object): void };

let page: Page;
let board = "";
let table = "";
let note = "";
let section = "";

test.describe.configure({ mode: "serial" });

const state = () => page.evaluate(() => (window as unknown as { __foundation: Store }).__foundation.getState());
const snap = async (kind: string, id: string) => {
  await page.evaluate(([k, i]) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: k, id: i, nonce: Math.random() } }), [kind, id]);
  await settle(page, 1300);
};
/** the camera, as its numbers; the same within half a pixel (a zoom out and back in rounds) */
const near = (a: string, b: string) => {
  const n = (t: string) => (t.match(/-?[\d.]+/g) ?? []).map(Number);
  const [x, y] = [n(a), n(b)];
  return x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) < 0.5);
};
const camera = () => page.locator(".world").evaluate((e) => (e as HTMLElement).style.transform);
/** who has the keyboard, said so two moments can be compared */
const keyboard = () =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body) return "body";
    return `${a.tagName.toLowerCase()}.${[...a.classList].join(".")}[${a.getAttribute("aria-label") ?? a.textContent?.trim().slice(0, 24) ?? ""}]`;
  });

/** the grid as it is now; after leaving, it is the same */
async function here() {
  return { cam: await camera(), keys: await keyboard() };
}
async function sameAsBefore(before: { cam: string; keys: string }, what: string) {
  await settle(page, 900);
  expect(near(await camera(), before.cam), `${what}: the camera is where it was`).toBe(true);
  await expect.poll(keyboard, { message: `${what}: the keyboard is where it was` }).toBe(before.keys);
}

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const p = await person(browser, "Ada Test", "ada-wayback@normal.dev");
  page = p.page;
  const made = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Way back ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  const tool = (name: string, data: object) => p.context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
  await tool("add_section", { name: "Parts" });
  await tool("add_table", { section: "Parts", name: "Parts list", columns: ["Part", "Count"], rows: [["Rim", "4"], ["Hub", "2"], ["Spoke", "36"]] });
  await tool("add_note", { section: "Parts", title: "Hub notes", markdown: "Torque the hub to **12 Nm**." });
  await page.goto(`/?board=${board}`);
  await waitLive(page);
  await expect.poll(async () => Object.keys((await state()).tables).length, { timeout: 30_000 }).toBe(1);
  const st = await state();
  table = Object.values(st.tables)[0].id;
  note = Object.values(st.notes).find((n) => n.name === "Hub notes")!.id;
  section = Object.values(st.sections).find((s) => s.name === "Parts")!.id;
  await page.evaluate(
    ([src, pic, sec]) => {
      const f = (window as unknown as { __foundation: Store }).__foundation;
      const s = f.getState();
      f.setState({ media: { ...s.media, [pic]: { id: pic, sectionId: sec, name: "Wheel", media: "image", src, w: 320, h: 200, x: 0, y: 0, float: false, bornAt: Date.now(), autoplay: false, muted: true } } });
    },
    [PICTURE, PIC, section],
  );
  await snap("section", section);
});

test("1 · a picture full: Back has the keyboard; Esc, Back and the paper around it each leave, the grid as it was", async () => {
  await snap("object", PIC);
  const slot = page.locator(`.obj-slot[data-obj-id="${PIC}"] .frame-card`);
  await expect(slot).toBeVisible();
  const open = async () => {
    const b = (await slot.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(page.locator(`.image-view[data-image-view="${PIC}"]`)).toBeVisible();
    await expect(page.locator("[data-image-back]"), "the way back has the keyboard").toBeFocused();
  };
  for (const leave of ["Esc", "Back", "paper"] as const) {
    const before = await here();
    await open();
    if (leave === "Esc") {
      await settle(page, 500);
      await page.screenshot({ path: `${SHOTS}/01_picture-full-night.png` });
      await page.keyboard.press("Escape");
    } else if (leave === "Back") await page.locator("[data-image-back]").click();
    else await page.mouse.click(6, Math.round(page.viewportSize()!.height / 2));
    await expect(page.locator(".image-view"), `left by ${leave}`).toHaveCount(0);
    await sameAsBefore(before, `a picture left by ${leave}`);
  }
});

test("2 · the neuron view: Esc and Back each leave, the keyboard back on the press that opened it", async () => {
  await snap("section", section);
  const sec = page.locator(`.section-card[data-section-id="${section}"]`);
  // "In · out" is among the section's marks, out with its tools from its menu
  const chip = sec.locator(".section-head [data-sec-neuron]");
  for (const leave of ["Esc", "Back"] as const) {
    const before = await here();
    if ((await sec.getAttribute("data-chrome")) !== "open") await sec.locator("[data-sec-menu]").click();
    await expect(sec).toHaveAttribute("data-chrome", "open");
    await expect(chip).toBeVisible();
    await chip.click();
    const opener = await keyboard();
    expect(opener, "the press that opened it holds the keyboard").toContain("sec-neuron-chip");
    await expect(page.locator(".neuron [data-neuron-stage]")).toBeVisible();
    await settle(page, 900);
    if (leave === "Esc") {
      await page.screenshot({ path: `${SHOTS}/02_neuron-view-night.png` });
      await page.keyboard.press("Escape");
    } else await page.locator("[data-neuron-close]").click();
    await expect(page.locator(".neuron [data-neuron-stage]"), `left by ${leave}`).toHaveCount(0, { timeout: 3000 });
    await settle(page, 900);
    expect(near(await camera(), before.cam), `the neuron view left by ${leave}: the camera is where it was`).toBe(true);
    await expect.poll(keyboard, { message: "the keyboard is back on the chip that opened it" }).toBe(opener);
  }
});

test("3 · a table as a sheet: it says Back to the grid; Esc leaves with the keyboard on the sheet or off it, and Back leaves", async () => {
  await snap("object", table);
  const pill = await selectCard(page.locator(`.obj-slot[data-obj-id="${table}"]`));
  const opener = pill.locator("[data-table-sheet]");
  const sheet = page.locator(`.sheet-page[data-sheet="${table}"]`);
  for (const leave of ["Esc on the sheet", "Esc off it", "Back"] as const) {
    const before = await here();
    await opener.click();
    await expect(sheet).toBeVisible();
    await expect(sheet.locator("[data-way-back]")).toHaveText(/Back to the grid/);
    if (leave === "Esc on the sheet") {
      await sheet.locator(".sheet-scroll").focus();
      await page.screenshot({ path: `${SHOTS}/03_sheet-night.png` });
      await page.keyboard.press("Escape");
    } else if (leave === "Esc off it") {
      await sheet.locator("[data-sheet-show]").focus();
      await page.keyboard.press("Escape");
    } else await sheet.locator("[data-way-back]").click();
    await expect(sheet, `left by ${leave}`).toHaveCount(0);
    expect(near(await camera(), before.cam), `a sheet left by ${leave}: the camera is where it was`).toBe(true);
  }
  // a cell being written lets go first: the first Esc ends the writing, the sheet stays
  await opener.click();
  await sheet.locator(".sheet-scroll").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.type("Ri");
  await page.keyboard.press("Escape");
  await expect(sheet, "the first Esc only lets go of the cell").toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
});

test("4 · a note full size: it says Back to the grid; Esc lets go of the words first, then leaves; Back leaves", async () => {
  const row = page.locator(`.side-pane [data-grid-note-row="${note}"] button`).first();
  const full = page.locator(`.note-page.is-grid-note[data-grid-note="${note}"]`);
  const side = page.getByRole("button", { name: "Open side menu" });
  if (await side.isVisible()) await side.click();
  const contents = page.locator(`[data-grid-reveal="${board}"]`);
  await expect(contents).toBeVisible({ timeout: 10_000 });
  if (await contents.getAttribute("aria-expanded") === "false") await contents.click();
  await expect(row).toBeVisible({ timeout: 10_000 });
  // the grid makes room for the side menu first
  await settle(page, 1200);
  // by the key: the first Esc lets go of the words, the next one leaves, and the keyboard is back on the row
  const before = await here();
  await row.focus();
  const opener = await keyboard();
  await row.press("Enter");
  await expect(full).toBeVisible();
  await expect(full.locator("[data-way-back]")).toHaveText(/Back to the grid/);
  await full.locator(".note-rendered").click();
  await settle(page, 300);
  await page.screenshot({ path: `${SHOTS}/04_note-full-night.png` });
  await page.keyboard.press("Escape");
  await expect(full, "the first Esc only lets go of the words").toBeVisible();
  await page.keyboard.press("Escape");
  await expect(full).toBeHidden();
  await settle(page, 600);
  const after = await camera();
  expect(near(after, before.cam), `a note left by Esc: the camera is where it was (${before.cam} → ${after})`).toBe(true);
  await expect.poll(keyboard, { message: "the keyboard is back on the row that opened it" }).toBe(opener);
  // by the pointer
  await row.click();
  await expect(full).toBeVisible();
  await full.locator("[data-way-back]").click();
  await expect(full).toBeHidden();
  expect(near(await camera(), before.cam)).toBe(true);
});

test("5 · by day: the same pill on the sheet, the neuron view and a note", async ({ browser }) => {
  const day = (await person(browser, "Ada Test", "ada-wayback@normal.dev", board, { colorScheme: "light" })).page;
  await waitLive(day);
  await day.evaluate((id) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "section", id, nonce: Math.random() } }), section);
  await settle(day, 1300);
  const sec = day.locator(`.section-card[data-section-id="${section}"]`);
  await sec.locator("[data-sec-menu]").click();
  await sec.locator(".section-head [data-sec-neuron]").click();
  await expect(day.locator("[data-neuron-close]")).toHaveText(/Back to the grid/);
  await settle(day, 900);
  await day.screenshot({ path: `${SHOTS}/05_neuron-view-day.png` });
  await day.keyboard.press("Escape");
  await expect(day.locator(".neuron [data-neuron-stage]")).toHaveCount(0, { timeout: 3000 });
  const pill = await selectCard(day.locator(`.obj-slot[data-obj-id="${table}"]`));
  await pill.locator("[data-table-sheet]").click();
  await expect(day.locator("[data-way-back]")).toBeVisible();
  await settle(day, 500);
  const shot = await day.screenshot({ path: `${SHOTS}/06_sheet-day.png` });
  // the bar over a full page is the room's paper by day, not black (2026-12-24: its blur of the grid's canvas was)
  const bar = await day.evaluate(async (src) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const c = document.createElement("canvas");
    [c.width, c.height] = [img.width, img.height];
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    return Math.min(...g.getImageData(img.width / 2, img.height / 45, 1, 1).data.slice(0, 3));
  }, shot.toString("base64"));
  expect(bar, "the top bar is light by day").toBeGreaterThan(200);
  await day.keyboard.press("Escape");
  await expect(day.locator(".sheet-page")).toHaveCount(0);
});
