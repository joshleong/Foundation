/**
 * Cards in the hand, once more (2026-12-28, Josh: the stroke round a card whose edge can be pulled, a note picked up by
 * its whole face and written in with a double-click or Enter, piles that make room and say which of how many, menus a
 * step larger with their own icons). 2x pictures, day and night: docs/evidence/2026-12-28_delight-cards/.
 */
import { expect as plain, test, type BrowserContext, type Page } from "@playwright/test";
import { CLIENT, frame, person, settle, waitLive } from "./helpers";
import type { AppState, setSectionMode } from "../src/state/store";

type Win = { __foundation: { getState(): AppState; setState(s: Partial<AppState>): void; setSectionMode: typeof setSectionMode } };
// a busy computer draws a few frames a second: what is waited for is given longer, nothing is asked for less
const expect = plain.configure({ timeout: 20_000 });
test.use({ actionTimeout: 40_000, navigationTimeout: 100_000 });
const SHOTS = "../../docs/evidence/2026-12-28_delight-cards";

/** a plain picture of one tone, drawn in the page */
const png = (p: Page, tone: string) =>
  p.evaluate((c) => {
    const el = Object.assign(document.createElement("canvas"), { width: 420, height: 280 });
    const g = el.getContext("2d")!;
    g.fillStyle = c;
    g.fillRect(0, 0, 420, 280);
    g.fillStyle = "rgb(255 255 255 / 0.25)";
    g.beginPath();
    g.arc(210, 140, 70, 0, 7);
    g.fill();
    return el.toDataURL("image/png").split(",")[1]!;
  }, tone);

