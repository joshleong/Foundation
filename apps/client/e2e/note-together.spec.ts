/**
 * Two people writing in one note at once (2026-12-21, found by using the board: the second person's spaces went as the
 * first typed, and their caret jumped to the end). In Chromium and in WebKit, the Mac app's engine:
 *
 *  1. a space typed at the end of a line, and a new line with nothing on it, are still there when the other's words land
 *  2. an empty bullet too
 *  3. both typing at once, each phrase comes out whole, on both screens
 */
import { test, expect, chromium, webkit, type Page } from "@playwright/test";
import { CLIENT, person, settle, waitLive } from "./helpers";

type Store = { getState(): { notes: Record<string, { text: string }> } };
const text = (p: Page, id: string) => p.evaluate((i) => (window as unknown as { __foundation: Store }).__foundation.getState().notes[i]?.text, id);

for (const [name, engine] of [["Chromium", chromium], ["WebKit", webkit]] as const) {
  test(`two people write in one note, and neither loses a space or a line (${name})`, async () => {
    const browser = await engine.launch();
    try {
      const ada = await person(browser, "Ada Test", "ada@normal.dev");
      const kai = await person(browser, "Kai Test", "kai@normal.dev");
      const made = await ada.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Together ${name} ${Date.now().toString(36)}` } });
      const grid = ((await made.json()) as { id: string }).id;
      const note = async (markdown: string) => {
        const r = await ada.context.request.post(`${CLIENT}/api/boards/${grid}/tools/add_note`, { data: { title: "Shared", markdown } });
        return ((await r.json()) as { result: { id: string } }).result.id;
      };
      const plain = await note("Kai's line\n\nAda's line");
      const list = await note("Kai's line\n\n- first");
      const pages = [ada.page, kai.page];
      await Promise.all(pages.map(async (p) => (await p.goto(`${CLIENT}/?board=${grid}`), await waitLive(p), await settle(p, 800))));
      /** a person writes on from the end of one of the note's lines */
      const write = async (p: Page, id: string, line: string) => {
        const words = p.locator(`.obj-slot[data-obj-id="${id}"] .rich-text`);
        await words.evaluate((el: HTMLElement, l) => {
          el.focus();
          const at = [...el.querySelectorAll("p, li")].find((x) => x.textContent === l)!;
          getSelection()!.selectAllChildren(at);
          getSelection()!.collapseToEnd();
        }, line);
      };
      const same = async (id: string, md: string) => {
        for (const p of pages) await expect.poll(() => text(p, id)).toBe(md);
      };

      await write(ada.page, plain, "Ada's line");
      await write(kai.page, plain, "Kai's line");
      await ada.page.keyboard.type(" and ");
      await kai.page.keyboard.type(" one");
      await same(plain, "Kai's line one\n\nAda's line and");
      await ada.page.keyboard.type("more");
      await same(plain, "Kai's line one\n\nAda's line and more");
      await ada.page.keyboard.press("Enter");
      await kai.page.keyboard.type(" two");
      await same(plain, "Kai's line one two\n\nAda's line and more");
      await ada.page.keyboard.type("Below");
      await same(plain, "Kai's line one two\n\nAda's line and more\n\nBelow");
      await ada.page.keyboard.press("Enter");
      await Promise.all([
        ada.page.keyboard.type("a phrase of several short words", { delay: 40 }),
        kai.page.keyboard.type(" and so he goes on and on", { delay: 47 }),
      ]);
      await same(plain, "Kai's line one two and so he goes on and on\n\nAda's line and more\n\nBelow\n\na phrase of several short words");

      await write(ada.page, list, "first");
      await write(kai.page, list, "Kai's line");
      await ada.page.keyboard.press("Enter");
      await kai.page.keyboard.type(" one");
      await expect.poll(() => text(ada.page, list)).toContain("Kai's line one");
      await ada.page.keyboard.type("second");
      await same(list, "Kai's line one\n\n- first\n- second");
    } finally {
      await browser.close();
    }
  });
}
