/**
 * What an agent's cursor shows (2026-12-27): seen by a second person who isn't in the huddle.
 * - An agent seated in an open huddle has a cursor at the huddle, listening.
 * - Asked for something, the same cursor goes to work and comes back; let go with the huddle, it leaves.
 * - Scanning a section carries the light about inside it; with less motion asked for, it stands still and lit.
 * - The council shows the same look beside the agent's name.
 */
import { test, expect, type Page } from "@playwright/test";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-27_agent-looks";
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

const newGrid = async (page: Page, name: string) => (await (await page.context().request.post(`${CLIENT}/api/boards`, { data: { name } })).json()).id as string;
const cursor = (p: Page, name: string) => p.locator(`.crew-cursor[data-crew-name="${name}"]`);

test("a seated agent's cursor listens at the huddle, goes to work, comes back, and leaves with the huddle", async ({ browser }) => {
  test.setTimeout(120_000);
  const ada = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: "light" });
  const kai = await person(browser, "Kai Test", "kai@normal.dev", "company", { colorScheme: "light", deviceScaleFactor: 2 });
  try {
    const id = await newGrid(ada.page, `Seats ${Date.now()}`);
    const base = `${CLIENT}/api/boards/${id}`;
    const { result } = await (await ada.context.request.post(`${base}/tools/schedule_meeting`, { data: { name: "Review", starts_at: new Date(Date.now() + 3_600_000).toISOString(), request_id: `seats-${Date.now()}` } })).json();
    expect((await ada.context.request.post(`${base}/agents`, { data: { place: result.section, agent: "claude", alias: "Wren" } })).ok()).toBeTruthy();
    await ada.page.goto(`${CLIENT}/${new URL(result.link).search}&rafshim`);
    await kai.page.goto(`${CLIENT}/?board=${id}&rafshim#/board`);
    await waitLive(ada.page);
    await waitLive(kai.page);
    await expect(cursor(kai.page, "Wren")).toHaveCount(0);

    const card = ada.page.locator(`[data-obj-id="${result.id}"]`);
    await card.getByLabel("Transcription").selectOption("off");
    await card.locator(".meeting-lobby").getByRole("button", { name: "Start muted to invite Wren" }).click();
    await expect(card.locator('[data-huddle-agent="Wren"]')).toContainText("Grid");
    const wren = cursor(kai.page, "Wren");
    await expect(wren).toHaveAttribute("data-crew-look", "listening");
    await expect(wren).toHaveAttribute("data-target", result.id);
    // under the card, never over a face in it
    await expect.poll(async () => (await wren.boundingBox())!.y - (await kai.page.locator(`[data-obj-id="${result.id}"] .frame-card`).first().boundingBox().then((b) => b!.y + b!.height))).toBeGreaterThan(0);
    await kai.page.evaluate(() => {
      const w = window as unknown as { __looks: string[]; __node: Element };
      w.__node = document.querySelector('.crew-cursor[data-crew-name="Wren"]')!;
      w.__looks = [];
      new MutationObserver(() => w.__looks.push(w.__node.getAttribute("data-crew-look")!)).observe(w.__node, { attributes: true, attributeFilter: ["data-crew-look"] });
    });
    await settle(kai.page, 900);
    await kai.page.screenshot({ path: `${SHOTS}/seat-listening-day.png` });

    const message = ada.page.locator(`[data-obj-id="${result.transcript}"]`).getByLabel("Transcript note");
    await message.fill('Wren, make a section called "Parts" with a table of parts.');
    await message.press("Enter");
    await expect.poll(() => kai.page.evaluate(() => (window as unknown as { __looks: string[] }).__looks), { timeout: 40_000 }).toContain("writing");
    await expect(wren).toHaveAttribute("data-target", result.id, { timeout: 40_000 });
    await expect(wren).toHaveAttribute("data-crew-look", "listening", { timeout: 40_000 });
    expect(await kai.page.evaluate(() => (window as unknown as { __node: Element }).__node.isConnected), "one cursor, all the way through").toBe(true);
    await expect(wren).toHaveCount(1);

    await card.locator(".huddle-leave").dispatchEvent("click"); // her view may have moved with the work
    await expect(wren).toHaveCount(0);
  } finally {
    await ada.context.close();
    await kai.context.close();
  }
});

