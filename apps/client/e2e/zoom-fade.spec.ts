/**
 * The change of detail and of size as it is seen (lib/farDetail.ts, components/Settle.tsx; 2026-12-23, Josh: "Zooming
 * and reformatting size could be smoother, perhaps a cross fade"): crossing the threshold the words fade out and the
 * bars in, turned back on the way it fades back, no card changes size for it, and with less motion asked for it is at
 * once. A card that snaps, folds or lays out anew shows its look before fading over the new one, and leaves nothing.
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

type Look = { t: number; turn: string; far: boolean; ink: number; name: number; w: number; h: number };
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
      out.push({ t, turn: sec.dataset.farTurn ?? "", far: sec.dataset.far === "1", ink: Number(getComputedStyle(sheet).opacity), name: parseFloat(getComputedStyle(name).fontSize), w: sheet.offsetWidth, h: sheet.offsetHeight });
      if (t - rest < ms && t < 20_000) requestAnimationFrame(look);
      else done(out);
    };
    look();
  }), ms);

test("across the threshold the words fade out and the bars in, and nothing changes size", async ({ browser }) => {
  const { context, page } = await grid(browser, "turn");
  await view(page, 0.75);
  await settle(page, 1500);
  const seen = film(page, 1000);
  await view(page, 0.4);
  const f = await seen;
  expect(f[0].far).toBe(false);
  const end = f.at(-1)!;
  expect(end).toMatchObject({ far: true, turn: "", ink: 1 });
  const flip = f.findIndex((x) => x.far);
  expect(f.slice(0, flip).some((x) => x.turn === "out"), "its words go first").toBe(true);
  // (0 at 60 frames a second; a software renderer draws a frame or two in that time)
  expect(f[flip].ink, "the look changes once they have gone").toBeLessThan(0.35);
  expect(f.filter((x, i) => i && x.far !== f[i - 1].far).length, "it turns once").toBe(1);
  expect(new Set(f.map((x) => `${x.w}×${x.h}`)).size, "no cell changes size").toBe(1);
  // the section's name grows there, and never shrinks on the way
  expect(end.name).toBeGreaterThan(f[0].name * 1.6);
  for (let i = 1; i < f.length; i++) expect(f[i].name).toBeGreaterThanOrEqual(f[i - 1].name - 0.01);
  await context.close();
});

test("turned back on the way, the words fade back from where they are", async ({ browser }) => {
  const { context, page } = await grid(browser, "back");
  await view(page, 0.75);
  await settle(page, 1500);
  // the section is asked for its bars, and for its words again before they have gone
  const seen = await page.evaluate(() => new Promise<{ far: boolean; low: number; back: number[] }>((done) => {
    const sec = document.querySelector<HTMLElement>(".section-card[data-section-id]")!;
    const sheet = sec.querySelector<HTMLElement>(".sheet")!;
    const go = (scale: number) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "view", x: 40, y: 80, scale, nonce: Math.random() } });
    const ink = () => Number(getComputedStyle(sheet).opacity);
    let far = false;
    new MutationObserver(() => {
      far ||= sec.dataset.far === "1";
      if (sec.dataset.farTurn !== "out" || low < 1) return;
      const t0 = performance.now();
      const wait = () => (performance.now() - t0 < 30 ? requestAnimationFrame(wait) : turnBack());
      requestAnimationFrame(wait);
    }).observe(sec, { attributes: true });
    let low = 1;
    const back: number[] = [];
    const turnBack = () => {
      if (low < 1) return;
      low = Math.min(ink(), 0.999);
      go(0.75);
      const t0 = performance.now();
      const look = () => { back.push(ink()); const t = performance.now() - t0; if (t < 500 || ((sec.dataset.farTurn || ink() < 1) && t < 10_000)) requestAnimationFrame(look); else done({ far, low, back }); };
      requestAnimationFrame(look);
    };
    go(0.45);
  }));
  // (on a slow machine it may have turned already: then it turned back the same way, and still ends as it began)
  expect(seen.back.at(-1)).toBe(1);
  if (!seen.far) {
    const up = seen.back.slice(seen.back.indexOf(Math.min(...seen.back)));
    for (let i = 1; i < up.length; i++) expect(up[i], "once it comes back it only comes back").toBeGreaterThanOrEqual(up[i - 1] - 0.001);
  }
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
  expect(f.every((x) => x.ink === 1)).toBe(true);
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
