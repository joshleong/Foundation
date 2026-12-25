/**
 * The capture clipboard in a real browser (2026-12-17), with Chromium's stand-in screen and microphone:
 *  - on the design page, a region pulled on the stage is a clip on the board; opened, it takes an arrow,
 *    words and a note, the saved picture changes with the marks, and a reload keeps all of it;
 *  - in the app, the top bar's Clipboard tool takes a capture from the browser's own picker (a stand-in
 *    screen here), a voice note is talked over it, and the clip pulled onto a section becomes cards there;
 *  - a video is recorded until Stop and lands as a clip.
 * The desktop shell's part (the tray, the grab, Win+Shift+S, the Screenshots folder, the system's drag) is
 * not reachable from a browser: docs/capture.md says how it was checked.
 * Evidence: docs/evidence/2026-12-23_clipboard-recordings/capture/ (first run: 2026-12-17_capture-clipboard/).
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { frame, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-23_clipboard-recordings/capture";
mkdirSync(SHOTS, { recursive: true });

test.use({
  launchOptions: {
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--auto-select-desktop-capture-source=Entire screen", "--enable-usermedia-screen-capturing"],
  },
});
test.describe.configure({ mode: "serial" });

type Stored = { id: string; kind: string; note: string; marks: Array<{ tool: string; text?: string }>; voice?: { ms: number }; ms?: number; name: string; width: number; height: number };
/** the clipboard as it is kept: the clips, and the size of each one's saved picture */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open("foundation-capture");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const all = <T,>(store: string, key?: string) =>
      new Promise<T>((res) => {
        const s = db.transaction(store).objectStore(store);
        const q = key ? s.get(key) : s.getAll();
        q.onsuccess = () => res(q.result as T);
      });
    const clips = await all<Array<Record<string, unknown>>>("clips");
    const sizes: Record<string, number> = {};
    for (const c of clips) sizes[c.id as string] = ((await all<Blob | undefined>("parts", `${c.id}/image`)) ?? (await all<Blob | undefined>("parts", `${c.id}/video`)))?.size ?? 0;
    return { clips: clips.sort((a, b) => (b.at as number) - (a.at as number)), sizes };
  }) as Promise<{ clips: Stored[]; sizes: Record<string, number> }>;

/** press, move and let go inside a box, by fractions of it */
async function pull(page: Page, box: { x: number; y: number; width: number; height: number }, from: [number, number], to: [number, number]) {
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * ((from[0] + to[0]) / 2), box.y + box.height * ((from[1] + to[1]) / 2), { steps: 4 });
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 4 });
  await page.mouse.up();
}

for (const scheme of ["dark", "light"] as const) {
  test(`design page, ${scheme}: a pulled region becomes a clip; marks, words and a note are kept`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme, deviceScaleFactor: 2 });
    await context.addInitScript((night) => localStorage.setItem("foundation-night", night), scheme === "dark" ? "1" : "0");
    const page = await context.newPage();
    await page.goto("/?rafshim#/design/cards");
    const demo = page.locator(".capture-demo");
    await demo.scrollIntoViewIfNeeded();
    const live = demo.locator("[data-capture-stage]").first();
    await expect(live.locator(".cap-screen")).toBeVisible();
    await live.scrollIntoViewIfNeeded();
    await settle(page, 400);
    // the three ways to pick, close up
    await demo.locator(".capture-demo-row.is-states").screenshot({ path: `${SHOTS}/02_picks-${scheme}.png` });

    // the reticle, then the pull
    await live.scrollIntoViewIfNeeded();
    await page.evaluate(() => document.querySelector(".capture-demo [data-capture-stage]")!.scrollIntoView({ block: "center" }));
    await settle(page, 300);
    const box = (await live.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await expect(live.locator(".cap-hair")).toHaveCount(2);
    await live.screenshot({ path: `${SHOTS}/03_reticle-${scheme}.png` });
    await pull(page, box, [0.44, 0.24], [0.86, 0.72]);
    const board = demo.locator("[data-capture-demo-board]");
    await expect(board.locator("[data-clip]")).toHaveCount(1);
    let s = await stored(page);
    expect(s.clips).toHaveLength(1);
    expect(s.clips[0].name).toMatch(/^Foundation \d{4}-\d\d-\d\d \d{6}\.png$/);
    expect(s.clips[0].width).toBeGreaterThan(400);
    const plain = s.sizes[s.clips[0].id];
    expect(plain).toBeGreaterThan(500);
    await expect(board.locator(".clip-line")).toContainText("Budget 2027");

    // a press that didn't pull takes nothing
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.6);
    await expect(board.locator("[data-clip]")).toHaveCount(1);

    // open it: an arrow, words, a note
    await board.scrollIntoViewIfNeeded();
    await board.screenshot({ path: `${SHOTS}/01_board-one-clip-${scheme}.png` });
    await board.locator(".clip-face").click();
    const editor = board.locator("[data-clip-editor]");
    await editor.getByRole("radio", { name: "Arrow" }).click();
    const surface = editor.locator("[data-mark-surface]");
    await surface.scrollIntoViewIfNeeded();
    await pull(page, (await surface.boundingBox())!, [0.85, 0.85], [0.6, 0.45]);
    await expect.poll(async () => (await stored(page)).clips[0].marks.length).toBe(1);
    await editor.getByRole("radio", { name: "Words" }).click();
    await editor.getByRole("radio", { name: "yellow" }).click();
    const sb = (await surface.boundingBox())!;
    await page.mouse.click(sb.x + sb.width * 0.1, sb.y + sb.height * 0.75);
    await page.keyboard.type("too long");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await stored(page)).clips[0].marks.length).toBe(2);
    await editor.locator(".ce-note").fill("This bar looks too long");
    await expect.poll(async () => (await stored(page)).clips[0].note).toBe("This bar looks too long");
    s = await stored(page);
    expect(s.clips[0].marks.map((m) => m.tool)).toEqual(["arrow", "text"]);
    expect(s.clips[0].marks[1].text).toBe("too long");
    // the saved picture is the capture with the marks drawn in
    expect(s.sizes[s.clips[0].id]).not.toBe(plain);
    await board.screenshot({ path: `${SHOTS}/04_marked-up-${scheme}.png` });

    // Undo takes the last mark back
    await editor.getByRole("button", { name: "Undo the last mark" }).click();
    await expect.poll(async () => (await stored(page)).clips[0].marks.length).toBe(1);

    // a reload keeps the clip, its mark and its note
    await page.reload();
    const again = page.locator("[data-capture-demo-board]");
    await again.scrollIntoViewIfNeeded();
    await expect(again.locator("[data-clip]")).toHaveCount(1);
    await expect(again.locator(".clip-note")).toHaveText("This bar looks too long");
    await again.screenshot({ path: `${SHOTS}/05_board-${scheme}.png` });

    // taken off the clipboard
    await again.locator(".clip").hover();
    await again.locator(".clip-off").click();
    await expect(again.locator("[data-clip]")).toHaveCount(0);
    expect((await stored(page)).clips).toHaveLength(0);
    await context.close();
  });
}

