/**
 * The CAD object (2026-12-11, Josh: "Cad object footer needs serious design help … implement the great 3D gizmos we
 * have in vision … slicing, and drawing notes"): on a STEP and an STL card of a grid, as a person uses it.
 *
 *  - a single tool row below the viewer at 260, 400 and 560 px, with the part’s facts in the viewer
 *  - the axis gizmo: a press looks from that side, iso, perspective or parallel, fit, and stand it up; a drag turns
 *  - the cut: across an axis, moved, flipped, off; the part's picture changes with each
 *  - drawn on: a stroke and words, on the board, seen by someone else there, taken back with undo, rubbed out, and
 *    gone with the card and back with it; a viewer sees them and cannot draw
 *  - one live view on the page, stills for the rest
 *  - the specimens on #/design, day and night
 */
import { test, expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { bracketStep } from "./stepFile";

import { CLIENT, person, selectCard, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-11_cad-object";


/** a binary STL: a stepped block with a lug, so every side looks different */
function stl(): Buffer {
  const tris: number[][] = [];
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    const p = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    for (const [a, b, c, d] of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]]) tris.push([...p[a], ...p[b], ...p[c]], [...p[a], ...p[c], ...p[d]]);
  };
  box(0, 0, 0, 60, 40, 10);
  box(10, 5, 10, 40, 35, 30);
  box(46, 12, 10, 56, 28, 18);
  const b = Buffer.alloc(84 + tris.length * 50);
  b.writeUInt32LE(tris.length, 80);
  tris.forEach((t, i) => t.forEach((v, k) => b.writeFloatLE(v, 84 + i * 50 + 12 + k * 4)));
  return b;
}

type Win = { __foundation: { getState(): { panels: Record<string, { id: string; name: string; w: number; h: number }>; }; setState(s: object): void }; __foundationBoard(): { doc: import("yjs").Doc; undo(): boolean; boardId: string } };
const notesOn = (p: Page, card: string) =>
  p.evaluate((id) => [...(window as unknown as Win).__foundationBoard().doc.getMap("cadNotes").entries()].filter(([k]) => k.startsWith(`${id}/`)).map(([, v]) => v as { kind: string; on: string; text?: string; by: string; points: number[] }), card);
const card = (p: Page, id: string) => p.locator(`.obj-slot[data-obj-id="${id}"]`);
const stillOf = (c: Locator) => c.locator(".cad-stage img").getAttribute("src");
const viewOf = (p: Page, id: string) => p.evaluate((i) => JSON.parse(localStorage.getItem(`foundation.cad-view.${i}`) ?? "null") as { cam: { yaw: number; pitch: number; zoom: number; lens: number }; up: string | null; cut: { axis: string; at: number; flip: boolean; fill: boolean } | null } | null, id);

async function frameCard(p: Page, id: string) {
  await p.evaluate((i) => (window as unknown as Win).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), id);
  await settle(p, 1400);
}
async function openTools(p: Page, id: string) {
  const c = card(p, id);
  const toggle = (await selectCard(c)).locator("[data-card-tools]");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(c.locator(".frame-tray.is-out .file-tray")).toBeVisible();
  await settle(p, 350);
}
/** One line of tools inside the tray, including the picker, pen and cut controls. */
const cutOff = (c: Locator) =>
  c.locator(".file-tray").evaluate((tray) => {
    const r = tray.getBoundingClientRect();
    return [...tray.querySelectorAll<HTMLElement>(".tray-tool, .tray-seg, .tray-slide, .tray-read, .tray-inks, .cad-papers, .cad-paper-compact")].flatMap((el) => {
      const b = el.getBoundingClientRect();
      if (!b.width) return [];
      const offCentre = Math.abs(b.top + b.height / 2 - r.top - r.height / 2) > 1;
      return offCentre || b.left < r.left - 0.5 || b.right > r.right + 0.5 || el.scrollWidth > el.clientWidth + 1 ? [el.textContent || el.getAttribute("aria-label") || el.className] : [];
    });
  });

