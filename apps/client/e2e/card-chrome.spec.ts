/**
 * Card controls, content and geometry on the grid.
 *
 *  1. Removing a character from More asks first (Keep, Esc and a click elsewhere
 *     keep it); Remove takes the card off, and the character leaves the
 *     board's map, the server's roster and this browser's roster without a
 *     reload. Its drawings stay in the archive. A viewer cannot remove it.
 *  2. Hover raises the face. Selection reveals tools in the lower right.
 *     Text, model, live app and terminal keep their positions within each card.
 *     The note's formatting tools open beside or below its pill.
 *  2b. Chat keeps the same geometry with or without paper.
 *  2c. File actions share one row. Model facts are in the viewer.
 *  3. Alt-wheel (since 2026-11-17; it was Ctrl-wheel for a day) scrolls through a card with more in it than fits (a note, a
 *     character, a design chapter) and leaves the grid alone; at the end it
 *     holds, then zooms after a beat; over a short card or the paper it zooms;
 *     the plain wheel still pans; a pinch (Ctrl-wheel with no key down) zooms.
 *  4. Scroll bars: a 2 px line, 1 px in from the edge, clear at rest, light
 *     while the pointer is on the pane.
 *  5. The resize target is 22 px. A glass rim appears only during resize.
 *
 * Meshy is the stand-in (e2e/meshy-standin.mjs): nothing is charged.
 */

import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, FRAME, person, selectCard, settle, waitLive, noteMenuPick } from "./helpers";

const SHOTS = "../../docs/evidence/2026-11-16_card-chrome";
const RISE_SHOTS = "../../docs/evidence/2026-11-25_menus-rise";
const TRAY_SHOTS = "../../docs/evidence/2026-12-05_card-chrome";
const CARRIER_SHOTS = "../../docs/evidence/2026-12-06_card-carrier";
const HEADER_HEIGHT = 36;

type Obj = { id: string; name: string; sectionId: string; panel?: string };
type Store = { getState(): { notes: Record<string, Obj>; panels: Record<string, Obj>; tables: Record<string, Obj>; links: Record<string, { from: { panel: string; port: string }; to: { panel: string; port: string } }>; sections: Record<string, { id: string; name: string }> }; setState(p: object): void };
type Board = { boardId: string; doc: { getMap(n: string): { has(k: string): boolean } } };

let ada: Page;
let ctx: BrowserContext;
let board = "";
const ids: Record<string, string> = {};
const files: Record<"csv" | "stl", string> = { csv: "", stl: "" };

test.describe.configure({ mode: "serial" });
// headless Chromium hides every scroll bar by default; these checks are about them, so they're drawn
test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

const LONG = ["# Rim drive, rev C", ...Array.from({ length: 60 }, (_, i) => `Line ${i + 1}: the bearing seat is reamed to H7 and the press fit holds at 60 °C.`)].join("\n\n");

const tool = (name: string, data: object) => ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { data });
const find = (p: Page, name: string) =>
  p.evaluate((n) => {
    const s = (window as unknown as { __foundation: Store }).__foundation.getState();
    return [...Object.values(s.notes), ...Object.values(s.panels), ...Object.values(s.tables)].find((o) => o.name === n)?.id ?? null;
  }, name);
/** bring a card to the middle of the screen at a readable size */
async function frame(p: Page, id: string) {
  await p.mouse.move(4, 450); // off every card first, so nothing is hovered while the camera moves
  await p.evaluate((i) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), id);
  await settle(p, 1500);
  // the camera has landed: on a busy machine its last pixel is still gliding here, and every box is measured to 0.02 px
  let seen: string[] = [];
  await expect
    .poll(async () => {
      seen = [...seen, await world(p)].slice(-3);
      return seen.length === 3 && new Set(seen).size === 1;
    }, { timeout: 15_000, intervals: [150] })
    .toBe(true);
}
const slot = (p: Page, id: string) => p.locator(`.obj-slot[data-obj-id="${id}"]`);
const world = (p: Page) => p.evaluate(() => document.querySelector<HTMLElement>(".world")!.style.transform);
const zoomOf = (t: string) => Number(/scale\(([\d.]+)\)/.exec(t)?.[1] ?? NaN);
/** the scale a card is drawn at on screen (zoom × its section's fit) */
const scaleOf = (p: Page, id: string) => slot(p, id).locator(".frame-card").first().evaluate((el) => el.getBoundingClientRect().width / (el as HTMLElement).offsetWidth);
/** Wait until the card and its controls finish moving. */
async function settled(p: Page, sel: string) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await rect(p, sel));
      const same = now === last;
      last = now;
      return same;
    }, { timeout: 5_000, intervals: [120] })
    .toBe(true);
  return rect(p, sel);
}
const rect = (p: Page, sel: string) =>
  p.locator(sel).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, right: r.right };
  });
async function checkPill(p: Page, id: string) {
  const frame = slot(p, id).locator(".frame-card").first();
  await expect(frame.locator(":scope > .card-pill")).toBeVisible();
  const card = await rect(p, sel(id, ".frame-card"));
  const pill = await rect(p, sel(id, ".card-pill"));
  expect(pill.y).toBeLessThan(card.bottom);
  expect(pill.bottom).toBeGreaterThan(card.bottom);
  near(pill.right, card.right + 16 * (await scaleOf(p, id)), 2);
  expect(await frame.evaluate(el => getComputedStyle(el, "::before").content)).toBe("none");
}

async function openTools(p: Page, id: string) {
  const toggle = (await selectCard(slot(p, id))).locator("[data-card-tools]");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(slot(p, id).locator(".frame-tray")).toBeVisible();
}

