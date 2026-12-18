import { expect, test } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

test("a shared Council face speaks on the voice clock and releases its one mesh on leave", async ({ browser }) => {
  const { page, context } = await person(browser, "Lee Test", "lee-mouth@normal.dev", "company", { colorScheme: "light" });
  try {
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Voice review" } })).json();
    const { result } = await (await context.request.post(CLIENT + "/api/boards/" + id + "/tools/schedule_meeting", {
      data: { name: "Design review", starts_at: new Date(Date.now() + 3600000).toISOString(), request_id: "mouth" },
    })).json();
    await page.route("**/api/capabilities", route => route.fulfill({ json: {
      grids: "sync", gridHuddles: "live", gridCouncil: "roster", gridHuddleHelpers: true, gridHuddleCouncil: true,
    } }));
    // The shared server sends text and a listening Council seat. The local voice owns the speaking state.
    let say!: () => void;
    await page.routeWebSocket(/\/huddle\//, wire => {
      const send = (data: object) => wire.send(JSON.stringify(data));
      send({ t: "welcome", you: "lee", peers: [], ice: [] });
      send({ t: "agents", agents: [{ name: "Mira", state: "listening", by: "Lee Test", gridWork: true,
        council: { place: result.section, seatId: "reviewer" } }] });
      say = () => send({ t: "agent-says", name: "Mira", text: "Let's check the prototype together." });
    });
    await page.addInitScript(() => {
      Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class {} });
      Object.defineProperty(window, "speechSynthesis", { value: {
        getVoices: () => [{ name: "Test Natural", localService: true, lang: "en-US" }],
        addEventListener() {}, removeEventListener() {}, cancel() {},
        speak(line: { onstart(): void; onend(): void }) {
          line.onstart();
          window.addEventListener("finish-line", () => line.onend(), { once: true });
        },
      } });
    });
    const rigs: string[] = [];
    page.on("request", req => {
      if (req.resourceType() === "fetch" && new URL(req.url()).pathname.endsWith(".mavatar")) rigs.push(req.url());
    });
    await page.goto(CLIENT + "/" + new URL(result.link).search + "&rafshim");
    await waitLive(page);
    const card = page.locator('[data-obj-id="' + result.id + '"]');
    await card.getByRole("button", { name: "Start with agents" }).click();
    await card.getByLabel("Voice on this device").selectOption("system");
    await page.keyboard.press("Escape");
    const face = page.locator('[data-meeting-avatar="Mira"]');
    const canvas = face.locator(".avatar-mesh.is-live canvas");
    await expect(canvas).toBeVisible({ timeout: 15000 });
    await expect(face).toHaveAttribute("data-mood", "idle");
    const capture = async (name: string, frames = 1) => {
      if (!process.env.MIRA_SHOTS) return;
      await page.waitForTimeout(450);
      for (let i = 0; i < frames; i++) {
        await face.screenshot({ path: process.env.MIRA_SHOTS + "/" + name + (i || "") + ".png" });
      }
    };
    await capture("mira-listening");
    say();
    await expect(face).toHaveAttribute("data-mood", "talking");
    await expect(canvas).toHaveCount(1);
    await capture("mira-speaking", 4);
    await page.evaluate(() => window.dispatchEvent(new Event("finish-line")));
    await expect(face).toHaveAttribute("data-mood", "idle");
    say();
    await expect(face).toHaveAttribute("data-mood", "talking");
    await card.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(canvas).toHaveCount(0);
    await expect(card.getByRole("button", { name: "Start the huddle" })).toBeVisible();
    expect(rigs).toHaveLength(1);
    expect(new URL(rigs[0]).origin).toBe(CLIENT);
  } finally { await context.close(); }
});