/** Include the floating tools below the frame. */
async function shoot(c: Locator, path: string) {
  const b = (await c.locator(".frame-card").first().boundingBox())!;
  await c.page().screenshot({ path, clip: { x: Math.max(0, b.x - 16), y: Math.max(0, b.y - 16), width: b.width + 32, height: b.height + 116 } });
}

let ada: Page;
let ctx: BrowserContext;
let board = "";
let step = "";
let block = "";

// each check stands on the cards beforeAll lays: a failed one costs only itself (the worker lays them again)

test.beforeAll(async ({ browser }) => {
  const a = await person(browser, "Ada Test", "ada@normal.dev", "company", { deviceScaleFactor: 2 });
  ada = a.page;
  ctx = a.context;
  const made = await ctx.request.post(`${CLIENT}/api/boards`, { data: { name: `CAD object ${Date.now().toString(36)}` } });
  board = ((await made.json()) as { id: string }).id;
  await ada.goto(`/?board=${board}`);
  await waitLive(ada);
  const add = async (name: string, bytes: Buffer, mime: string) => {
    await ada.locator('input[type="file"]').first().setInputFiles({ name, mimeType: mime, buffer: bytes });
    const idOf = () => ada.evaluate((n) => Object.values((window as unknown as Win).__foundation.getState().panels).find((p) => p.name === n)?.id ?? "", name);
    await expect.poll(idOf, { timeout: 20_000 }).not.toBe("");
    return idOf();
  };
  step = await add("bracket.step", Buffer.from(bracketStep()), "model/step");
  block = await add("stepped-block.stl", stl(), "model/stl");
});
test.afterAll(async () => {
  await ctx?.close();
});

test("cad object - facts in the viewer and a single tool row at every width", async () => {
  test.setTimeout(150_000);
  await frameCard(ada, step);
  // OpenCascade is a ~10 MB WebAssembly module: give the first read time
  await expect(card(ada, step).locator(".cad-stage img")).toHaveCount(1, { timeout: 60_000 });
  for (const w of [560, 464, 400, 260]) {
    await ada.evaluate(([id, width]) => {
      const st = (window as unknown as Win).__foundation;
      const p = st.getState().panels[id as string];
      st.setState({ panels: { ...st.getState().panels, [id as string]: { ...p, w: width, h: width === 260 ? 220 : 320 } } });
    }, [step, w] as const);
    await settle(ada, 600);
    await frameCard(ada, step);
    await openTools(ada, step);
    const c = card(ada, step);
    const viewer = c.locator(".cad-stage");
    await expect(viewer.locator('[data-tray-fact="kind"]')).toHaveText("STEP");
    await expect(viewer.locator('[data-tray-fact="size"]')).toHaveText(/^[\d.,]+ × [\d.,]+ × [\d.,]+mm$/);
    await expect(viewer.locator('[data-tray-fact="triangles"]')).toBeVisible();
    await expect(c.locator(".frame-tray [data-tray-fact]")).toHaveCount(0);
    await expect(c.locator(".frame-tray .tray-line")).toHaveCount(1);
    expect(await cutOff(c), `cut off at ${w}`).toEqual([]);
    // a card at its own width (464) has every look out, one press each; only a narrow one folds them to one button
    await expect(c.locator(".frame-tray .tray-looks"), `the four looks at ${w}`).toBeVisible({ visible: w >= 464 });
    const pill = (await c.locator(".card-pill").boundingBox())!;
    const tray = (await c.locator(".frame-tray").boundingBox())!;
    expect(Math.abs(tray.height - pill.height)).toBeLessThan(1.5);
    const wrapped = tray.y >= pill.y + pill.height;
    if (wrapped) expect(Math.abs(tray.x + tray.width - pill.x - pill.width)).toBeLessThan(3);
    else {
      expect(Math.abs(tray.y - pill.y)).toBeLessThan(1.5);
      expect(tray.x + tray.width).toBeLessThan(pill.x);
    }
    const paper = c.locator(".cad-papers:visible, .cad-paper-compact:visible");
    await expect(paper).toBeVisible();
    expect(await paper.locator("input, select").last().evaluate(control => {
      const box = control.getBoundingClientRect();
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === control;
    })).toBe(true);
    if (w === 260) {
      const picker = paper.getByRole("combobox");
      await picker.selectOption("blue");
      await expect(c.locator(".frame-anchor")).toHaveAttribute("data-cad-paper", "blue");
      await picker.selectOption("device");
    }
    for (const act of ["cut", "note"]) {
      await c.locator(`[data-cad-act="${act}"]`).click();
      await settle(ada, 200);
      await expect(c.locator(".frame-tray .tray-line")).toHaveCount(1);
      expect(await cutOff(c), `${act} cut off at ${w}`).toEqual([]);
      await shoot(c, `${SHOTS}/tray-${w}-${act}-night.png`);
      await c.locator(`[data-cad-act="${act}-off"]`).click();
    }
  }
});

