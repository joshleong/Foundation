/**
 * The change of detail and of size as it is seen (lib/farDetail.ts, components/Settle.tsx; 2026-12-23, Josh: "Zooming
 * and reformatting size could be smoother, perhaps a cross fade"): crossing the threshold a table goes
 * from its page to its marks (src/ink) and is there on every frame, no card changes size for it, and with less motion
 * asked for there is no fade. A card that snaps, folds or lays out anew shows its look before fading over the new one, and leaves nothing.
 *
 *   npm run e2e -w @foundation/client -- zoom-fade
 */

import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { CLIENT, frame, person, settle, waitLive } from "./helpers";

const KEPT = JSON.parse(readFileSync(new URL("../../../docs/grids/factory-line.grid.json", import.meta.url), "utf8"));

async function grid(browser: Parameters<typeof person>[0], tag: string, options = {}) {
  const { context, page } = await person(browser, "Ada Fade", `ada-fade-${tag}@normal.dev`, "company", options);
  const made = await context.request.post(`${CLIENT}/api/grids`, { data: { grid: KEPT, name: `Fade ${tag}`, request_id: `fade-${tag}-${Date.now()}` } });
  expect(made.ok(), await made.text()).toBe(true);
  await page.goto(`/?board=${((await made.json()) as { board: string }).board}`);
  await waitLive(page);
  await settle(page, 1500);
  return { context, page };
}

/** the camera, sent to a scale with the first section at the top left */
const view = (page: Page, scale: number) =>
  page.evaluate((s) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "view", x: 40, y: 80, scale: s, nonce: Math.random() } }), scale);

type Look = { t: number; turn: string; far: boolean; ink: number; drawn: boolean; name: number; w: number; h: number };
/** the first section, looked at on every frame until it has been far, and at rest, for `ms` */
const film = (page: Page, ms: number) =>
  page.evaluate((ms) => new Promise<Look[]>((done) => {
    const sec = document.querySelector<HTMLElement>(".section-card[data-section-id]")!;
    const sheet = sec.querySelector<HTMLElement>(".sheet")!;
    const name = sec.querySelector<HTMLElement>(".section-name")!;
    const out: Look[] = [];
    const t0 = performance.now();
    let rest = 0;
    const look = () => {
      const t = performance.now() - t0;
      if (sec.dataset.far !== "1" || sec.dataset.farTurn) rest = t;
      out.push({ t, turn: sec.dataset.farTurn ?? "", far: sec.dataset.far === "1", ink: Math.max(Number(getComputedStyle(sheet).opacity), sheet.previousElementSibling?.matches("canvas.ink[data-shown]") ? 1 : 0), drawn: sheet.hasAttribute("data-inked"), name: parseFloat(getComputedStyle(name).fontSize), w: sheet.offsetWidth, h: sheet.offsetHeight });
      if (t - rest < ms && t < 20_000) requestAnimationFrame(look);
      else done(out);
    };
    look();
  }), ms);

test("across the threshold a table is there on every frame, and nothing changes size", async ({ browser }) => {
  const { context, page } = await grid(browser, "turn");
  await view(page, 0.75);
  await settle(page, 1500);
  const seen = film(page, 1000);
  await view(page, 0.4);
  const f = await seen;
  expect(f[0].far).toBe(false);
  const end = f.at(-1)!;
  expect(end).toMatchObject({ far: true, turn: "", drawn: true });
  // its page or its marks, never neither: they show the same words in the same places
  expect(Math.min(...f.map((x) => x.ink)), "it never fades out").toBe(1);
  expect(f.filter((x, i) => i && x.drawn !== f[i - 1].drawn).length, "it is handed over once").toBe(1);
  expect(f.filter((x, i) => i && x.far !== f[i - 1].far).length, "it turns once").toBe(1);
  expect(new Set(f.map((x) => `${x.w}×${x.h}`)).size, "no cell changes size").toBe(1);
  // the section's name grows there, and never shrinks on the way
  expect(end.name).toBeGreaterThan(f[0].name * 1.6);
  for (let i = 1; i < f.length; i++) expect(f[i].name).toBeGreaterThanOrEqual(f[i - 1].name - 0.01);
  // and back: the page draws it again
  await view(page, 0.9);
  await expect(page.locator(".section-card[data-section-id]").first().locator("[data-inked]")).toHaveCount(0);
  await expect(page.locator(".section-card[data-section-id]").first()).not.toHaveAttribute("data-far");
  await context.close();
});

