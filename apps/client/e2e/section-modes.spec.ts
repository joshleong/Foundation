/**
 * A section's three modes (2026-12-14, Josh: "three modes … grid mode which is implemented now … flow mode that like
 * a website continues to wrap things in the section … this mode has the pin to right side or left side function,
 * remove that from grid mode and free mode, and then finally free mode … let's make that a three mode option, show
 * exactly which mode is selected … There are some issues with clipping, dropping things, moving things between
 * sections … Always visualize what is about to happen … show the affordance for ctrl+scroll if there are items off
 * section, and show a custom scroll bar as well").
 *
 * On a grid of its own, two sections side by side: the switch shows three picks and fills the one in force; Flow
 * wraps, scrolls under Ctrl + wheel and by its own bar, says what is below, and keeps a pinned card still; pinning is
 * offered only in Flow; Free draws a card let go past its edge inside the section; and a card carried between
 * sections in different modes shows its landing in the section it is over and lands on it. Photographed by night and
 * by day, with 2x close-ups.
 *
 *   E2E_SERVER_PORT=15730 E2E_CLIENT_PORT=15750 E2E_SLACK_PORT=15740 E2E_MESHY_PORT=15745 E2E_APP_PORT=15752 npm run e2e -w @foundation/client -- section-modes
 */

import { test, expect, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, frame, noteMenuPick, person, settle, waitLive } from "./helpers";

const SHOTS = process.env.SECTION_MODE_SHOTS ?? "../../docs/evidence/2026-12-14_section-modes";
let ada: Page;
let close: Page;
let A = "";
let B = "";

test.describe.configure({ mode: "serial" });

type Mode = "grid" | "flow" | "free";
type Card = { id: string; name: string; sectionId: string; float: boolean; side?: string; x: number; y: number; w: number; h: number; text?: string };
type Hook = {
  getState(): Record<string, unknown> & { sections: Record<string, { id: string; c0: number; mode?: Mode }>; flowCarry: ({ kind: string; sectionId: string } & Record<string, number>) | null; notes: Record<string, Card> };
  setState(p: object): void;
  sectionFlow(id: string): { fit: number; clipped: boolean; overflow: number; viewH: number; mode: Mode; pos: Map<string, { x: number; y: number }> };
  setSectionMode(id: string, mode: Mode): void;
  flowScrollOf(id: string): number;
  scrollFlow(id: string, dy: number): boolean;
  splitSection(id: string, dir: "h" | "v"): void;
  addNote(sectionId: string, text?: string, opts?: { focus?: boolean }): Card;
  setObjectSide(id: string, side: "left" | "right" | null): void;
};
const hook = "__foundation";
const H = <T, A>(page: Page, fn: (h: Hook, a: A) => T, a: A) => page.evaluate(([src, a, hook]) => new Function("h", "a", `return (${src})(h, a)`)((window as unknown as Record<string, Hook>)[hook as string], a), [fn.toString(), a, hook] as const) as Promise<T>;

const card = (page: Page, s: string) => page.locator(`.section-card[data-section-id="${s}"]`);
const body = (page: Page, id: string) => page.locator(`.obj-slot[data-obj-id="${id}"]`).locator(".frame-card, .table-card").first();
const notesIn = (page: Page, s: string) => H(page, (h, s) => Object.values(h.getState().notes).filter((n) => n.sectionId === s).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), s);
/** a Flow section's wrapped cards in the order they read, the first rows first (the ones on screen) */
const wrapped = (page: Page, s: string) =>
  H(page, (h, s) => { const f = h.sectionFlow(s); return Object.values(h.getState().notes).filter((n) => n.sectionId === s && !n.side).sort((a, b) => f.pos.get(a.id)!.y - f.pos.get(b.id)!.y || f.pos.get(a.id)!.x - f.pos.get(b.id)!.x); }, s);
