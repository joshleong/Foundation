/**
 * Cards in the hand (2026-12-27, Josh: "being able to stack notes, make sure the selection doesn't highlight the note
 * body with blue, but gives a faint color around the object", "CAD objects and most objects should be copyable with
 * keyboard shortcuts"): notes pile and come off a pile, words wear no blue, and a card is copied by the
 * keys whatever was highlighted or pressed before.
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { bracketStep } from "./stepFile";
import { CLIENT, frame, person, settle, waitLive } from "./helpers";
import type { AppState, setSectionMode } from "../src/state/store";

type Hook = { getState(): AppState; setState(s: Partial<AppState>): void; setSectionMode: typeof setSectionMode };
type Win = { __foundation: Hook };
const SHOTS = "../../docs/evidence/2026-12-27_physical-polish";
let page: Page;
let context: BrowserContext;
let section = "";

test.beforeEach(async ({ browser }, info) => {
  const night = /night/.test(info.title);
  ({ page, context } = await person(browser, "Hand Test", "hand@normal.dev", "company", { colorScheme: night ? "dark" : "light", deviceScaleFactor: 2 }));
  const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Hand ${Date.now()}` } });
  await page.goto(`${CLIENT}/?board=${(await made.json()).id}`);
  await waitLive(page);
  section = await page.evaluate((mode) => {
    const g = (window as unknown as Win).__foundation;
    const id = Object.values(g.getState().sections)[0].id;
    g.setSectionMode(id, mode as "free");
    const n = (nid: string, x: number, name: string, text: string) => ({ id: nid, name, text, sectionId: id, x, y: 60, w: 300, h: 220, float: true, bornAt: Date.now() });
    g.setState({ notes: { n1: n("n1", 40, "Rim drive", "The rim drive needs a second look before Friday."), n2: n("n2", 420, "Bearings", "Ask the shop about the bearing fit."), n3: n("n3", 800, "Quote", "The quote is in.") }, activeSectionId: id });
    return id;
  }, /in cells/.test(info.title) ? "grid" : "free");
  await frame(page, "section", section);
});
test.afterEach(async () => context?.close());

const picked = () => page.evaluate(() => getSelection()?.toString() ?? "");
const notes = () => page.evaluate(() => (window as unknown as Win).__foundation.getState().notes);
const slot = (id: string) => page.locator(`[data-obj-id="${id}"]`);
const shown = async () => (await page.locator("[data-obj-id] .note-card").evaluateAll((els) => els.map((e) => e.closest<HTMLElement>("[data-obj-id]")!.dataset.objId!))).sort();
const words = async (id: string) => (await slot(id).locator(".note-inner").boundingBox())!;
async function carry(from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 14 });
}
/** note `a` carried by its bar onto the middle of note `b` */
async function stack(a: string, b: string) {
  const [f, t] = [(await slot(a).locator(".frame-header .grip").boundingBox())!, await words(b)];
  await carry({ x: f.x + f.width / 2, y: f.y + f.height / 2 }, { x: t.x + t.width / 2, y: t.y + t.height / 2 });
  await expect(slot(b).locator(".frame-anchor")).toHaveClass(/is-stack-target/);
  await page.mouse.up();
  await settle(page, 500);
}

test("writing in a note draws no box round its words; words picked out wear the quiet tint", async () => {
  const words_ = slot("n1").locator(".rich-text");
  const r = (await words_.locator("p").first().boundingBox())!;
  await page.mouse.dblclick(r.x + 60, r.y + 8);
  await expect(words_).toBeFocused();
  // the card's light is what says it is picked
  expect(await words_.evaluate((e) => getComputedStyle(e).outlineColor)).toBe("rgba(0, 0, 0, 0)");
  await expect.poll(() => slot("n1").locator(".frame-card").evaluate((e) => getComputedStyle(e).boxShadow)).toMatch(/44px/);
  await page.keyboard.press("Home");
  await page.keyboard.type("So: ");
  await expect.poll(async () => (await notes()).n1!.text).toMatch(/^So: The rim drive/);
  await page.mouse.move(r.x + 24, r.y + 8);
  await page.mouse.down();
  await page.mouse.move(r.x + 190, r.y + 8, { steps: 6 });
  await page.mouse.up();
  expect((await picked()).length).toBeGreaterThan(4);
  const tint = await words_.evaluate((e) => getComputedStyle(e, "::selection").backgroundColor);
  expect(tint, "see-through, not the engine's solid blue").toMatch(/\/ 0\.2\)|, 0\.2\)/);
  await page.screenshot({ path: `${SHOTS}/words-picked.png` });
});