test("cad object · the gizmo looks from a side, from the corner, in parallel, fits, and stands the part up", async () => {
  await frameCard(ada, block);
  await expect(card(ada, block).locator(".cad-stage img")).toHaveCount(1, { timeout: 30_000 });
  const c = card(ada, block);
  await ada.mouse.move(4, 4);
  await ada.evaluate(() => (window as unknown as Win).__foundation.setState({ activeObjectId: null, focusLevel: "section" }));
  await settle(ada, 400);
  await expect(c.locator(".cad-gizmo")).toBeHidden();
  await openTools(ada, block);
  await expect(c.locator(".cad-gizmo")).toBeVisible();

  const before = await stillOf(c);
  await c.locator('[data-axis="+z"]').click();
  await expect.poll(async () => (await viewOf(ada, block))?.cam.yaw ?? 9, { timeout: 5000 }).toBeCloseTo(0, 3);
  expect((await viewOf(ada, block))!.cam.pitch).toBeCloseTo(0, 3);
  await c.locator('[data-axis="+x"]').focus();
  await ada.keyboard.press("Enter");
  await expect.poll(async () => (await viewOf(ada, block))!.cam.yaw).toBeCloseTo(-Math.PI / 2, 3);
  await c.locator('[data-cad-view="iso"]').click();
  await expect.poll(async () => (await viewOf(ada, block))!.cam.pitch).toBeCloseTo(0.6155, 3);
  await c.locator('[data-cad-view="lens"]').click();
  await expect(c.locator('[data-cad-view="lens"]')).toHaveAttribute("data-on", "parallel");
  await expect.poll(async () => (await viewOf(ada, block))!.cam.lens).toBe(0);
  await c.locator('[data-cad-view="fit"]').click();
  await expect.poll(async () => (await viewOf(ada, block))!.cam.zoom).toBeGreaterThan(1);
  await settle(ada, 600);
  await shoot(c, `${SHOTS}/gizmo-iso-parallel-fit-night.png`);

  // a drag still turns it, and the one live view is this card's
  const b = (await c.locator(".cad-stage").boundingBox())!;
  await ada.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.6);
  await ada.mouse.down();
  await ada.mouse.move(b.x + b.width * 0.4 + 90, b.y + b.height * 0.6 + 20, { steps: 8 });
  await expect(ada.locator("canvas.cad-live")).toHaveCount(1);
  await ada.mouse.up();
  await settle(ada, 300);
  expect(await stillOf(c)).not.toBe(before);
  await ada.mouse.move(4, 4);
  await expect(ada.locator("canvas.cad-live")).toHaveCount(0, { timeout: 5000 });

  // an STL comes in standing on y; looked at from +z, that side is made the top
  await openTools(ada, block);
  // from the keyboard: an end seen end-on is behind its partner and takes no pointer, but it takes the key
  await c.locator('[data-axis="+z"]').focus();
  await ada.keyboard.press("Enter");
  await settle(ada, 700);
  await c.locator('[data-cad-view="stand"]').click();
  await expect.poll(async () => (await viewOf(ada, block))!.up).toBe("+z");
  await settle(ada, 600);
  await shoot(c, `${SHOTS}/gizmo-stood-up-night.png`);
});

