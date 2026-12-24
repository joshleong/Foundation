/**
 * What is picked on the canvas, as Josh asked for it on 2026-12-11: "remove blue stroke selection from primitive
 * outlines. Need to lift primitives a bit when selected, provide some nuanced shadow, and potentially darken grey a
 * bit". A picked card lifts on a soft shade and nothing draws a blue line round it. A menu opened on a cell draws no
 * second ring. The table's head is one line. The corner pill keeps full screen beside More, with a note's background
 * and a photo's Neuron view in that menu. A section's menu is the size of a table's.
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, frame, noteMenuPick, selectCard } from "./helpers";

const TAG = process.env.SHOT_TAG ?? "after";
const SHOTS = `../../docs/evidence/2026-12-11_primitives-lift/${TAG}`;

type St = { sections: Record<string, { id: string; name: string }>; tables: Record<string, { id: string }>; notes: Record<string, { id: string; bare?: boolean }>; media: Record<string, { id: string; src: string }>; panels: Record<string, { id: string }> };
const st = (page: Page) => page.evaluate(() => (window as unknown as { __foundation: { getState(): unknown } }).__foundation.getState()) as Promise<St>;
const snapTo = async (page: Page, id: string) => {
  await page.evaluate((id) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id, nonce: Math.random() } }), id);
  await settle(page, 1300);
};

const menuOnPaper = async (page: Page) => {
  const sec = page.locator(".section-card[data-section-id]").first();
  const b = (await sec.boundingBox())!;
  const spot = await page.evaluate(
    ([x, y, w, h]) => {
      for (const fy of [0.85, 0.7, 0.5, 0.3, 0.92]) for (const fx of [0.8, 0.6, 0.4, 0.2, 0.9]) {
        const el = document.elementFromPoint(x + w * fx, y + h * fy);
        if (el && el.closest(".section-card") && !el.closest(".obj-slot, button, .section-head, .section-header")) return { px: x + w * fx, py: y + h * fy };
      }
      return { px: x + w * 0.8, py: y + h * 0.85 };
    },
    [b.x, b.y, b.width, b.height] as const,
  );
  await page.mouse.click(spot.px, spot.py, { button: "right" });
  await settle(page, 450);
};
const add = async (page: Page, what: RegExp) => {
  await menuOnPaper(page);
  await page.locator(".context-menu .menu-page").getByRole("button", { name: what }).click();
  await settle(page, 900);
};
/** a drawn picture, from the page itself */
const picture = (page: Page, hue: number, text: string) =>
  page.evaluate(
    ([hue, text]) => {
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 420;
      const g = c.getContext("2d")!;
      const f = g.createLinearGradient(0, 0, 640, 420);
      f.addColorStop(0, `hsl(${hue} 34% 74%)`);
      f.addColorStop(1, `hsl(${Number(hue) + 40} 30% 42%)`);
      g.fillStyle = f;
      g.fillRect(0, 0, 640, 420);
      g.fillStyle = "rgba(255,255,255,.9)";
      g.font = "600 44px sans-serif";
      g.fillText(String(text), 40, 380);
      return c.toDataURL("image/png");
    },
    [hue, text] as const,
  );