test("in the app: capture from the top bar, talk over it, pull it onto the grid; record a video", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada", "ada@normal.dev");
  await page.goto("/?rafshim&board=company");
  await waitLive(page);
  await settle(page, 1200);
  await frame(page, "all");

  await page.locator('[data-tool-open="capture"]').click();
  const tool = page.locator('[data-tool-body="capture"]');
  await expect(tool.locator("[data-clipboard]")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/10_tool-empty.png` });

  // New capture: the browser's picker (answered by the stand-in), then the stage over the page
  await tool.locator("[data-capture-new]").click();
  const stage = page.locator(".cap-over [data-capture-stage]");
  await expect(stage.locator(".cap-screen")).toBeVisible({ timeout: 15_000 });
  await stage.getByRole("radio", { name: /Screen/ }).click();
  await page.screenshot({ path: `${SHOTS}/11_stage-over-the-page.png` });
  const sb = (await stage.boundingBox())!;
  await page.mouse.click(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await expect(stage).toHaveCount(0);
  await expect(tool.locator("[data-clip]")).toHaveCount(1);

  // talk over it: the microphone opens on the press, Stop keeps it
  await tool.locator(".clip-face").click();
  await tool.getByRole("button", { name: "Talk over it" }).click();
  await expect(tool.locator(".ce-voice.is-live")).toContainText("Recording");
  await page.waitForTimeout(1600);
  await tool.locator(".ce-voice").getByRole("button", { name: "Stop" }).click();
  await expect(tool.locator(".ce-voice audio")).toBeVisible();
  expect((await stored(page)).clips[0].voice?.ms).toBeGreaterThan(1000);
  await page.screenshot({ path: `${SHOTS}/12_talked-over.png` });
  await tool.getByRole("button", { name: "Back to the clipboard" }).click();

  // pulled onto a section: the picture is a card there, and its voice note and notes come with it
  const media = () => page.evaluate(() => Object.keys((window as unknown as { __foundation: { getState(): { media: object } } }).__foundation.getState().media).length);
  const before = await media();

  const clip = tool.locator("[data-clip]").first();
  await clip.hover();
  await page.waitForTimeout(400);
  // onto a section that is on the screen beside the open pane
  const cb = (await clip.boundingBox())!;
  await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
  await page.mouse.down();
  await page.mouse.move(700, 500, { steps: 8 });
  await page.mouse.move(540, 600, { steps: 8 });
  await page.mouse.up();
  await expect.poll(media, { timeout: 15_000 }).toBeGreaterThan(before);
  await settle(page, 1500);
  await page.screenshot({ path: `${SHOTS}/13_on-the-grid.png` });

  // a video, until Stop
  await tool.locator("[data-record]").click();
  await tool.getByRole("button", { name: "Start now" }).click({ timeout: 15_000 });
  await expect(tool.getByRole("button", { name: "Stop and keep" })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2200);
  await tool.getByRole("button", { name: "Stop and keep" }).click();
  await expect(tool.locator('[data-talk-kind="video"]')).toBeVisible({ timeout: 15_000 });
  await tool.getByRole("button", { name: "Back to the clipboard" }).click();
  await expect(tool.locator('[data-clip-kind="video"]')).toHaveCount(1);
  const s = await stored(page);
  const video = s.clips.find((c) => c.kind === "video")!;
  expect(video.name).toMatch(/\.webm$/);
  expect(video.ms).toBeGreaterThan(1500);
  expect(s.sizes[video.id]).toBeGreaterThan(1000);
  await page.screenshot({ path: `${SHOTS}/14_video-clip.png` });
  await context.close();
});
