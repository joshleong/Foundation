/**
 *  1. Notes and sections keep a faint line. A table has a firmer one and rounder corners.
 *     Only the selected table shows a pill. The section's menu still opens the section carrier,
 *     which becomes fainter when presenting.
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
  test(`card faces, table selection, the section carrier and a blank section's neuron view (${when})`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const { page: ada, context } = await person(browser, "Ada Test", "ada@normal.dev", "company", { colorScheme: scheme, viewport: { width: 1920, height: 1080 } });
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
    const [face, carrier, faint] = [await tone(ada, "var(--color-face-line)"), await tone(ada, "var(--color-carrier)"), await tone(ada, "var(--color-carrier-faint)")];

    // 1. Face lines, the selected table and the section menu.
    await ada.mouse.move(4, 450);
    await snap(ada, "section", stock.id);
    await settle(ada, 1500);
    const sec = ada.locator(`.section-card[data-section-id="${stock.id}"]`);
    const tcard = ada.locator(".table-anchor .table-card").first();
    const ncard = ada.locator(".frame-anchor .frame-card.note-card").first();
    await expect(ncard).toHaveCSS("border-top-color", face);
    // a table is all lines: its own edge is firmer than its cells and its corners rounder (DESIGN, A table's edge,
    // 2026-12-12, Josh: "The table needs a clearer stroke around the table itself")
    await expect(tcard).toHaveCSS("border-top-color", await tone(ada, "color-mix(in srgb, var(--color-frost) 24%, var(--color-raise))"));
    await expect(tcard).toHaveCSS("border-top-left-radius", "8px");
    await expect(ncard).toHaveCSS("border-top-left-radius", "5px");
    const rim = () => sec.evaluate((el) => getComputedStyle(el).getPropertyValue("--sec-rim").trim());
    const rimContent = () => tcard.evaluate((el) => getComputedStyle(el, "::before").content);
    const pill = tcard.locator(".card-pill");
    await expect(tcard.locator(".table-header")).toContainText("On hand");
    await expect(pill).toBeHidden();
    expect(await rimContent()).toBe("none");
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

    await tcard.hover();
    await settle(ada, 500);
    await expect(pill).toBeHidden();
    expect(await rimContent()).toBe("none");
    await tcard.locator(".cell").first().click();
    await expect(pill).toBeVisible();
    expect(await rimContent()).toBe("none");
    await ada.screenshot({ path: `${SHOTS}/e2e_03_table-selected-${when}.png` });

    // with the interface hidden the carrier is the fainter one
    expect(faint).not.toBe(carrier);
    await ada.evaluate(() => document.body.classList.add("is-presenting"));
    expect(await tone(ada, "var(--color-carrier)")).toBe(faint);
    expect(await rimContent()).toBe("none");
    await ada.evaluate(() => document.body.classList.remove("is-presenting"));

    // ---- 2 · a blank section's neuron view: what it could take and give, and a start ----
    await ada.mouse.move(4, 450);
    await snap(ada, "section", blank.id);
    await settle(ada, 1500);
    await ada.locator(`.section-card[data-section-id="${blank.id}"]`).getByRole("button", { name: "Neuron view of Blank" }).evaluate((el) => (el as HTMLElement).click());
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
