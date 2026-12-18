/**
 * Who and what on the timeline (2026-12-12, Josh: "smaller version of the assets that are created in the timeline or
 * icons … people who show up and collaborate … options and icons that allow you to change the timeline features, at
 * least providing them more padding", and "the timeline replays their creation and interactions with the grid and
 * sections as well"), in a real browser against the real server:
 *
 *  - the design page draws the band with faces, made-chips and the deck (replay, step, play), day and night, 2×;
 *  - on a fresh grid a person (with a photo) and an agent (a bearer, `?as=Wren`) each add cards in two sections; the
 *    band shows both faces and a chip for each card made (the picture's own thumbnail); the roll-over names the card
 *    and who made it, with their face;
 *  - Step goes to the change before; Replay from the start draws the grid being built: the first section's cards
 *    arrive before the second section is there, then its cards, card by card.
 *
 * Evidence: docs/evidence/2026-12-12_timeline-faces/.
 */

import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, frame, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-12_timeline-faces";

test.describe.configure({ mode: "serial" });

let board = "";
let sec1 = "";
let bench = "";

type W = { __timeline: { get(k: string): { head: { t: number | null; playing: boolean }; slice: { events: Array<{ kind: string; at: number; object?: string; section: string | null; actor: { kind: string; name: string } }> } | null } | null } };
const tlEvents = (p: Page) => p.evaluate(() => (window as unknown as W).__timeline.get("grid")?.slice?.events ?? []);
const head = (p: Page) => p.evaluate(() => {
  const h = (window as unknown as W).__timeline.get("grid")?.head;
  return { t: h?.t ?? null, playing: !!h?.playing };
});

/** a portrait, drawn: a coloured ground and a head and shoulders */
const portrait = (page: Page, hue: number) =>
  page.evaluate((hue) => {
    const c = document.createElement("canvas");
    c.width = c.height = 240;
    const g = c.getContext("2d")!;
    g.fillStyle = `hsl(${hue} 40% 70%)`;
    g.fillRect(0, 0, 240, 240);
    g.fillStyle = `hsl(${hue} 30% 32%)`;
    g.beginPath();
    g.arc(120, 96, 46, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.ellipse(120, 236, 92, 76, 0, 0, Math.PI * 2);
    g.fill();
    return c.toDataURL("image/png").split(",")[1];
  }, hue);

/** a picture to put on the grid: a printed part on a bench, drawn */
const picture = (page: Page) =>
  page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 320;
    const g = c.getContext("2d")!;
    g.fillStyle = "hsl(32 30% 82%)";
    g.fillRect(0, 0, 480, 320);
    g.fillStyle = "hsl(200 45% 42%)";
    g.beginPath();
    g.arc(240, 160, 110, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "hsl(32 30% 82%)";
    g.beginPath();
    g.arc(240, 160, 46, 0, Math.PI * 2);
    g.fill();
    return c.toDataURL("image/png").split(",")[1];
  });