/** The menu that is open: a Design card on the board draws specimens of menus too. */
const MENU = ".context-menu:not(.is-specimen, .cardmenu-demo-menu)";
async function removeCard(p: Page, id: string) {
  await (await selectCard(slot(p, id))).locator("[data-card-more]").click();
  await p.locator(MENU).getByRole("button", { name: /Remove/ }).click();
}
const near = (a: number, b: number, by = 0.75) => expect(Math.abs(a - b), `${a} ≈ ${b}`).toBeLessThan(by);
type Box = { x: number; y: number; w: number; h: number; bottom: number; right: number };
/** The whole card rises by --lift-picked on hover and stays there on selection. */
const liftOf = async (p: Page, id: string) => (await slot(p, id).locator(".frame-card").first().evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue("--lift-picked")))) * (await scaleOf(p, id));
/** a box as it was, risen by the lift */
const risen = (r: Box, lift: number): Box => ({ ...r, y: r.y + lift, bottom: r.bottom + lift });
/** two boxes are one box (to a fiftieth of a pixel: the lift is a transform, and its sum is rounded) */
const sameBox = (now: Box, was: Box, what: string) => {
  for (const k of Object.keys(was) as (keyof Box)[]) expect(Math.abs(now[k] - was[k]), `${what}.${k}: ${now[k]} is ${was[k]}`).toBeLessThan(0.02);
};
/** the pointer onto a card's body, the way a person arrives (moves, not a jump) */
async function hover(p: Page, id: string, at: { fx?: number; fy?: number } = {}) {
  const b = (await slot(p, id).locator(".frame-card").first().boundingBox())!;
  await p.mouse.move(b.x + b.width * (at.fx ?? 0.5), b.y + b.height * (at.fy ?? 0.6), { steps: 4 });
  await settle(p, 500);
}
/** a press on a note's card picks it, the pointer left on it (a note's bar comes with its selection, 2026-12-09) */
async function pick(p: Page, id: string) {
  const b = (await slot(p, id).locator(".frame-card").first().boundingBox())!;
  await p.mouse.click(b.x + b.width * 0.5, b.y + b.height * 0.6);
  await settle(p, 500);
}
/** let a picked card go: a press on its section's own paper, clear of every card (the section is what is addressed then) */
async function letGo(p: Page, id: string) {
  const at = await slot(p, id).evaluate((el) => {
    const body = el.closest(".section-card")!.querySelector(".section-body")!;
    const b = body.getBoundingClientRect();
    for (let y = b.bottom - 12; y > b.top; y -= 16)
      for (let x = b.left + 12; x < b.right; x += 16) {
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        const hit = document.elementFromPoint(x, y);
        if (hit && body.contains(hit) && !hit.closest(".obj-slot, button, input, [contenteditable]")) return { x, y };
      }
    return null;
  });
  expect(at, "a bare spot of the section's paper on screen").not.toBeNull();
  await p.mouse.click(at!.x, at!.y);
  await settle(p, 650);
}
const leave = async (p: Page) => {
  await p.mouse.move(4, 450, { steps: 3 });
  await settle(p, 650);
};

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  mkdirSync(RISE_SHOTS, { recursive: true });
  mkdirSync(TRAY_SHOTS, { recursive: true });
  mkdirSync(CARRIER_SHOTS, { recursive: true });
  const a = await person(browser, "Ada Test", "ada@normal.dev");
  ada = a.page;
  ctx = a.context;
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `Chrome ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  await tool("add_section", { name: "Notes" });
  await tool("add_note", { section: "Notes", title: "Long", markdown: LONG });
  await tool("add_note", { section: "Notes", title: "Short", markdown: "# Short\n\nNothing to scroll here." });
  await tool("add_section", { name: "Apps" });
  await tool("add_note", { section: "Apps", title: "Beside", markdown: "A note, so the app is a card and not the section's app." });
  await tool("add_panel", { section: "Apps", panel: "app", name: "Live", url: FRAME });
  await tool("add_section", { name: "Machines" });
  await tool("add_note", { section: "Machines", title: "Beside the terminal", markdown: "A note, so the terminal is a card and not the section's own." });
  await tool("add_panel", { section: "Machines", panel: "machine", name: "Term", url: "http://127.0.0.1:9/ttyd" });
  await tool("add_section", { name: "Chat" });
  await tool("add_note", { section: "Chat", title: "Beside chat", markdown: "A note, so the chat is a card and not the section's own." });
  // files: a table file and a model, and a table to wire them into (their trays, 2026-12-05)
  await tool("add_section", { name: "Files" });
  await tool("add_note", { section: "Files", title: "Beside the files", markdown: "A note, so the files are cards." });
  const tableMade = (await (await tool("add_table", { section: "Files", name: "Into", columns: ["", "", ""], rows: [] })).json()) as { result?: string; id?: string };
  void tableMade;
  const up = async (name: string, mime: string, body: string) => {
    const r = await ctx.request.post(`${CLIENT}/api/files?board=${board}&name=${encodeURIComponent(name)}`, { data: body, headers: { "content-type": mime } });
    expect(r.ok(), await r.text()).toBe(true);
    return ((await r.json()) as { file: { id: string } }).file.id;
  };
  files.csv = await up("Parts.csv", "text/csv", "part,qty,mass_g\nhub,1,212\nrim,1,640\nblade,5,38\n");
  // a 20 mm cube, eight corners and twelve triangles
  const v = (x: number, y: number, z: number) => `vertex ${x} ${y} ${z}`;
  const quad = (a: number[], b: number[], c: number[], d: number[]) => [[a, b, c], [a, c, d]].map((t) => `facet normal 0 0 0\nouter loop\n${t.map((p) => v(p[0], p[1], p[2])).join("\n")}\nendloop\nendfacet`).join("\n");
  const C = [[0, 0, 0], [20, 0, 0], [20, 20, 0], [0, 20, 0], [0, 0, 20], [20, 0, 20], [20, 20, 20], [0, 20, 20]];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].map((f) => quad(C[f[0]], C[f[1]], C[f[2]], C[f[3]]));
  files.stl = await up("Cube.stl", "model/stl", `solid cube\n${faces.join("\n")}\nendsolid cube\n`);
  // a character, on this board: a card in "Characters · Animals"
  const taro = await ctx.request.post(`${CLIENT}/api/boards/${board}/characters`, { data: { name: "Taro", set: "animals", form: "mesh", identity: "A plump red shiba in a soft gouache style.", refs: [], height: 0.6 } });
  expect(taro.ok(), await taro.text()).toBe(true);
  ids.character = ((await taro.json()) as { character: { id: string } }).character.id;
  await ada.goto(`/?board=${board}`);
  await waitLive(ada);
  // a chapter of the design language, as a card beside the notes (what the design grid is made of)
  await ada.evaluate(() => {
    const f = (window as unknown as { __foundation: Store }).__foundation;
    const s = f.getState();
    const sec = Object.values(s.sections).find((x) => x.name === "Notes")!;
    const id = "pnl_design_chrome";
    // and a chat card, not yet given a conversation (its picker): the rising bar and the paper that comes off
    const chat = "pnl_chat_chrome";
    f.setState({
      panels: {
        ...s.panels,
        [id]: { id, sectionId: sec.id, name: "Design · cards", panel: "design", source: "cards", x: 0, y: 0, w: 520, h: 420, float: false, bornAt: Date.now(), ports: [] },
        [chat]: { id: chat, sectionId: Object.values(s.sections).find((x) => x.name === "Chat")!.id, name: "Talk", panel: "chat", x: 0, y: 0, w: 400, h: 480, float: false, bornAt: Date.now(), ports: [] },
      },
    });
  });
  // the files as cards, as an upload lays them (filecards.ts)
  await ada.evaluate((f) => {
    const fd = (window as unknown as { __foundation: Store }).__foundation;
    const s = fd.getState();
    const sec = Object.values(s.sections).find((x) => x.name === "Files")!.id;
    fd.setState({
      panels: {
        ...s.panels,
        pnl_csv_chrome: { id: "pnl_csv_chrome", sectionId: sec, name: "Parts.csv", panel: "file", fileId: f.csv, mime: "text/csv", x: 0, y: 0, w: 420, h: 300, float: false, bornAt: Date.now(), ports: [] },
        pnl_stl_chrome: { id: "pnl_stl_chrome", sectionId: sec, name: "Cube.stl", panel: "file", fileId: f.stl, mime: "model/stl", x: 0, y: 0, w: 460, h: 380, float: false, bornAt: Date.now(), ports: [] },
      },
    });
  }, files);
  for (const n of ["Long", "Short", "Beside", "Live", "Taro", "Design · cards", "Talk", "Term", "Parts.csv", "Cube.stl", "Into"]) {
    await expect.poll(() => find(ada, n), { message: `the card “${n}”` }).not.toBeNull();
    ids[n] = (await find(ada, n))!;
  }
});

test("1 · removing a character asks first; removed, it leaves the board, the roster and the council without a reload, and its files stay", async ({ browser }) => {
  // give it something to keep: its sheet, drawn by the stand-in
  await frame(ada, ids.Taro);
  const card = ada.locator('[data-character-card="Taro"]');
  await expect(card).toBeVisible();
  const sheet = card.locator('[data-char-stage="sheet"]');
  await sheet.locator("button.f-pill").click();
  await expect(sheet).toHaveAttribute("data-char-state", "done", { timeout: 20_000 });
  const file = await ctx.request.get(`${CLIENT}/api/characters/${ids.character}/files/front`);
  expect(file.status()).toBe(200);
  const inRoster = async () => ((await (await ctx.request.get(`${CLIENT}/api/characters`)).json()) as { characters: Array<{ name: string; boardId: string }> }).characters.some((c) => c.name === "Taro" && c.boardId === board);
  expect(await inRoster()).toBe(true);

  // Viewers can open the menu, with Remove omitted.
  const kai = await person(browser, "Kai Viewer", "kai@normal.dev", board);
  const me = (await (await kai.context.request.get(`${CLIENT}/api/me`)).json()) as { user: { id: string } };
  const admin = await browser.newContext();
  await admin.request.post(`${CLIENT}/auth/dev`, { data: { name: "Admin", email: "admin@normal.dev" } });
  const set = await admin.request.post(`${CLIENT}/api/boards/${board}/people`, { data: { userId: me.user.id, role: "viewer" } });
  expect(set.ok(), await set.text()).toBe(true);
  await admin.close();
  await kai.page.reload();
  await waitLive(kai.page);
  await expect(kai.page.locator("body.is-viewer")).toHaveCount(1);
  await frame(kai.page, ids.Taro);
  const viewerPill = await selectCard(slot(kai.page, ids.Taro));
  await viewerPill.locator("[data-card-more]").click();
  await expect(kai.page.locator(MENU)).toBeVisible();
  await expect(kai.page.locator(MENU).getByRole("button", { name: /Remove/ })).toHaveCount(0);
  await kai.page.keyboard.press("Escape");

  // Remove asks first and leaves the card in place.
  const s = slot(ada, ids.Taro);
  const pop = s.locator(".frame-confirm");
  await hover(ada, ids.Taro);
  await removeCard(ada, ids.Taro);
  await expect(pop).toBeVisible();
  await expect(pop).toContainText("Remove Taro? Its pictures and files stay in the archive.");
  await expect(pop.locator(".confirm-btn.danger")).toHaveText("Remove");
  await settle(ada, 400);
  // the question sits inside the card, under its bar
  const [pb, cb] = [(await pop.boundingBox())!, (await s.locator(".frame-card").first().boundingBox())!];
  expect(pb.x).toBeGreaterThanOrEqual(cb.x);
  expect(pb.x + pb.width).toBeLessThanOrEqual(cb.x + cb.width + 0.5);
  await ada.screenshot({ path: `${SHOTS}/01_remove-asks-night.png` });
  // Keep, Esc, and a click elsewhere all keep it
  await pop.locator(".confirm-btn", { hasText: "Keep" }).click();
  await expect(pop).toHaveCount(0);
  await removeCard(ada, ids.Taro);
  await expect(pop).toBeVisible();
  await ada.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await removeCard(ada, ids.Taro);
  await expect(pop).toBeVisible();
  await ada.mouse.click(30, 450);
  await expect(pop).toHaveCount(0);
  await expect(card).toBeVisible();
  expect(await inRoster()).toBe(true);

  // Remove: the card goes, and this browser asks for the roster again by itself
  const asked: string[] = [];
  ada.on("request", (r) => void (r.url().endsWith("/api/characters") && asked.push(r.url())));
  await hover(ada, ids.Taro);
  await removeCard(ada, ids.Taro);
  await pop.locator(".confirm-btn.danger").click();
  await expect(card).toHaveCount(0);
  await expect(kai.page.locator('[data-character-card="Taro"]')).toHaveCount(0); // and for everyone else on the board
  await expect.poll(() => ada.evaluate((id) => (window as unknown as { __foundationBoard: () => Board }).__foundationBoard().doc.getMap("characters").has(id), ids.Taro), { message: "the board's characters map lets go of it" }).toBe(false);
  await expect.poll(() => asked.length, { message: "the open browser re-reads the roster" }).toBeGreaterThan(0);
  await expect.poll(inRoster).toBe(false);
  // what it drew is still in the archive
  expect((await ctx.request.get(`${CLIENT}/api/characters/${ids.character}/files/front`)).status()).toBe(200);
  // and it stays gone
  await ada.reload();
  await waitLive(ada);
  await settle(ada, 800);
  expect(await find(ada, "Taro")).toBeNull();
  await kai.context.close();
});

const sel = (id: string, inner: string) => `.obj-slot[data-obj-id="${id}"] ${inner}`;
/** is what's drawn at (x, y) part of this card's own bar, or toolbar (not under the section's header, a neighbour, or clipped away) */
const drawnAt = (p: Page, x: number, y: number, id: string, what: string) =>
  p.evaluate(([x, y, id, what]) => !!document.elementFromPoint(x, y)?.closest(`.obj-slot[data-obj-id="${id}"] ${what}`), [x, y, id, what] as const);

test("2 · a note reserves its bar and each card lifts as one piece", async () => {
  await frame(ada, ids.Long);
  const s = slot(ada, ids.Long);
  const k = await scaleOf(ada, ids.Long);
  const read = async () => ({
    card: await rect(ada, sel(ids.Long, ".frame-card")),
    inner: await rect(ada, sel(ids.Long, ".note-inner")),
    body: await rect(ada, sel(ids.Long, ".frame-body")),
    first: await rect(ada, sel(ids.Long, ".note-rendered > :first-child")),
    corner: await rect(ada, sel(ids.Long, ".map-resize")),
    other: await rect(ada, sel(ids.Short, ".frame-card")),
    section: await rect(ada, ".section-card:has(.obj-slot[data-obj-id='" + ids.Long + "'])"),
  });
  const rest = await read();
  near(rest.inner.y, rest.body.y);
  await expect(s.locator(".frame-anchor")).toHaveClass(/bar-rise/);
  await expect(s.locator(".card-pill")).toBeHidden();
  await ada.screenshot({ path: `${RISE_SHOTS}/01_note-at-rest-night.png` });

  // The note lifts before selection reveals the pill.
  await hover(ada, ids.Long);
  const hovered = await read();
  const lift = await liftOf(ada, ids.Long);
  for (const key of ["card", "inner", "body", "first"] as const) sameBox(hovered[key], risen(rest[key], lift), key);
  await expect(s.locator(".card-pill")).toBeHidden();
  await pick(ada, ids.Long);
  await expect(s.locator(".card-pill")).toBeVisible();
  // (the press picked it and put no caret in its words (2026-12-28), and its formatting is out below it as long as it is
  // picked (2026-12-22, Josh: "a expanded menu by default"); the formatting is checked further down)
  await expect(s.locator(".note-rendered")).not.toHaveClass(/is-writing/);
  await expect(s.locator(".rich-bar")).toBeVisible();
  await settle(ada, 500);
  await expect(s.locator(".card-pill")).toBeVisible();
  // nothing in the card moved for its bar: picked, the card is up off the paper by the lift as one piece (2026-12-11,
  // DESIGN §5 "What is picked"), its box, its body, its words and its corner with it and not a pixel otherwise; the
  // card beside it and the section are where they were
  const on = await read();
  expect(lift).toBeLessThan(0);
  for (const key of ["card", "inner", "body", "first"] as const) sameBox(on[key], risen(rest[key], lift), key);
  // the resize handle steps up clear of the pill, which stands over the corner now (2026-12-22), and takes the press there
  const tools = await rect(ada, sel(ids.Long, ".card-pill"));
  near(on.corner.x, rest.corner.x, 1);
  expect(on.corner.y).toBeLessThan(rest.corner.y + lift);
  expect(await drawnAt(ada, on.corner.x + on.corner.w / 2, Math.min(on.corner.bottom, tools.y) - 2, ids.Long, ".map-resize"), "the resize handle above the pill").toBe(true);
  for (const key of ["other", "section"] as const) expect(on[key], key).toEqual(rest[key]);
  // A one-pixel border surrounds the reserved row, which ends where the words begin.
  const bar = await rect(ada, sel(ids.Long, ".frame-header"));
  near(bar.h, HEADER_HEIGHT * k, 1);
  near(bar.y, on.card.y + k, 1);
  near(bar.bottom, on.body.y, 1);
  near(bar.w, on.card.w - 2 * k, 1);
  await checkPill(ada, ids.Long);
  // the note is in its section's top row: the whole bar is reachable inside its card
  for (const fy of [0.15, 0.5, 0.85]) expect(await drawnAt(ada, bar.x + bar.w / 2, bar.y + bar.h * fy, ids.Long, ".frame-header"), `the bar at ${fy} of its height`).toBe(true);
  await ada.screenshot({ path: `${RISE_SHOTS}/02_note-bar-risen-night.png` });

  // the pointer goes up from the note to its bar (no gap to cross): the bar stays, and takes the pointer
  const title = await rect(ada, sel(ids.Long, ".frame-header .frame-title"));
  await ada.mouse.move(title.x + title.w / 2, title.y + title.h / 2, { steps: 12 });
  await settle(ada, 450);
  await expect(s.locator(".frame-header")).toHaveCSS("visibility", "visible");
  expect(await drawnAt(ada, title.x + title.w / 2, title.y + title.h / 2, ids.Long, ".frame-title")).toBe(true);
  // (picked up by its bar, a note moves: e2e/pointer.spec.ts 1b)

  // picked, it stays out with the pointer away; it goes back when the note is let go (a press on the paper), and the
  // note still hasn't moved
  await leave(ada);
  await expect(s.locator(".card-pill")).toBeVisible();
  await letGo(ada, ids.Long);
  await leave(ada);
  await expect(s.locator(".card-pill")).toBeHidden();
  const gone = await read();
  for (const key of Object.keys(rest) as (keyof typeof rest)[]) expect(gone[key], key).toEqual(rest[key]);

  // Writing opens the formatting row without changing the note's dimensions.
  await frame(ada, ids.Short);
  const w = slot(ada, ids.Short);
  const kw = await scaleOf(ada, ids.Short);
  const text = w.locator(".note-rendered");
  const words = async () => ({
    box: await rect(ada, sel(ids.Short, ".note-rendered")),
    first: await rect(ada, sel(ids.Short, ".note-rendered > :first-child")),
    pad: await text.evaluate((el) => getComputedStyle(el).padding),
    top: await text.evaluate((el) => el.scrollTop),
  });
  const still = await words();
  await hover(ada, ids.Short);
  await text.dblclick(); // a double-click writes in a note (2026-12-28)
  await expect(text).toHaveClass(/is-writing/);
  const toolbar = w.locator(".rich-bar");
  await expect(toolbar).toBeVisible();
  await settle(ada, 500);
  // the words are where they were in the card, which is up by the lift (picked): same padding, same scroll, same size
  const liftW = await liftOf(ada, ids.Short);
  const held = async (what: string) => {
    const now = await words();
    sameBox(now.box, risen(still.box, liftW), `${what}: the words' box`);
    sameBox(now.first, risen(still.first, liftW), `${what}: the first line`);
    expect({ pad: now.pad, top: now.top }).toEqual({ pad: still.pad, top: still.top });
  };
  await held("writing");
  const tb = await rect(ada, sel(ids.Short, ".rich-bar"));
  const pill = await rect(ada, sel(ids.Short, ".card-pill"));
  near(tb.h, pill.h, 1);
  expect(tb.right <= pill.x || tb.y >= pill.bottom).toBe(true);
  // drawn whole: its top, its middle and its foot are the toolbar's own (not under the next section, not clipped)
  for (const fy of [0.15, 0.5, 0.85]) expect(await drawnAt(ada, tb.x + tb.w / 2, tb.y + tb.h * fy, ids.Short, ".rich-bar"), `the toolbar at ${fy} of its height`).toBe(true);
  await expect(w.locator(".card-pill")).toBeVisible();
  await ada.screenshot({ path: `${RISE_SHOTS}/03_note-writing-toolbar-under-night.png` });
  // a press on its buttons keeps the caret in the words (it is part of the box)
  await toolbar.locator('[aria-label="Bold"]').click();
  await expect(text).toHaveClass(/is-writing/);
  await ada.keyboard.press("Escape");
  await expect(text).not.toHaveClass(/is-writing/);
  await expect(w.locator(".rich-bar")).toBeVisible(); // out for as long as the note is picked
  await leave(ada);
  // still picked (Esc gave the caret back, not the note): up by the lift and nothing else
  await held("after Esc");

  // the note as its markdown: the editor isn't pushed either: its first line sits 14 below the reserved row
  // (the pointer back on the note first: a picked note's bar, out with the pointer and the caret away, takes the
  // pointer once the card is under it)
  await hover(ada, ids.Short);
  await noteMenuPick(ada, w, /markdown/i);
  await expect(w.locator(".cm-content")).toBeVisible({ timeout: 10_000 });
  await leave(ada);
  await expect(w.locator(".card-pill")).toBeVisible();
  const line = await rect(ada, sel(ids.Short, ".cm-line"));
  const cardNow = await rect(ada, sel(ids.Short, ".frame-card"));
  near(line.y - cardNow.y, (HEADER_HEIGHT + 14 + 1) * kw, 2.5); // + the card's 1 px border
  await ada.screenshot({ path: `${RISE_SHOTS}/04_note-markdown-holds-still-night.png` });
  await ada.keyboard.press("Escape");
  await ada.mouse.click(30, 450);
  await settle(ada, 600);

  // A chapter and its contents rise together.
  await frame(ada, ids["Design · cards"]);
  const d0 = { inner: await rect(ada, sel(ids["Design · cards"], ".panel-inner")), card: await rect(ada, sel(ids["Design · cards"], ".frame-card")) };
  const dLift = await liftOf(ada, ids["Design · cards"]);
  await hover(ada, ids["Design · cards"]);
  const chapter = slot(ada, ids["Design · cards"]);
  sameBox(await rect(ada, sel(ids["Design · cards"], ".frame-card")), risen(d0.card, dLift), "the chapter on hover");
  await selectCard(chapter);
  await settle(ada, 400);
  sameBox(await rect(ada, sel(ids["Design · cards"], ".frame-card")), risen(d0.card, dLift), "the chapter's card");
  sameBox(await rect(ada, sel(ids["Design · cards"], ".panel-inner")), risen(d0.inner, dLift), "the chapter");
  await leave(ada);

  // A terminal keeps its size like a note (2026-11-27, plan card-chrome-elsewhere): its bar sits inside
  // the card and nothing in it moves, so its last line, where you type, never slides under the card's edge
  await frame(ada, ids.Term);
  await settle(ada, 600);
  await expect(slot(ada, ids.Term).locator(".frame-anchor")).toHaveClass(/bar-rise/);
  const t0 = { inner: await rect(ada, sel(ids.Term, ".panel-inner")), card: await rect(ada, sel(ids.Term, ".frame-card")) };
  const tLift = await liftOf(ada, ids.Term);
  await hover(ada, ids.Term);
  sameBox(await rect(ada, sel(ids.Term, ".frame-card")), risen(t0.card, tLift), "the terminal on hover");
  await selectCard(slot(ada, ids.Term));
  const t1 = { bar: await settled(ada, sel(ids.Term, ".frame-header")), inner: await rect(ada, sel(ids.Term, ".panel-inner")), card: await rect(ada, sel(ids.Term, ".frame-card")) };
  sameBox(t1.inner, risen(t0.inner, tLift), "the terminal");
  sameBox(t1.card, risen(t0.card, tLift), "the terminal's card");
  // The reserved title ends at the terminal's top edge.
  near(t1.bar.bottom, t1.inner.y, 0.75);
  await ada.screenshot({ path: `${RISE_SHOTS}/05_terminal-holds-still-night.png` });
  await leave(ada);

  // A live app rises with its frame without resizing or reloading its document.
  await frame(ada, ids.Live);
  const iframe = slot(ada, ids.Live).locator(".live-frame iframe");
  await expect(iframe).toHaveCount(1, { timeout: 15_000 });
  await settle(ada, 800);
  await iframe.evaluate((f) => f.addEventListener("load", () => ((window as unknown as { __loads: number }).__loads = ((window as unknown as { __loads?: number }).__loads ?? 0) + 1)));
  // the page inside is sandboxed (another origin): ask it for its own size through the browser
  const inside = ada.frames().find((f) => f.url().endsWith("/e2e/frame.html"))!;
  expect(inside, "the app's page").toBeTruthy();
  const doc = async () => ({ ...(await iframe.evaluate((f) => ({ w: f.clientWidth, h: f.clientHeight }))), ...(await inside.evaluate(() => ({ iw: innerWidth, ih: innerHeight }))) });
  const before = { doc: await doc(), frame: await rect(ada, sel(ids.Live, ".live-frame")), card: await rect(ada, sel(ids.Live, ".frame-card")) };
  const lLift = await liftOf(ada, ids.Live);
  await hover(ada, ids.Live);
  sameBox(await rect(ada, sel(ids.Live, ".live-frame")), risen(before.frame, lLift), "the app on hover");
  await selectCard(slot(ada, ids.Live));
  await settle(ada, 400);
  const after = { doc: await doc(), frame: await rect(ada, sel(ids.Live, ".live-frame")), card: await rect(ada, sel(ids.Live, ".frame-card")) };
  sameBox(after.frame, risen(before.frame, lLift), "the app's frame");
  expect(after.doc).toEqual(before.doc);
  sameBox(after.card, risen(before.card, lLift), "the app's card");
  expect(await ada.evaluate(() => (window as unknown as { __loads?: number }).__loads ?? 0)).toBe(0);
  // the body clips it: nothing of the app hangs out under the card
  const clip = await slot(ada, ids.Live).locator(".frame-body").evaluate((el) => getComputedStyle(el).overflow);
  expect(clip).toBe("hidden");
  await ada.screenshot({ path: `${TRAY_SHOTS}/01_app-holds-still-night.png` });
  await leave(ada);
});

