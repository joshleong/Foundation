/**
 * ChatForm's third pass (2026-12-12; docs/chatform.md §7), in two browsers on the server's scripted agent runtime
 * (FOUNDATION_AGENT_SCRIPT=1 in playwright.config.ts: no model, nothing spent):
 *
 * - `#/design`'s new specimens (cards shared in, forwards, proposals, profile, Share, New agent, Saved, Files), day
 *   and night.
 * - Ada puts a note and a table on a grid, and pushes them to conversations with the card menu's *Share to chat…*:
 *   the note to #general and #print-farm at once, the table to #general. Kai, in his own browser, sees them as copies
 *   (the note's words, the table's mini sheet).
 * - Kai forwards the table's message to #print-farm (Ada sees where it came from) and saves the note's message for
 *   later (it is in Saved). He shares a picture; the head's Files lists it.
 * - The note's copy dragged back onto a section is a note again, with its words and its name.
 * - Ada makes an agent account on the Agents tab, opens its profile, starts a conversation with it from New message,
 *   and its runtime answers.
 *
 * Screenshots: docs/evidence/2026-12-12_chatform-share/.
 *
 *   E2E_SERVER_PORT=16531 E2E_CLIENT_PORT=16551 E2E_SLACK_PORT=16541 E2E_MESHY_PORT=16545 E2E_APP_PORT=16552 E2E_T3_PORT=16595 npm run e2e -w @foundation/client -- chatform-share
 */
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = fileURLToPath(new URL("../../../docs/evidence/2026-12-12_chatform-share/", import.meta.url));

type Store = { loaded: boolean; status: string; channels: Record<string, { id: string; name: string; kind: string }> };
const store = (p: Page) => p.evaluate(() => (window as unknown as { __chatform: () => Store }).__chatform());
const composer = (p: Page) => p.locator('[data-chat-composer="channel"] textarea');
const message = (p: Page, text: string) => p.locator(".chat-timeline .chat-msg", { hasText: text });
type Objects = { notes: Record<string, { id: string; name: string; sectionId: string; text?: string }>; tables: Record<string, { id: string; name: string }>; sections: Record<string, { id: string; name: string }> };
const grid = (p: Page) => p.evaluate(() => (window as unknown as { __foundation: { getState(): Objects } }).__foundation.getState());

async function openChannel(p: Page, id: string) {
  await p.goto(`/#/chat/chat/${id}`);
  await expect(p.locator(".chatform")).toBeVisible();
  await p.waitForFunction(() => (window as unknown as { __chatform?: () => Store }).__chatform?.().loaded === true);
  await expect(p.locator(`[data-channel-head="${id}"]`)).toBeVisible({ timeout: 15_000 });
}

/** a card on the open grid, framed so it is on screen, then its own menu */
async function cardMenu(p: Page, id: string) {
  await p.evaluate((id) => (window as unknown as { __foundation: { setState(x: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), id);
  await settle(p, 1200);
  const card = p.locator(`.obj-slot[data-obj-id="${id}"] :is(.frame-card, .table-header)`).first();
  await expect(card).toBeVisible();
  const b = (await card.boundingBox())!;
  // a right-click on the card's edge is the card's own menu (a note's words and a table's cells keep menus of their own)
  const x = b.x + b.width - 1;
  const y = b.y + Math.min(b.height * 0.3, b.height / 2);
  await p.mouse.move(x, y, { steps: 4 });
  await p.mouse.click(x, y, { button: "right" });
  await expect(p.locator(".context-menu")).toBeVisible();
}

async function picture(p: Page): Promise<Buffer> {
  const url = await p.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 200;
    const g = c.getContext("2d")!;
    g.fillStyle = "steelblue";
    g.fillRect(0, 0, 320, 200);
    g.fillStyle = "white";
    g.font = "bold 28px sans-serif";
    g.fillText("rev C", 120, 110);
    return c.toDataURL("image/png");
  });
  return Buffer.from(url.split(",")[1], "base64");
}

test.describe.configure({ mode: "serial" });

test("the third pass on #/design: day and night", async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  for (const [scheme, tag] of [["light", "day"], ["dark", "night"]] as const) {
    const c = await browser.newContext({ viewport: { width: 1440, height: 3800 }, colorScheme: scheme });
    const p = await c.newPage();
    await p.goto("/#/design/chat");
    const demo = p.locator("[data-share-demo]");
    await demo.scrollIntoViewIfNeeded();
    await expect(demo.locator("[data-card-copy=note]").first()).toBeVisible();
    await expect(demo.locator("[data-mini-sheet]").first()).toBeVisible();
    await expect(demo.locator("[data-proposal=proposed]")).toBeVisible();
    await expect(demo.locator("[data-forwarded]").first()).toBeVisible();
    await settle(p, 900);
    await demo.locator(".chat-share-demo-timeline:not([data-turns-demo])").screenshot({ path: `${SHOTS}design-01_timeline-${tag}.png` });
    const rows = demo.locator(":scope > .chat-share-demo-row");
    for (let i = 0; i < (await rows.count()); i++) await rows.nth(i).screenshot({ path: `${SHOTS}design-0${i + 2}_${["profile", "share-new-agent", "saved-files"][i]}-${tag}.png` });
    await c.close();
  }
});

