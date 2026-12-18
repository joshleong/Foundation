import { expect, test, type Page } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

const gpu = !!process.env.PERF_GPU;
const evidence = process.env.MEETING_EVIDENCE;
test.use({
  headless: !gpu,
  channel: gpu ? process.env.PERF_CHANNEL ?? "msedge" : undefined,
  launchOptions: { args: ["--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--autoplay-policy=no-user-gesture-required", "--mute-audio"] },
});

// One event every frame, including the first after rest. Check the actual distance the grid moved.
async function scriptedPan(page: Page) {
  return page.evaluate(async () => {
    const grid = document.querySelector(".grid-viewport")!;
    const world = grid.querySelector<HTMLElement>(".world")!;
    const frame = () => new Promise<number>(resolve => requestAnimationFrame(resolve));
    const frames: number[] = [];
    let last = await frame();
    const initial = new DOMMatrix(world.style.transform).m41;
    let travelled = 0;
    for (let i = 0; i < 120; i++) {
      const direction = i % 60 < 30 ? 1 : -1;
      grid.dispatchEvent(new WheelEvent("wheel", { deltaX: 10 * direction, deltaY: 4 * direction, bubbles: true, cancelable: true }));
      const now = await frame();
      frames.push(now - last);
      last = now;
      travelled = Math.max(travelled, Math.abs(initial - new DOMMatrix(world.style.transform).m41));
    }
    return { frames, travelled: Math.round(travelled) };
  });
}

// Edge can pace video differently during browser input. Measure wheel and middle drag separately.
async function browserPan(page: Page, input: "wheel" | "drag") {
  const clock = await page.evaluateHandle(async () => {
    const world = document.querySelector<HTMLElement>(".grid-viewport .world")!;
    const frames: number[] = [];
    let last = await new Promise<number>(resolve => requestAnimationFrame(resolve));
    let min = new DOMMatrix(world.style.transform).m41, max = min;
    const tick = (now: number) => {
      frames.push(now - last);
      last = now;
      const x = new DOMMatrix(world.style.transform).m41;
      min = Math.min(min, x);
      max = Math.max(max, x);
      handle = requestAnimationFrame(tick);
    };
    let handle = requestAnimationFrame(tick);
    return { stop() { cancelAnimationFrame(handle); return { frames, travelled: Math.round(max - min) }; } };
  });
  if (input === "wheel") {
    for (let i = 0; i < 120; i++) {
      const direction = i % 60 < 30 ? 1 : -1;
      await page.mouse.wheel(10 * direction, 4 * direction);
    }
  } else {
    await page.mouse.down({ button: "middle" });
    for (let i = 0; i < 120; i++) await page.mouse.move(720 + 140 * Math.sin(i * 0.08), 450 + 120 * Math.sin(i * 0.06));
    await page.mouse.up({ button: "middle" });
  }
  const result = await clock.evaluate(c => c.stop());
  await clock.dispose();
  return result;
}

function summarize({ frames, travelled }: { frames: number[]; travelled: number }) {
  expect(frames.length).toBeGreaterThan(0);
  const sorted = [...frames].sort((a, b) => a - b);
  const ms = (n: number) => Math.round(n * 10) / 10;
  return {
    travelled, frames: frames.length,
    fps: ms(frames.length * 1000 / frames.reduce((a, b) => a + b)),
    first: ms(frames[0]), p95: ms(sorted[Math.ceil(0.95 * frames.length) - 1]), max: ms(sorted.at(-1)!),
    slow: frames.filter(n => n > 34).length,
  };
}