test("cad object · the cut: across an axis, moved, the other side, open or solid, and whole again", async () => {
  await frameCard(ada, step);
  await openTools(ada, step);
  const c = card(ada, step);
  const whole = await stillOf(c);
  await c.locator('[data-cad-act="cut"]').click();
  const line = c.locator("[data-cad-cut]");
  await expect(line).toBeVisible();
  await line.getByRole("radio", { name: "X" }).click();
  await expect(line).toHaveAttribute("data-cad-cut", "x");
  const slide = line.locator(".tray-slide");
  await slide.focus();
  await ada.keyboard.press("ArrowRight");
  await ada.keyboard.press("ArrowRight");
  await expect.poll(async () => (await viewOf(ada, step))?.cut?.at).toBeCloseTo(0.51, 3);
  const flip = (await viewOf(ada, step))!.cut!.flip;
  await line.locator('[data-cad-act="flip"]').click();
  await expect.poll(async () => (await viewOf(ada, step))!.cut!.flip).toBe(!flip);
  await line.locator('[data-cad-act="flip"]').click();
  await line.locator('[data-cad-act="fill"]').click();
  await expect.poll(async () => (await viewOf(ada, step))!.cut!.fill).toBe(false);
  await line.locator('[data-cad-act="fill"]').click();
  await ada.mouse.move(4, 4);
  await settle(ada, 1600);
  const cut = await stillOf(c);
  expect(cut).not.toBe(whole);
  await c.locator(".frame-card").first().screenshot({ path: `${SHOTS}/cut-at-rest-night.png` });
  await openTools(ada, step);
  await c.locator('[data-cad-act="cut-off"]').click();
  await expect(line).toHaveCount(0);
  await expect.poll(async () => (await viewOf(ada, step))!.cut).toBe(null);
});

