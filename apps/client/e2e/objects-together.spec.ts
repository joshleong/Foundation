/**
 * Working on objects together (2026-12-09, Josh): pictures stacked by dropping one on another, a picture's fit and
 * crop from its tray, who put a card on the grid (the server's word), a note left on one card, and an STL dropped
 * on a section that hosts a page.
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, frame, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-09_objects-together";
let page: Page;
let board = "";

test.describe.configure({ mode: "serial" });

type Media = { id: string; src: string; name: string; x: number; y: number; w: number; h: number; stack?: unknown[]; stackAt?: number; fit?: string; crop?: { x: number; y: number; w: number; h: number } };
const media = () => page.evaluate(() => Object.values((window as unknown as { __foundation: { getState(): { media: Record<string, unknown> } } }).__foundation.getState().media)) as Promise<Media[]>;
const placed = () => page.evaluate(() => (window as unknown as { __foundationBoard: () => { doc: { getMap(n: string): { toJSON(): Record<string, { by: string; name: string; at: number }> } } } }).__foundationBoard().doc.getMap("placed").toJSON());

/** a PNG made in the page (a flat colour with a lighter block), as bytes */
async function png(colour: string, w = 480, h = 320): Promise<Buffer> {
  const b64 = await page.evaluate(
    async ([c, w, h]) => {
      const cv = new OffscreenCanvas(w as number, h as number);
      const g = cv.getContext("2d")!;
      g.fillStyle = c as string;
      g.fillRect(0, 0, w as number, h as number);
      g.fillStyle = "#f6f3ec";
      g.fillRect(40, 40, (w as number) / 3, (h as number) / 3);
      const blob = await cv.convertToBlob({ type: "image/png" });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      for (const x of bytes) s += String.fromCharCode(x);
      return btoa(s);
    },
    [colour, w, h] as const,
  );
  return Buffer.from(b64, "base64");
}

/** a binary STL: a stepped block */
function stl(): Buffer {
  const tris: number[][] = [];
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    const p = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    for (const [a, b, c, d] of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]]) tris.push([...p[a], ...p[b], ...p[c]], [...p[a], ...p[c], ...p[d]]);
  };
  box(0, 0, 0, 60, 40, 10);
  box(10, 5, 10, 40, 35, 30);
  const b = Buffer.alloc(84 + tris.length * 50);
  b.writeUInt32LE(tris.length, 80);
  tris.forEach((t, i) => t.forEach((v, k) => b.writeFloatLE(v, 84 + i * 50 + 12 + k * 4)));
  return b;
}

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const p = await person(browser, "Ada Test", "ada-objects@normal.dev");
  page = p.page;
  const made = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Objects ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  await page.goto(`/?board=${board}`);
  await page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
});