for (const tag of ["day", "night"] as const) {
  test.describe(tag, () => {
    test.describe.configure({ timeout: 240_000 });
    let page: Page;
    let context: BrowserContext;
    let section = "";
    const slot = (id: string) => page.locator(`[data-obj-id="${id}"]`);
    const card = (id: string) => slot(id).locator(".frame-card");
    const words = (id: string) => slot(id).locator(".rich-text");
    const state = () => page.evaluate(() => (window as unknown as Win).__foundation.getState());
    const pick = (id: string) => page.evaluate((i) => (window as unknown as Win).__foundation.setState({ activeObjectId: i, focusLevel: "object" }), id);
    const away = async () => {
      await page.mouse.move(8, 420);
      await page.evaluate((s) => (window as unknown as Win).__foundation.setState({ activeObjectId: null, focusLevel: "section", activeSectionId: s }), section);
      await settle(page, 400);
    };
    const shot = async (name: string, ids: string[], pad = { l: 40, t: 50, r: 60, b: 70 }) => {
      const bs = await Promise.all(ids.map(async (i) => (await card(i).boundingBox())!));
      const x = Math.max(0, Math.min(...bs.map((b) => b.x)) - pad.l);
      const y = Math.max(0, Math.min(...bs.map((b) => b.y)) - pad.t);
      await page.screenshot({ path: `${SHOTS}/${name}-${tag}.png`, clip: { x, y, width: Math.max(...bs.map((b) => b.x + b.width)) + pad.r - x, height: Math.max(...bs.map((b) => b.y + b.height)) + pad.b - y } });
    };

    test.beforeAll(async ({ browser }) => {
      test.setTimeout(480_000);
      // the first load has every module to build: on a busy computer it can run out of time once, and is quick the next
      for (let tries = 1; ; tries++) {
        try {
          ({ page, context } = await person(browser, "Hand Test", "hand@normal.dev", "company", { colorScheme: tag === "night" ? "dark" : "light", deviceScaleFactor: 2 }));
          break;
        } catch (e) {
          if (tries === 4) throw e;
        }
      }
      const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Delight ${Date.now()}` } });
      await page.goto(`${CLIENT}/?board=${(await made.json()).id}`);
      await waitLive(page);
    });
    // each starts from the same three notes, whatever the one before it left
    test.beforeEach(async () => {
      section = await page.evaluate(() => {
        const g = (window as unknown as Win).__foundation;
        const id = Object.values(g.getState().sections)[0]!.id;
        g.setSectionMode(id, "free");
        const n = (nid: string, x: number, name: string, text: string, bornAt: number) => ({ id: nid, name, text, sectionId: id, x, y: 60, w: 300, h: 220, float: true, bornAt });
        g.setState({
          media: {},
          notes: {
            n1: n("n1", 40, "Rim drive", "The rim drive needs a second look before Friday.\n\n- [ ] Balance the rotor\n- [ ] Ask for a quote", 1),
            n2: n("n2", 420, "Bearings", "Ask the shop about the bearing fit.", 2),
            n3: n("n3", 800, "Quote", "The quote is in.", 3),
          },
          activeSectionId: id,
        });
        return id;
      });
      await frame(page, "section", section);
      await away();
    });
    test.afterAll(async () => context?.close());

    test("hover lifts a note over its neighbour without selecting it or changing their order", async () => {
      await page.evaluate(() => {
        const g = (window as unknown as Win).__foundation;
        const { n1, n2 } = g.getState().notes;
        g.setState({ notes: { n1: { ...n1!, z: 1 }, n2: { ...n2!, x: 236, y: 112, z: 2 } } });
      });
      await settle(page, 800);
      const front = card("n1");
      const anchor = slot("n1").locator(".frame-anchor");
      const grip = front.locator(".frame-header .grip");
      const [a, b] = [(await front.boundingBox())!, (await card("n2").boundingBox())!];
      const overlap = { x: (a.x + a.width + b.x) / 2, y: (a.y + a.height + b.y) / 2 };
      const top = () => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("[data-obj-id]")?.getAttribute("data-obj-id"), overlap);
      const before = (await state()).notes;
      const home = await anchor.boundingBox();
      const shadow = () => front.evaluate((el) => getComputedStyle(el).boxShadow);
      const atRest = await shadow();
      const capture = (name: string) => page.screenshot({
        path: `../../docs/evidence/2026-12-30_primitive-hover/${name}-${tag}.png`,
        clip: { x: a.x - 32, y: a.y - 32, width: b.x + b.width - a.x + 64, height: b.y + b.height - a.y + 72 },
      });
      expect(await top()).toBe("n2");
      await expect(grip).toHaveCSS("opacity", "0");
      await capture("rest");
      await page.mouse.move(a.x + a.width / 3, a.y + a.height / 2);
      await expect(front).toHaveCSS("translate", "0px -2px");
      await expect(grip).toHaveCSS("opacity", "1");
      await expect(grip).toHaveCSS("width", "56px");
      await expect(grip).toHaveCSS("height", "9px");
      expect(await front.locator(".frame-header").evaluate((el) => getComputedStyle(el, "::before").backgroundImage)).toContain("linear-gradient");
      expect(await top()).toBe("n1");
      expect(await shadow()).not.toBe(atRest);
      expect(await anchor.boundingBox()).toEqual(home);
      await expect(front.locator(".card-pill")).toBeHidden();
      await page.mouse.move(overlap.x, overlap.y);
      await settle(page, 600);
      expect(await top()).toBe("n1");
      await capture("hover");
      await page.mouse.move(8, 420);
      await expect(front).toHaveCSS("translate", "none");
      await expect.poll(shadow).toBe(atRest);
      expect(await top()).toBe("n2");
      expect((await state()).notes).toEqual(before);
      expect((await state()).activeObjectId).toBeNull();
      await page.emulateMedia({ reducedMotion: "reduce" });
      try {
        await grip.hover();
        await expect(grip).toHaveCSS("opacity", "1");
        await expect(front).toHaveCSS("translate", "none");
        expect(await top()).toBe("n1");
        await pick("n2");
        await expect.poll(top, { message: "selected tools stay above hover" }).toBe("n2");
      } finally {
        await page.emulateMedia({ reducedMotion: "no-preference" });
      }
    });

    test("1 · an edge under the pointer draws one line round the card and its tools, and the tools' corner pulls it", async () => {
      await pick("n1");
      const line = slot("n1").locator(".resize-outline");
      await expect(line).toHaveCSS("opacity", "0");
      const b = (await card("n1").boundingBox())!;
      await page.mouse.move(b.x + b.width, b.y + b.height * 0.4);
      await expect(line).toHaveCSS("opacity", "1");
      const d = (await line.locator("path").getAttribute("d"))!;
      expect(d.match(/M/g), "one line, not one for each").toHaveLength(1);
      // ResizeOutline draws again after the corner tools finish their entrance.
      const tools = card("n1").locator(".card-pill");
      await tools.evaluate((el) => Promise.allSettled(el.getAnimations().map((a) => a.finished)).then(() => undefined));
      const pill = (await tools.boundingBox())!;
      const drawn = (await line.locator("path").boundingBox())!;
      expect(Math.abs(drawn.x + drawn.width - (pill.x + pill.width)), "out round the tools").toBeLessThan(5);
      expect(Math.abs(drawn.y + drawn.height - (pill.y + pill.height))).toBeLessThan(5);
      expect(Math.abs(drawn.x - b.x)).toBeLessThan(5);
      await settle(page, 300);
      await shot("01_edge-line", ["n1"]);
      // the outer corner of the tools
      const was = (await state()).notes.n1!;
      const at = { x: pill.x + pill.width - 1, y: pill.y + pill.height / 2 };
      await page.mouse.move(at.x, at.y);
      expect(await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x!, y!)!).cursor, [at.x, at.y])).toBe("nwse-resize");
      await page.mouse.down();
      await page.mouse.move(at.x + 40, at.y + 30, { steps: 6 });
      await page.mouse.up();
      const now = (await state()).notes.n1!;
      expect(now.w).toBeGreaterThan(was.w + 20);
      expect(now.h).toBeGreaterThan(was.h + 15);
      // every button on it is still pressed as before
      await card("n1").locator("[data-card-more]").click();
      await expect(page.locator(".context-menu")).toBeVisible();
      await page.keyboard.press("Escape");
      await away();
      await expect(line).toHaveCSS("opacity", "0");
    });

    test("2 · a note is picked up by its words; a double-click or Enter writes in it; a tick still ticks", async () => {
      const w = (await words("n2").locator("p").first().boundingBox())!;
      const at = { x: w.x + 40, y: w.y + w.height / 2 };
      await page.mouse.move(at.x, at.y);
      const hint = slot("n2").locator(".edit-hint-press");
      await expect(hint).toHaveCSS("opacity", "1");
      await expect(hint).toHaveText("Double-click to edit");
      await settle(page, 300);
      await shot("02_note-hovered", ["n2"]);
      // one press picks it and writes nothing
      await page.mouse.click(at.x, at.y);
      expect((await state()).activeObjectId).toBe("n2");
      await expect(words("n2")).not.toHaveClass(/is-writing/);
      await expect(slot("n2").locator(".edit-hint-key")).toHaveCSS("opacity", "1");
      await settle(page, 300);
      await shot("03_note-picked", ["n2"]);
      // carried by its words
      const was = (await state()).notes.n2!;
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x + 30, at.y + 40, { steps: 8 });
      await expect(slot("n2").locator(".frame-anchor")).toHaveClass(/dragging/);
      await page.mouse.up();
      await settle(page, 500);
      const now = (await state()).notes.n2!;
      expect([now.x > was.x + 10, now.y > was.y + 15]).toEqual([true, true]);
      // Enter: the caret at the end of its words, and no new line of its own
      await page.keyboard.press("Enter");
      await expect(words("n2")).toBeFocused();
      await page.keyboard.type(" Today.");
      await expect.poll(async () => (await state()).notes.n2!.text).toBe("Ask the shop about the bearing fit. Today.");
      await page.keyboard.press("Escape");
      await expect(words("n2")).toHaveAttribute("contenteditable", "false");
      // a double-click: the caret where it was pressed
      await away();
      const p = (await words("n2").locator("p").first().boundingBox())!;
      await page.mouse.dblclick(p.x + 24, p.y + 8);
      await expect(words("n2")).toBeFocused();
      await page.keyboard.type("ZZ");
      await expect.poll(async () => (await state()).notes.n2!.text).toMatch(/^As?k? ?t?h?e?ZZ/);
      // a drag over words being written in is not the card's: it stays where it is (that it picks words out: pointer.spec 1;
      // here, with three notes on the grid, it picks out none, as before 2026-12-28)
      const lay = (await state()).notes.n2!;
      await page.mouse.move(p.x + 4, p.y + 8);
      await page.mouse.down();
      await page.mouse.move(p.x + 110, p.y + 8, { steps: 8 });
      await page.mouse.up();
      await settle(page, 300);
      const lies = (await state()).notes.n2!;
      expect([lies.x, lies.y]).toEqual([lay.x, lay.y]);
      await page.keyboard.press("Escape");
      // a box is ticked without writing
      await away();
      const li = (await words("n1").locator("li.md-todo").first().boundingBox())!;
      await page.mouse.click(li.x + 7, li.y + li.height / 2);
      await expect.poll(async () => (await state()).notes.n1!.text).toMatch(/- \[x\] Balance/);
      await expect(words("n1")).not.toHaveClass(/is-writing/);
      await away();
    });

    test("3 · a new note draws no box round its words, from its first frame", async () => {
      const seen = await page.evaluate(async (s) => {
        const out: string[] = [];
        const g = (window as unknown as { __foundation: { addNote(s: string, t?: string, o?: object): { id: string }; getState(): AppState } }).__foundation;
        const id = g.addNote(s, undefined, { x: 40, y: 330, float: true, focus: false }).id;
        const until = performance.now() + 900;
        while (performance.now() < until) {
          await new Promise((r) => requestAnimationFrame(r));
          const el = document.querySelector<HTMLElement>(`[data-rich-note="${id}"]`);
          if (!el) continue;
          for (const e of [el, el.closest<HTMLElement>(".frame-body")!, el.closest<HTMLElement>(".frame-card")!]) {
            const c = getComputedStyle(e);
            if (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0 && !/, 0\)$|\/ 0\)$/.test(c.outlineColor)) out.push(`${e.className}: ${c.outline}`);
          }
        }
        return { id, out: [...new Set(out)], writing: document.activeElement?.getAttribute("data-rich-note") };
      }, section);
      expect(seen.out).toEqual([]);
      expect(seen.writing, "its maker's caret is in it").toBe(seen.id);
      await page.evaluate((id) => {
        const g = (window as unknown as Win).__foundation;
        const { [id]: _gone, ...notes } = g.getState().notes;
        g.setState({ notes });
      }, seen.id);
      await away();
    });

    test("4 · a note held over another: it makes room and says so; piled, its index is a fraction and its top pulls off", async () => {
      const grip = async (id: string) => {
        const r = (await slot(id).locator(".frame-header .grip").boundingBox())!;
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      };
      const stack = async (a: string, b: string, picture?: string) => {
        const [f, t] = [await grip(a), (await slot(b).locator(".note-inner").boundingBox())!];
        await page.mouse.move(f.x, f.y);
        await page.mouse.down();
        await page.mouse.move(t.x + t.width * 0.62, t.y + t.height * 0.55, { steps: 14 });
        await expect(slot(b).locator(".frame-anchor")).toHaveClass(/is-stack-target/);
        await settle(page, 450);
        if (picture) await shot(picture, [a, b]);
        await page.mouse.up();
        await settle(page, 500);
      };
      await stack("n2", "n3", "04_about-to-stack");
      await stack("n1", "n2");
      await pick("n1");
      const turn = card("n1").locator("[data-pile-count]");
      await expect(turn).toHaveAttribute("aria-label", "Note 1 of 3: turn to the next");
      await turn.click();
      const top = () => page.locator("[data-pile-count]");
      await expect(top()).toHaveAttribute("aria-label", "Note 2 of 3: turn to the next");
      const id = (await state()).activeObjectId!;
      await page.mouse.move(8, 420);
      await settle(page, 400);
      await shot("05_pile", [id]);
      const tab = card(id).locator("[data-pile-take]");
      await expect(card(id).locator(".frame-header .grip")).toBeHidden();
      await expect(tab.locator("i")).toHaveCSS("width", "56px");
      await tab.hover();
      await settle(page, 400);
      await shot("06_pile-tab", [id]);
      const t = (await tab.boundingBox())!;
      const from = (await state()).notes[id]!;
      await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
      await page.mouse.down();
      await page.mouse.move(t.x - 200, t.y + 60, { steps: 12 });
      await expect(slot(id).locator(".frame-anchor")).toHaveClass(/dragging/);
      await page.mouse.move(t.x - 420, t.y + 20, { steps: 12 });
      await page.mouse.up();
      await settle(page, 600);
      const s = await state();
      expect(s.notes[id]!.under).toBeUndefined();
      expect(s.notes[id]!.x, "it lies where it was put down").toBeLessThan(from.x - 100);
      expect(Object.values(s.notes).filter((n) => n.under === id)).toHaveLength(0);
      expect(Object.values(s.notes).filter((n) => n.under)).toHaveLength(1);
      await away();
    });

    test("5 · a pile of pictures wears the same index", async () => {
      const input = page.locator('input[type="file"]').first();
      const media = async () => Object.values((await state()).media);
      for (const [i, tone] of ["#325bb4", "#2e5d43", "#995c02"].entries()) {
        await input.setInputFiles({ name: `tone-${i}.png`, mimeType: "image/png", buffer: Buffer.from(await png(page, tone), "base64") });
        await expect.poll(async () => (await media()).filter((m) => m.src.startsWith("/files/")).length, { timeout: 20_000 }).toBe(i + 1);
      }
      const id = await page.evaluate(() => {
        const g = (window as unknown as Win).__foundation;
        const [a, b, c] = Object.values(g.getState().media);
        g.setState({ media: { [a!.id]: { ...a!, x: 420, y: 340, float: true, w: 300, h: 200, stack: [b!, c!].map((m) => ({ src: m.src, name: m.name, w: 300, h: 200 })) } } as AppState["media"] });
        return a!.id;
      });
      await pick(id);
      const turn = card(id).locator("[data-media-count]");
      await expect(turn).toHaveAttribute("aria-label", /Picture \d of 3/);
      await settle(page, 900);
      await shot("07_picture-pile", [id]);
      await away();
    });

    test("6 · the menus: a step larger, every icon drawn, the format sheet in parts", async () => {
      await pick("n1");
      await card("n1").locator("[data-card-more]").click();
      const menu = page.locator(".context-menu");
      await expect(menu).toBeVisible();
      await settle(page, 400);
      expect((await menu.locator(".menu-item").first().boundingBox())!.height).toBe(38); // 34 until 2026-12-30, Josh: "just a bit larger and more spacious"
      const plain = await menu.locator(".menu-icon").evaluateAll((els) => els.filter((e) => !e.querySelector("svg") && e.textContent!.trim()).map((e) => e.textContent));
      expect(plain, "no typed character left").toEqual([]);
      const grab = async (name: string, sel = ".context-menu") => {
        const b = (await page.locator(sel).boundingBox())!;
        await page.screenshot({ path: `${SHOTS}/${name}-${tag}.png`, clip: { x: b.x - 16, y: b.y - 16, width: b.width + 32, height: b.height + 32 } });
      };
      await page.mouse.move(8, 420);
      await grab("08_card-menu");
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      const grip = (await slot("n1").locator(".frame-header .grip").boundingBox())!;
      await page.mouse.click(grip.x + 4, grip.y + 4, { button: "right" });
      await expect(menu).toBeVisible();
      await settle(page, 400);
      await grab("09_right-click-menu");
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      // the open paper under a card
      const n3 = (await card("n3").boundingBox())!;
      await page.mouse.click(n3.x + n3.width / 2, n3.y + n3.height + 90, { button: "right" });
      await expect(menu).toBeVisible();
      await settle(page, 400);
      await grab("10_section-menu");
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await away();
      // the words' style menu
      await words("n1").dblclick();
      if (!(await page.locator(".rich-bar").isVisible())) await card("n1").locator("[data-format-toggle]").click();
      await page.locator(".rich-kind-btn").click();
      await expect(page.locator(".rich-kinds")).toBeVisible();
      await settle(page, 300);
      await grab("11_style-menu", ".rich-kinds");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await away();
      // a Text and its sheet
      const t = await page.evaluate((s) => {
        const g = (window as unknown as Win).__foundation;
        g.setState({ notes: { ...g.getState().notes, t1: { id: "t1", name: "Text 1", text: "Launch plan", line: true, sectionId: s, x: 60, y: 420, w: 300, h: 60, float: true, bornAt: 9, px: 48 } } as AppState["notes"] });
        return "t1";
      }, section);
      await pick(t);
      await settle(page, 400);
      await card(t).locator(".text-format-btn").click();
      const sheet = page.locator('.text-fx-menu[aria-label="Format"]');
      await expect(sheet.locator(".format-part")).toHaveCount(6);
      await sheet.getByRole("menuitemradio", { name: "Serif" }).click();
      await sheet.getByRole("button", { name: "Colour: Blue" }).click();
      await sheet.getByRole("menuitemradio", { name: "Size: larger" }).click();
      await expect.poll(async () => (await state()).notes[t]).toMatchObject({ font: "serif", ink: "info", px: 80 });
      await settle(page, 300);
      await grab("12_format-sheet", '.text-fx-menu[aria-label="Format"]');
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      // Enter writes in it too
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press("Enter");
      await expect(card(t).locator("textarea.text-field")).toBeFocused();
      await page.keyboard.press("Escape");
    });

    test("7 · #/design shows them", async () => {
      await page.goto("/#/design");
      const demo = page.locator("[data-delight-cards-demo]");
      await expect(demo).toBeVisible({ timeout: 60_000 });
      await demo.scrollIntoViewIfNeeded();
      await settle(page, 600);
      const wide = await demo.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(wide, "nothing in it runs past its side").toBeLessThanOrEqual(1);
      const cards = demo.locator(".adapt-row").first();
      await cards.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await page.mouse.move(2, 450);
      await settle(page, 600);
      await cards.screenshot({ path: `${SHOTS}/13_design-page-${tag}.png` });
    });
  });
}