test("cad object · drawn on: a stroke and words on the board, seen by others, taken back, rubbed out; a viewer only looks", async ({ browser }) => {
  test.setTimeout(150_000);
  await frameCard(ada, block);
  await openTools(ada, block);
  const c = card(ada, block);
  await c.locator('[data-cad-view="iso"]').click();
  await settle(ada, 600);
  await c.locator('[data-cad-act="note"]').click();
  await expect(c.locator("[data-cad-pen]")).toBeVisible();
  const b = (await c.locator(".cad-stage").boundingBox())!;
  const at = (x: number, y: number) => [b.x + b.width * x, b.y + b.height * y] as const;
  const draw = async (...pts: Array<readonly [number, number]>) => {
    await ada.mouse.move(...at(...pts[0]));
    await ada.mouse.down();
    for (const p of pts.slice(1)) await ada.mouse.move(...at(...p), { steps: 6 });
    await ada.mouse.up();
    await settle(ada, 250);
  };
  await draw([0.42, 0.52], [0.5, 0.46], [0.56, 0.54], [0.48, 0.6], [0.43, 0.54]);
  await expect.poll(async () => (await notesOn(ada, block)).length).toBe(1);
  const [ink] = await notesOn(ada, block);
  expect(ink).toMatchObject({ kind: "ink", on: "surface", by: "Ada Test" });
  // on the part, in the file's own coordinates: no point is outside its box (60 × 40 × 30) by more than a hair
  for (let i = 0; i < ink.points.length; i += 3) for (const [v, max] of [[ink.points[i], 60], [ink.points[i + 1], 40], [ink.points[i + 2], 30]]) expect(v > -1 && v < max + 1).toBe(true);

  // a second, in another ink, taken back by undo and put again
  await c.locator('[data-cad-ink="blue"]').click();
  await draw([0.3, 0.66], [0.36, 0.7], [0.42, 0.72]);
  await expect.poll(async () => (await notesOn(ada, block)).length).toBe(2);
  await ada.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await notesOn(ada, block)).length).toBe(1);
  await ada.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(async () => (await notesOn(ada, block)).length).toBe(2);

  // words at a point
  await c.locator('[data-cad-tool="text"]').click();
  await ada.mouse.click(...at(0.6, 0.62));
  await ada.locator(".cad-field").fill("Break this edge");
  await ada.locator(".cad-field").press("Enter");
  await expect(c.locator(".cad-pin")).toHaveText("Break this edge");
  await settle(ada, 400);
  await shoot(c, `${SHOTS}/notes-drawn-night.png`);

  // someone else on the grid, as a viewer: the same notes, no pen, a way to put them away
  const me = await person(browser, "Vic Viewer", "vic.cad@normal.dev");
  const vicId = ((await (await me.context.request.get(`${CLIENT}/api/me`)).json()) as { user: { id: string } }).user.id;
  const boss = await person(browser, "Admin", "admin@normal.dev");
  const set = await boss.context.request.post(`${CLIENT}/api/boards/${board}/people`, { data: { userId: vicId, role: "viewer" } });
  expect(set.ok(), await set.text()).toBe(true);
  await boss.context.close();
  const vic = me.page;
  await vic.goto(`/?board=${board}`);
  await waitLive(vic);
  await frameCard(vic, block);
  await expect(card(vic, block).locator(".cad-pin")).toHaveText("Break this edge", { timeout: 30_000 });
  await openTools(vic, block);
  await expect(card(vic, block).locator('[data-cad-act="note"]')).toHaveCount(0);
  await expect(card(vic, block).locator('[data-cad-act="notes-seen"] .tray-count')).toHaveText("3");
  // a viewer's own client refuses too, whatever asks it to write
  expect(await vic.evaluate((id) => (window as unknown as { __foundationBoard(): { putCadNote(c: string, n: object): boolean } }).__foundationBoard().putCadNote(id, { id: "x", kind: "ink", on: "view", ink: "rose", points: [0, 0, 0, 1, 1, 1], from: [0, 0, 1] }), block)).toBe(false);
  await card(vic, block).locator('[data-cad-act="notes-seen"]').click();
  await expect(card(vic, block).locator(".cad-pin")).toHaveCount(0);

  // rubbed out here, gone there
  await c.locator('[data-cad-tool="erase"]').click();
  await ada.mouse.click(...at(0.36, 0.7));
  await expect.poll(async () => (await notesOn(ada, block)).length).toBe(2);
  await expect.poll(async () => (await notesOn(vic, block)).length).toBe(2);
  await me.context.close();

  // Esc puts the pen down; the card removed takes its notes, and undo brings both back
  await ada.keyboard.press("Escape");
  await expect(c.locator("[data-cad-pen]")).toHaveCount(0);
  await (await selectCard(c)).locator("[data-card-more]").click();
  await ada.locator(".context-menu").getByRole("button", { name: /Remove/ }).click();
  await expect.poll(async () => (await notesOn(ada, block)).length).toBe(0);
  await ada.evaluate(() => (window as unknown as Win).__foundationBoard().undo());
  await expect.poll(async () => (await notesOn(ada, block)).length).toBe(2);
  await expect(card(ada, block)).toHaveCount(1);
});

