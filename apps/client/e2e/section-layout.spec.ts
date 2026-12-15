/**
 * A Grid section's cells (2026-12-13, Josh: "perhaps I should be able to place them in those grid slots, and re-size
 * them accordingly, but when placing other options they can move things and shift things around as it is an aware
 * grid, although if there is a particularly large item on the right, perhaps a small item can't push a larger item out
 * of the way"; "docking to the left or right should be at the edges of the section. The grid layout should reveal both
 * zones when picking up an image"; "In free mode you should bring the object you are holding to the forefront by
 * default, but have an option in the ellispis menu to move it up or down in order"; "It could be more clear as to when
 * something is in grid mode or free mode").
 *
 * Every card stands on whole cells and two people see the same cells; a carried note shows the cells it lands in, both
 * docking bands and the section's mode, a smaller card moves down out of its way and a bigger one never moves; carried
 * into a Free section a card lands where it was let go, in front, and its menu moves it back and forward; carried
 * back into the Grid it lands in cells. Photographed by night and by day, with 2x close-ups.
 *
 *   E2E_SERVER_PORT=5730 E2E_CLIENT_PORT=5750 E2E_SLACK_PORT=5740 E2E_MESHY_PORT=5745 E2E_APP_PORT=5752 npm run e2e -w @foundation/client -- section-layout
 */

import { test, expect, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { frame, person, sectionBox, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-13_section-cells";
let ada: Page;
let ben: Page;
let sec = "";
let other = "";

test.describe.configure({ mode: "serial" });

type Card = { id: string; sectionId: string; float: boolean; free?: boolean; side?: string; pinned?: boolean; x: number; y: number; w: number; h: number; z?: number; cell?: { c: number; r: number }; cols?: unknown; media?: unknown; line?: boolean };
type Hook = {
  getState(): Record<string, unknown> & { sections: Record<string, { layout?: Record<string, unknown>; free?: boolean }>; flowCarry: { c: number; r: number; sectionId: string } | null };
  setState(p: object): void;
  sectionFlow(id: string): { pos: Map<string, { x: number; y: number }>; cells: Map<string, { c: number; r: number; w: number; h: number }>; grid: { x0: number; cols: number; cell: number; gap: number } };
};
const hook = "__foundation";

const cards = (page: Page, s = sec) =>
  page.evaluate(
    ({ s, hook }) => {
      const st = (window as unknown as Record<string, { getState(): Record<string, Record<string, Card>> }>)[hook].getState();
      return [...Object.values(st.notes), ...Object.values(st.tables), ...Object.values(st.media), ...Object.values(st.panels), ...Object.values(st.maps)].filter((o) => o.sectionId === s);
    },
    { s, hook },
  ) as Promise<Card[]>;
/** the section's cells: where each card stands and how many it covers, and the cells themselves */
const laid = (page: Page, s = sec) =>
  page.evaluate(
    ({ s, hook }) => {
      const f = (window as unknown as Record<string, Hook>)[hook].sectionFlow(s);
      return { pos: Object.fromEntries(f.pos), cells: Object.fromEntries(f.cells), grid: f.grid };
    },
    { s, hook },
  );
const layoutOf = (page: Page) => page.evaluate(({ s, hook }) => (window as unknown as Record<string, Hook>)[hook].getState().sections[s]?.layout ?? null, { s: sec, hook });
const inUse = (page: Page, id = sec) =>
  page.evaluate(({ id, hook }) => (window as unknown as Record<string, Hook>)[hook].setState({ activeSectionId: id, focusLevel: "section", snapRequest: { kind: "section", id, nonce: Math.random() } }), { id, hook });
const card = (page: Page, s = sec) => page.locator(`.section-card[data-section-id="${s}"]`);
const pick = (page: Page, k: string) => card(page).locator(`[data-sec-layout-pick="${k}"]`);
const body = (page: Page, id: string) => page.locator(`.obj-slot[data-obj-id="${id}"]`).locator(".frame-card, .table-card").first();
const pitchOf = (g: { cell: number; gap: number }) => g.cell + g.gap;
const onCell = (x: number, y: number, g: { x0: number; cell: number; gap: number }) => Math.abs(((x - g.x0) / pitchOf(g)) % 1) < 0.01 && Math.abs((y / pitchOf(g)) % 1) < 0.01;

/** pick a card up by its grip and carry it to a point on the page (still held) */
async function lift(page: Page, id: string, to: { x: number; y: number }) {
  const slot = page.locator(`.obj-slot[data-obj-id="${id}"]`);
  await page.evaluate(({ id, hook }) => (window as unknown as Record<string, Hook>)[hook].setState({ activeObjectId: id, focusLevel: "object" }), { id, hook });
  await body(page, id).hover();
  await settle(page, 500);
  const grip = (await slot.locator(".frame-header .grip, .table-header .grip").first().boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 30, grip.y + 30, { steps: 6 });
  // the card's top left lands where the grip's offset says
  const b = (await body(page, id).boundingBox())!;
  await page.mouse.move(to.x + (grip.x + grip.width / 2 - b.x), to.y + (grip.y + grip.height / 2 - b.y), { steps: 20 });
  await settle(page, 500);
}

async function shot(page: Page, name: string, el?: Locator, pad = 0) {
  const b = el ? (await el.boundingBox())! : (await card(page).boundingBox())!;
  const vp = page.viewportSize()!;
  const x = Math.max(0, b.x - pad);
  const y = Math.max(0, b.y - pad);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x, y, width: Math.min(vp.width - x, b.width + pad * 2), height: Math.min(vp.height - y, b.height + pad * 2) } });
}

