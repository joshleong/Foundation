/**
 * The clipboard as a recorder (2026-12-23), in a real browser with made-up sources: a drawn screen, a
 * tone for the person's voice, another for the call. The words come from a stand-in transcriber
 * (nothing installed, nothing sent): what is checked is that each phrase reaches it and lands in place.
 *  - the whole job: record the screen with a voice and notes, stop, play it back from a note, keep a
 *    meeting with both sides written down, find it in its tab, put its notes on a grid, change them;
 *  - every state has a way out: the picker, the area, the countdown, a recording, a closed clipboard;
 *  - someone else's change to the note on the grid is never written over without a yes;
 *  - the surface at three widths, day and night.
 * Evidence: docs/evidence/2026-12-23_clipboard-recordings/.
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-23_clipboard-recordings";
mkdirSync(SHOTS, { recursive: true });
test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } });

type Held = { shared: object[]; mics: number; answer?: () => void; tracks: MediaStreamTrack[] };

/** a drawn screen and two voices that speak in short bursts; `hold` keeps the picker open until it is answered */
async function sources(page: Page, { hold = false, night = true, prefs = {} }: { hold?: boolean; night?: boolean; prefs?: object } = {}) {
  await page.route("**/api/meeting-voice", (r) => r.fulfill({ json: { whisper: true, kokoro: false } }));
  const heard: number[] = [];
  await page.route("**/api/speech", async (r) => {
    heard.push(r.request().postDataBuffer()?.length ?? 0);
    await r.fulfill({ json: { text: `Phrase ${heard.length}.` } });
  });
  await page.addInitScript(
    ([hold, night, prefs]) => {
      localStorage.setItem("foundation-night", night ? "1" : "0");
      if (!localStorage.getItem("foundation.record")) localStorage.setItem("foundation.record", JSON.stringify(prefs));
      const held: Held = { shared: [], mics: 0, tracks: [] };
      type Held = { shared: object[]; mics: number; answer?: () => void; tracks: MediaStreamTrack[] };
      Object.assign(window, { held });
      const speak = (pitch: number, from: number) => {
        const ctx = new AudioContext();
        const out = ctx.createMediaStreamDestination();
        const tone = ctx.createOscillator();
        const gain = ctx.createGain();
        tone.frequency.value = pitch;
        gain.gain.value = 0;
        for (let t = from; t < 120; t += 2.4) {
          gain.gain.setValueAtTime(0.4, ctx.currentTime + t);
          gain.gain.setValueAtTime(0, ctx.currentTime + t + 0.8);
        }
        tone.connect(gain).connect(out);
        tone.start();
        return out.stream.getAudioTracks()[0];
      };
      const draw = () => {
        const c = document.createElement("canvas");
        c.width = 1280;
        c.height = 720;
        const g = c.getContext("2d")!;
        let n = 0;
        const paint = () => {
          g.fillStyle = "#24405c";
          g.fillRect(0, 0, 1280, 720);
          g.fillStyle = "#f4efe6";
          g.fillRect(120, 90, 700, 480);
          g.fillStyle = "#24405c";
          g.font = "600 34px sans-serif";
          g.fillText("A made-up screen", 160, 160);
          g.fillRect(160, 200 + (n++ % 60) * 5, 420, 18);
        };
        paint();
        setInterval(paint, 50);
        return c.captureStream(24).getVideoTracks()[0];
      };
      navigator.mediaDevices.getDisplayMedia = async (opts) => {
        held.shared.push(JSON.parse(JSON.stringify(opts)));
        if (hold) await new Promise<void>((r) => (held.answer = r));
        const tracks = [draw(), ...(opts?.audio ? [speak(320, 1.4)] : [])];
        held.tracks.push(...tracks);
        return new MediaStream(tracks);
      };
      navigator.mediaDevices.getUserMedia = async () => {
        held.mics++;
        const track = speak(200, 0.3);
        held.tracks.push(track);
        return new MediaStream([track]);
      };
    },
    [hold, night, prefs] as const,
  );
  return { heard };
}
const held = (page: Page) => page.evaluate(() => { const h = (window as unknown as { held: Held }).held; return { shared: h.shared.length, mics: h.mics, live: h.tracks.filter((t) => t.readyState === "live").length }; });
const open = async (page: Page) => {
  await page.goto("/?rafshim&board=company");
  await page.locator('[data-tool-open="capture"]').click();
  const tool = page.locator('[data-tool-body="capture"]');
  await expect(tool.locator("[data-clipboard]")).toBeVisible();
  return tool;
};

