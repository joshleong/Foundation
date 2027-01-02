/**
 * Drawings and long tables (2026-12-28, Josh: "vector format primitives that we can use to edit the logos and the images
 * with text … we can make those also expandable tables if there is too many rows"). Made-up drawings only.
 *
 *   npm run e2e -w @foundation/client -- drawings
 */
import { test, expect, type Browser, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-28_drawings";
type Shape = { id: string; type: string; name?: string; in?: string; x: number; y: number; w: number; h: number; d?: string; m?: number[]; text?: { chars: string; size: number }; fills?: Array<{ kind: string; color?: string; src?: string }> };
type Win = { __foundation: { getState(): { panels: Record<string, { id: string; panel: string; name: string }>; tables: Record<string, { id: string; allRows?: boolean }> }; setState(p: object): void }; __foundationBoard(): { vectorNodes(id: string): Shape[] } };
const shapes = (p: Page, id: string) => p.evaluate((i) => (window as unknown as Win).__foundationBoard().vectorNodes(i), id);
const named = async (p: Page, id: string, name: string) => (await shapes(p, id)).find((s) => s.name === name || s.id === name)!;
const drawings = (p: Page) => p.evaluate(() => Object.values((window as unknown as Win).__foundation.getState().panels).filter((o) => o.panel === "vector"));
const frame = async (p: Page, id: string) => {
  await p.evaluate((i) => (window as unknown as Win).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), id);
  await settle(p, 1500);
};
const paint = (color: string) => [{ kind: "solid", color }];
const LOGO = [
  { id: "sheet", type: "rect", name: "Sheet", at: 0, x: 0, y: 0, w: 800, h: 400, fills: paint("#ffffff"), locked: true },
  { id: "mark", type: "group", name: "Mark", at: 1, x: 60, y: 100, w: 200, h: 200 },
  { id: "ring", in: "mark", type: "ellipse", name: "Ring", at: 0, x: 0, y: 0, w: 200, h: 200, fills: paint("#325bb4") },
  { id: "blade", in: "mark", type: "path", name: "Blade", at: 1, x: 50, y: 50, w: 100, h: 100, d: "M0 100C0 35 35 0 100 0C100 65 65 100 0 100Z", fills: paint("#ffffff") },
  { id: "name", type: "text", name: "Name", at: 2, x: 320, y: 150, w: 420, h: 100, fills: paint("#201e19"), text: { chars: "Northvane", size: 80, weight: 600 } },
];