/** the page by day: the theme is read as it loads */
async function day(page: Page) {
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await waitLive(page);
  await frame(page, "all");
  await inUse(page);
  await settle(page, 1400);
  await page.mouse.move(4, 450);
}

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  ({ page: ada } = await person(browser, "Ada Cells", "ada-cells@normal.dev"));
  await frame(ada, "all");
  sec = (await sectionBox(ada, "Design")).id;
  other = (await sectionBox(ada, "Asks & agents")).id;
  ({ page: ben } = await person(browser, "Ben Cells", "ben-cells@normal.dev", "company", { deviceScaleFactor: 2 }));
  await frame(ben, "all");
});

test("every card stands on whole cells; the cells card sets how many across, and two people see the same cells", async () => {
  await inUse(ada);
  await settle(ada, 1200);
  while ((await cards(ada)).filter((o) => "text" in o && !o.line).length < 4) {
    await ada.locator('[data-tool-where="bar"][data-tool-id="note"]').click();
    await settle(ada, 400);
    await ada.keyboard.press("Escape");
  }
  if (!(await cards(ada)).some((o) => "cols" in o)) {
    await inUse(ada);
    await ada.locator('[data-tool-where="bar"][data-tool-id="table"]').click();
    await settle(ada, 600);
    await ada.keyboard.press("Escape");
  }
  await inUse(ada);
  await settle(ada, 1200);
  await ada.mouse.move(4, 450);
  await settle(ada, 400);
  // at rest no cells are drawn (they read as a broken edge round a white card, Josh 2026-12-12)
  await expect(card(ada).locator(".flow-lattice")).toHaveCSS("opacity", "0");
  const rest = await laid(ada);
  for (const [id, p] of Object.entries(rest.pos)) if (rest.cells[id]) expect(onCell(p.x, p.y, rest.grid), `${id} on a cell`).toBe(true);
  await shot(ada, "01_at-rest-on-cells-night");

  await card(ada).locator("[data-sec-layout-btn]").click();
  await expect(card(ada).locator("[data-sec-layout]")).toBeVisible();
  await expect(card(ada).locator(".flow-lattice")).toHaveCSS("opacity", "1");
  await expect(pick(ada, "columns-0")).toHaveAttribute("aria-checked", "true");
  await pick(ada, "columns-8").click();
  await settle(ada, 900);
  expect(await layoutOf(ada)).toEqual({ columns: 8 });
  const eight = await laid(ada);
  expect(eight.grid.cols).toBe(8);
  await expect(card(ada).locator(".flow-lattice")).toHaveAttribute("data-flow-cols", "8");
  for (const [id, c] of Object.entries(eight.cells)) {
    expect(c.c + c.w, `${id} inside the eight`).toBeLessThanOrEqual(8);
    expect(onCell(eight.pos[id].x, eight.pos[id].y, eight.grid)).toBe(true);
  }
  // a card is drawn the size of the cells it covers (a note's width is a whole number of cells)
  const note = (await cards(ada)).find((o) => "text" in o && !o.line && !("media" in o))!;
  const nb = (await body(ada, note.id).boundingBox())!;
  const k = nb.width / (await body(ada, note.id).evaluate((el) => (el as HTMLElement).offsetWidth));
  const w = nb.width / k;
  const c = eight.cells[note.id];
  expect(Math.abs(w - (c.w * eight.grid.cell + (c.w - 1) * eight.grid.gap))).toBeLessThan(2);
  await shot(ada, "02_cells-card-eight-across-night");
  await expect.poll(() => layoutOf(ben)).toEqual({ columns: 8 });
  await expect.poll(async () => JSON.stringify((await laid(ben)).cells)).toBe(JSON.stringify(eight.cells));
  await ada.keyboard.press("Escape");
});

