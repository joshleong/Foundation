/**
 * ChatForm's emoji, GIFs and media (2026-12-24), in a real browser: two people in one conversation at 1440 px and a
 * phone's width, day and night. Pictures go to docs/evidence/2026-12-24_chatform-media/.
 *
 *   E2E_SERVER_PORT=16800 E2E_CLIENT_PORT=16801 E2E_SLACK_PORT=16802 E2E_MESHY_PORT=16803 E2E_APP_PORT=16804 E2E_T3_PORT=16805 npm run e2e -w @foundation/client -- chatform-media.spec.ts
 */
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, expect, type Browser, type Page } from "@playwright/test";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = fileURLToPath(new URL("../../../docs/evidence/2026-12-24_chatform-media/", import.meta.url));

const composer = (p: Page) => p.locator('[data-chat-composer="channel"] textarea');
const message = (p: Page, text: string) => p.locator(".chat-timeline .chat-msg", { hasText: text }).last();

async function openChat(p: Page) {
  await p.goto(`${CLIENT}/#/chat`);
  await expect(p.locator(".chatform")).toBeVisible({ timeout: 30_000 });
  await expect(p.locator(".chat-head-name")).toHaveText("general", { timeout: 30_000 });
}
async function say(p: Page, text: string) {
  await composer(p).fill(text);
  await composer(p).press("Enter");
  await expect(message(p, text)).toBeVisible();
}

// off this machine's GPU, which another session may be using
test.use({ launchOptions: { args: ["--disable-gpu"] } });
test.describe.configure({ mode: "serial" });
test.beforeAll(() => void mkdirSync(SHOTS, { recursive: true }));

test("on #/design: the media specimens, day and night, and at a phone's width", async ({ browser }) => {
  test.setTimeout(240_000);
  for (const [scheme, width, name] of [["light", 1440, "01_design-day"], ["dark", 1440, "01_design-night"], ["light", 375, "01_design-375-day"], ["dark", 375, "01_design-375-night"]] as const) {
    const c = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
    const p = await c.newPage();
    await p.goto("/#/design/chat");
    const part = p.locator("[data-media-demo]");
    await expect(part.locator("[data-emoji]").first()).toBeVisible({ timeout: 60_000 });
    await part.scrollIntoViewIfNeeded();
    await settle(p, 900);
    await part.screenshot({ path: `${SHOTS}${name}.png` });
    await c.close();
  }
});

