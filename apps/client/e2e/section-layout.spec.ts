/**
 * A section's layout, set on the grid itself (2026-12-12, Josh: "The grid system I think should be visualized as an
 * actual grid of possible locations where you can place an item, and show the placement, it should apply to all
 * primitives such as notes and tables … it would be nice to have a WYSWIG version of that to lay things out and have
 * them auto-layout in the section").
 *
 * A note and a table carried into slots of a three-column section land on its tracks; the layout set from the face
 * (columns, direction, gap, alignment) lays every card out at once, the same for a second person; a card floating on
 * the section stays where it was put. Photographed by night and by day, with 2x close-ups.
 *
 *   E2E_SERVER_PORT=5730 E2E_CLIENT_PORT=5750 E2E_SLACK_PORT=5740 E2E_MESHY_PORT=5745 E2E_APP_PORT=5752 npm run e2e -w @foundation/client -- section-layout
 */

import { test, expect, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { frame, person, sectionBox, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-12_section-layout";
let ada: Page;
let ben: Page;
let sec = "";

test.describe.configure({ mode: "serial" });

type Card = { id: string; kind?: string; sectionId: string; float: boolean; free?: boolean; side?: string; pinned?: boolean; x: number; y: number; bornAt: number; flowAt?: number; cols?: unknown };
type Hook = {
  getState(): Record<string, unknown> & { sections: Record<string, { layout?: Record<string, unknown> }>; flowCarry: { index: number } | null };
  setState(p: object): void;
  sectionFlow(id: string): { pos: Map<string, { x: number; y: number }>; lattice: { tracks: { x: number; w: number }[]; dir: string; gap: number; carry: { x: number; y: number } | null } };
};

const cards = (page: Page) =>
  page.evaluate((sec) => {
    const st = (window as unknown as { __foundation: { getState(): Record<string, Record<string, Card>> } }).__foundation.getState();
    return [...Object.values(st.notes), ...Object.values(st.tables), ...Object.values(st.media), ...Object.values(st.panels), ...Object.values(st.maps)].filter((o) => o.sectionId === sec);
  }, sec) as Promise<Card[]>;
const flow = async (page: Page) => (await cards(page)).filter((o) => !o.float && !o.side && !o.pinned).sort((a, b) => (a.flowAt ?? a.bornAt) - (b.flowAt ?? b.bornAt));
/** where the section lays each card out, and its tracks (content px) */
const laid = (page: Page) =>
  page.evaluate((sec) => {
    const f = (window as unknown as { __foundation: Hook }).__foundation.sectionFlow(sec);
    return { pos: Object.fromEntries(f.pos), tracks: f.lattice.tracks, dir: f.lattice.dir, gap: f.lattice.gap };
  }, sec);
const layoutOf = (page: Page) => page.evaluate((sec) => (window as unknown as { __foundation: Hook }).__foundation.getState().sections[sec]?.layout ?? null, sec);
const inUse = (page: Page) =>
  page.evaluate((id) => (window as unknown as { __foundation: Hook }).__foundation.setState({ activeSectionId: id, focusLevel: "section", snapRequest: { kind: "section", id, nonce: Math.random() } }), sec);
const card = (page: Page) => page.locator(`.section-card[data-section-id="${sec}"]`);
const body = (page: Page, id: string) => page.locator(`.obj-slot[data-obj-id="${id}"]`).locator(".frame-card, .table-card").first();
const pick = (page: Page, k: string) => card(page).locator(`[data-sec-layout-pick="${k}"]`);

/** carry a card by its grip to a point in the page, check the ghost, and let go */
async function carry(page: Page, id: string, to: { x: number; y: number }) {
  const slot = page.locator(`.obj-slot[data-obj-id="${id}"]`);
  await page.evaluate((id) => (window as unknown as { __foundation: Hook }).__foundation.setState({ activeObjectId: id, focusLevel: "object" }), id);
  await body(page, id).hover();
  await settle(page, 500);
  // a note's grip is on its frame's bar, a table's on its own header
  const grip = (await slot.locator(".frame-header .grip, .table-header .grip").first().boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 40, grip.y + 40, { steps: 6 });
  await page.mouse.move(to.x, to.y, { steps: 20 });
  await settle(page, 500);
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

async function shot(page: Page, name: string, el?: Locator, pad = 0) {
  const b = el ? (await el.boundingBox())! : (await card(page).boundingBox())!;
  const vp = page.viewportSize()!;
  const x = Math.max(0, b.x - pad);
  const y = Math.max(0, b.y - pad);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x, y, width: Math.min(vp.width - x, b.width + pad * 2), height: Math.min(vp.height - y, b.height + pad * 2) } });
}

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  ({ page: ada } = await person(browser, "Ada Layout", "ada-layout@normal.dev"));
  await frame(ada, "all");
  sec = (await sectionBox(ada, "Design")).id;
  // a second person on the same grid, close up (2x)
  ({ page: ben } = await person(browser, "Ben Layout", "ben-layout@normal.dev", "company", { deviceScaleFactor: 2 }));
  await frame(ben, "all");
});