/** the section fills the screen, as when it is in use (its cards' bars are then their real size) */
const inUse = async (page: Page, id: string) => {
  await H(page, (h, id) => h.setState({ activeSectionId: id, focusLevel: "section", snapRequest: { kind: "section", id, nonce: Math.random() } }), id);
  await settle(page, 1300);
};
const mode = (page: Page, s: string, m: Mode) => H(page, (h, [s, m]) => h.setSectionMode(s, m), [s, m] as const);
const flow = (page: Page, s: string) => H(page, (h, s) => { const f = h.sectionFlow(s); return { fit: f.fit, clipped: f.clipped, overflow: f.overflow, viewH: f.viewH, mode: f.mode, scroll: h.flowScrollOf(s) }; }, s);
const zoom = (page: Page) => page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector(".world")!).transform).a);

/** pick a card up by its grip and carry its top left to a point on the page (still held) */
async function lift(page: Page, id: string, to: { x: number; y: number }) {
  const slot = page.locator(`.obj-slot[data-obj-id="${id}"]`);
  await H(page, (h, id) => h.setState({ activeObjectId: id, focusLevel: "object" }), id);
  await body(page, id).hover();
  await settle(page, 500);
  const grip = (await slot.locator(".frame-header .grip, .table-header .grip").first().boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 30, grip.y + 30, { steps: 6 });
  const b = (await body(page, id).boundingBox())!;
  await page.mouse.move(to.x + (grip.x + grip.width / 2 - b.x), to.y + (grip.y + grip.height / 2 - b.y), { steps: 20 });
  await settle(page, 500);
}

async function shot(page: Page, name: string, el: Locator, pad = 8) {
  const b = (await el.boundingBox())!;
  const vp = page.viewportSize()!;
  const x = Math.max(0, b.x - pad);
  const y = Math.max(0, b.y - pad);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, clip: { x, y, width: Math.min(vp.width - x, b.width + pad * 2), height: Math.min(vp.height - y, b.height + pad * 2) } });
}

const near = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }, px = 3) =>
  Math.abs(a.x - b.x) <= px && Math.abs(a.y - b.y) <= px && Math.abs(a.width - b.width) <= px && Math.abs(a.height - b.height) <= px;

/** every card of a section is drawn inside its body */
async function inside(page: Page, s: string) {
  const sb = (await card(page, s).locator(".section-body").boundingBox())!;
  for (const n of await notesIn(page, s)) {
    const b = (await body(page, n.id).boundingBox())!;
    expect(b.x >= sb.x - 1 && b.y >= sb.y - 1 && b.x + b.width <= sb.x + sb.width + 1 && b.y + b.height <= sb.y + sb.height + 1, `${n.name} is inside ${s}`).toBe(true);
  }
}

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  // a grid of its own, so no other check's cards are in the way
  const maker = await browser.newContext();
  await maker.request.post(`${CLIENT}/auth/dev`, { headers: { origin: CLIENT }, data: { name: "Ada Modes", email: "ada-modes@normal.dev" } });
  const made = await maker.request.post(`${CLIENT}/api/boards`, { headers: { origin: CLIENT }, data: { name: `Section modes ${Date.now().toString(36)}` } });
  expect(made.ok()).toBe(true);
  const board = (await made.json()).id as string;
  await maker.close();
  ({ page: ada } = await person(browser, "Ada Modes", "ada-modes@normal.dev", board));
  A = await H(ada, (h) => Object.values(h.getState().sections)[0].id, null);
  await H(ada, (h, a) => h.splitSection(a, "h"), A);
  await settle(ada, 600);
  [A, B] = await H(ada, (h) => Object.values(h.getState().sections).sort((x, y) => x.c0 - y.c0).map((s) => s.id), null);
  await H(ada, (h, [a, b]) => {
    for (let i = 1; i <= 14; i++) h.addNote(a, `Flow note ${i}`, { focus: false });
    for (let i = 1; i <= 3; i++) h.addNote(b, `Grid note ${i}`, { focus: false });
    h.setState({ activeObjectId: null, focusLevel: "grid" });
  }, [A, B] as const);
  await frame(ada, "all");
  ({ page: close } = await person(browser, "Ada Modes", "ada-modes@normal.dev", board, { deviceScaleFactor: 2 }));
  await frame(close, "all");
  // each sees the other's pointer: both rest off the sections
  await close.mouse.move(4, 880);
});

