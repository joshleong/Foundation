/**
 * ChatForm's one row, and its icons (2026-12-31). The mark, the tabs, the open conversation, search and Open as app
 * share one row at a desk; search is an icon until it's asked for. The list folded to icons says what's waiting on
 * each, and one label beside the column names them, gliding from icon to icon; the Foundation rail does the same.
 * Pictures go to docs/evidence/2026-12-31_chatform-one-row/.
 */
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";
import { person, settle } from "./helpers";

const SHOTS = process.env.SHOTS ?? fileURLToPath(new URL("../../../docs/evidence/2026-12-31_chatform-one-row/", import.meta.url));
const tip = (p: Page) => p.locator(".f-tip.is-on.is-rail");
const box = async (p: Page, sel: string) => (await p.locator(sel).first().boundingBox())!;

test.describe.configure({ mode: "serial" });

for (const scheme of ["light", "dark"] as const) {
  const n = scheme === "light" ? "day" : "night";
  test(`one row, and icons that say what's waiting (${n})`, async ({ browser }) => {
    test.setTimeout(150_000);
    mkdirSync(SHOTS, { recursive: true });
    const ada = await person(browser, "Ada Lovelace", `ada.row-${n}@normal.dev`, "company", { colorScheme: scheme, viewport: { width: 1440, height: 900 } });
    const kai = await person(browser, "Kai Moreno", `kai.row-${n}@normal.dev`, "company", { colorScheme: scheme });
    const p = ada.page;
    const post = async (path: string, data: object) => {
      const r = await kai.context.request.post(path, { data });
      expect(r.ok(), await r.text()).toBeTruthy();
      return (await r.json()) as { channel: { id: string } };
    };
    const me = ((await (await ada.context.request.get("/api/me")).json()) as { user: { id: string } }).user.id;

    await p.goto("/?rafshim#/chat");
    await expect(p.locator(".chat-head-name")).toHaveText("general", { timeout: 20_000 });
    for (const [width, rows] of [[1440, 1], [1180, 1], [1024, 1], [800, 2]] as const) {
      await p.setViewportSize({ width, height: 800 });
      await settle(p, 500);
      const strip = await box(p, ".chat-strip");
      expect.soft(Math.round(strip.height), `rows at ${width}`).toBe(rows * 52 + 1);
      expect.soft(await p.locator(".chat-strip").evaluate((el) => el.scrollWidth - el.clientWidth), `overflow at ${width}`).toBeLessThanOrEqual(1);
      if (rows === 1) expect.soft(Math.abs((await box(p, ".chat-head-name")).y + 10 - ((await box(p, ".chat-tabs")).y + 16)), "one line").toBeLessThan(8);
      await p.screenshot({ path: `${SHOTS}/01_row-${width}-${n}.png` });
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    await expect(p.locator(".gather-profile, .chat-strip .chat-avatar")).toHaveCount(0);
    await expect(p.locator(".chat-strip [data-chat-window]")).toBeVisible();

    // search: an icon, then a field; Esc folds it
    await expect(p.locator("[data-chat-search]")).toHaveCount(0);
    await p.locator("[data-chat-search-open]").click();
    await expect(p.locator("[data-chat-search]")).toBeFocused();
    await p.screenshot({ path: `${SHOTS}/02_search-${n}.png`, clip: { x: 0, y: 40, width: 1440, height: 130 } });
    await p.keyboard.press("Escape");
    await expect(p.locator("[data-chat-search]")).toHaveCount(0);
    // the mark's menu holds your avatar and the server
    await p.getByRole("button", { name: "ChatForm team and account" }).click();
    await expect(p.locator(".chat-brand-pop [data-chat-profile]")).toBeVisible();
    await expect(p.locator(".chat-brand-pop .server-note")).toBeVisible();
    await p.screenshot({ path: `${SHOTS}/03_menu-${n}.png`, clip: { x: 0, y: 40, width: 620, height: 420 } });
    await p.keyboard.press("Escape");

    // what Kai says waits on the icons
    const shop = (await post("/api/chat/channels", { kind: "open", name: `shop-floor-${n}`, members: [me], request_id: `shop-${n}` })).channel.id;
    const print = (await post("/api/chat/channels", { kind: "open", name: `print-queue-${n}`, members: [me], request_id: `print-${n}` })).channel.id;
    const dm = (await post("/api/chat/channels", { kind: "dm", members: [me], request_id: `dm-${n}` })).channel.id;
    for (const [id, text] of [[shop, "The jig is back"], [shop, "Two more to cut"], [print, "@ada.lovelace rev C is on the bed"], [dm, "Lunch?"]])
      await post(`/api/chat/channels/${id}/messages`, { text, request_id: `${id}-${text}` });
    await p.locator("[data-chat-side-iconize]").click();
    const row = (id: string) => p.locator(`.chat-sidebar.is-icons [data-channel-row="${id}"]`);
    await expect(row(shop).locator(".chat-count")).toHaveText("2", { timeout: 15_000 });
    await expect(row(dm).locator(".chat-count.is-accent")).toHaveText("1");
    await expect(p.locator('[data-rail-view="chats"] .pane-badge')).toBeVisible();

    // the label: beside the column, soon, then along with the pointer
    await row(shop).hover();
    await expect(tip(p)).toHaveText(`#shop-floor-${n} · 2 unread`, { timeout: 250 });
    await settle(p, 300);
    const side = await box(p, ".chat-sidebar");
    const first = await box(p, ".f-tip");
    expect(Math.round(first.x - (side.x + side.width))).toBe(8);
    await p.screenshot({ path: `${SHOTS}/04_icons-${n}.png`, clip: { x: 0, y: 40, width: 480, height: 560 } });
    const ids = await p.locator(".chat-sidebar.is-icons [data-channel-row]").evaluateAll((els) => els.map((e) => e.getAttribute("data-channel-row")!));
    for (const id of ids) {
      await row(id).hover();
      await expect(tip(p)).toHaveCount(1);
      await settle(p, 260);
      const r = (await row(id).boundingBox())!;
      const t = await box(p, ".f-tip");
      expect(Math.abs(r.y + r.height / 2 - (t.y + t.height / 2)), "level with its icon").toBeLessThan(1.5);
      expect(Math.round(t.x), "one line").toBe(Math.round(first.x));
    }
    // it glides: part way between two icons just after the pointer moves on
    await p.evaluate((id) => {
      const w = window as unknown as { glides: number };
      w.glides = 0;
      const el = document.querySelector(".f-tip")!;
      const was = el.animate.bind(el);
      el.animate = ((...a: Parameters<typeof was>) => ((w.glides += 1), was(...a))) as typeof el.animate;
      void id;
    }, ids[0]);
    await row(ids[0]).hover();
    expect(await p.evaluate(() => (window as unknown as { glides: number }).glides)).toBe(1);

    // Foundation's own rail
    await p.locator('[data-rail-view="recent"]').hover();
    await expect(tip(p)).toHaveText("Recent");
    await p.locator('[data-rail-view="chats"]').hover();
    await expect(tip(p)).toContainText("Chats · ");
    await settle(p, 300);
    const rail = await box(p, "[data-side-rail]");
    expect(Math.round((await box(p, ".f-tip")).x - (rail.x + rail.width))).toBe(8);
    await p.screenshot({ path: `${SHOTS}/05_rail-${n}.png`, clip: { x: 0, y: 40, width: 480, height: 560 } });
    await p.mouse.move(800, 400);
    await expect(tip(p)).toHaveCount(0);

    // ChatForm's own window, and a phone
    const w = await ada.context.newPage();
    await w.setViewportSize({ width: 1200, height: 800 });
    await w.goto("/chatform/index.html?rafshim#/chat");
    await expect(w.locator(".chat-head-name")).toBeVisible({ timeout: 20_000 });
    await w.locator("[data-gather-skip]").click();
    await settle(w, 600);
    expect.soft(Math.round((await box(w, ".chat-strip")).height), "the window's row").toBe(53);
    await w.screenshot({ path: `${SHOTS}/06_window-${n}.png` });
    await w.close();
    await p.setViewportSize({ width: 390, height: 820 });
    await settle(p, 600);
    await expect(p.locator(".chat-tabs")).toBeHidden();
    expect.soft(Math.round((await box(p, ".chat-strip")).height), "a phone's row").toBe(53);
    await p.screenshot({ path: `${SHOTS}/07_phone-talk-${n}.png` });
    await p.locator("[data-chat-unfold]").first().click();
    await expect(p.locator(".chat-tabs")).toBeVisible();
    await settle(p, 400);
    await p.screenshot({ path: `${SHOTS}/08_phone-list-${n}.png` });
    await ada.context.close();
    await kai.context.close();
  });
}
