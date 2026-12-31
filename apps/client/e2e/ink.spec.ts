/**
 * A table and a note drawn at every size (src/ink): a zoom out and back in one continuous change. The words of a cell
 * stay on its centre line and at its left edge at every size; the change-over shows no jump; and a cell changed while
 * it is small shows the change.
 *
 *   npm run e2e -w @foundation/client -- ink
 *   INK_SHOTS=<folder> keeps close-ups; INK_WEBKIT=1 runs it in the Mac app's engine, where the board is painted at a step
 */
import { test, expect, webkit, type Page } from "@playwright/test";
import { openKept, person, settle } from "./helpers";

const SHOTS = process.env.INK_SHOTS;

async function grid(browser: Parameters<typeof person>[0], tag: string, options = {}) {
  const { context, page } = await person(browser, "Ada Ink", `ada-ink-${tag}@normal.dev`, "company", { deviceScaleFactor: 2, ...options });
  await openKept(context, page, "product-bom", `Ink ${tag}`);
  return { context, page };
}
/** the largest table at the top left of the window, at a scale */
async function look(page: Page, scale: number) {
  await page.evaluate(async (s) => {
    const { camera } = (await import(/* @vite-ignore */ "/src/state/camera.ts" as string)) as { camera: { x: number; y: number; scale: number; left: number; top: number } };
    const w = window as unknown as { __foundation: { setState(p: object): void } };
    const sheet = [...document.querySelectorAll<HTMLElement>(".section-card[data-section-id] .sheet")].sort((a, b) => b.querySelectorAll(".cell-text").length - a.querySelectorAll(".cell-text").length)[0];
    sheet.dataset.probe = "1";
    const r = sheet.getBoundingClientRect();
    const wx = (r.left - camera.left - camera.x) / camera.scale;
    const wy = (r.top - camera.top - camera.y) / camera.scale;
    w.__foundation.setState({ snapRequest: { kind: "view", x: 60 - camera.left - wx * s, y: 90 - camera.top - wy * s, scale: s, nonce: Math.random() } });
  }, scale);
  // the camera is at rest there: on a slow machine it was still on its way after a second and a half, and the cells were
  // measured in one place and pictured in another
  const at = () => page.evaluate(async () => {
    const { camera } = (await import(/* @vite-ignore */ "/src/state/camera.ts" as string)) as { camera: { x: number; y: number; scale: number } };
    return { x: camera.x, y: camera.y, scale: camera.scale };
  });
  await expect.poll(async () => {
    const was = await at();
    await settle(page, 200);
    const now = await at();
    return Math.abs(now.scale - scale) < 0.001 && now.x === was.x && now.y === was.y;
  }, { timeout: 20_000, message: `the camera comes to rest at ${scale}` }).toBe(true);
  // and its cards are painted for it
  await settle(page, 600);
}

/** how far the ink in each cell stands from the cell's middle, in cell px, and where its left edge is */
async function centres(page: Page, scale: number) {
  const cells = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-probe] .cell:not(.num, .is-tall, .is-head)")].filter((c) => c.querySelector(".cell-text")?.textContent).map((c) => {
    const r = c.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }).filter((r) => r.y > 60 && r.y + r.h < 780 && r.x + r.w < 1200).slice(0, 40));
  const shot = (await page.screenshot()).toString("base64");
  return page.evaluate(async ({ cells, shot, scale }) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext("2d")!;
    g.drawImage(bmp, 0, 0);
    const d = bmp.width / innerWidth;
    const off: number[] = [];
    const left: number[] = [];
    for (const r of cells) {
      // inside the cell's lines
      const x0 = Math.ceil((r.x + 2 * scale) * d), y0 = Math.ceil(r.y * d) + 1, w = Math.floor((r.w - 4 * scale) * d), h = Math.floor((r.y + r.h) * d) - 1 - y0;
      if (w < 2 || h < 2) continue;
      const px = g.getImageData(x0, y0, w, h).data;
      const at = (x: number, y: number) => px[(y * w + x) * 4] + px[(y * w + x) * 4 + 1] + px[(y * w + x) * 4 + 2];
      const paper = at(0, 0);
      let sum = 0, ys = 0, first = w;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = Math.abs(at(x, y) - paper);
        if (v < 24) continue;
        sum += v; ys += v * (y + 0.5); first = Math.min(first, x);
      }
      if (!sum) continue;
      off.push(((y0 + ys / sum) / d - (r.y + r.h / 2)) / scale);
      left.push(((x0 + first) / d - r.x) / scale);
    }
    const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
    return { cells: off.length, off: mid(off), worst: Math.max(...off.map(Math.abs)), left: mid(left) };
  }, { cells, shot, scale });
}