test("the whole job: record with a voice and notes, play it back, keep a meeting, sync its notes to a grid", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada", "ada-rec@normal.dev");
  const { heard } = await sources(page, { prefs: { countdown: 3 } });
  const tool = await open(page);
  // nothing is open before a press
  expect(await held(page)).toEqual({ shared: 0, mics: 0, live: 0 });
  // the clipboard fills the right side, from the top bar to the foot of the window
  const box = (await page.locator('[data-tool="capture"]').boundingBox())!;
  expect(box.y + box.height).toBe(900);
  expect(box.x + box.width).toBe(1440);
  await settle(page, 900);
  await page.screenshot({ path: `${SHOTS}/01_clipboard-night.png` });

  // record
  await tool.locator("[data-record]").click();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "counting");
  await tool.screenshot({ path: `${SHOTS}/02_counting.png` });
  await tool.getByRole("button", { name: "Start now" }).click();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "recording");
  await tool.getByRole("textbox", { name: "Notes" }).fill("Walkthrough of the sheet");
  await page.waitForTimeout(2600);
  await tool.getByRole("radio", { name: "Action" }).click();
  await tool.getByRole("textbox", { name: "Note this moment" }).fill("Fix the totals row");
  await page.keyboard.press("Enter");
  await expect(tool.locator(".cb-moments li")).toHaveCount(1);
  await expect(tool.locator(".cb-lines li").first()).toContainText("Phrase");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/03_recording.png` });
  await tool.getByRole("button", { name: "Stop and keep" }).click();

  // it opens by itself, plays, and a note is a way into it
  const talk = tool.locator('[data-talk-kind="video"]');
  await expect(talk).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await held(page)).live).toBe(0);
  const video = talk.locator("video");
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.duration)).toBeGreaterThan(3.5);
  await expect(talk.getByRole("textbox", { name: "Notes" })).toHaveValue("Walkthrough of the sheet");
  await talk.getByRole("button", { name: /^Play from/ }).first().click();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(2);
  const tracks = await video.evaluate(async (v: HTMLVideoElement) => {
    const ctx = new AudioContext();
    const bytes = await (await fetch(v.src)).arrayBuffer();
    const sound = await ctx.decodeAudioData(bytes);
    const d = sound.getChannelData(0);
    return { width: v.videoWidth, loud: d.reduce((m, x) => Math.max(m, Math.abs(x)), 0), seconds: sound.duration };
  });
  expect(tracks.width).toBe(1280);
  // both voices are really in the file
  expect(tracks.loud).toBeGreaterThan(0.2);
  await talk.getByRole("textbox", { name: "Title" }).fill("Budget walkthrough");
  await talk.getByRole("radio", { name: "1.5×" }).click();
  expect(await video.evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(1.5);
  await talk.getByRole("button", { name: "Keep this frame" }).click();
  await settle(page, 900);
  await page.screenshot({ path: `${SHOTS}/04_played-back.png` });
  await tool.getByRole("button", { name: "Back to the clipboard" }).click();
  await expect(tool.locator('[data-clip-kind="video"] .clip-title')).toHaveText("Budget walkthrough");
  await tool.getByRole("tab", { name: /Captures/ }).click();
  await expect(tool.locator('[data-clip-kind="image"]')).toHaveCount(1);

  // a meeting: both sides, told apart, no picture kept
  const before = heard.length;
  await tool.locator("[data-meeting]").click();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "recording");
  await tool.getByRole("textbox", { name: "Notes" }).fill("Weekly with the workshop");
  await expect.poll(() => tool.locator('.cb-lines li[data-who="others"]').count(), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => tool.locator('.cb-lines li[data-who="me"]').count()).toBeGreaterThan(0);
  await tool.getByRole("radio", { name: "Decision" }).click();
  await tool.getByRole("textbox", { name: "Note this moment" }).fill("Ship on Friday");
  await page.keyboard.press("Enter");
  await page.screenshot({ path: `${SHOTS}/05_meeting.png` });
  await tool.getByRole("button", { name: "End and keep" }).click();
  const meeting = tool.locator('[data-talk-kind="audio"]');
  await expect(meeting).toBeVisible({ timeout: 15_000 });
  expect(heard.length).toBeGreaterThan(before);
  // phrases long enough for the real transcriber, whose least is 6400 bytes
  expect(Math.min(...heard)).toBeGreaterThanOrEqual(6400);
  await expect(meeting.locator("audio")).toBeVisible();

  // onto a grid
  await meeting.getByRole("textbox", { name: "Section" }).fill("Weekly notes");
  await meeting.getByRole("combobox", { name: "Grid" }).selectOption("company");
  // what others said goes to a shared grid only when the person ticks it
  await expect(meeting.getByRole("checkbox", { name: "With the transcript" })).not.toBeChecked();
  await meeting.getByRole("checkbox", { name: "With the transcript" }).check();
  await meeting.getByRole("button", { name: "Put it there" }).click();
  await expect(meeting.locator("[data-on-grid]")).toHaveAttribute("data-on-grid", "kept");
  await expect(meeting.getByText("In step")).toBeVisible();
  const tools = (name: string, data: object) => context.request.post(`/api/boards/company/tools/${name}`, { data }).then((r) => r.json()).then((r) => r.result);
  const noteId = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res) => { const r = indexedDB.open("foundation-capture"); r.onsuccess = () => res(r.result); });
    const all = await new Promise<Array<{ kind: string; grid?: { note: string } }>>((res) => { const r = db.transaction("clips").objectStore("clips").getAll(); r.onsuccess = () => res(r.result); });
    return all.find((c) => c.kind === "audio")!.grid!.note;
  });
  const there = () => tools("read_card", { id: noteId }) as Promise<{ kind: string; markdown: string; name: string }>;
  expect(await there()).toMatchObject({ kind: "note" });
  expect((await there()).markdown).toContain("Weekly with the workshop");
  expect((await there()).markdown).toContain("### Decisions");
  expect((await there()).markdown).toMatch(/Others:\*\* Phrase/);

  // a change here is written to it
  await meeting.getByRole("textbox", { name: "Notes" }).fill("Weekly with the workshop, and the van");
  await expect.poll(async () => (await there()).markdown, { timeout: 15_000 }).toContain("and the van");
  await page.screenshot({ path: `${SHOTS}/06_meeting-on-a-grid.png` });

  // someone changes it on the grid: nothing is written over it until the person says so
  await tools("update_card", { id: noteId, markdown: "Rewritten by a colleague" });
  await meeting.getByRole("textbox", { name: "Notes" }).fill("Mine again");
  await expect(meeting.locator("[data-on-grid]")).toHaveAttribute("data-on-grid", "changed", { timeout: 15_000 });
  expect((await there()).markdown).toBe("Rewritten by a colleague");
  await meeting.locator("[data-on-grid]").screenshot({ path: `${SHOTS}/07_changed-on-the-grid.png` });
  await meeting.getByRole("button", { name: "Write mine over it" }).click();
  await expect.poll(async () => (await there()).markdown).toContain("Mine again");

  // it is found again in its own tab, after a reload
  await page.reload();
  await page.waitForSelector(".top-bar");
  if (!(await page.locator('[data-tool="capture"]').count())) await page.locator('[data-tool-open="capture"]').click();
  await tool.getByRole("tab", { name: /Meetings/ }).click();
  await expect(tool.locator('[data-clip-kind="audio"]')).toHaveCount(1);
  await tool.locator(".clip-row > button").click();
  await expect(tool.getByText("In step")).toBeVisible();
  await context.close();
});

test("every state can be left: the picker, the area, the countdown, the recording, a closed clipboard", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada", "ada-exits@normal.dev");
  await sources(page, { hold: true, prefs: { countdown: 10, area: true } });
  const tool = await open(page);
  const answer = () => page.evaluate(() => (window as unknown as { held: Held }).held.answer!());
  const idle = async () => {
    await expect(tool.locator("[data-live]")).toHaveCount(0);
    await expect(tool.locator("[data-record]")).toBeEnabled();
    await expect.poll(async () => (await held(page)).live).toBe(0);
  };

  // while the browser asks what to share; an answer that comes late opens nothing
  await tool.locator("[data-record]").click();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "choosing");
  await tool.screenshot({ path: `${SHOTS}/08_choosing.png` });
  await tool.getByRole("button", { name: "Cancel" }).click();
  await answer();
  await idle();

  // while the area is being pulled: Esc
  await tool.locator("[data-record]").click();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "choosing");
  await answer();
  const stage = page.locator(".cap-over [data-capture-stage]");
  await expect(stage.locator(".cap-screen")).toBeVisible();
  await settle(page, 700);
  await page.screenshot({ path: `${SHOTS}/09_area.png` });
  await page.keyboard.press("Escape");
  await expect(stage).toHaveCount(0);
  await idle();

  // an area pulled, then the countdown called off
  await tool.locator("[data-record]").click();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "choosing");
  await answer();
  await expect(stage.locator(".cap-screen")).toBeVisible();
  const b = (await stage.boundingBox())!;
  const pull = async () => {
    await page.mouse.move(b.x + b.width * 0.25, b.y + b.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.75, b.y + b.height * 0.75, { steps: 5 });
    await page.mouse.up();
  };
  await pull();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "counting");
  await tool.getByRole("button", { name: "Cancel" }).click();
  await idle();

  // recording with the clipboard closed: a pill says so, and stops it; what is kept is the area
  await tool.locator("[data-record]").click();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "choosing");
  await answer();
  await expect(stage.locator(".cap-screen")).toBeVisible();
  await pull();
  await tool.getByRole("button", { name: "Start now" }).click();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "recording");
  await tool.getByRole("button", { name: "Close tools pane" }).click();
  const pill = page.locator("[data-recorder-pill]");
  await expect(pill.locator("time")).toBeVisible();
  await page.waitForTimeout(1200);
  await pill.getByRole("button", { name: "Pause" }).click();
  await expect(pill.getByRole("button", { name: "Resume" })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/10_pill-with-the-clipboard-closed.png` });
  await pill.getByRole("button", { name: "Resume" }).click();
  await pill.getByRole("button", { name: "Stop" }).click();
  await expect(pill).toHaveCount(0);
  await page.locator('[data-tool-open="capture"]').click();
  await tool.getByRole("tab", { name: /Recordings/ }).click();
  await expect(tool.locator('[data-clip-kind="video"]')).toHaveCount(1);
  await tool.locator(".clip-face").click();
  const w = await tool.locator("video").evaluate(async (v: HTMLVideoElement) => (await new Promise((r) => (v.readyState ? r(0) : (v.onloadedmetadata = r))), v.videoWidth));
  expect(Math.abs(w - 640)).toBeLessThan(6);
  await tool.getByRole("button", { name: "Back to the clipboard" }).click();

  // begun again, then thrown away: one press asks, the second does it, and nothing new is kept
  await tool.getByRole("button", { name: "Recording options" }).click();
  await tool.getByRole("button", { name: "Record a part of the screen" }).click();
  await tool.locator("[data-record]").click();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "choosing");
  await answer();
  await tool.getByRole("button", { name: "Start now" }).click();
  await page.waitForTimeout(1300);
  await tool.getByRole("button", { name: "Start again" }).click();
  await tool.getByRole("button", { name: "Start again?" }).click();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "counting");
  await tool.getByRole("button", { name: "Start now" }).click();
  await expect(tool.locator("[data-live] time")).toHaveText(/0:0[01]/);
  await tool.getByRole("button", { name: "Throw it away" }).click();
  await tool.getByRole("button", { name: "Throw it away?" }).click();
  await idle();
  await expect(tool.locator('[data-clip-kind="video"]')).toHaveCount(1);
  await context.close();
});