test("two pictures put on the grid say who put them there, on the server's word", async () => {
  const input = page.locator('input[type="file"]').first();
  await input.setInputFiles({ name: "blue.png", mimeType: "image/png", buffer: await png("#325bb4") });
  await expect.poll(async () => (await media()).filter((m) => m.src.startsWith("/files/")).length, { timeout: 20_000 }).toBe(1);
  await input.setInputFiles({ name: "green.png", mimeType: "image/png", buffer: await png("#2e5d43", 400, 400) });
  await expect.poll(async () => (await media()).filter((m) => m.src.startsWith("/files/")).length, { timeout: 20_000 }).toBe(2);
  await frame(page, "all");
  const ms = await media();
  const who = await placed();
  for (const m of ms) expect(who[m.id]?.name, `${m.name} has who put it there`).toBe("Ada Test");
  // a page can't put a name there itself: the server puts its own back
  const forged = await page.evaluate((id) => {
    const map = (window as unknown as { __foundationBoard: () => { doc: { getMap(n: string): { set(k: string, v: unknown): void } } } }).__foundationBoard().doc.getMap("placed");
    map.set(id, { by: "someone-else", name: "Someone Else", at: 1 });
    return id;
  }, ms[0].id);
  await expect.poll(async () => (await placed())[forged]?.name, { timeout: 10_000 }).toBe("Ada Test");
  // the card's menu says it
  await page.locator(`[data-media-id="${ms[0].id}"]`).click({ button: "right" });
  await expect(page.locator(".context-menu .menu-item.disabled", { hasText: "Put here by" })).toContainText(/you|Ada Test/);
  await expect(page.locator(".context-menu").getByRole("button", { name: /Leave a note on this/ })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/01_put-here-by-night.png` });
  await page.keyboard.press("Escape");
  await expect(page.locator(".context-menu")).toHaveCount(0);
});

test("pictures dropped on another make a pile, each at its own tilt; its tray walks it, sets fit and crop; one is pulled off by hand, one taken out", async () => {
  // a third picture, so the pile has two under its top
  await page.locator('input[type="file"]').first().setInputFiles({ name: "amber.png", mimeType: "image/png", buffer: await png("#995c02", 440, 300) });
  await expect.poll(async () => (await media()).filter((x) => x.src.startsWith("/files/")).length, { timeout: 20_000 }).toBe(3);
  await frame(page, "all");
  const [a, b, c] = await media();
  const A = page.locator(`[data-media-id="${a.id}"] .frame-body`);
  const dropOn = async (id: string, shot?: string) => {
    const from = (await page.locator(`[data-media-id="${id}"] .frame-body`).boundingBox())!;
    const to = (await A.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 + 12, { steps: 4 });
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 14 });
    await expect(page.locator(`[data-media-id="${a.id}"].is-stack-target`)).toBeVisible();
    if (shot) await page.screenshot({ path: `${SHOTS}/${shot}.png` });
    await page.mouse.up();
  };
  await dropOn(b.id, "02_dropping-on-a-picture-night");
  await expect.poll(async () => (await media()).length).toBe(2);
  await page.mouse.move(2, 500);
  await settle(page, 500);
  await dropOn(c.id);
  await expect.poll(async () => (await media()).length).toBe(1);
  let m = (await media())[0];
  expect(m.id).toBe(a.id);
  expect(m.stack?.length).toBe(2);
  await expect(page.locator(`[data-media-id="${a.id}"] .media-stack-count`)).toBeVisible();
  await page.mouse.move(2, 500);
  await settle(page, 900);
  // at rest it is a pile: the two pictures under the top one, each itself, each turned a little its own way
  const pile = page.locator(`[data-media-id="${a.id}"] .media-pile > i`);
  await expect(pile).toHaveCount(2);
  const tilts = await pile.evaluateAll((els) => els.map((el) => getComputedStyle(el).rotate));
  expect(tilts.every((t) => t !== "none" && t !== "0deg"), `tilted: ${tilts}`).toBe(true);
  expect(new Set(tilts).size, "no two alike").toBe(2);
  await expect(pile.first().locator("img")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/03_stack-at-rest-night.png` });
  await page.evaluate((id) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), a.id);
  await settle(page, 1400);
  await page.mouse.move(2, 500);
  await settle(page, 700);
  await page.screenshot({ path: `${SHOTS}/03b_pile-close-up-night.png` });
  await frame(page, "all");

  // a pile has no bar, no line and no rim: its menu floats under it (2026-12-09), there under the pointer
  await expect(page.locator(`[data-media-id="${a.id}"] .frame-tray`)).toHaveCount(0);
  const tray = page.locator(`[data-media-id="${a.id}"] .frame-header`);
  await A.hover();
  await expect(tray).toHaveCSS("visibility", "visible");
  await expect(tray.locator('[data-media-tray="stack"]')).toBeVisible();
  const [mb, pb] = [(await tray.boundingBox())!, (await A.boundingBox())!];
  expect(mb.y, "under the pile, clear of it").toBeGreaterThan(pb.y + pb.height + 8);
  expect(Math.abs(mb.x + mb.width / 2 - (pb.x + pb.width / 2)), "centred on it").toBeLessThan(4);
  expect(await page.locator(`[data-media-id="${a.id}"] .frame-card`).evaluate((el) => getComputedStyle(el, "::before").boxShadow), "no rim round a pile").not.toMatch(/ 4px /);
  await settle(page, 500);
  await page.screenshot({ path: `${SHOTS}/04_stack-tray-night.png` });
  // close up, as it is worked on: the bar above with the stack's place, one line of small buttons below
  await page.evaluate((id) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), a.id);
  await settle(page, 1400);
  await A.hover();
  await settle(page, 600);
  await page.screenshot({ path: `${SHOTS}/04b_stack-chrome-close-up-night.png` });
  await frame(page, "all");
  await A.hover();
  await settle(page, 500);
  // one line, a note's line's height; which picture shows is on it too
  expect((await tray.boundingBox())!.height).toBeLessThan(48);
  const bar = tray;
  await expect(bar.locator("[data-media-at]")).toHaveText(/of 3/);
  const at0 = (await media())[0].stackAt ?? 0;
  await bar.locator('[data-media-act="next"]').click();
  await expect.poll(async () => (await media())[0].stackAt ?? 0).not.toBe(at0);
  await tray.locator('[data-media-fit="contain"]').click();
  // crop: pull the bottom-right grip in, and keep it
  await tray.locator('[data-media-act="crop"]').click();
  const grip = page.locator(`[data-media-id="${a.id}"] [data-crop-grip="se"]`);
  await expect(grip).toBeVisible();
  const g = (await grip.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x - 60, g.y - 40, { steps: 8 });
  await page.screenshot({ path: `${SHOTS}/05_cropping-night.png` });
  await page.mouse.up();
  await page.locator(`[data-media-id="${a.id}"] [data-media-act="crop-done"]`).click();
  await settle(page, 400);
  m = (await media())[0];
  const shown = (m.stackAt ?? 0) === 0 ? m : (m.stack as Array<{ fit?: string; crop?: { w: number; h: number } }>)[(m.stackAt ?? 0) - 1];
  expect(shown.crop && shown.crop.w < 1 && shown.crop.h < 1).toBeTruthy();
  await page.screenshot({ path: `${SHOTS}/06_cropped-night.png` });
  // the bar is the pile's handle: it moves all of it
  await A.hover();
  await settle(page, 400);

  const hb = (await bar.locator(".grip").boundingBox())!;
  const was = (await media())[0];
  await page.mouse.move(hb.x + 4, hb.y + hb.height / 2);
  await page.mouse.down();
  await page.mouse.move(hb.x + 64, hb.y + 40, { steps: 8 });
  await page.mouse.up();
  // it stays with the pile it was moved with, and while the pile is the card that's held
  await page.mouse.move(2, 500);
  await settle(page, 700);
  await expect(tray).toHaveCSS("visibility", "visible");
  const [mb2, pb2] = [(await tray.boundingBox())!, (await A.boundingBox())!];
  expect(Math.abs(mb2.x + mb2.width / 2 - (pb2.x + pb2.width / 2)), "it followed the pile").toBeLessThan(4);
  await page.screenshot({ path: `${SHOTS}/06a_menu-follows-the-pile-night.png` });
  await settle(page, 600);
  m = (await media())[0];
  expect((await media()).length, "still one card").toBe(1);
  expect(m.stack?.length, "all three went with it").toBe(2);
  expect(Math.hypot(m.x - was.x, m.y - was.y), "and it moved").toBeGreaterThan(20);
  // a drag on its face lifts the top picture off: it follows the pointer, the pile showing where it lay
  const face = (await A.boundingBox())!;
  await page.mouse.move(face.x + face.width / 2, face.y + face.height / 2);
  await page.mouse.down();
  await page.mouse.move(face.x + face.width / 2 + 20, face.y + face.height / 2 + 20, { steps: 4 });
  await page.mouse.move(face.x + face.width + 160, face.y + face.height / 2 + 60, { steps: 12 });
  await expect(page.locator(".media-peel")).toBeVisible();
  await expect(page.locator(`[data-media-id="${a.id}"] .media-host`)).toHaveClass(/is-peeled/);
  await page.screenshot({ path: `${SHOTS}/06b_pulling-one-off-night.png` });
  await page.mouse.up();
  await expect(page.locator(".media-peel")).toHaveCount(0);
  await expect.poll(async () => (await media()).length).toBe(2);
  const [pileNow, off] = [(await media()).find((x) => x.id === a.id)!, (await media()).find((x) => x.id !== a.id)!];
  expect(pileNow.stack?.length).toBe(1);
  expect((off as unknown as { float: boolean }).float, "put down where it was let go").toBe(true);
  expect(off.x).toBeGreaterThan(pileNow.x + 40);
  await page.mouse.move(2, 500);
  await settle(page, 600);
  await page.screenshot({ path: `${SHOTS}/06c_one-off-the-pile-night.png` });
  // let go back on the pile, nothing changes
  const f2 = (await A.boundingBox())!;
  await page.mouse.move(f2.x + f2.width / 2, f2.y + f2.height / 2);
  await page.mouse.down();
  await page.mouse.move(f2.x + f2.width / 2 + 30, f2.y + f2.height / 2 + 10, { steps: 6 });
  await page.mouse.up();
  expect((await media()).length).toBe(2);
  // and from the tray: the last one out, three cards again
  await A.hover();
  await tray.locator('[data-media-act="take-out"]').click();
  await expect.poll(async () => (await media()).length).toBe(3);
  expect((await media()).every((x) => !x.stack?.length)).toBeTruthy();
});

