/**
 * Hand control from ⌘K, the camera and the real tracker (src/hands), on a drawn hand: the camera is a stand-in that shows an
 * open hand and then one with thumb and finger together, and everything after it is what a person's camera goes through.
 * How a jointed hand is read from many sides is in test/hands.test.ts, and what a pinch then does to the grid in
 * quick.spec.ts. With a person's own hand it is still to be tried. Windows draws a pinch the tracker reads as half
 * closed, so there the ring is only seen to close. Nothing is fetched from anywhere but Foundation, and Stop closes the camera. Runs on a build too (E2E_BUILD).
 *
 *   npm run e2e -w @foundation/client -- hands
 */
import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, openKept, person, settle } from "./helpers";

const SHOTS = process.env.HANDS_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

test.use({ launchOptions: { args: [...(process.platform === "win32" ? ["--disable-gpu"] : []), "--enable-unsafe-swiftshader"] } });

test("the camera's hand is a ring on the grid, thumb and finger close it, and Stop closes the camera", async ({ browser }) => {
  test.setTimeout(150_000);
  const { context, page } = await person(browser, "Ada Hands", "ada-hands@normal.dev", "company", {});
  await context.addInitScript(() => {
    const w = window as unknown as { __hand: string; __asked: number; __track?: MediaStreamTrack };
    w.__hand = "\u{1F590}\u{1F3FC}";
    w.__asked = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      w.__asked++;
      const c = Object.assign(document.createElement("canvas"), { width: 640, height: 360 });
      const g = c.getContext("2d")!;
      const draw = () => {
        g.fillStyle = "#8d9299";
        g.fillRect(0, 0, 640, 360);
        g.font = '210px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji"';
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(w.__hand, 320 + Math.sin(performance.now() / 400) * 6, 190);
      };
      draw();
      setInterval(draw, 40);
      const stream = c.captureStream(25);
      w.__track = stream.getVideoTracks()[0];
      return stream;
    };
  });
  await openKept(context, page, "product-bom", "Hands");
  const elsewhere: string[] = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(CLIENT).origin) elsewhere.push(r.url());
  });
  type W = { __asked: number; __hand: string; __track?: MediaStreamTrack };
  expect(await page.evaluate(() => (window as unknown as W).__asked)).toBe(0);

  const card = page.locator(".hands-card");
  // if the tracker can't start, the check says why, as the page does (a build has no source files to ask)
  if (!process.env.E2E_BUILD) await page.evaluate(async () => {
    const { onHands, handsNow } = await import(/* @vite-ignore */ "/src/hands/session.ts" as string);
    onHands(() => handsNow().message && ((window as unknown as { __why: string }).__why = handsNow().message));
  });
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("with your hands");
  await page.locator(".cmd").getByText("Control the grid with your hands").click();
  await expect(card).toBeVisible();
  const seen = async () => ((await page.locator(".hand-cursor[data-shown]").count()) === 1 ? "a hand" : page.evaluate(() => (window as unknown as { __why?: string }).__why ?? "no hand yet"));
  await expect.poll(seen, { timeout: 60_000 }).toBe("a hand");
  const close = () => page.locator(".hand-cursor[data-shown] .hand-ring").first().evaluate((el) => Number((el as HTMLElement).style.getPropertyValue("--close")));
  const open = await close();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hands-open.png` });
  await page.evaluate(() => void ((window as unknown as W).__hand = "\u{1F44C}\u{1F3FC}"));
  await expect.poll(close, { timeout: 15_000 }).toBeGreaterThan(open + 0.2);
  const pinched = await close();
  if (process.platform === "linux") await expect(page.locator(".hand-cursor[data-shown] .hand-ring[data-held]")).toHaveCount(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hands-pinch.png` });
  console.log("hands", { open, pinched });

  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as W).__track!.readyState)).toBe("ended");
  await expect(page.locator(".hand-cursors")).toHaveCount(0);
  expect(elsewhere).toEqual([]);

  if (SHOTS) {
    await page.goto("/#/design");
    const demo = page.locator("[data-hands-demo]");
    await demo.scrollIntoViewIfNeeded({ timeout: 60_000 });
    await settle(page, 600);
    await demo.screenshot({ path: `${SHOTS}/hands-design.png` });
  }
  await context.close();
});
