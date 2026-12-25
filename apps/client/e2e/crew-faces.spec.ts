/**
 * An agent's cursor carries its own picture (2026-12-23, Josh: "When agent cursors are there bring their profile images
 * with them"): the character the council shows for that agent, live and when the grid is scrubbed back.
 *
 * Two outside agents take seats (guestseats.ts: no run starts and no model is called), both on the grid's council.
 *  - each cursor wears the character its council figure wears, chosen in Settings or not, and the two differ;
 *  - moving a cursor to another card draws nothing in its picture again;
 *  - the second on one card stands its tag clear of the first's;
 *  - scrubbed back to while they worked, their pointers wear the same faces; a name that sat nowhere has the ✦.
 */

import { test, expect, type Page } from "@playwright/test";
import { CLIENT, person, settle } from "./helpers";

const FACE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const characters = ["Ivo", "Juno", "Pip", "Sol"].map((name) => ({
  id: `chr_${name.toLowerCase()}`, name, set: "test", form: "mesh", identity: "", refs: [], stages: {}, height: 1.7, ready: true,
  files: { portrait: `f_${name.toLowerCase()}` }, boardId: "", panelId: "",
}));

const cursor = (p: Page, name: string) => p.locator(`.crew-cursor[data-crew-name="${name}"]`);
const worn = (p: Page, name: string) => cursor(p, name).locator("[data-agent-icon]").getAttribute("data-worn");

test("an agent's cursor wears the face the council shows for it, live and in the past", async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page } = await person(browser, "Ada Test", "ada@normal.dev");
  try {
    const post = async <T,>(path: string, data: object, headers: Record<string, string> = {}) => {
      const r = await context.request.post(CLIENT + path, { headers: { origin: CLIENT, ...headers }, data });
      expect(r.ok(), `${path}: ${r.status()} ${await r.text()}`).toBeTruthy();
      return (await r.json()) as T;
    };
    const { id } = await post<{ id: string }>("/api/boards", { name: `Faces ${Date.now().toString(36)}` });
    const { token } = await post<{ token: string }>("/api/agent/token", {});
    let n = 0;
    const as = async (name: string, tool: string, input: object) =>
      (await post<{ result: { id: string } }>(`/api/boards/${id}/tools/${tool}?as=${name}`, { ...input, request_id: `faces-${n++}` }, { authorization: `Bearer ${token}` })).result;
    for (const alias of ["Wren", "Kestrel"]) await post(`/api/boards/${id}/agents`, { place: "*", agent: "claude", alias, request_id: `seat-${alias}` });

    // Wren's was chosen by a person; Kestrel's is the council's own pick
    await page.route("**/api/characters", (r) => r.fulfill({ json: { characters, avatars: { Wren: "chr_juno" } } }));
    await page.route("**/api/characters/*/files/**", (r) => r.fulfill({ body: FACE, contentType: "image/png" }));
    for (const name of ["Wren", "Kestrel", "Vega"]) await as(name, "take_seat", { task: "Lay out the parts" });
    await as("Wren", "add_section", { name: "Parts" });
    const brief = await as("Wren", "add_note", { section: "Parts", title: "Brief", markdown: "Two suppliers, one bearing." });
    const plan = await as("Kestrel", "add_note", { section: "Parts", title: "Plan", markdown: "Call both on Monday." });
    for (const name of ["Wren", "Kestrel"]) await as(name, "focus", { object_id: brief.id, note: "checking the brief" });

    await page.goto(`/?board=${id}`);
    await page.waitForFunction(() => (window as unknown as { __foundationBoard?: () => { status: string } | null }).__foundationBoard?.()?.status === "live");
    await page.locator("[data-council-open]").first().click();
    for (const name of ["Wren", "Kestrel"]) {
      await expect(cursor(page, name).locator(".crew-face img")).toBeAttached({ timeout: 15_000 });
      const figure = page.locator(`.council.is-board [data-council-seat="${name}"] .council-figure`);
      await expect(figure).toHaveAttribute("data-fig-id", (await worn(page, name))!);
    }
    expect(await worn(page, "Wren")).toBe("chr_juno");
    expect(await worn(page, "Kestrel")).not.toBe("chr_juno");

    // both on one card: neither tag covers the other
    await page.evaluate((note) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id: note, nonce: Math.random() } }), brief.id);
    await settle(page, 1500);
    const [a, b] = await Promise.all(["Wren", "Kestrel"].map(async (name) => (await cursor(page, name).locator(".crew-tag").boundingBox())!));
    expect(a.y + a.height <= b.y || b.y + b.height <= a.y, `tags ${JSON.stringify([a, b])}`).toBeTruthy();

    // on to another card: the cursor goes, its picture is not drawn again
    await page.evaluate(() => {
      const w = window as unknown as { __faceDraws: number };
      w.__faceDraws = 0;
      for (const f of document.querySelectorAll(".crew-cursor .crew-face")) new MutationObserver((m) => (w.__faceDraws += m.length)).observe(f, { subtree: true, childList: true, attributes: true });
    });
    const from = await cursor(page, "Wren").getAttribute("style");
    await as("Wren", "focus", { object_id: plan.id, note: "reading the plan" });
    await expect(cursor(page, "Wren")).toHaveAttribute("data-target", plan.id);
    await settle(page, 1500);
    expect(await cursor(page, "Wren").getAttribute("style")).not.toBe(from);
    expect(await page.evaluate(() => (window as unknown as { __faceDraws: number }).__faceDraws)).toBe(0);

    // scrubbed back a moment: the same faces, and the ✦ for Vega, who had no seat on the council
    const faces = { Wren: await worn(page, "Wren"), Kestrel: await worn(page, "Kestrel") };
    await as("Vega", "focus", { object_id: brief.id, note: "reading the brief" });
    const then = Date.now() + 900; // a pointer in the past stays two seconds after its last word
    await settle(page, 8000);
    await page.locator("[data-tab-time]").click();
    const track = page.locator('[data-tl-track="grid"]');
    await expect(track).toHaveAttribute("data-tl-from", /\d+/, { timeout: 15_000 });
    await settle(page, 600);
    const box = (await track.boundingBox())!;
    const [t0, t1] = [Number(await track.getAttribute("data-tl-from")), Number(await track.getAttribute("data-tl-to"))];
    const x = box.x + ((then - t0) / (t1 - t0)) * box.width;
    const y = box.y + box.height / 2;
    // a drag that ends there: a press alone would take the mark under it
    await page.mouse.move(x - 12, y);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.up();
    const past = (name: string) => page.locator(`[data-rp-cursor="${name}"] [data-agent-icon]`).first();
    await expect(past("Wren")).toHaveAttribute("data-worn", faces.Wren!, { timeout: 15_000 });
    await expect(past("Kestrel")).toHaveAttribute("data-worn", faces.Kestrel!);
    await expect(past("Vega")).toHaveText("✦");
  } finally {
    await context.close();
  }
});