test("2c - a file opens one row of tools and wiring it out sends its rows", async () => {
  // Opening file tools leaves the content in place.
  const csv = ids["Parts.csv"];
  await frame(ada, csv);
  // the camera's last hundredth of a pixel lands before the card is read
  await settled(ada, sel(csv, ".frame-card"));
  const k = await scaleOf(ada, csv);
  const c0 = { card: await rect(ada, sel(csv, ".frame-card")), inner: await rect(ada, sel(csv, ".panel-inner")), text: await rect(ada, sel(csv, ".file-text")) };
  const tray = slot(ada, csv).locator(".frame-tray");
  await expect(tray).toBeHidden();
  const cLift = await liftOf(ada, csv);
  await hover(ada, csv);
  await expect(tray).toBeHidden();
  sameBox(await rect(ada, sel(csv, ".frame-card")), risen(c0.card, cLift), "the CSV on hover");
  await openTools(ada, csv);
  const t = await settled(ada, sel(csv, ".frame-tray"));
  const c1 = { card: await rect(ada, sel(csv, ".frame-card")), inner: await rect(ada, sel(csv, ".panel-inner")), text: await rect(ada, sel(csv, ".file-text")) };
  for (const key of ["card", "inner", "text"] as const) sameBox(c1[key], risen(c0[key], cLift), key);
  const pill = await rect(ada, sel(csv, ".card-pill"));
  near(t.h, pill.h, 1);
  expect(t.right <= pill.x || t.y >= pill.bottom).toBe(true);
  // The entire row is reachable, even where it crosses the card's edge.
  for (const fy of [0.15, 0.5, 0.85]) expect(await drawnAt(ada, t.x + t.w / 2, t.y + t.h * fy, csv, ".frame-tray"), `the tray at ${fy} of its height`).toBe(true);
  // what it holds, as pills (the column names in a tip), then what can be done with it
  await expect(tray.locator('[data-tray-fact="rows"]')).toHaveText("3 rows");
  await expect(tray.locator('[data-tray-fact="columns"]')).toHaveText("3 columns");
  await expect(tray.locator('[data-tray-fact="columns"]')).toHaveAttribute("data-tip", "part, qty, mass_g");
  await expect(tray.locator("[data-tray-act]")).toHaveText([/Download/, /Wire out/, /Ask/]);
  // each action has an icon, and a line on what happens in its tip
  await expect(tray.locator("[data-tray-act] .tray-glyph")).toHaveCount(3);
  for (const tip of await tray.locator("[data-tray-act]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tip") ?? ""))) expect(tip.length).toBeGreaterThan(8);

  await checkPill(ada, csv);
  await expect(slot(ada, csv).locator(".frame-card")).toHaveClass(/ctx-active/);
  const worn = await slot(ada, csv).locator(".frame-card").evaluate((el) => {
    const c = getComputedStyle(el);
    return {
      ring: getComputedStyle(el, "::after").content,
      outline: c.outlineStyle,
      up: c.translate,
      lift: c.getPropertyValue("--lift-picked").trim(),
      shade: c.boxShadow,
      pill: getComputedStyle(el.querySelector(".card-pill")!).backgroundColor,
      tray: getComputedStyle(el.querySelector(".frame-tray")!).backgroundColor,
    };
  });
  expect(worn.ring).toBe("none");
  expect(worn.outline).toBe("none");
  expect(worn.up).toBe(`0px ${worn.lift}`);
  expect(worn.shade).not.toBe("none");
  expect(worn.tray).toBe(worn.pill);
  const bar = await rect(ada, sel(csv, ".frame-header"));
  near(bar.y, c1.card.y + k, 1);
  await ada.screenshot({ path: `${TRAY_SHOTS}/02_csv-tools-night.png` });

  // wired out onto a table: the wire is made from the tray, and the table fills with the file's rows
  const into = ids.Into;
  const wire = tray.locator('[data-tray-act="wire"]');
  const from = (await wire.boundingBox())!;
  // the section's first table is pinned under its cards (its slot has no box): the wire is let go on its rows
  const to = (await slot(ada, into).locator(".sheet").boundingBox())!;
  await ada.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await ada.mouse.down();
  await expect(tray).toBeHidden();
  await expect(slot(ada, csv).locator(".card-pill")).toBeHidden();
  await ada.mouse.move(to.x + to.width / 2, to.y + Math.min(to.height / 2, 60), { steps: 16 });
  await ada.mouse.up();
  await expect
    .poll(() => ada.evaluate(([p, t]) => Object.values((window as unknown as { __foundation: Store }).__foundation.getState().links).some((l) => l.from.panel === p && l.to.panel === t), [csv, into] as const))
    .toBe(true);
  await expect(slot(ada, into)).toContainText("blade", { timeout: 10_000 });
  await expect(slot(ada, into)).toContainText("mass_g");
  await leave(ada);

  // a drag from the tray that lands nowhere leaves no port behind
  const stl = ids["Cube.stl"];
  await frame(ada, stl);
  await openTools(ada, stl);
  const stlTray = slot(ada, stl).locator(".frame-tray");
  await expect(stlTray).toBeVisible();
  const portsOf = () => ada.evaluate((p) => (window as unknown as { __foundation: { getState(): { panels: Record<string, { ports: unknown[] }> } } }).__foundation.getState().panels[p].ports.length, stl);
  expect(await portsOf()).toBe(0);
  const w2 = (await stlTray.locator('[data-tray-act="wire"]').boundingBox())!;
  await ada.mouse.move(w2.x + w2.width / 2, w2.y + w2.height / 2);
  await ada.mouse.down();
  await ada.mouse.move(6, 460, { steps: 10 });
  await ada.mouse.up();
  await expect.poll(portsOf).toBe(0);

  // a model: its size and triangles once it has been read, and how it's drawn, CAD by default
  await openTools(ada, stl);
  await expect(slot(ada, stl).locator('.cad-stage [data-tray-fact="size"]')).toHaveText("20 × 20 × 20", { timeout: 15_000 });
  await expect(slot(ada, stl).locator('.cad-stage [data-tray-fact="triangles"]')).toHaveText("12");
  await expect(slot(ada, stl).locator('.cad-stage [data-tray-fact="triangles"]')).toHaveAttribute("data-tip", "12 triangles");
  await expect(stlTray.locator('[data-cad-look="cad"]')).toHaveAttribute("aria-checked", "true");
  await expect(stlTray.locator("[data-tray-act]")).toHaveText([/Download/, /Wire out/, /Vision/]);
  const still = () => slot(ada, stl).locator(".cad-stage img").getAttribute("src");
  const cadStill = await still();
  await stlTray.locator('[data-cad-look="lines"]').click();
  await expect(stlTray.locator('[data-cad-look="lines"]')).toHaveAttribute("aria-checked", "true");
  await expect.poll(still).not.toBe(cadStill);
  expect(await ada.evaluate((p) => localStorage.getItem(`foundation.cad-look.${p}`), stl)).toBe("lines");
  await ada.screenshot({ path: `${TRAY_SHOTS}/03_cad-tray-lines-night.png` });
  await stlTray.locator('[data-cad-look="cad"]').click();
  await leave(ada);
});

