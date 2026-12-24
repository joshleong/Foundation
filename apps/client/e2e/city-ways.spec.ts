/**
 * A road between two cities (city/ways.tsx) on the one wire layer (shell/AgentLayer.tsx, shell/wirePlan.ts), in a real
 * browser on its own server: it runs from the one's own road to the other's in place of the planned line, over the
 * sections; its cars keep their lights; no wire is drawn under it; and it follows a city that changes. A wire between
 * two cards on the same grid still rests as a thin line.
 */
import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CITY_H, CITY_W } from "@foundation/protocol";
import { CLIENT, frame, person, settle } from "./helpers";

const SHOTS = process.env.CITY_SHOTS ?? "../../docs/evidence/2026-12-24_data-lines";

test("a highway joins two cities by their own roads, and a wire beside it rests thin", async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const { context, page } = await person(browser, "Ada Test", "ada@normal.dev");
  const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `City ways ${Date.now().toString(36)}` } });
  const { id: board } = (await made.json()) as { id: string };
  const tool = async <T>(name: string, data: object): Promise<T> => {
    const r = await context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { request_id: `${name}-${Math.random()}`, ...data } });
    if (!r.ok()) throw new Error(`${name}: ${r.status()} ${await r.text()}`);
    return ((await r.json()) as { result: T }).result;
  };
  // a new grid opens with a section of its own: it keeps a place, under West
  await tool("lay_columns", { columns: [{ width: 1400, sections: [{ name: "West" }, { name: "Section 1" }] }, { width: 1400, sections: [{ name: "East" }] }] });
  const [a, b] = [await tool<{ id: string }>("found_city", { name: "Westford", section: "West" }), await tool<{ id: string }>("found_city", { name: "Eastmere", section: "East" })];
  for (const c of [a, b]) await tool("build_in_city", { card: c.id, items: [{ type: "street", kind: "highway", name: "Through road", line: [[0, CITY_H / 2], [CITY_W, CITY_H / 2]] }] });
  await tool("link_cities", { from: a.id, to: b.id });
  // under West, not beside the city: a card between the two would send the road round by the wire's route
  const rows = await tool<{ id: string }>("add_table", { section: "Section 1", name: "Trips", columns: ["Hour", "Cars"], rows: [["8", 40], ["9", 65]] });
  await tool("add_table", { section: "Section 1", name: "Total", columns: ["Cars"], rows: [["=SUM(Trips!Cars)"]] });

  await page.goto(`/?board=${encodeURIComponent(board)}`);
  const road = page.locator('.city-way-line[data-city-way="highway"]');
  await expect(road).toHaveCount(1, { timeout: 30_000 });
  await frame(page, "all");
  await settle(page, 1500);
  const read = () =>
    page.evaluate(([from, to]) => {
      const g = document.querySelector<SVGGElement>(".city-way-line")!;
      const bed = g.querySelector<SVGPathElement>(".way-bed")!;
      const box = (id: string) => document.querySelector(`[data-city-plate="${id}"]`)!.getBoundingClientRect();
      const m = bed.getScreenCTM()!;
      const at = (n: number) => bed.getPointAtLength(n).matrixTransform(m);
      const [p, q] = [at(0), at(bed.getTotalLength())];
      const [ra, rb] = [box(from), box(to)];
      const shown = (sel: string) => [...g.querySelectorAll(sel)].filter((x) => (x as Element).getClientRects().length > 0).length;
      return {
        d: bed.getAttribute("d"),
        starts: Math.abs(p.x - ra.right),
        ends: Math.abs(q.x - rb.left),
        // each city's own road runs through its middle
        level: Math.max(Math.abs(p.y - (ra.top + ra.bottom) / 2), Math.abs(q.y - (rb.top + rb.bottom) / 2)),
        lights: [...g.querySelectorAll(".is-head")].every((c) => c.getAttribute("cx") === "5"),
        wire: shown(".pipe-body path, .pipe-end, .pipe-trace"),
        beds: shown(".way-bed"),
        lifted: Boolean(g.closest(".port-layer.is-lifted")),
      };
    }, [a.id, b.id] as const);
  const first = await read();
  expect(first.d).toBeTruthy();
  expect(first.beds).toBe(1);
  expect(first.wire, "no wire is drawn under the road").toBe(0);
  expect(first.lights, "a car's lights stay on the car").toBe(true);
  expect(first.lifted, "over the sections").toBe(true);
  expect(first.starts, "from the one city's edge").toBeLessThan(6);
  expect(first.ends, "to the other's").toBeLessThan(6);
  expect(first.level, "level with the road each city has").toBeLessThan(1.5);

  // the formula's line between the two tables: one thin stroke, its road and arrow not drawn
  const line = page.locator(`.wire-layer .pipe[data-from="${rows.id}"]`);
  await expect(line).toHaveCount(1);
  expect(await line.locator(".pipe-rest").getAttribute("d")).toBeTruthy();
  await expect(line.locator(".pipe-lane")).toBeHidden();
  await page.screenshot({ path: `${SHOTS}/city-road-night.png` });
  // day comes by the orb, as a person turns it
  await page.locator(".pane-fold").click();
  await page.locator(".side-pane .night-orb").first().click();
  await page.locator(".pane-fold").click();
  await expect(page.locator("html")).not.toHaveClass(/is-night/);
  await frame(page, "all");
  await settle(page, 1500);
  expect((await read()).level, "level by day").toBeLessThan(1.5);
  await page.screenshot({ path: `${SHOTS}/city-road-day.png` });

  // the city changes size, and its road follows
  await tool("size_card", { id: a.id, w: 700, h: 480 });
  await expect.poll(async () => (await read()).d, { timeout: 8000 }).not.toBe(first.d);
  await expect.poll(async () => { const r = await read(); return Math.max(r.starts, r.ends, r.level); }, { timeout: 8000 }).toBeLessThan(6);
  await settle(page, 600);
  expect((await read()).level).toBeLessThan(1.5);
  await context.close();
});
