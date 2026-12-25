/**
 * ChatForm's emoji, GIFs and media (2026-12-24), in a real browser: two people in one conversation at 1440 px and a
 * phone's width, day and night. Pictures go to docs/evidence/2026-12-24_chatform-media/.
 *
 *   E2E_SERVER_PORT=16800 E2E_CLIENT_PORT=16801 E2E_SLACK_PORT=16802 E2E_MESHY_PORT=16803 E2E_APP_PORT=16804 E2E_T3_PORT=16805 npm run e2e -w @foundation/client -- chatform-media.spec.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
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
    const c = await browser.newContext({ viewport: { width, height: 2400 }, colorScheme: scheme });
    const p = await c.newPage();
    await p.goto("/#/design/chat");
    const part = p.locator("[data-media-demo]");
    await expect(part.locator("[data-emoji]").first()).toBeVisible({ timeout: 60_000 });
    await part.scrollIntoViewIfNeeded();
    await expect(part.locator(".chat-voice-time")).toHaveText("0:03", { timeout: 15_000 });
    const shelf = (await part.locator(".chat-gifs").boundingBox())!;
    expect(shelf.x + shelf.width).toBeLessThanOrEqual(width);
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
  await expect(dialog.locator("[data-emoji-name]")).toHaveValue("spin");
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

/** a tone, as a WAV of so many seconds */
function wav(seconds: number): Buffer {
  const rate = 8000;
  const n = rate * seconds;
  const b = Buffer.alloc(44 + n);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(20 * Math.sin((i * 2 * Math.PI * 440) / rate));
  return b;
}
/** a video recorded by the page, as a browser records one: its head says no length */
async function recording(p: Page, ms: number): Promise<Buffer> {
  const b64 = await p.evaluate(async (ms) => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 180;
    const g = c.getContext("2d")!;
    const rec = new MediaRecorder(c.captureStream(20), { mimeType: "video/webm" });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const done = new Promise((r) => (rec.onstop = r));
    rec.start(200);
    for (const t0 = performance.now(); performance.now() - t0 < ms; ) {
      g.fillStyle = "steelblue";
      g.fillRect(0, 0, 320, 180);
      g.fillStyle = "white";
      g.fillRect(((performance.now() - t0) / ms) * 280, 70, 40, 40);
      await new Promise((r) => setTimeout(r, 40));
    }
    rec.stop();
    await done;
    const u = new Uint8Array(await new Blob(parts).arrayBuffer());
    let s = "";
    for (const x of u) s += String.fromCharCode(x);
    return btoa(s);
  }, ms);
  return Buffer.from(b64, "base64");
}