test("with less motion asked for, it changes at once and nothing is left over", async ({ browser }) => {
  const { context, page } = await grid(browser, "calm", { reducedMotion: "reduce" });
  await view(page, 0.75);
  await settle(page, 800);
  const seen = film(page, 600);
  await view(page, 0.4);
  const f = await seen;
  expect(f.at(-1)!.far).toBe(true);
  expect(f.some((x) => x.turn !== ""), "no fade").toBe(false);
  expect(f.filter((x) => x.ink !== 1), "it is there on every frame").toEqual([]);
  const ghosts = watchGhosts(page, 500);
  await page.evaluate(() => {
    const f = (window as unknown as { __foundation: { setSectionMode(id: string, m: string): void } }).__foundation;
    f.setSectionMode(document.querySelector<HTMLElement>(".section-card[data-section-id]")!.dataset.sectionId!, "flow");
  });
  expect((await ghosts).most).toBe(0);
  await context.close();
});

/** the looks that are fading, watched on every frame: how many at once, and how many are left */
const watchGhosts = (page: Page, ms: number) =>
  page.evaluate((ms) => new Promise<{ most: number; left: number; named: number }>((done) => {
    const t0 = performance.now();
    let most = 0;
    let named = 0;
    const look = () => {
      const g = document.querySelectorAll(".settle-ghost");
      most = Math.max(most, g.length);
      named += document.querySelectorAll(".settle-ghost [id], .settle-ghost [data-obj-id], .settle-ghost iframe[src], .settle-ghost:not([inert])").length;
      if (performance.now() - t0 < ms) requestAnimationFrame(look);
      else done({ most, left: g.length, named });
    };
    look();
  }), ms);

test("a card that snaps, folds or lays out anew settles with its look before fading over it", async ({ browser }) => {
  const { context, page } = await grid(browser, "settle");
  const sec = await page.evaluate(() => document.querySelectorAll<HTMLElement>(".section-card[data-section-id]")[1].dataset.sectionId!);
  await frame(page, "section", sec);
  const mode = async (m: string) => {
    const g = watchGhosts(page, 1200);
    await page.evaluate(([id, m]) => (window as unknown as { __foundation: { setSectionMode(id: string, m: string): void } }).__foundation.setSectionMode(id, m), [sec, m] as const);
    return g;
  };
  const cards = await page.locator(`.section-card[data-section-id="${sec}"] .obj-slot`).count();
  // into a Flow each card is made anew in its scroller: every one keeps its look
  const flow = await mode("flow");
  expect(flow.most, "every card that was seen").toBe(cards);
  expect(flow).toMatchObject({ left: 0, named: 0 });
  const back = await mode("grid");
  expect(back.most).toBeGreaterThan(0);
  expect(back.left).toBe(0);
  await settle(page, 600);

  // pulled by its corner a note follows the hand; let go, it snaps to its cells
  const slot = page.locator(`.section-card[data-section-id="${sec}"] .obj-slot:has(.note-card)`).first();
  const at = (await slot.locator(".map-resize").first().boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  const pulled = watchGhosts(page, 500);
  for (let i = 1; i <= 20; i++) await page.mouse.move(at.x + i * 4, at.y + i * 3);
  expect((await pulled).most, "nothing lags behind the hand").toBe(0);
  const snapped = watchGhosts(page, 1200);
  await page.mouse.up();
  expect(await snapped).toMatchObject({ most: 1, left: 0 });

  // minimized and brought back, by the card's own menu
  const id = await slot.getAttribute("data-obj-id");
  // (drawn small, a card's name stands over its bar, which rests: its menu is opened from close by)
  await frame(page, "object", id!);
  const fold = watchGhosts(page, 2500);
  await slot.locator(".frame-header > .grip").click();
  await slot.locator("[data-card-more]").click();
  await page.locator(".context-menu").getByRole("button", { name: /minimi[sz]e/i }).click();
  expect(await fold).toMatchObject({ left: 0 });
  await expect(page.locator(`[data-obj-id="${id}"] .frame-anchor`)).toHaveClass(/is-folded/);
  await expect(page.locator(".settle-ghost")).toHaveCount(0);
  await context.close();
});

test("the specimens on the design page turn and settle", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada Fade", "ada-fade-design@normal.dev");
  await page.goto("/#/design");
  // (the design page is long: a loaded machine takes a while to hold it still)
  page.setDefaultTimeout(30_000);
  const turn = page.locator("[data-turn-demo]");
  await turn.getByRole("button", { name: "Zoom out" }).click();
  await expect(turn.locator('[data-far="1"]')).toHaveCount(1);
  await expect(turn.locator("[data-far-turn]")).toHaveCount(0);
  await turn.getByRole("button", { name: "Zoom in" }).click();
  await expect(turn.locator("[data-far]")).toHaveCount(0);
  const g = watchGhosts(page, 1500);
  await page.locator("[data-settle-demo]").getByRole("button", { name: "Wide" }).click();
  expect(await g).toMatchObject({ most: 1, left: 0 });
  await context.close();
});
