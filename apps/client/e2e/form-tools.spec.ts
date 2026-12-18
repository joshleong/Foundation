/**
 * Vision's tools as cards in a real browser (2026-12-05, Josh: "being able to call on them in primitive nodes of
 * themselves, like woodform to build cabinets and produce CAM for the CNC, the Shapeform in outlining a surfboard").
 *
 * Two ways, one per server (the runner is the server's):
 *  - the stand-in runner (the default, CI-safe; apps/server/test/formtool-standin.mjs): a tool from the section menu's
 *    Vision tools column, a value typed, Run, its cut list wired into a table by dragging, its G-code opened as text,
 *    a changed value saying the results are for other values, its model shown on a CAD card;
 *  - Vision's own runner (E2E_VISION=1 with FOUNDATION_SIBLINGS naming the folder Vision is in): WoodForm from the menu,
 *    its width changed, Run, its cut list wired into a table, a .nc opened as text; ShapeForm run and its board on a
 *    CAD card in 3D. Skipped when the server lists no Vision.
 *  Then day and night shots of the grid and of #/design's Vision tools, and a video of the real flow (or the stand-in's).
 */

import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync, rmSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-05_form-tools-as-nodes";
const VIDEO = `${SHOTS}/video`;

type Panel = { id: string; panel: string; name: string; sectionId: string; fileId?: string; tool?: { id: string; params: Record<string, unknown> } };
type Link = { id: string; from: { panel: string; port: string }; to: { panel: string; port: string } };
type Store = { getState(): { panels: Record<string, Panel>; links: Record<string, Link>; sections: Record<string, { id: string; name: string }> }; setState(p: object): void };
type Catalog = { tools: Array<{ id: string; name: string; outputs: Array<{ port: string }> }>; reason?: string };

let ada: Page;
let ctx: BrowserContext;
let board = "";
let SEC = "";
let real = false;