test("the layout is set on the section's face, the lattice shows the places it makes, and every card follows", async () => {
  await inUse(ada);
  await settle(ada, 1200);
  // notes and a table, made from the bar
  while ((await flow(ada)).filter((o) => !("cols" in o)).length < 4) {
    await ada.locator('[data-tool-where="bar"][data-tool-id="note"]').click();
    await settle(ada, 400);
    await ada.keyboard.press("Escape");
  }
  if (!(await flow(ada)).some((o) => "cols" in o)) {
    await inUse(ada);
    await ada.locator('[data-tool-where="bar"][data-tool-id="table"]').click();
    await settle(ada, 600);
    await ada.keyboard.press("Escape");
  }
  expect((await flow(ada)).some((o) => "cols" in o)).toBe(true);
  await inUse(ada);
  await settle(ada, 1200);
  await ada.mouse.move(4, 450);
  await settle(ada, 400);
  // in use and at rest, no places are drawn: their bands read as a broken edge round a white card (Josh, 2026-12-12)
  await expect(card(ada).locator(".flow-lattice")).toHaveCSS("opacity", "0");
  await shot(ada, "00_in-use-at-rest-no-places-night", card(ada));
  // at rest in Grid, the layout button is there; in Free it isn't (Free has no flow to set)
  const btn = card(ada).locator("[data-sec-layout-btn]");
  await expect(btn).toHaveCount(1);
  await btn.click();
  await expect(card(ada).locator("[data-sec-layout]")).toBeVisible();
  await expect(card(ada).locator(".flow-lattice")).toHaveCSS("opacity", "1");
  // the plain flow is in force: Across, Auto, Even, from the start, top
  for (const k of ["dir-row", "columns-0", "gap-26", "justify-start", "align-start"]) await expect(pick(ada, k)).toHaveAttribute("aria-checked", "true");
  const plain = await laid(ada);
  expect(plain.tracks).toEqual([]);

  await pick(ada, "columns-3").click();
  await settle(ada, 900);
  expect(await layoutOf(ada)).toEqual({ columns: 3 });
  await expect(card(ada).locator(".flow-lattice")).toHaveAttribute("data-flow-tracks", "3");
  await expect(card(ada).locator("[data-flow-track]")).toHaveCount(3);
  const three = await laid(ada);
  // every card in the flow, note and table alike, starts on a track
  for (const o of await flow(ada)) expect(three.tracks.some((t) => Math.abs(t.x - three.pos[o.id].x) < 1), `${o.id} on a track`).toBe(true);
  // the numbered places are the tracks' cells too
  await shot(ada, "01_layout-open-three-columns-night", card(ada));
  // the second person sees the same layout, card for card
  await expect.poll(() => layoutOf(ben)).toEqual({ columns: 3 });
  await expect.poll(async () => JSON.stringify((await laid(ben)).pos)).toBe(JSON.stringify(three.pos));
});

test("a note and a table carried in the three columns show the slot they take and land in it", async () => {
  const before = await flow(ada);
  const note = before.find((o) => !("cols" in o))!;
  const table = before.find((o) => "cols" in o)!;
  // the note, to the far end of the last card: it lands last, on a track
  const last = before.filter((o) => o.id !== note.id).at(-1)!;
  const lb = (await body(ada, last.id).boundingBox())!;
  await carry(ada, note.id, { x: lb.x + lb.width - 8, y: lb.y + lb.height / 2 });
  await expect(card(ada).locator("[data-flow-carry]")).toHaveCount(1);
  const ghost = await ada.evaluate((sec) => (window as unknown as { __foundation: Hook }).__foundation.sectionFlow(sec).lattice.carry, sec);
  const tracks = (await laid(ada)).tracks;
  expect(tracks.some((t) => Math.abs(t.x - ghost!.x) < 1)).toBe(true);
  await shot(ada, "02_note-carried-lands-here-night", card(ada));
  await ada.mouse.up();
  await settle(ada, 900);
  const afterNote = await flow(ada);
  expect(afterNote.at(-1)!.id).toBe(note.id);
  const landed = (await laid(ada)).pos[note.id];
  expect(landed).toEqual({ x: ghost!.x, y: ghost!.y });

  // the table, to the front: over the first card's left half
  const first = afterNote.find((o) => o.id !== table.id)!;
  const fb = (await body(ada, first.id).boundingBox())!;
  await carry(ada, table.id, { x: fb.x + 10, y: fb.y + 20 });
  await expect(card(ada).locator("[data-flow-carry]")).toHaveCount(1);
  const tGhost = await ada.evaluate((sec) => (window as unknown as { __foundation: Hook }).__foundation.sectionFlow(sec).lattice.carry, sec);
  await shot(ada, "03_table-carried-lands-here-night", card(ada));
  await ada.mouse.up();
  await settle(ada, 900);
  expect((await flow(ada))[0].id).toBe(table.id);
  expect((await laid(ada)).pos[table.id]).toEqual({ x: tGhost!.x, y: tGhost!.y });
  expect(tracks.some((t) => Math.abs(t.x - tGhost!.x) < 1)).toBe(true);
  // and the second person has it in the same place
  await expect.poll(async () => (await laid(ben)).pos[table.id]).toEqual({ x: tGhost!.x, y: tGhost!.y });
});

