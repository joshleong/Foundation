/**
 * "Remove background" on a picture's card (components/PictureCut.tsx, 2026-12-23), on a product drawn here: the cut is
 * looked at on the card and nobody else sees it until Keep; undo and "Put the background back" give the original back;
 * a hard shadow goes on a press; Esc drops it. By night and by day, and on `#/design`.
 *
 *   E2E_SERVER_PORT=5781 E2E_CLIENT_PORT=5782 E2E_SLACK_PORT=5783 E2E_MESHY_PORT=5784 E2E_APP_PORT=5785 \
 *     E2E_ANTHROPIC_PORT=5786 npm run e2e -w @foundation/client -- picture-cut.spec.ts
 */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { CLIENT, person, selectCard, settle, waitLive } from "./helpers";

const OUT = fileURLToPath(new URL("../../../docs/evidence/2026-12-23_cut-out/", import.meta.url));
mkdirSync(OUT, { recursive: true });

/** a white fan heater on a white sheet, in a soft shadow; `hard`, a hard-edged one beside it too */
const picture = (page: Page, hard = false) =>
  page.evaluate(async (hard) => {
    const c = new OffscreenCanvas(900, 640);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 900, 640);
    if (hard) {
      g.fillStyle = "#dcdde0";
      g.fillRect(560, 380, 250, 70);
    }
    g.filter = "blur(14px)";
    g.fillStyle = "rgba(0,0,0,.35)";
    g.beginPath();
    g.ellipse(440, 552, 190, 14, 0, 0, 7);
    g.fill();
    g.filter = "none";
    g.fillStyle = "#26282c";
    g.fillRect(300, 530, 280, 22);
    const body = g.createLinearGradient(260, 0, 620, 0);
    body.addColorStop(0, "#aeb1b6");
    body.addColorStop(0.35, "#e9eaeb");
    body.addColorStop(0.7, "#eeeff0");
    body.addColorStop(1, "#b8bbc0");
    g.fillStyle = body;
    g.beginPath();
    g.roundRect(260, 80, 360, 454, 60);
    g.fill();
    g.fillStyle = "#2c2f35";
    g.beginPath();
    g.arc(440, 240, 110, 0, 7);
    g.fill();
    g.strokeStyle = "#e8e9eb";
    g.lineWidth = 5;
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      g.arc(440, 240, 18 + k * 17, 0, 7);
      g.stroke();
    }
    g.fillStyle = "#d8652f";
    g.beginPath();
    g.arc(440, 450, 26, 0, 7);
    g.fill();
    const b = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
    let s = "";
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s);
  }, hard);

