/**
 * A game's art on a grid (docs/art-books.md), against a made-up art book that answers the contract: made-up drawings,
 * nothing of a game's. An admin connects it in Settings → Places and opens its grid to everyone; the art lies there, a
 * section a kind; each answer goes from the card's pill to the book under the person's name and shows for the second
 * person at once; a note is said (a stand-in for the browser's speech recognition: no microphone here); several are
 * collected and answered together; an answer given in the game, new art and a new version arrive by themselves.
 */

import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer, type Server, type ServerResponse } from "node:http";
import { ART_BOOKS, type ArtItem } from "@foundation/protocol";
import { person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-25_art-books";
const GRID = ART_BOOKS.wildchild.grid;
test.describe.configure({ mode: "serial" });

// ---------- the made-up book ----------

const HARBOUR = readFileSync("src/art/demo/harbour.svg");
const TOWER = readFileSync("src/art/demo/tower.svg");
const FILM = readFileSync("src/design/loop-specimen.webm");

/** a box, as the smallest whole GLB */
function box(): Buffer {
  const at = new Float32Array([-1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1]);
  const by = new Uint16Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 2, 3, 7, 2, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3]);
  const bin = Buffer.concat([Buffer.from(at.buffer), Buffer.from(by.buffer)]);
  let json = JSON.stringify({ asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], buffers: [{ byteLength: bin.length }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: at.byteLength }, { buffer: 0, byteOffset: at.byteLength, byteLength: by.byteLength }], accessors: [{ bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-1, -1, -1], max: [1, 1, 1] }, { bufferView: 1, componentType: 5123, count: 36, type: "SCALAR" }] });
  json = json.padEnd(Math.ceil(json.length / 4) * 4);
  const part = (kind: number, body: Buffer) => Buffer.concat([Buffer.from(new Uint32Array([body.length, kind]).buffer), body]);
  const body = Buffer.concat([part(0x4e4f534a, Buffer.from(json)), part(0x004e4942, bin)]);
  return Buffer.concat([Buffer.from(new Uint32Array([0x46546c67, 2, body.length + 12]).buffer), body]);
}

const items = new Map<string, ArtItem>();
const files = new Map<string, Buffer>();
const heard = new Set<ServerResponse>();
const tell = () => heard.forEach((r) => r.write("event: changed\ndata: {}\n\n"));
function draw(id: string, title: string, file: Buffer, more: Partial<ArtItem> = {}) {
  items.set(id, { id, kind: "picture", title, say: "", group: "", made: new Date(Date.UTC(2026, 0, 1, 0, items.size)).toISOString(), v: "1", no: "", type: "image/svg+xml", size: file.length, small: false, verdict: "", note: "", by: "", at: "", ...more });
  files.set(id, file);
}
let book: Server;
let address = "";