test("emoji: picked by keyboard, completed as typed, toned, used most, reacted with and seen by whom", async ({ browser }) => {
  test.setTimeout(240_000);
  const ada = await person(browser, "Ada Lovelace", "ada@normal.dev");
  const kai = await person(browser, "Kai Moreno", "kai@normal.dev");
  for (const x of [ada, kai]) await x.context.request.post(`${CLIENT}/api/chat/slack/nudge`, { data: { dismissed: true } });
  const a = ada.page;
  // nothing of the set is fetched until it is wanted (from a fresh load of the page on)
  const asked: string[] = [];
  a.on("request", (r) => void (/emojiData|emojiSet/.test(r.url()) && asked.push(r.url())));
  await openChat(a);
  await a.reload();
  await expect(composer(a)).toBeVisible({ timeout: 30_000 });
  await settle(a, 1500);
  expect(asked).toEqual([]);

  // completion: a word finds it, Enter takes it, and the message isn't sent by that Enter
  await composer(a).pressSequentially("Ship it :rocke", { delay: 30 });
  await expect(a.locator(".chat-ac [role=option]").first()).toContainText(":rocket:");
  await composer(a).press("Enter");
  await expect(composer(a)).toHaveValue(/Ship it 🚀\s?$/);
  expect(asked.length).toBeGreaterThan(0);
  // a whole :name: becomes its emoji as its second colon is typed
  await composer(a).fill("");
  await composer(a).pressSequentially("quick :fox_face:", { delay: 30 });
  await expect(composer(a)).toHaveValue("quick 🦊");
  // a time, a port and a URL are left alone, and Enter sends them
  await composer(a).fill("");
  await composer(a).pressSequentially("See you at 10:30 on http://localhost:8080", { delay: 15 });
  await expect(a.locator(".chat-ac")).toHaveCount(0);
  await composer(a).press("Enter");
  await expect(message(a, "See you at 10:30 on http://localhost:8080")).toBeVisible();

  // the picker, by keyboard from end to end: open, find, move, take
  const button = a.locator('[data-chat-composer="channel"] button[aria-label="Emoji"]');
  await button.focus();
  await a.keyboard.press("Enter");
  const picker = a.locator(".chat-emoji-picker");
  await expect(picker.locator('[data-emoji-group="flags"], [data-emoji-group="symbols"]').first()).toBeVisible();
  await expect(picker.locator(".chat-emoji-search")).toBeFocused();
  expect(await picker.locator("[data-emoji]").count()).toBeLessThan(260);
  await settle(a, 400);
  await a.screenshot({ path: `${SHOTS}02_picker-1440-night.png` });
  await a.keyboard.type("wave");
  await expect(picker.locator("[data-emoji]").first()).toHaveAttribute("data-emoji", "👋");
  await a.keyboard.press("ArrowDown");
  await a.keyboard.press("ArrowUp");
  await a.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);

  // a skin tone, once chosen, is kept: in the picker, in completion, and after a reload
  await button.click();
  await picker.locator("[data-emoji-tone]").click();
  await picker.locator('.chat-emoji-tone[aria-label="Medium"]').click();
  // what this system can't draw is left out; the flags are the page's own, so they are there
  const kept = await a.evaluate(() => JSON.parse(localStorage.getItem("chatform-emoji-undrawn") ?? "null") as { chars: string[] });
  console.log(`not drawn here, so not offered: ${kept.chars.length} (${kept.chars.map((c) => `U+${c.codePointAt(0)!.toString(16)}`).join(" ")})`);
  expect(kept.chars.length).toBeLessThan(200);
  await picker.locator(".chat-emoji-search").fill("germany");
  await expect(picker.locator("[data-emoji]").first()).toHaveAttribute("data-emoji", "🇩🇪");
  await picker.locator(".chat-emoji-search").fill("thumbs up");
  await expect(picker.locator("[data-emoji]").first()).toHaveAttribute("data-emoji", "👍🏽");
  await a.keyboard.press("Enter");
  await expect(composer(a)).toHaveValue("👍🏽");
  await composer(a).fill("");
  await a.reload();
  await expect(composer(a)).toBeVisible({ timeout: 30_000 });
  await composer(a).pressSequentially(":clap", { delay: 30 });
  await expect(a.locator(".chat-ac [role=option]").first()).toContainText("👏🏽");
  await composer(a).press("Escape");
  await composer(a).fill("");

  // reactions: the quick ones are her most used, and Kai sees who
  await say(a, "Rev C is on the printer.");
  await message(a, "Rev C is on the printer.").hover();
  const quick = message(a, "Rev C is on the printer.").locator(".chat-hoverbar-quick");
  await expect(quick).toHaveCount(3);
  await expect(quick.filter({ hasText: "🚀" })).toHaveCount(1);
  await quick.filter({ hasText: "🚀" }).click();
  const k = kai.page;
  await openChat(k);
  const pill = message(k, "Rev C is on the printer.").locator('[data-reaction="🚀"]');
  await expect(pill).toContainText("1", { timeout: 10_000 });
  await pill.click();
  await expect(pill).toHaveAttribute("data-tip", "You and Ada Lovelace reacted with :rocket:");
  await k.mouse.move(700, 20);
  await pill.hover();
  await expect(k.locator(".f-tip.is-on")).toContainText("You and Ada Lovelace reacted with :rocket:");
  // a finger's long press says who, and doesn't take the reaction back
  await pill.dispatchEvent("pointerdown", { pointerType: "touch", clientX: 10, clientY: 10, bubbles: true });
  await expect(k.locator('[data-reaction-who="🚀"] li')).toHaveText(["You", "Ada Lovelace"]);
  await pill.dispatchEvent("pointerup", { pointerType: "touch", bubbles: true });
  await pill.dispatchEvent("click");
  await expect(pill).toContainText("2");
  await settle(k, 300);
  await k.screenshot({ path: `${SHOTS}03_who-reacted-1440-night.png` });
  await k.keyboard.press("Escape");
  await ada.context.close();
  await kai.context.close();
});