test("the switch has three picks and fills the one in force with the select colour", async () => {
  const sw = card(ada, A).locator(".sec-face-lay");
  await expect(sw.getByRole("radio")).toHaveCount(3);
  await expect(sw.getByRole("radio", { name: "Grid" })).toHaveAttribute("aria-checked", "true");
  const fills = () => sw.getByRole("radio").evaluateAll((els) => els.map((el) => ({ on: el.getAttribute("aria-checked") === "true", bg: getComputedStyle(el).backgroundColor, ink: getComputedStyle(el).color })));
  const select = await ada.evaluate(() => {
    const p = document.createElement("i");
    p.style.cssText = "background: var(--color-pulse); color: var(--color-on-fill)";
    document.body.append(p);
    const got = { bg: getComputedStyle(p).backgroundColor, ink: getComputedStyle(p).color };
    p.remove();
    return got;
  });
  for (const m of ["flow", "free", "grid"] as const) {
    await sw.locator(`[data-sec-lay="${m}"]`).click();
    await settle(ada, 500);
    await expect(card(ada, A)).toHaveAttribute("data-sec-mode", m);
    expect((await H(ada, (h, a) => h.getState().sections[a].mode ?? "grid", A)) as Mode).toBe(m);
    const got = await fills();
    expect(got.filter((g) => g.on)).toHaveLength(1);
    // the one in force is the only filled one, in the select colour with the ink that goes on a fill
    expect(got.find((g) => g.on)).toMatchObject({ bg: select.bg, ink: select.ink });
    for (const g of got.filter((g) => !g.on)) expect(g.bg).not.toBe(select.bg);
    if (m !== "grid") await shot(ada, `01_switch-${m}-night`, card(ada, A).locator(".section-header"), 4);
  }
  // 2x close-ups of each state of the switch
  await ada.mouse.move(4, 880);
  for (const m of ["grid", "flow", "free"] as const) {
    await mode(close, A, m);
    await settle(close, 500);
    await close.mouse.move(4, 880);
    await shot(close, `02_switch-${m}-2x-night`, card(close, A).locator(".sec-face-tools"), 6);
  }
  await card(close, A).locator('[data-sec-lay="flow"]').hover();
  await settle(close, 300);
  await shot(close, "02_switch-free-flow-pointed-at-2x-night", card(close, A).locator(".sec-face-tools"), 6);
  await close.mouse.move(4, 880);
  await mode(close, A, "grid");
});

test("each pick is a small model that moves while it is pointed at, and stands still for someone who asked for less", async () => {
  const sw = card(close, A).locator(".sec-face-lay");
  const moving = (m: string) => sw.locator(`[data-art="${m}"] .mode-block`).evaluateAll((all) => all.filter((b) => getComputedStyle(b).animationName !== "none").length);
  await close.mouse.move(2, 2);
  for (const [m, blocks] of [["grid", 4], ["flow", 3], ["free", 2]] as const) {
    await close.emulateMedia({ reducedMotion: "no-preference" });
    await expect(sw.locator(`[data-art="${m}"] .mode-block`)).toHaveCount(blocks);
    expect(await moving(m)).toBe(0);
    await sw.locator(`[data-sec-lay="${m}"]`).hover();
    expect(await moving(m)).toBe(blocks);
    await close.emulateMedia({ reducedMotion: "reduce" });
    expect(await moving(m)).toBe(0);
  }
  await close.emulateMedia({ reducedMotion: null });
  await close.mouse.move(2, 2);
});

