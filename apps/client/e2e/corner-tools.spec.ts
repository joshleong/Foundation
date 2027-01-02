/** Selection exposes the tools. Hover lifts the card and leaves the tools hidden. */
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { LatheGeometry, Mesh, Vector2 } from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { CLIENT, frame, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-18_corner-tools";
type Theme = "day" | "night";
type GridWindow = Window & { __foundation: { setState(p: object): void } };

// A stepped collar with a through bore. The fixture never reads a person's files.
function collar() {
  const profile = [[12, 0], [30, 0], [30, 6], [22, 6], [22, 19], [20, 21], [12, 21], [12, 0]];
  const part = new Mesh(new LatheGeometry(profile.map(([r, h]) => new Vector2(r, h)), 64));
  return Buffer.from(new STLExporter().parse(part, { binary: true }).buffer);
}

async function fixtures(page: Page) {
  const api = page.context().request;
  const board = await api.post(`${CLIENT}/api/boards`, { data: { name: `Prototype review ${Date.now().toString(36)}` } });
  expect(board.ok(), await board.text()).toBeTruthy();
  const { id } = await board.json();
  const tool = async (name: string, data: object) => {
    const r = await api.post(`${CLIENT}/api/boards/${id}/tools/${name}`, { data: { ...data, request_id: randomUUID() } });
    expect(r.ok(), await r.text()).toBeTruthy();
    return (await r.json()).result.id as string;
  };
  const place = async (section: string, name: string, type: string, data: Buffer) => {
    const r = await api.post(`${CLIENT}/api/files?board=${id}&name=${name}`, { data, headers: { "content-type": type } });
    expect(r.ok(), await r.text()).toBeTruthy();
    return tool("place_file", { section, file: (await r.json()).file.id });
  };
  const note = await tool("add_note", {
    title: "Fan assembly",
    markdown: "## Test the new collar\n\nCheck the **12 mm bore** against the shaft before fitting the fan.\n\n- Measure runout at the rim\n- Photograph the final assembly",
  });
  const table = await tool("add_table", {
    section: await tool("add_section", { name: "Materials" }), name: "Prototype parts", columns: ["Part", "Quantity", "Material"],
    rows: [["Collar", 2, "Aluminium"], ["Bearing", 4, "Steel"], ["Fan", 1, "Nylon"], ["Seal", 2, "EPDM"]],
  });
  const photos = await tool("add_section", { name: "References" });
  const picture = await place(photos, "Scout.jpg", "image/jpeg", readFileSync("../server/starter/characters/scout-front.jpg"));
  const second = await place(photos, "Ember.jpg", "image/jpeg", readFileSync("../server/starter/characters/ember-front.jpg"));
  const model = await place(await tool("add_section", { name: "Machining" }), "Collar.stl", "model/stl", collar());
  const pref = await api.post(`${CLIENT}/api/prefs`, { data: { key: "format.bar", value: "folded" } });
  expect(pref.ok()).toBeTruthy();
  await page.goto(`/?board=${id}&rafshim`);
  await waitLive(page);
  return { note, table, picture, second, photos, model };
}

const cardOf = (page: Page, id: string) => page.locator(`.obj-slot[data-obj-id="${id}"] :is(.frame-card, .table-card)`).first();
const appearance = (card: Locator) => card.evaluate((el) => {
  const { translate, boxShadow, borderColor } = getComputedStyle(el);
  const rim = getComputedStyle(el, "::before");
  return [translate, boxShadow, borderColor, rim.content, rim.boxShadow, rim.backgroundColor, rim.borderWidth];
});

/** A geometry check alone misses the case where the pill is clipped or its last button is under the grip. */
async function checkPill(card: Locator) {
  const pill = card.locator(":scope > .card-pill");
  await expect(pill).toBeVisible();
  await settle(card.page(), 450);
  const face = (await card.boundingBox())!;
  const box = (await pill.boundingBox())!;
  expect(box.x + box.width / 2).toBeGreaterThan(face.x + face.width / 2);
  expect(box.y).toBeLessThan(face.y + face.height);
  expect(box.y + box.height).toBeGreaterThan(face.y + face.height);
  expect(box.x + box.width, "the pill reaches past the card's right edge").toBeGreaterThan(face.x + face.width + 4);
  const actions = pill.locator("button:visible");
  expect(await actions.count()).toBeGreaterThanOrEqual(2);
  expect(await actions.count()).toBeLessThanOrEqual(3);
  await expect(pill.locator('[aria-haspopup="menu"]')).toBeVisible();
  for (const action of await actions.all()) await action.click({ trial: true, timeout: 3000 });
}

async function choose(page: Page, id: string, target: string) {
  await page.mouse.move(4, 450);
  await page.evaluate((id) => (window as unknown as GridWindow).__foundation.setState({
    snapRequest: { kind: "object", id, nonce: Math.random() },
  }), id);
  await settle(page, 1350);
  const card = cardOf(page, id);
  const body = card.locator(target).first();
  await expect(body).toBeVisible();
  const before = await appearance(card);
  await body.hover();
  await settle(page, 450);
  await expect(card.locator(".card-pill")).toBeHidden();
  const hover = await appearance(card);
  expect(hover[0]).toBe("0px -2px");
  expect(hover[1]).not.toBe(before[1]);
  expect(hover[1]).not.toBe("none");
  expect(hover.slice(2), "the border and resize rim stay unchanged").toEqual(before.slice(2));
  await body.click();
  await expect(card).toHaveClass(/ctx-active/);
  await checkPill(card);
  return card;
}

async function resize(card: Locator, shot: () => Promise<void>) {
  const handle = card.locator(":scope > .map-resize");
  const page = card.page();
  const before = await appearance(card);
  const width = await card.evaluate((el) => el.clientWidth);
  await handle.hover();
  await settle(page, 350);
  expect(await appearance(card)).toEqual(before);
  const grip = (await handle.boundingBox())!;
  await page.mouse.down();
  try {
    await page.mouse.move(grip.x + grip.width / 2 + 105, grip.y + grip.height / 2 + 45, { steps: 8 });
    await expect(card.locator("..")).toHaveClass(/is-resizing/);
    await expect.poll(() => card.evaluate((el) => el.clientWidth)).toBeGreaterThan(width);
    expect(await card.evaluate((el) => {
      const probe = document.createElement("i");
      probe.style.color = "var(--card-resize-glass)";
      el.append(probe);
      const glass = getComputedStyle(probe).color;
      probe.remove();
      const rim = getComputedStyle(el, "::before");
      return rim.content !== "none" && [rim.boxShadow, rim.backgroundColor, rim.borderColor].some((v) => v.includes(glass));
    }), "only the active resize paints the blue glass rim").toBeTruthy();
    await shot();
  } finally {
    await page.mouse.up();
  }
  await expect(card.locator("..")).not.toHaveClass(/is-resizing/);
  await expect.poll(async () => (await appearance(card)).slice(3)).toEqual(before.slice(3));
}

export async function checkCornerTools(browser: Browser, theme: Theme) {
  const { context, page } = await person(browser, "Ada Test", `ada-corners-${theme}@normal.dev`, "company", {
    colorScheme: theme === "night" ? "dark" : "light", deviceScaleFactor: 2, extraHTTPHeaders: { origin: CLIENT },
  });
  const shot = async (name: string, card: Locator, bottom = 44) => {
    await settle(page, 400);
    const b = (await card.boundingBox())!;
    const screen = page.viewportSize()!;
    const x = Math.max(0, b.x - 32);
    const y = Math.max(0, b.y - 32);
    await page.screenshot({
      path: `${SHOTS}/${name}-${theme}.png`, scale: "device",
      clip: { x, y, width: Math.min(screen.width, b.x + b.width + 32) - x, height: Math.min(screen.height, b.y + b.height + bottom) - y },
    });
  };
  try {
    const ids = await fixtures(page);
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains("is-night"))).toBe(theme === "night");
    const note = await choose(page, ids.note, "[data-rich-note]");
    await page.mouse.move(4, 450);
    await shot("01-note", note);
    const more = note.locator("[data-card-more]");
    await more.click();
    const menu = page.locator(".context-menu");
    await expect(menu.getByRole("button", { name: /markdown/i })).toBeVisible();
    await page.keyboard.press("End");
    await expect(menu.locator("button:focus")).toBeInViewport();
    await shot("02-more", menu);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(more).toBeFocused();
    await resize(note, () => shot("03-resize", note));
    const format = note.locator("[data-format-toggle]");
    await note.locator("[data-rich-note]").click();
    await expect(format).toHaveAttribute("aria-pressed", "false");
    await format.click();
    await expect(note.locator(".rich-bar")).toBeVisible();
    await shot("04-formatting", note, 96);
    await note.locator("[data-rich-more]").click();
    await expect(note.locator(".rich-more-menu").getByRole("button").last()).toBeInViewport();
    await note.locator("[data-rich-more]").click();
    await format.click();
    await note.locator(".card-pill .fs-open").click();
    await expect(page.locator(".note-page .note-ribbon .rich-bar")).toBeVisible();
    await page.locator(".note-page .note-page-crumb.is-grid").click();
    await expect(page.locator(".note-page")).toBeHidden();

    await expect(note.locator(".rich-bar")).toBeHidden();
    await expect(format).toHaveAttribute("aria-pressed", "false");

    const table = await choose(page, ids.table, ".cell");
    await resize(table, () => shot("05-table-resize", table));
    await table.locator(".cell").nth(3).click();
    await table.locator("[data-format-toggle]").click();
    await table.locator('[data-fmt="bold"]').click();
    await expect(table.locator(".cell").nth(3)).toHaveAttribute("data-bold", "true");
    await shot("06-table", table, 96);
    await table.locator("[data-format-toggle]").click();
    await table.locator("[data-table-sheet]").click();
    const sheet = page.locator(".sheet-page");
    await expect(sheet.locator("[data-sheet-grid]")).toBeFocused();
    await expect(sheet.locator(".sheet-name-box")).toHaveText("A2");
    await expect(sheet.locator('[data-cell="A2"]')).toHaveAttribute("data-bold", "true");
    await sheet.locator('[data-fmt="italic"]').click();
    await expect(sheet.locator('[data-cell="A2"]')).toHaveAttribute("data-italic", "true");
    await expect(sheet.locator('[data-cell="A1"]')).not.toHaveAttribute("data-italic", "true");
    await shot("07-sheet-tools", sheet.locator("[data-table-format]"));
    await sheet.locator(".note-page-crumb.is-grid").click();
    await expect(sheet).toBeHidden();

    // Extend backwards. B3 stays the active cell even though the range starts at A2.
    await table.locator(".cell").nth(7).click();
    await table.locator(".cell").nth(3).click({ modifiers: ["Shift"] });
    await table.locator("[data-table-sheet]").click();
    await expect(sheet.locator(".sheet-name-box")).toHaveText("A2:B3");
    await expect(sheet.locator("[data-sheet-bar]")).toHaveValue("4");
    await page.keyboard.press("Escape");
    await expect(sheet.locator(".sheet-name-box")).toHaveText("B3");
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(table.locator("[data-table-sheet]")).toBeFocused();

    const image = await choose(page, ids.picture, ".media-host");
    await page.mouse.move(4, 450);
    await shot("08-picture", image);
    await frame(page, "section", ids.photos);
    await cardOf(page, ids.second).locator(".media-host").dragTo(image.locator(".media-host"), { steps: 14 });
    await expect(image.locator(".media-pile")).toBeVisible();
    await image.locator(".media-host").click();
    await checkPill(image);
    const flip = image.locator('[data-media-act="flip"]');
    const index = await flip.getAttribute("aria-label");
    await flip.click();
    await expect(flip).not.toHaveAttribute("aria-label", index!);
    await page.mouse.move(4, 450);
    await shot("09-stack", image);
    await image.locator('[data-media-act="more"]').click();
    await expect(menu.getByRole("button", { name: /Crop/ })).toBeVisible();
    await page.keyboard.press("Escape");

    const model = await choose(page, ids.model, ".cad-stage");
    const tray = model.locator(".frame-tray .file-tray");
    await expect(tray.locator(".tray-line")).toHaveCount(1);
    await expect(tray.locator('[data-cad-act="cut"]')).toBeVisible();
    await expect(model.locator('[data-tray-fact="triangles"]')).toBeVisible({ timeout: 20_000 });
    await page.mouse.move(4, 450);
    await shot("10-model", model, 96);
    await model.locator(".card-pill .fs-open").click();
    const dock = page.locator(":fullscreen .cad-dock .file-tray");
    await dock.locator('[data-cad-act="cut"]').click();
    await expect(dock.locator('[data-cad-act="cut-off"]')).toBeVisible();
    await shot("11-model-tools", dock);
    await page.getByRole("button", { name: "Leave full screen" }).click();
    await expect(page.locator(":fullscreen")).toHaveCount(0);
  } finally {
    await context.close();
  }
}

