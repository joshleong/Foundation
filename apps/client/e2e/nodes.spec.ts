/**
 * Logic nodes in a real browser (2026-12-05, Josh: "connecting a note to a filter, or a harness that looks for
 * changes in that note, and then propagates it to a table"):
 *
 *  1. a split and a filter from the section's menu (its Logic column), the filter's clause typed in place, laid
 *     left to right in flow order
 *  2. note → split → filter → table wired by dragging ports: backwards out of the split's open input onto the
 *     note, out of the split's output onto the filter's input, out of the filter's output onto the table
 *  3. typing in the note: only the urgent line reaches the table; the note's wire moves while it changes, then rests
 *  4. paused, nothing arrives; resumed, it does
 *  5. #/design: all ten ops at 260 and 400 px, ok, held and error, day and night
 *
 * A video of the wiring and the flow is kept with the shots.
 */

import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync, rmSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-05_logic-nodes";
const VIDEO = `${SHOTS}/video`;

type Panel = { id: string; panel: string; name: string; sectionId: string; logic?: { op: string; paused?: boolean } };
type Link = { id: string; from: { panel: string; port: string }; to: { panel: string; port: string } };
type Store = { getState(): { panels: Record<string, Panel>; links: Record<string, Link>; sections: Record<string, { id: string; name: string }>; notes: Record<string, { id: string; name: string }> }; setState(p: object): void };

let ada: Page;
let ctx: BrowserContext;
let board = "";
let NOTE = "";
let TABLE = "";
let SEC = "";