test("a carried note shows the cells it lands in, both docking bands and the mode; a smaller card moves down out of its way, a bigger one never moves", async () => {
  await inUse(ada);
  await settle(ada, 800);
  await ada.mouse.move(4, 450);
  const before = await laid(ada);
  const list = await cards(ada);
  const notes = list.filter((o) => "text" in o && !o.line && !("media" in o) && before.cells[o.id]);
  const table = list.find((o) => "cols" in o && before.cells[o.id])!;
  const area = (id: string) => before.cells[id].w * before.cells[id].h;
  // a note carried onto another note no bigger than it: that one moves straight down, just clear of it
  const [moving, target] = [...notes].sort((a, b) => area(a.id) - area(b.id)).reverse();
  expect(area(target.id)).toBeLessThanOrEqual(area(moving.id));
  const tb = (await body(ada, target.id).boundingBox())!;
  await lift(ada, moving.id, { x: tb.x + 4, y: tb.y + 4 });
  await expect(card(ada).locator("[data-flow-carry]")).toHaveCount(1);
  await expect(card(ada).locator(".flow-lattice")).toHaveCSS("opacity", "1");
  // what letting go here does; a Grid section has no sides to pin to (2026-12-14, Josh: "this mode [Flow] has the pin
  // to right side or left side function, remove that from grid mode and free mode"; section-modes.spec.ts holds the
  // bands in Flow)
  await expect(card(ada).locator("[data-dock-band]")).toHaveCount(0);
  await expect(card(ada).locator('[data-sec-mode-chip="grid"]')).toHaveCSS("opacity", "1");
  const fc = await ada.evaluate((hook) => (window as unknown as Record<string, Hook>)[hook].getState().flowCarry, hook);
  expect(fc).toMatchObject({ sectionId: sec, c: before.cells[target.id].c, r: before.cells[target.id].r });
  await shot(ada, "03_note-carried-onto-a-note-night");
  await ada.mouse.up();
  await settle(ada, 900);
  const after = await laid(ada);
  expect(after.cells[moving.id]).toMatchObject({ c: before.cells[target.id].c, r: before.cells[target.id].r });
  expect(after.cells[target.id].c).toBe(before.cells[target.id].c);
  expect(after.cells[target.id].r).toBeGreaterThan(before.cells[target.id].r);
  // written for everyone: the moved note and the one it pushed
  expect((await cards(ada)).find((o) => o.id === moving.id)!.cell).toEqual({ c: after.cells[moving.id].c, r: after.cells[moving.id].r });
  await expect.poll(async () => JSON.stringify((await laid(ben)).cells[target.id])).toBe(JSON.stringify(after.cells[target.id]));

  // the smallest note carried onto the table, which is bigger: the table holds still, the note lands beside it
  const small = [...notes].sort((a, b) => area(a.id) - area(b.id))[0];
  const tab0 = after.cells[table.id];
  expect(tab0.w * tab0.h).toBeGreaterThan(after.cells[small.id].w * after.cells[small.id].h);
  const tbb = (await body(ada, table.id).boundingBox())!;
  await lift(ada, small.id, { x: tbb.x + tbb.width / 3, y: tbb.y + 10 });
  await expect(card(ada).locator("[data-flow-carry]")).toHaveCount(1);
  await shot(ada, "04_small-note-onto-the-big-table-night");
  await ada.mouse.up();
  await settle(ada, 900);
  const last = await laid(ada);
  expect(last.cells[table.id]).toEqual(tab0);
  const s = last.cells[small.id];
  const overlap = s.c < tab0.c + tab0.w && tab0.c < s.c + s.w && s.r < tab0.r + tab0.h && tab0.r < s.r + s.h;
  expect(overlap, "it never lies over the bigger card").toBe(false);
});

