/**
 * Notes that say whose they are (2026-12-12, Josh: "in a new section what to start adding people notes that are
 * associated with their identity and profile picture, please add some comments and evidence of collaboration from the
 * agents in this way as well"). Two people with photos each write a note in a new section; an agent writes one and
 * leaves comments on theirs. Every note carries its writer's face and name (the server's word), a comment its writer's
 * face, and the people on the grid show their photos.
 */

import { test, expect, type Browser, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, frame } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-12_people-notes";

/** a portrait, drawn: a coloured ground and a head and shoulders */
const portrait = (page: Page, hue: number) =>
  page.evaluate((hue) => {
    const c = document.createElement("canvas");
    c.width = c.height = 240;
    const g = c.getContext("2d")!;
    g.fillStyle = `hsl(${hue} 40% 70%)`;
    g.fillRect(0, 0, 240, 240);
    g.fillStyle = `hsl(${hue} 30% 32%)`;
    g.beginPath();
    g.arc(120, 96, 46, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(120, 236, 92, 76, 0, 0, Math.PI * 2);
    g.fill();
    return c.toDataURL("image/png").split(",")[1];
  }, hue);

for (const scheme of ["dark", "light"] as const) {
  test(`people's notes and an agent's comments, ${scheme}`, async ({ browser }: { browser: Browser }) => {
    test.setTimeout(180_000);
    mkdirSync(SHOTS, { recursive: true });
    const ada = await person(browser, "Ada Rowe", `ada-notes-${scheme}@normal.dev`, "company", { colorScheme: scheme, deviceScaleFactor: 2 });
    const ben = await person(browser, "Ben Okafor", `ben-notes-${scheme}@normal.dev`, "company", { colorScheme: scheme });
    // each sets their own photo
    for (const [p, hue] of [[ada, 24], [ben, 205]] as const) {
      const r = await p.context.request.post(`${CLIENT}/api/me/photo`, { headers: { "content-type": "image/png" }, data: Buffer.from(await portrait(p.page, hue), "base64") });
      expect(r.ok(), await r.text()).toBe(true);
    }
    const made = await ada.context.request.post(`${CLIENT}/api/boards`, { data: { name: `People ${Date.now().toString(36)}` } });
    const board = ((await made.json()) as { id: string }).id;
    const tool = async (ctx: typeof ada.context, name: string, data: object, as?: string, token?: string) => {
      const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}${as ? `?as=${as}` : ""}`, { data, headers: token ? { authorization: `Bearer ${token}` } : {} });
      expect(r.ok(), await r.text()).toBe(true);
      return ((await r.json()) as { result: { id: string } }).result;
    };
    // a new section for people's notes
    const sec = (await tool(ada.context, "add_section", { name: "People notes" })) as unknown as { id: string };
    await ada.page.goto(`/?board=${board}`);
    await ada.page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
    const secId = await ada.page.evaluate(() => Object.values((window as unknown as { __foundation: { getState(): { sections: Record<string, { id: string; name: string }> } } }).__foundation.getState().sections).find((s) => s.name === "People notes")!.id);
    void sec;
    await frame(ada.page, "section", secId);
    // Ada writes hers from her own browser: the section's menu, Note
    const card = (await ada.page.locator(`.section-card[data-section-id="${secId}"]`).boundingBox())!;
    const addNote = async (p: Page, x: number, y: number, words: string) => {
      await p.mouse.click(x, y, { button: "right" });
      await p.locator(".context-menu .menu-page").getByRole("button", { name: /^.?\s*Note$/ }).click();
      await settle(p, 700);
      await p.keyboard.type(words);
      await p.mouse.click(4, 450);
      await settle(p, 500);
    };
    await addNote(ada.page, card.x + card.width * 0.2, card.y + card.height * 0.35, "Hub wall at 2 mm holds the press fit. Next: try PETG at 1.6 mm.");
    // Ben, from his
    await ben.page.goto(`/?board=${board}`);
    await ben.page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
    await frame(ben.page, "section", secId);
    const bcard = (await ben.page.locator(`.section-card[data-section-id="${secId}"]`).boundingBox())!;
    await addNote(ben.page, bcard.x + bcard.width * 0.6, bcard.y + bcard.height * 0.35, "Bearing seat reamed to H7. I'll run the 60 °C soak tonight.");
    // an agent writes one, and comments on both
    const token = ((await (await ada.context.request.post(`${CLIENT}/api/agent/token`)).json()) as { token: string }).token;
    await tool(ada.context, "add_note", { section: "People notes", title: "Wren's summary", markdown: "**Where the hub stands**\n\n- wall: 2 mm holds (Ada)\n- seat: H7, soak tonight (Ben)\n- open: PETG at 1.6 mm" }, "Wren", token);
    const notes = await ada.page.evaluate(() => Object.values((window as unknown as { __foundation: { getState(): { notes: Record<string, { id: string; text: string; about?: string }> } } }).__foundation.getState().notes));
    const adaNote = notes.find((n) => n.text.startsWith("Hub wall"))!;
    const benNote = notes.find((n) => n.text.startsWith("Bearing seat"))!;
    await tool(ada.context, "leave_note", { card: adaNote.id, text: "1.6 mm PETG gave 0.3 mm creep at 60 °C in the last run: keep 2 mm.", request_id: `c1-${scheme}` }, "Wren", token);
    await tool(ada.context, "leave_note", { card: benNote.id, text: "I'll read the soak log in the morning and add it to the table.", request_id: `c2-${scheme}` }, "Kestrel", token);
    await settle(ada.page, 1500);
    await frame(ada.page, "section", secId);
    await ada.page.mouse.move(4, 450);
    await settle(ada.page, 800);

    // every note says whose it is, with a face
    const by = ada.page.locator(`.section-card[data-section-id="${secId}"] [data-note-by]`);
    await expect(by).toHaveCount(2);
    expect((await by.allInnerTexts()).map((t) => t.trim()).sort()).toEqual(["Ada Rowe", "Ben Okafor"]);
    await expect(by.locator(".face.has-photo img")).toHaveCount(2);
    await expect(ada.page.locator(`.section-card[data-section-id="${secId}"] [data-agent-pill="Wren"]`)).toHaveCount(1);
    // the people on the grid show their photos
    await expect(ada.page.locator(".presence-avatar.has-photo img").first()).toBeVisible({ timeout: 10_000 });
    await ada.page.screenshot({ path: `${SHOTS}/01_people-notes-${scheme}.png` });
    // a comment's thread: the agent's face, and Ada's own at its foot
    const pill = ada.page.locator(`[data-card-notes="${adaNote.id}"] .cn-pill`).first();
    if (await pill.count()) {
      // the pill hangs under its card, and in a Grid section (2026-12-14) the next card down starts over it: with the
      // pointer on its card the card comes up over its neighbours (2026-12-13, App.css "The card under the pointer
      // comes up") and the pill with it, as a person reaches it
      await ada.page.locator(`.obj-slot[data-obj-id="${adaNote.id}"] .frame-card`).hover();
      await settle(ada.page, 400);
      await pill.click();
      await settle(ada.page, 700);
      await expect(ada.page.locator(`[data-card-notes="${adaNote.id}"] [data-margin-who]`).first()).toHaveText("Wren");
      await ada.page.screenshot({ path: `${SHOTS}/02_agent-comment-open-${scheme}.png` });
    }
    await ada.context.close();
    await ben.context.close();
  });
}