test("the design page draws faces, what was made and the deck, day and night", async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  for (const scheme of ["light", "dark"] as const) {
    const day = scheme === "light" ? "day" : "night";
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme, deviceScaleFactor: 2 });
    await context.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada Test", email: "ada@normal.dev" } });
    const p = await context.newPage();
    await p.goto("/#/design/floor");
    const band = p.locator("[data-tl-demo] [data-tl-band]").first();
    await band.scrollIntoViewIfNeeded();
    await expect(band.locator('[data-tl-face="person"]').first()).toBeVisible();
    await expect(band.locator('[data-tl-face="agent"]').first()).toBeVisible();
    await expect(band.locator('[data-tl-face="agent"] [data-figure-form="figure"] img').first()).toBeVisible();
    await expect(band.locator('.tl-name svg')).toHaveCount(6);
    await expect(band.locator('[data-tl-made-glyph="picture"] img').first()).toBeVisible();
    expect(await band.locator("[data-tl-made]").count()).toBeGreaterThanOrEqual(6);
    for (const g of ["note", "table", "picture", "chat"]) await expect(band.locator(`[data-tl-made-glyph="${g}"]`).first()).toBeVisible();
    await expect(band.locator("[data-tl-replay]")).toBeVisible();
    await expect(band.locator('[data-tl-step="back"]')).toBeVisible();
    await expect(band.locator('[data-tl-step="next"]')).toBeVisible();
    // the deck's targets: 28 px, play 30
    for (const sel of ["[data-tl-replay]", '[data-tl-step="back"]', "[data-tl-close]"]) expect((await band.locator(sel).boundingBox())!.height).toBeGreaterThanOrEqual(28);
    expect((await band.locator("[data-tl-play]").boundingBox())!.height).toBeGreaterThanOrEqual(30);
    // no two faces on top of each other in a lane
    const boxes = await band.locator("[data-tl-face]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, w: r.width })));
    for (const a of boxes) for (const b of boxes) if (a !== b && Math.abs(a.y - b.y) < 2) expect(Math.abs(a.x - b.x) >= a.w - 0.5, `faces at ${a.x} and ${b.x}`).toBe(true);
    await settle(p, 500);
    await band.screenshot({ path: `${SHOTS}/01_design-band-${day}.png` });
    await band.locator("[data-tl-transport]").screenshot({ path: `${SHOTS}/02_transport-2x-${day}.png` });
    await band.locator("[data-tl-lanes]").screenshot({ path: `${SHOTS}/03_lanes-2x-${day}.png` });
    // the roll-over of a card that was made: the card bigger, its name, who made it with their face
    const chip = band.locator('[data-tl-made-glyph="table"]').first();
    const cb = (await chip.boundingBox())!;
    await p.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2);
    const tip = band.locator("[data-tl-tip]");
    await expect(tip).toBeVisible();
    await expect(tip.locator(".tl-tip-made-name")).not.toBeEmpty();
    await expect(tip.locator(".tl-tip-who .face, .tl-tip-who .chat-figure")).toHaveCount(1);
    await settle(p, 200);
    const bb = (await band.boundingBox())!;
    await p.screenshot({ path: `${SHOTS}/04_tip-made-2x-${day}.png`, clip: { x: bb.x, y: bb.y, width: bb.width * 0.75, height: bb.height + 40 } });
    // a face's roll-over
    const face = band.locator('[data-tl-face="agent"]').first();
    const fb = (await face.boundingBox())!;
    await p.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
    await expect(tip).toBeVisible();
    await p.mouse.move(10, 10);
    await p.locator(".tldemo-moment").screenshot({ path: `${SHOTS}/05_moment-2x-${day}.png` });
    await context.close();
  }
});

async function signedIn(browser: Browser, scheme: "dark" | "light"): Promise<{ context: BrowserContext; page: Page }> {
  const a = await person(browser, "Ada Rowe", "ada-faces@normal.dev", "company", { colorScheme: scheme, deviceScaleFactor: 2 });
  await a.context.addInitScript(() => localStorage.setItem("foundation-floor", JSON.stringify({ pane: false, tabs: [], tab: null, search: false })));
  return a;
}