test("the browser's own Stop sharing keeps the recording; a picker closed says nothing; no transcriber is said plainly", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada", "ada-share@normal.dev");
  await sources(page, { prefs: { countdown: 0 } });
  await page.route("**/api/meeting-voice", (r) => r.fulfill({ json: { whisper: false, kokoro: false } }));
  const tool = await open(page);
  await tool.getByRole("button", { name: "Recording options" }).click();
  await expect(tool.locator("[data-engine]")).toContainText("Whisper isn't installed here");
  await tool.getByRole("button", { name: "Recording options" }).click();
  await tool.locator("[data-record]").click();
  await expect(tool.locator("[data-live]")).toHaveAttribute("data-live", "recording");
  // the options were folded away: the recording itself says it
  await expect(tool.locator("[data-live]")).toContainText("Nothing is being written down: Whisper isn't installed here.");
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const t = (window as unknown as { held: Held }).held.tracks.find((x) => x.kind === "video")!;
    t.stop();
    t.dispatchEvent(new Event("ended"));
  });
  await expect(tool.locator('[data-talk-kind="video"]')).toBeVisible({ timeout: 15_000 });
  await expect(tool.getByText("Nothing is written down.")).toBeVisible();
  await tool.getByRole("button", { name: "Back to the clipboard" }).click();
  await page.evaluate(() => (navigator.mediaDevices.getDisplayMedia = async () => { throw new DOMException("no", "NotAllowedError"); }));
  await tool.locator("[data-record]").click();
  await expect(tool.locator("[data-record]")).toBeEnabled();
  await expect(tool.locator(".cb-notice")).toHaveCount(0);
  await context.close();
});