test("the words of a cell stay on its middle and at its left edge at every size", async ({ browser: chromium }) => {
  test.setTimeout(150_000);
  const browser = process.env.INK_WEBKIT ? await webkit.launch() : chromium;
  const { context, page } = await grid(browser, "sizes");
  const seen: Array<Record<string, number>> = [];
  for (const scale of [1, 0.7, 0.6, 0.5, 0.42, 0.34, 0.26, 0.18, 0.12]) {
    await look(page, scale);
    seen.push({ scale, ...(await centres(page, scale)) });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/table-${String(Math.round(scale * 100)).padStart(3, "0")}.png`, clip: { x: 40, y: 60, width: 460, height: 300 } });
  }
  console.table(seen);
  for (const s of seen) expect(s.cells, `cells seen at ${s.scale}`).toBeGreaterThan(5);
  // half a screen px, or what the letters' own shape puts off the middle
  for (const s of seen) expect(Math.abs(s.off), `at ${s.scale}`).toBeLessThan(Math.max(1.6, 0.5 / s.scale));
  for (const s of seen) expect(s.left, `left edge at ${s.scale}`).toBeLessThan(13 + 1 / s.scale);
  await context.close();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`a chart, a panel and a text card hand their words over in place, and carry as much ink (${colorScheme})`, async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await person(browser, "Ada Ink", `ada-ink-kinds-${colorScheme}@normal.dev`, "company", { colorScheme, deviceScaleFactor: 2 });
    await page.goto("/#/design/cards");
    const kinds = page.locator("[data-ink-kinds]");
    await kinds.scrollIntoViewIfNeeded();
    await expect(kinds.locator('[data-inked="words"]')).toHaveCount(9);
    await expect(kinds.locator("canvas.is-words[data-shown]")).toHaveCount(9);
    await settle(page, 900);
    if (SHOTS) await kinds.screenshot({ path: `${SHOTS}/kinds-${colorScheme}.png` });
    // at 60 %, where all is still letters: by its marks, by its page, and with no words at all
    const at = kinds.locator('[data-inked="words"]');
    // (each held by itself: the mark they are found by is taken off and put back)
    for (const el of (await at.elementHandles()).slice(0, 3)) {
      const what = await el.evaluate((e) => e.className);
      await el.scrollIntoViewIfNeeded();
      await settle(page, 400);
      // the same pixels of the screen each time, clear of the card's own edge
      const box = (await el.boundingBox())!;
      const clip = { x: Math.ceil(box.x), y: Math.ceil(box.y), width: Math.floor(box.width) - 1, height: Math.floor(box.height) - 1 };
      const shot = async () => (await page.screenshot({ clip })).toString("base64");
      const drawn = await shot();
      const show = (marks: boolean, words: boolean) => el.evaluate((e, [marks, words]) => {
        if (words && !marks) e.removeAttribute("data-inked");
        else e.setAttribute("data-inked", "words");
        (e.nextElementSibling as HTMLElement).style.visibility = marks ? "" : "hidden";
      }, [marks, words] as const);
      await show(false, true);
      const page1 = await shot();
      await show(false, false);
      const bare = await shot();
      await show(true, true);
      const r = await page.evaluate(async (shots) => {
        const [a, b, none] = await Promise.all(shots.map(async (s) => {
          const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob());
          const g = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d")!;
          g.drawImage(bmp, 0, 0);
          return g.getImageData(0, 0, bmp.width, bmp.height);
        }));
        const sum = (p: ImageData) => {
          let ink = 0, x = 0, y = 0;
          for (let i = 0; i < p.data.length; i += 4) {
            const v = Math.abs(p.data[i] - none.data[i]) + Math.abs(p.data[i + 1] - none.data[i + 1]) + Math.abs(p.data[i + 2] - none.data[i + 2]);
            const n = i / 4;
            ink += v; x += v * (n % p.width); y += v * Math.floor(n / p.width);
          }
          return { ink, x: x / ink, y: y / ink };
        };
        const [m, p] = [sum(a), sum(b)];
        if (!m.ink || !p.ink) throw new Error(`nothing drawn: marks ${m.ink}, page ${p.ink}, ${a.width}x${a.height}`);
        return { ink: m.ink / p.ink, dx: (m.x - p.x) / devicePixelRatio, dy: (m.y - p.y) / devicePixelRatio };
      }, [drawn, page1, bare]);
      console.log("handed over", what, r);
      expect(Math.abs(r.dx), `${what} across`).toBeLessThan(0.6);
      expect(Math.abs(r.dy), `${what} down`).toBeLessThan(0.6);
      expect(r.ink, `${what} ink`).toBeGreaterThan(0.85);
      expect(r.ink, `${what} ink`).toBeLessThan(1.15);
    }
    await context.close();
  });
}