test("2b · a chat card reserves the same top row, and its paper comes off and back with every layer of it", async () => {
  const id = ids.Talk;
  const s = slot(ada, id);
  await frame(ada, id);
  const k = await scaleOf(ada, id);
  const read = async () => ({ card: await rect(ada, sel(id, ".frame-card")), chat: await rect(ada, sel(id, ".chat-card")), inner: await rect(ada, sel(id, ".panel-inner")) });
  // the camera and the section's fit settle first (a loaded machine is slower than frame()'s pause)
  let rest = await read();
  await expect
    .poll(async () => {
      await settle(ada, 250);
      const now = await read();
      const same = JSON.stringify(now) === JSON.stringify(rest);
      rest = now;
      return same;
    }, { timeout: 10_000 })
    .toBe(true);
  await hover(ada, id);
  await expect(s.locator(".card-pill")).toBeHidden();
  const lift = await liftOf(ada, id);
  const hovered = await read();
  for (const key of ["card", "chat", "inner"] as const) sameBox(hovered[key], risen(rest[key], lift), key);
  await selectCard(s);
  await settle(ada, 400);
  const up = await read();
  for (const key of ["card", "chat", "inner"] as const) sameBox(up[key], risen(rest[key], lift), key);
  const bar = await settled(ada, sel(id, ".frame-header"));
  near(bar.h, HEADER_HEIGHT * k, 1);
  // The title sits above the chat.
  near(bar.bottom, up.inner.y, 0.75);
  await ada.screenshot({ path: `${RISE_SHOTS}/05_chat-bar-risen-night.png` });

  const btn = s.locator(".card-pill [data-chat-card-bare]");
  await expect(btn).toHaveAttribute("data-tip", "Hide the background");
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  const paper = () =>
    s.evaluate((slotEl) => {
      const bg = (q: string) => getComputedStyle(slotEl.querySelector(q)!).backgroundColor;
      const card = getComputedStyle(slotEl.querySelector(".frame-card")!);
      return { card: bg(".frame-card"), body: bg(".frame-body"), inner: bg(".panel-inner"), chat: bg(".chat-card"), shadow: card.boxShadow };
    });
  const clear = "rgba(0, 0, 0, 0)";
  const withPaper = await paper();
  expect(withPaper.chat).not.toBe(clear);
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "true");
  await expect(btn).toHaveAttribute("data-tip", "Show the background");
  await expect.poll(() => ada.evaluate((i) => (window as unknown as { __foundation: { getState(): { panels: Record<string, { bare?: boolean }> } } }).__foundation.getState().panels[i].bare, id)).toBe(true);
  await expect(s.locator(".frame-card")).toHaveClass(/is-bare/);
  await expect(s.locator(".chat-card")).toHaveClass(/is-bare/);
  const bare = await paper();
  const { shadow, ...layers } = bare;
  expect(layers, "every layer of paper is gone").toEqual({ card: clear, body: clear, inner: clear, chat: clear });
  void shadow;
  await expect(s.locator(".frame-card")).toHaveCSS("box-shadow", "none");
  await settle(ada, 400);
  // Bare chat has no lift or shadow.
  expect(await read()).toEqual(rest);
  await ada.screenshot({ path: `${RISE_SHOTS}/06_chat-bare-hovered-night.png` });
  // (the button keeps the focus, and focus inside shows the edge too: a press on the paper lets go of it)
  await ada.mouse.click(30, 450);
  await leave(ada);
  // at rest its edge is clear (dashed and transparent): only the section's paper is under it
  expect(await s.locator(".frame-card").evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(clear);
  await ada.screenshot({ path: `${RISE_SHOTS}/07_chat-bare-at-rest-night.png` });

  // and back
  await selectCard(s);
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", "false");
  await expect(s.locator(".frame-card")).not.toHaveClass(/is-bare/);
  expect({ ...(await paper()), shadow: "" }).toEqual({ ...withPaper, shadow: "" });
  await leave(ada);
});