test("Ctrl+A on the grid paints nothing, and a card copies whatever was highlighted before", async () => {
  await slot("n1").locator(".frame-header .grip").click();
  await page.keyboard.press("Control+a");
  expect(await picked()).toBe("");
  // words picked in one note, then another card: the keys are that card's
  // (2026-12-28) the first double-click writes in it, the next one picks a word
  await slot("n2").locator(".rich-text").dblclick();
  await slot("n2").locator(".rich-text").dblclick();
  expect(await picked()).not.toBe("");
  await slot("n3").locator(".frame-header .grip").click();
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  await expect.poll(async () => Object.values(await notes()).filter((n) => /quote/.test(n.text)).length).toBe(2);
  await page.keyboard.press("Control+d");
  await expect.poll(async () => Object.values(await notes()).filter((n) => /quote/.test(n.text)).length).toBe(3);
});

test("a CAD card copies and doubles by the keys from its bar, its part, its gizmo and its tools", async () => {
  await page.locator('input[type="file"]').first().setInputFiles({ name: "bracket.step", mimeType: "model/step", buffer: Buffer.from(bracketStep()) });
  const ids = () => page.evaluate(() => Object.keys((window as unknown as Win).__foundation.getState().panels));
  await expect.poll(async () => (await ids()).length, { timeout: 20_000 }).toBe(1);
  const id = (await ids())[0]!;
  await expect(slot(id).locator(".cad-stage")).toBeVisible();
  await frame(page, "object", id);
  await slot(id).locator(".cad-stage").click();
  await expect(slot(id).locator(".cad-gizmo")).toBeVisible();
  for (const part of [".frame-title", ".cad-stage", ".cad-gizmo [tabindex]", "[data-card-tools]"]) {
    const was = (await ids()).length;
    await page.evaluate((i) => (window as unknown as Win).__foundation.setState({ activeObjectId: i, focusLevel: "object" }), id);
    await frame(page, "object", id);
    await slot(id).locator(part).first().click();
    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    await expect.poll(async () => (await ids()).length, `pasted after a press on ${part}`).toBe(was + 1);
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await ids()).length).toBe(was);
  }
  await page.evaluate((i) => (window as unknown as Win).__foundation.setState({ activeObjectId: i, focusLevel: "object" }), id);
  await page.keyboard.press("Control+d");
  await expect.poll(async () => (await ids()).length).toBe(2);
});

test("notes pile, turn, copy as a pile, come off, spread out, and undo", async () => {
  await stack("n1", "n2");
  expect(await shown()).toEqual(["n1", "n3"]);
  await stack("n3", "n1");
  expect(await shown()).toEqual(["n3"]);
  await expect(slot("n3").locator(".note-pile > i")).toHaveCount(2);
  // The title holds the whole pile. Its top pull belongs to just one sheet.
  await slot("n3").locator(".frame-header .frame-title").click();
  await page.mouse.move(20, 200);
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/pile-day.png` });
  // it turns: the next comes up and the pile stays where it is
  const place = (await notes()).n3!;
  await page.keyboard.press("ArrowRight");
  expect(await shown()).toEqual(["n1"]);
  expect([(await notes()).n1!.x, (await notes()).n1!.y]).toEqual([place.x, place.y]);
  await page.locator("[data-pile-count]").click();
  expect(await shown()).toEqual(["n2"]);
  // copied whole
  await slot("n2").locator(".frame-header .frame-title").click();
  await page.keyboard.press("Control+d");
  await expect.poll(async () => Object.keys(await notes()).length).toBe(6);
  await expect.poll(async () => (await shown()).length).toBe(2);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => Object.keys(await notes()).length).toBe(3);
  // the top one comes off from More, and the next stands under it; put back, the pile is spread out
  const more = (name: RegExp) => page.locator(".context-menu").getByRole("button", { name });
  await slot("n2").locator(".frame-header .frame-title").click();
  await page.locator("[data-card-more]").click();
  await more(/Take this note off/).click();
  await expect.poll(async () => (await shown()).length).toBe(2);
  expect(await shown()).toContain("n2");
  const top = (await shown()).find((id) => id !== "n2")!;
  await page.evaluate((i) => (window as unknown as Win).__foundation.setState({ activeObjectId: i, focusLevel: "object" }), top);
  await page.locator("[data-card-more]").click();
  await page.locator(".context-menu").getByRole("button", { name: /Spread the pile/ }).click();
  expect(await shown()).toEqual(["n1", "n2", "n3"]);
});

test("in cells a note on another's middle piles, and at its edge it goes beside", async () => {
  await stack("n1", "n2");
  expect(await shown()).toEqual(["n1", "n3"]);
  const [f, t] = [(await slot("n3").locator(".frame-header .grip").boundingBox())!, await words("n1")];
  await carry({ x: f.x + f.width / 2, y: f.y + f.height / 2 }, { x: t.x + 8, y: t.y + 60 });
  await page.mouse.up();
  await settle(page, 500);
  expect(await shown()).toEqual(["n1", "n3"]);
});

test("a picked card's light, at night", async () => {
  await stack("n1", "n2");
  await slot("n1").locator(".frame-header .frame-title").click();
  await page.mouse.move(20, 200);
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/pile-night.png` });
});
