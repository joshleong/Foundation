/**
 * ChatForm's emoji, GIFs and media (2026-12-24), in a real browser: two people in one conversation at 1440 px and a
 * phone's width, day and night. Pictures go to docs/evidence/2026-12-24_chatform-media/.
 *
 *   E2E_SERVER_PORT=16800 E2E_CLIENT_PORT=16801 E2E_SLACK_PORT=16802 E2E_MESHY_PORT=16803 E2E_APP_PORT=16804 E2E_T3_PORT=16805 npm run e2e -w @foundation/client -- chatform-media.spec.ts
 */
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, expect, type Browser, type Page } from "@playwright/test";
import { movingGif } from "../src/chat/demoGif";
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
/** a picture with something to see in it, drawn by the page */
async function picture(p: Page, w: number, h: number, words = "rev C"): Promise<Buffer> {
  const url = await p.evaluate(([w, h, words]) => {
    const c = document.createElement("canvas");
    c.width = w as number;
    c.height = h as number;
    const g = c.getContext("2d")!;
    const grad = g.createLinearGradient(0, 0, c.width, c.height);
    grad.addColorStop(0, "steelblue");
    grad.addColorStop(1, "salmon");
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "white";
    g.font = `bold ${Math.round(c.height / 4)}px sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(words as string, c.width / 2, c.height / 2);
    return c.toDataURL("image/png");
  }, [w, h, words]);
  return Buffer.from(url.split(",")[1], "base64");
}

const gif = (w: number, h: number, frames: number, bar?: [number, number, number]) => Buffer.from(movingGif(w, h, frames, bar));

test.describe.configure({ mode: "serial" });
test.beforeAll(() => void mkdirSync(SHOTS, { recursive: true }));

test("on #/design: the media specimens, day and night, and at a phone's width", async ({ browser }) => {
  test.setTimeout(240_000);
  for (const [scheme, width, name] of [["light", 1440, "01_design-day"], ["dark", 1440, "01_design-night"], ["light", 390, "01_design-390-day"], ["dark", 390, "01_design-390-night"]] as const) {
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

test("company emoji: a person adds one, both use it, a moving one holds still when asked, and a removed one still draws", async ({ browser }) => {
  test.setTimeout(240_000);
  const ada = await person(browser, "Ada Lovelace", "ada@normal.dev");
  const kai = await person(browser, "Kai Moreno", "kai@normal.dev", "company", { colorScheme: "light", reducedMotion: "reduce" });
  for (const x of [ada, kai]) await x.context.request.post(`${CLIENT}/api/chat/slack/nudge`, { data: { dismissed: true } });
  const a = ada.page;
  const k = kai.page;
  await openChat(a);
  await openChat(k);

  // from the picker: a wide picture, cut square, named from its file
  await a.locator('[data-chat-composer="channel"] button[aria-label="Emoji"]').click();
  await a.locator("[data-emoji-ours]").click();
  const dialog = a.locator(".chat-ours");
  await dialog.locator("[data-emoji-file]").setInputFiles({ name: "Rev C.png", mimeType: "image/png", buffer: await picture(a, 320, 200) });
  await expect(dialog.locator("[data-emoji-name]")).toHaveValue("rev_c");
  await dialog.locator("[data-emoji-add]").click();
  await expect(dialog.locator('[data-company-emoji="rev_c"]')).toContainText("Added by Ada Lovelace");
  // a name that is a character's is refused, in words, and what was typed is still there
  await dialog.locator("[data-emoji-file]").setInputFiles({ name: "spin.gif", mimeType: "image/gif", buffer: gif(48, 48, 6) });
  await dialog.locator("[data-emoji-name]").fill("tada");
  await dialog.locator("[data-emoji-add]").click();
  await expect(dialog.locator("[role=alert]")).toContainText("🎉");
  await dialog.locator("[data-emoji-name]").fill("spin");
  await dialog.locator("[data-emoji-add]").click();
  await expect(dialog.locator('[data-company-emoji="spin"]')).toBeVisible();
  await settle(a, 400);
  await a.screenshot({ path: `${SHOTS}05_company-emoji-1440-night.png` });
  await dialog.getByRole("button", { name: "Done" }).click();

  // back in the picker, there to press; then by its name as it is typed
  await a.locator('.chat-emoji-picker [data-emoji=":rev_c:"]').click();
  await expect(composer(a)).toHaveValue(":rev_c: ");
  await composer(a).pressSequentially("fits :spi", { delay: 30 });
  await expect(a.locator(".chat-ac [role=option]").first()).toContainText(":spin:");
  await composer(a).press("Enter");
  await composer(a).press("Enter");
  const mine = a.locator(".chat-timeline .chat-msg", { has: a.locator('.chat-text img[alt=":rev_c:"]') }).last();
  await expect(mine).toBeVisible();

  // Kai had never heard of either: the message draws them all the same, and the moving one is still for Kai
  const theirs = k.locator(".chat-timeline .chat-msg", { has: k.locator('.chat-text img[alt=":rev_c:"]') }).last();
  await expect(theirs).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => theirs.locator('img[alt=":spin:"]').evaluate((i: HTMLImageElement) => i.currentSrc)).toContain("still=1");
  expect(await mine.locator('img[alt=":spin:"]').evaluate((i: HTMLImageElement) => i.currentSrc)).not.toContain("still=1");
  // as a reaction, from the picker's search
  await theirs.hover();
  await theirs.locator('.chat-hoverbar button[aria-label="Add a reaction"]').click();
  await k.locator(".chat-emoji-search").fill("rev");
  await expect(k.locator('.chat-emoji-picker [data-emoji]').first()).toHaveAttribute("data-emoji", ":rev_c:");
  await settle(k, 300);
  await k.screenshot({ path: `${SHOTS}06_company-emoji-found-1440-day.png` });
  // the message whose picker is open stays as it was (a rule for a row carried in the hand once faded it to a third)
  expect(await theirs.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await k.keyboard.press("Enter");
  await expect(mine.locator('[data-reaction=":rev_c:"] img')).toBeVisible({ timeout: 10_000 });

  // Kai didn't add it, so isn't offered its removal; Ada is, and is asked first
  await theirs.hover();
  await theirs.locator('.chat-hoverbar button[aria-label="Add a reaction"]').click();
  await k.locator("[data-emoji-ours]").click();
  await expect(k.locator('.chat-ours [data-company-emoji="rev_c"]')).toBeVisible();
  await expect(k.locator('.chat-ours [data-company-emoji="rev_c"] button')).toHaveCount(0);
  await k.locator(".chat-ours").getByRole("button", { name: "Done" }).click();
  await k.keyboard.press("Escape");
  await a.locator('[data-chat-composer="channel"] button[aria-label="Emoji"]').click();
  await a.locator("[data-emoji-ours]").click();
  await dialog.locator('[data-company-emoji="rev_c"]').getByRole("button", { name: /Remove/ }).click();
  await dialog.locator(".chat-ours-ask .chat-confirm-yes").click();
  await expect(dialog.locator(".chat-ours-gone summary")).toHaveText("Removed (1)");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(a.locator('.chat-emoji-picker [data-emoji=":rev_c:"]')).toHaveCount(0);
  await a.keyboard.press("Escape");
  await a.reload();
  await expect(mine.locator('.chat-text img[alt=":rev_c:"]')).toBeVisible({ timeout: 30_000 });
  await expect(mine.locator('[data-reaction=":rev_c:"] img')).toBeVisible();
  await ada.context.close();
  await kai.context.close();
});

/** does what is drawn there change on its own? (two looks, a little apart, up to `for` ms) */
async function moves(at: ReturnType<Page["locator"]>, forMs = 1500): Promise<boolean> {
  const clip = (await at.boundingBox())!;
  const look = () => at.page().screenshot({ clip });
  const first = await look();
  for (const end = Date.now() + forMs; Date.now() < end; ) {
    await at.page().waitForTimeout(150);
    if (!first.equals(await look())) return true;
  }
  return false;
}

test("GIFs: they move on screen, hold still when told or asked for less motion, and are found again on the shelf by what was said", async ({ browser }) => {
  test.setTimeout(240_000);
  const ada = await person(browser, "Ada Lovelace", "ada@normal.dev");
  const kai = await person(browser, "Kai Moreno", "kai@normal.dev", "company", { colorScheme: "light", reducedMotion: "reduce" });
  for (const x of [ada, kai]) await x.context.request.post(`${CLIENT}/api/chat/slack/nudge`, { data: { dismissed: true } });
  const a = ada.page;
  const k = kai.page;
  await openChat(a);
  await say(a, "The first bracket came off the printer whole");
  const choose = (p: Page, files: Array<{ name: string; mimeType: string; buffer: Buffer }>) => p.locator('[data-chat-composer="channel"] input[type=file][multiple]').setInputFiles(files);
  await choose(a, [{ name: "dance.gif", mimeType: "image/gif", buffer: gif(240, 160, 8) }]);
  await expect(a.locator('[data-chip="dance.gif"].is-done')).toBeVisible();
  await composer(a).press("Enter");
  // and one where Kai can't read it
  const ask = ada.context.request;
  const secret = (await (await ask.post(`${CLIENT}/api/chat/channels`, { data: { name: "party-plans", kind: "private" } })).json()).channel.id as string;
  const cake = (await (await ask.post(`${CLIENT}/api/files?board=chat&name=cake.gif`, { data: gif(200, 200, 5, [220, 120, 170]), headers: { "content-type": "image/gif" } })).json()).file.id as string;
  expect((await ask.post(`${CLIENT}/api/chat/channels/${secret}/messages`, { data: { text: "for the birthday", files: [cake], request_id: "cake-1" } })).ok()).toBe(true);

  // it moves for Ada; told to hold still, it does; and away from the screen it is stopped
  const shown = a.locator(".chat-timeline .chat-gif", { has: a.locator('button[aria-label="Open dance.gif"]') }).last();
  const picture = shown.locator(".chat-gif-image");
  await expect(picture).toHaveAttribute("data-gif", "moving");
  await a.mouse.move(5, 5);
  expect(await moves(picture), "moving").toBe(true);
  await shown.hover();
  await shown.locator("[data-gif-toggle]").click();
  await a.mouse.move(5, 5);
  await settle(a, 400);
  expect(await moves(picture), "held still").toBe(false);
  await a.screenshot({ path: `${SHOTS}08_gif-held-1440-night.png` });
  await shown.locator("[data-gif-toggle]").click();
  await expect(picture).toHaveAttribute("data-gif", "moving");
  for (let i = 0; i < 3; i++) {
    await composer(a).fill(Array.from({ length: 14 }, (_, n) => `${i}.${n} of a long list`).join("\n"));
    await composer(a).press("Enter");
  }
  await expect(picture).not.toBeInViewport();
  await expect(picture).toHaveAttribute("data-gif", "still");

  // Kai asked for less motion: still until Kai presses play
  await openChat(k);
  await k.locator('button[aria-label="Open dance.gif"]').last().scrollIntoViewIfNeeded();
  const theirs = k.locator(".chat-timeline .chat-gif").last();
  await settle(k, 500);
  expect(await moves(theirs.locator(".chat-gif-image")), "still for less motion").toBe(false);
  await theirs.locator("[data-gif-toggle]").click();
  await expect(theirs.locator(".chat-gif-image")).toHaveAttribute("data-gif", "moving");
  // kept from the message
  await theirs.locator("[data-gif-keep]").click();
  await expect(theirs.locator("[data-gif-keep]")).toHaveAttribute("aria-pressed", "true");

  // Ada's shelf, by the keyboard: found by what was said before it; nothing typed goes to anyone else
  const elsewhere: string[] = [];
  a.on("request", (r) => /^https?:/.test(r.url()) && !["localhost", "127.0.0.1"].includes(new URL(r.url()).hostname) && elsewhere.push(r.url()));
  await a.locator('[data-chat-composer="channel"] button[aria-label="GIFs"]').click();
  const shelf = a.locator(".chat-gifs");
  await expect(shelf.locator("[data-gif-name]")).toHaveCount(2);
  await settle(a, 500);
  await a.screenshot({ path: `${SHOTS}09_gif-shelf-1440-night.png` });
  await a.keyboard.type("bracket prin", { delay: 25 });
  await expect(shelf.locator("[data-gif-name]")).toHaveCount(1);
  await expect(shelf.locator('[data-gif-name="dance.gif"]')).toHaveAttribute("aria-selected", "true");
  await a.keyboard.press("Enter");
  await expect(shelf).toHaveCount(0);
  await expect(a.locator('[data-chip="dance.gif"].is-done')).toBeVisible();
  await composer(a).fill("and again");
  await composer(a).press("Enter");
  await expect(message(a, "and again").locator(".chat-gif")).toBeVisible();
  expect(elsewhere).toEqual([]);

  // Kai's: the kept one first, not a word of #party-plans, and one of Kai's own added
  await k.setViewportSize({ width: 390, height: 844 });
  const row = k.locator(".chat-side-row", { hasText: "general" }).first();
  if (await row.isVisible()) await row.click();
  await k.locator('[data-chat-composer="channel"] button[aria-label="GIFs"]').click();
  const his = k.locator(".chat-gifs");
  await expect(his.locator("[data-gif-name]")).toHaveCount(1);
  await expect(his.locator('[data-gif-name="dance.gif"] .chat-gifs-kept')).toBeVisible();
  await his.locator("[data-gif-file]").setInputFiles({ name: "slow clap.gif", mimeType: "image/gif", buffer: gif(160, 160, 4, [120, 200, 140]) });
  await expect(his.locator("[data-gif-name]")).toHaveCount(2);
  await settle(k, 500);
  await k.screenshot({ path: `${SHOTS}10_gif-shelf-390-day.png` });
  const box = (await his.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  // the composer's own row fits too
  expect(await k.locator(".chat-compose-foot").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await k.locator(".chat-gifs-search").fill("birthday");
  await expect(his.locator(".chat-gifs-none")).toContainText("birthday");
  await ada.context.close();
  await kai.context.close();
});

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

test("on a phone's width: the picker and the company's emoji fit, by day", async ({ browser }) => {
  test.setTimeout(240_000);
  const p = await person(browser, "Noa Berg", "noa@normal.dev", "company", { colorScheme: "light" });
  await p.page.setViewportSize({ width: 390, height: 844 });
  await p.page.goto(`${CLIENT}/#/chat`);
  await p.page.locator(".chat-side-row", { hasText: "general" }).click();
  await expect(composer(p.page)).toBeVisible();
  await p.page.locator('[data-chat-composer="channel"] button[aria-label="Emoji"]').click();
  const picker = p.page.locator(".chat-emoji-picker");
  await expect(picker.locator("[data-emoji]").first()).toBeVisible();
  await settle(p.page, 600);
  await p.page.screenshot({ path: `${SHOTS}04_picker-390-day.png` });
  const box = (await picker.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await p.page.locator("[data-emoji-ours]").click();
  await expect(p.page.locator(".chat-ours [data-company-emoji]").first()).toBeVisible();
  await settle(p.page, 400);
  // the row that adds one ends where the list under it does
  const right = (s: string) => p.page.locator(s).first().evaluate((el) => el.getBoundingClientRect().right);
  expect(await right("[data-emoji-add]")).toBeLessThanOrEqual((await right(".chat-ours-list")) + 0.5);
  await p.page.screenshot({ path: `${SHOTS}07_company-emoji-390-day.png` });
  await p.context.close();
});
