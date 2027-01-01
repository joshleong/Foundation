/**
 * A quiet huddle's card (2026-12-31, Josh): its actions are pills that stand in from the edges, a menu goes when the
 * mouse rolls out of it, everyone who can be asked is one row that scrolls sideways and draws only who is in the frame,
 * the last huddle lies under the name as a sheet, and from above there are only the people and the name.
 *
 *   npm run e2e -w @foundation/client -- huddle-above
 */
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

const SHOTS = process.env.SHOTS ?? "../../docs/evidence/2026-12-31_huddle-from-above";
mkdirSync(SHOTS, { recursive: true });
type Win = { __foundation: { getState(): { panels: Record<string, object> }; setState(x: object): void } };
const NAMES = Array.from({ length: 24 }, (_, i) => `${["Kai", "Lea", "Ivo", "Noa", "Tom", "Mira"][i % 6]}${String.fromCharCode(97 + i)} Moreno`);

/** the camera at a scale, with the card in the frame */
const view = async (page: Page, scale: number) => {
  await page.evaluate((s) => (window as unknown as Win).__foundation.setState({ snapRequest: { kind: "view", x: 60, y: 90, scale: s, nonce: Math.random() } }), scale);
  await page.waitForTimeout(1300);
};

for (const colorScheme of ["light", "dark"] as const) {
  const day = colorScheme === "light" ? "day" : "night";
  test(`pills, a row of everyone, the last huddle's sheet, and the view from above (${day})`, async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await person(browser, "Ada Lovelace", `ada-above-${day}@normal.dev`, "company", { colorScheme, deviceScaleFactor: 2, permissions: ["camera", "microphone"] });
    try {
      for (const name of NAMES) {
        const c = await browser.newContext();
        await c.request.post(CLIENT + "/auth/dev", { headers: { origin: CLIENT }, data: { name, email: `${name.split(" ")[0].toLowerCase()}-above@normal.dev` } });
        await c.close();
      }
      const post = async (path: string, data: object) => (await context.request.post(CLIENT + path, { data })).json();
      const { id: board } = await post("/api/boards", { name: "Above " + day });
      const { result: { id } } = await post(`/api/boards/${board}/tools/open_huddle`, { name: "Internal heat exchangers" });
      await page.goto(`/?rafshim&board=${board}`);
      await waitLive(page);
      await page.evaluate((id) => {
        const f = (window as unknown as Win).__foundation, { panels } = f.getState();
        f.setState({ panels: { ...panels, [id]: { ...panels[id], w: 900, h: 660 } } });
      }, id);
      await view(page, 1);
      const card = page.locator(`[data-obj-id="${id}"]`);
      const shoot = async (name: string) => card.locator(".frame-card").screenshot({ path: `${SHOTS}/${name}-${day}.png`, animations: "disabled" });
      const acts = card.getByRole("group", { name: "Huddle options" });
      const group = card.getByRole("group", { name: "Suggested people" });
      await expect(group.locator(".together-seat")).toHaveCount(7, { timeout: 20_000 });

      await shoot("01_new");
      // ---- a new huddle has no sheet, and its name is in the middle of the room over the people
      await expect(card.locator("[data-last-huddle]")).toHaveCount(0);
      const face = (await card.locator(".frame-card").boundingBox())!;
      const title = (await card.locator(".meeting-title").boundingBox())!;
      const heads = Math.min(...await group.locator(".together-tag").evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top)));
      const pills = (await acts.boundingBox())!;
      expect(Math.abs(title.y + title.height / 2 - (pills.y + pills.height + heads) / 2), "the name is half way between").toBeLessThan(40);
      // ---- the actions are pills, in from the edges by as much at the top as at the side
      for (const b of await acts.locator(".meeting-act").all()) {
        expect(await b.evaluate((el) => [getComputedStyle(el).borderTopWidth, parseFloat(getComputedStyle(el).borderTopLeftRadius) >= el.clientHeight / 2])).toEqual(["1px", true]);
      }
      const last = (await acts.locator(".meeting-act").last().boundingBox())!;
      expect(face.x + face.width - last.x - last.width).toBeGreaterThanOrEqual(14);
      expect(last.y - face.y).toBeGreaterThanOrEqual(12);

      // ---- a menu goes when the mouse rolls out, and crossing into it is not rolling out
      const list = acts.getByRole("button", { name: "Invite list", exact: true });
      await list.click();
      const menu = card.locator(".meeting-invite-list");
      const at = (await menu.boundingBox())!;
      await page.mouse.move(at.x + 60, at.y + 60, { steps: 4 });
      await page.waitForTimeout(450);
      await expect(menu).toBeVisible();
      await page.mouse.move(face.x + 40, face.y + face.height / 2, { steps: 4 });
      await expect(menu).toHaveCount(0);
      await expect(page.locator(".f-tip.is-on")).toHaveCount(0);

      // ---- everyone: one row that turns under the wheel, with only who is in the frame drawn
      const key = card.getByRole("button", { name: /^Show all / });
      await expect(key.locator("svg")).toBeVisible();
      await key.click();
      const row = card.locator("[data-everyone]");
      await expect(row).toBeVisible();
      const total = Number(await row.locator(".together").evaluate((el) => getComputedStyle(el).getPropertyValue("--fig-n")));
      expect(total).toBeGreaterThan(24);
      const drawn = async () => group.locator(".together-seat").count();
      await expect.poll(drawn).toBeLessThan(total - 4);
      const first = await group.locator(".together-seat").first().getAttribute("data-together");
      await shoot("02_everyone");
      const box = (await row.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const zoom = await card.locator(".frame-card").evaluate((el) => el.getBoundingClientRect().width);
      for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 240); await page.waitForTimeout(30); }
      await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(400);
      expect(await card.locator(".frame-card").evaluate((el) => el.getBoundingClientRect().width), "the wheel turned the row, not the grid").toBeCloseTo(zoom, 0);
      expect(await group.locator(".together-seat").first().getAttribute("data-together"), "who left the frame is let go").not.toBe(first);
      expect(await drawn()).toBeLessThan(total - 4);
      // the frame is full: nobody missing at either edge
      const seats = await group.locator(".together-seat").evaluateAll((all) => all.map((el) => { const b = el.getBoundingClientRect(); return [b.left, b.right]; }));
      expect(Math.min(...seats.map((s) => s[0]))).toBeLessThanOrEqual(box.x);
      await card.getByLabel("Find a suggestion").fill("Kais");
      await expect(group.locator(".together-seat")).toHaveCount(2);
      await shoot("03_found");
      await card.getByRole("button", { name: "Show fewer" }).click();
      await expect(row).toHaveCount(0);
      await expect(group.locator(".together-seat")).toHaveCount(7);

      // ---- a huddle is held, something is said, it ends: it lies under the name
      const dock = card.locator(".meeting-footbar");
      if (await dock.getByRole("button", { name: "Mic on" }).count()) await dock.getByRole("button", { name: "Mic on" }).click();
      if (await dock.getByRole("button", { name: "Camera on" }).count()) await dock.getByRole("button", { name: "Camera on" }).click();
      await dock.getByRole("button", { name: "Start the huddle" }).click();
      await expect(card.locator(".huddle-status")).toContainText("Live", { timeout: 20_000 });
      for (const text of ["The brazed joint held at 60 bar.", "Keep the wall at 0.8 and move the port."])
        expect((await context.request.post(`${CLIENT}/api/huddles/${id}/lines`, { data: { board, text } })).ok()).toBe(true);
      await dock.getByRole("button", { name: "Leave", exact: true }).click();
      const sheet = card.locator("[data-last-huddle]");
      await expect(sheet).toContainText("The brazed joint held at 60 bar. Keep the wall at 0.8 and move the port.", { timeout: 20_000 });
      await expect(sheet).toContainText("Ada Lovelace");
      await page.mouse.move(4, 4);
      await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
      await page.waitForTimeout(700);
      await shoot("04_last-huddle");
      const over = (await sheet.boundingBox())!;
      expect(over.y).toBeGreaterThan((await card.locator(".meeting-title").boundingBox())!.y);
      expect(over.y + over.height, "clear of the people").toBeLessThan(Math.min(...await group.locator(".together-tag").evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top))));
      expect(await card.locator(".meeting-lobby").evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);

      // ---- from above: the people and the name, and nothing else, from the size its words stop being read at
      for (const [scale, name] of [[0.58, "05_above-58"], [0.3, "06_above-30"]] as const) {
        await view(page, scale);
        for (const part of [".meeting-quick", ".meeting-footbar", ".meeting-state", "[data-last-huddle]", ".together-plus", ".together-tag"])
          await expect(card.locator(part).first(), part + " at " + scale).toBeHidden();
        await expect(card.locator(".huddle-mark")).toHaveCSS("opacity", "0");
        await expect(card.locator(".meeting-title > span")).toBeVisible();
        await expect(group.locator(".together-seat")).toHaveCount(7);
        await shoot(name);
        // nothing of the pills is left in the picture the card's words are drawn in: the band over the name is its paper
        const band = await card.evaluate((el) => {
          const c = el.querySelector<HTMLCanvasElement>("canvas.ink")!;
          const lobby = el.querySelector(".meeting-lobby")!.getBoundingClientRect(), r = c.getBoundingClientRect();
          const title = el.querySelector(".meeting-title > span")!.getBoundingClientRect();
          const k = c.height / r.height, h = Math.floor((title.top - 2 - r.top) * k);
          const d = c.getContext("2d")!.getImageData(0, 0, c.width, Math.max(1, h)).data;
          let marks = 0;
          for (let i = 3; i < d.length; i += 4) if (d[i]) marks++;
          return { marks, h, lobby: lobby.height };
        });
        expect(band.h, "there is a band to look at").toBeGreaterThan(4);
        expect(band.marks, "no words over the name at " + scale).toBe(0);
      }
      await view(page, 1);
      await expect(card.locator(".meeting-quick")).toBeVisible();
      await expect(dock).toBeVisible();

      // ---- the sheet opens what it is the top of
      await sheet.click();
      await expect(card.locator(".huddle-session")).toHaveCount(1);
    } finally { await context.close(); }
  });
}

test("the specimens on the design page, day and night", async ({ browser }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, colorScheme, deviceScaleFactor: 2 });
    await page.goto(CLIENT + "/?rafshim#/design/chat");
    const card = page.locator(".is-last-sample");
    await card.scrollIntoViewIfNeeded({ timeout: 30_000 });
    await expect(card.locator("[data-last-huddle]")).toBeVisible();
    await page.waitForTimeout(1000);
    await card.screenshot({ path: `${SHOTS}/10_design-last-${colorScheme === "light" ? "day" : "night"}.png` });
    await page.close();
  }
});
