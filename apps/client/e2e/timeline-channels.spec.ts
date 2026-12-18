import { expect, test } from "@playwright/test";
import type { ChatChannel, ChatMessage } from "@foundation/protocol";
import { CLIENT, person, settle, waitLive } from "./helpers";

test("lane filters preserve time, reset on a second press and keep channel previews reachable at narrow widths", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.request.post(CLIENT + "/auth/dev", { data: { name: "Ada Test", email: "ada@normal.dev" } });
  await page.goto("/?rafshim#/design/floor");
  const band = page.locator("[data-tl-demo] [data-tl-band]").first();
  const track = band.locator("[data-tl-track]");
  await expect(track).toBeVisible();
  const time = await track.getAttribute("aria-valuenow");
  const agents = band.getByRole("button", { name: "Agents", exact: true });
  await agents.click();
  await expect(agents).toHaveAttribute("aria-pressed", "true");
  await expect(band.locator(".tl-name")).toHaveCount(1);
  await expect(band.locator("[data-tl-face=agent] img").first()).toBeVisible();
  await agents.click();
  await expect(band.locator(".tl-name")).toHaveCount(6);
  await expect(track).toHaveAttribute("aria-valuenow", time!);
  await band.locator("[data-tl-filter]").selectOption({ label: "#fan-shroud" });
  await band.evaluate(el => { el.style.width = "360px"; });
  await expect(band.locator(".tl-moment .tl-channel").first()).toBeVisible();
  await expect.poll(() => band.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const section = page.locator('[data-tl-demo-section="400"]');
  await section.locator("[data-tl-filter]").selectOption({ label: "#test-rig" });
  await expect(section.locator("[data-tl-track]")).toHaveAttribute("data-tl-marks", "1");
  await expect(track).toHaveAttribute("data-tl-marks", "2");
});

test("a full slice mounts one page at a time and follows the selected recording", async ({ browser }) => {
  const { context, page } = await person(browser, "Kai West", "kai-timeline@normal.dev", "company");
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route("**/api/boards/*/timeline?*", async route => {
      const url = new URL(route.request().url());
      const board = url.pathname.split("/")[3];
      const now = Date.now();
      const events = Array.from({ length: 2000 }, (_, i) => ({
        id: String(i), board, at: now - 1000 - (2000 - i) * 100, section: null, text: "shared an update",
        actor: { kind: "person", name: "Kai West" },
        ...((i + 1) % 50 === 0
          ? { kind: "note.audio", withheld: "Recording " + (i + 1) }
          : { kind: "chat.message", ref: { type: "chat", id: "m" + i, within: "work" },
              data: { channelName: "#work", seq: i + 1, body: "Message " + (i + 1) } }),
      }));
      await route.fulfill({ json: { board, section: null, from: Number(url.searchParams.get("from")),
        to: now, start: now - 240_000, now, events, density: [], sections: [] } });
    });
    await page.keyboard.press("h");
    const band = page.locator("[data-tl-band]");
    const track = band.locator("[data-tl-track]");
    await expect(track).toHaveAttribute("data-tl-marks", "2000");
    await expect(band.locator(".tl-message")).toHaveCount(12);
    await expect(band.locator(".tl-note")).toHaveCount(12);
    expect(await track.locator(".tl-symbol").count()).toBeLessThan(100);
    await band.getByRole("button", { name: "Show earlier activity" }).click();
    await expect(band.locator(".tl-message")).toHaveCount(24);
    await band.locator("[data-tl-filter]").selectOption("notes");
    await expect(band.locator(".tl-note")).toHaveCount(12);
    const selected = band.locator(".tl-note.is-now");
    await expect(selected).toContainText("Recording 2000");
    await expect(selected).toBeInViewport();
    await track.press("[");
    await track.press("[");
    await expect(selected).toContainText("Recording 1950");
    await expect(selected).toBeInViewport();
  } finally {
    await context.close();
  }
});

