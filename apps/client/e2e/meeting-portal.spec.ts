import { test, expect, type Locator, type Page } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

const shots = process.env.MEETING_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: shots + "/" + name + ".jpg", quality: 90 });
};
async function grab(page: Page, el: Locator) {
  const rect = (await el.boundingBox())!;
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  return { x, y };
}

test("Grid pins use the card rim without resize icons and keep cursor followers compact", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    const page = await browser.newPage({ colorScheme });
    try {
      await page.goto(CLIENT + "/?rafshim#/design/chat");
      const example = page.locator(".meeting-portal-example");
      await example.scrollIntoViewIfNeeded({ timeout: 30_000 });
      await expect(example.locator(".meeting-resize svg")).toHaveCount(0);
      const rim = example.locator(".rim-glow");
      await expect(rim).toHaveCSS("opacity", "0");
      await example.locator(".frame-edge.is-e").hover();
      await expect(rim).toHaveCSS("opacity", "1");
      await expect(example.locator('[data-size="follow"]')).toHaveCSS("width", "96px");
      if (shots) await example.screenshot({ path: shots + "/portal-specimen-" + colorScheme + ".jpg", quality: 88 });
    } finally {
      await page.close();
    }
  }
});

test("a pin resizes across clients and returns to its own huddle", async ({ browser }) => {
  const ada = await person(browser, "Ada", "ada@normal.dev", "company", { colorScheme: "light" });
  const kai = await person(browser, "Kai", "kai@normal.dev");
  const page = ada.page;
  try {
    const { id } = await (await ada.context.request.post(CLIENT + "/api/boards", { data: { name: "Camera workshop" } })).json();
    const { result } = await (await ada.context.request.post(CLIENT + "/api/boards/" + id + "/tools/schedule_meeting", {
      data: { name: "Design review", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "resizing" },
    })).json();
    const link = CLIENT + "/" + new URL(result.link).search + "&rafshim";
    await Promise.all([page.goto(link + "&fakecam"), kai.page.goto(link)]);
    await Promise.all([waitLive(page), waitLive(kai.page)]);
    const room = (p: Page) => p.locator(`[data-obj-id="${result.id}"] .meeting-stack`);
    const dock = kai.page.locator(".tool-dock");
    const resting = (await dock.boundingBox())!.width;
    await room(page).getByRole("button", { name: "Start the huddle" }).click();
    await room(kai.page).getByRole("button", { name: "Join", exact: true }).click();
    const remote = room(kai.page).locator('[data-huddle-tile="Ada"]');
    await expect(remote.locator("video")).toBeVisible();
    const stream = await remote.locator("video").evaluateHandle((el: HTMLVideoElement) => el.srcObject);
    const mine = page.locator('[data-meeting-portal="me"]');
    const peer = kai.page.locator('[data-meeting-portal="peer"]');
    const flight = page.locator('.meeting-flight').filter({ has: mine });
    const grip = flight.locator('.map-resize[data-dir="se"]');
    const nw = flight.locator('.map-resize[data-dir="nw"]');
    const handle = room(page).getByRole("button", { name: "Drag my video to the grid" });
    await handle.press("Enter");
    await page.getByText("Place on grid", { exact: true }).click();
    await expect(mine).toBeFocused();
    await expect(peer).toBeDisabled();
    await expect(flight.locator(".meeting-resize svg")).toHaveCount(0);
    await expect(kai.page.locator(".meeting-resize")).toHaveCount(0);
    const size = async (w: number) => {
      for (const pin of [mine, peer]) {
        await expect.poll(async () => Math.round((await pin.boundingBox())!.width)).toBe(w);
        expect(Math.round((await pin.boundingBox())!.height)).toBe(Math.round(w * 2 / 3));
      }
      await expect(grip).toHaveAttribute("aria-valuenow", String(w));
    };
    // about a third of the huddle it came from
    const out = Math.round(Math.min(360, Math.max(144, (await room(page).boundingBox())!.width * 0.36)));
    await size(out);
    const after = (await mine.boundingBox())!;
    for (const [edge, dx, dy] of [["e", 30, 8], ["w", -30, 8], ["s", 8, 20], ["n", 8, -20]] as const) {
      const at = await grab(page, flight.locator(".frame-edge.is-" + edge));
      await page.mouse.move(at.x + dx, at.y + dy, { steps: 4 });
      await page.mouse.up();
      await size(out + 30);
      const grown = (await mine.boundingBox())!;
      expect(Math.abs(grown.x - after.x - (edge === "w" ? -30 : edge === "e" ? 0 : -15))).toBeLessThan(1);
      expect(Math.abs(grown.y - after.y - (edge === "n" ? -20 : edge === "s" ? 0 : -10))).toBeLessThan(1);
      const undo = await grab(page, flight.locator(".frame-edge.is-" + edge));
      await page.mouse.move(undo.x - dx, undo.y - dy, { steps: 4 });
      await page.mouse.up();
      await size(out);
    }
    await mine.hover();
    await expect(flight.locator(".rim-glow")).toHaveCSS("opacity", "0");
    const p = await grab(page, grip);
    await page.mouse.move(p.x + 72, p.y + 48, { steps: 8 });
    await page.mouse.up();
    await size(out + 72);
    await expect(flight.locator(".rim-glow")).toHaveCSS("opacity", "1");
    const enlarged = (await mine.boundingBox())!;
    expect(Math.abs(enlarged.x - after.x)).toBeLessThan(1);
    expect(Math.abs(enlarged.y - after.y)).toBeLessThan(1);
    await shot(page, "portal-enlarged-day");
    await shot(kai.page, "portal-enlarged-night");
    const corner = await grab(page, nw);
    await page.mouse.move(corner.x + 30, corner.y + 20, { steps: 5 });
    await size(out + 42);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await size(out + 72);
    await mine.press("-");
    await size(out + 64);
    await mine.press("Tab");
    await expect(grip).toBeFocused();
    await grip.press("Shift+ArrowRight");
    await size(out + 96);
    await grip.press("Home");
    await size(120);
    await grip.press("End");
    await size(480);
    await grip.press("Home");
    await mine.press("=");
    await size(128);
    const home = (await room(page).boundingBox())!;
    const near = async () => page.mouse.move(home.x + home.width / 2, home.y + home.height / 2, { steps: 8 });
    const start = await grab(page, mine);
    await near();
    await expect(room(page)).toHaveAttribute("data-portal-drop", "");
    await expect(room(page).locator('[data-huddle-tile="self"]')).toHaveAttribute("data-portal-seat", "");
    await expect(room(kai.page)).not.toHaveAttribute("data-portal-drop");
    await shot(page, "portal-docking");
    await page.mouse.move(start.x, start.y, { steps: 5 });
    await expect(room(page)).not.toHaveAttribute("data-portal-drop");
    await near();
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(room(page)).not.toHaveAttribute("data-portal-drop");
    await size(128);
    expect(await peer.locator("video").evaluate((v: HTMLVideoElement, original) =>
      v.srcObject === original && [...document.querySelectorAll("video")].filter(el => el.srcObject === original).length === 1, stream)).toBe(true);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await grab(page, mine);
    await near();
    await expect(room(page)).toHaveAttribute("data-portal-drop", "");
    await expect(mine.locator(".meeting-portal")).toHaveCSS("transform", "none");
    await shot(page, "portal-docking-reduced");
    await page.mouse.up();
    await expect(mine).toHaveCount(0);
    await expect(peer).toHaveCount(0);
    await expect(room(page)).not.toHaveAttribute("data-portal-drop");
    await expect(handle).toBeFocused();
    await expect.poll(() => remote.locator("video").evaluate((v: HTMLVideoElement, original) =>
      v.srcObject === original && v.videoWidth > 0, stream)).toBe(true);
    await stream.dispose();

    // The tray shrinks into the tool pill. A fade at full width would leave an empty extension.
    const collapse = await dock.evaluate(async el => {
      const tray = el.querySelector<HTMLElement>(".huddle-tray")!;
      const width = tray.offsetWidth;
      const frames: { width: number; opacity: number }[] = [];
      tray.querySelector<HTMLButtonElement>(".huddle-leave")!.click();
      while (tray.isConnected && frames.length < 90) {
        await new Promise(requestAnimationFrame);
        if (tray.isConnected) frames.push({ width: tray.offsetWidth, opacity: Number(getComputedStyle(tray).opacity) });
      }
      return { width, frames };
    });
    expect(collapse.frames.some(f => f.width > 0 && f.width < collapse.width)).toBe(true);
    expect(collapse.frames.every(f => f.opacity === 1)).toBe(true);
    await expect(dock.locator(".huddle-tray")).toHaveCount(0);
    await expect.poll(async () => (await dock.boundingBox())!.width).toBe(resting);
  } finally {
    await Promise.all([ada.context.close(), kai.context.close()]);
  }
});
