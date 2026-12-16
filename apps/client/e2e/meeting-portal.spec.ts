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

test("the Grid pin specimen shows a grip and keeps cursor followers compact", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    const page = await browser.newPage({ colorScheme });
    try {
      await page.goto(CLIENT + "/?rafshim#/design/chat");
      const example = page.locator(".meeting-portal-example");
      await example.scrollIntoViewIfNeeded({ timeout: 30_000 });
      await expect(example.locator('[data-corner="se"]')).toBeVisible();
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
    await room(page).getByRole("button", { name: "Start the huddle" }).click();
    await room(kai.page).getByRole("button", { name: "Join", exact: true }).click();
    const remote = room(kai.page).locator('[data-huddle-tile="Ada"]');
    await expect(remote.locator("video")).toBeVisible();
    const stream = await remote.locator("video").evaluateHandle((el: HTMLVideoElement) => el.srcObject);
    const mine = page.locator('[data-meeting-portal="me"]');
    const peer = kai.page.locator('[data-meeting-portal="peer"]');
    const grip = page.locator('.meeting-resize[data-corner="se"]');
    const nw = page.locator('.meeting-resize[data-corner="nw"]');
    const handle = room(page).getByRole("button", { name: "Drag my video to the grid" });
    await handle.press("Enter");
    await page.getByText("Place on grid", { exact: true }).click();
    await expect(mine).toBeFocused();
    await expect(peer).toBeDisabled();
    await expect(kai.page.locator(".meeting-resize")).toHaveCount(0);
    const size = async (w: number) => {
      for (const pin of [mine, peer]) {
        await expect.poll(async () => Math.round((await pin.boundingBox())!.width)).toBe(w);
        expect(Math.round((await pin.boundingBox())!.height)).toBe(Math.round(w * 2 / 3));
      }
      await expect(grip).toHaveAttribute("aria-valuenow", String(w));
    };
    await size(144);
    const after = (await mine.boundingBox())!;
    const p = await grab(page, grip);
    await page.mouse.move(p.x + 72, p.y + 48, { steps: 8 });
    await page.mouse.up();
    await size(216);
    const enlarged = (await mine.boundingBox())!;
    expect(Math.abs(enlarged.x - after.x)).toBeLessThan(1);
    expect(Math.abs(enlarged.y - after.y)).toBeLessThan(1);
    await shot(page, "portal-enlarged-day");
    await shot(kai.page, "portal-enlarged-night");
    const corner = await grab(page, nw);
    await page.mouse.move(corner.x + 30, corner.y + 20, { steps: 5 });
    await size(186);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await size(216);
    await mine.press("-");
    await size(208);
    await mine.press("Tab");
    await expect(grip).toBeFocused();
    await grip.press("Shift+ArrowRight");
    await size(240);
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
  } finally {
    await Promise.all([ada.context.close(), kai.context.close()]);
  }
});
