/**
 * Working on objects together (2026-12-09, Josh): pictures stacked by dropping one on another, a picture's fit and
 * crop from its tray, who put a card on the grid (the server's word), a note left on one card, and an STL dropped
 * on a section that hosts a page.
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, selectCard, settle, frame, waitLive } from "./helpers";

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
  await expect(page.locator(".context-menu").getByRole("button", { name: /Leave a note/ })).toBeVisible();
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
  const card = page.locator(`[data-media-id="${a.id}"]`);
  const pill = await selectCard(card);
  await expect(pill.locator("[data-media-count]")).toHaveAttribute("aria-label", /^Picture \d+ of 3/);
  await page.mouse.click(2, 500);
  await expect(pill).toBeHidden();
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

  // The stack counter, full screen and More cross the bottom edge. The corner still sizes: its handle is on top.
  await expect(page.locator(`[data-media-id="${a.id}"] .frame-tray`)).toHaveCount(0);
  const checkPill = async () => {
    await expect(pill).toHaveCSS("opacity", "1");
    const mb = (await pill.boundingBox())!;
    const pb = (await A.boundingBox())!;
    const corner = (await page.locator(`[data-media-id="${a.id}"] .map-resize`).boundingBox())!;
    expect(mb.x).toBeGreaterThan(pb.x);
    expect(mb.y).toBeGreaterThan(pb.y);
    expect(mb.x + mb.width, "a little past the right edge").toBeGreaterThan(pb.x + pb.width);
    expect(mb.x + mb.width, "still at the corner").toBeLessThan(pb.x + pb.width + 28);
    expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest(".map-resize"), [corner.x + corner.width / 2, corner.y + corner.height / 2]), "the resize handle stands over the pill").toBe(true);
    expect(mb.y).toBeLessThan(pb.y + pb.height);
    expect(mb.y + mb.height, "crosses the bottom edge").toBeGreaterThan(pb.y + pb.height);
    return { mb, pb };
  };
  await A.hover();
  await expect(pill, "hover leaves the stack at rest").toBeHidden();
  await selectCard(card);
  await settle(page, 450);
  const { mb, pb } = await checkPill();
  expect(mb.height).toBeLessThan(44);
  const shown = await pill.locator("button").evaluateAll((els) => els.filter((el) => getComputedStyle(el).display !== "none").map((el) => el.getAttribute("data-media-act") ?? el.className));
  expect(shown).toHaveLength(3);
  await expect(pill.locator(".fs-open")).toBeVisible();
  expect(shown).toEqual(expect.arrayContaining(["flip", "more"]));
  expect(shown, "its data out is the neuron view's, not the bar's").not.toContain("data-out");
  await expect(pill.locator("[data-media-at]"), "no index yet").toHaveCount(0);
  // the pointer crosses the picture slowly and the pill stays available
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
  await page.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2, { steps: 30 });
  await settle(page, 700);
  await expect(pill).toHaveCSS("visibility", "visible");
  await settle(page, 300);
  await page.screenshot({ path: `${SHOTS}/04_stack-tray-night.png` });
  await page.evaluate((id) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), a.id);
  await settle(page, 1400);
  await selectCard(card);
  await settle(page, 600);
  await page.screenshot({ path: `${SHOTS}/04b_stack-chrome-close-up-night.png` });
  await frame(page, "all");
  // flip: the next picture comes to the top
  await selectCard(card);
  const at0 = (await media())[0].stackAt ?? 0;
  await pill.locator('[data-media-act="flip"]').click();
  await expect.poll(async () => (await media())[0].stackAt ?? 0).not.toBe(at0);
  // More holds the rest: take one out, fit, crop, copy, full screen, and Delete last
  await pill.locator('[data-media-act="more"]').click();
  const menu = page.locator(".context-menu");
  await expect(menu.getByRole("button", { name: /Take this picture out/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Crop…/ })).toBeVisible();
  await expect(menu.getByRole("button", { name: /Copy the pile/ })).toBeVisible();
  await expect(menu.locator("button").last()).toContainText(/Delete the pile/);
  await page.screenshot({ path: `${SHOTS}/05_pile-more-night.png` });
  // crop from it: pull the bottom-right grip in, and keep it (Done is on the pill while a crop is drawn)
  await menu.getByRole("button", { name: /Crop…/ }).click();
  const grip = page.locator(`[data-media-id="${a.id}"] [data-crop-grip="se"]`);
  await expect(grip).toBeVisible();
  const g = (await grip.boundingBox())!;
  expect(g.y + g.height, "the crop grip is clear of Done and Cancel").toBeLessThanOrEqual((await pill.boundingBox())!.y + 1);
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x - 60, g.y - 40, { steps: 8 });
  await page.mouse.up();
  await pill.locator('[data-media-act="crop-done"]').click();
  await settle(page, 400);
  m = (await media())[0];
  const top = (m.stackAt ?? 0) === 0 ? m : (m.stack as Array<{ crop?: { w: number; h: number } }>)[(m.stackAt ?? 0) - 1];
  expect(top.crop && top.crop.w < 1 && top.crop.h < 1).toBeTruthy();
  await page.screenshot({ path: `${SHOTS}/06_cropped-night.png` });

  // grabbed anywhere, the pile moves whole: by its face, and by an edge showing under it
  for (const from of [(b: { x: number; y: number; width: number; height: number }) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 }), (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x + b.width / 4, y: b.y + b.height + 5 })]) {
    const fb = (await A.boundingBox())!;
    const p0 = from(fb);
    await page.mouse.move(p0.x, p0.y);
    await page.mouse.down();
    await page.mouse.move(p0.x + 50, p0.y + 36, { steps: 8 });
    // it moves whole under the pointer (in a Grid section it then lands back in its place in the flow, grid-flow.spec.ts)
    const held = (await A.boundingBox())!;
    expect(Math.hypot(held.x - fb.x, held.y - fb.y), "and it moved").toBeGreaterThan(20);
    await page.mouse.up();
    await settle(page, 600);
    expect((await media()).length, "still one pile").toBe(1);
    expect((await media())[0].stack?.length, "all three went with it").toBe(2);
  }
  // the pill went with it, and stays while the pile is the card that's held
  await page.mouse.move(2, 500);
  await settle(page, 700);
  await expect(pill).toHaveCSS("visibility", "visible");
  await checkPill();
  await page.screenshot({ path: `${SHOTS}/06a_menu-follows-the-pile-night.png` });
  // no stroke round a picture that is held (2026-12-11: nothing draws one, it lifts); each card of the pile drops a shade on the one under it
  const look = await page.locator(`[data-media-id="${a.id}"] .frame-card`).evaluate((el) => ({ ring: getComputedStyle(el, "::after").content === "none" ? "0" : getComputedStyle(el, "::after").opacity, top: getComputedStyle(el.querySelector(".media-host")!).boxShadow, under: getComputedStyle(el.querySelector(".media-pile > i")!).boxShadow }));
  expect(look.ring).toBe("0");
  expect(look.top).not.toBe("none");
  expect(look.under).not.toBe("none");

  // the top picture's own handle takes that one picture out: it follows the pointer, the pile showing where it lay
  await selectCard(card);
  const take = page.locator(`[data-media-id="${a.id}"] [data-media-take]`);
  await expect(take).toBeVisible();
  const tb = (await take.boundingBox())!;
  const face = (await A.boundingBox())!;
  // a grab bar at the middle of the picture's top edge (2026-12-10), and on it the picture lifts off the pile a little
  expect(tb.width).toBeLessThanOrEqual(80);
  expect(Math.abs(tb.x + tb.width / 2 - (face.x + face.width / 2)), "at its middle").toBeLessThan(4);
  expect(Math.abs(tb.y + tb.height / 2 - face.y), "on its top edge").toBeLessThan(14);
  const lift = () => card.locator(".media-host").evaluate((el) => getComputedStyle(el).translate);
  const resting = await lift();
  await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
  await settle(page, 350);
  expect(await lift(), "the top picture stays still on hover").toBe(resting);
  await page.mouse.down();
  await expect.poll(lift, { message: "the top picture lifts on press" }).not.toBe(resting);
  await page.mouse.move(tb.x + tb.width / 2 + 20, tb.y + tb.height / 2 + 20, { steps: 4 });
  await page.mouse.move(face.x + face.width + 260, face.y + face.height / 2 + 60, { steps: 12 });
  await expect(page.locator(".media-peel")).toBeVisible();
  await expect(page.locator(`[data-media-id="${a.id}"] .media-host`)).toHaveClass(/is-peeled/);
  await page.screenshot({ path: `${SHOTS}/06b_pulling-one-off-night.png` });
  await page.mouse.up();
  await expect(page.locator(".media-peel")).toHaveCount(0);
  await expect.poll(async () => (await media()).length).toBe(2);
  const [pileNow, off] = [(await media()).find((x) => x.id === a.id)!, (await media()).find((x) => x.id !== a.id)!];
  expect(pileNow.stack?.length).toBe(1);
  expect((off as unknown as { float: boolean }).float, "put down where it was let go").toBe(true);
  await page.mouse.move(2, 500);
  await settle(page, 600);
  await page.screenshot({ path: `${SHOTS}/06c_one-off-the-pile-night.png` });

  // its data, out: a table beside it with a row for each picture it holds now
  const tables = () => page.evaluate(() => Object.keys((window as unknown as { __foundation: { getState(): { tables: object } } }).__foundation.getState().tables).length);
  const tablesBefore = await tables();
  // (2026-12-09: from its neuron view, where what it gives is pulled out: Its pictures)
  await A.click({ button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /^⌬? ?Neuron view$/ }).click();
  const pictures = page.locator(`[data-neuron-tap="pictures:${a.id}"]`);
  await expect(pictures).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: `${SHOTS}/06d_pile-neuron-view-night.png` });
  await pictures.click();
  await expect.poll(tables).toBe(tablesBefore + 1);
  // back to the grid: Esc (19d71ce4: everything that covers the grid has the same way back)
  await page.keyboard.press("Escape");
  await settle(page, 900);
  await frame(page, "all");
  // and from More: the last one out, three cards again
  await selectCard(card);
  await pill.locator('[data-media-act="more"]').click();
  await menu.getByRole("button", { name: /Take this picture out/ }).click();
  await expect.poll(async () => (await media()).length).toBe(3);
  expect((await media()).every((x) => !x.stack?.length)).toBeTruthy();
  await frame(page, "all");
});

test("a note left on a card stays on that card and says who left it", async () => {
  const [a] = await media();
  await page.locator(`[data-media-id="${a.id}"]`).click({ button: "right" });
  await page.locator(".context-menu").getByRole("button", { name: /Leave a note|Add a note/ }).click();
  const box = page.locator(`[data-margin-draft="${a.id}"] [data-margin-input]`);
  await expect(box).toBeFocused();
  await box.fill("Use this one for the cover");
  await page.screenshot({ path: `${SHOTS}/07_writing-a-note-on-a-card-night.png` });
  await box.press("Enter");
  // the thread stays open for another; the note is in it, said to be yours
  const row = page.locator('[data-margin-note][data-by="person"]');
  await expect(row).toHaveCount(1);
  await expect(row.locator("[data-margin-who]")).toHaveText(/You/);
  const noteId = (await row.getAttribute("data-margin-note"))!;
  await expect.poll(async () => (await placed())[noteId]?.name).toBe("Ada Test");
  await page.keyboard.press("Escape");
  // closed: a pill inside the picture at its bottom right, with a face and a count
  const pill = page.locator(`[data-obj-id="${a.id}"] [data-card-notes] .cn-pill`);
  await expect(pill).toHaveAttribute("data-notes-pill", "1");
  await expect(pill.locator(".cn-face")).toHaveCount(1);
  // and the picture's menu lists it
  await page.locator(`[data-media-id="${a.id}"]`).click({ button: "right" });
  await expect(page.locator(".context-menu")).toContainText("Use this one for the cover");
  await page.keyboard.press("Escape");
  await page.mouse.move(2, 500);
  await settle(page, 500);
  await pill.click();
  await expect(page.locator("[data-margin-who]")).toContainText(/You/);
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