for (const night of [false, true]) {
  test(`a scan carries its light about its section, thinking stands still, ${night ? "night" : "day"}`, async ({ browser }) => {
    test.setTimeout(180_000); // two people and 2x pictures, drawn in software
    const colorScheme = night ? "dark" as const : "light" as const;
    const tag = night ? "night" : "day";
    const ada = await person(browser, "Ada Test", "ada@normal.dev");
    const kai = await person(browser, "Kai Test", "kai@normal.dev", "company", { colorScheme, deviceScaleFactor: 2 });
    try {
      const id = await newGrid(ada.page, `Looks ${tag} ${Date.now()}`);
      const tool = async (name: string, data: object) => (await (await ada.context.request.post(`${CLIENT}/api/boards/${id}/tools/${name}`, { data: { ...data, request_id: `${name}-${Date.now()}-${Math.random()}` } })).json()).result;
      const note = await tool("add_note", { section: "Section 1", title: "Rim drive", markdown: "The rotor is 24 magnets on a 180 mm ring.\n\nThe stator has 18 slots." });
      await tool("add_table", { section: "Section 1", name: "Parts", columns: ["Part", "Qty"], rows: [["Vane", 12], ["Hub", 2]] });
      for (const p of [ada.page, kai.page]) {
        await p.goto(`${CLIENT}/?board=${id}&rafshim#/board`);
        await waitLive(p);
      }
      const section = { id: await kai.page.evaluate((n) => (window as unknown as { __foundation: { getState(): { notes: Record<string, { sectionId: string }> } } }).__foundation.getState().notes[n].sectionId, note.id) };
      // the presence an agent at work has, from a stand-in: no run, no model
      const show = (look: string, target: object, doing: string) => ada.page.evaluate(([l, t, d]) => {
        const b = (window as unknown as { __foundationBoard(): { awareness: { setLocalState(s: object): void } } }).__foundationBoard();
        b.awareness.setLocalState({ user: { name: "Kestrel", color: "#6b5bd6", agent: true }, crew: { id: "crew_demo", hue: 2, asker: "u_none", askerName: "Ada", task: "", via: "claude", doing: d, act: "read", look: l, target: t, guide: null, status: "working", at: 1 } });
      }, [look, target, doing] as const);
      const at = () => cursor(kai.page, "Kestrel").evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y }; });
      const spread = async (ms: number) => {
        const seen: Array<{ x: number; y: number }> = [];
        for (const end = Date.now() + ms; Date.now() < end; await kai.page.waitForTimeout(100)) seen.push(await at());
        const over = (k: "x" | "y") => Math.max(...seen.map((p) => p[k])) - Math.min(...seen.map((p) => p[k]));
        return { seen, wide: over("x"), tall: over("y") };
      };
      const sec = { id: section.id, kind: "section" };
      await show("scanning", sec, "looking over “Parts”");
      await expect(cursor(kai.page, "Kestrel")).toHaveAttribute("data-crew-look", "scanning");
      const box = (await kai.page.locator(`.section-card[data-section-id="${section.id}"]`).boundingBox())!;
      const trip = await spread(3000);
      expect(trip.wide).toBeGreaterThan(box.width * 0.3);
      for (const p of trip.seen.slice(8)) expect(p.x > box.x && p.x < box.x + box.width && p.y > box.y && p.y < box.y + box.height).toBe(true);
      await kai.page.screenshot({ path: `${SHOTS}/scan-${tag}.png` });

      await show("reading", { id: note.id, kind: "object" }, "reading “Rim drive”");
      await settle(kai.page, 1500);
      await kai.page.screenshot({ path: `${SHOTS}/read-${tag}.png` });
      await show("thinking", { id: note.id, kind: "object" }, "thinking");
      await expect(cursor(kai.page, "Kestrel")).toHaveAttribute("data-crew-look", "thinking");
      await settle(kai.page, 1200);
      expect((await spread(1000)).wide).toBeLessThan(2);
      await kai.page.screenshot({ path: `${SHOTS}/think-${tag}.png` });

      await kai.page.emulateMedia({ reducedMotion: "reduce" });
      await show("scanning", sec, "looking over “Parts”");
      await settle(kai.page, 1200);
      expect((await spread(1000)).wide, "still").toBeLessThan(2);
      expect(await cursor(kai.page, "Kestrel").locator(".look-light").evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
      await kai.page.emulateMedia({ reducedMotion: "no-preference" });

      await kai.page.goto(`${CLIENT}/#/design`);
      const looks = kai.page.locator("[data-design-looks]");
      await looks.waitFor({ state: "attached", timeout: 40_000 });
      await looks.scrollIntoViewIfNeeded();
      await settle(kai.page, 700);
      await looks.screenshot({ path: `${SHOTS}/shapes-${tag}.png` });
      const seat = kai.page.locator('.council-bar:has([data-council-look="reading"])').first();
      await seat.scrollIntoViewIfNeeded();
      await expect(seat.locator(".look-torch")).toHaveCSS("opacity", "1");
      await seat.screenshot({ path: `${SHOTS}/council-${tag}.png` });
    } finally {
      await ada.context.close();
      await kai.context.close();
    }
  });
}
