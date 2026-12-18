import { expect, test, type Page } from "@playwright/test";
import { CLIENT, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-15_section-uploads";

test("upload specimens fit a narrow section and show image previews", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    const page = await browser.newPage({ colorScheme, deviceScaleFactor: 2 });
    await page.goto(`${CLIENT}/?rafshim#/design/cards`);
    const samples = page.locator(".uploads-demo");
    const tray = samples.locator(".upload-tray.is-folded.is-ok");
    await expect(tray).toBeVisible({ timeout: 20000 });
    await tray.scrollIntoViewIfNeeded();
    await expect(tray.locator("img")).toHaveCount(2);
    for (const width of [260, 400, 560]) {
      await tray.evaluate((el, w) => { el.style.width = w + "px"; }, width);
      await expect.poll(() => tray.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
      expect(await tray.locator(".upload-title").evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
      if (width === 260) await tray.screenshot({ path: `${SHOTS}/sample-${colorScheme}.png` });
    }
    await page.close();
  }
});

const section = ".section-card[data-section-id]";

async function drop(page: Page, names: string[], index = 0) {
  await page.locator(section).nth(index).evaluate(async (target, names) => {
    const files = new DataTransfer();
    for (const [i, name] of names.entries()) {
      const c = new OffscreenCanvas(320, 250);
      const g = c.getContext("2d")!;
      g.fillStyle = ["#315161", "#ce9658", "#72866f", "#343739"][i];
      g.fillRect(0, 0, 320, 250);
      g.strokeStyle = "white";
      g.lineWidth = 12;
      g.beginPath();
      g.arc(160, 125, 64 + i * 8, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = "white";
      g.fillRect(130, 95, 60, 60);
      files.items.add(new File([await c.convertToBlob()], name, { type: "image/png" }));
    }
    target.dispatchEvent(new DragEvent("drop", { dataTransfer: files, bubbles: true, cancelable: true }));
  }, names);
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`a receipt stays with its section, contains only small previews and dismisses after a real upload · ${colorScheme}`, async ({ browser }) => {
    const page = await browser.newPage({ colorScheme, viewport: { width: 1200, height: 800 } });
    const headers = { origin: CLIENT };
    const board = `uploads-${colorScheme}`;
    const auth = await page.request.post(`${CLIENT}/auth/dev`, { headers, data: { name: "Ada", email: "admin@normal.dev" } });
    expect(auth.ok()).toBeTruthy();
    const created = await page.request.post(`${CLIENT}/api/boards`, { headers, data: { name: board } });
    expect(created.ok()).toBeTruthy();
    await page.addInitScript(() => localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false })));
    await page.goto(`/?rafshim&board=${board}`);
    await waitLive(page);
    await page.waitForTimeout(900);
    let letThrough!: () => void;
    const wait = new Promise<void>(resolve => { letThrough = resolve; });
    let rejected = false;
    await page.route("**/api/files?**", async route => {
      if (route.request().url().includes("retry.png") && !rejected) {
        rejected = true;
        return route.fulfill({ status: 503, json: { error: "Connection interrupted" } });
      }
      await wait;
      await route.continue();
    });
    const card = page.locator(section).first();
    const tray = card.locator(".upload-tray");
    await drop(page, ["Housing.png", "Inlet.png", "Fan.png", "Shroud.png"]);
    await expect(tray.locator(".upload-title")).toHaveText("Uploading 1 of 4");
    await expect(tray.locator("img")).toHaveCount(3);
    await expect.poll(() => tray.locator("img").evaluateAll(nodes => nodes.map(n => (n as HTMLImageElement).naturalWidth))).toEqual([72, 72, 72]);
    await page.waitForTimeout(900);
    expect(await tray.evaluate(el => {
      const r = el.getBoundingClientRect(), s = el.closest(".section-card")!.getBoundingClientRect();
      return r.left > s.left && r.top > s.top && r.right < s.right && r.bottom < s.bottom;
    })).toBeTruthy();
    await page.screenshot({ path: `${SHOTS}/section-${colorScheme}.png` });
    await tray.getByRole("button", { name: "Expand uploads" }).click();
    await expect(tray.locator(".upload-row")).toHaveCount(4);
    await expect(tray.locator(".is-sending")).toHaveCount(3);
    await tray.getByRole("button", { name: "Collapse uploads" }).click();
    letThrough();
    await expect(tray.locator(".upload-title")).toHaveText("4 added");
    await tray.screenshot({ path: `${SHOTS}/added-${colorScheme}.png` });
    await expect(tray).toHaveCount(0, { timeout: 6000 });
    // Reject one request, then retry the actual file through the real server.
    await drop(page, ["retry.png"]);
    await expect(tray.locator(".upload-row-err")).toHaveText("Connection interrupted");
    await page.waitForTimeout(800);
    await tray.screenshot({ path: `${SHOTS}/retry-${colorScheme}.png` });
    if (colorScheme === "light") {
      // A failure in A1 must not hold open, expand or dismiss the neighbour’s receipt.
      await card.evaluate(el => (window as unknown as { __foundation: { splitSection(id: string, axis: string): void } })
        .__foundation.splitSection(el.dataset.sectionId!, "h"));
      const second = page.locator(section).nth(1);
      await expect(second).toBeAttached();
      await drop(page, ["Second.png"], 1);
      await expect(second.locator(".upload-title")).toHaveText("1 added");
      await expect(second.locator(".upload-tray")).toHaveCount(0, { timeout: 6000 });
      await expect(tray.locator(".upload-title")).toHaveText("1 didn't upload");
    }
    await tray.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(tray.locator(".upload-title")).toHaveText("1 added");
    await tray.getByRole("button", { name: "Dismiss uploads" }).click();
    await expect(tray).toHaveCount(0);
    await page.close();
  });
}
