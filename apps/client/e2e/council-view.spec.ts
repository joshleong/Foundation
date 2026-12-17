/** The grid council and Voice control send the same board-backed selection to Foundation's scripted runtime. */
import { expect, test } from "@playwright/test";
import type { AgentGridView } from "@foundation/protocol";
import { CLIENT, frame, person, settle, waitLive } from "./helpers";

for (const colorScheme of ["light", "dark"] as const) {
  const voice = colorScheme === "dark";
  test((voice ? "Voice control" : "The council") + " reads and frames the selected card without a name in the request", async ({ browser }) => {
    const { page, context } = await person(browser, "Ada", "admin@normal.dev", "company", { colorScheme });
    try {
      const made = await context.request.post(CLIENT + "/api/boards", { data: { name: "Assembly review" } });
      expect(made.ok()).toBe(true);
      const { id: board } = await made.json();
      const tool = async (name: string, data: object) => {
        const res = await context.request.post(CLIENT + "/api/boards/" + board + "/tools/" + name, { data });
        expect(res.ok()).toBe(true);
        return (await res.json()).result.id as string;
      };
      const section = "Fit check";
      const note = await tool("add_note", { section, title: "Clearance", markdown: "## Clearance\n\nAllow 12 mm of clearance between the latch and the outer panel." });
      const table = await tool("add_table", { section, name: "Parts", columns: ["Part", "Count"], rows: [["Latch", 2], ["Panel", 1]] });
      await page.goto("/?board=" + board + "&rafshim");
      await waitLive(page);
      const area = page.locator(".section-card").filter({ has: page.locator(`[data-obj-id="${note}"]`) });
      const sectionId = await area.getAttribute("data-section-id");
      await frame(page, "section", sectionId!);
      const selected = voice ? note : table;
      const slot = page.locator(`.obj-slot[data-obj-id="${selected}"]`);
      if (voice) await slot.locator(".note-card").click({ position: { x: 30, y: 42 } });
      else await slot.locator(".cell").filter({ hasText: "Latch" }).click();
      await expect(page.locator(".grid-viewport")).toHaveClass(/ctx-object/);
      const words = "Read this card and show me where it is.";
      const response = page.waitForResponse(r => r.url().endsWith("/api/agent") && r.request().method() === "POST");
      if (voice) {
        await page.locator(".hud-talk").click({ button: "right" });
        const box = page.locator("[data-voice-desk]");
        await box.getByLabel("Voice request").fill(words);
        await box.getByRole("button", { name: "Preview", exact: true }).click();
        await box.getByRole("button", { name: "Ask the council" }).click();
      } else {
        await page.locator("[data-council-open]").click();
        const council = page.locator(".council-place.is-board");
        await council.locator("[data-council-all]").click();
        const text = council.locator(".council-say-text");
        await text.fill(words);
        await text.press("Enter");
      }
      const result = await response;
      expect(result.ok()).toBe(true);
      const body = result.request().postDataJSON();
      expect(body).toMatchObject({ board, prompt: words, section: sectionId, picked: [selected] });
      expect(body.image).toBeUndefined();
      expect(JSON.stringify(body)).not.toMatch(/Clearance|Parts|Fit check|12 mm/);
      const view = body.view as AgentGridView;
      if (voice) expect(view.cells).toBeUndefined();
      else expect(view.cells).toEqual({ table, c0: 0, r0: 1, c1: 0, r1: 1 });
      expect(view.zoom).toBeGreaterThan(0);
      expect(view.visible.map(t => t.id)).toEqual(expect.arrayContaining([sectionId, note, table]));
      const stream = await result.text();
      expect(stream).toContain('"name":"read_card","input":{"id":"' + selected + '"');
      expect(stream).toContain('"name":"bring_view","input":{"target":"' + selected + '"');
      expect(stream).toContain('"name":"point_at","input":{"target":"' + selected + '"');
      expect(stream).toContain('"type":"done","runtime":"script"');
      const guide = page.locator(".crew-guide");
      await expect(guide).toContainText(voice ? "Clearance" : "Parts");
      if ((await guide.getAttribute("data-mode")) === "asked") await guide.getByRole("button", { name: "Go", exact: true }).click();
      await expect(guide).toHaveAttribute("data-mode", "brought");
      await settle(page, 900);
      await page.screenshot({ path: "../../docs/evidence/2026-12-17_council-sight/grid-" + (voice ? "voice-night" : "council-day") + ".png" });
    } finally {
      await context.close();
    }
  });
}
