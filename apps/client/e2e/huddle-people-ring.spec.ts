/**
 * A quiet huddle's people, by the card they stand on (2026-12-28, Josh): a few along the foot of a short card, many round
 * the edges of a tall one; the dot by a name and the arm say where someone is; Invite opens to the left of the name and
 * the plus on the chest lights; the pill is over the card's bottom edge, and everyone is cut by that edge.
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, waitLive } from "./helpers";

const shots = process.env.RING_SHOTS;
const NAMES = ["Kai Moreno", "Lea Okafor", "Ivo Sato", "Noa Berg", "Tom Reyes", "Mira Chen", "Sol Adeyemi", "Jun Park", "Ana Ruiz", "Max Weber", "Isla Quinn"];

type Win = { __foundation: { getState(): { panels: Record<string, object> }; setState(x: object): void } };
async function sized(page: Page, id: string, w: number, h: number) {
  await page.evaluate(([id, w, h]) => {
    const f = (window as unknown as Win).__foundation, { panels } = f.getState();
    f.setState({ panels: { ...panels, [id]: { ...panels[id], w, h } } });
  }, [id, w, h] as const);
  await page.waitForTimeout(500);
  await page.evaluate((id) => (window as unknown as Win).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), id);
  await page.waitForTimeout(1500);
}

for (const scheme of ["light", "dark"] as const) {
  test(`a short card has a row, a tall one a ring, and where someone is comes from who may be seen, ${scheme}`, async ({ browser }) => {
    test.setTimeout(150_000);
    const look = { colorScheme: scheme, reducedMotion: "no-preference", viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 } as const;
    const open: BrowserContext[] = [];
    const mail = (name: string) => `${name.split(" ")[0].toLowerCase()}-ring@normal.dev`;
    try {
      const ada = await person(browser, "Ada Lovelace", "ada-ring@normal.dev", "company", look);
      open.push(ada.context);
      for (const name of NAMES.slice(2)) {
        const c = await browser.newContext();
        await c.request.post(CLIENT + "/auth/dev", { headers: { origin: CLIENT }, data: { name, email: mail(name) } });
        await c.close();
      }
      const post = async (path: string, data: object) => (await ada.context.request.post(CLIENT + path, { data })).json();
      const { id: board } = await post("/api/boards", { name: "Ring " + scheme });
      const { result: { id } } = await post(`/api/boards/${board}/tools/open_huddle`, { name: "Airform design review" });
      // one on this grid, one on a grid of their own that Ada cannot see
      const kai = await person(browser, "Kai Moreno", mail("Kai"), board);
      open.push(kai.context);
      const lea = await person(browser, "Lea Okafor", mail("Lea"));
      open.push(lea.context);
      const own = await (await lea.context.request.post(CLIENT + "/api/boards", { data: { name: "Lea alone", restricted: true } })).json();
      await lea.page.goto(`/?rafshim&board=${own.id}`);

      const { page } = ada;
      await page.goto(`/?rafshim&board=${board}`);
      await waitLive(page);
      const card = page.locator(`[data-obj-id="${id}"]`);
      const group = card.getByRole("group", { name: "Suggested people" });
      const seat = (name: string) => group.locator(`[data-together="${name}"]`);
      const shoot = async (name: string) => {
        if (!shots) return;
        mkdirSync(shots, { recursive: true });
        const b = (await card.locator(".frame-card").boundingBox())!;
        await page.screenshot({ path: `${shots}/${name}-${scheme}.png`, clip: { x: Math.max(0, b.x - 16), y: Math.max(0, b.y - 16), width: b.width + 32, height: Math.min(1000 - Math.max(0, b.y - 16), b.height + 56) } });
      };

      // ---- short: the row at the foot
      await sized(page, id, 620, 420);
      await expect(group).not.toHaveClass(/is-ring/);
      await expect(group.locator(".together-seat")).toHaveCount(7);
      await expect(seat("Kai Moreno")).toHaveAttribute("data-presence", "here", { timeout: 15_000 });
      await expect(seat("Lea Okafor")).toHaveAttribute("data-presence", "online");
      // being on a grid Ada can't see says no more than that they are online
      await expect(seat("Lea Okafor")).toHaveAttribute("aria-description", "Online");
      await expect(group.locator('[data-presence="offline"]').first()).toHaveAttribute("aria-description", /Offline$/);
      expect(await seat("Kai Moreno").locator(".together-arm").evaluate((el) => getComputedStyle(el).animationName)).toBe("together-wave");
      expect(await seat("Lea Okafor").locator(".together-arm").evaluate((el) => getComputedStyle(el).animationName)).toBe("none");

      // the card is held by its icon, its name is said once, and its actions are at the top right
      await expect(card.locator(".frame-header .huddle-mark")).toBeVisible();
      const face = (await card.locator(".frame-card").boundingBox())!;
      const acts = card.getByRole("group", { name: "Huddle options" });
      for (const name of ["Set up review", "Previous huddles", "Invite list"]) {
        const b = (await acts.getByRole("button", { name, exact: true }).boundingBox())!;
        expect(b.x).toBeGreaterThan(face.x + face.width / 2);
        expect(b.y + b.height).toBeLessThan(face.y + face.height * 0.15);
      }
      // the pill is over the bottom edge; the people run to that edge
      const pill = (await card.locator(".meeting-pill").boundingBox())!;
      const floor = face.y + face.height;
      expect(pill.y).toBeLessThan(floor - 8);
      expect(pill.y + pill.height).toBeGreaterThan(floor + 8);
      for (const bottom of await group.locator(".together-stand").evaluateAll((all) => all.map((el) => el.getBoundingClientRect().bottom)))
        expect(Math.abs(bottom - floor)).toBeLessThan(3);
      // "Show all" is over the row's right end
      const all = card.getByRole("button", { name: /^Show all / });
      const more = (await all.boundingBox())!;
      expect(more.x).toBeGreaterThan(face.x + face.width * 0.7);
      expect(more.y).toBeGreaterThan(face.y + face.height * 0.3);
      await shoot("01_short-row");

      // ---- pointed at: Invite opens left of the name, the plus lights
      const plus = seat("Kai Moreno").locator(".together-plus");
      const quiet = await plus.evaluate((el) => getComputedStyle(el).backgroundColor);
      await seat("Kai Moreno").hover();
      await page.waitForTimeout(700);
      const word = (await seat("Kai Moreno").locator(".together-word > span").boundingBox())!;
      const name = (await seat("Kai Moreno").locator(".together-name").boundingBox())!;
      expect(word.width).toBeGreaterThan(20);
      expect(word.x + word.width).toBeLessThanOrEqual(name.x + 1);
      expect(Math.abs(word.y + word.height / 2 - name.y - name.height / 2)).toBeLessThan(4);
      expect(await plus.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(quiet);
      await shoot("02_hover-invite");
      await page.mouse.move(4, 4);

      // ---- the list: a real one, closed by Esc with the focus back
      const list = acts.getByRole("button", { name: "Invite list", exact: true });
      await list.click();
      const people = card.getByRole("list", { name: "People" });
      await expect(people.getByRole("listitem")).toHaveCount(Math.max(NAMES.length, await people.getByRole("listitem").count()));
      await expect(people.getByRole("listitem").filter({ hasText: "Kai Moreno" })).toContainText("On this Grid");
      await expect(people.getByRole("listitem").filter({ hasText: "Lea Okafor" })).toContainText("Online, not on this Grid");
      await shoot("03_invite-list");
      await page.keyboard.press("Escape");
      await expect(people).toHaveCount(0);
      await expect(list).toBeFocused();

      // ---- tall: round the edges, and the card doesn't scroll
      await sized(page, id, 700, 820);
      await expect(group).toHaveClass(/is-ring/);
      const tall = (await card.locator(".frame-card").boundingBox())!;
      const heads = await group.locator(".together-seat").evaluateAll((els) => els.map((el) => { const b = el.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }));
      expect(heads.length).toBeGreaterThanOrEqual(12);
      for (const [x, y] of heads) {
        expect(x).toBeGreaterThan(tall.x); expect(x).toBeLessThan(tall.x + tall.width);
        expect(y).toBeGreaterThan(tall.y + tall.height * 0.15); expect(y).toBeLessThan(tall.y + tall.height);
      }
      const third = tall.y + tall.height * 0.55;
      expect(heads.filter(([x, y]) => x < tall.x + tall.width * 0.25 && y < third).length).toBeGreaterThan(0);
      expect(heads.filter(([x, y]) => x > tall.x + tall.width * 0.75 && y < third).length).toBeGreaterThan(0);
      expect(await card.locator(".meeting-lobby").evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
      await page.mouse.move(4, 4);
      await page.locator(".grid-viewport").evaluate(() => (document.activeElement as HTMLElement)?.blur());
      await page.waitForTimeout(500);
      await shoot("04_tall-ring");

      // ---- the plus really invites, by the path the seats always had
      const box = (await plus.boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      const asked = group.getByRole("button", { name: "Kai Moreno: invited" });
      await expect(asked).toBeEnabled();
      await expect.poll(async () => {
        const { channels } = await (await kai.context.request.get(CLIENT + "/api/chat")).json();
        return channels.filter((c: { kind: string; members: { name: string }[] }) => c.kind === "dm" && c.members.some((m) => m.name === "Ada Lovelace")).length;
      }).toBe(1);

      // ---- pressed again, it is taken back: the word says so first, and the message that asked him is gone
      const pings = async () => {
        const { channels } = await (await kai.context.request.get(CLIENT + "/api/chat")).json();
        const dm = channels.find((c: { kind: string; members: { name: string }[] }) => c.kind === "dm" && c.members.some((m) => m.name === "Ada Lovelace"));
        const { messages } = await (await kai.context.request.get(CLIENT + "/api/chat/channels/" + dm.id + "/messages")).json();
        return messages.filter((m: { deletedAt: number | null }) => !m.deletedAt).length;
      };
      expect(await pings()).toBe(1);
      await page.waitForTimeout(800); // (a double press is one invitation, not one taken back)
      await asked.hover();
      await expect.poll(() => asked.locator(".together-word").evaluate((el) => getComputedStyle(el, "::after").display)).toBe("block");
      await shoot("05_hover-un-invite");
      await asked.click();
      await expect(group.getByRole("button", { name: "Invite Kai Moreno" })).toBeEnabled();
      await expect.poll(pings).toBe(0);

      // ---- motion turned down: nobody loops
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: scheme });
      expect(await group.locator(".together-arm, .together-body, .together-head").evaluateAll((els) => els.every((el) => getComputedStyle(el).animationName === "none"))).toBe(true);
    } finally {
      await Promise.all(open.map((c) => c.close()));
    }
  });
}
