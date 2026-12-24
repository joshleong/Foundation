/**
 * Every kind of chart on the design page, day and night (docs/charts.md): each draws, no words run out of a card, under
 * 11 px or into each other, the pointer and the keys say what stands at a place on each, and with reduced motion they are
 * simply there. Made-up numbers. Evidence: docs/evidence/2026-12-23_chart-kinds/.
 */
import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CHART_TYPES } from "@foundation/protocol";
import { CLIENT } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-23_chart-kinds";
test.beforeAll(() => void mkdirSync(SHOTS, { recursive: true }));

for (const scheme of ["light", "dark"] as const)
  test(`every kind draws and can be read, ${scheme === "light" ? "by day" : "by night"}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1560, height: 7600 }, colorScheme: scheme, reducedMotion: "reduce" });
    await context.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada Test", email: "ada@normal.dev" } });
    const p = await context.newPage();
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto("/#/design/cards");
    const demos = p.locator("[data-chart-kind]");
    await expect(demos.first()).toBeAttached({ timeout: 30_000 });
    await demos.first().scrollIntoViewIfNeeded();
    const kinds = await demos.evaluateAll((els) => els.map((e) => e.querySelector("[data-chart]")!.getAttribute("data-chart")));
    expect(CHART_TYPES.filter((t) => !kinds.includes(t))).toEqual([]);
    expect(await p.locator("[data-entry]").count()).toBe(0);
    const bad = await demos.evaluateAll((els) =>
      els.flatMap((el) => {
        const card = el.getBoundingClientRect();
        const texts = [...el.querySelectorAll("svg text")].map((t) => ({ t, r: t.getBoundingClientRect(), size: parseFloat(getComputedStyle(t).fontSize) }));
        return texts.flatMap(({ t, r, size }, i) => {
          const say = (what: string) => `${el.getAttribute("data-chart-kind")}: “${t.textContent}” ${what}`;
          const out = r.left < card.left - 1 || r.right > card.right + 1 || r.top < card.top - 1 || r.bottom > card.bottom + 1;
          const hit = texts.slice(i + 1).find((o) => Math.min(r.right, o.r.right) - Math.max(r.left, o.r.left) > 2 && Math.min(r.bottom, o.r.bottom) - Math.max(r.top, o.r.top) > 4);
          return [...(out ? [say("runs out of the card")] : []), ...(size < 11 ? [say("is under 11 px")] : []), ...(hit ? [say(`meets “${hit.t.textContent}”`)] : [])];
        });
      }),
    );
    expect(bad).toEqual([]);
    for (const plot of await p.locator("[data-chart-kind] .chart-plot").all()) {
      await plot.focus();
      await p.keyboard.press("Home");
      await expect(plot.locator("[data-chart-readout]")).toBeVisible();
      // Escape is e2e/chart.spec.ts, on a grid: here an open dialog among the specimens takes it first
      await plot.blur();
      await expect(plot.locator("[data-chart-readout]")).toHaveCount(0);
    }
    expect(errors).toEqual([]);
    const sheet = demos.first().locator("xpath=..");
    await sheet.screenshot({ path: `${SHOTS}/every-kind-${scheme === "light" ? "day" : "night"}.png` });
    await context.close();
  });