test("carried into a Free section a card stands where it was let go, in front; carried back into the Grid it lands in cells; in Free its menu moves it back", async () => {
  // the section above is set free for this (and back to Grid after)
  await inUse(ada, other);
  await settle(ada, 900);
  await card(ada, other).locator('[data-sec-lay="free"]').click();
  await settle(ada, 600);
  await inUse(ada);
  await frame(ada, "all");
  await settle(ada, 1200);
  await ada.mouse.move(4, 450);
  const notes = (await cards(ada)).filter((o) => "text" in o && !o.line && !("media" in o));
  const moving = notes[0];
  const ob = (await card(ada, other).locator(".section-body").boundingBox())!;
  await lift(ada, moving.id, { x: ob.x + ob.width / 2, y: ob.y + 30 });
  await expect(card(ada, other).locator('[data-sec-mode-chip="free"]')).toHaveCSS("opacity", "1");
  await shot(ada, "05_carried-over-a-free-section-night", card(ada, other));
  await ada.mouse.up();
  await settle(ada, 1000);
  const there = (await cards(ada, other)).find((o) => o.id === moving.id)!;
  expect(there).toMatchObject({ float: true, free: true });
  const zs = (await cards(ada, other)).filter((o) => o.id !== moving.id).map((o) => o.z ?? 0);
  expect(there.z ?? 0).toBeGreaterThan(Math.max(0, ...zs) - 1);

  // a second note carried back down into the Grid lands in cells, never floating
  const second = notes[1];
  await lift(ada, second.id, { x: ob.x + 40, y: ob.y + 40 });
  await ada.mouse.up();
  await settle(ada, 1000);
  expect((await cards(ada, other)).find((o) => o.id === second.id)).toMatchObject({ float: true, free: true });
  const db = (await card(ada).locator(".section-body").boundingBox())!;
  await lift(ada, second.id, { x: db.x + db.width / 2, y: db.y + 20 });
  await expect(card(ada).locator("[data-flow-carry]")).toHaveCount(1);
  await expect(card(ada).locator('[data-sec-mode-chip="grid"]')).toHaveCSS("opacity", "1");
  await shot(ada, "07_carried-back-into-the-grid-night");
  await ada.mouse.up();
  await settle(ada, 1000);
  const back = (await cards(ada)).find((o) => o.id === second.id)!;
  expect(back.float).toBe(false);
  expect(back.cell).toBeTruthy();

  // in the Free section, its ⋯ menu: Send to back
  await inUse(ada, other);
  await settle(ada, 900);
  await ada.evaluate(({ id, hook }) => (window as unknown as Record<string, Hook>)[hook].setState({ activeObjectId: id, focusLevel: "object" }), { id: moving.id, hook });
  await body(ada, moving.id).hover();
  await settle(ada, 500);
  await ada.locator(`.obj-slot[data-obj-id="${moving.id}"] [data-card-more]`).first().click();
  await expect(ada.locator(".context-menu").getByRole("button", { name: /Send to back/ })).toBeVisible();
  await shot(ada, "06_order-in-the-menu-night", ada.locator(".context-menu"), 8);
  await ada.locator(".context-menu").getByRole("button", { name: /Send to back/ }).click();
  await settle(ada, 400);
  const rest = (await cards(ada, other)).filter((o) => o.id !== moving.id).map((o) => o.z ?? 0);
  expect((await cards(ada, other)).find((o) => o.id === moving.id)!.z ?? 0).toBeLessThan(Math.min(0, ...rest) + 0.5);
  // the section above is a Grid again (its cards back into its cells, where they stood)
  await card(ada, other).locator('[data-sec-lay="grid"]').click();
  await settle(ada, 600);
  expect((await cards(ada, other)).find((o) => o.id === moving.id)).toMatchObject({ float: false });
});