test("cad object · a drawn note is picked and moved, across and in depth, laid onto the part, and given words and a voice", async ({ browser }) => {
  test.setTimeout(180_000);
  // a person whose microphone is a tone (the browser's own fake: nothing is heard, nothing leaves the page)
  const me = await person(browser, "Ada Test", "ada@normal.dev", board, { deviceScaleFactor: 2 });
  const p = me.page;
  await p.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const out = ctx.createMediaStreamDestination();
      osc.connect(out);
      osc.start();
      return out.stream;
    };
  });
  await p.goto(`/?board=${board}`);
  await waitLive(p);
  await frameCard(p, block);
  await expect(card(p, block).locator(".cad-stage img")).toHaveCount(1, { timeout: 30_000 });
  await openTools(p, block);
  const c = card(p, block);
  await c.locator('[data-cad-view="iso"]').click();
  await settle(p, 600);
  await c.locator('[data-cad-act="note"]').click();
  const b = (await c.locator(".cad-stage").boundingBox())!;
  const at = (x: number, y: number) => [b.x + b.width * x, b.y + b.height * y] as const;
  const before = (await notesOn(p, block)).length;
  await p.mouse.move(...at(0.44, 0.5));
  await p.mouse.down();
  for (const [x, y] of [[0.5, 0.45], [0.56, 0.52], [0.5, 0.58]]) await p.mouse.move(...at(x, y), { steps: 6 });
  await p.mouse.up();
  await expect.poll(async () => (await notesOn(p, block)).length).toBe(before + 1);
  const drawn = (await notesOn(p, block)).at(-1)!;

  // Move: press on the stroke picks it (its bar comes), a drag carries it
  await c.locator('[data-cad-tool="move"]').click();
  await p.mouse.move(...at(0.56, 0.52));
  await p.mouse.down();
  await p.mouse.move(...at(0.66, 0.42), { steps: 8 });
  await p.mouse.up();
  await expect(c.locator("[data-cad-note-bar]")).toBeVisible();
  const moved = async () => (await notesOn(p, block)).find((n) => n.points.length === drawn.points.length && n.kind === "ink" && n.points[0] !== drawn.points[0]);
  await expect.poll(async () => !!(await moved())).toBe(true);
  // the whole stroke moved by one step: its shape is the same
  const m1 = (await moved())!;
  const d = [0, 1, 2].map((k) => m1.points[k] - drawn.points[k]);
  for (let i = 3; i < drawn.points.length; i += 3) for (const k of [0, 1, 2]) expect(Math.abs(m1.points[i + k] - drawn.points[i + k] - d[k])).toBeLessThan(0.01);
  await shoot(c, `${SHOTS}/move-picked-night.png`);

  // closer and farther go along the eye; onto the part lays it on the surface
  const at1 = m1.points[0];
  await c.locator('[data-cad-note-act="closer"]').click();
  await expect.poll(async () => (await notesOn(p, block)).find((n) => n.points.length === m1.points.length && n.points[0] !== at1) ? 1 : 0).toBe(1);
  await c.locator('[data-cad-note-act="farther"]').click();
  await c.locator('[data-cad-note-act="farther"]').click();
  await c.locator('[data-cad-note-act="onto"]').click();
  await expect.poll(async () => (await notesOn(p, block)).filter((n) => n.on === "surface" && n.points.length === m1.points.length).length).toBeGreaterThan(0);

  // words on the stroke, then a voice recorded on a press of Record and kept as an upload
  await c.locator('[data-cad-note-act="words"]').click();
  await c.locator(".cad-note-words input").fill("Chamfer this edge");
  await c.locator(".cad-note-words input").press("Enter");
  await expect(c.locator(".cad-pin.is-picked")).toContainText("Chamfer this edge");
  await c.locator('[data-cad-note-act="voice"]').click();
  await c.locator('[data-cad-voice-act="record"]').click();
  await expect(c.locator('[data-cad-voice="recording"]')).toBeVisible();
  await settle(p, 1600);
  await c.locator('[data-cad-voice-act="stop"]').click();
  await expect(c.locator('[data-cad-voice="review"]')).toBeVisible({ timeout: 10_000 });
  await c.locator('[data-cad-voice-act="keep"]').click();
  await expect.poll(async () => (await notesOn(p, block)).find((n) => n.text === "Chamfer this edge") as unknown as { voice?: { fileId: string; ms: number } } | undefined).toMatchObject({ voice: { ms: expect.any(Number) } });
  const voiced = (await notesOn(p, block)).find((n) => n.text === "Chamfer this edge") as unknown as { voice: { fileId: string } };
  // an archived upload this person can fetch: the note names it, and the grid's files have it
  const file = await me.context.request.get(`${CLIENT}/files/${voiced.voice.fileId}`);
  expect(file.ok()).toBe(true);
  expect(file.headers()["content-type"]).toMatch(/^audio\//);
  await expect(c.locator(".cad-pin.is-picked [data-cad-voice-play]")).toBeVisible();
  await settle(p, 300);
  await shoot(c, `${SHOTS}/move-words-and-voice-night.png`);
  // Esc lets the note go
  await p.keyboard.press("Escape");
  await expect(c.locator("[data-cad-note-bar]")).toHaveCount(0);
  await me.context.close();
});

