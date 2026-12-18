/** A real Rune canvas hands cards to the same editors the ordinary grid uses. */
import { expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import type { Scene } from "../src/rune/scene";
import type { AppState, NoteMeta } from "../src/state/store";
import { CLIENT, settle, waitLive } from "./helpers";

test.skip(!process.env.PERF_GPU || !existsSync("public/rune/rune.json"), "Build Rune and set PERF_GPU=1 for WebGPU");
test.use({
  headless: false,
  channel: process.env.PERF_CHANNEL ?? "msedge",
  launchOptions: { args: ["--ignore-gpu-blocklist", "--enable-unsafe-webgpu", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows"] },
});

type Hooks = {
  __foundationRune: {
    scene(): Scene;
    camera: { x: number; y: number; left: number; top: number; scale: number };
    addNote(section: string, text: string): NoteMeta;
    setNight(on: boolean): void;
  };
  __foundation: {
    getState(): AppState;
    setState(state: Partial<AppState>): void;
    setSectionMode(id: string, mode: "flow" | "free"): void;
    setObjectSide(id: string, side: "right"): void;
  };
};

async function open(page: Page) {
  const request = page.context().request;
  expect((await request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada", email: "ada@normal.dev" } })).ok()).toBe(true);
  const made = await request.post(`${CLIENT}/api/boards`, { data: { name: `Rune editing ${Date.now()}` } });
  expect(made.ok()).toBe(true);
  const { id } = await made.json();
  const added = await request.post(`${CLIENT}/api/boards/${id}/tools/add_section`, { data: { name: "Drafts", request_id: "rune-drafts" } });
  expect(added.ok()).toBe(true);
  const prefs = await request.post(`${CLIENT}/api/prefs`, { data: { key: "format.bar", value: "open" } });
  expect(prefs.ok()).toBe(true);
  await page.addInitScript(() => {
    localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false }));
    localStorage.setItem("foundation-night", "0");
  });
  await page.goto(`/?board=${id}&engine=rune`);
  await waitLive(page);
  await expect(page.locator(".rune-mark.is-ready")).toBeVisible({ timeout: 30_000 });
  const note = await page.evaluate(() => {
    const rune = (window as unknown as Hooks).__foundationRune;
    const section = rune.scene().sections.find((s) => s.name === "Drafts")!;
    return rune.addNote(section.id, "Draft");
  });
  // A cold GPU can still be drawing the first frame. Wait for Rune's own card and the
  // camera's full note framing before measuring its screen coordinates.
  await expect(page.getByRole("article", { name: note.name, exact: true })).toBeAttached();
  await expect.poll(() => page.evaluate(() => (window as unknown as Hooks).__foundationRune.camera.scale)).toBeCloseTo(1.05, 3);
  return note;
}

const scene = (page: Page) => page.evaluate(() => (window as unknown as Hooks).__foundationRune.scene());

test("a press selects, a framed double-click edits in place, Escape restores the updated Rune note", async ({ page }) => {
  const { id } = await open(page);
  // In a single frame, a warm scene should only sample a colour when that token changes.
  const reads = await page.evaluate(() => {
    const { scene } = (window as unknown as Hooks).__foundationRune;
    const proto = CanvasRenderingContext2D.prototype;
    const read = proto.getImageData;
    const style = document.body.style;
    const token = "--color-bad";
    const old = style.getPropertyValue(token);
    const priority = style.getPropertyPriority(token);
    let n = 0;
    scene();
    try {
      proto.getImageData = function (...args) {
        if (this.canvas.width === 1 && this.canvas.height === 1) n++;
        return read.apply(this, args);
      };
      scene();
      scene();
      const same = n;
      style.setProperty(token, "rgb(17 34 51)");
      const bad = scene().tokens.bad;
      return { same, changed: n - same, rgb: bad.slice(0, 3).map((v) => Math.round(255 * v)) };
    } finally {
      proto.getImageData = read;
      if (old) style.setProperty(token, old, priority);
      else style.removeProperty(token);
      scene();
    }
  });
  expect(reads).toEqual({ same: 0, changed: 1, rgb: [17, 34, 51] });

  const box = await page.evaluate((id) => {
    const rune = (window as unknown as Hooks).__foundationRune;
    const card = rune.scene().cards.find((c) => c.id === id)!;
    const c = rune.camera;
    return { x: c.left + c.x + card.x * c.scale, y: c.top + c.y + card.y * c.scale, width: card.w * card.s * c.scale, height: card.h * card.s * c.scale };
  }, id);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const slot = page.locator(`.obj-slot[data-obj-id="${id}"]`);
  const words = slot.locator("[data-rich-note]");
  await page.mouse.click(x, y);
  await expect.poll(async () => (await scene(page)).cards.find((c) => c.id === id)?.active).toBe(true);
  await expect(slot).toHaveCount(0);
  await page.mouse.dblclick(x, y);
  await expect(words).toBeFocused();
  await expect(slot.locator(".rich-bar")).toBeVisible();
  expect((await scene(page)).cards.some((c) => c.id === id)).toBe(false);
  const editor = (await slot.locator(".note-card").boundingBox())!;
  for (const k of ["x", "y", "width", "height"] as const) expect(Math.abs(editor[k] - box[k]), k).toBeLessThan(3);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowRight" : "Control+End");
  await page.keyboard.type(" two");
  const text = () => page.evaluate((id) => (window as unknown as Hooks).__foundation.getState().notes[id].text, id);
  await expect.poll(text).toBe("Draft two");
  if (process.env.RUNE_OUT) await page.screenshot({ path: `../../docs/evidence/${process.env.RUNE_OUT}/rune-editor-day.png` });

  // The menu is a portal outside the card. Picking it must keep the note mounted.
  await words.hover();
  await slot.locator("[data-card-more]").click();
  await page.locator(".context-menu").getByText("Write it as markdown").click();
  await expect(slot.locator(".note-cm .cm-content")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(slot).toHaveCount(0);
  await expect.poll(async () => (await scene(page)).cards.find((c) => c.id === id)?.text).toBe("Draft two");

  // Losing selection without a click elsewhere must also give the card back.
  await page.mouse.dblclick(x, y);
  await expect(words).toBeFocused();
  await page.evaluate(() => (window as unknown as Hooks).__foundation.setState({ focusLevel: "section", activeObjectId: null }));
  await expect(slot).toHaveCount(0);
  await page.mouse.click(x, y);
  await expect.poll(async () => (await scene(page)).cards.find((c) => c.id === id)?.active).toBe(true);
});

test("Text and a Flow section with a side dock keep their ordinary controls", async ({ page }) => {
  const { id, sectionId } = await open(page);
  await page.evaluate((id) => {
    const { __foundation: store, __foundationRune: rune } = window as unknown as Hooks;
    const { notes } = store.getState();
    store.setState({ notes: { ...notes, [id]: { ...notes[id], line: true } } });
    rune.setNight(true);
  }, id);
  const slot = page.locator(`.obj-slot[data-obj-id="${id}"]`);
  await expect(slot.locator(".text-card")).toBeVisible();
  await expect(slot.locator("[data-rich-note]")).toHaveCount(0);
  await slot.locator(".text-words").dblclick();
  await slot.locator(".text-field").fill("Plan");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(slot.locator(".text-words")).toHaveText("Plan");
  await slot.locator(".text-words").click({ button: "right" });
  await expect(page.locator(".context-menu")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.evaluate(({ id, sectionId }) => {
    const store = (window as unknown as Hooks).__foundation;
    store.setSectionMode(sectionId, "flow");
    store.setObjectSide(id, "right");
  }, { id, sectionId });
  const section = page.locator(`.section-card[data-section-id="${sectionId}"]`);
  await expect(section).toHaveAttribute("data-sec-mode", "flow");
  await expect(section.locator(".flow-scroller")).toHaveCount(1);
  await expect(slot).toHaveAttribute("data-side", "right");
  const sc = await scene(page);
  expect(sc.sections.some((s) => s.id === sectionId)).toBe(false);
  expect(sc.cards.some((c) => c.id === id)).toBe(false);
  await page.keyboard.press("0");
  await settle(page, 1200);
  if (process.env.RUNE_OUT) await page.screenshot({ path: `../../docs/evidence/${process.env.RUNE_OUT}/rune-flow-night.png` });
  await page.evaluate((id) => (window as unknown as Hooks).__foundation.setSectionMode(id, "free"), sectionId);
  await expect(section).toHaveAttribute("data-sec-mode", "free");
  await expect(slot).toHaveAttribute("data-free", "");
});