test("Flow wraps at 100 % and scrolls: its own bar, what is below, Ctrl + wheel, and a pinned card that stays", async () => {
  const gridFit = (await flow(ada, A)).fit;
  expect(gridFit).toBeLessThan(1); // fourteen notes in a Grid section are fitted
  await mode(ada, A, "flow");
  await settle(ada, 900);
  let f = await flow(ada, A);
  expect(f).toMatchObject({ mode: "flow", fit: 1, clipped: false });
  expect(f.overflow).toBeGreaterThan(0);
  const notes = await wrapped(ada, A);

  // pinning is on a card's menu here
  const pin = notes[2];
  await noteMenuPick(ada, ada.locator(`.obj-slot[data-obj-id="${pin.id}"]`), /Pin right/);
  await settle(ada, 900);
  await ada.mouse.move(4, 450);
  expect((await notesIn(ada, A)).find((n) => n.id === pin.id)!.side).toBe("right");
  f = await flow(ada, A);
  const pinned = (await body(ada, pin.id).boundingBox())!;
  const sb = (await card(ada, A).locator(".section-body").boundingBox())!;
  expect(pinned.x + pinned.width).toBeGreaterThan(sb.x + sb.width - 60);
  expect(pinned.height).toBeGreaterThan(sb.height * 0.8);

  // the bar and what is below
  const bar = card(ada, A).locator("[data-flow-bar]");
  const more = card(ada, A).locator("[data-flow-more]");
  await expect(bar).toBeVisible();
  await expect(more).toBeVisible();
  await expect(more).toContainText(/\d+ more below/);
  await expect(more).toContainText(process.platform === "darwin" ? "⌃" : "Ctrl"); // the key as this computer prints it (lib/keys.ts)
  await shot(ada, "03_flow-pinned-right-at-rest-night", card(ada, A));

  // Ctrl + wheel moves through the section and the grid does not zoom
  const z0 = await zoom(ada);
  const first = (await body(ada, notes[0].id).boundingBox())!;
  await ada.mouse.move(first.x + 40, first.y + 60);
  await ada.keyboard.down("Control");
  await ada.mouse.wheel(0, 300);
  await settle(ada, 700);
  await ada.keyboard.up("Control");
  expect((await flow(ada, A)).scroll).toBeGreaterThan(200);
  expect(await zoom(ada)).toBeCloseTo(z0, 4);
  const firstNow = (await body(ada, notes[0].id).boundingBox())!;
  expect(firstNow.y).toBeLessThan(first.y - 100);
  // the pinned card has not moved
  expect(near((await body(ada, pin.id).boundingBox())!, pinned, 1)).toBe(true);
  await shot(ada, "04_flow-scrolled-pinned-stays-night", card(ada, A));

  // without the key the wheel is the grid's, and the section stays where it was
  const before = (await flow(ada, A)).scroll;
  await ada.mouse.wheel(0, 200);
  await settle(ada, 500);
  expect(Math.abs((await flow(ada, A)).scroll - before)).toBeLessThan(2); // the glide's last pixel may still settle
  await frame(ada, "all");

  // the foot's pill goes down a page; at the end it is gone and the wheel is held
  await more.click();
  await settle(ada, 700);
  expect((await flow(ada, A)).scroll).toBeGreaterThan(before);
  await H(ada, (h, a) => h.scrollFlow(a, 1e6), A);
  await settle(ada, 800);
  f = await flow(ada, A);
  expect(Math.abs(f.scroll - f.overflow)).toBeLessThan(2);
  await expect(more).toHaveCount(0);
  await ada.keyboard.down("Control");
  await ada.mouse.wheel(0, 300);
  await settle(ada, 400);
  await ada.keyboard.up("Control");
  expect(await zoom(ada)).toBeCloseTo(z0, 4);

  // the thumb pulled to the top
  const thumb = (await card(ada, A).locator("[data-flow-thumb]").boundingBox())!;
  await ada.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
  await ada.mouse.down();
  await ada.mouse.move(thumb.x + thumb.width / 2, sb.y - 200, { steps: 10 });
  await shot(ada, "05_flow-thumb-pulled-night", card(ada, A));
  await ada.mouse.up();
  await settle(ada, 700);
  expect((await flow(ada, A)).scroll).toBeLessThan(2);

  // 2x: the bar, the foot's pill, the pinned card's edge
  await mode(close, A, "flow");
  await settle(close, 1200);
  const cb = (await card(close, A).locator(".section-body").boundingBox())!;
  await close.mouse.move(cb.x + 80, cb.y + 80);
  await settle(close, 400);
  await shot(close, "06_flow-more-below-2x-night", card(close, A).locator("[data-flow-more]"), 10);
  await close.screenshot({ path: `${SHOTS}/06_flow-bar-2x-night.png`, clip: { x: cb.x + cb.width - 420, y: cb.y, width: 420, height: Math.min(360, cb.height) } });
  await close.mouse.move(4, 880);
});