for (const theme of ["day", "night"] as const) {
  test(`selected corner tools, expanded editors and resize feedback by ${theme}`, async ({ browser }) => {
    test.setTimeout(150_000);
    await checkCornerTools(browser, theme);
  });
}

test("a note's byline stays clear of its text with and without paper, even after scrolling", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada Test", "ada-note-byline@normal.dev", "company", {
    extraHTTPHeaders: { origin: CLIENT },
  });
  try {
    // A person's socket attributes the card. HTTP fixtures don't have a byline.
    const board = await context.request.post(CLIENT + "/api/boards", { data: { name: "Byline " + randomUUID() } });
    const { id } = await board.json();
    const made = await context.request.post(`${CLIENT}/api/boards/${id}/tools/add_section`, {
      data: { name: "Log", request_id: randomUUID() },
    });
    const section = (await made.json()).result.id;
    await page.goto(`/?board=${id}&rafshim`);
    await waitLive(page);
    await frame(page, "section", section);
    const body = page.locator(`.section-card[data-section-id="${section}"] .section-body`).first();
    await body.click({ button: "right" });
    await page.locator(".context-menu").getByRole("button", { name: /(?:^|¶\s*)Note$/ }).click();
    const note = body.locator(".note-card").first();
    const words = note.locator("[data-rich-note]");
    const leave = async () => {
      await words.blur();
      await page.evaluate(() => (window as unknown as GridWindow).__foundation.setState({
        focusLevel: "section", activeObjectId: null,
      }));
      await settle(page, 350);
    };
    const maker = note.locator(".card-maker");
    await words.fill("Listen for bearing noise at the rim. ".repeat(120));
    await leave();
    for (const bare of [false, true]) {
      if (bare) {
        await words.dblclick();
        await note.locator("[data-card-more]").click();
        await page.locator(".context-menu").getByRole("button", { name: /Hide the background/ }).click();
        await leave();
        await expect(note).toHaveClass(/is-bare/);
      }
      await expect(note.locator(".card-pill")).toBeHidden();
      await expect(maker).toBeVisible();
      for (const end of [false, true]) {
        const scroll = await words.evaluate((el, end) => {
          el.scrollTop = end ? el.scrollHeight : 0;
          return el.scrollTop;
        }, end);
        if (end) expect(scroll).toBeGreaterThan(0);
        const badge = (await maker.boundingBox())!;
        const text = (await words.boundingBox())!;
        expect(badge.y + badge.height).toBeLessThanOrEqual(text.y);
        expect(await maker.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        })).toBeTruthy();
      }
    }
  } finally {
    await context.close();
  }
});

