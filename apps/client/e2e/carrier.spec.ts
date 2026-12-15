/**
 * The carrier everywhere (2026-12-08, Josh: "the stroke on the white card can be even more subtle … use the dark
 * grey background to also be the resize visualization … apply this design paradigm to all of the cards and
 * primitives in the Grid, and have a more faded out version when we hide the interface … Tables can use this,
 * sections can use this … section lines a little more subtle and clean"), and a blank section's neuron view
 * ("it should show the blank templates, and allow you to select a neuron or primitive … or have the agent help you
 * build one"):
 *
 *  1. a card's and a section's face wear one faint line, a table a firmer one with rounder corners; a table's bar comes out as the carrier with
 *     its 4 px rim under the pointer; a section's rim is out on its own paper and steps back for a card in it;
 *     presenting, the carrier is the fainter one
 *  2. a blank section's neuron view offers what it could take and give, and a start card; a template makes the
 *     primitive in that section
 *
 *   npm run e2e -w @foundation/client -- carrier
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, openSectionTools } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-08_carrier-everywhere";
type Obj = { id: string; name: string; sectionId: string };
type Store = { getState(): { tables: Record<string, Obj>; notes: Record<string, Obj>; sections: Record<string, { id: string; name: string }> }; setState(p: object): void };
const state = (p: Page) => p.evaluate(() => (window as unknown as { __foundation: Store }).__foundation.getState());
const snap = (p: Page, kind: string, id: string) => p.evaluate(([k, i]) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: k, id: i, nonce: Math.random() } }), [kind, id]);
const tone = (p: Page, v: string) =>
  p.evaluate((v) => {
    const probe = document.createElement("i");
    probe.style.color = v;
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, v);

for (const scheme of ["light", "dark"] as const) {
  const when = scheme === "light" ? "day" : "night";
  test(`the carrier on cards, tables and sections, and a blank section's neuron view (${when})`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const { page: ada, context } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme });
    const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Carrier ${Date.now().toString(36)}` } });
    const board = ((await made.json()) as { id: string }).id;
    const tool = (name: string, data: object) => context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
    await tool("add_section", { name: "Stock" });
    await tool("add_table", { section: "Stock", name: "On hand", columns: ["Part", "Count"], rows: [["Rim", "4"], ["Hub", "2"]] });
    await tool("add_note", { section: "Stock", title: "Rim drive", markdown: "A note." });
    await tool("add_section", { name: "Blank" });
    await ada.goto(`/?board=${board}`);
    await expect.poll(async () => Object.keys((await state(ada)).tables).length, { timeout: 30_000 }).toBe(1);
    const st = await state(ada);
    const table = Object.values(st.tables)[0];
    const stock = Object.values(st.sections).find((s) => s.name === "Stock")!;
    const blank = Object.values(st.sections).find((s) => s.name === "Blank")!;
    const [face, carrier, faint] = [await tone(ada, "var(--face-line)"), await tone(ada, "var(--carrier)"), await tone(ada, "var(--color-carrier-faint)")];

    // ---- 1 · one faint line on every face; the carrier under the pointer ----
    await ada.mouse.move(4, 450);
    await snap(ada, "section", stock.id);
    await settle(ada, 1500);
    const sec = ada.locator(`.section-card[data-section-id="${stock.id}"]`);
    const tcard = ada.locator(".table-anchor .table-card").first();
    const ncard = ada.locator(".frame-anchor .frame-card.note-card").first();
    await expect(ncard).toHaveCSS("border-top-color", face);
    // a table is all lines: its own edge is firmer than its cells and its corners rounder (DESIGN, A table's edge,
    // 2026-12-12, Josh: "The table needs a clearer stroke around the table itself")
    await expect(tcard).toHaveCSS("border-top-color", await tone(ada, "color-mix(in srgb, var(--color-frost) 24%, var(--paper-raised))"));
    await expect(tcard).toHaveCSS("border-top-left-radius", "8px");
    await expect(ncard).toHaveCSS("border-top-left-radius", "5px");
    const rim = () => sec.evaluate((el) => getComputedStyle(el).getPropertyValue("--sec-rim").trim());
    const bar = () => tcard.locator(".table-header").evaluate((el) => getComputedStyle(el, "::before").clipPath);
    const ring = () => tcard.evaluate((el) => getComputedStyle(el).getPropertyValue("--ring-x").trim());
    // a table's bar is its carrier at rest too, never clipped away (DESIGN, the table's bar, 2026-12-09, Josh: "the
    // grey background bar with the name of the table and the icons on it"); its rim is what waits for the pointer
    const barTone = () => tcard.locator(".table-header").evaluate((el) => getComputedStyle(el, "::before").backgroundColor);
    expect(await bar()).toBe("none");
    expect(await barTone()).toBe(carrier);
    expect(await ring(), "no rim at rest").toBe("");
    await ada.screenshot({ path: `${SHOTS}/e2e_01_section-rest-${when}.png` });

    // the pointer on the section's own paper puts nothing out: its rim comes with its head, from its menu alone
    // (DESIGN, A section's tools behind its menu, 2026-12-09)
    const sb = (await sec.boundingBox())!;
    await ada.mouse.move(Math.min(sb.x + sb.width, 1440) - 200, Math.min(sb.y + sb.height - 60, 700), { steps: 3 });
    await settle(ada, 400);
    expect(await rim(), "no rim under the pointer").toBe("");
    await openSectionTools(ada, sec);
    expect(await rim(), "head, rim and foot are one carrier").toBe("4px");
    await ada.screenshot({ path: `${SHOTS}/e2e_02_section-carrier-${when}.png` });
    await sec.locator("[data-sec-menu]").click();
    await expect(sec).toHaveAttribute("data-chrome", "rest");
    expect(await rim()).toBe("");

    // the table in it: its rim comes out round its bar, in the carrier's tone
    await tcard.hover();
    await settle(ada, 500);
    expect(await bar()).toBe("none");
    // a table's grey is 7 px out, a card's is 4 (DESIGN, A table's edge, 2026-12-12)
    expect(await ring()).toBe("7px");
    expect(await barTone()).toBe(carrier);
    await ada.screenshot({ path: `${SHOTS}/e2e_03_table-carrier-${when}.png` });

    // with the interface hidden the carrier is the fainter one
    expect(faint).not.toBe(carrier);
    await ada.evaluate(() => document.body.classList.add("is-presenting"));
    expect(await barTone()).toBe(faint);
    await ada.evaluate(() => document.body.classList.remove("is-presenting"));

    // ---- 2 · a blank section's neuron view: what it could take and give, and a start ----
    await ada.mouse.move(4, 450);
    await snap(ada, "section", blank.id);
    await settle(ada, 1500);
    await ada.locator(`.section-card[data-section-id="${blank.id}"] .sec-neuron-chip`).first().evaluate((el) => (el as HTMLElement).click());
    const view = ada.locator(".neuron").first();
    await expect(view.locator('[data-neuron-side="in"] [data-neuron-template]')).toHaveCount(3);
    await expect(view.locator('[data-neuron-side="out"] [data-neuron-template]')).toHaveCount(3);
    await expect(view.locator("[data-neuron-start-ask]")).toBeVisible();
    await expect(view.locator("[data-neuron-start-make]")).toHaveCount(6);
    await settle(ada, 800);
    await ada.screenshot({ path: `${SHOTS}/e2e_04_neuron-blank-${when}.png` });
    // a template makes its primitive in this section, and the view then shows what the section gives
    await view.locator('[data-neuron-make="table"]').first().evaluate((el) => (el as HTMLElement).click());
    await expect.poll(async () => Object.values((await state(ada)).tables).filter((t) => t.sectionId === blank.id).length).toBe(1);
    expect(Object.values((await state(ada)).tables).find((t) => t.id === table.id)?.sectionId).toBe(stock.id);
    await context.close();
  });
}