const tool = async <T = unknown>(name: string, data: object): Promise<T> => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { request_id: `${name}-${Math.random()}`, ...data } });
  if (!r.ok()) throw new Error(`${name}: ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { result: T }).result;
};
const st = (p: Page) => p.evaluate(() => {
  const s = (window as unknown as { __foundation: Store }).__foundation.getState();
  return { panels: Object.values(s.panels), links: Object.values(s.links), sections: Object.values(s.sections) };
});
const snap = (p: Page, id: string) => p.evaluate((i) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "section", id: i, nonce: Math.random() } }), id);
const nodeOf = async (op: string) => (await st(ada)).panels.find((p) => p.panel === "node" && p.logic?.op === op);
const card = (id: string) => ada.locator(`.obj-slot[data-obj-id="${id}"]`);
const sheetText = (id: string) => card(id).locator(".sheet").innerText();
const centre = async (sel: ReturnType<Page["locator"]>) => {
  const b = (await sel.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
/** a person's drag, in small steps, as a hand moves */
async function drag(from: { x: number; y: number }, to: { x: number; y: number }) {
  await ada.mouse.move(from.x, from.y, { steps: 4 });
  await ada.mouse.down();
  for (let i = 1; i <= 16; i++) await ada.mouse.move(from.x + ((to.x - from.x) * i) / 16, from.y + ((to.y - from.y) * i) / 16, { steps: 2 });
  await settle(ada, 150);
  await ada.mouse.up();
  await settle(ada, 300);
}
/** a spot in the section with nothing on it, toward its right edge */
const bareSpot = (id: string, fromRight = 24) =>
  ada.evaluate(
    ([sid, off]) => {
      const el = document.querySelector(`.section-card[data-section-id="${CSS.escape(sid)}"]`);
      const r = el?.getBoundingClientRect();
      if (!r) return null;
      for (let y = r.top + 120; y < r.bottom - 24; y += 12)
        for (let x = r.right - off; x > r.left + 24; x -= 12) {
          const hit = document.elementFromPoint(x, y);
          if (hit && hit.closest(`.section-card[data-section-id="${CSS.escape(sid)}"]`) && !hit.closest("[data-panel-id], [data-obj-id], .section-header, button")) return { x, y };
        }
      return null;
    },
    [id, fromRight] as const,
  );

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  mkdirSync(VIDEO, { recursive: true });
  const a = await person(browser, "Ada Test", "ada@normal.dev", "company", { recordVideo: { dir: VIDEO, size: { width: 800, height: 500 } }, viewport: { width: 1280, height: 800 } });
  ada = a.page;
  ctx = a.context;
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Logic ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  await tool("add_section", { name: "Logic" });
  NOTE = (await tool<{ id: string }>("add_note", { section: "Logic", title: "Shift notes", markdown: "Line 2 running normally." })).id;
  TABLE = (await tool<{ id: string }>("add_table", { section: "Logic", name: "Urgent", columns: ["", "", ""], rows: [] })).id;
  await ada.goto(`/?board=${board}`);
  await waitLive(ada);
  SEC = (await st(ada)).sections.find((s) => s.name === "Logic")!.id;
  await snap(ada, SEC);
  await settle(ada, 1500);
});

test.afterAll(async () => {
  await ctx.close();
});

/** the video is of the wiring and the flow: it ends there, and the rest is looked at in a window not recorded */
async function endVideo(browser: Browser) {
  const video = ada.video();
  await ctx.close();
  if (video) await video.saveAs(`${SHOTS}/logic-nodes-wiring-and-flow.webm`);
  rmSync(VIDEO, { recursive: true, force: true });
  const a = await person(browser, "Ada Test", "ada@normal.dev", board, { viewport: { width: 1280, height: 800 } });
  ada = a.page;
  ctx = a.context;
}

/** the caret to the end of the text: ⌘↓ on a Mac, Ctrl+End elsewhere */
const DOC_END = process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End";

test("1 · a split and a filter from the section's Logic column; the filter's clause typed in place", async () => {
  for (const [label, x] of [
    ["Split", 300],
    ["Filter", 60],
  ] as const) {
    // adding a card frames it: the whole section first
    await snap(ada, SEC);
    await settle(ada, 1200);
    await expect.poll(() => bareSpot(SEC, x), { message: "a bare spot in the section" }).not.toBeNull();
    const at = await bareSpot(SEC, x);
    await ada.mouse.click(at!.x, at!.y, { button: "right" });
    // the menu is paged (2026-12-09/10, menuLayout.ts: one panel at a time, eight rows to a page): Logic on the wires
    // is a panel of its own over two pages, ten nodes between them
    const menu = ada.locator(".context-menu");
    const pages = menu.locator(".menu-pages");
    await expect(pages).toBeVisible();
    const col = menu.locator('[data-menu-col="logic"]');
    const turn = async (i: number) => {
      await menu.locator(`[data-menu-dot="${i}"]`).click();
      await expect(pages).toHaveAttribute("data-menu-page", String(i));
    };
    let nodes = 0;
    let on = -1;
    for (let i = 0; i < Number(await pages.getAttribute("data-menu-pages")); i++) {
      await turn(i);
      if (!(await col.count())) continue;
      if (!nodes && label === "Split") await ada.screenshot({ path: `${SHOTS}/01_menu-logic-column-night.jpg`, type: "jpeg", quality: 80 });
      nodes += await col.locator("button.menu-item").count();
      if (await col.locator("button.menu-item", { hasText: label }).count()) on = i;
    }
    expect(nodes).toBe(10);
    expect(on, `${label} is on a Logic page`).toBeGreaterThanOrEqual(0);
    await turn(on);
    await col.locator("button.menu-item", { hasText: label }).click();
    await expect.poll(async () => Boolean(await nodeOf(label.toLowerCase()))).toBe(true);
    await settle(ada, 500);
  }
  const filter = (await nodeOf("filter"))!;
  const where = card(filter.id).locator('[data-node-param="where"]');
  await where.click();
  await where.fill("line ~ urgent");
  await where.press("Enter");
  await expect.poll(async () => ((await nodeOf("filter")) as unknown as { logic: { params: { where: string } } }).logic.params.where).toBe("line ~ urgent");
  // laid left to right in the order it flows: the note, the split, the filter, the table
  const split = (await nodeOf("split"))!;
  await ada.evaluate(
    ([note, s, f, t]) => {
      const store = (window as unknown as { __foundation: { getState(): Record<string, Record<string, { w?: number }>>; setState(p: object): void } }).__foundation;
      const now = store.getState();
      const at = (o: object, x: number) => ({ ...o, float: true, x, y: 40 });
      const nx = (now.notes[note].w ?? 420) + 80;
      store.setState({
        notes: { ...now.notes, [note]: at(now.notes[note], 0) },
        panels: { ...now.panels, [s]: at(now.panels[s], nx), [f]: at(now.panels[f], nx + 300) },
        tables: { ...now.tables, [t]: at(now.tables[t], nx + 600) },
      });
    },
    [NOTE, split.id, filter.id, TABLE] as const,
  );
  await snap(ada, SEC);
  await settle(ada, 1200);
});

test("2 · note → split → filter → table, wired by dragging ports", async () => {
  const split = (await nodeOf("split"))!;
  const filter = (await nodeOf("filter"))!;
  // backwards out of the split's open input, let go over the note: the note's words feed it
  await drag(await centre(ada.locator(`.port.port-in[data-panel="${split.id}"]`).first()), await centre(card(NOTE).locator(".note-rendered")));
  await expect.poll(async () => (await st(ada)).links.some((l) => l.from.panel === NOTE && l.to.panel === split.id)).toBe(true);
  // the split's output onto the filter's input
  await drag(await centre(ada.locator(`.port.port-out[data-panel="${split.id}"]`).first()), await centre(ada.locator(`.port.port-in[data-panel="${filter.id}"]`).first()));
  await expect.poll(async () => (await st(ada)).links.some((l) => l.from.panel === split.id && l.to.panel === filter.id)).toBe(true);
  // the filter's output onto the table
  await drag(await centre(ada.locator(`.port.port-out[data-panel="${filter.id}"]`).first()), await centre(card(TABLE).locator(".sheet")));
  await expect.poll(async () => (await st(ada)).links.some((l) => l.from.panel === filter.id && l.to.panel === TABLE)).toBe(true);
  // the note's words arrived when it was wired: one line, and the filter lets nothing through yet
  await expect(card(split.id).locator("[data-node-why]")).toContainText("1 row from “Shift notes”");
  await expect(card(filter.id).locator("[data-node-why]")).toContainText("0 of 1 row pass `line ~ urgent`");
  // the first hop shows what's on it: the note's words (a chip, or on roll-over when the wire is short)
  const first = (await st(ada)).links.find((l) => l.from.panel === NOTE)!;
  const chip = ada.locator(`.flow-chip[data-link="${first.id}"]`);
  await expect(chip).toContainText("text · 24 characters");
  // a short wire keeps its chip off the cards at rest, and shows it while its port is pointed at
  await expect(chip.locator("span")).toBeHidden();
  // the wire lies over the port it lands on and hands the pointer to it, as a hand moving there would
  const p = await centre(ada.locator(`.port.port-in[data-panel="${split.id}"]`).first());
  await ada.mouse.move(p.x - 30, p.y, { steps: 3 });
  await ada.mouse.move(p.x, p.y, { steps: 6 });
  await expect(chip.locator("span")).toBeVisible();
  // it wasn't moved while nobody saw it (AgentLayer): shown, it stands on its own wire, at its size on screen
  const onWire = await chip.evaluate((el) => {
    const path = document.getElementById(`clip-${(el as HTMLElement).dataset.link}`)?.closest(".pipe")?.querySelector("path[data-route]");
    const c = el.getBoundingClientRect();
    const w = path?.getBoundingClientRect();
    return { off: w ? Math.max(w.left - c.left, c.left - w.right, w.top - c.top, c.top - w.bottom) : NaN, scale: new DOMMatrix(getComputedStyle(el).transform).a * new DOMMatrix(getComputedStyle(document.querySelector(".world")!).transform).a };
  });
  expect(onWire.off, "on its wire (px)").toBeLessThan(2);
  expect(onWire.scale, "drawn at its size on screen").toBeCloseTo(1, 1);
  await settle(ada, 400);
  await ada.screenshot({ path: `${SHOTS}/02_wired-note-split-filter-table-night.jpg`, type: "jpeg", quality: 80 });
});

/** the wire's group on the port layer, by its link id */
const pipeSending = (id: string) => ada.evaluate((l) => [...document.querySelectorAll(".port-layer g.pipe")].find((g) => g.querySelector("mask")?.id === `tun-${l}`)?.classList.contains("is-sending") ?? null, id);

test("3 · typing in the note: only the urgent line reaches the table; the first hop moves when the note changes and rests after", async () => {
  const split = (await nodeOf("split"))!;
  const filter = (await nodeOf("filter"))!;
  const first = (await st(ada)).links.find((l) => l.from.panel === NOTE)!;
  await settle(ada, 2800);
  expect(await pipeSending(first.id), "at rest, the note's wire is still").toBe(false);
  await card(NOTE).locator(".note-rendered").dblclick();
  await ada.keyboard.press(DOC_END);
  await ada.keyboard.press("Enter");
  await ada.keyboard.type("URGENT: chamber 3 door seal is leaking", { delay: 25 });
  expect(await pipeSending(first.id), "typing: the note's wire carries it").toBe(true);
  await ada.keyboard.press("Escape");
  await ada.mouse.click(20, 400);
  await expect.poll(() => sheetText(TABLE), { timeout: 15_000 }).toContain("URGENT: chamber 3 door seal is leaking");
  expect(await sheetText(TABLE), "the line that doesn't say urgent isn't in the table").not.toContain("Line 2 running normally");
  await expect(card(split.id).locator("[data-node-why]")).toContainText("2 rows from “Shift notes”");
  await expect(card(filter.id).locator("[data-node-why]")).toContainText("1 of 2 rows pass `line ~ urgent`");
  await settle(ada, 400);
  await ada.screenshot({ path: `${SHOTS}/03_typed-only-the-urgent-line-night.jpg`, type: "jpeg", quality: 80 });
  // at rest nothing animates: no node is lit, and the note's wire is still again
  await settle(ada, 2800);
  await expect(ada.locator(".node-card.is-lit")).toHaveCount(0);
  expect(await ada.evaluate(() => document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target instanceof Element && ((a.effect as KeyframeEffect).target as Element).closest(".node-card")).length)).toBe(0);
  expect(await pipeSending(first.id)).toBe(false);
});

test("4 · paused, nothing arrives; resumed, it does", async () => {
  const filter = (await nodeOf("filter"))!;
  await card(filter.id).locator("[data-node-pause]").click();
  await expect(card(filter.id).locator(".node-card")).toHaveAttribute("data-node-status", "paused");
  const before = await sheetText(TABLE);
  await card(NOTE).locator(".note-rendered").dblclick();
  await ada.keyboard.press(DOC_END);
  await ada.keyboard.press("Enter");
  await ada.keyboard.type("URGENT: second leak", { delay: 20 });
  await ada.keyboard.press("Escape");
  await ada.mouse.click(20, 400);
  await settle(ada, 1500);
  expect(await sheetText(TABLE)).toBe(before);
  await ada.screenshot({ path: `${SHOTS}/04_paused-nothing-arrives-night.jpg`, type: "jpeg", quality: 80 });
  await card(filter.id).locator("[data-node-pause]").click();
  await expect.poll(() => sheetText(TABLE), { timeout: 15_000 }).toContain("URGENT: second leak");
});

/** day or night as a person sets it (the side menu's orb, as council.spec.ts does), settled before a shot */
async function look(night: boolean) {
  for (let i = 0; i < 2 && (await ada.evaluate(() => document.documentElement.classList.contains("is-night"))) !== night; i++) {
    const orb = ada.locator(".side-pane .night-orb").first();
    const folded = !(await orb.isVisible());
    if (folded) await ada.locator(".pane-fold").click();
    await orb.click();
    if (folded) await ada.locator(".pane-fold").click();
    await settle(ada, 200);
  }
  await expect.poll(() => ada.evaluate(() => document.documentElement.classList.contains("is-night")), { timeout: 5000 }).toBe(night);
  await expect.poll(() => ada.evaluate(() => Number(getComputedStyle(document.documentElement).getPropertyValue("--night"))), { timeout: 5000 }).toBe(night ? 1 : 0);
  await settle(ada, 300);
}

test("5 · day: the wired nodes on the grid", async ({ browser }) => {
  await endVideo(browser);
  await snap(ada, SEC);
  await settle(ada, 1500);
  await look(false);
  await ada.screenshot({ path: `${SHOTS}/05_wired-nodes-day.jpg`, type: "jpeg", quality: 80 });
});

test("6 · #/design: all ten at 260 and 400 px, ok, held and error, day and night", async () => {
  for (const when of ["day", "night"] as const) {
    await ada.goto(`/?board=${board}`);
    await waitLive(ada);
    await look(when === "night");
    await ada.goto("/#/design");
    const demo = ada.locator("[data-design-nodes]");
    await expect(demo.locator("[data-design-node]")).toHaveCount(60);
    await expect(demo.locator('[data-design-node="filter-ok"]').first()).toContainText("2 of 14 rows pass");
    expect(await ada.evaluate(() => document.documentElement.classList.contains("is-night"))).toBe(when === "night");
    for (const [i, w] of [[0, 260], [30, 400]] as const) {
      await demo.locator("[data-design-node]").nth(i).evaluate((el) => el.scrollIntoView({ block: "start" }));
      await settle(ada, 500);
      await ada.screenshot({ path: `${SHOTS}/06_design-logic-nodes-${w}-${when}.jpg`, type: "jpeg", quality: 82 });
    }
  }
});
