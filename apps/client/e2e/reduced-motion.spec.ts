/**
 * With reduced motion on, nothing loops: every looping animation in the app has a specimen on the design page or runs
 * on the grid, and none of them is still going there. An animation cut to 1 ms with no end restarted hundreds of times
 * a second, for the people who asked for less of it. Something that stopped is still seen (its resting look, not a
 * keyframe that hides it).
 *
 *   npm run e2e -w @foundation/client -- reduced-motion
 */
import { test, expect, type Page } from "@playwright/test";
import { CLIENT, person, settle } from "./helpers";

/** the stylesheet animations still looping, by keyframes and element */
const loops = (p: Page) =>
  p.evaluate(() => [
    ...new Set(
      document
        .getAnimations()
        .filter((a): a is CSSAnimation => a instanceof CSSAnimation && a.playState === "running" && a.effect?.getTiming().iterations === Infinity)
        .map((a) => `${a.animationName} on ${((a.effect as KeyframeEffect).target as Element | null)?.getAttribute("class") ?? "?"}`),
    ),
  ].sort());

/** what the page does by itself in three still seconds */
async function idleWork(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const read = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const a = await read();
  await page.waitForTimeout(3000);
  const b = await read();
  await cdp.detach();
  return { busyMs: Math.round((b.TaskDuration - a.TaskDuration) * 1000), styleRecalcs: b.RecalcStyleCount - a.RecalcStyleCount };
}

test("nothing loops when reduced motion is on: the grid and the design page", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada Test", "ada@normal.dev", "company", { reducedMotion: "reduce" });
  await settle(page, 1500);
  const onGrid = await loops(page);
  await page.goto(`${CLIENT}/#/design`);
  await expect(page.locator(".design-main")).toBeVisible({ timeout: 30_000 }); // the longest page there is, on a server just started
  await settle(page, 2500);
  const onDesign = await loops(page);
  console.log(`still looping: grid ${onGrid.length}, design page ${onDesign.length}; design page at rest: ${JSON.stringify(await idleWork(page))}`);
  expect(onGrid).toEqual([]);
  expect(onDesign).toEqual([]);
  await context.close();
});