for (const night of [true, false]) {
  const name = night ? "night" : "day";
  test(`the surface, ${name}: three widths, nothing cut off, and the design page's states`, async ({ browser }) => {
    const { context, page } = await person(browser, "Ada", `ada-look-${name}@normal.dev`, "company", { deviceScaleFactor: 2, colorScheme: night ? "dark" : "light" });
    await sources(page, { night });
    const tool = await open(page);
    for (const w of [560, 400, 320]) {
      await page.evaluate((w) => { document.querySelector<HTMLElement>('[data-tool="capture"]')!.style.width = `${w}px`; }, w);
      await settle(page, 700);
      const spill = await tool.evaluate((el) => [...el.querySelectorAll<HTMLElement>(".cb-top *, .cb-tabs *")].filter((x) => !x.closest("svg, .sr-only, .cb-tab-name") && x.getBoundingClientRect().right > el.getBoundingClientRect().right + 0.5).map((x) => x.className));
      expect(spill).toEqual([]);
      await tool.screenshot({ path: `${SHOTS}/20_${name}-${w}.png` });
    }
    await context.close();
    // the design page, as anyone sees it: no one is signed in
    const plain = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: night ? "dark" : "light" });
    const design = await plain.newPage();
    await sources(design, { night });
    await design.goto("/?rafshim#/design/cards");
    const demo = design.locator(".capture-demo-boards");
    await demo.scrollIntoViewIfNeeded();
    await settle(design, 900);
    await demo.screenshot({ path: `${SHOTS}/21_${name}-design-states.png` });
    await design.locator("[data-capture-demo-phases]").screenshot({ path: `${SHOTS}/22_${name}-pill-states.png` });
    // the tray's window is a page of its own, without App.css: its boxes are still their borders' size
    await design.setViewportSize({ width: 440, height: 1000 });
    await design.goto("/clipboard.html");
    const tray = design.locator("[data-clipboard]");
    await expect(tray).toBeVisible();
    expect(await tray.evaluate((el) => {
      const words = el.querySelector(".cb-top")!.appendChild(document.createElement("textarea"));
      const sizing = getComputedStyle(words).boxSizing;
      words.remove();
      return sizing;
    })).toBe("border-box");
    await plain.close();
  });
}
