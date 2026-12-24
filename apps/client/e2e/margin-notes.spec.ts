/**
 * Notes that stand open beside the card they are about (shell/MarginNotes.tsx), in a real browser, with two people and
 * an agent's session. Everything on the grid is made up.
 *
 * - an agent's `leave_note` with a side and a place stands beside its card for both people, with its writer's name and
 *   a line that ends on the place; it covers no card and no other note, in Grid, Free and Flow;
 * - carried to another side it stands there for both; let go on the card it goes in the pill; a side it has no room on
 *   takes nothing; the arrow keys move it; a viewer can only read;
 * - pressed, the card's thread opens in its place; a person's own note on a spot of the card is written from its menu;
 * - at 60 % its words are still 11 px or more on the screen; far out it is a dot on the card's edge;
 * - Agents' marks off takes the agents' away and moves no card;
 * - the build, watched, brings each beside its card as it was written;
 * - with MARGIN_PERF=1: 250 cards pan and zoom with 80 standing notes as they do with the same 80 in their pills.
 */

import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, frame, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-23_margin-notes";
type Side = "left" | "right" | "above" | "below";

const mn = (p: Page, id: string) => p.locator(`[data-margin-stand="${id}"]`);
const slot = (p: Page, id: string) => p.locator(`.obj-slot[data-obj-id="${id}"]`);
const sideOf = (p: Page, id: string) => mn(p, id).getAttribute("data-side");
const cardPlaces = (p: Page) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>(".obj-slot[data-obj-id]")].map((e) => [e.dataset.objId!, [Math.round(e.offsetLeft), Math.round(e.offsetTop), e.style.transform]])));

/** the words of every standing note clear of every card and of each other, on the screen */
const covered = (p: Page) =>
  p.evaluate(() => {
    const box = (e: Element) => e.getBoundingClientRect();
    const hit = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const notes = [...document.querySelectorAll(".mn-note")];
    const cards = [...document.querySelectorAll(".obj-slot :is(.frame-card, .table-card, .map-card)")];
    const out: string[] = [];
    notes.forEach((n, i) => {
      for (const part of n.children) {
        for (const c of cards) if (hit(box(part), box(c))) out.push(`${n.textContent} over a card`);
        for (const o of notes.slice(i + 1)) for (const q of o.children) if (hit(box(part), box(q))) out.push(`${n.textContent} over ${o.textContent}`);
      }
      if (n.querySelector(".mn-words")!.scrollHeight > n.querySelector<HTMLElement>(".mn-words")!.offsetHeight + 1) out.push(`cut: ${n.textContent}`);
    });
    return out;
  });

async function carry(p: Page, note: Locator, to: { x: number; y: number }, during?: () => Promise<void>) {
  const b = (await note.locator(".mn-words").boundingBox())!;
  await p.mouse.move(b.x + 20, b.y + 8);
  await p.mouse.down();
  await p.mouse.move(b.x + 40, b.y + 20, { steps: 4 });
  await p.mouse.move(to.x, to.y, { steps: 10 });
  await during?.();
  await p.mouse.up();
  await settle(p, 500);
}