test("a product stands on the grid without its background, and gets it back", async ({ browser }) => {
  const { page, context } = await person(browser, "Ada", "ada-cut@normal.dev");
  await waitLive(page);
  const api = context.request;
  const made = await (await api.post(`${CLIENT}/api/boards`, { data: { name: "Cut-outs" } })).json();
  const board = made.id as string;
  const tool = async (name: string, data: object) => {
    const r = await api.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data: { ...data, request_id: randomUUID() } });
    expect(r.ok(), `${name}: ${await r.text()}`).toBeTruthy();
    return (await r.json()).result;
  };
  const put = async (name: string, hard: boolean) => {
    const up = await (await api.post(`${CLIENT}/api/files?board=${board}&name=${name}`, { data: Buffer.from(await picture(page, hard), "base64"), headers: { "content-type": "image/png" } })).json();
    return { file: up.file.id as string, card: (await tool("place_file", { section: "Products", file: up.file.id })).id as string };
  };
  await tool("add_section", { name: "Products" });
  const first = await put("heater.png", false);
  const hard = await put("heater-shadow.png", true);
  for (const c of [first, hard]) await tool("size_card", { id: c.card, w: 460, h: 340 });

  const second = await person(browser, "Bob", "bob-cut@normal.dev");
  for (const p of [page, second.page]) {
    await p.goto(`${CLIENT}/?board=${board}`);
    await waitLive(p);
  }
  await settle(page);
  const slot = (p: Page, id: string) => p.locator(`.obj-slot[data-obj-id="${id}"]`);
  const card = slot(page, first.card);
  const theirs = slot(second.page, first.card);
  const img = (c: typeof card) => c.locator(".media-host img").first();
  const go = async (id: string) => {
    await page.evaluate((id) => (window as unknown as { __foundation: { setState(s: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), id);
    await settle(page, 1350);
  };
  const menu = async (c: typeof card, word: RegExp) => {
    await go(c === card ? first.card : hard.card);
    await selectCard(c);
    await c.locator('[data-media-act="more"]').click();
    await page.locator(".context-menu, [role=menu]").getByText(word).click();
  };

  await page.screenshot({ path: `${OUT}1-before-night.png` });
  await menu(card, /Remove background/);
  await expect(card.locator("[data-cut-preview]")).toBeVisible({ timeout: 20_000 });
  await settle(page, 400);
  await page.screenshot({ path: `${OUT}2-looked-at-night.png` });
  // only on this screen so far
  await expect(theirs.locator("[data-cut-preview]")).toHaveCount(0);
  await expect(theirs.locator(".is-cutout")).toHaveCount(0);

  // Esc leaves it as it was; asked again, Keep saves it
  await page.keyboard.press("Escape");
  await expect(card.locator("[data-cut-preview]")).toHaveCount(0);
  await expect(card.locator(".is-cutout")).toHaveCount(0);
  await menu(card, /Remove background/);
  await expect(card.locator('[data-media-act="cut-keep"]')).toBeEnabled({ timeout: 20_000 });
  await expect(card.locator('[data-media-act="cut-keep"]')).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(card.locator("[data-cut-preview]")).toHaveCount(0, { timeout: 20_000 });
  await expect(theirs.locator(".is-cutout")).toHaveCount(1, { timeout: 10_000 });
  await expect(img(card)).toBeVisible();

  // the other: a hard shadow stays until it is pressed
  const other = slot(page, hard.card);
  await menu(other, /Remove background/);
  const look = other.locator("[data-cut-preview]");
  await expect(look).toBeVisible({ timeout: 20_000 });
  await settle(page, 400);
  await page.screenshot({ path: `${OUT}3-hard-shadow-left.png` });
  const was = await look.getAttribute("src");
  const box = (await look.boundingBox())!;
  const size = await look.evaluate((i: HTMLImageElement) => ({ w: i.naturalWidth, h: i.naturalHeight }));
  const s = Math.min(box.width / size.w, box.height / size.h);
  // near its right end, 40 px of the picture in, at its middle height
  await page.mouse.click(box.x + box.width / 2 + (size.w / 2 - 60) * s, box.y + box.height / 2 - (size.h / 2 - (415 - 80) - 0) * s);
  await expect(look).not.toHaveAttribute("src", was!, { timeout: 20_000 });
  await expect(other.locator('[data-media-act="cut-keep"]')).toBeEnabled();
  await settle(page, 400);
  // the shadow has gone, and the side it lay against hasn't
  const shows = (x: number, y: number) =>
    look.evaluate(async (i: HTMLImageElement, [x, y]) => {
      const c = new OffscreenCanvas(i.naturalWidth, i.naturalHeight).getContext("2d")!;
      c.drawImage(i, 0, 0);
      return c.getImageData(x, y, 1, 1).data[3];
    }, [x, y]);
  expect(await shows(345, 200)).toBe(255);
  expect(await shows(345, 420)).toBe(255);
  expect((await look.evaluate((i: HTMLImageElement) => i.naturalWidth))).toBeLessThan(size.w - 60);
  await page.screenshot({ path: `${OUT}4-pressed-away.png` });
  await other.locator('[data-media-act="cut-keep"]').click();
  await expect(look).toHaveCount(0, { timeout: 20_000 });
  await page.mouse.click(1200, 760);
  await settle(page);
  await page.screenshot({ path: `${OUT}5-kept-night.png` });
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await waitLive(page);
  await go(hard.card);
  await page.mouse.click(1200, 760);
  await settle(page);
  await page.screenshot({ path: `${OUT}6-kept-day.png` });
  await page.emulateMedia({ colorScheme: "dark" });

  // put back from the menu, then that undone; the original is still there to be read
  await menu(card, /Put the background back/);
  await expect(card.locator(".is-cutout")).toHaveCount(0);
  await expect(theirs.locator(".is-cutout")).toHaveCount(0);
  await page.mouse.click(1200, 760);
  await page.keyboard.press("Control+z");
  await expect(card.locator(".is-cutout")).toHaveCount(1);
  expect((await api.get(`${CLIENT}/files/${first.file}`)).ok()).toBeTruthy();
  await context.close();
  await second.context.close();
});

for (const scheme of ["dark", "light"] as const)
  test(`the design page shows it, ${scheme}`, async ({ browser }) => {
    const { page, context } = await person(browser, "Ada", "ada-cut@normal.dev", "company", { colorScheme: scheme });
    await page.goto(`${CLIENT}/#/design`);
    const demo = page.locator('[data-cut-demo="done"]');
    await demo.scrollIntoViewIfNeeded({ timeout: 30_000 });
    await settle(page);
    await demo.screenshot({ path: `${OUT}design-${scheme === "dark" ? "night" : "day"}.png` });
    await context.close();
  });