test("a note and a table pushed to two channels, seen as copies; forwarded, saved, files, dragged back; an agent account DMed", async ({ browser }) => {
  test.setTimeout(300_000);
  mkdirSync(SHOTS, { recursive: true });
  const ada = await person(browser, "Ada Lovelace", "ada@normal.dev");
  const kai = await person(browser, "Kai Moreno", "kai@normal.dev");
  const kaiId = ((await (await kai.context.request.get(`${CLIENT}/api/me`)).json()) as { user?: { id: string }; id?: string });
  const kaiUser = kaiId.user?.id ?? kaiId.id!;

  // the grid: a section with a note and a table (the tools, as Ada)
  const tool = async (name: string, data: object) => {
    const r = await ada.context.request.post(`${CLIENT}/api/boards/company/tools/${name}`, { data: { request_id: `${name}-${Math.random()}`, ...data } });
    expect(r.ok(), `${name}: ${await r.text()}`).toBeTruthy();
  };
  await tool("add_section", { name: "Share desk" });
  await tool("add_note", { section: "Share desk", title: "Rev C notes", markdown: "## Inlet\n- the lip is **2 mm** thicker\n- the strut fillet is gone" });
  await tool("add_table", { section: "Share desk", name: "Print queue", columns: ["Part", "Material", "Hours"], rows: [["Shroud rev C", "PA12", 6.5], ["Strut clip", "PETG", 1.2], ["Fan mount", "PA12", 3]] });
  await ada.page.reload();
  await waitLive(ada.page);
  await ada.page.waitForFunction(() => {
    const s = (window as unknown as { __foundation: { getState(): Objects } }).__foundation.getState();
    return Object.values(s.notes).some((n) => n.name === "Rev C notes") && Object.values(s.tables).some((t) => t.name === "Print queue");
  });
  const objects = await grid(ada.page);
  const note = Object.values(objects.notes).find((n) => n.name === "Rev C notes")!;
  const table = Object.values(objects.tables).find((t) => t.name === "Print queue")!;

  // a second channel, with Kai in it; #general has everyone
  const made = await ada.context.request.post(`${CLIENT}/api/chat/channels`, { data: { kind: "open", name: `print-farm-${Date.now().toString(36)}`, members: [kaiUser], request_id: `pf-${Math.random()}` } });
  expect(made.ok(), await made.text()).toBeTruthy();
  const farm = ((await made.json()) as { channel: { id: string; name: string } }).channel;
  await ada.page.waitForFunction(() => (window as unknown as { __chatform?: () => Store }).__chatform?.().loaded === true);
  const general = Object.values((await store(ada.page)).channels).find((c) => c.name === "general")!;

  // Share to chat… from the note's own menu: #general and the farm at once, with words
  await cardMenu(ada.page, note.id);
  await ada.page.locator(".context-menu").getByRole("button", { name: /Share to chat/ }).click();
  const dialog = ada.page.locator(".chat-modal.chat-share");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("[data-card-copy=note]")).toContainText("the lip is");
  const search = dialog.locator("[data-share-search]");
  await search.fill("general");
  await search.press("Enter");
  await search.fill(farm.name);
  await search.press("Enter");
  await expect(dialog.locator("[data-share-chip]")).toHaveCount(2);
  await dialog.locator("[data-share-words]").fill("Worth a read before Thursday");
  await settle(ada.page, 300);
  await ada.page.screenshot({ path: `${SHOTS}flow-01_share-dialog-night.png` });
  await dialog.locator("[data-share-words]").press("Enter");
  await expect(dialog).toHaveCount(0, { timeout: 10_000 });

  // and the table to #general (Esc and Tab stay with the dialog: Esc closes it, the way back)
  await cardMenu(ada.page, table.id);
  await ada.page.locator(".context-menu").getByRole("button", { name: /Share to chat/ }).click();
  await expect(dialog).toBeVisible();
  await ada.page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await cardMenu(ada.page, table.id);
  await ada.page.locator(".context-menu").getByRole("button", { name: /Share to chat/ }).click();
  await search.fill("general");
  await search.press("Enter");
  await dialog.locator("[data-share-send]").click();
  await expect(dialog).toHaveCount(0, { timeout: 10_000 });

  // Kai sees both as copies in #general, and the note in the farm
  await openChannel(kai.page, general.id);
  const noteMsg = message(kai.page, "Worth a read before Thursday");
  await expect(noteMsg.locator("[data-card-copy=note]")).toContainText("the strut fillet is gone", { timeout: 15_000 });
  const tableMsg = kai.page.locator(".chat-timeline .chat-msg", { has: kai.page.locator("[data-card-copy=table]") }).last();
  await expect(tableMsg.locator("[data-mini-sheet] th").first()).toHaveText("Part");
  await expect(tableMsg.locator("[data-mini-sheet] tbody tr").first()).toContainText("Shroud rev C");
  await expect(tableMsg.locator("[data-mini-sheet]")).toContainText("Strut clip");
  await settle(kai.page, 600);
  await kai.page.screenshot({ path: `${SHOTS}flow-02_kai-sees-copies-night.png` });

  // Kai forwards the table's message to the farm
  await tableMsg.hover();
  await tableMsg.locator("[data-hover-share]").click();
  const kd = kai.page.locator(".chat-modal.chat-share");
  await kd.locator("[data-share-search]").fill(farm.name);
  await kd.locator("[data-share-search]").press("Enter");
  await kd.locator("[data-share-words]").fill("For the farm's queue");
  await kd.locator("[data-share-send]").click();
  await expect(kd).toHaveCount(0, { timeout: 10_000 });

  // and saves the note's message for later: the bookmark says so, and Saved lists it
  await noteMsg.hover();
  await noteMsg.locator("[data-hover-save]").click();
  await noteMsg.hover();
  await expect(noteMsg.locator("[data-hover-save]")).toHaveAttribute("aria-pressed", "true");

  // a picture, then the head's Files lists it
  await kai.page.locator('[data-chat-composer="channel"] input[type="file"]').setInputFiles({ name: "revC.png", mimeType: "image/png", buffer: await picture(kai.page) });
  await expect(kai.page.locator('[data-chat-composer="channel"] .chat-chip.is-done')).toBeVisible({ timeout: 15_000 });
  await composer(kai.page).fill("The print, off the bed");
  await composer(kai.page).press("Enter");
  await expect(message(kai.page, "The print, off the bed").locator(".chat-picture img")).toBeVisible({ timeout: 15_000 });
  await kai.page.locator("[data-head-files]").click();
  const files = kai.page.locator("[data-files-panel]");
  await expect(files.locator('[data-files-thumb="revC.png"]')).toBeVisible({ timeout: 10_000 });
  await settle(kai.page, 500);
  await kai.page.screenshot({ path: `${SHOTS}flow-03_files-panel-night.png` });
  await kai.page.keyboard.press("Escape");
  await expect(files).toHaveCount(0);

  await kai.page.locator("[data-side-saved]").click();
  await expect(kai.page.locator("[data-chat-view=saved] [data-saved-row]").first()).toContainText("Worth a read", { timeout: 10_000 });
  await kai.page.screenshot({ path: `${SHOTS}flow-04_saved-night.png` });

  // Ada sees the forward in the farm, with where it came from and the table's copy in it
  await openChannel(ada.page, farm.id);
  const fwd = message(ada.page, "For the farm's queue").locator("[data-forwarded]");
  await expect(fwd).toContainText("Forwarded from #general", { timeout: 15_000 });
  await expect(fwd.locator("[data-mini-sheet]")).toContainText("Fan mount");
  await expect(message(ada.page, "Worth a read before Thursday").locator("[data-card-copy=note]")).toBeVisible();
  await settle(ada.page, 500);
  await ada.page.screenshot({ path: `${SHOTS}flow-05_ada-forward-in-farm-night.png` });

  // the note's copy dragged back onto a section: the gutter's drag carries it, the section makes it a note again
  await openChannel(kai.page, general.id);
  const carried = await message(kai.page, "Worth a read before Thursday").locator(".chat-msg-gutter").evaluate((el) => {
    const dt = new DataTransfer();
    el.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
    return dt.getData("application/x-foundation-chat-message");
  });
  expect(JSON.parse(carried).place.card.kind).toBe("note");
  await kai.page.goto("/?board=company");
  await waitLive(kai.page);
  const desk = Object.values((await grid(kai.page)).sections).find((s) => s.name === "Share desk")!;
  const before = Object.keys((await grid(kai.page)).notes).length;
  await kai.page.locator(`[data-section-id="${desk.id}"]`).first().evaluate((el, raw) => {
    const dt = new DataTransfer();
    dt.setData("application/x-foundation-chat-message", raw);
    el.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    el.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, carried);
  await expect.poll(async () => Object.keys((await grid(kai.page)).notes).length).toBe(before + 1);
  const back = Object.values((await grid(kai.page)).notes).filter((n) => n.name === "Rev C notes");
  expect(back.length).toBe(2);

  // an agent account: made on the Agents tab, its profile, then a conversation with it from New message
  await ada.page.goto("/#/chat/agents");
  await ada.page.locator("[data-new-agent]").click();
  const nd = ada.page.locator(".chat-modal", { hasText: "New agent" });
  const name = `Quill${Date.now().toString(36).slice(-4)}`;
  await nd.locator("[data-new-agent-name]").fill(name);
  await nd.locator("[data-new-agent-about]").fill("Keeps the print farm's queue and says when a print is done.");
  await settle(ada.page, 300);
  await ada.page.screenshot({ path: `${SHOTS}flow-06_new-agent-night.png` });
  await nd.locator("[data-new-agent-create]").click();
  await expect(nd).toHaveCount(0, { timeout: 10_000 });
  await expect(ada.page.locator(`[data-agent-row="${name}"]`)).toBeVisible({ timeout: 15_000 });

  await openChannel(ada.page, general.id);
  await ada.page.locator(".chat-side-add[aria-label='New message']").click();
  const nm = ada.page.locator(".chat-modal", { hasText: "New message" });
  await nm.locator("input").first().fill(name.slice(0, 5));
  const row = nm.locator(`[data-person="${name}"]`);
  await expect(row.locator(".chat-agent-mark")).toHaveText("Agent");
  await row.click();
  await nm.locator("[data-new-direct-start]").click();
  await expect(ada.page.locator(".chat-head-name")).toContainText(name, { timeout: 10_000 });
  await composer(ada.page).fill("Hello! What do you look after?");
  await composer(ada.page).press("Enter");
  const reply = ada.page.locator(".chat-timeline .chat-msg.is-agent").last();
  await expect(reply.locator(".chat-msg-name")).toHaveText(name, { timeout: 20_000 });
  await expect(reply).toContainText("You asked:", { timeout: 20_000 });
  // its name opens its profile: what it is for, who made it, Message
  await reply.locator("[data-agent-name]").click();
  const profile = ada.page.locator(`[data-agent-profile="${name}"]`);
  await expect(profile.locator("[data-agent-about]")).toContainText("print farm's queue");
  await expect(profile).toContainText("Made by Ada Lovelace");
  await expect(profile.locator("[data-agent-edit]")).toBeVisible();
  await settle(ada.page, 500);
  await ada.page.screenshot({ path: `${SHOTS}flow-07_agent-dm-and-profile-night.png` });
  await ada.page.keyboard.press("Escape");
  await expect(profile).toHaveCount(0);

  await ada.context.close();
  await kai.context.close();
});