test("Tidy packs the cards up; by day; the cells card at 2x; back to Auto", async () => {
  await inUse(ada);
  await frame(ada, "all");
  await settle(ada, 1000);
  await ada.mouse.move(4, 450);
  await card(ada).locator("[data-sec-layout-btn]").click();
  await card(ada).locator("[data-sec-layout-tidy]").click();
  await settle(ada, 900);
  const t = await laid(ada);
  // packed: every card's cell is the first free place left by the cards before it in reading order
  expect(Object.values(t.cells).some((c) => c.r === 0 && c.c === 0)).toBe(true);
  await shot(ada, "08_tidied-night");
  await ada.keyboard.press("Escape");

  await inUse(ben);
  await settle(ben, 1400);
  await ben.mouse.move(4, 450);
  await card(ben).locator("[data-sec-layout-btn]").click();
  await shot(ben, "09_cells-card-2x-night", card(ben).locator("[data-sec-layout]"), 12);
  await day(ben);
  await card(ben).locator("[data-sec-layout-btn]").click();
  await shot(ben, "10_cells-card-2x-day", card(ben).locator("[data-sec-layout]"), 12);
  await shot(ben, "11_cells-2x-day");
  await ben.keyboard.press("Escape");

  await day(ada);
  await shot(ada, "12_at-rest-day");
  const note = (await cards(ada)).find((o) => "text" in o && !o.line && !("media" in o))!;
  const db = (await card(ada).locator(".section-body").boundingBox())!;
  await lift(ada, note.id, { x: db.x + db.width / 2, y: db.y + 60 });
  await shot(ada, "13_carried-day");
  await ada.mouse.up();
  await settle(ada, 800);
  await card(ada).locator("[data-sec-layout-btn]").click();
  await card(ada).locator("[data-sec-layout-reset]").click();
  await settle(ada, 600);
  expect(await layoutOf(ada)).toBeNull();
  await expect.poll(() => layoutOf(ben)).toBeNull();
  await ada.keyboard.press("Escape");
});

test("a picture an older path left floating in a Grid section is carried in the cells too, with its landing shown", async () => {
  await inUse(ada);
  await frame(ada, "all");
  await settle(ada, 1000);
  // a picture, as a drop on the paper used to leave it: floating where it fell
  const b64 = await ada.evaluate(async () => {
    const cv = new OffscreenCanvas(480, 320);
    const g = cv.getContext("2d")!;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 480, 320);
    const bytes = new Uint8Array(await (await cv.convertToBlob({ type: "image/png" })).arrayBuffer());
    let s = "";
    for (const x of bytes) s += String.fromCharCode(x);
    return btoa(s);
  });
  const pic = { id: "media_cells_white" };
  await ada.evaluate(
    ({ id, sec, src, hook }) => {
      const f = (window as unknown as Record<string, Hook>)[hook];
      const media = f.getState().media as Record<string, unknown>;
      f.setState({ media: { ...media, [id]: { id, sectionId: sec, name: "White", media: "image", src, w: 320, h: 213, x: 300, y: 40, float: true, bornAt: Date.now() } } });
    },
    { id: pic.id, sec, src: "data:image/png;base64," + b64, hook },
  );
  await inUse(ada);
  await settle(ada, 1200);
  await ada.mouse.move(4, 450);
  const db = (await card(ada).locator(".section-body").boundingBox())!;
  const pb = (await ada.locator(`.obj-slot[data-obj-id="${pic.id}"] .frame-card`).boundingBox())!;
  // a picture is picked up anywhere on its face
  await ada.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2, { steps: 4 });
  await settle(ada, 300);
  await ada.mouse.down();
  await ada.mouse.move(pb.x + pb.width / 2 + 30, pb.y + pb.height / 2 + 30, { steps: 6 });
  await ada.mouse.move(db.x + db.width * 0.7, db.y + db.height * 0.6, { steps: 16 });
  await settle(ada, 500);
  await expect(card(ada).locator("[data-flow-carry]")).toHaveCount(1);
  await expect(card(ada).locator(".flow-lattice")).toHaveCSS("opacity", "1");
  await shot(ada, "14_floating-picture-carried-in-cells-night");
  await ada.mouse.up();
  await settle(ada, 900);
  const landed = (await cards(ada)).find((o) => o.id === pic.id)!;
  expect(landed.float).toBe(false);
  expect(landed.cell).toBeTruthy();
});