test("the corner tools follow the visible face past the grid's right and bottom edges", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada Test", "ada-corners-pan@normal.dev", "company", {
    extraHTTPHeaders: { origin: CLIENT },
  });
  try {
    const ids = await fixtures(page);
    const note = await choose(page, ids.note, "[data-rich-note]");
    await note.locator("[data-format-toggle]").click();
    const more = note.locator("[data-card-more]");
    const tools = note.getByRole("toolbar", { name: "Text formatting" });
    const hud = (await page.locator(".hud-room").boundingBox())!;
    const before = (await note.boundingBox())!;
    const dx = before.x + before.width - (hud.x + hud.width + 64);
    const dy = before.y + before.height - (hud.y + 32);
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.wheel(dx, dy);
    await settle(page, 550);
    const after = (await note.boundingBox())!;
    expect(after.width).toBeCloseTo(before.width, 0);
    expect(after.y + after.height).toBeGreaterThan(hud.y);
    expect(after.x + after.width).toBeGreaterThan(hud.x + hud.width);
    for (const el of [more, tools]) {
      const box = (await el.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(hud.y);
      expect(box.x + box.width).toBeLessThanOrEqual(hud.x + hud.width + 1);
    }
    for (const button of [more, ...await tools.getByRole("button").all()]) {
      expect(await button.evaluate((el) => {
        const b = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
      }), "each control receives its own press").toBeTruthy();
    }
    // Moving back restores the overlap and leaves the resize grip exposed.
    await page.mouse.wheel(-dx, -dy);
    await settle(page, 550);
    await checkPill(note);
    await note.locator(":scope > .map-resize").click({ trial: true });
  } finally {
    await context.close();
  }
});

