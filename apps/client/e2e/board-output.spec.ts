/**
 * The window that streams one grid (docs/screens.md): it draws that grid live and writes nothing, reads no file but
 * its own grid's, shows no editor, sign-in or other grid, and is blank once its person signs out.
 * FOUNDATION_OUTPUT_SHOTS: a folder for the pictures.
 */
import { expect, test } from "@playwright/test";
import { CLIENT } from "./helpers";

test("direct photos and file videos fill the output without the editor", async ({ page, context }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const create = (path: string, data: object) => context.request.post(CLIENT + path, { headers: { origin: CLIENT }, data });
  expect((await create("/auth/dev", { name: "Screen test", email: "display@normal.dev" })).ok()).toBeTruthy();
  const { id } = await (await create("/api/boards", { name: "Media grid", kind: "grid" })).json();
  const sample = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 320; canvas.height = 180;
    const brush = canvas.getContext("2d")!;
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
    const done = new Promise<number[]>(resolve => {
      recorder.ondataavailable = async e => resolve([...new Uint8Array(await e.data.arrayBuffer())]);
    });
    recorder.start();
    for (let frame = 0; frame < 15; frame++) {
      brush.fillStyle = "teal"; brush.fillRect(0, 0, 320, 180);
      brush.fillStyle = "white"; brush.fillRect(frame * 20, 0, 4, 180);
      await new Promise(resolve => setTimeout(resolve, 35));
    }
    recorder.stop();
    return { photo: canvas.toDataURL().split(",")[1], movie: await done };
  });
  for (const [name, mime, data] of [
    ["bench.png", "image/png", Buffer.from(sample.photo, "base64")],
    ["motion.webm", "video/webm", Buffer.from(sample.movie)],
  ] as const) {
    const upload = await context.request.post(CLIENT + "/api/files?board=" + id + "&name=" + name, {
      headers: { origin: CLIENT, "content-type": mime }, data,
    });
    expect(upload.ok()).toBeTruthy();
    const file = (await upload.json()).file.id;
    expect((await create("/api/boards/" + id + "/tools/place_file", { file, request_id: name })).ok()).toBeTruthy();
  }
  let interrupt: () => Promise<void>;
  await page.routeWebSocket(/\/sync\//, (socket) => {
    socket.connectToServer();
    interrupt = () => socket.close({ code: 1012 });
  });
  await page.goto(CLIENT + "/?output=1&board=" + id + "#/board");
  const image = page.locator(".paper-media img");
  await expect(image).toBeVisible();
  await image.evaluate((el: HTMLImageElement) => el.decode());
  const movie = page.locator(".paper-media video");
  await expect(movie).toBeVisible();
  await expect.poll(() => movie.evaluate((el: HTMLVideoElement) => el.muted && el.loop && !el.paused && el.currentTime > 0)).toBeTruthy();
  expect((await page.locator(".output-extent").first().boundingBox())!.width).toBeCloseTo(1920);
  await page.keyboard.press("m");
  await expect(page.locator(".output-slide")).toBeVisible();
  expect(await page.locator(".output-slide").boundingBox()).toMatchObject({ x: 0, y: 0, width: 1920, height: 1080 });
  const before = await page.locator(".output-slide").getAttribute("src");
  await interrupt!();
  await expect(page.getByRole("status")).toContainText("Reconnecting");
  await expect(page.locator(".output-slide")).toBeVisible();
  await expect(page.locator(".output-slide")).not.toHaveAttribute("src", before!);
  await expect(page.locator(".output-paper")).toHaveAttribute("data-view", "media");
  await expect(page.locator(".output-grid")).toHaveCount(0);
  await page.keyboard.press("f");
  await expect(page.locator(".output-paper")).toHaveAttribute("data-view", "fit");
  await page.keyboard.press("w");
  await expect(page.locator(".output-paper")).toHaveAttribute("data-view", "width");
  await expect(page.locator(".side-pane,.top-bar,.shell")).toHaveCount(0);
});