test("cad object · full screen has the gizmo, the cut and the pen too", async () => {
  await frameCard(ada, step);
  await openTools(ada, step);
  const c = card(ada, step);
  await c.locator(".card-pill .fs-open").click();
  await expect(c.locator(".cad-dock .file-tray")).toBeVisible();
  // the specs, whole, on a sheet on the part
  await expect(c.locator("[data-cad-specs]")).toContainText("Triangles");
  await expect(c.locator("[data-cad-specs]")).toContainText("80 mm");
  await settle(ada, 800);
  await c.locator('.cad-dock [data-cad-act="cut"]').click();
  await settle(ada, 700);
  const was = (await viewOf(ada, step))!.cam.zoom;
  await c.locator(".cad-stage").hover();
  await ada.mouse.wheel(0, -240);
  await expect.poll(async () => (await viewOf(ada, step))!.cam.zoom).toBeGreaterThan(was);
  await settle(ada, 400);
  await ada.screenshot({ path: `${SHOTS}/full-screen-cut-night.png` });
  await c.locator('.cad-dock [data-cad-act="cut-off"]').click();
  await ada.evaluate(() => document.exitFullscreen());
});

test("cad object - paper stays on this device and toggling the tools keeps the part in place", async ({}, info) => {
  await frameCard(ada, block);
  const c = card(ada, block);
  const anchor = c.locator(".frame-anchor");
  const size = () => c.locator(".cad-stage").evaluate(el => [el.clientWidth, el.clientHeight]);
  await expect(c.locator(".cad-stage img")).toHaveCount(1);
  await ada.mouse.move(10, 10);
  await ada.evaluate(() => (window as unknown as Win).__foundation.setState({ activeObjectId: null, focusLevel: "section" }));
  await c.locator(".cad-stage").hover();
  await expect(c.locator(".frame-tray")).toBeHidden();
  await expect(c.locator(".card-pill")).toBeHidden();
  const atRest = await size();
  const view = await viewOf(ada, block);
  const snapshot = () => ada.evaluate(id => (window as unknown as Win).__foundation.getState().panels[id], block);
  const original = await snapshot();
  await openTools(ada, block);
  expect(await size()).toEqual(atRest);
  const toggle = c.locator("[data-card-tools]");
  await toggle.click();
  await expect(c.locator(".frame-tray")).toBeHidden();
  expect(await size()).toEqual(atRest);
  await toggle.click();
  await expect(c.locator(".frame-tray")).toBeVisible();
  const picker = c.getByRole("radiogroup", { name: "CAD paper on this device" });
  const compact = c.getByRole("combobox", { name: "CAD paper on this device" });
  const follow = picker.getByRole("radio", { name: "Follow device" });
  const checkFollowing = async () => {
    if (await compact.isVisible()) await expect(compact).toHaveValue("device");
    else await expect(follow).toBeChecked();
  };
  await checkFollowing();
  if (await compact.isVisible()) await compact.selectOption("blue");
  else await picker.getByRole("radio", { name: "Deep blue" }).check();
  await expect(anchor).toHaveAttribute("data-cad-paper", "blue");
  await c.locator(".cad-stage").hover();
  await shoot(c, info.outputPath("blue.png"));
  if (await compact.isVisible()) await compact.press("ArrowDown");
  else await ada.keyboard.press("ArrowRight");
  await expect(anchor).toHaveAttribute("data-cad-paper", "yellow");
  await shoot(c, info.outputPath("yellow.png"));
  expect(await size()).toEqual(atRest);
  expect(await viewOf(ada, block)).toEqual(view);
  expect(await snapshot()).toEqual(original);
  expect(await cutOff(c)).toEqual([]);
  // A change in Settings on this device must not overwrite a card's explicit choice.
  await ada.evaluate(() => localStorage.setItem("foundation.card-paper", "blue"));
  await ada.reload();
  await waitLive(ada);
  await frameCard(ada, block);
  await expect(anchor).toHaveAttribute("data-cad-paper", "yellow");
  await ada.mouse.move(10, 10);
  await expect(c.locator(".frame-tray")).toBeHidden();
  await shoot(c, info.outputPath("yellow-rest.png"));
  await ada.emulateMedia({ reducedMotion: "reduce" });
  await openTools(ada, block);
  await expect(c.locator(".frame-tray")).toHaveCSS("transition-duration", "0s");
  await c.locator(".card-pill .fs-open").click();
  await expect(c.locator(".cad-dock .cad-papers")).toBeVisible();
  await picker.getByRole("radio", { name: "Grey" }).check();
  await expect(anchor).toHaveAttribute("data-cad-paper", "grey");
  await ada.evaluate(() => document.exitFullscreen());
  await ada.emulateMedia({ reducedMotion: "no-preference" });
  await ada.reload();
  await waitLive(ada);
  await frameCard(ada, block);
  await openTools(ada, block);
  await expect(anchor).toHaveAttribute("data-cad-paper", "grey");
  if (await compact.isVisible()) {
    await expect(compact).toHaveValue("grey");
    await compact.selectOption("device");
  } else {
    await expect(picker.getByRole("radio", { name: "Grey" })).toBeChecked();
    await follow.check();
  }
  await expect(anchor).toHaveAttribute("data-cad-paper", "blue");
  // Another window changes the device preference. This card follows it again.
  const other = await ctx.newPage();
  try {
    await other.goto("/foundation.svg");
    await other.evaluate(() => localStorage.removeItem("foundation.card-paper"));
    await expect(anchor).toHaveAttribute("data-cad-paper", "grey");
    await checkFollowing();
  } finally {
    await other.close();
  }
});

