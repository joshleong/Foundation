import { expect, test } from "@playwright/test";
import { CLIENT } from "./helpers";

// Headless Chromium normally hides native scrollbars, including their hit area.
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] }, deviceScaleFactor: 2 });

for (const scheme of ["light", "dark"] as const) {
  test("Meeting transcripts use the same disappearing scroll line in " + scheme, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.request.post(CLIENT + "/auth/dev", { data: { name: "Ada Test", email: "ada@normal.dev" } });
    await page.goto("/#/design/chat");
    const specimens = {
      live: ".meeting-transcript-sample .huddle-lines",
      team: ".team-example .team-log ol",
      replay: "[data-rp-demo] [data-rp-transcript]",
      timeline: "[data-tl-meeting-demo] [data-rp-transcript]",
    };
    for (const [name, selector] of Object.entries(specimens)) {
      if (name === "timeline") {
        await page.goto("/#/design/floor");
        await page.locator("[data-tl-meeting-demo] [data-meeting-replay]").click();
      }
      const pane = page.locator(selector);
      // Give even the two-line team specimen a chance to overflow.
      await pane.evaluate((el) => { el.style.maxHeight = "104px"; });
      await pane.scrollIntoViewIfNeeded();
      await page.mouse.move(0, 0);
      await expect(pane).not.toHaveClass(/is-scrolling/);
      const thumb = () => pane.evaluate((el) => {
        // Ask Chromium to recompute the pseudo-element after hover changes.
        el.style.setProperty("--probe", String(performance.now()));
        const t = getComputedStyle(el, "::-webkit-scrollbar-thumb");
        return {
          color: t.backgroundColor, left: t.borderLeftWidth, right: t.borderRightWidth,
          clip: t.backgroundClip, gutter: (el as HTMLElement).offsetWidth - el.clientWidth,
        };
      });
      const rest = await thumb();
      await pane.hover();
      const active = await thumb();
      expect(rest, name).toMatchObject({ color: "rgba(0, 0, 0, 0)", left: "5px", right: "1px", clip: "content-box", gutter: 8 });
      expect(active.color, name).toContain("0.28");
      await page.mouse.move(0, 0);
      await pane.evaluate((el) => { el.scrollTop = el.scrollTop ? 0 : el.scrollHeight; });
      await expect(pane).toHaveClass(/is-scrolling/);
      expect((await thumb()).color).toEqual(active.color);
      await expect(pane).not.toHaveClass(/is-scrolling/);
      expect((await thumb()).color).toEqual(rest.color);
    }
  });
}