test("pinning is offered only in Flow, and its bands show only there", async () => {
  const notes = await notesIn(ada, B);
  await inUse(ada, B);
  for (const m of ["grid", "free"] as const) {
    await mode(ada, B, m);
    await settle(ada, 700);
    // a card picked: the tool pill has what fits it, and no pin here
    await H(ada, (h, id) => h.setState({ activeObjectId: id, focusLevel: "object" }), notes[0].id);
    await settle(ada, 400);
    await expect(ada.locator('[data-place-tool="neuron"]').first()).toBeVisible();
    await expect(ada.locator('[data-place-tool="pin-left"], [data-place-tool="pin-right"]')).toHaveCount(0);
    const b = (await body(ada, notes[0].id).boundingBox())!;
    await lift(ada, notes[0].id, { x: b.x + 60, y: b.y + 40 });
    await expect(card(ada, B).locator("[data-dock-band]")).toHaveCount(0);
    await ada.mouse.up();
    await settle(ada, 600);
  }
  await mode(ada, B, "grid");
  await frame(ada, "all");
  // in Flow a carried card is shown both edges
  await H(ada, (h, a) => h.scrollFlow(a, -1e6), A);
  await settle(ada, 600);
  const flowNotes = await wrapped(ada, A);
  const b = (await body(ada, flowNotes[1].id).boundingBox())!;
  await H(ada, (h, id) => h.setState({ activeObjectId: id, focusLevel: "object" }), flowNotes[1].id);
  await settle(ada, 400);
  await expect(ada.locator('[data-place-tool="pin-left"]').first()).toBeVisible();
  await expect(ada.locator('[data-place-tool="pin-right"]').first()).toBeVisible();
  await lift(ada, flowNotes[1].id, { x: b.x + 20, y: b.y + 30 });
  await expect(card(ada, A).locator("[data-dock-band]")).toHaveCount(2);
  await ada.mouse.up();
  await settle(ada, 700);
});

test("carried in Flow, a card's slot is drawn with the others already wrapped around it, and it lands there", async () => {
  const notes = await wrapped(ada, A);
  const first = (await body(ada, notes[0].id).boundingBox())!;
  const moving = notes[2];
  await lift(ada, moving.id, { x: first.x + 6, y: first.y + 6 });
  const landing = card(ada, A).locator("[data-flow-carry]");
  await expect(landing).toHaveCount(1);
  await expect(landing).toContainText("Lands here");
  await expect(card(ada, A).locator('[data-sec-mode-chip="flow"]')).toHaveCSS("opacity", "1");
  expect(await H(ada, (h) => h.getState().flowCarry, null)).toMatchObject({ kind: "slot", slot: 0, sectionId: A });
  const shown = (await landing.boundingBox())!;
  expect(near(shown, first, 3)).toBe(true);
  // the card that was first has already moved along: beside the landing, or under it where the room holds one a row
  const pushed = (await body(ada, notes[0].id).boundingBox())!;
  expect(pushed.x > first.x + 100 || pushed.y > first.y + 100).toBe(true);
  await shot(ada, "07_flow-carry-lands-here-night", card(ada, A));
  await ada.mouse.up();
  await settle(ada, 900);
  expect(near((await body(ada, moving.id).boundingBox())!, shown, 3)).toBe(true);
});