async function grid(browser: Browser, scheme: "dark" | "light" = "light") {
  mkdirSync(SHOTS, { recursive: true });
  const who = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme });
  const errors: string[] = [];
  who.page.on("pageerror", (e) => errors.push(e.message));
  const made = await who.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Drawings ${Date.now().toString(36)}` } });
  const board = ((await made.json()) as { id: string }).id;
  const tool = async (name: string, data: object) => {
    const r = await who.context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
    expect(r.ok(), await r.text()).toBe(true);
    return r.json();
  };
  await tool("add_section", { name: "Brand" });
  return { ...who, board, tool, errors };
}
async function logo(g: Awaited<ReturnType<typeof grid>>) {
  await g.tool("add_drawing", { section: "Brand", name: "Logo", w: 800, h: 400, shapes: LOGO });
  await g.page.goto(`/?board=${g.board}`);
  await waitLive(g.page);
  await expect.poll(async () => (await drawings(g.page)).length).toBe(1);
  const id = (await drawings(g.page))[0]!.id;
  await frame(g.page, id);
  return id;
}
const openIt = async (p: Page, id: string) => {
  await p.locator(`.obj-slot[data-obj-id="${id}"] .vector-card`).dblclick();
  await expect(p.locator("[data-vector-editor]")).toBeVisible();
  await settle(p, 400);
};
/** a place on the sheet, on the screen */
const onSheet = async (p: Page, x: number, y: number, art = { w: 800, h: 400 }): Promise<[number, number]> => {
  const b = (await p.locator(".vector-sheet").boundingBox())!;
  return [b.x + (x / art.w) * b.width, b.y + (y / art.h) * b.height];
};
const dragOn = async (p: Page, from: [number, number], to: [number, number]) => {
  await p.mouse.move(...(await onSheet(p, ...from)));
  await p.mouse.down();
  await p.mouse.move(...(await onSheet(p, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2)));
  await p.mouse.move(...(await onSheet(p, ...to)));
  await p.mouse.up();
};

test("a logo is edited: its words, a colour, a move, a size, its points; undo takes each back", async ({ browser }) => {
  const g = await grid(browser);
  const p = g.page;
  const id = await logo(g);
  await p.screenshot({ path: `${SHOTS}/01_card-day.png` });
  await openIt(p, id);
  await p.screenshot({ path: `${SHOTS}/02_editor-day.png` });

  // words: a double press types where they stand
  await p.mouse.dblclick(...(await onSheet(p, 420, 205)));
  await expect(p.locator("[data-vector-typing]")).toBeVisible();
  await p.keyboard.press("Control+A");
  await p.keyboard.type("Southvane");
  await p.keyboard.press("Escape");
  await expect.poll(async () => (await named(p, id, "Name")).text!.chars).toBe("Southvane");
  await expect(p.locator("[data-vector-editor]"), "Escape left the words, not the editor").toBeVisible();

  // a press picks the whole mark, and a drag moves it (Ctrl: no snapping)
  const was = await named(p, id, "Mark");
  await p.keyboard.down("Control");
  await p.keyboard.up("Control");
  await dragOn(p, [160, 110], [190, 140]);
  await expect.poll(async () => (await named(p, id, "Mark")).x).toBeGreaterThan(was.x + 15);
  await p.keyboard.press("Control+Z");
  await expect.poll(async () => (await named(p, id, "Mark")).x).toBe(was.x);

  // a corner sizes it and keeps its shape, what is in it too
  const ring = await named(p, id, "Ring");
  const box = (await p.locator('[data-vector-handle="1,1"]').boundingBox())!;
  await p.mouse.move(box.x + 4, box.y + 4);
  await p.mouse.down();
  await p.mouse.move(box.x + 44, box.y + 44, { steps: 3 });
  await p.mouse.up();
  await expect.poll(async () => (await named(p, id, "Ring")).w).toBeGreaterThan(ring.w + 10);
  const sized = await named(p, id, "Ring");
  expect(Math.abs(sized.w - sized.h)).toBeLessThan(0.5);
  await p.keyboard.press("Control+Z");
  await expect.poll(async () => (await named(p, id, "Ring")).w).toBe(ring.w);

  // into the group, onto the blade: its colour from the side, then its points
  await p.mouse.dblclick(...(await onSheet(p, 160, 200)));
  await expect(p.locator('[data-vector-layer="blade"]')).toHaveAttribute("aria-selected", "true");
  await p.locator(".vector-side .vector-hex").first().fill("#d9a441");
  await p.keyboard.press("Enter");
  await expect.poll(async () => (await named(p, id, "Blade")).fills![0]!.color).toBe("#d9a441");
  await p.getByRole("button", { name: /^How it mixes/ }).click();
  await p.locator(".context-menu").getByText("Multiply", { exact: true }).click();
  await expect.poll(async () => (await named(p, id, "Blade") as { blend?: string }).blend).toBe("multiply");
  await expect(p.locator("[data-vector-editor]")).toBeVisible();
  await p.keyboard.press("Control+Z");
  await expect.poll(async () => (await named(p, id, "Blade") as { blend?: string }).blend).toBeUndefined();
  await p.mouse.dblclick(...(await onSheet(p, 160, 200)));
  await expect(p.locator("[data-vector-point]")).toHaveCount(2);
  const d = (await named(p, id, "Blade")).d;
  const pt = (await p.locator('[data-vector-point="0,1"]').boundingBox())!;
  await p.mouse.move(pt.x + 4, pt.y + 4);
  await p.mouse.down();
  await p.mouse.move(pt.x + 34, pt.y - 16, { steps: 3 });
  await p.mouse.up();
  await expect.poll(async () => (await named(p, id, "Blade")).d).not.toBe(d);
  await p.screenshot({ path: `${SHOTS}/03_points-day.png` });

  // and the way back: the card shows what was done
  await p.getByRole("button", { name: "Back to the grid" }).click();
  await expect(p.locator("[data-vector-editor]")).toHaveCount(0);
  await expect(p.locator(`.obj-slot[data-obj-id="${id}"] .vector-card`)).toContainText("Southvane");
  await settle(p, 500);
  await p.screenshot({ path: `${SHOTS}/04_card-edited-day.png` });
  expect(g.errors).toEqual([]);
  await g.context.close();
});

test("shapes are drawn: a rectangle, words, the pen; grouped, taken away; saved as SVG and dropped back in", async ({ browser }) => {
  const g = await grid(browser, "dark");
  const p = g.page;
  const id = await logo(g);
  await p.screenshot({ path: `${SHOTS}/05_card-night.png` });
  await openIt(p, id);
  await p.keyboard.press("r");
  await dragOn(p, [320, 280], [480, 340]);
  await expect.poll(async () => (await shapes(p, id)).length).toBe(6);
  await p.keyboard.press("t");
  await p.mouse.click(...(await onSheet(p, 520, 300)));
  await expect(p.locator("[data-vector-typing]")).toBeVisible();
  await p.keyboard.type("est. 2031");
  await p.keyboard.press("Escape");
  await expect.poll(async () => (await shapes(p, id)).some((s) => s.text?.chars === "est. 2031")).toBe(true);
  await p.keyboard.press("p");
  for (const [x, y] of [[560, 40], [640, 40], [600, 100]] as const) await p.mouse.click(...(await onSheet(p, x, y)));
  await p.mouse.click(...(await onSheet(p, 560, 40)));
  await expect.poll(async () => (await named(p, id, "Path"))?.d?.toUpperCase().endsWith("Z")).toBe(true);
  await settle(p, 400);
  await p.screenshot({ path: `${SHOTS}/06_editor-night.png` });

  // two together, apart, gone, and back
  const n = (await shapes(p, id)).length;
  await p.mouse.click(...(await onSheet(p, 400, 310)));
  await p.keyboard.down("Shift");
  await p.mouse.click(...(await onSheet(p, 600, 60)));
  await p.keyboard.up("Shift");
  await p.keyboard.press("Control+G");
  await expect.poll(async () => (await shapes(p, id)).length).toBe(n + 1);
  await p.keyboard.press("Control+Shift+G");
  await expect.poll(async () => (await shapes(p, id)).length).toBe(n);
  await p.keyboard.press("Delete");
  await expect.poll(async () => (await shapes(p, id)).length).toBe(n - 2);
  await p.keyboard.press("Control+Z");
  await expect.poll(async () => (await shapes(p, id)).length).toBe(n);

  const [file] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Save as SVG" }).click()]);
  const svg = readFileSync(await file.path(), "utf8");
  expect(svg).toContain("Northvane");
  expect(svg).not.toMatch(/<script|on\w+=/i);
  await p.getByRole("button", { name: "Back to the grid" }).click();

  // a dropped SVG is a drawing, its shapes and words apart
  await p.locator(".section-card[data-section-id]").first().evaluate((target, text) => {
    const files = new DataTransfer();
    files.items.add(new File([text], "badge.svg", { type: "image/svg+xml" }));
    target.dispatchEvent(new DragEvent("drop", { dataTransfer: files, bubbles: true, cancelable: true }));
  }, svg);
  await expect.poll(async () => (await drawings(p)).length, { timeout: 15_000 }).toBe(2);
  const other = (await drawings(p)).find((o) => o.id !== id)!;
  await expect.poll(async () => (await shapes(p, other.id)).some((s) => s.text?.chars === "Northvane")).toBe(true);
  expect(g.errors).toEqual([]);
  await g.context.close();
});

test("a viewer sees a drawing and its layers and changes nothing; a long table opens for them alone", async ({ browser }) => {
  const g = await grid(browser);
  const rows = Array.from({ length: 48 }, (_, i) => [`Part ${i + 1}`, String(10 + i)]);
  await g.tool("add_table", { section: "Brand", name: "Parts", columns: ["Part", "Count"], rows });
  const id = await logo(g);
  const vic = await person(browser, "Vic Test", "vic@normal.dev", "company", { colorScheme: "light" });
  const me = (await (await vic.context.request.get(`${CLIENT}/api/me`)).json()) as { user: { id: string } };
  const boss = await person(browser, "Admin", "admin@normal.dev");
  const set = await boss.context.request.post(`${CLIENT}/api/boards/${g.board}/people`, { data: { userId: me.user.id, role: "viewer" } });
  expect(set.ok(), await set.text()).toBe(true);
  await boss.context.close();
  const p = vic.page;
  await p.goto(`/?board=${g.board}`);
  await waitLive(p);
  await expect.poll(async () => (await drawings(p)).length).toBe(1);
  await frame(p, id);
  await openIt(p, id);
  await expect(p.locator("[data-vector-tool]")).toHaveCount(0);
  const was = JSON.stringify(await shapes(p, id));
  await dragOn(p, [160, 110], [260, 160]);
  await p.keyboard.press("Delete");
  expect(JSON.stringify(await shapes(p, id))).toBe(was);
  await p.getByRole("button", { name: "Back to the grid" }).click();

  const table = (q: Page) => q.evaluate(() => Object.values((window as unknown as Win).__foundation.getState().tables)[0]!);
  const t = await table(p);
  await frame(p, t.id);
  const foot = p.locator("[data-table-rows]");
  await expect(foot).toHaveText("Show all 48 rows");
  const short = (await p.locator(".table-card").first().boundingBox())!.height;
  await p.screenshot({ path: `${SHOTS}/07_table-short-day.png` });
  await foot.click();
  await expect(foot).toHaveText("Show fewer rows");
  await expect.poll(async () => (await p.locator(".table-card").first().boundingBox())!.height).toBeGreaterThan(short * 2);
  expect((await table(g.page)).allRows, "a viewer's look is theirs").toBeFalsy();

  // someone who can write opens it for everyone
  await frame(g.page, t.id);
  await g.page.locator("[data-table-rows]").click();
  await expect.poll(async () => (await table(g.page)).allRows).toBe(true);
  await frame(g.page, t.id);
  await g.page.screenshot({ path: `${SHOTS}/08_table-open-day.png` });
  expect(g.errors).toEqual([]);
  await vic.context.close();
  await g.context.close();
});

/** a label in the middle of its button, as Figma sends one: its box is the button's, and holds its size */
const BUTTON = [
  { id: "plate", type: "rect", name: "Plate", at: 0, x: 100, y: 80, w: 600, h: 200, radius: 24, fills: paint("#325bb4") },
  { id: "label", type: "text", name: "Label", at: 1, x: 100, y: 80, w: 600, h: 200, fills: paint("#ffffff"), text: { chars: "Start lift", size: 60, weight: 500, align: "center", valign: "middle", wrap: true, fixed: true, breaks: [] } },
];
for (const scheme of ["light", "dark"] as const)
  test(`a button's words stay in its middle while they are typed in and changed from the panel (${scheme})`, async ({ browser }) => {
    const PANEL = "../../docs/evidence/2026-12-30_drawing-panel";
    mkdirSync(PANEL, { recursive: true });
    const shot = (name: string) => p.screenshot({ path: `${PANEL}/${name}-${scheme === "light" ? "day" : "night"}.png` });
    const g = await grid(browser, scheme);
    const p = g.page;
    await g.tool("add_drawing", { section: "Brand", name: "Button", w: 800, h: 400, shapes: BUTTON });
    await p.goto(`/?board=${g.board}`);
    await waitLive(p);
    await expect.poll(async () => (await drawings(p)).length).toBe(1);
    const id = (await drawings(p))[0]!.id;
    await frame(p, id);
    await openIt(p, id);
    await p.waitForFunction(() => document.fonts.ready.then(() => true));
    /** the middle of the words, on the screen: from where the first letter starts to where the last one ends (their
        box would lean with an italic's overhang), and halfway between the top and the foot of a line */
    const middle = () =>
      p.locator('.vector-sheet [data-shape="label"] text').evaluate((el) => {
        const t = el as unknown as SVGTextElement;
        const [a, b] = [t.getStartPositionOfChar(0), t.getEndPositionOfChar(t.getNumberOfChars() - 1)];
        const box = t.getBBox();
        const at = new DOMPoint((a.x + b.x) / 2, box.y + box.height / 2).matrixTransform(t.getScreenCTM()!);
        return [at.x, at.y] as const;
      });
    const rest = await middle();
    const held = async (what: string) => {
      const now = await middle();
      for (const i of [0, 1] as const) expect(Math.abs(now[i] - rest[i]), `${what}: the words moved ${i ? "down" : "across"}`).toBeLessThan(i ? 1.5 : 0.25);
    };
    const label = async () => (await named(p, id, "Label")) as Shape & { text: { chars: string; size: number; font?: string; runs?: Array<{ n: number; size?: number; italic?: boolean }> } };

    await p.mouse.dblclick(...(await onSheet(p, 400, 180)));
    await expect(p.locator("[data-vector-typing]")).toBeFocused();
    await held("opened");
    await shot("01_typing");
    await p.keyboard.press("ControlOrMeta+A");
    await p.keyboard.type("Begin the lift");
    await held("typed");
    // a stretch of them, changed from the panel: it alone changes, and the keys stay with the words
    await p.keyboard.press("Shift+Home");
    for (let i = 0; i < 9; i++) await p.keyboard.press("Shift+ArrowRight");
    await p.getByRole("button", { name: "Italic", exact: true }).click();
    await expect(p.locator("[data-vector-typing]")).toBeFocused();
    await expect(p.locator(".v-part-note").filter({ hasText: "5 letters selected" })).toBeVisible();
    await shot("02_letters");
    await p.keyboard.press("Escape");
    await expect.poll(async () => (await label()).text).toMatchObject({ chars: "Begin the lift", size: 60, runs: [{ n: 9 }, { n: 5, italic: true }] });
    expect(await label()).toMatchObject({ x: 100, y: 80, w: 600, h: 200 });

    // the whole of them, by the size slider: shown as it is pulled, written once when it is let go
    const size = (await p.getByRole("slider", { name: "Size", exact: true }).boundingBox())!;
    const y = size.y + size.height / 2;
    await p.mouse.move(size.x + size.width * 0.5, y);
    await p.mouse.down();
    await p.mouse.move(size.x + size.width * 0.52, y, { steps: 4 });
    await expect(p.locator('.vector-sheet [data-shape="label"] text')).toHaveAttribute("font-size", /^4\d/);
    expect((await label()).text.size, "nothing is written while it is pulled").toBe(60);
    await held("sized");
    await shot("03_slider");
    await p.mouse.up();
    await expect.poll(async () => (await label()).text.size).toBeLessThan(60);
    await p.keyboard.press("ControlOrMeta+Z");
    await expect.poll(async () => (await label()).text.size).toBe(60);

    // a font is tried on the words before it is kept, and Esc leaves them as they were
    await p.getByRole("button", { name: /^Font:/ }).click();
    await shot("04_font");
    await p.getByRole("textbox", { name: "Find a font" }).press("Escape");
    await expect(p.locator("[data-vector-pop]")).toHaveCount(0);
    expect((await label()).text.font).toBeUndefined();

    // the plate: its corners, a colour by eye, a shadow, turned by the dial about its own middle
    await p.locator('[data-vector-layer="plate"] .vector-row-name').click();
    await p.getByRole("slider", { name: "Corners" }).press("End");
    await expect.poll(async () => ((await named(p, id, "Plate")) as { radius?: number }).radius).toBe(100);
    await p.getByRole("button", { name: "Add an effect" }).click();
    await p.locator(".context-menu").getByText("Shadow", { exact: true }).click();
    await p.getByRole("button", { name: /^Fill: / }).click();
    await expect(p.locator(".context-menu")).toHaveCount(0);
    await shot("05_colour");
    await p.keyboard.press("Escape");
    const dial = (await p.getByRole("slider", { name: "Turned" }).boundingBox())!;
    const at = (a: number): [number, number] => [dial.x + dial.width / 2 + Math.sin(a) * 28, dial.y + dial.height / 2 - Math.cos(a) * 28];
    await p.mouse.move(...at(0));
    await p.mouse.down();
    for (const a of [0.2, 0.4, 0.5236]) await p.mouse.move(...at(a));
    await p.mouse.up();
    await expect.poll(async () => (await named(p, id, "Plate")).m?.length).toBe(4);
    const { x, y: top, w, h, m } = await named(p, id, "Plate");
    expect(Math.abs((Math.atan2(m![1]!, m![0]!) * 180) / Math.PI - 30), "30° on the dial").toBeLessThan(2.5);
    expect(Math.abs(x + (m![0]! * w + m![2]! * h) / 2 - 400)).toBeLessThan(0.1);
    expect(Math.abs(top + (m![1]! * w + m![3]! * h) / 2 - 180)).toBeLessThan(0.1);
    await shot("06_plate");
    expect(g.errors).toEqual([]);
    await g.context.close();
  });

