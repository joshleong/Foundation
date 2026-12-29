/**
 * A Text (2026-12-04, components/TextView.tsx): one line, set large, for showing. In real browsers against the real
 * server:
 *
 *  - Ada adds a Text from a section's tools; her caret is in it. She types words with an emoji (from the corner's
 *    picker too), and Kai, on the same grid, sees them.
 *  - It has no paper by default (transparent), and its box is its words' (it doesn't wrap).
 *  - Pulling its corner sets its size: the type grows, the box follows, and Kai's grows too.
 *  - An effect from its corner: letters that wave (each letter its own span, an emoji kept whole), then particles
 *    (a canvas past the words) that keep drawing.
 *  - It isn't a note: the side menu's Notes doesn't list it, and an agent reading it is told it's text.
 *
 * Screenshots, day and night: docs/evidence/2026-12-04_text/.
 */

import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { CLIENT, openSectionTools, selectCard, settle, waitLive } from "./helpers";

const SHOTS = process.env.TEXT_SHOTS ?? "../../docs/evidence/2026-12-04_text";

async function signIn(browser: Browser, name: string, email: string, scheme: "dark" | "light"): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
  const res = await context.request.post(`${CLIENT}/auth/dev`, { data: { name, email } });
  expect(res.ok()).toBe(true);
  await context.addInitScript(() => localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false })));
  await context.addInitScript(() => localStorage.getItem("foundation-wheel") ?? localStorage.setItem("foundation-wheel", "pan"));
  return context;
}

type Win = { __foundation: { getState(): { notes: Record<string, { line?: boolean; text: string; px?: number; fx?: string; name: string }> } } };
const texts = (p: Page) => p.evaluate(() => Object.entries((window as unknown as Win).__foundation.getState().notes).filter(([, n]) => n.line).map(([id, n]) => ({ id, ...n })));

/** the section's Text tool: in its bar, or under More when the bar is narrow */
async function addTextFromTools(p: Page) {
  const tool = p.locator('.sec-tool[aria-label="Add text"]').first();
  const sec = p.locator(".section-card").first();
  await sec.hover();
  // a section's tools come out only from its menu, top right (2026-12-10, helpers.ts openSectionTools)
  await openSectionTools(p, sec);
  if (await tool.isVisible().catch(() => false)) return tool.click();
  await p.locator("[data-sec-more]").first().click();
  await p.locator(".tool-sheet").getByText("Text", { exact: true }).click();
}

