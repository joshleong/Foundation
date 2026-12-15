/**
 * A number is stepped, and a wire's dash is its route (2026-12-06; from Creation's Stepper and its Board's routes).
 *
 *  1. #/design → Entering a number: + steps, − stops at the low end, a typed value is kept as typed (a comma
 *     reads as a point), Shift ↑ moves ten steps, an emptied field goes back to the tool's own; day and night
 *  2. #/design → the three routes, each with its own dash, and nothing animating
 *  3. a real grid: a note into a split is solid, a timer's wire is long dashes, an app's wire is dots; the
 *     wire's tooltip says the route in words
 */

import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-06_number-and-route";

type Link = { id: string; from: { panel: string; port: string }; to: { panel: string; port: string } };
type Store = { getState(): { links: Record<string, Link>; sections: Record<string, { id: string; name: string }> }; setState(p: object): void };

let ada: Page;
let ctx: BrowserContext;
let board = "";

const tool = async <T = unknown>(name: string, data: object): Promise<T> => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { request_id: `${name}-${Math.random()}`, ...data } });
  if (!r.ok()) throw new Error(`${name}: ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { result: T }).result;
};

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

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const a = await person(browser, "Ada Test", "ada@normal.dev", "company", { viewport: { width: 1280, height: 800 } });
  ada = a.page;
  ctx = a.context;
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Routes ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
});

test.afterAll(async () => {
  await ctx.close();
});

test("1 · #/design: a number is stepped, typed and cleared; day and night", async () => {
  for (const when of ["night", "day"] as const) {
    await ada.goto(`/?board=${board}`);
    await waitLive(ada);
    await look(when === "night");
    await ada.goto("/#/design/more");
    const demo = ada.locator("[data-design-stepper]");
    await demo.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const wall = demo.locator('[data-demo-stepper="wall-260"]');
    const runs = demo.locator('[data-demo-stepper="runs-260"]');
    const mill = demo.locator('[data-demo-stepper="cutter-260"]');
    await expect(wall).toHaveValue("3.2");
    // every pill is 24 tall, at both widths
    for (const box of await demo.locator("[data-stepper]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(box).toBe(24);

    // + steps by the step, without dust
    await demo.locator('[aria-label="More Wall"]').first().click();
    await expect(wall).toHaveValue("3.3");
    // − stops at the low end, and greys there
    const less = demo.locator('[aria-label="Less Runs"]').first();
    for (let i = 0; i < 7; i++) if (await less.isEnabled()) await less.click();
    await expect(runs).toHaveValue("1");
    await expect(less).toBeDisabled();

    // unset: the tool's own in dim, as a placeholder; typed, a comma reads as a point and the value is kept as typed
    await expect(mill).toHaveValue("");
    await expect(mill).toHaveAttribute("placeholder", "6.35");
    await mill.click();
    await mill.fill("6,355");
    await mill.press("Enter");
    await expect(mill).toHaveValue("6.355");
    // Shift ↑ is ten steps, from off the grid to the next line and on
    await mill.press("Shift+ArrowUp");
    await expect(mill).toHaveValue("6.45");
    // a value over the high end stops at it
    await wall.fill("400");
    await wall.press("Enter");
    await expect(wall).toHaveValue("12");
    // words change nothing
    await wall.fill("thick");
    await wall.press("Enter");
    await expect(wall).toHaveValue("12");
    await settle(ada, 200);
    await ada.screenshot({ path: `${SHOTS}/01_design-entering-a-number-${when}.png` });
    // emptied, it goes back to the tool's own
    await mill.fill("");
    await mill.press("Enter");
    await expect(mill).toHaveValue("");
    await expect(mill).toHaveAttribute("placeholder", "6.35");
    // the keyboard's ring is the pill's
    await runs.focus();
    await ada.keyboard.press("ArrowUp");
    await expect(runs).toHaveValue("2");
  }
});

test("2 · #/design: three routes, one solid line each, the line itself still", async () => {
  for (const when of ["day", "night"] as const) {
    await ada.goto(`/?board=${board}`);
    await waitLive(ada);
    await look(when === "night");
    await ada.goto("/#/design/motion");
    const demo = ada.locator("[data-wire-ways]");
    await demo.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const wires = await demo.locator(".pipe").evaluateAll((els) =>
      els.map((g) => {
        const w = g.querySelector(".pipe-wire")!;
        const s = getComputedStyle(w);
        return { way: (g as HTMLElement).dataset.way, dash: s.strokeDasharray, anim: s.animationName };
      }),
    );
    expect(wires.map((w) => w.way)).toEqual(["grid", "timed", "away"]);
    expect(wires[0].dash).toBe("none");
    // 2026-12-11: no dots, no dashes (DESIGN §5.1 rule 7a); the data runs on the pulse over the line, not the line
    expect(wires[1].dash).toBe("none");
    expect(wires[2].dash).toBe("none");
    for (const w of wires) expect(w.anim).toBe("none");
    await settle(ada, 200);
    await ada.screenshot({ path: `${SHOTS}/02_design-routes-${when}.png` });
  }
});

test("3 · on a grid: every route is a solid line, and the tooltip says which", async () => {
  await tool("add_section", { name: "Routes" });
  const note = (await tool<{ id: string }>("add_note", { section: "Routes", title: "Shift notes", markdown: "Line 2 running normally.\nUrgent: coolant low." })).id;
  const split = (await tool<{ id: string }>("add_node", { section: "Routes", op: "split" })).id;
  const timer = (await tool<{ id: string }>("add_node", { section: "Routes", op: "timer" })).id;
  const count = (await tool<{ id: string }>("add_node", { section: "Routes", op: "count", params: { of: "arrivals" } })).id;
  const app = (await tool<{ id: string }>("add_panel", { section: "Routes", panel: "app", name: "Parts feed", text: "emits the parts list", ports: [{ name: "parts", dir: "out", type: "json" }] })).id;
  const table = (await tool<{ id: string }>("add_table", { section: "Routes", name: "Parts", columns: ["", "", ""], rows: [] })).id;
  await tool("connect", { from_panel: note, from_port: "text", to_panel: split, to_port: "in" });
  await tool("connect", { from_panel: timer, from_port: "tick", to_panel: count, to_port: "in" });
  await tool("connect", { from_panel: app, from_port: "parts", to_panel: table, to_port: "rows" });
  await tool("send_to_port", { panel: app, port: "parts", value: [{ part: "Expansion valve", qty: 4 }] });

  await ada.goto(`/?board=${board}`);
  await waitLive(ada);
  await look(true);
  const sec = await ada.evaluate(() => Object.values((window as unknown as { __foundation: Store }).__foundation.getState().sections).find((s) => s.name === "Routes")!.id);
  await ada.evaluate((i) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "section", id: i, nonce: Math.random() } }), sec);
  await settle(ada, 1500);

  const ways = () =>
    ada.evaluate(() => {
      const links = Object.values((window as unknown as { __foundation: Store }).__foundation.getState().links);
      const groups = [...document.querySelectorAll<SVGGElement>(".port-layer:not(.port-over) > .pipe[data-way]")];
      return links.map((l, i) => ({ from: l.from.panel, way: groups[i]?.dataset.way, dash: groups[i] ? getComputedStyle(groups[i].querySelector(".pipe-wire")!).strokeDasharray : null }));
    });
  await expect.poll(async () => (await ways()).length).toBe(3);
  const got = await ways();
  expect(got.find((w) => w.from === note)).toMatchObject({ way: "grid", dash: "none" });
  // 2026-12-11: every line is solid (no dots, no dashes): the route is said in the tooltip, in words
  expect(got.find((w) => w.from === timer)).toMatchObject({ way: "timed", dash: "none" });
  expect(got.find((w) => w.from === app)).toMatchObject({ way: "away", dash: "none" });
  await ada.screenshot({ path: `${SHOTS}/03_grid-three-routes-night.png` });

  // the tooltip of the timer's wire says its route in words
  const hit = ada.locator('.port-layer:not(.port-over) > .pipe[data-way="timed"] .pipe-hit');
  const mid = await hit.evaluate((p) => {
    const path = p as SVGPathElement;
    const at = path.getPointAtLength(path.getTotalLength() / 2);
    const m = path.getScreenCTM()!;
    return { x: at.x * m.a + at.y * m.c + m.e, y: at.x * m.b + at.y * m.d + m.f };
  });
  await ada.mouse.move(mid.x - 6, mid.y, { steps: 3 });
  await ada.mouse.move(mid.x, mid.y, { steps: 3 });
  const tip = ada.locator(".pipe-tip [data-wire-way]");
  await expect(tip).toHaveAttribute("data-wire-way", "timed");
  await expect(tip).toContainText("comes on a timer");
  await ada.screenshot({ path: `${SHOTS}/04_wire-tooltip-says-its-route-night.png` });
  await ada.mouse.move(10, 10);
  await look(false);
  await settle(ada, 600);
  await ada.screenshot({ path: `${SHOTS}/05_grid-three-routes-day.png` });
});