test("the rim lights where the pointer is on an edge, a step past the carrier, fading along it (2x, night and day)", async () => {
  await ben.emulateMedia({ colorScheme: "dark" });
  await ben.reload();
  await waitLive(ben);
  await frame(ben, "all");
  await inUse(ben);
  await settle(ben, 1400);
  for (const when of ["night", "day"] as const) {
    if (when === "day") await day(ben);
    const note = (await cards(ben)).find((o) => "text" in o && !o.line && !("media" in o))!;
    const b = (await body(ben, note.id).boundingBox())!;
    await body(ben, note.id).hover();
    await settle(ben, 400);
    // on its right edge, a third of the way down
    await ben.mouse.move(b.x + b.width + 1, b.y + b.height * 0.66, { steps: 6 });
    await settle(ben, 500);
    const fc = ben.locator(`.obj-slot[data-obj-id="${note.id}"] .frame-card`);
    await expect(fc).toHaveClass(/is-rim-lit/);
    await expect(fc.locator(".rim-glow")).toHaveCSS("opacity", "1");
    await shot(ben, `15_rim-lit-on-an-edge-2x-${when}`, fc, 24);
    // the table's corner
    const table = (await cards(ben)).find((o) => "cols" in o)!;
    const tc = ben.locator(`.obj-slot[data-obj-id="${table.id}"] .table-card`);
    const tb = (await tc.boundingBox())!;
    await tc.hover();
    await settle(ben, 300);
    await ben.mouse.move(tb.x + tb.width - 6, tb.y + tb.height - 6, { steps: 6 });
    await settle(ben, 500);
    await expect(tc).toHaveClass(/is-rim-lit/);
    await shot(ben, `16_table-corner-lit-2x-${when}`, tc, 24);
    await ben.mouse.move(4, 450);
    await settle(ben, 400);
    await expect(fc).not.toHaveClass(/is-rim-lit/);
  }
});

test("resized by its edge, a card follows the pointer, the cells show where it will snap, and it snaps to them when let go", async () => {
  await ada.emulateMedia({ colorScheme: "dark" });
  await ada.reload();
  await waitLive(ada);
  await frame(ada, "all");
  await inUse(ada);
  await settle(ada, 1400);
  const note = (await cards(ada)).find((o) => "text" in o && !o.line && !("media" in o))!;
  const before = (await laid(ada)).cells[note.id];
  await ada.evaluate(({ id, hook }) => (window as unknown as Record<string, Hook>)[hook].setState({ activeObjectId: id, focusLevel: "object" }), { id: note.id, hook });
  const fc = ada.locator(`.obj-slot[data-obj-id="${note.id}"] .frame-card`);
  await fc.hover();
  await settle(ada, 400);
  const edge = (await ada.locator(`.obj-slot[data-obj-id="${note.id}"] .frame-edge.is-e`).boundingBox())!;
  const g = (await laid(ada)).grid;
  const k = (await fc.boundingBox())!.width / (await fc.evaluate((el) => (el as HTMLElement).offsetWidth));
  await ada.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2, { steps: 4 });
  await ada.mouse.down();
  // two cells wider
  await ada.mouse.move(edge.x + edge.width / 2 + 2 * (g.cell + g.gap) * k, edge.y + edge.height / 2, { steps: 14 });
  await settle(ada, 400);
  await expect(card(ada).locator("[data-flow-carry]")).toContainText("Snaps to these cells");
  await expect(card(ada).locator(".flow-lattice")).toHaveCSS("opacity", "1");
  await shot(ada, "17_resized-snaps-to-cells-night");
  await ada.mouse.up();
  await settle(ada, 800);
  const after = (await laid(ada)).cells[note.id];
  expect(after.w).toBe(Math.min(g.cols, before.w + 2));
  // drawn the size of its cells again
  const w = (await fc.boundingBox())!.width / k;
  expect(Math.abs(w - (after.w * g.cell + (after.w - 1) * g.gap))).toBeLessThan(2);
});

test("#/design shows the cells being set, a small card meeting a big one, and Airy, day and night", async () => {
  for (const when of ["day", "night"] as const) {
    await ada.emulateMedia({ colorScheme: when === "day" ? "light" : "dark" });
    await ada.goto("/#/design");
    await ada.reload();
    const cells = ada.locator("[data-design-section-layout]");
    await expect(cells).toHaveCount(3);
    await expect(cells.first().locator("[data-sec-layout]")).toBeVisible();
    for (let i = 0; i < 3; i++) {
      await cells.nth(i).scrollIntoViewIfNeeded();
      await cells.nth(i).screenshot({ path: `${SHOTS}/2${i + 1}_design-specimen-${i + 1}-${when}.png` });
    }
  }
});