test("the grid timeline steps through one channel and opens the selected reply in ChatForm", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada Rowe", "ada-timeline@normal.dev", "company", { deviceScaleFactor: 2 });
  try {
    const post = async <T>(path: string, data: object): Promise<T> => {
      const response = await context.request.post(CLIENT + path, { data: { ...data, request_id: crypto.randomUUID() } });
      await expect(response).toBeOK();
      return response.json();
    };
    const { id: board } = await post<{ id: string }>("/api/boards", { name: "Shroud review" });
    const create = (name: string) => post<{ channel: ChatChannel }>("/api/chat/channels", { kind: "private", name });
    const { channel: design } = await create("shroud-design");
    const { channel: bench } = await create("shroud-tests");
    await context.addInitScript(() => localStorage.setItem("chatform-server", ""));
    await page.goto(`/?board=${board}`);
    await waitLive(page);
    const section = await page.locator(".section-card[data-section-id]").first().getAttribute("data-section-id");
    const place = { board, section, label: "Shroud review" };
    const say = async (channel: string, text: string, root?: string): Promise<ChatMessage> => {
      const result = await post<{ message: ChatMessage }>(`/api/chat/channels/${channel}/messages`, { text, root, place });
      return result.message;
    };

    // The slider reports whole seconds. Put a different channel between two stops.
    const question = await say(design.id, "How thick should the root be?");
    await settle(page, 1050);
    const other = await say(bench.id, "The rig is ready for another run.");
    await settle(page, 1050);
    const reply = await say(design.id, "Keep 3 mm at the root for the next print.", question.id);
    await settle(page, 1050);
    await page.keyboard.press("h");
    const band = page.locator("[data-tl-band]");
    const track = band.locator('[data-tl-track="grid"]');
    const filter = band.locator("select[data-tl-filter]");
    const chat = band.locator(".tl-name.is-chat");
    await expect(filter.locator('optgroup[label="Channels"] option')).toHaveText(["#shroud-design", "#shroud-tests"]);
    await expect.poll(async () => Number(await track.getAttribute("data-tl-marks"))).toBeGreaterThan(3);
    await chat.click();
    await expect(chat).toHaveAttribute("aria-pressed", "true");
    await expect(filter).toHaveValue("chat");
    await expect(track).toHaveAttribute("data-tl-marks", "3");
    await expect(band.locator(".tl-channel")).toHaveText(["#shroud-design", "#shroud-tests", "#shroud-design"]);

    await filter.selectOption(`channel:${bench.id}`);
    await expect(track).toHaveAttribute("data-tl-marks", "1");
    await expect(band.locator(".tl-said-body")).toHaveText(other.text);
    await filter.selectOption(`channel:${design.id}`);
    await expect(track).toHaveAttribute("data-tl-marks", "2");
    await expect(band.locator(".tl-said-body")).toHaveText([question.text, reply.text]);
    const at = async (m: ChatMessage) => {
      await expect(track).toHaveAttribute("aria-valuenow", String(Math.round(m.createdAt / 1000)));
      await expect(band.locator(".tl-said.is-now .tl-said-body")).toHaveText(m.text);
    };
    await band.locator('[data-tl-step="back"]').click();
    await at(reply);
    await track.press("[");
    await at(question);
    await track.press("]");
    await at(reply);
    await page.mouse.move(8, 8);
    await band.screenshot({ path: "../../docs/evidence/2026-12-15_timeline-channels/grid-thread.png" });

    await band.locator(".tl-message").filter({ hasText: reply.text }).locator(".tl-source").click();
    await expect.poll(() => new URL(page.url()).hash).toBe(`#/chat/chat/${design.id}/thread/${question.id}/at/${reply.seq}`);
    const thread = page.locator(`[data-thread-pane="${question.id}"]`);
    await expect(thread.locator(`[data-message="${reply.id}"]`)).toContainText(reply.text);
  } finally {
    await context.close();
  }
});
