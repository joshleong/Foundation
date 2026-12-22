import { expect, test } from "@playwright/test";
import { CLIENT, waitLive } from "./helpers";

test.use({ extraHTTPHeaders: { origin: CLIENT } });

test("Text grows by line, preserves blank lines through cut and paste, and finishes with Command or Ctrl + Enter", async ({ page, context }) => {
  const signed = await context.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada Text", email: "ada-text-lines@normal.dev" } });
  expect(signed.ok()).toBe(true);
  const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Text lines ${Date.now()}` } });
  expect(made.ok()).toBe(true);
  const { id } = await made.json();
  await page.goto(`${CLIENT}/?board=${id}`);
  await waitLive(page);
  await page.keyboard.press("ControlOrMeta+k");
  await page.locator(".cmd-field input").fill("Add text");
  await page.locator(".cmd-row-label", { hasText: /^Add text$/ }).click();

  const card = page.locator(".frame-card.text-card");
  const field = card.locator(".text-field");
  const words = card.locator(".text-words");
  const size = () => card.evaluate((el: HTMLElement) => ({ w: el.offsetWidth, h: el.offsetHeight }));
  await expect(field).toBeFocused();
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  await page.keyboard.type("Launch day");
  const first = await size();
  const line = await field.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  await page.keyboard.press("Enter");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Launch day\n");
  expect((await size()).h).toBeGreaterThan(first.h + line / 2);
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Friday");
  const text = "Launch day\n\nFriday";
  await expect(field).toHaveValue(text);
  const three = await size();
  expect(three.w).toBe(first.w);
  expect(Math.abs(three.h - first.h - line * 2)).toBeLessThan(2);
  expect(await field.evaluate((el) => el.scrollTop)).toBe(0);

  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+x");
  await expect(field).toHaveValue("");
  expect((await size()).h).toBeLessThan(three.h);
  await page.keyboard.press("ControlOrMeta+v");
  await expect(field).toHaveValue(text);
  await expect(card).toHaveCount(1);

  for (const key of ["Meta+Enter", "Control+Enter", "Escape"]) {
    await page.keyboard.press(key);
    await expect(words).toBeVisible();
    expect(await words.textContent()).toBe(text);
    expect(await size()).toEqual(three);
    await words.dblclick();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(text);
  }
  await field.blur();
  await expect(words).toBeVisible();
  const cardId = await page.locator(".frame-anchor[data-text]").getAttribute("data-text");
  await expect.poll(async () => {
    const read = await context.request.post(`${CLIENT}/api/boards/${id}/tools/read_card`, { data: { id: cardId } });
    return (await read.json()).result?.markdown;
  }).toBe(text);
});