for (const scheme of ["light", "dark"] as const) {
  const tone = scheme === "light" ? "day" : "night";
  test(`cad object · #/design shows the card in use, cut and drawn on, at each width (${tone})`, async ({ browser }) => {
    test.setTimeout(150_000);
    const c = await browser.newContext({ viewport: { width: 1680, height: 1000 }, colorScheme: scheme, deviceScaleFactor: 2 });
    await c.request.post(`${CLIENT}/auth/dev`, { data: { name: "Ada Test", email: "ada@normal.dev" } });
    const p = await c.newPage();
    await p.goto("/#/design");
    const demo = p.locator("[data-cad-looks]");
    await expect(demo.locator("[data-cad-demo]")).toHaveCount(9, { timeout: 60_000 });
    // each specimen is drawn as it comes near the screen
    for (const cell of await demo.locator("[data-cad-demo], .is-look-demo").all()) await cell.scrollIntoViewIfNeeded();
    await expect(demo.locator(".cad-stage img")).toHaveCount(13, { timeout: 60_000 });
    await settle(p, 1200);
    for (const cell of await demo.locator("[data-cad-demo]").all()) {
      await cell.scrollIntoViewIfNeeded();
      expect(await cutOff(cell)).toEqual([]);
      await settle(p, 200);
      // the card and its caption
      const a = (await cell.locator(".frame-anchor").boundingBox())!;
      const box = (await cell.boundingBox())!;
      const x = Math.max(0, a.x - 52), y = Math.max(0, a.y - 52);
      await p.screenshot({ path: `${SHOTS}/${await cell.getAttribute("data-cad-demo")}-${tone}.png`, clip: { x, y, width: a.width + 104, height: Math.min(box.y + box.height + 12 - y, 980) } });
    }
    await demo.locator(".is-look-demo").first().scrollIntoViewIfNeeded();
    await settle(p, 200);
    const all = await demo.locator(".is-look-demo").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, r: r.right, b: r.bottom })));
    const [x0, y0] = [Math.min(...all.map((r) => r.x)) - 8, Math.min(...all.map((r) => r.y)) - 8];
    await p.screenshot({ path: `${SHOTS}/looks-${tone}.png`, clip: { x: x0, y: y0, width: Math.max(...all.map((r) => r.r)) + 8 - x0, height: Math.min(Math.max(...all.map((r) => r.b)) + 8 - y0, 980) } });
    await c.close();
  });
}