for (const scheme of ["light", "dark"] as const) {
  test(`picked, in ${scheme}`, async ({ browser }) => {
    test.setTimeout(240_000);
    mkdirSync(SHOTS, { recursive: true });
    const p = await person(browser, "Ada Test", `ada-lift-${scheme}@normal.dev`, "company", { colorScheme: scheme, deviceScaleFactor: 2 });
    const page = p.page;
    const made = await p.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Lift ${Date.now().toString(36)}` } });
    const board = ((await made.json()) as { id: string }).id;
    await page.goto(`/?board=${board}`);
    await page.waitForFunction(() => (window as unknown as { __foundationBoard: () => { status: string } }).__foundationBoard()?.status === "live");
    await frame(page, "all");
    const shot = (n: string) => page.screenshot({ path: `${SHOTS}/${n}-${scheme}.png` });
    const near = async (n: string, sel: string, pad = 46) => {
      const b = (await page.locator(sel).first().boundingBox())!;
      await page.screenshot({ path: `${SHOTS}/${n}-${scheme}.png`, clip: { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: Math.min(1440 - Math.max(0, b.x - pad), b.width + pad * 2), height: Math.min(900 - Math.max(0, b.y - pad), b.height + pad * 2) } });
    };

    await menuOnPaper(page);
    await shot("01_section-menu");
    const sectionMenu = (await page.locator(".context-menu").boundingBox())!;
    await page.keyboard.press("]");
    await page.keyboard.press("]");
    await settle(page, 400);
    await shot("01_section-menu-machines");
    await page.keyboard.press("Escape");
    await add(page, /^.?\s*Note$/);
    await add(page, /^.?\s*Table$/);
    const s = await st(page);
    const note = Object.keys(s.notes)[0];
    const table = Object.keys(s.tables)[0];

    const slot = (id: string) => page.locator(`.obj-slot[data-obj-id="${id}"]`);
    /** what a card wears: no line of any colour round it, a shade under it, and up off the paper */
    const worn = (id: string, card: string) =>
      slot(id).locator(card).first().evaluate((el) => {
        const c = getComputedStyle(el);
        return { up: c.translate, shade: c.boxShadow, ring: getComputedStyle(el, "::after").content, outline: c.outlineStyle };
      });
    const lifted = async (id: string, card: string) => {
      const w = await worn(id, card);
      expect(w.up).toBe("0px -2px");
      expect(w.shade, "a shade with no hard line in it").not.toMatch(/0px 0px 0px 1px/);
      expect(w.shade).not.toBe("none");
      expect(w.ring).toBe("none");
      expect(w.outline).toBe("none");
    };

    await snapTo(page, table);
    await slot(table).locator(".cell").nth(9).click();
    await settle(page, 600);
    await lifted(table, ".table-card");
    // one line between the bar and the letters: the bar's, and none of the letters' own
    expect(await slot(table).locator(".colhead").first().evaluate((el) => getComputedStyle(el).boxShadow)).toBe("none");
    expect(await slot(table).locator(".table-header").evaluate((el) => getComputedStyle(el).borderBottomColor)).not.toBe("rgba(0, 0, 0, 0)");
    await near("02_table-picked", `[data-obj-id="${table}"] .table-card`);
    await slot(table).locator(".cell").nth(9).click({ button: "right" });
    await settle(page, 600);
    expect(await slot(table).locator(".cell[data-menu-for]").evaluateAll((els) => els.map((el) => getComputedStyle(el).outlineStyle)), "no second ring on the cell").not.toContain("solid");
    await shot("03_cell-menu");
    const cellMenu = (await page.locator(".context-menu").boundingBox())!;
    expect(Math.abs(sectionMenu.width - cellMenu.width), "a section's menu is as wide as a cell's").toBeLessThan(34);
    expect(sectionMenu.height).toBeLessThanOrEqual(cellMenu.height);
    await page.keyboard.press("Escape");

    await snapTo(page, note);
    await slot(note).locator(".frame-card").click({ position: { x: 60, y: 60 } });
    await page.keyboard.type("A note that is picked");
    await settle(page, 700);
    await lifted(note, ".frame-card");
    await near("04_note-picked", `[data-obj-id="${note}"] .frame-card`, 60);
    const notePill = await selectCard(slot(note));
    await expect(notePill.locator("button")).toHaveCount(3);
    await expect(notePill.locator("[data-card-more] ~ .fs-open")).toBeVisible();
    await noteMenuPick(page, slot(note), /Hide the background/);
    await expect(slot(note).locator(".frame-card")).toHaveClass(/is-bare/);
    await slot(note).locator(".frame-card").click({ position: { x: 60, y: 60 } });
    await settle(page, 700);
    await expect(slot(note).locator(".rich-bar")).toBeVisible();
    const bare = await slot(note).locator(".frame-card").evaluate((el) => ({ style: getComputedStyle(el).borderTopStyle, shade: getComputedStyle(el).boxShadow, face: getComputedStyle(el).backgroundColor, head: getComputedStyle(el.querySelector(".frame-header")!).backgroundColor }));
    expect(bare).toEqual({ style: "dashed", shade: "none", face: "rgba(0, 0, 0, 0)", head: "rgba(0, 0, 0, 0)" });
    await near("05_note-see-through", `[data-obj-id="${note}"] .frame-card`, 60);
    await page.keyboard.press("Escape");

    // three pictures, two dropped on the first: a pile
    await frame(page, "all");
    const pics = async () => Object.values((await st(page)).media).filter((m) => m.src.startsWith("/files/"));
    for (const [i, [hue, name]] of ([[24, "One"], [190, "Two"], [280, "Three"]] as const).entries()) {
      const data = await picture(page, hue, name);
      await page.locator('input[type="file"]').first().setInputFiles({ name: `${name}.png`, mimeType: "image/png", buffer: Buffer.from(data.split(",")[1], "base64") });
      await expect.poll(async () => (await pics()).length, { timeout: 20_000 }).toBe(i + 1);
    }
    await frame(page, "all");
    const [first, ...rest] = await pics();
    await selectCard(slot(rest[0].id));
    await slot(first.id).locator(".frame-card").hover();
    await expect(slot(first.id).locator(".card-pill"), "hover leaves tools on the selection").toBeHidden();
    const pill = await selectCard(slot(first.id));
    await expect(pill.locator(".fs-open")).toBeVisible();
    await expect(pill.locator(".neuron-btn")).toBeHidden();
    for (const r of rest) {
      const from = (await slot(r.id).locator(".frame-body").boundingBox())!;
      const to = (await slot(first.id).locator(".frame-body").boundingBox())!;
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 + 12, { steps: 4 });
      await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 14 });
      await page.mouse.up();
      await settle(page, 700);
    }
    await expect.poll(async () => (await pics()).length).toBe(1);
    await snapTo(page, first.id);
    await selectCard(slot(first.id));
    await pill.locator(".media-more").click();
    await settle(page, 500);
    await expect(page.locator(".context-menu").getByRole("button", { name: /Neuron view/ })).toBeVisible();
    await shot("06_pile-more");
    await page.keyboard.press("Escape");
    await pill.locator(".fs-open").click();
    await settle(page, 900);
    await expect(page.locator(".image-view-thumb")).toHaveCount(3);
    await page.keyboard.press("ArrowRight");
    await settle(page, 500);
    await expect(page.locator("[data-image-count]")).toContainText("of 3 in this pile");
    await shot("07_pile-gallery");
    await page.keyboard.press("Escape");
    await settle(page, 700);

    // presenting: the section, then each card in it; into the pile and out again
    await page.mouse.click(8, 450);
    await page.keyboard.press("p");
    await settle(page, 1300);
    const stop = () => page.locator("[data-present-stop]").last().getAttribute("data-present-stop");
    await shot("08_present-section");
    const cards = [note, table, first.id];
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("ArrowRight");
      await settle(page, 1300);
      const on = (await stop())!;
      seen.push(on);
      await shot(`09_present-card-${i + 1}`);
      if (on !== first.id) continue;
      await page.keyboard.press("Enter");
      await settle(page, 700);
      await expect(page.locator(".image-view")).toBeVisible();
      const at = Number(/^\s*(\d)/.exec((await page.locator("[data-image-count]").textContent())!)![1]);
      for (let k = at; k <= 3; k++) {
        await page.keyboard.press("ArrowRight");
        await settle(page, 600);
      }
      await expect(page.locator(".image-view"), "past its last picture, back on the slide").toHaveCount(0);
      expect(await stop()).toBe(first.id);
    }
    expect([...seen].sort()).toEqual([...cards].sort());
    await page.keyboard.press("ArrowLeft");
    await settle(page, 400);
    expect(await stop()).toBe(seen[1]);
    await page.keyboard.press("Escape");
    await expect(page.locator("body.is-presenting")).toHaveCount(0);
    await p.context.close();
  });
}