test("Free draws a card let go past its edge inside the section, and a new card takes an open place", async () => {
  await mode(ada, B, "free");
  await settle(ada, 700);
  const notes = await notesIn(ada, B);
  const sb = (await card(ada, B).locator(".section-body").boundingBox())!;
  // carried so that it hangs over the right edge and the foot
  await lift(ada, notes[2].id, { x: sb.x + sb.width - 90, y: sb.y + sb.height - 70 });
  await shot(ada, "08_free-held-past-the-edge-night", card(ada, B));
  await ada.mouse.up();
  await settle(ada, 1200);
  const f = await flow(ada, B);
  expect(f.mode).toBe("free");
  expect(f.fit).toBeLessThan(1);
  await inside(ada, B);
  await shot(ada, "09_free-all-inside-night", card(ada, B));
  // a new note does not land on another
  await H(ada, (h, b) => h.addNote(b, "A new note", { focus: false }), B);
  await settle(ada, 1000);
  const boxes = await Promise.all((await notesIn(ada, B)).map(async (n) => (await body(ada, n.id).boundingBox())!));
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [p, q] = [boxes[i], boxes[j]];
      expect(p.x + p.width <= q.x + 1 || q.x + q.width <= p.x + 1 || p.y + p.height <= q.y + 1 || q.y + q.height <= p.y + 1, `cards ${i} and ${j} don't overlap`).toBe(true);
    }
  await inside(ada, B);
});

test("between sections in different modes, the landing is drawn in the section a card is over and it lands on it", async () => {
  const ab = (await card(ada, A).locator(".section-body").boundingBox())!;
  const bb = (await card(ada, B).locator(".section-body").boundingBox())!;

  // Free (B) into Flow (A): its slot
  let moving = (await notesIn(ada, B))[0];
  const second = (await body(ada, (await wrapped(ada, A))[1].id).boundingBox())!;
  await ada.evaluate(() => document.addEventListener("gotpointercapture", e => {
    (e.target as HTMLElement).dataset.heldPointer = String(e.pointerId);
  }, { once: true }));
  await lift(ada, moving.id, { x: second.x + 4, y: second.y + 4 });
  const held = ada.locator(".is-carried [data-held-pointer]");
  await expect(held).toHaveCSS("cursor", "grabbing");
  expect(await held.evaluate(el => el.hasPointerCapture(Number(el.dataset.heldPointer)))).toBe(true);
  await expect(card(ada, A)).not.toHaveCSS("cursor", "grabbing");
  let landing = card(ada, A).locator("[data-flow-carry]");
  await expect(landing).toHaveCount(1);
  expect(await H(ada, (h) => h.getState().flowCarry?.kind, null)).toBe("slot");
  let shown = (await landing.boundingBox())!;
  await ada.screenshot({ path: `${SHOTS}/${"10_free-into-flow-held-night"}.png`, clip: { x: 200, y: 60, width: 1040, height: 760 } });
  await ada.mouse.up();
  await settle(ada, 1000);
  await expect(ada.locator(".is-carried, .carry-ghost")).toHaveCount(0);
  expect((await notesIn(ada, A)).some((n) => n.id === moving.id)).toBe(true);
  expect(near((await body(ada, moving.id).boundingBox())!, shown, 3)).toBe(true);

  // Flow (A) into Free (B): the spot, at the size it will have there
  moving = (await wrapped(ada, A))[2];
  await lift(ada, moving.id, { x: bb.x + bb.width * 0.3, y: bb.y + bb.height * 0.45 });
  landing = card(ada, B).locator("[data-flow-carry]");
  await expect(landing).toHaveCount(1);
  await expect(card(ada, B).locator('[data-sec-mode-chip="free"]')).toHaveCSS("opacity", "1");
  expect(await H(ada, (h) => h.getState().flowCarry?.kind, null)).toBe("spot");
  shown = (await landing.boundingBox())!;
  await ada.screenshot({ path: `${SHOTS}/${"11_flow-into-free-held-night"}.png`, clip: { x: 200, y: 60, width: 1040, height: 760 } });
  await ada.mouse.up();
  await settle(ada, 1200);
  expect((await notesIn(ada, B)).some((n) => n.id === moving.id)).toBe(true);
  // the section may refit once it is let go; the card is where the landing was, at the scale the section has now
  const fitB = (await flow(ada, B)).fit;
  const landed = (await body(ada, moving.id).boundingBox())!;
  expect(Math.abs(landed.width / landed.height - shown.width / shown.height)).toBeLessThan(0.02);
  expect(fitB).toBeGreaterThan(0);
  await inside(ada, B);

  // Flow (A) into Grid (B): its cells
  await mode(ada, B, "grid");
  await settle(ada, 900);
  moving = (await wrapped(ada, A))[0];
  await lift(ada, moving.id, { x: bb.x + bb.width * 0.5, y: bb.y + bb.height * 0.5 });
  landing = card(ada, B).locator("[data-flow-carry]");
  await expect(landing).toHaveCount(1);
  expect(await H(ada, (h) => h.getState().flowCarry?.kind, null)).toBe("cell");
  await ada.screenshot({ path: `${SHOTS}/${"12_flow-into-grid-held-night"}.png`, clip: { x: 200, y: 60, width: 1040, height: 760 } });
  const cell = await H(ada, (h) => { const c = h.getState().flowCarry!; return { c: c.c, r: c.r }; }, null);
  await ada.mouse.up();
  await settle(ada, 1200);
  expect((await H(ada, (h, id) => (h.getState().notes[id] as unknown as { cell: { c: number; r: number } }).cell, moving.id))).toEqual(cell);
  expect(ab.width).toBeGreaterThan(0);
});