for (const scheme of ["dark", "light"] as const) {
  test(`a Text: one line, written by two people, sized by its corner, animated, not a note (${scheme})`, async ({ browser }) => {
    const night = scheme === "dark";
    const ada = await signIn(browser, "Ada Text", `ada-text-${scheme}@normal.dev`, scheme);
    const kai = await signIn(browser, "Kai Text", `kai-text-${scheme}@normal.dev`, scheme);
    const stamp = Date.now().toString(36);
    const grid = ((await (await ada.request.post(`${CLIENT}/api/boards`, { data: { name: `Slides ${stamp}` } })).json()) as { id: string }).id;

    const a = await ada.newPage();
    await a.goto(`/?board=${grid}`);
    await waitLive(a);
    const k = await kai.newPage();
    await k.goto(`/?board=${grid}`);
    await waitLive(k);

    // added from the section's tools, with Ada's caret in it
    await addTextFromTools(a);
    const field = a.locator(".text-card .text-field");
    await expect(field).toBeFocused();
    await a.keyboard.type("Launch day ");
    // an emoji from the corner's picker, at the caret
    const slot = a.locator(".obj-slot:has(.text-card)").first();
    const card = slot.locator(".text-card").first();
    const pill = await selectCard(slot);
    await pill.locator(".text-emoji-btn").click();
    await a.locator(".chat-emoji-search").fill("rocket");
    await a.locator(".chat-emoji-cell").first().click();
    await expect(field).toHaveValue(/^Launch day \p{Extended_Pictographic}/u);
    await field.press(process.platform === "darwin" ? "Meta+ArrowRight" : "End"); // a Mac's End does not move the caret
    await a.keyboard.type(" Q1");
    await a.keyboard.press("ControlOrMeta+Enter");
    await expect(a.locator(".text-card .text-field")).toHaveCount(0);
    const [t] = await texts(a);
    expect(t.text).toMatch(/^Launch day \p{Extended_Pictographic} Q1$/u);
    // Kai sees the words
    await expect(k.locator(".text-card .text-words")).toHaveText(t.text, { timeout: 10_000 });

    // transparent by default, and one line: the box is as tall as the type, wide enough for the words
    const look = await a.locator(".text-card").first().evaluate((el) => {
      const cs = getComputedStyle(el);
      const words = el.querySelector(".text-words") as HTMLElement;
      return { bg: cs.backgroundColor, shadow: cs.boxShadow, h: words.offsetHeight, px: parseFloat(getComputedStyle(words).fontSize), wrap: words.scrollWidth <= el.clientWidth + 1 };
    });
    expect(look.bg).toBe("rgba(0, 0, 0, 0)");
    expect(look.shadow).toBe("none");
    expect(look.h).toBeLessThan(look.px * 1.6);
    expect(look.wrap).toBe(true);
    await settle(a);

    // pulling the corner sets its size: the type grows, the box follows, and for Kai too
    const before = await card.boundingBox();
    await selectCard(slot);
    const corner = card.locator(".map-resize");
    const cb = (await corner.boundingBox())!;
    await a.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
    await a.mouse.down();
    await a.mouse.move(cb.x + cb.width / 2 + 80, cb.y + cb.height / 2 + 60, { steps: 12 });
    await a.mouse.up();
    await settle(a);
    const after = await card.boundingBox();
    expect(after!.height).toBeGreaterThan(before!.height * 1.3);
    expect(after!.width).toBeGreaterThan(before!.width * 1.3);
    const [sized] = await texts(a);
    expect(sized.px ?? 48).toBeGreaterThan(60);
    await expect.poll(async () => (await texts(k))[0]?.px ?? 48, { timeout: 10_000 }).toBe(sized.px);

    // letters that wave: each its own span, the emoji kept whole
    const openEffect = async () => {
      const tools = await selectCard(slot);
      await tools.locator("[data-card-more]").click();
      await a.locator(".context-menu").getByRole("button", { name: /Effect/ }).click();
    };
    await openEffect();
    await a.locator(".text-fx-row", { hasText: "Wave" }).click();
    const letters = a.locator(".text-card .fx-wave .text-letter");
    await expect(letters).toHaveCount([...new Intl.Segmenter().segment(t.text)].length);
    await expect.poll(() => letters.nth(3).evaluate((el) => getComputedStyle(el).animationName)).toBe("text-wave");
    await expect(k.locator(".text-card .fx-wave")).toHaveCount(1, { timeout: 10_000 });
    await a.mouse.move(40, 860);
    await a.waitForTimeout(500);
    await a.screenshot({ path: `${SHOTS}/01_wave-${night ? "night" : "day"}.png` });

    // particles: a canvas past the words that keeps drawing
    await openEffect();
    await a.locator(".text-fx-row", { hasText: "Sparkle" }).click();
    const canvas = a.locator(".text-card canvas.text-particles");
    await expect(canvas).toHaveCount(1);
    const box = await card.boundingBox();
    const cv = await canvas.boundingBox();
    expect(cv!.width).toBeGreaterThan(box!.width);
    const ink = () => canvas.evaluate((c: HTMLCanvasElement) => {
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 16) if (d[i] > 0) n++;
      return n;
    });
    await expect.poll(ink, { timeout: 5000 }).toBeGreaterThan(0);
    await a.mouse.move(40, 860);
    await a.waitForTimeout(700);
    await a.screenshot({ path: `${SHOTS}/02_sparkle-${night ? "night" : "day"}.png` });

    // not a note: an agent reading it is told it's text; Notes doesn't list it
    const read = await ada.request.post(`${CLIENT}/api/boards/${grid}/tools/read_card`, { data: { id: t.id } });
    expect(((await read.json()) as { result: { kind: string } }).result.kind).toBe("text");
    await a.waitForTimeout(1500); // the note index follows the board a beat later
    const listed = (await (await ada.request.get(`${CLIENT}/api/notes`)).json()) as { grids: Record<string, { id: string }[]> };
    expect((listed.grids[grid] ?? []).some((n) => n.id === t.id)).toBe(false);

    await ada.close();
    await kai.close();
  });
}

test("an emoji goes in at the caret, and the next letter after it, however soon it is typed", async ({ browser }) => {
  const ada = await signIn(browser, "Ada Text", "ada-text-caret@normal.dev", "dark");
  const grid = ((await (await ada.request.post(`${CLIENT}/api/boards`, { data: { name: `Caret ${Date.now().toString(36)}` } })).json()) as { id: string }).id;
  const a = await ada.newPage();
  await a.goto(`/?board=${grid}`);
  await waitLive(a);
  await addTextFromTools(a);
  const field = a.locator(".text-card .text-field");
  await expect(field).toBeFocused();
  await a.keyboard.type("Launch day");
  await field.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(6, 6));
  const pill = await selectCard(a.locator(".obj-slot:has(.text-card)").first());
  await pill.locator(".text-emoji-btn").click();
  await a.locator(".chat-emoji-search").fill("rocket");
  // the whole set's own cell: the few shown until it has loaded are taken away under the press as it arrives.
  // Read once the emoji is in and before another frame is drawn: on a busy computer that frame came after the next letters
  const at = await a.locator('.chat-emoji-cell[aria-label="rocket"]').evaluate(async (cell: HTMLElement) => {
    cell.click();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    const f = document.querySelector<HTMLTextAreaElement>(".text-card .text-field")!;
    return { before: f.value.slice(0, f.selectionStart), after: f.value.slice(f.selectionEnd) };
  });
  expect(at.before).toMatch(/^Launch\p{Extended_Pictographic}$/u);
  expect(at.after).toBe(" day");
  await ada.close();
});
