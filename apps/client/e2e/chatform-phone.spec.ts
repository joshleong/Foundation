import { test, expect } from "@playwright/test";
import { CLIENT, person, settle } from "./helpers";
const SHOTS = "../../docs/evidence/2026-12-24_chatform-reach/";
/**
 * ChatForm on a phone: the address says which column is up, so a tapped notification lands on its message and Back
 * is the list. Pictures: docs/evidence/2026-12-24_chatform-reach/phone-*.png.
 */
test("on a phone an address opens its message, and Back is the list", async ({ browser }) => {
  test.setTimeout(150_000);
  const ada = await person(browser, "Ada Phone", "ada-phone@normal.dev", "company", { colorScheme: "light", viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const kai = await person(browser, "Kai Phone", "kai-phone@normal.dev");
  const p = ada.page;
  const me = ((await (await ada.context.request.get(CLIENT + "/api/me")).json()) as { user: { id: string } }).user.id;
  const say = (c: string, text: string, root?: string) => kai.context.request.post(CLIENT + `/api/chat/channels/${c}/messages`, { data: { text, root } }).then((r) => r.json());
  const { channels } = (await (await kai.context.request.get(CLIENT + "/api/chat")).json()) as { channels: { id: string; name: string }[] };
  const g = channels.find((c) => c.name === "general")!.id;
  const first = await say(g, "The rev C shroud came off the printer. @ada.phone can you look at the lip before four?");
  await say(g, "It fits the duct, and the fillet is gone.", first.message.id);
  await say(g, "Photos in a minute. Here is the list:\n- lip 2 mm thicker\n- strut fillet gone\n- prints without supports");
  const dm = (await (await kai.context.request.post(CLIENT + "/api/chat/channels", { data: { kind: "dm", members: [me] } })).json()) as { channel: { id: string } };
  await say(dm.channel.id, "Are you free for a huddle at three?");
  const shot = async (n: string) => { await settle(p, 600); await p.screenshot({ path: SHOTS + `phone-${n}.png` }); };
  const list = p.locator(".chat-sidebar"), talk = p.locator(".chat-main");

  // nothing named: the list, and nothing on it is read by being listed
  await p.goto(CLIENT + "/#/chat/chat");
  await p.reload();
  await expect(list).toBeVisible();
  await expect(talk).toHaveCount(0);
  await expect(p.locator("[data-top-bell] .pane-badge")).toHaveText("2");
  const count = (await p.locator("[data-top-bell] .pane-badge").boundingBox())!;
  expect(count.y).toBeGreaterThanOrEqual(0);
  await shot("list");

  // a tapped notification's address: the message itself, and the phone's own Back is the way to the list
  await p.goto(`${CLIENT}/#/chat/chat/${g}/at/${first.message.seq}`);
  await expect(talk).toBeVisible();
  await expect(list).toHaveCount(0);
  await expect(p.locator(".chat-timeline .chat-msg", { hasText: "came off the printer" })).toBeInViewport();
  await shot("message");
  await p.goBack();
  await expect(list).toBeVisible();

  await p.goto(`${CLIENT}/#/chat/chat/${g}/thread/${first.message.id}`);
  await expect(p.locator("[data-thread-pane] .chat-msg", { hasText: "fillet is gone" })).toBeVisible();
  await shot("thread");

  // the bell opens a direct message on the message, and the head's own control goes back
  await p.locator("[data-top-bell]").tap();
  await p.getByText("Are you free for a huddle at three?").first().tap();
  await expect(talk).toBeVisible();
  await expect(p.locator(".chat-timeline .chat-msg", { hasText: "huddle at three" })).toBeInViewport();
  await shot("direct");
  await p.locator("[data-chat-unfold]").first().tap();
  await expect(list).toBeVisible();
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