test("a signed-out output never shows credentials, the editor or another board", async ({ page }) => {
  await page.goto("/?output=1&board=company#/board");
  await expect(page.getByRole("status")).toContainText("Output closed");
  await expect(page.locator("input,button,.output-paper")).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test("output draws a changing board while the editor sees a different grid · " + colorScheme, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme, viewport: { width: 1280, height: 720 } });
    try {
      const page = await context.newPage();
      await page.goto(CLIENT + "/?rafshim#/design");
      const demo = page.locator(".output-demo");
      await expect(demo).toBeVisible({ timeout: 20000 });
      await demo.scrollIntoViewIfNeeded();
      await expect(demo.locator(".output-title")).toHaveCount(2);
      const sample = await demo.screenshot({ path: process.env.FOUNDATION_OUTPUT_SHOTS ? process.env.FOUNDATION_OUTPUT_SHOTS + "/sample-" + colorScheme + ".png" : undefined });

      const create = (path: string, data: object) => context.request.post(CLIENT + path, { headers: { origin: CLIENT }, data });
      expect((await create("/auth/dev", { name: "Display test", email: "display@normal.dev" })).ok()).toBeTruthy();
      const { id } = await (await create("/api/boards", { name: "Workshop " + colorScheme })).json();
      const upload = async (board: string) => {
        const response = await context.request.post(CLIENT + "/api/files?board=" + board + "&name=example.png", {
          headers: { origin: CLIENT, "content-type": "image/png" }, data: sample,
        });
        expect(response.ok()).toBeTruthy();
        return (await response.json()).file.url as string;
      };
      const own = await upload(id);
      const hidden = await upload("company");
      const note = (title: string, detail: string) => create("/api/boards/" + id + "/tools/add_note", {
        section: "Review", title, markdown: "## " + title + "\n\n" + detail, request_id: title,
      });
      expect((await note("Before", "![Sample](" + own + ")")).ok()).toBeTruthy();
      const writes: string[] = [];
      const forbidden: string[] = [];
      let downloads = 0;
      const messages: unknown[] = [];
      page.on("request", (r) => {
        const url = new URL(r.url());
        if (r.method() !== "GET") writes.push(url.pathname);
        if (url.pathname === own) downloads++;
        if (url.pathname === hidden || url.hostname === "external.invalid") forbidden.push(url.pathname);
      });
      page.on("websocket", (ws) => {
        if (new URL(ws.url()).pathname.startsWith("/sync/")) {
          expect(new URL(ws.url()).searchParams.has("epoch")).toBeFalsy();
          ws.on("framesent", (e) => messages.push(e.payload));
        }
      });
      await page.goto(CLIENT + "/?output=1&board=" + id + "#/board");
      await expect(page.locator("[data-rp-card='Before']")).toBeVisible({ timeout: 10000 });
      const picture = page.locator("img[alt=Sample]");
      await expect(picture).toHaveAttribute("src", /^blob:/);
      const first = await picture.getAttribute("src");
      const operator = await context.newPage();
      await operator.goto(CLIENT + "/?board=company#/board");
      await expect(operator.locator(".is-board[data-space-name]").first()).toBeVisible();
      expect((await note("After", "![Other grid](" + hidden + ")\n\n![Remote image](https://external.invalid/sample.png)")).ok()).toBeTruthy();
      await expect(page.locator("[data-rp-card='After']")).toBeVisible();
      await expect(page.locator("[data-rp-card='After'] img, a, button")).toHaveCount(0);
      // a note left on a card is between the people at work: the room sees the card and not the note
      const before = await page.locator("[data-rp-obj]", { has: page.locator("[data-rp-card='Before']") }).getAttribute("data-rp-obj");
      const left = await create("/api/boards/" + id + "/tools/leave_note", { card: before, text: "Ask about the price first", request_id: "left" });
      expect(left.ok(), await left.text()).toBeTruthy();
      expect((await note("Later", "Drawn after the note was left")).ok()).toBeTruthy();
      await expect(page.locator("[data-rp-card='Later']")).toBeVisible();
      await expect(page.getByText("Ask about the price first")).toHaveCount(0);
      await expect(page.locator(".trail-marks")).toHaveCount(0);
      await page.goto(CLIENT + "/?output=1&board=" + id + "#/chat");
      await expect(page.locator(".output-paper")).toBeVisible();
      await expect(page.locator("iframe,button,input,textarea,.tabs,.chat-form")).toHaveCount(0);
      expect(writes).toEqual([]);
      expect(forbidden).toEqual([]);
      expect(messages).toHaveLength(1);
      await expect(picture).toHaveAttribute("src", first!);
      await picture.evaluate((image: HTMLImageElement) => image.decode());
      expect(downloads).toBe(1);
      if (process.env.FOUNDATION_OUTPUT_SHOTS) await page.screenshot({ path: process.env.FOUNDATION_OUTPUT_SHOTS + "/live-fixture-" + colorScheme + ".png" });
      await operator.evaluate(() => localStorage.removeItem("foundation-me"));
      await expect(page.getByRole("status")).toContainText("Output closed");
      await expect(page.locator(".output-paper")).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
}