test("3 · Alt-wheel or Ctrl-wheel scrolls through a card with more in it than fits and holds at its end; Ctrl-wheel zooms anywhere else; the wheel alone still pans", async () => {
  await frame(ada, ids.Long);
  const pane = slot(ada, ids.Long).locator(".note-rendered");
  const top = () => pane.evaluate((el) => el.scrollTop);
  const max = await pane.evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(max).toBeGreaterThan(400);
  await hover(ada, ids.Long);

  // the wheel alone is the grid's: it pans, and the note doesn't scroll
  let before = await world(ada);
  await ada.mouse.wheel(0, 120);
  await settle(ada, 300);
  expect(await world(ada)).not.toBe(before);
  expect(await top()).toBe(0);
  await ada.mouse.wheel(0, -120);
  await settle(ada, 300);

  // Alt held: the note scrolls and the grid stays exactly where it is
  await hover(ada, ids.Long);
  await settle(ada, 900);
  before = await world(ada);
  await ada.keyboard.down("Alt");
  await ada.mouse.wheel(0, 120);
  await expect.poll(top).toBeGreaterThan(100);
  await ada.mouse.wheel(0, 120);
  await expect.poll(top).toBeGreaterThan(220);
  expect(await world(ada)).toBe(before);
  await settle(ada, 200);
  await ada.screenshot({ path: "../../docs/evidence/2026-11-17_pointer/30_alt-wheel-scrolls-the-note-night.png" });
  // back up works the same
  await ada.mouse.wheel(0, -60);
  await expect.poll(top).toBeLessThan(200);

  // on to the end: it stops there, and turning on doesn't lurch into a pan or a zoom
  for (let i = 0; i < Math.ceil(max / 300) + 2; i++) await ada.mouse.wheel(0, 300);
  await expect.poll(top).toBeGreaterThan(max - 2);
  for (let i = 0; i < 4; i++) await ada.mouse.wheel(0, 120);
  await settle(ada, 150);
  expect(await world(ada)).toBe(before);
  // and it stays held however long the pause: Alt means the card
  await settle(ada, 600);
  await ada.mouse.wheel(0, 120);
  await settle(ada, 500);
  expect(await world(ada)).toBe(before);
  await ada.keyboard.up("Alt");
  // Ctrl held over the same card scrolls it too, and the grid stays (2026-12-20, Josh: "ctrl + scroll on an object
  // like a table or note that has overflowing values should scroll that object"; it zoomed here from 2026-11-17)
  const held = await top();
  await ada.keyboard.down("Control");
  await ada.mouse.wheel(0, -300);
  await expect.poll(top).toBeLessThan(held - 200);
  expect(await world(ada)).toBe(before);
  await ada.keyboard.up("Control");

  // a card with nothing to scroll: Ctrl-wheel zooms
  await frame(ada, ids.Short);
  await hover(ada, ids.Short);
  before = await world(ada);
  await ada.keyboard.down("Control");
  await ada.mouse.wheel(0, -120);
  await settle(ada, 500);
  expect(zoomOf(await world(ada))).toBeGreaterThan(zoomOf(before));
  // the paper: zooms (a point with no card under it: zoomed in, the long note can reach the window's edge)
  const bare = await ada.evaluate(() => {
    for (let y = 120; y < 780; y += 30) for (let x = 30; x < 1410; x += 30) {
      const el = document.elementFromPoint(x, y);
      if (el?.closest(".grid-viewport") && !el.closest("[data-obj-id], button, .hud")) return { x, y };
    }
    return null;
  });
  expect(bare, "some bare paper is in view").not.toBeNull();
  await ada.mouse.move(bare!.x, bare!.y);
  before = await world(ada);
  await ada.mouse.wheel(0, 120);
  await settle(ada, 500);
  expect(zoomOf(await world(ada))).toBeLessThan(zoomOf(before));
  await ada.keyboard.up("Control");

  // a pinch is a Ctrl-wheel nobody holds a key for: over the long note it still zooms
  await frame(ada, ids.Long);
  await pane.evaluate((el) => (el.scrollTop = 0));
  await hover(ada, ids.Long);
  before = await world(ada);
  await pane.evaluate((el) => {
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new WheelEvent("wheel", { deltaY: -12, ctrlKey: true, bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
  });
  await settle(ada, 400);
  expect(zoomOf(await world(ada))).toBeGreaterThan(zoomOf(before));
  expect(await top()).toBe(0);

  // a chapter of the design language (the design and plan cards share this scroller)
  await frame(ada, ids["Design · cards"]);
  const chapter = slot(ada, ids["Design · cards"]).locator(".design-card");
  await hover(ada, ids["Design · cards"]);
  await settle(ada, 900);
  before = await world(ada);
  await ada.keyboard.down("Alt");
  await ada.mouse.wheel(0, 200);
  await expect.poll(() => chapter.evaluate((el) => el.scrollTop)).toBeGreaterThan(150);
  expect(await world(ada)).toBe(before);
  await ada.keyboard.up("Alt");
  await leave(ada);
});

test("3b · Alt-wheel scrolls a character's card", async () => {
  const made = await ctx.request.post(`${CLIENT}/api/boards/${board}/characters`, { data: { name: "Kumo", set: "animals", form: "mesh", identity: "A dreamy cream shiba puppy.", refs: [], height: 0.5 } });
  expect(made.ok(), await made.text()).toBe(true);
  await expect.poll(() => find(ada, "Kumo")).not.toBeNull();
  const id = (await find(ada, "Kumo"))!;
  // short enough that its stages, words and inspiration don't fit
  await ada.evaluate((i) => {
    const f = (window as unknown as { __foundation: Store }).__foundation;
    const p = f.getState().panels as unknown as Record<string, object>;
    f.setState({ panels: { ...p, [i]: { ...p[i], h: 360 } } });
  }, id);
  await frame(ada, id);
  const body = ada.locator('[data-character-card="Kumo"]');
  await expect(body).toBeVisible();
  expect(await body.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(60);
  await hover(ada, id);
  const before = await world(ada);
  await ada.keyboard.down("Alt");
  await ada.mouse.wheel(0, 120);
  await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(50);
  expect(await world(ada)).toBe(before);
  await ada.keyboard.up("Alt");
  await settle(ada, 300);
  await ada.screenshot({ path: "../../docs/evidence/2026-11-17_pointer/31_alt-wheel-scrolls-a-character-night.png" });
  await leave(ada);
});

test("4 · scroll bars are a 2 px light line, 1 px in from the edge: clear at rest, there while the pointer is on the pane", async () => {
  await frame(ada, ids.Long);
  const pane = slot(ada, ids.Long).locator(".note-rendered");
  const thumb = () =>
    pane.evaluate((el) => {
      // Chromium answers a scroll bar part from the style it last worked out for this element: restyle it first, or a
      // hover that changes nothing else on the card (a note no longer moves under its bar) reads as the rest state
      (el as HTMLElement).style.setProperty("--probe", String(performance.now()));
      const t = getComputedStyle(el, "::-webkit-scrollbar-thumb");
      const b = getComputedStyle(el, "::-webkit-scrollbar");
      return { color: t.backgroundColor, left: t.borderLeftWidth, right: t.borderRightWidth, top: t.borderTopWidth, bottom: t.borderBottomWidth, radius: t.borderTopLeftRadius, clip: t.backgroundClip, strip: b.width, gutter: (el as HTMLElement).offsetWidth - el.clientWidth };
    });
  const alpha = (c: string) => {
    // rgba(...) or color(srgb r g b / a)
    const m = /rgba?\([^)]*?,\s*([\d.]+)\)$/.exec(c) ?? /\/\s*([\d.]+)\)$/.exec(c);
    return m ? Number(m[1]) : c === "transparent" ? 0 : 1;
  };
  const rest = await thumb();
  expect(alpha(rest.color), `at rest: ${rest.color}`).toBe(0);
  // 8 px to grab, of which 5 + 1 are clear: a 2 px line, 1 px in from the edge, square
  expect(rest).toMatchObject({ strip: "8px", left: "5px", right: "1px", top: "5px", bottom: "1px", radius: "0px", clip: "content-box", gutter: 8 });
  await hover(ada, ids.Long);
  const on = await thumb();
  expect(alpha(on.color), `under the pointer: ${on.color}`).toBeGreaterThan(0.2);
  expect(alpha(on.color)).toBeLessThan(0.35);
  await ada.keyboard.down("Alt");
  await ada.mouse.wheel(0, 240);
  await ada.keyboard.up("Alt");
  await settle(ada, 400);
  const b = (await pane.boundingBox())!;
  await ada.screenshot({ path: `${SHOTS}/07_scroll-line-night.png`, clip: { x: b.x + b.width - 140, y: b.y, width: 160, height: Math.min(b.height, 320) } });
  // it scrolled: marked, so the line shows even with the pointer away, and then goes
  await leave(ada);
  await pane.evaluate((el) => (el.scrollTop += 40));
  await expect(pane).toHaveClass(/is-scrolling/);
  expect(alpha((await thumb()).color)).toBeGreaterThan(0.2);
  await expect(pane).not.toHaveClass(/is-scrolling/, { timeout: 3000 });
  expect(alpha((await thumb()).color)).toBe(0);
});

test("5 - only resizing shows a glass edge and the corner still has a generous target", async () => {
  await frame(ada, ids.Short);
  const s = slot(ada, ids.Short);
  const corner = s.locator(".map-resize");
  const fc = s.locator(".frame-card").first();
  const k = await scaleOf(ada, ids.Short);
  const rim = () => fc.evaluate((el) => getComputedStyle(el, "::before").content);
  expect(await rim()).toBe("none");
  await hover(ada, ids.Short, { fy: 0.4 });
  expect(await rim()).toBe("none");
  // the same generous square to grab, reaching just past the card's corner
  const [cb, card] = [(await corner.boundingBox())!, (await fc.boundingBox())!];
  near(cb.width, 22 * k, 1);
  near(cb.height, 22 * k, 1);
  expect(cb.x + cb.width).toBeGreaterThan(card.x + card.width);
  expect(cb.y + cb.height).toBeGreaterThan(card.y + card.height);

  // Passing over an edge or the resize target leaves the face alone.
  await corner.hover();
  await settle(ada, 300);
  expect(await rim()).toBe("none");
  await ada.mouse.move(card.x + card.width, card.y + card.height / 2, { steps: 4 });
  await settle(ada, 200);
  expect(await rim()).toBe("none");
  // grabbed 8 px in from the corner, it resizes the card (in a Grid section by whole cells: a pull past half a cell)
  await ada.mouse.move(card.x + card.width - 8 * k, card.y + card.height - 8 * k, { steps: 4 });
  await settle(ada, 200);
  const w0 = card.width;
  await ada.mouse.down();
  try {
    await expect(s.locator(".frame-anchor")).toHaveClass(/is-resizing/);
    expect(await rim()).not.toBe("none");
    await ada.screenshot({ path: `${SHOTS}/08_resize-glass-night.png`, clip: { x: card.x + card.width - 90, y: card.y + card.height - 70, width: 120, height: 100 } });
    await ada.mouse.move(card.x + card.width + 240, card.y + card.height + 160, { steps: 12 });
    expect(await rim()).not.toBe("none");
  } finally {
    await ada.mouse.up();
  }
  await expect(s.locator(".frame-anchor")).not.toHaveClass(/is-resizing/);
  await settle(ada, 500);
  expect((await fc.boundingBox())!.width).toBeGreaterThan(w0 + 30);
  await leave(ada);
  expect(await rim()).toBe("none");
});

for (const scheme of ["light", "dark"] as const) {
  test(`the board's cards and #/design (${scheme})`, async ({ browser }) => {
    test.setTimeout(300_000); // the board, the design specimens and the 3× close-ups
    const tone = scheme === "light" ? "day" : "night";
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
    await c.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada Test", email: "ada@normal.dev" } });
    await c.addInitScript(() => localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false })));
    const p = await c.newPage();
    await p.goto(`/?board=${board}`);
    await waitLive(p);
    // A resting note, a selected note, the file toolbar and a section.
    await frame(p, ids.Long);
    await p.screenshot({ path: `${CARRIER_SHOTS}/01_card-at-rest-${tone}.png` });
    // (a note's bar comes with its selection, 2026-12-09, and its formatting is out below it, 2026-12-22; the press puts
    // no caret in its words, 2026-12-28, as in 2)
    await pick(p, ids.Long);
    await expect(slot(p, ids.Long).locator(".note-rendered")).not.toHaveClass(/is-writing/);
    await expect(slot(p, ids.Long).locator(".rich-bar")).toBeVisible();
    await settle(p, 500);
    await checkPill(p, ids.Long);
    await p.screenshot({ path: `${CARRIER_SHOTS}/02_selected-card-${tone}.png` });
    await frame(p, ids["Parts.csv"]);
    await openTools(p, ids["Parts.csv"]);
    await settle(p, 300);
    await p.screenshot({ path: `${CARRIER_SHOTS}/03_file-tools-${tone}.png` });
    // the pointer on the section's paper, off every card: its head comes forward in the carrier's tone
    await frame(p, ids.Long);
    const sec = p.locator(`.section-card:has(.obj-slot[data-obj-id="${ids.Long}"])`);
    const sb = (await sec.boundingBox())!;
    // its empty paper, on screen, under its cards
    await p.mouse.move(Math.min(sb.x + sb.width - 24, 1400), Math.min(sb.y + sb.height - 24, 760), { steps: 4 });
    await settle(p, 400);
    // (2026-12-09) the head is always out: no clip, at rest or under the pointer
    expect(await sec.locator("> .section-header").evaluate((el) => getComputedStyle(el, "::before").clipPath)).toBe("none");
    await p.screenshot({ path: `${CARRIER_SHOTS}/04_section-head-forward-${tone}.png` });
    await leave(p);
    await frame(p, ids.Long);
    await hover(p, ids.Long);
    await p.keyboard.down("Alt");
    await p.mouse.wheel(0, 200);
    await p.keyboard.up("Alt");
    await settle(p, 500);
    await p.screenshot({ path: `${SHOTS}/10_note-hovered-${tone}.png` });
    await p.screenshot({ path: `${RISE_SHOTS}/10_note-bar-risen-${tone}.png` });
    const card = (await slot(p, ids.Long).locator(".frame-card").first().boundingBox())!;
    await p.screenshot({ path: `${SHOTS}/11_corner-and-scroll-line-${tone}.png`, clip: { x: card.x + card.width - 150, y: card.y + card.height - 150, width: 180, height: 180 } });
    // writing keeps the title inside and adds the toolbar below
    await frame(p, ids.Short);
    await hover(p, ids.Short);
    await slot(p, ids.Short).locator(".note-rendered").dblclick();
    await expect(slot(p, ids.Short).locator(".rich-bar")).toBeVisible();
    await settle(p, 500);
    await p.screenshot({ path: `${RISE_SHOTS}/11_note-writing-${tone}.png` });
    await p.keyboard.press("Escape");
    await p.mouse.click(30, 450);
    // the chat card with its bar visible, then without its paper
    await frame(p, ids.Talk);
    await selectCard(slot(p, ids.Talk));
    await settle(p, 300);
    await p.screenshot({ path: `${RISE_SHOTS}/12_chat-bar-risen-${tone}.png` });
    await slot(p, ids.Talk).locator("[data-chat-card-bare]").click();
    await expect(slot(p, ids.Talk).locator(".frame-card")).toHaveClass(/is-bare/);
    await settle(p, 400);
    await p.screenshot({ path: `${RISE_SHOTS}/13_chat-bare-hovered-${tone}.png` });
    await letGo(p, ids.Talk);
    await leave(p);
    await p.screenshot({ path: `${RISE_SHOTS}/14_chat-bare-at-rest-${tone}.png` });
    await selectCard(slot(p, ids.Talk));
    await slot(p, ids.Talk).locator("[data-chat-card-bare]").click();
    await expect(slot(p, ids.Talk).locator(".frame-card")).not.toHaveClass(/is-bare/);
    await leave(p);
    const kumo = await find(p, "Kumo");
    if (kumo) {
      await frame(p, kumo);
      await removeCard(p, kumo);
      await expect(slot(p, kumo).locator(".frame-confirm")).toBeVisible();
      await settle(p, 400);
      await p.screenshot({ path: `${SHOTS}/12_remove-asks-${tone}.png` });
      await p.keyboard.press("Escape");
    }

    // The design page loads the models as they enter view. Finish the note checks before visiting CAD.
    p.setDefaultTimeout(30_000);
    // (the cards' chapter alone, here and close up: the whole library is some 77,000 elements, and a slow runner spent
    // over 30 s drawing it)
    await p.goto("/#/design/cards");
    const demo = p.locator("[data-card-chrome]");
    await expect(demo).toBeAttached({ timeout: 30_000 });
    await demo.scrollIntoViewIfNeeded();
    // Ten titled cards, including two being resized, and two table specimens.
    await expect(demo.locator(".frame-anchor")).toHaveCount(10);
    await expect(demo.locator(".frame-anchor.bar-rise")).toHaveCount(10);
    // the specimens wear the real classes: nothing in any card has moved for its bar
    expect(await demo.locator(".frame-anchor .note-inner, .frame-anchor .panel-inner").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().y - el.closest(".frame-card")!.getBoundingClientRect().y)))).toEqual(Array(10).fill(HEADER_HEIGHT + 1));
    // the bar inside the card, and the toolbar under it
    const held = demo.locator("[data-carrier-demo] .frame-anchor");
    const [hb, hc] = [(await held.locator(".frame-header").boundingBox())!, (await held.locator(".frame-card").boundingBox())!];
    near(hb.height, HEADER_HEIGHT, 0.75);
    // One pixel of paper on either side of the reserved row.
    near(hb.y, hc.y + 1, 0.75);
    near(hb.width, hc.width - 2, 0.75);
    const tb = (await demo.locator(".rich-bar-slot.is-under .rich-bar").boundingBox())!;
    near(tb.height, 40, 0.75);
    const button = await held.locator(".card-pill [data-card-more]").evaluate((el) => el.clientHeight);
    expect(button).toBe(30);
    await expect(demo.locator(".frame-header button, .table-header button")).toHaveCount(0);
    const buttons = demo.locator(".ctx-active > .card-pill [data-card-more]");
    await expect(buttons.first()).toBeVisible();
    for (const more of await buttons.all()) expect(await more.evaluate(el => el.clientHeight)).toBe(button);
    await expect(demo.locator('[data-carrier-table="rest"] .card-pill')).toBeHidden();
    await expect(demo.locator('[data-carrier-table="forward"] .card-pill')).toBeVisible();
    await settle(p, 500);
    await demo.screenshot({ path: `${SHOTS}/20_design-${tone}.png` });
    await demo.locator("[data-carrier-demo]").scrollIntoViewIfNeeded();
    await p.mouse.move(4, 4);
    await settle(p, 300);
    await p.screenshot({ path: `${CARRIER_SHOTS}/10_design-carrier-and-section-${tone}.png` });
    await demo.screenshot({ path: `${RISE_SHOTS}/20_design-${tone}.png` });
    // the live one: the pointer on it, and the note still where it was
    const live = demo.locator(".frame-anchor").first();
    await live.hover();
    await settle(p, 600);
    expect(await live.locator(".note-inner").evaluate((el) => Math.round(el.getBoundingClientRect().y - el.closest(".frame-card")!.getBoundingClientRect().y))).toBe(HEADER_HEIGHT + 1);
    await expect(live.locator(".card-pill")).toBeHidden();
    await expect(held.locator(".card-pill")).toBeVisible();
    await demo.screenshot({ path: `${SHOTS}/21_design-live-hovered-${tone}.png` });
    // In the note chapter the bar sits inside the note and the writing tools open below it.
    const notes = p.locator(".adapt-row.note-demo");
    if (await notes.count()) {
      await notes.scrollIntoViewIfNeeded();
      await settle(p, 300);
      await notes.screenshot({ path: `${RISE_SHOTS}/22_design-note-${tone}.png`, timeout: 30_000 });
    }
    const chats = demo.locator(".is-chat-demo");
    await chats.first().scrollIntoViewIfNeeded();
    await settle(p, 300);
    for (let i = 0; i < 2; i++) await chats.nth(i).screenshot({ path: `${RISE_SHOTS}/23_design-chat-${i ? "bare" : "paper"}-${tone}.png` });

    // and a CAD card with its bar and its tray out, and its part in each look
    const cad = p.locator("[data-cad-looks]");
    // Cuts need the model's measurements, loaded as the card enters the viewport.
    const cards = cad.locator("[data-cad-demo]");
    await expect(cards).toHaveCount(6);
    for (const cell of await cards.all()) {
      await cell.scrollIntoViewIfNeeded();
      await expect(cell.locator(".cad-stage img")).toHaveCount(1, { timeout: 30_000 });
      await expect(cell.locator(".frame-tray .tray-line")).toHaveCount(1);
      await expect(cell.locator(".frame-header")).toHaveCSS("height", `${hb.height}px`);
      await expect(cell.locator(".frame-tray")).toHaveCSS("height", `${tb.height}px`);
    }
    await expect(cad.locator("[data-cad-cut]")).toHaveCount(2);
    await expect(cad.locator("[data-cad-pen]")).toHaveCount(2);
    for (const width of [260, 560]) {
      await expect(cad.locator(`[data-cad-demo="design-cad-${width}"] [data-tray-act]`)).toHaveCount(3);
    }
    // (a specimen's part is drawn once it comes near the screen, 2026-12-11 f36718d4: each look is brought there)
    await expect(cad.locator(".cad-look-still")).toHaveCount(4);
    for (let i = 0; i < 4; i++) await cad.locator(".cad-look-still").nth(i).scrollIntoViewIfNeeded();
    await expect(cad.locator(".cad-look-still img")).toHaveCount(4);
    await cad.screenshot({ path: `${TRAY_SHOTS}/10_design-cad-${tone}.png` });
    await c.close();

    // close up (3×): the corner with the pointer on the card, then under the pointer; and the scroll line
    const z = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme, deviceScaleFactor: 3 });
    await z.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada Test", email: "ada@normal.dev" } });
    const q = await z.newPage();
    q.setDefaultTimeout(30_000);
    await q.goto("/#/design/cards");
    const one = q.locator("[data-card-chrome] .frame-anchor").first();
    await expect(one).toBeAttached({ timeout: 30_000 });
    await one.scrollIntoViewIfNeeded();
    await one.hover();
    await settle(q, 600);
    const cb = (await one.locator(".frame-card").boundingBox())!;
    const corner = { x: cb.x + cb.width - 56, y: cb.y + cb.height - 56, width: 72, height: 72 };
    await q.screenshot({ path: `${SHOTS}/22_corner-close-up-${tone}.png`, clip: corner });
    await q.mouse.move(cb.x + cb.width - 6, cb.y + cb.height - 6, { steps: 3 });
    await settle(q, 300);
    await q.screenshot({ path: `${SHOTS}/23_corner-under-the-pointer-${tone}.png`, clip: corner });
    await q.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
    await settle(q, 300);
    await q.screenshot({ path: `${SHOTS}/24_scroll-line-close-up-${tone}.png`, clip: { x: cb.x + cb.width - 56, y: cb.y + 30, width: 72, height: 110 } });
    await z.close();
  });
}
