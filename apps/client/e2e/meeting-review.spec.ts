import { expect, test, type Page } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

async function create(page: Page, brief: object, link = false) {
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: /Search commands/ }).fill("Set up a meeting");
  await page.getByRole("option", { name: /Set up a meeting Start with/ }).click();
  await page.getByText("Import an invitation or checklist").click();
  await page.getByRole("textbox", { name: "Meeting brief" }).fill(JSON.stringify(brief));
  const saved = page.waitForResponse(r => r.url().endsWith("tools/schedule_meeting"));
  await page.getByRole("button", { name: link ? "Link meeting" : "Add meeting" }).click();
  const { result } = await (await saved).json();
  await expect(page.locator("dialog.meeting-setup")).toBeHidden();
  return page.locator('[data-obj-id="' + result.id + '"]');
}

test("link the Calendar invitation, then hear both voices from the timeline without opening a device", async ({ browser }) => {
  test.setTimeout(130_000);
  const { context, page } = await person(browser, "Studio", "studio@normal.dev");
  try {
    const id = (await (await context.request.post(CLIENT + "/api/boards", {
      headers: { origin: CLIENT }, data: { name: "Meeting reviews" },
    })).json()).id;
    const attempts: string[] = [];
    page.on("request", r => {
      if (r.url().endsWith("/send") || r.url().includes("googleapis.com/calendar")) attempts.push(r.url());
    });
    await page.addInitScript(() => {
      const plays = new Set<string>();
      Object.assign(window, { plays, captureCount: 0 });
      navigator.mediaDevices.getUserMedia = async () => {
        (window as unknown as {captureCount:number}).captureCount++;
        throw new Error("An agent review cannot capture a device.");
      };
      document.addEventListener("timeupdate", e => {
        const audio = e.target;
        if (audio instanceof HTMLAudioElement && audio.dataset.rpVoice && audio.currentTime > 0.1 && !audio.paused)
          plays.add(audio.dataset.rpVoice);
      }, true);
    });
    await page.goto(CLIENT + "/?rafshim&board=" + id + "#/board");
    await waitLive(page);
    const event = {
      title:"Design review", start:"2026-12-14T16:45:00-10:00", end:"2026-12-14T17:00:00-10:00",
      location:"https://foundation-chatserver.vercel.app/grid/company/meetings",
      url:"https://www.google.com/calendar/event?eid=ZXhhbXBsZQ", organizer:"studio@normal.dev", notified:true,
      guests:[{email:"designer@normal.dev", response:"needsAction"}],
    };
    const linked = await create(page, { event }, true);
    await expect(linked.getByText("Awaiting reply")).toBeVisible();
    await expect(linked.getByRole("button", { name:"Start the huddle" })).toHaveCount(0);
    await expect(linked.getByRole("textbox", { name:"Shared meeting link" })).toHaveValue(event.location);
    expect(attempts).toEqual([]);
    const room = await create(page, { section:"Parts", title:"Parts review", source:"Assembly", checks:["Ask for the drawing."] });
    await room.getByRole("button",{ name:"Meeting actions" }).click();
    await room.getByRole("button",{ name:"Agent review" }).click();
    await room.getByRole("textbox",{ name:"Review script" }).fill("Sage: Where is the drawing?\nPiper: I will check the assembly.");
    await room.getByRole("button",{ name:"Preview review" }).click();
    const start = room.getByRole("button",{ name:"Start recorded review" });
    await expect(start).toBeVisible();
    const available = await (await context.request.get(CLIENT + "/api/meeting-voice")).json();
    if (!available.kokoro) return;
    const session = page.waitForResponse(r => r.url().endsWith("/review") && r.request().method() === "POST");
    await start.click();
    const { sessionId } = await (await session).json();
    await room.getByRole("button",{ name:"Play review" }).click({ timeout:65000 });
    await page.waitForFunction(() => (window as unknown as {plays:Set<string>}).plays.size === 2, undefined, { timeout:30000 });
    expect(await page.evaluate(() => (window as unknown as {captureCount:number}).captureCount)).toBe(0);
    const archive = await (await context.request.get(CLIENT + "/api/huddles/sessions/" + sessionId)).json();
    expect(archive.session.people).toEqual([]);
    expect(archive.session.lines.filter((l: {audio?:boolean}) => l.audio).map((l: {speaker:string}) => l.speaker)).toEqual(["Sage","Piper"]);
  } finally { await context.close(); }
});