test.beforeAll(async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const names = ["Quay at noon", "The low road", "Boathouse", "Lantern stair", "Salt store", "Net loft", "Harbour at first light", "Watchtower"];
  names.forEach((n, i) => draw(`p${i}`, n, i % 2 ? TOWER : HARBOUR, { say: i === 7 ? "The keeper sees the boats before they see him." : "" }));
  draw("film", "Walking the quay", FILM, { kind: "film", type: "video/webm" });
  draw("crate", "Crate", box(), { kind: "model", type: "model/gltf-binary" });
  book = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://x");
    const [, , , , what, id, part] = url.pathname.split("/").map(decodeURIComponent);
    const send = (value: unknown, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (!what) return void send({ contract: 1, book: "wildchild", redraw: "Queues it in the made-up book. Nothing paints here." });
    if (what === "events") {
      res.writeHead(200, { "content-type": "text/event-stream" }).write(": here\n\n");
      heard.add(res);
      return void res.on("close", () => heard.delete(res));
    }
    if (!id) return void send({ items: [...items.values()] });
    const item = items.get(id);
    if (!item) return void send({ error: "Nothing by that name." }, 404);
    if (part === "file") {
      const body = files.get(id)!;
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
      const [from, to] = [Number(m?.[1] ?? 0), m?.[2] ? Number(m[2]) : body.length - 1];
      return void res.writeHead(m ? 206 : 200, { "content-type": item.type, "content-length": to - from + 1, ...(m && { "content-range": `bytes ${from}-${to}/${body.length}` }) }).end(body.subarray(from, to + 1));
    }
    let raw = "";
    for await (const c of req) raw += c;
    const said = JSON.parse(raw) as { by: string; verdict?: ArtItem["verdict"]; note?: string };
    if (said.verdict !== undefined) Object.assign(item, { verdict: said.verdict, by: said.by, at: new Date().toISOString() });
    if (said.note) item.note = [item.note, `${said.by}: ${said.note}`].filter(Boolean).join("\n\n");
    send({ item });
  });
  await new Promise<void>((ok) => book.listen(0, "127.0.0.1", ok));
  address = `http://127.0.0.1:${(book.address() as { port: number }).port}`;
  josh = await person(browser, "Josh", "admin@normal.dev");
  ada = await person(browser, "Ada Test", "ada@normal.dev");
});
test.afterAll(async () => {
  await josh?.context.close();
  await ada?.context.close();
  book?.closeAllConnections();
  book?.close();
});

// ---------- two people ----------

let josh: { context: BrowserContext; page: Page };
let ada: { context: BrowserContext; page: Page };
type Panel = { id: string; panel: string; source?: string; sectionId: string; bornAt: number };
type St = { getState(): { panels: Record<string, Panel> }; setState(p: object): void };
const snap = (p: Page, t: { kind: "section" | "object" | "all"; id?: string }) => p.evaluate((x) => (window as unknown as { __foundation: St }).__foundation.setState({ snapRequest: { ...x, nonce: Math.random() } }), t);
const first = (p: Page) => p.evaluate(() => Object.values((window as unknown as { __foundation: St }).__foundation.getState().panels).filter((x) => x.sectionId === "art-picture").sort((a, b) => a.bornAt - b.bornAt)[0]?.source);
const card = (p: Page, id: string) => p.locator(`.art[data-artcard="${id}"]`);
const shot = (p: Page, name: string) => p.screenshot({ path: `${SHOTS}/${name}.jpg`, type: "jpeg", quality: 80 });
const show = async (p: Page, id: string) => {
  await snap(p, { kind: "object", id: `art-wildchild-${id}` });
  await settle(p, 1100);
};
const select = async (p: Page, id: string) => {
  await show(p, id);
  await card(p, id).locator(".art-about").click();
};
const act = (p: Page, what: string) => p.locator(`.card-pill [data-art-act="${what}"]`).click();

test("an admin connects the book in Settings and opens its grid to everyone", async () => {
  const { page } = josh;
  await page.goto("/#/settings/places");
  const row = page.locator('[data-art-book="wildchild"]');
  await row.locator("[data-art-book-address]").fill("http://192.168.0.4:4317");
  await row.locator("[data-art-book-connect]").click();
  await expect(row.locator('[role="alert"]')).toContainText("a port on this computer");
  await row.locator("[data-art-book-address]").fill(address);
  await row.locator("[data-art-book-connect]").click();
  await expect(row).toHaveAttribute("data-art-book-state", "live");
  expect((await ada.context.request.get("/api/art/books/wildchild/items")).status(), "not open to others yet").toBe(404);
  await row.locator("[data-art-book-everyone]").click();
  await expect.poll(async () => (await ada.context.request.get("/api/art/books/wildchild/items")).status()).toBe(200);
  await settle(page, 400);
  await shot(page, "01_settings-places-night");
  await row.locator("[data-art-book-open]").click();
  await expect(card(page, "p7")).toBeAttached({ timeout: 15_000 });
  await ada.page.goto(`/?board=${GRID}`);
  await waitLive(ada.page);
  await expect(card(ada.page, "p7")).toBeAttached();
  await snap(page, { kind: "all" });
  await settle(page, 2500);
  await shot(page, "02_the-grid-night");
});