test("a person and an agent build a grid: both faces, what each made, and Replay builds it again section by section", async ({ browser }) => {
  test.setTimeout(240_000);
  const { context, page: p } = await signedIn(browser, "dark");
  const photo = await context.request.post(`${CLIENT}/api/me/photo`, { headers: { "content-type": "image/png" }, data: Buffer.from(await portrait(p, 24), "base64") });
  expect(photo.ok(), await photo.text()).toBe(true);
  const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Faces ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  await p.goto(`/?board=${board}`);
  await waitLive(p);
  sec1 = await p.evaluate(() => Object.values((window as unknown as { __foundation: { getState(): { sections: Record<string, { id: string }> } } }).__foundation.getState().sections)[0].id);
  const token = ((await (await context.request.post(`${CLIENT}/api/agent/token`)).json()) as { token: string }).token;
  const tool = async (name: string, data: object, as?: string) => {
    const r = await context.request.post(`${CLIENT}/api/boards/${board}/tools/${name}${as ? `?as=${as}` : ""}`, { data, headers: as ? { authorization: `Bearer ${token}` } : {} });
    expect(r.ok(), await r.text()).toBe(true);
    return ((await r.json()) as { result: { id: string } }).result;
  };
  const up = async (name: string, mime: string, body: Buffer | string) => {
    const r = await context.request.post(`${CLIENT}/api/files?board=${board}&name=${encodeURIComponent(name)}`, { data: body, headers: { "content-type": mime } });
    expect(r.ok(), await r.text()).toBe(true);
    return ((await r.json()) as { file: { id: string } }).file.id;
  };
  // the history keeps changes in bursts of 2 s: each step kept apart
  await settle(p, 2500);
  await tool("add_note", { section: sec1, title: "Brief", markdown: "# Fan shroud\n\n- wall 2 mm\n- PETG" });
  await settle(p, 2600);
  await tool("place_file", { file: await up("printed-shroud.png", "image/png", Buffer.from(await picture(p), "base64")), section: sec1 });
  await settle(p, 2600);
  bench = (await tool("add_section", { name: "Bench" }, "Wren")).id;
  await settle(p, 2600);
  await tool("add_table", { section: bench, name: "Rig results", columns: ["Run", "Root mm", "Holds"], rows: [["1", 2, "no"], ["2", 3, "yes"]] }, "Wren");
  await settle(p, 2600);
  await tool("add_note", { section: bench, title: "Wren's check", markdown: "Clearance to the blade tip holds at **1.5 mm**." }, "Wren");
  await settle(p, 2600);
  const v = (x: number, y: number, z: number) => `vertex ${x} ${y} ${z}`;
  const tri = `facet normal 0 0 1\nouter loop\n${v(0, 0, 0)}\n${v(20, 0, 0)}\n${v(0, 20, 0)}\nendloop\nendfacet`;
  await tool("place_file", { file: await up("shroud-revD.stl", "model/stl", `solid s\n${tri}\nendsolid s\n`), section: bench });
  await settle(p, 3000);

  // the band: both faces, a chip for each card made
  await frame(p, "all");
  await p.mouse.move(4, 450);
  await p.keyboard.press("h");
  const band = p.locator("[data-tl-band]");
  await expect(band).toBeVisible();
  const track = p.locator('[data-tl-track="grid"]');
  await expect.poll(async () => (await tlEvents(p)).filter((e) => e.kind === "card.add").length, { timeout: 20_000 }).toBeGreaterThanOrEqual(5);
  await expect(band.locator('[data-tl-face="person"]').first()).toBeVisible({ timeout: 10_000 });
  await expect(band.locator('[data-tl-face="agent"]').first()).toBeVisible();
  await expect(band.locator(".face.is-person.has-photo").first()).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => band.locator("[data-tl-made]").count()).toBeGreaterThanOrEqual(5);
  await expect(track.locator('[data-tl-made-glyph="picture"] img')).toBeVisible({ timeout: 10_000 });
  await expect(band.locator('[data-tl-moment] [data-tl-made-glyph="picture"] img')).toBeVisible();
  await expect(track.locator('[data-tl-made-glyph="table"]')).toHaveClass(/is-agent/);
  await expect(track.locator('[data-tl-made-glyph="cad"]')).toBeVisible();
  await settle(p, 600);
  await band.screenshot({ path: `${SHOTS}/10_grid-band-faces-night.png` });
  // the roll-over on the table Wren made: its name, Wren's face
  const tb = (await track.locator('[data-tl-made-glyph="table"]').boundingBox())!;
  await p.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2);
  const tip = band.locator("[data-tl-tip]");
  await expect(tip).toContainText("Rig results");
  // who did it is the session's to say (an agent's bearer), never the name the request claims (?as=Wren)
  await expect(tip).toContainText("agent");
  await expect(tip.locator(".tl-tip-who .chat-figure")).toHaveCount(1);
  await settle(p, 200);
  await band.screenshot({ path: `${SHOTS}/11_grid-tip-agent-table-night.png` });
  await p.mouse.move(4, 450);

  // Step back from now: the last change; again, the one before
  const adds = (await tlEvents(p)).filter((e) => e.kind === "card.add").sort((a, b) => a.at - b.at);
  const all = (await tlEvents(p)).map((e) => e.at).sort((a, b) => a - b);
  await band.locator('[data-tl-step="back"]').click();
  expect((await head(p)).t).toBe(all[all.length - 1]);
  await band.locator('[data-tl-step="next"]').click();
  expect((await head(p)).t).toBeNull();

  // Replay from the start, at 4×: the first section's cards arrive, then Bench appears and fills, card by card
  await band.locator(".tl-speed", { hasText: "4×" }).click();
  await band.locator("[data-tl-replay]").click();
  const samples: Array<{ t: number | null; a: number; b: number; absent: boolean }> = [];
  let shotA = false;
  let shotB = false;
  for (let i = 0; i < 400; i++) {
    const s = await p.evaluate(([s1, s2]) => ({
      a: document.querySelectorAll(`[data-tl-past="${s1}"] [data-rp-card]`).length,
      b: document.querySelectorAll(`[data-tl-past="${s2}"] [data-rp-card]`).length,
      absent: !!document.querySelector(`[data-tl-past="${s2}"] [data-tl-absent]`),
    }), [sec1, bench] as const);
    const h = await head(p);
    samples.push({ t: h.t, ...s });
    if (!shotA && s.a >= 1 && s.b === 0) {
      shotA = true;
      await p.screenshot({ path: `${SHOTS}/12_replay-first-section-night.png` });
    }
    if (!shotB && s.b >= 1) {
      shotB = true;
      await p.screenshot({ path: `${SHOTS}/13_replay-bench-filling-night.png` });
    }
    if (!h.playing && i > 3) break;
    await p.waitForTimeout(120);
  }
  console.log(`replay: ${samples.length} samples; ${samples.map((s) => `${s.a}/${s.b}`).filter((x, i, xs) => xs[i - 1] !== x).join(" → ")}`);
  expect(samples[0].a, "the replay starts before anything was made").toBe(0);
  expect(samples.some((s) => s.a >= 1 && s.b === 0), "the first section fills before Bench has a card").toBe(true);
  expect(samples.some((s) => s.absent), "Bench wasn't there at the start").toBe(true);
  const last = samples[samples.length - 1];
  expect(last.a).toBe(2);
  expect(last.b).toBe(3);
  for (let i = 1; i < samples.length; i++) expect(samples[i].a + samples[i].b).toBeGreaterThanOrEqual(samples[i - 1].a + samples[i - 1].b);
  // the made-chips arrive with the head: the last one rests faint until the head reaches it
  void adds;
  await context.close();
});