test("pan a large grid with cameras and a shared screen, away and back without leaving", async ({ browser }) => {
  test.setTimeout(150_000);
  const ada = await person(browser, "Ada Test", "ada@normal.dev", "company", { deviceScaleFactor: gpu ? 2 : 1 });
  const kai = await person(browser, "Kai Test", "kai@normal.dev", "company", { colorScheme: "light" });
  const { page, context } = ada;
  const errors: string[] = [];
  try {
    const post = async (url: string, data: object) => {
      const res = await context.request.post(CLIENT + url, { data });
      expect(res.ok(), url + " HTTP " + res.status()).toBeTruthy();
      return res.json();
    };
    const { id } = await post("/api/boards", { name: "Meeting pan" });
    const tool = (name: string, data: object) => post("/api/boards/" + id + "/tools/" + name, data);
    const { result } = await tool("schedule_meeting", { name: "Design review", starts_at: "2090-04-01T09:00:00Z", request_id: "review" });
    for (let n = 0; n < 10; n++) {
      const section = "Area " + n;
      await tool("add_section", { name: section });
      for (let i = 0; i < 20; i++) await tool("add_note", { section, title: "Part " + i, markdown: "## Assembly " + i + "\n\n- Inspect **housing**\n- Check clearance" });
    }
    const portal = '[data-obj-id="' + result.id + '"]';
    for (const p of [page, kai.page]) {
      p.on("pageerror", e => errors.push(e.message));
      await p.goto("/" + new URL(result.link).search + "&fakecam");
      await waitLive(p);
      await p.waitForFunction(() => {
        const board = (window as unknown as { __foundation: { getState(): { notes: object } } }).__foundation;
        return Object.keys(board.getState().notes).length >= 200;
      });
      const room = p.locator(portal);
      await expect(room).toBeInViewport();
      const app = room.getByRole("link", { name: "Get the desktop app" });
      if (await p.evaluate(() => /^Win/.test(navigator.platform) || (/^Mac/.test(navigator.platform) && navigator.maxTouchPoints < 2))) {
        await expect(app).toHaveAttribute("href", "https://github.com/joshleong/Foundation/releases/latest");
        await expect(app).toHaveAttribute("target", "_blank");
      }
      await room.getByLabel("Transcription").selectOption("off");
      if (p === kai.page) {
        await expect.poll(() => room.locator(".huddle-stage video").evaluateAll((vs: HTMLVideoElement[]) =>
          vs.some(v => v.videoWidth && !v.paused)), { timeout: 15_000 }).toBe(true);
      }
      if (evidence) await p.screenshot({ path: evidence + (p === page ? "/grid-night.jpg" : "/grid-day.jpg"), quality: 90, scale: "css" });
      await room.getByRole("button", { name: /Start the huddle|^Join$/ }).click();
      await expect(room.locator(".huddle-leave")).toBeVisible();
      await expect(app).toHaveCount(0);
    }
    await page.bringToFront();
    const stage = page.locator(portal + " .huddle-stage");
    const returnToCall = page.locator("[data-huddle-tray]").getByRole("button", { name: "Go to Design review", exact: true });
    const images = stage.locator("video");
    const playing = async (count: number) => expect.poll(() => images.evaluateAll((vs: HTMLVideoElement[]) =>
      vs.filter(v => v.videoWidth && !v.paused && v.currentTime > 0).length), { timeout: 15000 }).toBe(count);
    await playing(2);
    for (const sharing of [false, true]) {
      if (sharing) {
        await kai.page.locator(portal).getByRole("button", { name: "Share screen" }).click();
        await playing(3);
      }
      await page.waitForTimeout(700);
      const cdp = gpu ? await context.newCDPSession(page) : null;
      await cdp?.send("Performance.enable");
      const styles = async () => (await cdp?.send("Performance.getMetrics"))?.metrics.find(m => m.name === "RecalcStyleDuration")?.value;
      const start = await styles();
      const trace = summarize(await scriptedPan(page));
      const end = await styles();
      await cdp?.detach();
      const styleMs = start !== undefined && end !== undefined ? Math.round((end - start) * 1000) : undefined;
      console.log(JSON.stringify({ sharing, input: "script", ...trace, styleMs }));
      expect(trace.travelled).toBe(300);
      if (gpu) expect.soft(trace.p95).toBeLessThanOrEqual(34);
      if (evidence) await page.screenshot({ path: evidence + (sharing ? "/share.jpg" : "/cameras.jpg"), quality: 90, scale: "css" });
    }
    if (gpu) {
      await page.mouse.move(700, 400);
      for (const input of ["wheel", "drag"] as const) {
        await page.waitForTimeout(700);
        const trace = summarize(await browserPan(page, input));
        console.log(JSON.stringify({ sharing: true, input, ...trace }));
        expect(trace.travelled).toBeGreaterThan(250);
        expect.soft(trace.p95).toBeLessThanOrEqual(34);
      }
      await returnToCall.click();
      await page.waitForTimeout(1300);
    }
    const sound = page.locator("[data-huddle-audio]");
    const time = () => sound.evaluate((a: HTMLAudioElement) => a.currentTime);
    const share = stage.locator(".huddle-screen video");
    const track = () => share.evaluate((v: HTMLVideoElement) => (v.srcObject as MediaStream).getVideoTracks()[0].id);
    const idBefore = await track();
    const oldVideo = await share.evaluateHandle(el => el as HTMLVideoElement);
    const center = await stage.evaluate(el => {
      const b = el.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    });
    const over = (selector: string) => page.evaluate(({ x, y, selector }) =>
      !!document.elementFromPoint(x, y)?.closest(selector), { ...center, selector });
    await page.mouse.move(center.x, center.y);
    await expect.poll(() => over(".huddle-stage")).toBe(true);
    await page.mouse.wheel(5, 3);
    await page.waitForFunction(({ x, y }) => document.elementFromPoint(x, y)?.matches(".world-mask"), center);
    await expect.poll(() => over(".huddle-stage")).toBe(true);
    await page.mouse.wheel(2500, 0);
    await expect(stage).not.toBeInViewport();
    await expect(images).toHaveCount(0);
    await expect.poll(() => oldVideo.evaluate(v => v.srcObject === null)).toBe(true);
    await oldVideo.dispose();
    const before = await time();
    await expect.poll(time).toBeGreaterThan(before + 0.25);
    await returnToCall.click();
    await expect(stage).toBeInViewport();
    await playing(3);
    expect(await track()).toBe(idBefore);
    if (evidence) {
      await page.waitForTimeout(1200);
      for (const p of [kai.page, page]) {
        await p.bringToFront();
        const grid = p.locator(".grid-viewport");
        await grid.evaluate(el => {
          const world = el.querySelector<HTMLElement>(".world")!;
          const deltaY = Math.log(new DOMMatrix(world.style.transform).a / 0.5) / 0.0022;
          el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, clientX: 720, clientY: 450, deltaY }));
        });
        await expect.poll(() => grid.locator(".world").evaluate(el => new DOMMatrix((el as HTMLElement).style.transform).a)).toBeCloseTo(0.5, 2);
        await p.waitForTimeout(450);
        await p.screenshot({ path: evidence + (p === page ? "/zoom-night.jpg" : "/zoom-day.jpg"), quality: 90, scale: "css" });
      }
      await playing(3);
    }
    await kai.page.locator(portal).getByRole("button", { name: "Stop sharing" }).click();
    await playing(2);
    for (const p of [kai.page, page]) await p.locator(portal + " .huddle-leave").click();
    expect(errors).toEqual([]);
  } finally {
    await Promise.all([context.close(), kai.context.close()]);
  }
});