/** the frames the browser presents while a person's wheel moves what is under (x, y): the gaps between them, in ms */
async function wheel(browser: Browser, p: Page, x: number, y: number, distance: number) {
  const cdp = await p.context().newCDPSession(p);
  await browser.startTracing(p, { categories: ["viz"] });
  await cdp.send("Input.synthesizeScrollGesture", { x, y, yDistance: -distance, speed: 1500, gestureSourceType: "mouse" });
  const trace = JSON.parse((await browser.stopTracing()).toString()) as { traceEvents: Array<{ name: string; ph: string; ts: number }> };
  const at = trace.traceEvents.filter((e) => e.name === "Display::DrawAndSwap" && e.ph === "X").map((e) => e.ts / 1000).sort((a, b) => a - b);
  const gaps = at.slice(1).map((t, i) => t - at[i]).sort((a, b) => a - b);
  return { frames: at.length, median: gaps[gaps.length >> 1], p95: gaps[Math.floor(gaps.length * 0.95)] };
}

test("the emoji picker opens fast, keeps few cells in the page and scrolls within a frame's time", async ({ browser }) => {
  test.setTimeout(240_000);
  const p = await person(browser, "Noa Berg", "noa@normal.dev", "company", { colorScheme: "light" });
  await p.context.request.post(`${CLIENT}/api/chat/slack/nudge`, { data: { dismissed: true } });
  await openChat(p.page);
  const open = () =>
    p.page.evaluate(async () => {
      const b = document.querySelector<HTMLElement>('[data-chat-composer="channel"] button[aria-label="Emoji"]')!;
      const t = performance.now();
      b.click();
      while (!document.querySelector('.chat-emoji-picker [data-emoji-group="smileys"]')) await new Promise(requestAnimationFrame);
      return performance.now() - t;
    });
  await p.page.locator('[data-chat-composer="channel"] button[aria-label="Emoji"]').hover();
  await p.page.waitForTimeout(1500);
  const first = await open();
  const list = (await p.page.locator(".chat-emoji-scroll").boundingBox())!;
  const roll = await wheel(browser, p.page, list.x + list.width / 2, list.y + list.height / 2, 4500);
  const moved = await p.page.locator(".chat-emoji-scroll").evaluate((el) => el.scrollTop);
  const cells = await p.page.locator(".chat-emoji-picker [data-emoji]").count();
  await p.page.keyboard.press("Escape");
  const again = await open();
  const ms = (x: number) => `${x.toFixed(1)} ms`;
  console.log(`emoji picker: first open ${ms(first)}, again ${ms(again)}; ${cells} cells in the page`);
  console.log(`  a wheel's ${moved.toFixed(0)} px: ${roll.frames} frames, ${ms(roll.median)} apart (p95 ${ms(roll.p95)})`);
  expect(moved).toBeGreaterThan(4000);
  expect(roll.median).toBeLessThan(20);
  expect(cells).toBeLessThan(260);
  await p.context.close();
});

test("on a phone's width: the picker fits, by day", async ({ browser }) => {
  test.setTimeout(240_000);
  const p = await person(browser, "Noa Berg", "noa@normal.dev", "company", { colorScheme: "light" });
  await p.page.setViewportSize({ width: 375, height: 760 });
  await p.page.goto(`${CLIENT}/#/chat`);
  await p.page.locator(".chat-side-row", { hasText: "general" }).click();
  await expect(composer(p.page)).toBeVisible();
  await p.page.locator('[data-chat-composer="channel"] button[aria-label="Emoji"]').click();
  const picker = p.page.locator(".chat-emoji-picker");
  await expect(picker.locator("[data-emoji]").first()).toBeVisible();
  await settle(p.page, 600);
  await p.page.screenshot({ path: `${SHOTS}04_picker-375-day.png` });
  const box = (await picker.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(375);
  await p.context.close();
});