test("the landing starts as the outline of the card in the hand, not at the section's corner", async () => {
  // B is a Grid section here; the card furthest from its corner
  const boxes = await Promise.all((await notesIn(ada, B)).map(async (n) => ({ id: n.id, b: (await body(ada, n.id).boundingBox())! })));
  const far = boxes.sort((p, q) => q.b.x + q.b.y - (p.b.x + p.b.y))[0];
  const sb = (await card(ada, B).locator(".section-body").boundingBox())!;
  expect(far.b.x - sb.x + (far.b.y - sb.y)).toBeGreaterThan(150);
  // the outline's rect on the frame it is first drawn, and the held card's on the same frame
  await ada.evaluate(() => {
    const w = window as unknown as { __landed?: { at: DOMRect; held: DOMRect | null } };
    w.__landed = undefined;
    const seen = new MutationObserver((list) => {
      for (const m of list)
        for (const n of m.addedNodes) {
          const el = n instanceof HTMLElement ? (n.matches("[data-flow-carry]") ? n : n.querySelector<HTMLElement>("[data-flow-carry]")) : null;
          if (!el || w.__landed) continue;
          w.__landed = { at: el.getBoundingClientRect(), held: document.querySelector(".section-content .dragging")?.getBoundingClientRect() ?? null };
          seen.disconnect();
        }
    });
    seen.observe(document.body, { childList: true, subtree: true });
  });
  await lift(ada, far.id, { x: far.b.x + 40, y: far.b.y + 40 });
  const first = await ada.evaluate(() => {
    const l = (window as unknown as { __landed?: { at: DOMRect; held: DOMRect | null } }).__landed;
    return l ? { at: { x: l.at.x, y: l.at.y, width: l.at.width, height: l.at.height }, held: l.held && { x: l.held.x, y: l.held.y, width: l.held.width, height: l.held.height } } : null;
  });
  expect(first, "the outline was drawn as its own element").not.toBeNull();
  expect(first!.held, "a card was in the hand").not.toBeNull();
  expect(near(first!.at, first!.held!, 4), `first drawn at ${JSON.stringify(first!.at)}, the card at ${JSON.stringify(first!.held)}`).toBe(true);
  // and it ends on the cells
  const landing = card(ada, B).locator("[data-flow-carry]");
  await expect(landing).toHaveCount(1);
  const cell = await H(ada, (h) => { const c = h.getState().flowCarry!; return { c: c.c, r: c.r }; }, null);
  await ada.mouse.up();
  await settle(ada, 1000);
  expect((await H(ada, (h, id) => (h.getState().notes[id] as unknown as { cell: { c: number; r: number } }).cell, far.id))).toEqual(cell);
});