test("notes stand beside their cards: two people, sides, the pill, a viewer, thread, far out, marks off, the build", async ({ browser }) => {
  test.setTimeout(240_000);
  mkdirSync(SHOTS, { recursive: true });
  const ada = await person(browser, "Ada Rowe", "ada-margin@normal.dev", "company", { colorScheme: "light", deviceScaleFactor: 2 });
  const board = ((await (await ada.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Margin ${Date.now().toString(36)}` } })).json()) as { id: string }).id;
  const token = ((await (await ada.context.request.post(`${CLIENT}/api/agent/token`)).json()) as { token: string }).token;
  const tool = async (name: string, data: object, as = "Wren") => {
    const r = await ada.context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}?as=${as}`, { data, headers: { authorization: `Bearer ${token}` } });
    expect(r.ok(), `${name}: ${await r.text()}`).toBe(true);
    return ((await r.json()) as { result: { id: string; beside?: string } }).result;
  };
  const section = (await tool("add_section", { name: "Bracket" })).id;
  const plan = (await tool("add_note", { section, title: "Order of work", markdown: "Cut, weld, ream, paint. The two bores are finished last." })).id;
  const a = (await tool("leave_note", { card: plan, text: "Ream both bores after welding, not before. The plate pulls about 0.2 mm across the pair.", side: "right", at: { x: 0.5, y: 0.4 }, request_id: "a" })).id;
  // made after the note, so it finds a place clear of it
  const table = (await tool("add_table", { section, name: "Parts", columns: ["Part", "Qty"], rows: [["Plate", 1], ["Boss", 2], ["Pin", 2]] })).id;
  const b = (await tool("leave_note", { card: table, text: "Six millimetres here is enough. I checked it at twice the load.", beside: true, request_id: "b" }, "Kestrel")).id;
  const pilled = (await tool("leave_note", { card: plan, text: "Read against the drawing.", request_id: "c" })).id;

  await ada.page.goto(`/?board=${board}`);
  await waitLive(ada.page);
  const ben = await person(browser, "Ben Okafor", "ben-margin@normal.dev", board, { colorScheme: "dark" });
  await frame(ada.page, "section", section);
  await frame(ben.page, "section", section);
  const p = ada.page;

  await test.step("both see them, each with its writer, clear of everything", async () => {
    for (const w of [p, ben.page]) {
      await expect(mn(w, a)).toHaveCount(1);
      await expect(mn(w, b)).toHaveCount(1);
      await expect(mn(w, pilled)).toHaveCount(0);
      await expect(mn(w, a).locator(".mn-name")).toHaveText("Wren");
      await expect(mn(w, b).locator(".mn-name")).toHaveText("Kestrel");
      expect(await covered(w)).toEqual([]);
    }
    expect(await sideOf(p, a)).toBe("right");
    await expect(slot(p, plan).locator(".cn-pill .cn-count")).toHaveText("1");
    // the line ends on the place it points at
    const off = () =>
      slot(p, plan).evaluate((el, id) => {
        const end = el.querySelector(`[data-margin-stand="${id}"] .mn-end`)!.getBoundingClientRect();
        const card = el.querySelector(".frame-card")!.getBoundingClientRect();
        return Math.hypot(end.x + end.width / 2 - (card.x + card.width * 0.5), end.y + end.height / 2 - (card.y + card.height * 0.4));
      }, a);
    await expect.poll(off).toBeLessThan(3);
    await settle(p, 600);
    expect(await off()).toBeLessThan(3);
    await p.screenshot({ path: test.info().outputPath("grid-day.png") });
    await ben.page.screenshot({ path: `${SHOTS}/02_grid-night.jpg`, type: "jpeg", quality: 80 });
  });

  await test.step("Free and Flow", async () => {
    for (const mode of ["free", "flow", "grid"]) {
      await tool("arrange_section", { section, mode });
      await settle(p, 1200);
      await expect(mn(p, a)).toHaveCount(1);
      await expect(mn(p, b)).toHaveCount(1);
      expect(await covered(p), mode).toEqual([]);
      await p.screenshot({ path: test.info().outputPath(`mode-${mode}.png`) });
    }
  });

  await test.step("carried to another side, to the pill, and by the keys", async () => {
    await frame(p, "section", section);
    const places = await cardPlaces(p);
    const card = (await slot(p, plan).locator(".frame-card").boundingBox())!;
    await carry(p, mn(p, a), { x: card.x + card.width / 2, y: card.y + card.height + 60 }, () => p.screenshot({ path: test.info().outputPath("carried.png") }).then(() => {}));
    expect(await sideOf(p, a)).toBe("below");
    await expect(mn(ben.page, a)).toHaveAttribute("data-side", "below");
    expect(await covered(p)).toEqual([]);
    await expect(p.locator(".cn-thread")).toHaveCount(0);
    await mn(p, a).locator(".mn-note").focus();
    await p.keyboard.press("ArrowRight");
    await expect(mn(p, a)).toHaveAttribute("data-side", "right" satisfies Side);
    await carry(p, mn(p, a), { x: card.x + card.width / 2, y: card.y + card.height / 2 });
    await expect(mn(p, a)).toHaveCount(0);
    await expect(mn(ben.page, a)).toHaveCount(0);
    await expect(slot(p, plan).locator(".cn-pill .cn-count")).toHaveText("2");
    expect(await cardPlaces(p), "no card moved").toEqual(places);
    // back out from the thread
    await slot(p, plan).locator(".frame-card").hover();
    await slot(p, plan).locator(".cn-pill").click();
    const row = p.locator(`.cn-note:has-text("Ream both bores")`);
    await row.hover();
    await row.locator('[data-margin-beside="on"]').click();
    await expect(mn(p, a)).toHaveCount(1);
    await p.keyboard.press("Escape");
  });

  await test.step("pressed, its thread opens in its place", async () => {
    await mn(p, a).locator(".mn-words").click();
    const thread = p.locator(".cn.is-beside .cn-thread");
    await expect(thread).toBeVisible();
    await settle(p, 500);
    await p.screenshot({ path: `${SHOTS}/03_thread-day.jpg`, type: "jpeg", quality: 60 });
    await p.keyboard.press("Escape");
    await expect(thread).toHaveCount(0);
  });

  const mine = "The bores want a 0.02 fit, not 0.05.";
  await test.step("a person's note on a spot of the card", async () => {
    const card = (await slot(ben.page, table).locator(".table-card").boundingBox())!;
    await ben.page.mouse.click(card.x + card.width * 0.4, card.y + 12, { button: "right" });
    await ben.page.locator(".context-menu").getByText("Note this spot…").click();
    await expect(ben.page.locator("[data-margin-point]")).toHaveCount(1);
    await ben.page.keyboard.type(mine);
    await ben.page.keyboard.press("Enter");
    const stood = p.locator(".mn", { hasText: mine });
    await expect(stood).toHaveCount(1);
    await expect(stood.locator(".mn-name")).toHaveText("Ben Okafor");
    await settle(p, 700);
    expect(await covered(p)).toEqual([]);
  });

  await test.step("a viewer reads, and moves nothing", async () => {
    const vic = await person(browser, "Vic Stone", "vic-margin@normal.dev", "company", { colorScheme: "light" });
    const me = (await (await vic.context.request.get(`${CLIENT}/api/me`)).json()) as { user: { id: string } };
    const admin = await person(browser, "Admin", "admin@normal.dev");
    expect((await admin.context.request.post(`${CLIENT}/api/boards/${board}/people`, { data: { userId: me.user.id, role: "viewer" } })).ok()).toBe(true);
    await admin.context.close();
    await vic.page.goto(`/?board=${board}`);
    await waitLive(vic.page);
    await frame(vic.page, "section", section);
    const was = await sideOf(vic.page, a);
    const card = (await slot(vic.page, plan).locator(".frame-card").boundingBox())!;
    await carry(vic.page, mn(vic.page, a), { x: card.x + card.width / 2, y: card.y + card.height / 2 });
    await expect(mn(vic.page, a)).toHaveAttribute("data-side", was!);
    await mn(vic.page, a).locator(".mn-note").click({ button: "right" });
    await expect(vic.page.locator(".context-menu")).toContainText("Open its thread");
    await expect(vic.page.locator(".context-menu")).not.toContainText("pill");
    await vic.context.close();
  });

  await test.step("marks off takes the agents' away and moves nothing", async () => {
    const places = await cardPlaces(p);
    await p.mouse.click(4, 450);
    await p.keyboard.press("Control+i");
    await p.locator('[data-trail-switch="off"]').click();
    await expect(mn(p, a)).toHaveCount(0);
    await expect(p.locator(".mn", { hasText: mine })).toHaveCount(1);
    expect(await cardPlaces(p)).toEqual(places);
    await p.locator('[data-trail-switch="on"]').click();
    await expect(mn(p, a)).toHaveCount(1);
    await p.keyboard.press("Control+i");
  });

  await test.step("readable at 60 %, a dot far out", async () => {
    await frame(p, "section", section);
    const drawn = () => mn(p, a).locator(".mn-note").evaluate((el) => ({ scale: el.getBoundingClientRect().width / (el as HTMLElement).offsetWidth, px: parseFloat(getComputedStyle(el.querySelector(".mn-words")!).fontSize), shown: getComputedStyle(el).opacity }));
    await p.mouse.move(720, 450);
    let seen = await drawn();
    const at: Array<[string, string]> = [];
    for (let i = 0; i < 80 && seen.scale > 0.3; i++) {
      await p.keyboard.down("Control");
      await p.mouse.wheel(0, 12);
      await p.keyboard.up("Control");
      await settle(p, 60);
      seen = await drawn();
      at.push([seen.scale.toFixed(2), (seen.scale * seen.px).toFixed(1)]);
      if (seen.scale >= 0.6) expect(seen.scale * seen.px, `at ${seen.scale.toFixed(2)}`).toBeGreaterThan(10.9);
    }
    console.log("scale and size of the words on the screen:", at.map((x) => x.join(" → ")).join(", "));
    await settle(p, 600);
    expect(await mn(p, a).evaluate((el) => [getComputedStyle(el.querySelector(".mn-note")!).opacity, getComputedStyle(el.querySelector(".mn-far")!).opacity])).toEqual(["0", "1"]);
    await p.screenshot({ path: test.info().outputPath("far.png") });
  });

  await test.step("the build, watched, brings each as it was written", async () => {
    await p.goto(`/?board=${board}&watch=build&minutes=0.5`);
    await waitLive(p);
    await expect(p.locator("body.is-watching")).toHaveCount(1, { timeout: 15_000 });
    const seen = await p.evaluate(async ([note, card]) => {
      const vis = (q: string) => [...document.querySelectorAll(q)].some((e) => (e as HTMLElement).checkVisibility?.({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0);
      const first: Record<string, number> = {};
      const pills: number[] = [];
      const t0 = performance.now();
      while (performance.now() - t0 < 60_000 && !first.note) {
        const now = performance.now() - t0;
        if (vis(`.obj-slot[data-obj-id="${card}"], [data-rp-obj="${card}"]`)) first.card ??= now;
        if (vis(`[data-margin-stand="${note}"]`)) first.note ??= now;
        if (vis(".trail-chip")) pills.push(now);
        await new Promise((r) => setTimeout(r, 50));
      }
      return { ...first, chips: pills.length };
    }, [a, plan] as const) as { card?: number; note?: number; chips: number };
    console.log("the build:", JSON.stringify(seen));
    expect(seen.card).toBeDefined();
    expect(seen.note).toBeGreaterThan(seen.card!);
    expect(seen.chips).toBe(0);
    // never drawn as cards of their own
    await expect(p.locator(`[data-rp-obj="${a}"], .obj-slot[data-obj-id="${a}"]`)).toHaveCount(0);
    await settle(p, 900);
    await p.screenshot({ path: `${SHOTS}/04_build-watched-day.jpg`, type: "jpeg", quality: 60 });
  });
  await ada.context.close();
  await ben.context.close();
});

for (const scheme of ["light", "dark"] as const)
  test(`the specimen on #/design, ${scheme}`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const { context, page: p } = await person(browser, "Ada Rowe", "ada-margin@normal.dev", "company", { colorScheme: scheme, viewport: { width: 1500, height: 1500 } });
    await p.goto("/#/design");
    const demo = p.locator("[data-margin-demo]");
    await demo.waitFor({ timeout: 60_000 });
    expect(await demo.locator(".mn").count()).toBeGreaterThanOrEqual(12);
    await expect(demo.locator("[data-mn-demo^='No room'] .mn")).toHaveCount(0);
    await expect(demo.locator("[data-mn-demo^='No room'] .cn-count")).toHaveText("2");
    await p.addStyleTag({ content: "[data-margin-demo]{position:fixed!important;inset:0;z-index:99999;background:var(--color-abyss);padding:24px;overflow:auto}" });
    await settle(p, 1000);
    await p.screenshot({ path: `${SHOTS}/01_specimen-${scheme}.jpg`, type: "jpeg", quality: 82, clip: { x: 0, y: 0, width: 1180, height: 1500 } });
    await context.close();
  });

test("250 cards with 80 standing notes pan and zoom as they do with the notes in the pill", async ({ browser }) => {
  test.skip(!process.env.MARGIN_PERF, "MARGIN_PERF=1 runs it");
  test.setTimeout(400_000);
  const { context, page: p } = await person(browser, "Ada Rowe", "ada-margin@normal.dev", "company", { colorScheme: "light" });
  const grids: Record<string, string> = {};
  for (const kind of ["pill", "beside"]) {
    const board = ((await (await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Many ${kind}` } })).json()) as { id: string }).id;
    const tool = async (name: string, data: object) => {
      const r = await context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
      expect(r.ok(), `${name}: ${await r.text()}`).toBe(true);
      return ((await r.json()) as { result: { id: string } }).result.id;
    };
    for (let s = 0; s < 10; s++) {
      const section = await tool("add_section", { name: `Part ${s + 1}` });
      for (let i = 0; i < 25; i++) {
        const card = await tool("add_note", { section, title: `Card ${i + 1}`, markdown: "Cut, weld, ream, paint." });
        if (i % 3 === 0 && i < 24) await tool("leave_note", { card, text: "The plate pulls about 0.2 mm across the pair, so ream after welding.", beside: kind === "beside", request_id: `${kind}-${s}-${i}` });
      }
    }
    grids[kind] = board;
  }
  const cdp = await context.newCDPSession(p);
  await cdp.send("Performance.enable");
  const metrics = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const out: Record<string, Record<string, number[]>> = {};
  // turn about, so neither has the warmer or the quieter half of the run
  for (const kind of ["pill", "beside", "beside", "pill", "pill", "beside"]) {
    await p.goto(`/?board=${grids[kind]}`);
    await waitLive(p);
    await frame(p, "all");
    await settle(p, 2500);
    const standing = await p.locator("[data-margin-stand]").count();
    await p.mouse.move(720, 450);
    for (const move of ["pan", "zoom"]) {
      await p.evaluate(() => {
        const w = window as unknown as { __f: number[]; __on: boolean };
        w.__f = [];
        w.__on = true;
        let was = performance.now();
        const tick = (t: number) => (w.__f.push(t - was), (was = t), w.__on && requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      });
      const before = await metrics();
      if (move === "zoom") await p.keyboard.down("Control");
      for (let i = 0; i < 120; i++) await p.mouse.wheel(move === "pan" ? (i % 60 < 30 ? 16 : -16) : 0, move === "pan" ? 0 : i < 60 ? -8 : 8);
      if (move === "zoom") await p.keyboard.up("Control");
      const after = await metrics();
      const f = await p.evaluate(() => {
        const w = window as unknown as { __f: number[]; __on: boolean };
        w.__on = false;
        return w.__f.slice(2).sort((a, b) => a - b);
      });
      const row = { p50: f[f.length >> 1], p95: f[Math.floor(f.length * 0.95)], layoutsPerFrame: (after.LayoutCount - before.LayoutCount) / f.length, scriptMsPerFrame: ((after.ScriptDuration - before.ScriptDuration) * 1000) / f.length, styleAndLayoutMsPerFrame: ((after.RecalcStyleDuration - before.RecalcStyleDuration + after.LayoutDuration - before.LayoutDuration) * 1000) / f.length, standing };
      for (const [k, v] of Object.entries(row)) ((out[`${move} ${kind}`] ??= {})[k] ??= []).push(Math.round(v * 100) / 100);
    }
  }
  console.log(JSON.stringify(out, null, 1).replace(/\n {3}/g, " ").replace(/\n {2}\]/g, "]"));
  expect(out["pan beside"].standing[0]).toBeGreaterThan(40);
  const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
  for (const move of ["pan", "zoom"]) expect(mid(out[`${move} beside`].p95), move).toBeLessThan(mid(out[`${move} pill`].p95) * 1.25 + 4);
  await context.close();
});