test("a verdict and a note go to the book under the person's name, and the other person sees them", async () => {
  const { page } = josh;
  await select(page, "p7");
  await act(page, "approve");
  await expect(card(ada.page, "p7")).toHaveAttribute("data-artcard-verdict", "approved");
  expect(items.get("p7")).toMatchObject({ verdict: "approved", by: "Josh" });
  await act(page, "note");
  await card(page, "p7").locator("[data-art-say]").fill("Keep the tower low.");
  await shot(page, "03_a-note-night");
  await card(page, "p7").locator("[data-art-send]").click();
  await expect(card(ada.page, "p7").locator(".art-note")).toHaveText("Josh: Keep the tower low.");
  // pressed again, it is taken back
  await act(page, "approve");
  await expect(card(ada.page, "p7")).toHaveAttribute("data-artcard-verdict", "");
  await act(page, "disapprove");
  await expect(card(ada.page, "p7").locator(".art-verdict")).toContainText("Disapproved · Josh");
});

test("a note is said: the words wait in the line, and are sent by a press", async () => {
  const { page } = ada;
  await page.evaluate(() => {
    class Heard {
      onresult?: (e: unknown) => void;
      onend?: () => void;
      start() {
        setTimeout(() => this.onresult?.({ results: [[{ transcript: "more rope on the quay" }]] }), 100);
        setTimeout(() => this.onend?.(), 300);
      }
      stop() {}
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Heard, webkitSpeechRecognition: Heard });
  });
  await select(page, "p6");
  await act(page, "note");
  await card(page, "p6").locator("[data-art-mic]").click();
  await expect(card(page, "p6").locator("[data-art-say]")).toHaveValue("more rope on the quay");
  await expect(card(page, "p6").locator("[data-art-send]")).toBeEnabled();
  expect(items.get("p6")!.note, "nothing is sent by listening").toBe("");
  await card(page, "p6").locator("[data-art-send]").click();
  await expect.poll(() => items.get("p6")!.note).toBe("Ada Test: more rope on the quay");
});