test("files: stopped, tried again and told why; an album stepped through; a video and a voice clip say how long; found again", async ({ browser }) => {
  test.setTimeout(300_000);
  const ada = await person(browser, "Ada Lovelace", "ada@normal.dev", "company", { colorScheme: "light" });
  await ada.context.request.post(`${CLIENT}/api/chat/slack/nudge`, { data: { dismissed: true } });
  const a = ada.page;
  await openChat(a);
  const input = a.locator('[data-chat-composer="channel"] input[type=file][multiple]');

  // stopped half way: nothing more is sent, and it is gone
  const cut: string[] = [];
  a.on("requestfailed", (r) => r.url().includes("/api/files?") && cut.push(r.url()));
  await a.route("**/api/files?**", () => new Promise(() => {}));
  await input.setInputFiles([{ name: "long video.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(200_000) }]);
  await a.locator('button[aria-label="Stop sending long video.mp4"]').click();
  await expect(a.locator('[data-chip="long video.mp4"]')).toHaveCount(0);
  await expect.poll(() => cut.length).toBe(1);
  await a.unroute("**/api/files?**");

  // too big for the server: which limit, how big it is, and no use trying again; a cut line: another try, and it lands
  await a.route("**/api/files?**", (r) => (r.request().url().includes("huge") ? r.fulfill({ status: 413, contentType: "application/json", body: JSON.stringify({ error: "That file is over the 4 MB upload limit" }) }) : r.abort("connectionreset")));
  await input.setInputFiles([{ name: "huge.step", mimeType: "application/octet-stream", buffer: Buffer.alloc(5 * 1024 * 1024) }, { name: "bracket rev C.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") }]);
  const huge = a.locator('[data-chip="huge.step"]');
  const pdf = a.locator('[data-chip="bracket rev C.pdf"]');
  await expect(huge).toContainText("it takes files up to 4 MB, and this one is 5 MB");
  await expect(huge.locator("[data-chip-again]")).toHaveCount(0);
  await expect(pdf.locator("[data-chip-again]")).toBeVisible();
  await expect(pdf).toContainText("The file wasn't sent");
  await settle(a, 300);
  await a.screenshot({ path: `${SHOTS}11_upload-told-why-1440-day.png` });
  await a.unroute("**/api/files?**");
  await pdf.locator("[data-chip-again]").click();
  await expect(a.locator('[data-chip="bracket rev C.pdf"].is-done')).toBeVisible();
  await huge.locator(".chat-chip-x").click();
  await composer(a).fill("the drawing");
  await composer(a).press("Enter");
  await expect(message(a, "the drawing")).toContainText("bracket rev C.pdf");

  // sixty megabytes go
  const big = test.info().outputPath("scan of the frame.bin");
  writeFileSync(big, Buffer.alloc(60 * 1024 * 1024, 7));
  await input.setInputFiles(big);
  await expect(a.locator('[data-chip="scan of the frame.bin"].is-done')).toBeVisible({ timeout: 60_000 });
  await a.locator('[data-chip="scan of the frame.bin"] .chat-chip-x').click();

  // eight photos: six shown, two behind the last; opened, stepped through with the keys, and the keys go back
  await input.setInputFiles(await Promise.all(Array.from({ length: 8 }, async (_, i) => ({ name: `photo ${i + 1}.png`, mimeType: "image/png", buffer: await picture(a, 480 + i * 40, 360, `${i + 1}`) }))));
  await expect(a.locator("[data-chip].is-done")).toHaveCount(8);
  await composer(a).fill("from the shop");
  await composer(a).press("Enter");
  const album = message(a, "from the shop").locator(".is-album");
  await expect(album.locator(".chat-picture")).toHaveCount(6);
  await expect(album.locator(".chat-picture-more")).toHaveText("+2");
  await expect(album.locator('.f-prog[data-prog-phase="sharp"]')).toHaveCount(6);
  // each picture stands in its own square, and the six fill the block
  const cells = await album.locator(".chat-picture").evaluateAll((xs) => xs.map((x) => x.getBoundingClientRect()).map((r) => [Math.round(r.width), Math.round(r.height)]));
  for (const [w, h] of cells) expect(Math.abs(w - h), `${w} by ${h}`).toBeLessThanOrEqual(1);
  expect(await album.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await settle(a, 900);
  await a.screenshot({ path: `${SHOTS}12_album-1440-day.png` });
  /** how far the large picture stands from the middle of the window */
  const off = () => a.locator(".chat-lightbox img").evaluate((i) => Math.abs(i.getBoundingClientRect().left + i.getBoundingClientRect().width / 2 - document.documentElement.clientWidth / 2));
  await album.locator('button[aria-label="Open photo 2.png"]').click();
  const at = a.locator("[data-lightbox-at]");
  await expect(at).toContainText("2 of 8");
  for (let i = 0; i < 9; i++) await a.keyboard.press("ArrowRight");
  await expect(at).toContainText("8 of 8");
  await expect(a.locator("[data-lightbox-after]")).toBeDisabled();
  await a.locator("[data-lightbox-before]").click();
  await expect(at).toContainText("7 of 8");
  await settle(a, 600);
  // its box is the picture's own shape (720 by 360)
  const large = await a.locator(".chat-lightbox img").evaluate((i) => i.getBoundingClientRect().width / i.getBoundingClientRect().height);
  expect(Math.abs(large - 2)).toBeLessThan(0.02);
  expect(await off()).toBeLessThan(1);
  await a.screenshot({ path: `${SHOTS}13_stepping-1440-day.png` });
  await a.keyboard.press("Escape");
  await expect(a.locator(".chat-lightbox")).toHaveCount(0);
  await expect(album.locator('button[aria-label="Open photo 2.png"]')).toBeFocused();

  // a voice clip and a recording that doesn't know its own length
  await input.setInputFiles([{ name: "voice.wav", mimeType: "audio/wav", buffer: wav(7) }, { name: "first cut.webm", mimeType: "video/webm", buffer: await recording(a, 2200) }]);
  await expect(a.locator("[data-chip].is-done")).toHaveCount(2);
  await composer(a).fill("listen and watch");
  await composer(a).press("Enter");
  const clips = message(a, "listen and watch");
  await expect(clips.locator(".chat-voice-time")).toHaveText("0:07");
  await expect(clips.locator(".chat-clip-length")).toHaveText(/^0:0[23]$/);
  await settle(a, 600);
  await a.screenshot({ path: `${SHOTS}14_clips-1440-day.png` });
  await clips.locator("[data-voice-play]").click();
  await expect(clips.locator("[data-voice=playing]")).toBeVisible();
  // one at a time
  await clips.locator("[data-clip-play]").click();
  await expect(clips.locator("[data-voice=waiting]")).toBeVisible();

  // last week's drawing
  await a.locator("[data-head-files]").click();
  await a.locator("[data-files-find]").fill("ada pdf");
  await expect(a.locator("[data-files-row]")).toHaveCount(1);
  await expect(a.locator('[data-files-row="bracket rev C.pdf"]')).toBeVisible();
  await a.locator("[data-files-find]").fill("photo");
  await expect(a.locator("[data-files-thumb]")).toHaveCount(8);
  await a.keyboard.press("Escape");

  // and by night on a phone's width
  await a.emulateMedia({ colorScheme: "dark" });
  await a.setViewportSize({ width: 390, height: 844 });
  await a.reload();
  await expect(a.locator(".chatform")).toBeVisible({ timeout: 30_000 });
  await expect(a.getByRole("heading", { name: "general", exact: true }).first()).toBeVisible(); // a reload on a phone stays in the conversation
  await album.scrollIntoViewIfNeeded();
  await settle(a, 900);
  await a.screenshot({ path: `${SHOTS}15_album-390-night.png` });
  await album.locator(".chat-picture").first().click();
  await settle(a, 500);
  await a.screenshot({ path: `${SHOTS}16_stepping-390-night.png` });
  expect(await off()).toBeLessThan(1);
  // the three things to do with it stand on one line
  const foot = await a.locator(".chat-lightbox figcaption .f-pill").evaluateAll((xs) => xs.map((x) => Math.round(x.getBoundingClientRect().top)));
  expect([foot.length, new Set(foot).size]).toEqual([3, 1]);
  for (const s of ["[data-lightbox-before]", "[data-lightbox-after]"]) {
    const b = (await a.locator(s).boundingBox())!;
    expect(b.x >= 0 && b.x + b.width <= 390 && b.y + b.height <= 844, s).toBe(true);
  }
  await ada.context.close();
});

test("a file goes on a grid by a press, and it says first who will see it; the message says where it went, and takes me there", async ({ browser }) => {
  test.setTimeout(240_000);
  const ada = await person(browser, "Ada Lovelace", "ada@normal.dev", "company", { colorScheme: "light" });
  await ada.context.request.post(`${CLIENT}/api/chat/slack/nudge`, { data: { dismissed: true } });
  const a = ada.page;
  const made = await ada.context.request.post(`${CLIENT}/api/boards`, { data: { name: "Shop floor" } });
  const board = ((await made.json()) as { id: string }).id;
  const section = await ada.context.request.post(`${CLIENT}/api/boards/${board}/tools/add_section`, { data: { name: "Bench", request_id: "bench" } });
  expect(section.ok(), await section.text()).toBe(true);
  await openChat(a);
  const input = a.locator('[data-chat-composer="channel"] input[type=file][multiple]');
  await input.setInputFiles([{ name: "jig.png", mimeType: "image/png", buffer: await picture(a, 640, 400, "jig") }, { name: "jig notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 jig\n%%EOF") }]);
  await expect(a.locator("[data-chip].is-done")).toHaveCount(2);
  // while it is on its way it isn't offered: the message is drawn afresh when it lands, and a dialog opened in it would close
  let land = () => {};
  const held = new Promise<void>((r) => (land = r));
  await a.route("**/api/chat/channels/*/messages", async (r) => {
    if (r.request().method() === "POST") await held;
    await r.continue();
  });
  await composer(a).fill("for the bench");
  await composer(a).press("Enter");
  await expect(a.locator("[data-pending]")).toContainText("jig notes.pdf");
  await expect(a.locator("[data-pending] [data-put-on-grid]")).toHaveCount(0);
  land();
  await expect(a.locator("[data-pending]")).toHaveCount(0);
  const m = message(a, "for the bench");

  // the picture, from its large view, by keyboard; it says who will see it before it goes
  await m.locator('button[aria-label="Open jig.png"]').press("Enter");
  await a.locator(".chat-lightbox [data-put-on-grid]").press("Enter");
  const dialog = a.getByRole("dialog", { name: "Put jig.png on a grid" });
  await dialog.getByLabel("Grid", { exact: true }).selectOption({ label: "Shop floor" });
  await expect(dialog.locator("[data-place-who]")).toHaveText("Everyone who can open Shop floor will see it, also those who can't read this conversation.");
  await expect(dialog.getByLabel("Section", { exact: true }).locator("option", { hasText: "Bench" })).toHaveCount(1);
  await dialog.getByLabel("Section", { exact: true }).selectOption({ label: "Bench" });
  await settle(a, 400);
  await a.screenshot({ path: `${SHOTS}17_put-on-grid-1440-day.png` });
  await dialog.locator("[data-place-take]").press("Enter");
  await expect(dialog.locator("[data-place-go]")).toBeVisible();
  await dialog.getByRole("button", { name: "Stay here" }).click();
  await expect(m.locator('[data-went="jig.png"]')).toHaveText("jig.png is on Shop floor");
  await expect(m.locator('[data-went="jig notes.pdf"]')).toHaveCount(0);

  // on a phone's width by night, the document from its row; and the message still says so after a reload
  await a.emulateMedia({ colorScheme: "dark" });
  await a.setViewportSize({ width: 390, height: 844 });
  await a.reload();
  await expect(a.getByRole("heading", { name: "general", exact: true }).first()).toBeVisible(); // a reload on a phone stays in the conversation
  await expect(m.locator('[data-went="jig.png"]')).toBeVisible();
  await m.locator("[data-put-on-grid]").click();
  const small = a.getByRole("dialog", { name: "Put jig notes.pdf on a grid" });
  await small.getByLabel("Grid", { exact: true }).selectOption({ label: "Shop floor" });
  await expect(small.locator("[data-place-take]")).toBeEnabled();
  await settle(a, 400);
  await a.screenshot({ path: `${SHOTS}18_put-on-grid-390-night.png` });
  await small.locator("[data-place-take]").click();
  await small.getByRole("button", { name: "Stay here" }).click();
  await expect(m.locator('[data-went="jig notes.pdf"]')).toBeVisible();
  await settle(a, 400);
  await a.screenshot({ path: `${SHOTS}19_where-it-went-390-night.png` });
  const drawn = (await m.locator('button[aria-label="Open jig.png"]').boundingBox())!;
  expect(drawn.x + drawn.width, "the picture stays in the conversation").toBeLessThanOrEqual(390);

  // there by the message's own words: the grid, with the card on it
  await a.setViewportSize({ width: 1440, height: 900 });
  await m.locator('[data-went="jig.png"] .chat-went-to').click();
  await expect(a.locator(".chatform")).toBeHidden({ timeout: 20_000 });
  const card = await ada.context.request.get(`${CLIENT}/api/boards/${board}/outline`).then(async (r) => ((await r.json()) as { sections: Array<{ items: Array<{ id: string; name: string }> }> }).sections.flatMap((s) => s.items).find((i) => i.name === "jig.png")!.id);
  await expect(a.locator(`[data-obj-id="${card}"]`).first()).toBeInViewport({ timeout: 20_000 });
  await settle(a, 1500);
  await a.screenshot({ path: `${SHOTS}20_on-the-grid-1440-night.png` });
  // and back: from the card to the message that carried it
  const edge = (await a.locator(`.obj-slot[data-obj-id="${card}"] .frame-card`).first().boundingBox())!;
  await a.mouse.click(edge.x + edge.width - 1, edge.y + edge.height * 0.3, { button: "right" });
  await a.locator(".context-menu").getByRole("button", { name: "Where it was said" }).click();
  await expect(m).toBeInViewport({ timeout: 20_000 });
  await ada.context.close();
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