test("each mode keeps its own places: Grid, Free and back, every card where it was in each", async () => {
  const ids = (await notesIn(ada, B)).map((n) => n.id);
  const boxes = async () => Promise.all(ids.map(async (id) => (await body(ada, id).boundingBox())!));
  const same = (a: Awaited<ReturnType<typeof boxes>>, b: Awaited<ReturnType<typeof boxes>>) => a.every((x, i) => near(x, b[i], 3));
  const grid = await boxes();
  await mode(ada, B, "free");
  await settle(ada, 900);
  // a card put somewhere of its own in Free
  const sb = (await card(ada, B).locator(".section-body").boundingBox())!;
  await lift(ada, ids[0], { x: sb.x + sb.width * 0.45, y: sb.y + sb.height * 0.4 });
  await ada.mouse.up();
  await settle(ada, 1000);
  const free = await boxes();
  expect(same(free, grid)).toBe(false);
  await shot(ada, "33_free-as-left-night", card(ada, B));
  await mode(ada, B, "grid");
  await settle(ada, 900);
  expect(same(await boxes(), grid), "Grid as it was left").toBe(true);
  await shot(ada, "34_grid-as-left-night", card(ada, B));
  await mode(ada, B, "free");
  await settle(ada, 900);
  expect(same(await boxes(), free), "Free as it was left").toBe(true);
  // the other person sees the same places
  const there = await Promise.all(ids.map(async (id) => H(close, (h, id) => { const n = h.getState().notes[id]; return { x: n.x, y: n.y, float: n.float }; }, id)));
  const here = await Promise.all(ids.map(async (id) => H(ada, (h, id) => { const n = h.getState().notes[id]; return { x: n.x, y: n.y, float: n.float }; }, id)));
  expect(there).toEqual(here);
  await mode(ada, B, "grid");
  await settle(ada, 900);
});

test("by day", async () => {
  for (const page of [ada, close]) {
    await page.emulateMedia({ colorScheme: "light" });
    await page.reload();
    await waitLive(page);
    await frame(page, "all");
    await settle(page, 1200);
    await page.mouse.move(4, 450);
  }
  await mode(ada, A, "flow");
  await mode(ada, B, "free");
  await settle(ada, 1200);
  await ada.screenshot({ path: `${SHOTS}/${"13_flow-and-free-day"}.png`, clip: { x: 200, y: 60, width: 1040, height: 760 } });
  for (const m of ["grid", "flow", "free"] as const) {
    await mode(close, A, m);
    await settle(close, 500);
    await close.mouse.move(4, 450);
    await shot(close, `14_switch-${m}-2x-day`, card(close, A).locator(".sec-face-tools"), 6);
  }
  await mode(close, A, "flow");
  await settle(close, 1200);
  const cb = (await card(close, A).locator(".section-body").boundingBox())!;
  await close.mouse.move(cb.x + 80, cb.y + 80);
  await settle(close, 400);
  await shot(close, "15_flow-more-below-2x-day", card(close, A).locator("[data-flow-more]"), 10);
  await close.screenshot({ path: `${SHOTS}/15_flow-bar-2x-day.png`, clip: { x: cb.x + cb.width - 420, y: cb.y, width: 420, height: Math.min(360, cb.height) } });
  const notes = await wrapped(ada, A);
  const first = (await body(ada, notes[0].id).boundingBox())!;
  await lift(ada, notes[2].id, { x: first.x + 6, y: first.y + 6 });
  await shot(ada, "16_flow-carry-lands-here-day", card(ada, A));
  await ada.mouse.up();
});