test("an embedded window can expand a model and return by Escape or the toolbar", async ({ browser }) => {
  const { context, page } = await person(browser, "Ada Test", "ada-corners-embedded@normal.dev", "company", {
    extraHTTPHeaders: { origin: CLIENT },
  });
  try {
    const ids = await fixtures(page);
    const model = await choose(page, ids.model, ".cad-stage");
    const expand = model.locator(".card-pill .fs-open");
    await model.evaluate((card) => {
      Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
      Object.defineProperty(card, "requestFullscreen", {
        value: () => Promise.reject(new DOMException("Full screen blocked", "NotAllowedError")),
      });
    });
    await expand.click();
    await expect(model).toHaveClass(/is-expanded-file/);
    await expect.poll(() => model.evaluate((card) => {
      const b = card.getBoundingClientRect();
      return card.matches(":popover-open") && Math.abs(b.x) < 1 && Math.abs(b.y) < 1 &&
        Math.abs(b.width - innerWidth) < 1 && Math.abs(b.height - innerHeight) < 1;
    })).toBeTruthy();
    const dock = model.locator(".cad-dock .file-tray");
    await dock.locator('[data-cad-act="cut"]').click();
    await expect(dock.locator('[data-cad-act="cut-off"]')).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(model).not.toHaveClass(/is-expanded-file/);
    await expect(expand).toBeFocused();

    await page.evaluate(() => { Object.defineProperty(document, "fullscreenEnabled", { value: false }); });
    await expand.click();
    await expect(dock).toBeVisible();
    await model.getByRole("button", { name: "Leave full screen" }).click();
    await expect(model).not.toHaveAttribute("popover", "manual");
    await expect(expand).toBeFocused();
  } finally {
    await context.close();
  }
});
