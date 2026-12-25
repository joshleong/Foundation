/**
 * An agent in a conversation, from its own message (docs/agent-harness.md, "An agent in ChatForm"), on the scripted
 * runtime (no model, nothing spent): Ada asks, presses Stop on the reply while it is written, presses Ask again and
 * gets another; an agent asks her something and she presses an answer, which is said as her own words and starts it
 * again. Kai, in the same channel, is offered Stop and not Ask again. The specimens on #/design, day, night and phone.
 *
 * Pictures: docs/evidence/2026-12-24_chatform-reach/ (turn-*).
 */
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";
import { CLIENT, person, settle } from "./helpers";

const SHOTS = fileURLToPath(new URL("../../../docs/evidence/2026-12-24_chatform-reach/", import.meta.url));
type Store = { loaded: boolean; channels: Record<string, { id: string; name: string }> };

async function general(p: Page): Promise<string> {
  await p.goto("/#/chat/chat");
  await p.waitForFunction(() => (window as unknown as { __chatform?: () => Store }).__chatform?.().loaded === true, undefined, { timeout: 30_000 });
  const id = await p.evaluate(() => Object.values((window as unknown as { __chatform: () => Store }).__chatform().channels).find((c) => c.name === "general")!.id);
  await p.goto(`/#/chat/chat/${id}`);
  await expect(p.locator(`[data-channel-head="${id}"]`)).toBeVisible({ timeout: 15_000 });
  return id;
}

test("an agent's reply is stopped, asked again and answered where it stands", async ({ browser }) => {
  test.setTimeout(150_000);
  const ada = await person(browser, "Ada Turn", "ada-turn@normal.dev", "company", { colorScheme: "light" });
  const kai = await person(browser, "Kai Turn", "kai-turn@normal.dev", "company", { colorScheme: "light" });
  const channel = await general(ada.page);
  const post = (path: string, data: unknown, headers: Record<string, string> = {}) => ada.context.request.post(CLIENT + path, { data, headers });
  const { message } = (await (await post(`/api/chat/channels/${channel}/messages`, { text: "@claude slowly walk me through the queue" })).json()) as { message: { id: string } };
  for (const p of [ada.page, kai.page]) {
    if (p === kai.page) await general(p);
    await p.goto(`/#/chat/chat/${channel}/thread/${message.id}`);
  }
  const first = ada.page.locator("[data-turn=working]").first();
  await expect(first).toBeVisible({ timeout: 20_000 });
  await expect(kai.page.locator("[data-turn-stop]").first()).toBeVisible({ timeout: 20_000 });
  await settle(ada.page);
  await ada.page.screenshot({ path: SHOTS + "turn-working-day.png" });
  await ada.page.locator("[data-turn-stop]").first().click();
  await expect(ada.page.locator("[data-turn=stopped] [data-turn-again]")).toBeVisible({ timeout: 15_000 });
  await expect(kai.page.locator("[data-turn-stop]")).toHaveCount(0, { timeout: 15_000 });
  await expect(kai.page.locator("[data-turn-again]")).toHaveCount(0);
  await ada.page.locator("[data-turn-again]").click();
  await expect(ada.page.locator("[data-turn-again]")).toHaveCount(0);
  await expect(ada.page.locator("[data-turn=working]").first()).toBeVisible({ timeout: 20_000 });
  await expect(ada.page.locator("[data-turn=working]")).toHaveCount(0, { timeout: 40_000 });

  // it asks, and a press is Ada's own answer
  // asked with an agent's token: a person's own session can't go by another name
  const { token } = (await (await post("/api/agent/token", {})).json()) as { token: string };
  const asked = await post("/api/boards/company/tools/chat_ask?as=Claude", { channel, question: "Which finish goes on the order?", choices: ["Anodised", "Raw"], request_id: "turn-q" }, { authorization: `Bearer ${token}` });
  expect(asked.ok(), await asked.text()).toBe(true);
  await ada.page.goto(`/#/chat/chat/${channel}`);
  const ask = ada.page.locator("[data-ask=open]").last();
  await expect(ask).toBeVisible({ timeout: 15_000 });
  await ask.getByRole("button", { name: "Raw" }).focus();
  await ada.page.keyboard.press("Enter");
  await expect(ada.page.locator("[data-ask=answered]").last()).toContainText("You chose Raw");
  await expect(ada.page.locator(".chat-timeline .chat-msg").filter({ hasText: "Ada Turn" }).filter({ hasText: "Raw" }).last()).toBeVisible();
  // named Claude in its question, so the answer asks Claude to go on
  await expect(ada.page.locator(".chat-timeline .chat-msg").filter({ hasText: "@claude Raw" })).toHaveCount(1);
  await settle(ada.page);
  await ada.page.screenshot({ path: SHOTS + "turn-answered-day.png" });
  await ada.context.close();
  await kai.context.close();
});

test("the specimens, day, night and on a phone", async ({ browser }) => {
  test.setTimeout(90_000);
  for (const [name, options] of [["day", { colorScheme: "light" }], ["night", { colorScheme: "dark" }], ["phone", { colorScheme: "light", viewport: { width: 390, height: 844 } }]] as const) {
    const { context, page } = await person(browser, "Ada Turn", "ada-turn@normal.dev", "company", options);
    await page.goto("/?rafshim#/design/chat");
    const demo = page.locator("[data-turns-demo]");
    await demo.scrollIntoViewIfNeeded({ timeout: 30_000 });
    await settle(page);
    await demo.screenshot({ path: SHOTS + `turn-specimens-${name}.png` });
    expect(await demo.evaluate((d) => d.scrollWidth <= d.clientWidth + 1), "nothing hangs off the side").toBe(true);
    await context.close();
  }
});