test("a note left on a card stays on that card and says who left it", async () => {
  const [a] = await media();
  await page.locator(`[data-media-id="${a.id}"]`).click({ button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /Leave a note on this/ }).click();
  const box = page.locator(`[data-margin-draft="${a.id}"] [data-margin-input]`);
  await expect(box).toBeFocused();
  await box.fill("Use this one for the cover");
  await page.screenshot({ path: `${SHOTS}/07_writing-a-note-on-a-card-night.png` });
  await box.press("Enter");
  const tab = page.locator('[data-margin-note][data-by="person"]');
  await expect(tab).toHaveCount(1);
  await expect(tab.locator(".trail-note-who")).toHaveText(/AT/i);
  const noteId = (await tab.getAttribute("data-margin-note"))!;
  await expect.poll(async () => (await placed())[noteId]?.name).toBe("Ada Test");
  await page.mouse.move(2, 500);
  await settle(page, 500);
  await tab.click();
  await expect(page.locator("[data-margin-who]")).toContainText(/You|Ada Test/);
  await settle(page, 400);
  await page.screenshot({ path: `${SHOTS}/08_note-on-a-card-night.png` });
});

test("an STL dragged onto a section that hosts a page lands there as a model", async () => {
  const p = page;
  await p.goto("/?board=company");
  await waitLive(p);
  await frame(p, "all");
  // a section an app fills (the seeded Vision)
  const hosted = await p.evaluate(() => {
    const st = (window as unknown as { __foundation: { getState(): { sections: Record<string, { id: string; name: string; host?: string }> } } }).__foundation.getState();
    return Object.values(st.sections).find((s) => s.host)?.id ?? null;
  });
  expect(hosted, "the seeded grid has a section that hosts an app").toBeTruthy();
  const bytes = [...stl()];
  const before = await p.evaluate(() => Object.keys((window as unknown as { __foundation: { getState(): { panels: object } } }).__foundation.getState().panels).length);
  const during = await p.evaluate(
    ([id, bytes]) => {
      const el = document.querySelector(`.section-card[data-section-id="${id}"]`)!;
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(bytes as number[])], "stepped-block.stl", { type: "model/stl" }));
      window.dispatchEvent(new DragEvent("dragenter", { dataTransfer: dt, bubbles: true, cancelable: true }));
      el.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true }));
      const shielded = document.body.classList.contains("is-file-drag");
      const frames = [...document.querySelectorAll("iframe")].map((f) => getComputedStyle(f).pointerEvents);
      el.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
      return { shielded, frames, after: document.body.classList.contains("is-file-drag") };
    },
    [hosted, bytes] as const,
  );
  expect(during.shielded).toBe(true);
  expect(during.frames.every((x) => x === "none")).toBe(true);
  expect(during.after).toBe(false);
  await expect.poll(() => p.evaluate(() => Object.values((window as unknown as { __foundation: { getState(): { panels: Record<string, { name: string; panel: string }> } } }).__foundation.getState().panels).filter((x) => x.panel === "file" && /\.stl$/i.test(x.name)).length), { timeout: 20_000 }).toBe(1);
  expect(await p.evaluate(() => Object.keys((window as unknown as { __foundation: { getState(): { panels: object } } }).__foundation.getState().panels).length)).toBe(before + 1);
  await frame(p, "section", hosted!);
  await p.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>(".cad-stage img")].some((i) => i.naturalWidth > 0), undefined, { timeout: 60_000 });
  await settle(p, 800);
  await p.screenshot({ path: `${SHOTS}/09_stl-on-a-hosted-section-night.png` });
});