test("direction, gap and alignment lay the cards out live, for everyone; a floating card stays where it was put", async () => {
  await inUse(ada);
  await settle(ada, 600);
  if (!(await card(ada).locator("[data-sec-layout]").isVisible())) await card(ada).locator("[data-sec-layout-btn]").click();
  // a card floating on the section, unlocked: it stands where it was put, whatever the layout
  const floater = (await flow(ada)).find((o) => !("cols" in o))!;
  await ada.evaluate(
    ({ id, sec }) => {
      const f = (window as unknown as { __foundation: Hook }).__foundation;
      const notes = f.getState().notes as Record<string, Card>;
      f.setState({ notes: { ...notes, [id]: { ...notes[id], float: true, free: true, x: 40, y: 900 } } });
      void sec;
    },
    { id: floater.id, sec },
  );
  await settle(ada, 600);
  await pick(ada, "dir-column").click();
  await pick(ada, "gap-48").click();
  await pick(ada, "align-center").click();
  await settle(ada, 900);
  expect(await layoutOf(ada)).toEqual({ dir: "column", gap: 48, align: "center", columns: 3 });
  const l = await laid(ada);
  expect(l.dir).toBe("column");
  expect(l.gap).toBe(48);
  // a wall of columns spreads from the top: Spread is off for it
  await expect(pick(ada, "justify-center")).toBeDisabled();
  const fl = (await cards(ada)).find((o) => o.id === floater.id)!;
  expect({ x: fl.x, y: fl.y, float: fl.float }).toEqual({ x: 40, y: 900, float: true });
  await shot(ada, "04_down-airy-centred-night", card(ada));
  await expect.poll(() => layoutOf(ben)).toEqual({ dir: "column", gap: 48, align: "center", columns: 3 });
  await expect.poll(async () => JSON.stringify((await laid(ben)).pos)).toBe(JSON.stringify(l.pos));

  // auto columns, across, centred rows
  await pick(ada, "columns-0").click();
  await pick(ada, "dir-row").click();
  await pick(ada, "justify-center").click();
  await settle(ada, 900);
  expect(await layoutOf(ada)).toEqual({ gap: 48, align: "center", justify: "center" });
  await shot(ada, "05_across-centred-airy-night", card(ada));

  // a person who didn't open it sees the cards move, and opens it to see why (2x, by night, then by day)
  await ada.mouse.move(4, 450);
  await inUse(ben);
  await settle(ben, 1400);
  await ben.mouse.move(4, 450);
  await card(ben).locator("[data-sec-layout-btn]").click();
  await expect(card(ben).locator("[data-sec-layout]")).toBeVisible();
  await expect(card(ben).locator('[data-sec-layout-pick="justify-center"]')).toHaveAttribute("aria-checked", "true");
  await shot(ben, "08_picks-2x-night", card(ben).locator("[data-sec-layout]"), 12);
  await shot(ben, "09_lattice-2x-night", card(ben));
  await day(ben);
  await card(ben).locator("[data-sec-layout-btn]").click();
  await shot(ben, "10_picks-2x-day", card(ben).locator("[data-sec-layout]"), 12);
  await ben.keyboard.press("Escape");
  await expect(card(ben).locator("[data-sec-layout]")).toHaveCount(0);

  // by day: the same section, as it is and with the three columns set
  await day(ada);
  await shot(ada, "06_across-centred-airy-day", card(ada));
  await card(ada).locator("[data-sec-layout-btn]").click();
  await pick(ada, "columns-3").click();
  await settle(ada, 900);
  await ada.mouse.move(4, 450);
  await shot(ada, "07_layout-open-three-columns-day", card(ada));

  // back to the plain flow: nothing of the layout is left on the section
  await card(ada).locator("[data-sec-layout-reset]").click();
  await settle(ada, 600);
  expect(await layoutOf(ada)).toBeNull();
  await expect.poll(() => layoutOf(ben)).toBeNull();
  await ada.keyboard.press("Escape");
});

test("#/design shows the layout being set and the lattices it makes, day and night", async () => {
  for (const when of ["day", "night"] as const) {
    await ada.emulateMedia({ colorScheme: when === "day" ? "light" : "dark" });
    await ada.goto("/#/design");
    await ada.reload();
    const cells = ada.locator("[data-design-section-layout]");
    await expect(cells).toHaveCount(3);
    await expect(cells.first().locator("[data-sec-layout]")).toBeVisible();
    await expect(cells.first().locator("[data-flow-track]")).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      await cells.nth(i).scrollIntoViewIfNeeded();
      await cells.nth(i).screenshot({ path: `${SHOTS}/1${i + 1}_design-specimen-${i + 1}-${when}.png` });
    }
  }
});
