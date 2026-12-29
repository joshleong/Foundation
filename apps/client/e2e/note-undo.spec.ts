/**
 * Undo and the words of a note (2026-12-21, found by using the board: ⌘Z in one note emptied another, and undoing and
 * redoing a note's words wrote them three times over). In Chromium and in WebKit, the Mac app's engine:
 *
 *  1. ⌘Z in a note takes back that note's words and no other's, and stops when there are none left to take
 *  2. from the grid, ⌘Z takes a note's words back a phrase at a time, then the note; ⇧⌘Z puts all of it back
 *  3. in and out of a note, however undo and redo are mixed, no word is ever there twice
 *  4. a teammate's words that land in the note while you write in it stay when you step back
 *  5. ⌘Z in a field that has nothing to undo leaves the notes alone (the browser's own history is the whole page's)
 *  6. lines typed without a pause come back a line at a time in the note too
 */
import { test, expect, chromium, webkit, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { CLIENT, person, settle, waitLive } from "./helpers";

const MOD = process.platform === "darwin" ? "Meta" : "Control";
type Store = { getState(): { notes: Record<string, { name: string; text: string }> }; setState(p: object): void };

for (const [name, engine] of [["chromium", chromium], ["webkit", webkit]] as const) {
  test.describe(name, () => {
    let browser: Browser;
    let ctx: BrowserContext;
    let page: Page;

    const texts = () => page.evaluate(() => Object.fromEntries(Object.values((window as unknown as { __foundation: Store }).__foundation.getState().notes).map((n) => [n.name, n.text])));
    const words = (note: string) => page.locator(`.rich-text[aria-label="${note}"]`);
    const undo = async (n = 1) => {
      for (let i = 0; i < n; i++) await page.keyboard.press(`${MOD}+z`), await page.waitForTimeout(60);
    };
    const redo = async (n = 1) => {
      for (let i = 0; i < n; i++) await page.keyboard.press(`${MOD}+Shift+z`), await page.waitForTimeout(60);
    };
    /** a new note from the bar, with these phrases typed in it, a breath between each */
    const write = async (...phrases: string[]) => {
      await page.locator("[data-tool-id=note]").first().click();
      await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains("rich-text"))).toBe(true);
      await type(...phrases);
    };
    const type = async (...phrases: string[]) => {
      for (const p of phrases) await page.waitForTimeout(950), await page.keyboard.type(p, { delay: 25 });
      await page.waitForTimeout(100);
    };
    const leave = async () => {
      await page.keyboard.press("Escape");
      await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true);
    };

    test.beforeAll(async () => {
      browser = await engine.launch();
    });
    test.beforeEach(async () => {
      const p = await person(browser, "Ada Test", "ada@normal.dev");
      ctx = p.context;
      page = p.page;
      const made = await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Words ${name} ${Date.now().toString(36)}` } });
      await page.goto(`${CLIENT}/?board=${((await made.json()) as { id: string }).id}`);
      await waitLive(page);
      await settle(page, 800);
    });
    test.afterEach(() => ctx.close());
    test.afterAll(() => browser.close());

    test("1 · undo in a note stays in that note", async () => {
      await write("Budget is 4000 dollars");
      await leave();
      await write("Call the supplier", " on Friday");
      await undo();
      expect(await texts()).toEqual({ "Note 1": "Budget is 4000 dollars", "Note 2": "Call the supplier" });
      await undo(5);
      expect(await texts()).toEqual({ "Note 1": "Budget is 4000 dollars", "Note 2": "" });
      await expect(words("Note 2"), "still writing where it was").toBeFocused();
      await redo(5);
      expect(await texts()).toEqual({ "Note 1": "Budget is 4000 dollars", "Note 2": "Call the supplier on Friday" });
      await expect(words("Note 2")).toHaveText("Call the supplier on Friday");
      // and writing goes on from the caret
      await page.keyboard.type("!");
      expect((await texts())["Note 2"]).toBe("Call the supplier on Friday!");
    });

    test("6 · lines typed without a pause come back a line at a time", async () => {
      await write("");
      await page.keyboard.type("Rotor balance", { delay: 25 });
      await page.keyboard.press("Enter");
      await page.keyboard.type("Ask Grace", { delay: 25 });
      await page.waitForTimeout(100);
      const all = (await texts())["Note 1"];
      expect(all).toMatch(/^Rotor balance\n+Ask Grace$/);
      await undo();
      expect((await texts())["Note 1"].trimEnd()).toBe("Rotor balance");
      await undo();
      expect((await texts())["Note 1"]).toBe("");
      await redo(2);
      expect((await texts())["Note 1"]).toBe(all);
    });

    test("2 · from the grid, a phrase at a time, then the note", async () => {
      await write("The left wheel", " slipped twice");
      await leave();
      const back: string[] = [];
      for (let i = 0; i < 3; i++) await undo(), back.push((await texts())["Note 1"] ?? "no note");
      expect(back).toEqual(["The left wheel", "", "no note"]);
      const again: string[] = [];
      for (let i = 0; i < 3; i++) await redo(), again.push((await texts())["Note 1"] ?? "no note");
      expect(again).toEqual(["", "The left wheel", "The left wheel slipped twice"]);
      await expect(words("Note 1")).toHaveText("The left wheel slipped twice");
    });

    test("3 · in and out of the note, no word is ever there twice", async () => {
      await write("alpha", " bravo", " charlie");
      const once = async (when: string) => {
        const t = (await texts())["Note 1"] ?? "";
        for (const w of ["alpha", "bravo", "charlie"]) expect(t.split(w).length - 1, `${w} ${when}: ${t}`).toBeLessThanOrEqual(1);
        return t;
      };
      await undo(2);
      expect(await once("undone in the note")).toBe("alpha");
      await redo(2);
      expect(await once("redone in the note")).toBe("alpha bravo charlie");
      await leave();
      await undo(2);
      expect(await once("undone from the grid")).toBe("alpha");
      await redo(2);
      expect(await once("redone from the grid")).toBe("alpha bravo charlie");
      await words("Note 1").dblclick(); // a double-click writes in a note (2026-12-28)
      await undo(1);
      await once("undone in the note again");
      await redo(1);
      expect(await once("redone in the note again")).toBe("alpha bravo charlie");
      await leave();
      for (const n of [1, 3, 2]) {
        await undo(n), await once(`undone ${n} from the grid`);
        await redo(n), expect(await once(`redone ${n} from the grid`)).toBe("alpha bravo charlie");
      }
    });

    test("4 · a teammate's words stay, and the note's step still works after theirs land", async () => {
      await write("mine first", " mine second");
      const id = await page.evaluate(() => Object.keys((window as unknown as { __foundation: Store }).__foundation.getState().notes)[0]);
      const board = new URL(page.url()).searchParams.get("board")!;
      const said = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/update_card`, { data: { id, markdown: "theirs\n\nmine first mine second" } });
      expect(said.ok(), await said.text()).toBe(true);
      await expect(words("Note 1")).toContainText("theirs");
      await undo();
      expect((await texts())["Note 1"]).toBe("theirs\n\nmine first");
      await undo(4);
      expect((await texts())["Note 1"].trim()).toBe("theirs");
    });

    test("5 · undo in another field leaves the notes alone", async () => {
      await write("Budget is 4000 dollars");
      await leave();
      await page.keyboard.press(`${MOD}+k`);
      await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("INPUT");
      await page.keyboard.type("bud", { delay: 25 });
      await undo(6);
      expect(await texts()).toEqual({ "Note 1": "Budget is 4000 dollars" });
      expect(await page.evaluate(() => document.activeElement?.tagName), "still in the field").toBe("INPUT");
      await expect(words("Note 1"), "and the note shows what it keeps").toHaveText("Budget is 4000 dollars");
    });
  });
}