const tool = async <T = unknown>(name: string, data: object): Promise<T> => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { request_id: `${name}-${Math.random()}`, ...data } });
  if (!r.ok()) throw new Error(`${name}: ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { result: T }).result;
};
const st = (p: Page) =>
  p.evaluate(() => {
    const s = (window as unknown as { __foundation: Store }).__foundation.getState();
    return { panels: Object.values(s.panels), links: Object.values(s.links), sections: Object.values(s.sections) };
  });
const snap = (p: Page, kind: "section" | "object", id: string) => p.evaluate(([k, i]) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: k, id: i, nonce: Math.random() } }), [kind, id] as const);
const card = (id: string) => ada.locator(`.obj-slot[data-obj-id="${id}"]`);
const toolCard = async (toolId: string) => (await st(ada)).panels.filter((p) => p.panel === "tool" && p.tool?.id === toolId).pop();
const centre = async (sel: ReturnType<Page["locator"]>) => {
  const b = (await sel.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
async function drag(from: { x: number; y: number }, to: { x: number; y: number }) {
  await ada.mouse.move(from.x, from.y, { steps: 4 });
  await ada.mouse.down();
  for (let i = 1; i <= 16; i++) await ada.mouse.move(from.x + ((to.x - from.x) * i) / 16, from.y + ((to.y - from.y) * i) / 16, { steps: 2 });
  await settle(ada, 150);
  await ada.mouse.up();
  await settle(ada, 300);
}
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

/**
 * A section's right-click menu is paged (2026-12-09/10, components/menuLayout.ts menuPages): its top rows, then one
 * panel at a time (add, live, machines, make, logic, tools) under an index of dots. Turns to a panel's first page
 * and gives it back. (Local to this spec: e2e/helpers.ts could hold it.)
 */
async function menuPanel(page: Page, col: "add" | "live" | "machines" | "make" | "logic" | "tools") {
  const menu = page.locator(".context-menu");
  const pages = menu.locator(".menu-pages");
  await expect(pages).toBeVisible();
  const panel = menu.locator(`[data-menu-col="${col}"]`);
  const n = Number(await pages.getAttribute("data-menu-pages"));
  for (let i = 0; i < n && !(await panel.count()); i++) {
    await menu.locator(`[data-menu-dot="${i}"]`).click();
    await expect(pages).toHaveAttribute("data-menu-page", String(i));
  }
  await expect(panel).toBeVisible();
  return panel;
}

/** a tool from the section's Vision tools column, as a person adds it */
async function addFromMenu(label: string, toolId: string, fromRight = 60): Promise<Panel> {
  await snap(ada, "section", SEC);
  await settle(ada, 1200);
  await expect.poll(() => bareSpot(SEC, fromRight), { message: "a bare spot in the section" }).not.toBeNull();
  const at = await bareSpot(SEC, fromRight);
  const col = ada.locator('.context-menu [data-menu-col="tools"]');
  // the first menu on a fresh page may still be reading the catalogue: it says so, and the next one has it
  for (let i = 0; i < 20; i++) {
    await ada.mouse.click(at!.x, at!.y, { button: "right" });
    // (Vision's tools are the menu's last panel, one drawn at a time since 2026-12-09/10: turn to it)
    await menuPanel(ada, "tools");
    if (!(await col.innerText()).includes("Reading Vision's tools")) break;
    await ada.keyboard.press("Escape");
    await settle(ada, 1000);
  }
  // a long panel runs over several pages (four tools to a page): on to the one with this tool
  const next = ada.locator(".context-menu").getByRole("button", { name: "The next page" });
  while (!(await col.locator("button.menu-item", { hasText: label }).count()) && (await next.isEnabled())) await next.click();
  await col.locator("button.menu-item", { hasText: label }).click();
  await expect.poll(async () => Boolean(await toolCard(toolId))).toBe(true);
  await settle(ada, 600);
  return (await toolCard(toolId))!;
}

/** a value typed into the card, as a person types it */
async function setValue(id: string, name: string, value: string) {
  const input = card(id).locator(`[data-tool-param="${name}"]`);
  await input.click();
  await input.fill(value);
  await input.press("Enter");
  await expect.poll(async () => String((await st(ada)).panels.find((p) => p.id === id)?.tool?.params[name])).toBe(value);
}

/** wire one of the tool's out ports onto a table by dragging */
async function wireToTable(id: string, port: string, table: string) {
  await drag(await centre(ada.locator(`.port.port-out[data-panel="${id}"][data-port-id="${port}"]`)), await centre(card(table).locator(".sheet")));
  await expect.poll(async () => (await st(ada)).links.some((l) => l.from.panel === id && l.from.port === port && l.to.panel === table)).toBe(true);
}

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
  await settle(ada, 300);
}

const shot = (name: string) => ada.screenshot({ path: `${SHOTS}/${name}.jpg`, type: "jpeg", quality: 78 });

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  mkdirSync(VIDEO, { recursive: true });
  const a = await person(browser, "Ada Test", "ada@normal.dev", "company", { recordVideo: { dir: VIDEO, size: { width: 1280, height: 800 } }, viewport: { width: 1280, height: 800 } });
  ada = a.page;
  ctx = a.context;
  const cat = (await (await ctx.request.get(`${CLIENT}/api/tools/catalog`)).json()) as Catalog;
  real = cat.tools.some((t) => t.id === "woodform.organiser" && t.outputs.some((o) => o.port === "sheets"));
  console.log(real ? "form tools: Vision's own runner" : `form tools: the stand-in runner (${cat.tools.map((t) => t.id).join(", ") || cat.reason})`);
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Workshop ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  await tool("add_section", { name: "Workshop" });
  await ada.goto(`/?board=${board}`);
  await waitLive(ada);
  SEC = (await st(ada)).sections.find((s) => s.name === "Workshop")!.id;
  await snap(ada, "section", SEC);
  await settle(ada, 1500);
});

test.afterAll(async () => {
  await ctx.close();
});

async function endVideo(browser: Browser, name: string) {
  const video = ada.video();
  await ctx.close();
  if (video) await video.saveAs(`${SHOTS}/${name}.webm`);
  rmSync(VIDEO, { recursive: true, force: true });
  const a = await person(browser, "Ada Test", "ada@normal.dev", board, { viewport: { width: 1440, height: 900 } });
  ada = a.page;
  ctx = a.context;
}

test("stand-in · from the menu, a value, Run, the cut list wired into a table, the G-code as text, stale, a CAD card", async () => {
  test.skip(real, "this server runs Vision's own runner");
  const box = await addFromMenu("Stand-in box", "standin.box");
  const cuts = (await tool<{ id: string }>("add_table", { section: "Workshop", name: "Cut list", columns: ["", "", ""], rows: [] })).id;
  await snap(ada, "object", box.id);
  await settle(ada, 1000);
  await expect(card(box.id).locator("[data-tool-pill]")).toHaveText("Not run yet");
  await setValue(box.id, "width", "520");
  await card(box.id).locator("[data-tool-run]").click();
  await expect(card(box.id).locator("[data-tool-summary]")).toContainText("520 mm wide", { timeout: 30_000 });
  await expect(card(box.id).locator("[data-tool-pill]")).toHaveText("Ran");
  await shot("10_standin-ran-night");
  await snap(ada, "section", SEC);
  await settle(ada, 1200);
  await wireToTable(box.id, "cutList", cuts);
  await expect.poll(() => card(cuts).locator(".sheet").innerText(), { timeout: 15_000 }).toContain("Base");
  // its G-code, opened as text in the card
  await snap(ada, "object", box.id);
  await settle(ada, 900);
  await card(box.id).locator('[data-tool-file="gcode/box-sheet1.nc"]').click();
  await expect(card(box.id).locator("[data-tool-peek-text]")).toContainText("G1 X520 Y0 F1200");
  await card(box.id).locator("[data-tool-peek-back]").click();
  // another value: the results say they're for other values, and keep theirs until the next run
  await setValue(box.id, "width", "610");
  await expect(card(box.id).locator("[data-tool-stale]")).toBeVisible();
  await expect(card(box.id).locator("[data-tool-summary]")).toContainText("520 mm wide");
  await shot("11_standin-stale-night");
  // its model on a CAD card wired to its port
  await card(box.id).locator("[data-tool-show3d]").click();
  await expect.poll(async () => (await st(ada)).links.some((l) => l.from.panel === box.id && l.from.port === "board" && l.to.port === "model")).toBe(true);
  // the new CAD card took the view: back to the tool
  await settle(ada, 900);
  await snap(ada, "object", box.id);
  await settle(ada, 900);
  await card(box.id).locator("[data-tool-run]").click();
  await expect(card(box.id).locator("[data-tool-summary]")).toContainText("610 mm wide", { timeout: 30_000 });
  await expect(card(box.id).locator("[data-tool-stale]")).toHaveCount(0);
  const cad = (await st(ada)).panels.find((p) => p.panel === "file" && (p.name ?? "").includes("3D"))!;
  const model = await ada.evaluate((id) => ((window as unknown as { __foundation: Store }).__foundation.getState().panels[id] as unknown as { outputs?: Record<string, { fileId?: string }> }).outputs?.board?.fileId, box.id);
  await expect.poll(async () => (await st(ada)).panels.find((p) => p.id === cad.id)?.fileId).toBe(model);
  // at rest nothing animates on the card
  await settle(ada, 1200);
  expect(await ada.evaluate(() => document.getAnimations().filter((a) => (a.effect as KeyframeEffect | null)?.target instanceof Element && ((a.effect as KeyframeEffect).target as Element).closest(".ftool-card")).length)).toBe(0);
});

test("Vision · WoodForm from the menu, its width changed, Run, its cut list wired into a table, a .nc as text", async () => {
  test.skip(!real, "Vision isn't on this server's computer (run with E2E_VISION=1 and FOUNDATION_SIBLINGS)");
  test.setTimeout(240_000);
  const wood = await addFromMenu("WoodForm organiser", "woodform.organiser");
  const cuts = (await tool<{ id: string }>("add_table", { section: "Workshop", name: "Cut list · from WoodForm", columns: ["", "", ""], rows: [] })).id;
  await snap(ada, "object", wood.id);
  await settle(ada, 1000);
  await shot("01_woodform-from-the-menu-night");
  await setValue(wood.id, "width", "760");
  await card(wood.id).locator("[data-tool-run]").click();
  await expect(card(wood.id).locator("[data-tool-summary]")).toContainText("760 ×", { timeout: 90_000 });
  await settle(ada, 600);
  await shot("02_woodform-ran-night");
  await snap(ada, "section", SEC);
  await settle(ada, 1200);
  await wireToTable(wood.id, "cutList", cuts);
  await expect.poll(() => card(cuts).locator(".sheet").innerText(), { timeout: 15_000 }).toContain("Part");
  await settle(ada, 800);
  await shot("03_cut-list-wired-into-a-table-night");
  // a draft G-code program, opened as text
  await snap(ada, "object", wood.id);
  await settle(ada, 900);
  await card(wood.id).locator('[data-tool-file$=".nc"]').first().click();
  await expect(card(wood.id).locator("[data-tool-peek-text]")).toContainText("G", { timeout: 15_000 });
  await settle(ada, 500);
  await shot("04_gcode-as-text-night");
  await card(wood.id).locator("[data-tool-peek-back]").click();
});

test("Vision · ShapeForm run, and its board on a CAD card in 3D", async ({ browser }) => {
  test.skip(!real, "Vision isn't on this server's computer");
  test.setTimeout(240_000);
  const shape = await addFromMenu("ShapeForm surfboard", "shapeform.board", 420);
  await snap(ada, "object", shape.id);
  await settle(ada, 1000);
  await card(shape.id).locator("[data-tool-run]").click();
  await expect(card(shape.id).locator("[data-tool-summary]")).toContainText("A shortboard", { timeout: 90_000 });
  await card(shape.id).locator("[data-tool-show3d]").click();
  await expect.poll(async () => (await st(ada)).links.some((l) => l.from.panel === shape.id && l.from.port === "board" && l.to.port === "model")).toBe(true);
  const cad = (await st(ada)).panels.find((p) => p.panel === "file" && p.name.includes("3D"))!;
  await snap(ada, "section", SEC);
  await settle(ada, 1500);
  // the board drawn in 3D (a still), then turned by a drag as a person turns it (a live view while it's held)
  await expect(card(cad.id).locator(".cad-stage img")).toBeVisible({ timeout: 60_000 });
  // what the part is (its size, its triangles) is said by the card's tray, under its foot (DESIGN §5 Card chrome)
  await expect(card(cad.id).locator(".cad-stage [data-tray-fact='triangles']")).toHaveAttribute("data-tip", /triangles/);
  await snap(ada, "object", cad.id);
  await settle(ada, 1500);
  await shot("05_surfboard-on-a-cad-card-night");
  const stage = await centre(card(cad.id).locator(".cad-stage"));
  await ada.mouse.move(stage.x - 80, stage.y);
  await ada.mouse.down();
  for (let i = 1; i <= 40; i++) await ada.mouse.move(stage.x - 80 + i * 5, stage.y + Math.sin(i / 6) * 25, { steps: 2 });
  await expect(card(cad.id).locator("canvas.cad-live")).toBeVisible();
  await shot("06_surfboard-turning-night");
  await ada.mouse.up();
  await settle(ada, 800);
  await endVideo(browser, "woodform-and-shapeform-from-the-card");
});

test("day: the grid", async ({ browser }) => {
  if (!real) await endVideo(browser, "standin-tool-from-the-card");
  await ada.goto(`/?board=${board}`);
  await waitLive(ada);
  await snap(ada, "section", SEC);
  await settle(ada, 1800);
  await look(false);
  await shot(real ? "07_workshop-day" : "12_standin-workshop-day");
  await look(true);
  await settle(ada, 500);
  await shot(real ? "07_workshop-night" : "13_standin-workshop-night");
});

test("#/design: Vision tools at 360, 260 and 560 px, day and night", async () => {
  for (const when of ["day", "night"] as const) {
    await ada.goto(`/?board=${board}`);
    await waitLive(ada);
    await look(when === "night");
    await ada.goto("/#/design");
    const demo = ada.locator("[data-design-tools]");
    await expect(demo.locator(".ftool-card")).toHaveCount(14);
    await expect(demo.locator('[data-tool-status="stale"]').first()).toContainText("These results are for other values");
    for (const w of [360, 260, 560] as const) {
      await demo.locator(`[data-design-tools-row="${w}"]`).evaluate((el) => el.scrollIntoView({ block: "start" }));
      await settle(ada, 500);
      await shot(`08_design-vision-tools-${w}-${when}`);
    }
  }
});