test("day: the band with both faces, and a replay half way", async ({ browser }) => {
  const { context, page: p } = await signedIn(browser, "light");
  await p.goto(`/?board=${board}`);
  await waitLive(p);
  await frame(p, "all");
  await p.mouse.move(4, 450);
  await p.keyboard.press("h");
  const band = p.locator("[data-tl-band]");
  await expect(band.locator('[data-tl-face="agent"]').first()).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => band.locator("[data-tl-made]").count()).toBeGreaterThanOrEqual(5);
  await settle(p, 600);
  await band.screenshot({ path: `${SHOTS}/10_grid-band-faces-day.png` });
  // half way through: Bench's table is there, the note and the model not yet; their chips rest faint
  const adds = (await tlEvents(p)).filter((e) => e.kind === "card.add").sort((a, b) => a.at - b.at);
  const t = adds[2].at + (adds[3].at - adds[2].at) / 2;
  await p.locator('[data-tl-track="grid"]').focus();
  await p.evaluate((t) => (window as unknown as { __timeline: { get(k: string): { head: { seek(t: number): void } } } }).__timeline.get("grid").head.seek(t), t);
  await expect(p.locator(`[data-tl-past="${bench}"] [data-rp-card]`)).toHaveCount(1, { timeout: 8000 });
  await expect(band.locator("[data-tl-made].is-later")).toHaveCount(2);
  await settle(p, 500);
  await p.screenshot({ path: `${SHOTS}/14_replay-half-way-day.png` });
  await band.screenshot({ path: `${SHOTS}/15_band-half-way-day.png` });
  await context.close();
});
