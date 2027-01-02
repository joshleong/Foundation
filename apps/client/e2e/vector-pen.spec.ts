/**
 * The drawing editor's pens and points (2026-12-30, Josh: "especially with the bezier curve management that is done
 * better in illustrator"). Each tool is used with a real pointer and what it wrote is read back as points on the sheet.
 *
 *   npm run e2e -w @foundation/client -- vector-pen
 */
import { test, expect, type Browser, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { matrixTimes, outlineOf, readOutline, vectorPlaces, type VectorLoop, type VectorNode } from "@foundation/protocol";
import { kindOf, moved, nearestOn, type Pt } from "../src/vector/path";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-30_vector-tools";
type Win = { __foundation: { getState(): { panels: Record<string, { id: string; panel: string }> }; setState(p: object): void }; __foundationBoard(): { vectorNodes(id: string): VectorNode[]; putVectors(id: string, put: VectorNode[]): void } };
const ART = { w: 800, h: 400 };
const fill = (color: string) => [{ kind: "solid", color }];
const LINE = { paints: fill("#201e19"), w: 3 };

async function drawing(browser: Browser, shapes: object[], scheme: "light" | "dark" = "light", scale = 1) {
  mkdirSync(SHOTS, { recursive: true });
  const who = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme, deviceScaleFactor: scale });
  const p = who.page;
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const made = await who.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Pens ${Date.now().toString(36)}` } });
  const board = ((await made.json()) as { id: string }).id;
  const tool = async (name: string, data: object) => {
    const r = await who.context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
    expect(r.ok(), await r.text()).toBe(true);
  };
  await tool("add_section", { name: "Pens" });
  await tool("add_drawing", { section: "Pens", name: "Sketch", ...ART, shapes: [{ id: "sheet", type: "rect", name: "Sheet", at: 0, x: 0, y: 0, ...ART, fills: fill("#ffffff"), locked: true }, ...shapes] });
  await p.goto(`/?board=${board}`);
  await waitLive(p);
  const find = () => p.evaluate(() => Object.values((window as unknown as Win).__foundation.getState().panels).find((o) => o.panel === "vector")?.id);
  await expect.poll(find).toBeTruthy();
  const id = (await find())!;
  await p.evaluate((i) => (window as unknown as Win).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), id);
  await settle(p, 1200);
  await p.locator(`.obj-slot[data-obj-id="${id}"] .vector-card`).dblclick();
  await expect(p.locator("[data-vector-editor]")).toBeVisible();
  await settle(p, 400);

  const box = (await p.locator(".vector-sheet").boundingBox())!;
  const on = ([x, y]: Pt): Pt => [box.x + (x / ART.w) * box.width, box.y + (y / ART.h) * box.height];
  const all = () => p.evaluate((i) => (window as unknown as Win).__foundationBoard().vectorNodes(i), id);
  /** a shape's outline where it stands on the sheet */
  const loops = async (name: string): Promise<VectorLoop[]> => {
    const nodes = await all();
    const n = nodes.find((k) => k.id === name || k.name === name);
    return n ? moved(readOutline(outlineOf(n))!, matrixTimes([1, 0, 0, 1, 0, 0], vectorPlaces(nodes).get(n.id)!.m)) : [];
  };
  const move = (to: Pt, steps = 1) => p.mouse.move(...on(to), { steps });
  const press = async (at: Pt) => (await move(at), await p.mouse.down(), await p.mouse.up());
  const drag = async (...way: Pt[]) => {
    await move(way[0]!);
    await p.mouse.down();
    for (const to of way.slice(1)) await move(to, 4);
    await p.mouse.up();
  };
  const says = () => p.locator("[data-pen-says]").first().getAttribute("data-pen-says", { timeout: 2000 });
  return { ...who, p, id, errors, on, all, loops, move, press, drag, says, names: async () => (await all()).map((n) => n.name ?? n.id) };
}
type D = Awaited<ReturnType<typeof drawing>>;
/** within a pixel of the screen, near enough */
const near = (a: Pt | undefined, b: Pt, by = 1.2) => expect(a && Math.hypot(a[0] - b[0], a[1] - b[1]), `${a} is not ${b}`).toBeLessThan(by);
const at = (l: VectorLoop | undefined, i: number): Pt => [l!.points[i]!.x, l!.points[i]!.y];
const count = (d: D, name: string) => expect.poll(async () => (await d.loops(name)).map((l) => l.points.length));
const done = async (d: D) => {
  expect(d.errors).toEqual([]);
  await d.context.close();
};

test("the pen: handles, a broken handle, a point moved while it is placed, 45°, a point taken back, a curve closed", async ({ browser }) => {
  const d = await drawing(browser, []);
  const { p } = d;
  await p.keyboard.press("p");
  await d.drag([100, 200], [140, 150]);
  await d.move([260, 220], 3);
  // the band to the pointer is the curve the next press makes, not a straight line
  const band = (await p.locator("[data-pen-next]").getAttribute("d"))!;
  const [, from, c1] = /^M([\d.]+ [\d.]+)C([\d.]+ [\d.]+)/.exec(band)!;
  expect(from).not.toBe(c1);
  await p.screenshot({ path: `${SHOTS}/01_pen-band-day.png` });
  // Alt lets the handle behind stay and turns the one ahead
  await d.move([250, 200]);
  await p.mouse.down();
  await d.move([300, 200], 4);
  await p.keyboard.down("Alt");
  await d.move([280, 140], 4);
  await p.mouse.up();
  await p.keyboard.up("Alt");
  // Space takes the point along
  await d.move([380, 300]);
  await p.mouse.down();
  await d.move([400, 300], 3);
  await p.keyboard.down("Space");
  await d.move([420, 260], 4);
  await p.keyboard.up("Space");
  await p.mouse.up();
  // a stray point goes with Backspace; Shift keeps 45° from the last
  await d.press([700, 100]);
  await expect(p.locator("[data-pen-point]")).toHaveCount(4);
  await p.keyboard.press("Backspace");
  await expect(p.locator("[data-pen-point]")).toHaveCount(3);
  await p.keyboard.down("Shift");
  await d.press([500, 265]);
  await p.keyboard.up("Shift");
  await p.keyboard.press("Enter");
  await count(d, "Path").toEqual([4]);
  const [l] = await d.loops("Path");
  expect(l!.closed).toBe(false);
  near(l!.points[0]!.out, [140, 150]);
  near(at(l, 1), [250, 200]);
  near(l!.points[1]!.in, [200, 200]);
  near(l!.points[1]!.out, [280, 140]);
  near(at(l, 2), [400, 260]);
  near(l!.points[2]!.out, [420, 260]);
  near(l!.points[2]!.in, [380, 260]);
  expect(Math.abs(at(l, 3)[1] - 260)).toBeLessThan(0.05);

  // closed on its first point, whose drag shapes the last curve; the last point pressed again loses its handle ahead
  await p.keyboard.press("p");
  await d.press([600, 60]);
  await d.drag([700, 60], [720, 90]);
  await d.move([700, 60]);
  expect(await d.says()).toBe("corner");
  await settle(p, 500);
  await d.press([700, 60]);
  await d.press([650, 160]);
  await d.move([600, 60], 2);
  expect(await d.says()).toBe("close");
  await d.drag([600, 60], [600, 20]);
  await expect.poll(async () => (await d.all()).filter((n) => n.name === "Path").length).toBe(2);
  const shut = (await d.all()).filter((n) => n.name === "Path")[1]!;
  const [s] = await d.loops(shut.id);
  expect([s!.closed, s!.points.length, !!shut.fills]).toEqual([true, 3, true]);
  expect(s!.points[1]!.out).toBeUndefined();
  near(s!.points[1]!.in, [680, 30]);
  near(s!.points[0]!.in, [600, 100]);
  await p.keyboard.press("Control+Z");
  await expect.poll(async () => (await d.all()).filter((n) => n.name === "Path").length, "one step").toBe(1);
  await done(d);
});

test("the pen on paths that are there: carry on, join, add, remove, convert", async ({ browser }) => {
  const d = await drawing(browser, [
    { id: "a", type: "path", name: "A", at: 1, x: 100, y: 100, w: 100, h: 0, d: "M0 0L100 0", stroke: LINE },
    { id: "b", type: "path", name: "B", at: 2, x: 400, y: 100, w: 100, h: 100, d: "M0 0L100 0L100 100", stroke: LINE },
    { id: "o", type: "ellipse", name: "O", at: 3, x: 550, y: 200, w: 160, h: 160, fills: fill("#325bb4") },
  ]);
  const { p } = d;
  await p.keyboard.press("p");
  await d.move([200, 100], 2);
  expect(await d.says()).toBe("carry");
  await d.press([200, 100]);
  await d.press([300, 160]);
  await d.move([400, 100], 2);
  expect(await d.says()).toBe("join");
  await d.press([400, 100]);
  await count(d, "A").toEqual([6]);
  expect(await d.names()).not.toContain("B");
  const [l] = await d.loops("A");
  near(at(l, 2), [300, 160]);
  near(at(l, 5), [500, 200]);

  // with a path picked, its line takes a point where it is pressed and keeps its shape
  await d.press([630, 280]);
  await p.keyboard.press("p");
  const [ring] = await d.loops("O");
  const place = nearestOn([ring!], [690, 340])!.at;
  await d.move(place, 2);
  expect(await d.says()).toBe("add");
  await p.screenshot({ path: `${SHOTS}/02_pen-add-day.png` });
  await d.press(place);
  await count(d, "O").toEqual([5]);
  const [more] = await d.loops("O");
  for (const q of [[550, 280], [630, 200], [710, 280], [574, 224]] as Pt[]) expect(Math.abs(nearestOn([more!], q)!.far - nearestOn([ring!], q)!.far)).toBeLessThan(0.05);
  await settle(p, 500);
  // Alt makes a corner of it; without Alt it is taken away
  await p.keyboard.down("Alt");
  await d.move([place[0] + 1, place[1]], 2);
  expect(await d.says()).toBe("convert");
  await d.press(place);
  await p.keyboard.up("Alt");
  await expect.poll(async () => (await d.loops("O"))[0]!.points.filter((q) => kindOf(q) === "corner").length).toBe(1);
  await p.keyboard.press("Control+Z");
  await settle(p, 500);
  await d.move([place[0] + 1, place[1]], 2);
  expect(await d.says()).toBe("remove");
  await d.press(place);
  await count(d, "O").toEqual([4]);
  const [back] = await d.loops("O");
  expect(nearestOn([back!], place)!.far).toBeLessThan(0.5);
  await done(d);
});

test("direct selection: points across paths, a box, handles, a bent curve, nudges, a double press", async ({ browser }) => {
  const d = await drawing(browser, [
    { id: "a", type: "path", name: "A", at: 1, x: 100, y: 100, w: 200, h: 0, d: "M0 0L200 0", stroke: LINE },
    { id: "o", type: "ellipse", name: "O", at: 2, x: 400, y: 100, w: 200, h: 200, fills: fill("#d9a441") },
  ]);
  const { p } = d;
  await p.keyboard.press("Control+A");
  await p.keyboard.press("a");
  await expect(p.locator("[data-vector-point]")).toHaveCount(6);
  // a box round the line's right end and the ring's left point: one of each path
  await d.drag([280, 60], [420, 250]);
  await expect(p.locator("[data-vector-point][data-on]")).toHaveCount(2);
  await expect(p.locator("[data-vector-curve]"), "its own handles, and the ones its neighbours turn to it").toHaveCount(4);
  await p.screenshot({ path: `${SHOTS}/03_direct-day.png` });
  await p.keyboard.down("ControlOrMeta");
  await d.drag([400, 200], [380, 230]);
  await p.keyboard.up("ControlOrMeta");
  await expect.poll(async () => at((await d.loops("O"))[0], 2)[0]).toBeLessThan(385);
  near(at((await d.loops("O"))[0], 2), [380, 230]);
  near(at((await d.loops("A"))[0], 1), [280, 130]);
  await p.keyboard.press("Shift+ArrowRight");
  await p.keyboard.press("ArrowUp");
  await expect.poll(async () => Math.round(at((await d.loops("A"))[0], 1)[0])).toBe(290);
  near(at((await d.loops("A"))[0], 1), [290, 129]);

  // a press on one leaves it alone; its handle turns and the other turns with it
  await d.press([500, 100]);
  await expect(p.locator("[data-vector-point][data-on]")).toHaveCount(1);
  const top = (await d.loops("O"))[0]!.points[3]!;
  await d.drag(top.out!, [540, 60]);
  await expect.poll(async () => Math.round((await d.loops("O"))[0]!.points[3]!.out![1])).toBeLessThan(62);
  let q = (await d.loops("O"))[0]!.points[3]!;
  near(q.out, [540, 60]);
  expect(kindOf(q)).not.toBe("corner");
  await p.keyboard.down("Alt");
  await d.drag(q.out!, [560, 100]);
  await p.keyboard.up("Alt");
  await expect.poll(async () => kindOf((await d.loops("O"))[0]!.points[3]!)).toBe("corner");
  near((await d.loops("O"))[0]!.points[3]!.in, q.in!);

  // the curve is pulled where it is pressed, and goes through there after
  const [o] = await d.loops("O");
  const on = nearestOn([o!], [580, 260])!.at;
  await d.drag(on, [on[0] + 30, on[1] + 20]);
  await expect.poll(async () => nearestOn([(await d.loops("O"))[0]!], [on[0] + 30, on[1] + 20])!.far).toBeLessThan(1.5);
  near(at((await d.loops("O"))[0], 0), at(o, 0));

  // a double press: a corner, and on the line a point
  await settle(p, 500);
  await p.mouse.dblclick(...d.on([500, 300]));
  await expect.poll(async () => (await d.loops("O"))[0]!.points[1]!.in).toBeUndefined();
  await p.mouse.dblclick(...d.on([195, 114.5]));
  await count(d, "A").toEqual([3]);
  await p.keyboard.press("Delete");
  await count(d, "A").toEqual([2]);

  // a dragged point lines up with another one
  await d.drag([100, 100], [150, 126]);
  await expect.poll(async () => at((await d.loops("A"))[0], 0)[1]).toBeCloseTo(129, 1);
  // Esc: the points, the tool, the shapes, and only then the editor
  await p.keyboard.press("Escape");
  await expect(p.locator("[data-vector-point][data-on]")).toHaveCount(0);
  await p.keyboard.press("Escape");
  await expect(p.locator("[data-vector-tool=pick]")).toHaveAttribute("aria-pressed", "true");
  await done(d);
});

test("the bar over the sheet: corner, round, join, bring together, cut, reverse, close", async ({ browser }) => {
  const d = await drawing(browser, [
    { id: "r", type: "rect", name: "R", at: 1, x: 100, y: 100, w: 200, h: 200, fills: fill("#325bb4") },
    { id: "a", type: "path", name: "A", at: 2, x: 400, y: 100, w: 100, h: 0, d: "M0 0L100 0", stroke: LINE },
    { id: "b", type: "path", name: "B", at: 3, x: 560, y: 160, w: 100, h: 0, d: "M0 0L100 0", stroke: LINE },
  ]);
  const { p } = d;
  const act = (id: string) => p.locator(`[data-vector-act="${id}"]`);
  await p.keyboard.press("a");
  await d.press([200, 200]);
  await d.press([300, 300]);
  await act("round").click();
  await p.locator("[data-vector-amount]").fill("40");
  await p.screenshot({ path: `${SHOTS}/04_round-day.png` });
  await p.keyboard.press("Enter");
  await count(d, "R").toEqual([5]);
  const [r] = await d.loops("R");
  expect(nearestOn([r!], [300, 300])!.far).toBeGreaterThan(14);
  expect(nearestOn([r!], [300, 100])!.far).toBeLessThan(0.01);
  await d.press([100, 100]);
  await p.keyboard.press("2");
  await expect.poll(async () => kindOf((await d.loops("R"))[0]!.points[0]!)).not.toBe("corner");
  await act("corner").click();
  await expect.poll(async () => kindOf((await d.loops("R"))[0]!.points[0]!)).toBe("corner");
  // cut there: the loop opens, and its end can be pulled away
  await act("cut").click();
  await expect.poll(async () => (await d.loops("R"))[0]!.closed).toBe(false);
  await act("close").click();
  await expect.poll(async () => (await d.loops("R"))[0]!.closed).toBe(true);
  await count(d, "R").toEqual([5]);

  // two paths' ends: brought together, then joined
  await d.press([450, 100]);
  await p.keyboard.down("Shift");
  await d.press([600, 160]);
  await p.keyboard.up("Shift");
  await expect(p.locator("[data-vector-point]")).toHaveCount(4);
  await d.drag([480, 80], [580, 180]);
  await expect(p.locator("[data-vector-point][data-on]")).toHaveCount(2);
  await p.keyboard.press("Control+Alt+j");
  await expect.poll(async () => at((await d.loops("A"))[0], 1)[0]).toBeCloseTo(530, 0);
  await p.keyboard.press("Control+j");
  await expect.poll(() => d.names()).not.toContain("A");
  await count(d, "B").toEqual([3]);
  // the grid's own keys stood down: Ctrl+J opens a session there, P presents
  expect(await p.evaluate(() => document.activeElement?.closest("[data-vector-editor]") !== null)).toBe(true);
  await expect(p.locator("[data-vector-tool=direct]")).toHaveAttribute("aria-pressed", "true");
  const first = at((await d.loops("B"))[0], 0);
  await act("reverse").click();
  await expect.poll(async () => at((await d.loops("B"))[0], 2)).toEqual(first);
  await done(d);
});

test("curvature, pencil and scissors", async ({ browser }) => {
  const d = await drawing(browser, [{ id: "o", type: "ellipse", name: "O", at: 1, x: 560, y: 120, w: 200, h: 200, stroke: LINE }]);
  const { p } = d;
  await p.keyboard.press("Shift+C");
  const pts: Pt[] = [[60, 200], [140, 80], [240, 200]];
  for (const q of pts) await d.press(q);
  await p.mouse.dblclick(...d.on([320, 100]));
  // a point pulled while it is drawn
  await d.drag([240, 200], [240, 240]);
  await d.move([420, 200], 3);
  await p.screenshot({ path: `${SHOTS}/05_curvature-day.png` });
  await d.press([420, 200]);
  await p.keyboard.press("Enter");
  await count(d, "Path").toEqual([5]);
  const [c] = await d.loops("Path");
  near(at(c, 2), [240, 240]);
  expect([kindOf(c!.points[1]!) !== "corner", kindOf(c!.points[2]!) !== "corner", kindOf(c!.points[3]!)]).toEqual([true, true, "corner"]);

  // the pencil: a wave in a few curves, a loop that closes, a stretch of a picked path drawn again
  await p.keyboard.press("Escape");
  await p.keyboard.press("n");
  const wave = Array.from({ length: 60 }, (_, i): Pt => [60 + i * 6, 330 + 30 * Math.sin(i / 9)]);
  await d.move(wave[0]!);
  await p.mouse.down();
  for (const q of wave) await d.move(q);
  await p.screenshot({ path: `${SHOTS}/06_pencil-day.png` });
  await p.mouse.up();
  const paths = async () => (await d.all()).filter((n) => n.name === "Path");
  await expect.poll(async () => (await paths()).length).toBe(2);
  const [w] = await d.loops((await paths())[1]!.id);
  expect(w!.points.length).toBeLessThan(8);
  for (const q of wave) expect(nearestOn([w!], q)!.far).toBeLessThan(3);
  await p.keyboard.press("Escape");
  await d.press([560, 220]);
  await p.keyboard.press("n");
  const dent = Array.from({ length: 40 }, (_, i): Pt => { const x = 600 + i * 3.1; return [x, 220 - Math.sqrt(1e4 - (x - 660) ** 2) + 40 * Math.sin((i / 39) * Math.PI)]; });
  await d.move(dent[0]!);
  await p.mouse.down();
  for (const q of dent) await d.move(q);
  await p.mouse.up();
  await expect.poll(async () => nearestOn([(await d.loops("O"))[0]!], [660, 120])!.far).toBeGreaterThan(20);
  expect((await paths()).length, "no new shape").toBe(2);
  expect(nearestOn([(await d.loops("O"))[0]!], [660, 320])!.far).toBeLessThan(0.05);

  // the scissors open a closed path, and make two of an open one
  await p.keyboard.press("c");
  await d.move([660, 318], 2);
  await expect(p.locator("[data-scissors-at]")).toHaveCount(1);
  await d.press([660, 318]);
  await expect.poll(async () => (await d.loops("O"))[0]!.closed).toBe(false);
  const n = (await d.all()).length;
  await d.press([560, 220]);
  await expect.poll(async () => (await d.all()).length).toBe(n + 1);
  await done(d);
});

test("shapes joined and cut, words as outlines, outlines alone, and what a plugin made picked whole", async ({ browser }) => {
  const d = await drawing(browser, [
    { id: "a", type: "rect", name: "A", at: 1, x: 80, y: 80, w: 140, h: 140, fills: fill("#325bb4") },
    { id: "b", type: "ellipse", name: "B", at: 2, x: 150, y: 150, w: 140, h: 140, fills: fill("#d9a441") },
    { id: "t", type: "text", name: "Words", at: 3, x: 360, y: 60, w: 300, h: 100, fills: fill("#201e19"), text: { chars: "Ro", size: 80, weight: 700 } },
    { id: "low", type: "rect", name: "Low", at: 4, x: 420, y: 240, w: 60, h: 60, fills: fill("#2f7d4f") },
    { id: "high", type: "rect", name: "High", at: 5, x: 380, y: 200, w: 160, h: 160, fills: fill("#c8452f") },
  ]);
  const { p } = d;
  const act = (id: string) => p.locator(`[data-vector-act="${id}"]`);
  const both = async () => {
    // nothing picked, then a box round both
    await d.press([20, 20]);
    await d.drag([60, 60], [310, 310]);
  };
  await both();
  await settle(p, 300);
  await p.screenshot({ path: `${SHOTS}/07_pathfinder-day.png` });
  await act("minus").click();
  await expect.poll(() => d.names()).not.toContain("B");
  const [cut] = await d.loops("A");
  expect(nearestOn([cut!], [220, 220])!.far, "the corner went with the ring").toBeGreaterThan(30);
  expect(((await d.all()).find((n) => n.name === "A")!.fills![0] as { color: string }).color).toBe("#325bb4");
  await p.keyboard.press("Control+Z");
  await expect.poll(() => d.names(), "one step").toContain("B");
  await both();
  await act("divide").click();
  await expect.poll(async () => (await d.names()).filter((n) => n === "A" || n === "B").length).toBe(3);
  await p.keyboard.press("Control+Z");
  await both();
  await act("unite").click();
  await expect.poll(async () => (await d.names()).filter((n) => n === "A" || n === "B")).toEqual(["B"]);

  await d.press([400, 110]);
  await act("words").click();
  await expect.poll(async () => (await d.all()).find((n) => n.name === "Words")!.type).toBe("path");
  expect((await d.loops("Words")).length, "R and o have a hole each").toBe(4);

  // by their lines alone, what lies under another is pressed
  await p.keyboard.press("Control+Shift+Y");
  await expect(p.locator("[data-vector-stage]")).toHaveAttribute("data-outlines", /.*/);
  await d.press([420, 270]);
  await expect(p.locator('[data-vector-layer="low"]')).toHaveAttribute("aria-selected", "true");
  await p.screenshot({ path: `${SHOTS}/08_outlines-day.png` });
  await p.keyboard.press("Control+Shift+Y");

  // a plugin's group: however it is pressed, the whole of it
  await p.evaluate((i) => (window as unknown as Win).__foundationBoard().putVectors(i, [
    { id: "made", type: "group", name: "Made", at: 9, x: 620, y: 240, w: 100, h: 100, made: { by: "foundation.repeat", v: 1, with: {} } },
    { id: "bit", in: "made", type: "rect", at: 0, x: 0, y: 0, w: 100, h: 100, edits: "size", fills: [{ kind: "solid", color: "#7a5cc0" }] },
  ]), d.id);
  const whole = async () => {
    await expect(p.locator('[data-vector-layer="made"]')).toHaveAttribute("aria-selected", "true");
    await expect(p.locator('[data-vector-layer][aria-selected="true"]')).toHaveCount(1);
  };
  await p.keyboard.press("Escape");
  await d.press([670, 290]);
  await whole();
  await p.keyboard.down("ControlOrMeta");
  await d.press([670, 290]);
  await p.keyboard.up("ControlOrMeta");
  await whole();
  await settle(p, 500);
  await p.mouse.dblclick(...d.on([670, 290]));
  await whole();
  await done(d);
});

for (const scheme of ["light", "dark"] as const)
  test(`how the pens and points look, close up (${scheme})`, async ({ browser }) => {
    const d = await drawing(browser, [
      { id: "leaf", type: "path", name: "Leaf", at: 1, x: 120, y: 80, w: 260, h: 220, d: "M0 220C0 80 90 0 260 0C260 140 170 220 0 220Z", fills: fill("#2f7d4f") },
      { id: "tail", type: "path", name: "Tail", at: 2, x: 420, y: 120, w: 200, h: 120, d: "M0 0C80 0 80 120 200 120", stroke: LINE },
    ], scheme, 2);
    const { p } = d;
    const when = scheme === "light" ? "day" : "night";
    const clip = async (name: string) => (await settle(p, 300), await p.screenshot({ path: `${SHOTS}/${name}-${when}.png`, clip: { x: 380, y: 0, width: 660, height: 420 } }));
    await p.keyboard.press("Control+A");
    await p.keyboard.press("a");
    await d.press([380, 80]);
    await d.move([250, 285], 2);
    await clip("10_points");
    await p.keyboard.press("p");
    await d.move([420, 120], 2);
    await clip("11_pen-carry");
    await p.locator(".vector-family-more").click();
    await clip("12_pens-menu");
    await p.keyboard.press("Escape");
    await p.keyboard.press("v");
    await p.keyboard.press("Control+A");
    await p.locator('[data-vector-act="offset"]').click();
    await clip("13_shapes-bar");
    await p.keyboard.press("Escape");
    await p.keyboard.press("Control+Shift+Y");
    await clip("14_outlines");
    await done(d);
  });