for (const scheme of ["light", "dark"] as const)
  test(`the design page shows a drawing and a long table's foot (${scheme})`, async ({ browser }) => {
    const { page, context } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme });
    await page.goto(`${CLIENT}/#/design`);
    const demo = page.locator("[data-drawing-demo]");
    await demo.waitFor({ state: "attached", timeout: 40_000 });
    await demo.scrollIntoViewIfNeeded();
    await expect(demo.getByRole("img", { name: "A made-up logo" })).toBeVisible();
    await settle(page, 400);
    await demo.screenshot({ path: `${SHOTS}/09_design-${scheme === "light" ? "day" : "night"}.png` });
    // the panel at each width it is held to: nothing spills, nothing is too small to press
    const faults = await page.locator("[data-drawing-panels]").evaluate((panels) =>
      [...panels.querySelectorAll(".vector-side")].flatMap((side) => [
        ...(side.scrollWidth > side.clientWidth ? [`${side.clientWidth}: spills to ${side.scrollWidth}`] : []),
        ...[...side.querySelectorAll("button")].map((b) => ({ b, r: b.getBoundingClientRect() })).filter(({ r }) => r.width < 24 || r.height < 24).map(({ b }) => `${side.clientWidth}: ${b.getAttribute("aria-label")} is small`),
      ]));
    expect(faults).toEqual([]);
    await context.close();
  });