test("a picture, a film and an object are collected and answered together; a redraw is a request", async () => {
  const { page } = josh;
  await select(page, "film");
  await card(page, "film").locator("[data-artcard-play]").click();
  await expect.poll(() => card(page, "film").locator("video").evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
  await act(page, "collect");
  await select(page, "crate");
  await expect(card(page, "crate").locator(".cad-stage img, .cad-stage canvas").first()).toBeVisible({ timeout: 15_000 });
  await act(page, "collect");
  // Shift-press adds one without the pill
  await show(page, "p6");
  await card(page, "p6").locator(".art-about").click({ modifiers: ["Shift"] });
  const group = page.locator('[data-art-group="3"]');
  await group.locator("[data-art-say]").fill("Same evening light on all of these.");
  await shot(page, "04_three-collected-night");
  await group.locator('[data-art-all="redraw"]').click();
  await expect(page.locator("[data-art-group]")).toHaveCount(0);
  for (const id of ["film", "crate", "p6"]) {
    expect(items.get(id)).toMatchObject({ verdict: "redraw", by: "Josh" });
    expect(items.get(id)!.note).toContain("Josh: Same evening light");
    await expect(card(ada.page, id)).toHaveAttribute("data-artcard-verdict", "redraw");
  }
  await select(page, "p5");
  await act(page, "redraw");
  await expect(card(page, "p5").locator(".art-say-about")).toContainText("Nothing paints here");
  expect(items.get("p5")!.verdict, "asked only once it is sent").toBe("");
});

test("an answer given in the game, new art and a new version arrive by themselves", async () => {
  Object.assign(items.get("p4")!, { verdict: "approved", by: "", at: new Date().toISOString() });
  draw("fresh", "Fog coming in", HARBOUR);
  tell();
  for (const p of [josh.page, ada.page]) {
    await expect(card(p, "p4")).toHaveAttribute("data-artcard-verdict", "approved");
    await expect(card(p, "fresh")).toBeAttached();
    await expect.poll(() => first(p)).toBe("wildchild/fresh");
  }
  await show(josh.page, "fresh");
  await expect(card(josh.page, "fresh").locator(".art-flag")).toHaveText("New");
  // drawn again: the same card, at the top, waiting for a verdict
  Object.assign(items.get("p6")!, { v: "2", verdict: "", by: "", note: "", type: "image/svg+xml" });
  files.set("p6", TOWER);
  tell();
  await expect(card(josh.page, "p6")).toHaveAttribute("data-artcard-v", "2");
  await expect.poll(() => first(josh.page)).toBe("wildchild/p6");
  await expect(josh.page.locator('.art[data-artcard="p6"]')).toHaveCount(1);
  await snap(josh.page, { kind: "section", id: "art-picture" });
  await settle(josh.page, 1500);
  await shot(josh.page, "05_new-art-night");
});

test("full screen has the same actions in words; a viewer has none; by day", async () => {
  const { page } = josh;
  await page.evaluate(() => localStorage.setItem("foundation-night", "0"));
  await page.reload();
  await waitLive(page);
  await expect(card(page, "p7")).toBeAttached();
  await snap(page, { kind: "all" });
  await settle(page, 2500);
  await shot(page, "06_the-grid-day");
  await select(page, "p7");
  await page.locator(".card-pill button").last().click();
  await expect(page.locator(".art-acts [data-art-act]")).toHaveCount(5);
  await settle(page, 900);
  await shot(page, "07_full-screen-day");
  await page.keyboard.press("Escape");
  const people = (await (await josh.context.request.get(`/api/boards/${GRID}/people`)).json()).people as Array<{ id: string; email: string }>;
  await josh.context.request.post(`/api/boards/${GRID}/people`, { data: { userId: people.find((p) => p.email === "ada@normal.dev")!.id, role: "viewer" } });
  await ada.page.reload();
  await waitLive(ada.page);
  await select(ada.page, "p3");
  await expect(ada.page.locator(".card-pill")).toBeVisible();
  await expect(ada.page.locator("[data-art-act]")).toHaveCount(0);
});

test("on a paired screen in the room the grid is live too, and the screen can only look", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const wall = await ctx.newPage();
  await wall.goto("/#/screen");
  const code = ((await wall.locator(".screen-code").textContent()) ?? "").replace(/\s/g, "");
  const press = async (path: string, data: object) => {
    const r = await josh.context.request.post(path, { data });
    expect(r.ok(), `${path}: ${r.status()}`).toBe(true);
    return r.json();
  };
  await press("/api/screens/pair", { code, name: "Review wall", kind: "vibe_board" });
  const { screens } = await (await josh.context.request.get("/api/screens")).json();
  await press(`/api/screens/${screens[0].id}/show`, { board: GRID });
  await expect(card(wall, "p5")).toBeAttached({ timeout: 20_000 });
  await expect(wall.locator(".art img").first()).toBeVisible({ timeout: 20_000 });
  await expect(card(wall, "p5")).not.toHaveClass(/is-approved/);
  await press("/api/art/books/wildchild/answers", { items: [{ id: "p5", v: items.get("p5")!.v }], verdict: "approved", request_id: "wall-1" });
  await expect(card(wall, "p5")).toHaveClass(/is-approved/);
  await expect(wall.locator("[data-art-act]")).toHaveCount(0);
  await settle(wall, 2500);
  await shot(wall, "08_on-a-screen-in-the-room");
  expect((await ctx.request.get("/api/art/books")).status(), "not the list of books").toBe(403);
  expect((await ctx.request.post("/api/art/books/wildchild/answers", { data: { items: [{ id: "p5", v: "1" }], verdict: "", request_id: "wall-2" } })).ok()).toBe(false);
  await ctx.close();
});
