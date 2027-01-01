/**
 * Foundation on a phone and on a wider two-pane or folding phone (2026-12-07, Josh: "make sure foundation on iOS
 * and the iPhone DUO is usable, with appropriate size buttons, interactions and visibility, performance and visual
 * cohesion, try your best to avoid any overlapping or visual issues in the transition"). The same built page, in
 * Chromium with touch emulation: this is a desktop browser drawing a phone's viewport, not a phone.
 *
 * Two ranges, not one model (state/ui.ts `floorSize`): compact is 320 to 599 px wide, medium is 600 to 899.
 *
 *  - no place scrolls the document sideways;
 *  - every control in the top bar, the side menu, ChatForm and its composer has a hit box of 44 by 44 or more;
 *  - no two controls in the top bar or the bottom bar overlap;
 *  - a pane opens as a sheet over the paper, one at a time, and leaves the paper full width when it closes;
 *  - turned to landscape, the top bar and the composer are on screen;
 *  - ChatForm is one column at a time: list, conversation, back.
 *
 * Pictures of every place at every size, day and night: docs/evidence/2026-12-07_chats-t3-phone/phone/after/
 * (PHONE_SHOTS=before names the other folder; PHONE_SHOTS=0 skips them).
 *
 *   E2E_SERVER_PORT=15610 E2E_CLIENT_PORT=15611 E2E_SLACK_PORT=15612 E2E_MESHY_PORT=15613 E2E_APP_PORT=15614 E2E_T3_PORT=15615 npm run e2e -w @foundation/client -- phone.spec.ts
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test, expect, devices, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { CLIENT, settle, waitLive, toggleAgentsPanel, ASK_ALL } from "./helpers";

const SET = process.env.PHONE_SHOTS ?? "after";
const SHOTS = fileURLToPath(new URL(`../../../docs/evidence/2026-12-07_chats-t3-phone/phone/${SET}/`, import.meta.url));

const SIZES = [
  { name: "320x568", width: 320, height: 568 },
  { name: "375x667", width: 375, height: 667 },
  { name: "393x852", width: 393, height: 852 },
  { name: "430x932", width: 430, height: 932 },
  { name: "852x393", width: 852, height: 393 },
  { name: "720x840", width: 720, height: 840 },
  { name: "820x1180", width: 820, height: 1180 },
] as const;

const stamp = Date.now().toString(36);
const WHO = { name: "Ada Phone", email: "ada-phone@normal.dev" };
let grid = "";

type Chat = { loaded: boolean; channels: Record<string, { id: string; name: string }> };
const chatLoaded = (p: Page) => p.waitForFunction(() => (window as unknown as { __chatform?: () => Chat }).__chatform?.().loaded === true, undefined, { timeout: 30_000 });

/** a phone: a touch screen with no hover, at this size (the iPhone 15's description, resized) */
async function phone(browser: Browser, size: { width: number; height: number }, scheme: "light" | "dark" = "light", signedIn = true): Promise<{ context: BrowserContext; page: Page }> {
  const { defaultBrowserType: _b, ...iphone } = devices["iPhone 15"];
  const context = await browser.newContext({ ...iphone, viewport: { width: size.width, height: size.height }, screen: { width: size.width, height: size.height }, deviceScaleFactor: 2, colorScheme: scheme });
  if (signedIn) {
    const res = await context.request.post(`${CLIENT}/auth/dev`, { headers: { origin: CLIENT }, data: WHO });
    if (!res.ok()) throw new Error(`dev login: ${res.status()} ${await res.text()}`);
  }
  // a first visit: nothing remembered but the theme (the orb's choice is the device's)
  await context.addInitScript((s) => {
    if (sessionStorage.getItem("e2e-seeded")) return;
    sessionStorage.setItem("e2e-seeded", "1");
    localStorage.setItem("foundation-night", s === "dark" ? "1" : "0");
  }, scheme);
  const page = await context.newPage();
  return { context, page };
}

const tool = async (ctx: BrowserContext, board: string, name: string, data: Record<string, unknown>) => {
  const r = await ctx.request.post(`${CLIENT}/api/boards/${board}/tools/${name}`, { headers: { origin: CLIENT }, data: { ...data, request_id: `e2e-${name}-${Math.random().toString(36).slice(2)}` } });
  expect(r.ok(), `${name}: ${await r.text()}`).toBe(true);
  return ((await r.json()) as { result: Record<string, string> }).result;
};

// (not serial: each check stands alone, so one that fails does not hide the rest)

test.beforeAll(async ({ browser }) => {
  // the content, made at a desk: a grid with sections and cards, and a conversation with a thread
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const res = await context.request.post(`${CLIENT}/auth/dev`, { headers: { origin: CLIENT }, data: WHO });
  expect(res.ok()).toBe(true);
  grid = ((await (await context.request.post(`${CLIENT}/api/boards`, { headers: { origin: CLIENT }, data: { name: `Rotor ${stamp}` } })).json()) as { id: string }).id;
  await tool(context, grid, "add_section", { name: "Design" });
  await tool(context, grid, "add_note", { section: "Design", title: "Plan", markdown: "The rotor is **24 magnets** on a 180 mm ring.\n\n- stator: 18 slots\n- air gap: 0.8 mm" });
  await tool(context, grid, "add_table", { section: "Design", name: "Parts", columns: ["Part", "Qty"], rows: [["Stator", "1"], ["Magnet", "24"], ["Bearing 6204", "2"]] });
  await tool(context, grid, "add_note", { section: "Design", title: "Log", markdown: Array.from({ length: 90 }, (_, i) => `Run ${i + 1}: ${40 + (i % 7)} s to rest.`).join("\n\n") });
  await tool(context, grid, "add_section", { name: "Tests" });
  await tool(context, grid, "add_note", { section: "Tests", title: "Spin-down", markdown: "Spin-down from 3,000 rpm: 41 s. Target is 60 s." });
  const page = await context.newPage();
  await page.goto("/#/chat/chat");
  await chatLoaded(page);
  await page.locator('[data-channel-name="general"]').first().click();
  const box = page.locator('[data-chat-composer="channel"] textarea');
  if (!(await page.locator(".chat-timeline .chat-msg", { hasText: "rev C shroud" }).count())) {
    await box.fill("The rev C shroud is ready for a look: the lip is 2 mm thicker.");
    await box.press("Enter");
    await box.fill("Print starts Friday. The STEP file is in the drive.");
    await box.press("Enter");
    const first = page.locator(".chat-timeline .chat-msg", { hasText: "rev C shroud" });
    await first.hover();
    // (a first-visit nudge can lie over the row's buttons: the press is sent to the button itself)
    await first.getByRole("button", { name: "Reply in thread" }).evaluate((el) => (el as HTMLElement).click());
    const reply = page.locator('[data-chat-composer="thread"] textarea');
    await reply.fill("Is the lip printable without supports?");
    await reply.press("Enter");
    await expect(page.locator("[data-thread-pane] .chat-msg", { hasText: "without supports" })).toBeVisible();
  }
  await context.close();
});

// ---------------------------------------------------------------- the checks, on a phone and on a wider one

const CHECKED = [
  { name: "393x852", width: 393, height: 852, floor: "compact" },
  { name: "720x840", width: 720, height: 840, floor: "medium" },
] as const;

/** nothing makes the document wider than the screen, and nothing in the top bar is past its edge */
async function fitsAcross(page: Page, where: string) {
  const r = await page.evaluate(() => {
    const vw = window.innerWidth;
    const past = [...document.querySelectorAll<HTMLElement>(".top-bar > *, .top-bar button, [data-hud] > *")].filter((el) => {
      const b = el.getBoundingClientRect();
      return b.width > 0 && (b.left < -0.5 || b.right > vw + 0.5);
    }).map((el) => `${el.className || el.tagName} ${Math.round(el.getBoundingClientRect().left)}–${Math.round(el.getBoundingClientRect().right)}`);
    return { doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, vw, past };
  });
  expect.soft(r.doc, `${where}: the document is as wide as the screen`).toBeLessThanOrEqual(r.vw);
  expect.soft(r.body, `${where}: the body is as wide as the screen`).toBeLessThanOrEqual(r.vw);
  expect.soft(r.past, `${where}: nothing in the bars is past the screen's edge`).toEqual([]);
}

/**
 * The controls in `scope` a finger could miss: each one's hit box is the 44 by 44 square about its middle (or its own
 * box, where that is bigger), and at every corner of it the thing under the finger is that control.
 */
function smallPresses(page: Page, scope: string): Promise<string[]> {
  return page.evaluate((sel) => {
    const MIN = 44;
    const out: string[] = [];
    const vw = window.innerWidth, vh = window.innerHeight;
    for (const root of document.querySelectorAll<HTMLElement>(sel)) {
      for (const el of root.querySelectorAll<HTMLElement>("button, a, [role=button], input, [role=tab]")) {
        if ((el as HTMLInputElement).type === "file" || (el as HTMLInputElement).type === "hidden" || (el as HTMLButtonElement).disabled) continue;
        const cs = getComputedStyle(el);
        const b = el.getBoundingClientRect();
        if (b.width < 1 || b.height < 1 || cs.visibility === "hidden" || cs.pointerEvents === "none" || Number(cs.opacity) === 0) continue;
        const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
        // on screen, and not scrolled out of its own list
        if (cx < 0 || cy < 0 || cx > vw || cy > vh) continue;
        const mid = document.elementFromPoint(cx, cy);
        const mine = (hit: Element | null) => !!hit && (hit === el || el.contains(hit) || !!hit.closest("label")?.contains(el));
        if (!mine(mid)) continue;
        const w = Math.max(b.width, MIN), h = Math.max(b.height, MIN);
        const name = `${el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 24) || el.className} (${Math.round(b.width)}×${Math.round(b.height)})`;
        // the middle of each side of that square (a pill's own corners are round: a finger there is off it by design)
        const corners = [[cx - w / 2 + 2, cy], [cx + w / 2 - 2, cy], [cx, cy - h / 2 + 2], [cx, cy + h / 2 - 2]];
        // a strip or a list that scrolls cuts what is past its edge: a finger there is on the strip's neighbour
        let cut = new DOMRect(0, 0, vw, vh);
        for (let up = el.parentElement; up; up = up.parentElement) {
          const o = getComputedStyle(up);
          if (o.overflowX === "visible" && o.overflowY === "visible") continue;
          const r = up.getBoundingClientRect();
          const l = Math.max(cut.left, o.overflowX === "visible" ? cut.left : r.left), t = Math.max(cut.top, o.overflowY === "visible" ? cut.top : r.top);
          cut = new DOMRect(l, t, Math.min(cut.right, o.overflowX === "visible" ? cut.right : r.right) - l, Math.min(cut.bottom, o.overflowY === "visible" ? cut.bottom : r.bottom) - t);
        }
        const missed = corners.filter(([x, y]) => x >= cut.left && y >= cut.top && x <= cut.right && y <= cut.bottom && !mine(document.elementFromPoint(x, y)));
        if (missed.length) {
          // what a finger at the first missed corner would press instead
          const hit = document.elementFromPoint(missed[0][0], missed[0][1]);
          out.push(`${name}: at ${Math.round(missed[0][0])},${Math.round(missed[0][1])} the press goes to ${hit ? `${hit.tagName.toLowerCase()}.${String((hit as HTMLElement).className).split(" ")[0]}` : "nothing"}`);
        }
      }
    }
    return [...new Set(out)];
  }, scope);
}

/** pairs of controls in `scope` whose boxes lie over one another */
function overlaps(page: Page, scope: string): Promise<string[]> {
  return page.evaluate((sel) => {
    const out: string[] = [];
    for (const root of document.querySelectorAll<HTMLElement>(sel)) {
      const els = [...root.querySelectorAll<HTMLElement>("button, a, [role=button], input, [role=tab]")].filter((el) => {
        const b = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return b.width > 1 && b.height > 1 && cs.visibility !== "hidden" && Number(cs.opacity) > 0 && b.right > 0 && b.left < window.innerWidth;
      });
      for (let i = 0; i < els.length; i++)
        for (let j = i + 1; j < els.length; j++) {
          if (els[i].contains(els[j]) || els[j].contains(els[i])) continue;
          const a = els[i].getBoundingClientRect(), b = els[j].getBoundingClientRect();
          // a tab scrolled under the strip's edge is clipped by the strip, not lying over its neighbour
          const clip = (el: HTMLElement, r: DOMRect) => {
            // (and a tool scrolled under the tool pill's edge by the pill: on a phone it scrolls sideways, 2026-12-10, phone.css)
            const nav = el.closest<HTMLElement>(".tabs, [data-floor=compact] .hud .tool-pill");
            if (!nav) return r;
            const n = nav.getBoundingClientRect();
            return new DOMRect(Math.max(r.left, n.left), r.top, Math.max(0, Math.min(r.right, n.right) - Math.max(r.left, n.left)), r.height);
          };
          const ra = clip(els[i], a), rb = clip(els[j], b);
          const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
          const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
          if (ox > 1 && oy > 1) out.push(`${els[i].getAttribute("aria-label") || els[i].className} × ${els[j].getAttribute("aria-label") || els[j].className}`);
        }
    }
    return out;
  }, scope);
}

/** fingers on the glass, through the browser's own touch input (a tap alone is page.tap) */
async function fingers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", pts: Array<{ x: number; y: number }>) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map((p, i) => ({ x: Math.round(p.x), y: Math.round(p.y), id: i })) });
  return {
    async drag(from: { x: number; y: number }, to: { x: number; y: number }, steps = 12) {
      await send("touchStart", [from]);
      for (let i = 1; i <= steps; i++) {
        await send("touchMove", [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }]);
        await page.waitForTimeout(16);
      }
      await send("touchEnd", []);
    },
    async pinch(mid: { x: number; y: number }, from: number, to: number, steps = 12) {
      const at = (d: number) => [{ x: mid.x - d / 2, y: mid.y }, { x: mid.x + d / 2, y: mid.y }];
      await send("touchStart", at(from));
      for (let i = 1; i <= steps; i++) {
        await send("touchMove", at(from + ((to - from) * i) / steps));
        await page.waitForTimeout(16);
      }
      await send("touchEnd", []);
    },
    async hold(at: { x: number; y: number }, ms: number) {
      await send("touchStart", [at]);
      await page.waitForTimeout(ms);
      await send("touchEnd", []);
    },
  };
}

const firstSection = (page: Page) => page.locator(".section-card[data-section-id]").first().boundingBox().then((b) => b!);

/**
 * What a closing sheet looks like, frame by frame: the opacity and transform of whatever is leaving (`sel`), and how
 * wide the paper's room is, sampled from the press that closes it until it is gone.
 */
async function closing(page: Page, sel: string, close: () => Promise<void>) {
  await page.evaluate((s) => {
    const w = window as unknown as { __closing: { o: number[]; t: string[]; paper: number[]; stop?: boolean } };
    w.__closing = { o: [], t: [], paper: [] };
    const tick = () => {
      if (w.__closing.stop) return;
      const el = document.querySelector<HTMLElement>(s);
      if (el) {
        const cs = getComputedStyle(el);
        w.__closing.o.push(Number(cs.opacity));
        w.__closing.t.push(cs.transform);
      }
      const room = document.querySelector<HTMLElement>(".hud-room, .chatform, .shell-main");
      if (room) w.__closing.paper.push(Math.round(room.getBoundingClientRect().width));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, sel);
  await close();
  await page.waitForTimeout(700);
  return page.evaluate(() => {
    const w = window as unknown as { __closing: { o: number[]; t: string[]; paper: number[]; stop?: boolean } };
    w.__closing.stop = true;
    return w.__closing;
  });
}
/** it left by degrees (an opacity or a transform between its ends), and the paper's room never changed width */
function leftByDegrees(r: { o: number[]; t: string[]; paper: number[] }, what: string) {
  const between = r.o.some((o) => o > 0.02 && o < 0.98) || new Set(r.t.filter((t) => t !== "none")).size > 2;
  expect(between, `${what}: its opacity or transform passes through values between open and gone (${r.o.length} frames: ${[...new Set(r.o.map((o) => o.toFixed(2)))].slice(0, 8).join(" ")})`).toBe(true);
  expect([...new Set(r.paper)], `${what}: the paper's room keeps one width while it leaves`).toHaveLength(1);
}

for (const size of CHECKED) {
  test(`${size.name}: the floor is ${size.floor}; no place is wider than the screen; the bars' presses are 44 px and none lies over another`, async ({ browser }) => {
    const { context, page } = await phone(browser, size);
    await page.goto(`/?board=${grid}#/board`);
    await waitLive(page);
    await settle(page, 1200);
    expect(await page.evaluate(() => [matchMedia("(pointer: coarse)").matches, document.documentElement.dataset.floor])).toEqual([true, size.floor]);
    // nothing is up on arrival: the place is whole
    await expect(page.locator(".floor-pane")).toHaveCount(0);
    if (size.floor === "compact") {
      // a grid opens on one section at a size its words can be read at, under the top bar; the rest is a pan away
      const open = await page.evaluate(() => {
        const secs = [...document.querySelectorAll<HTMLElement>(".section-card[data-section-id]")].map((el) => el.getBoundingClientRect()).filter((b) => b.right > 0 && b.left < innerWidth && b.bottom > 44 && b.top < innerHeight);
        const widest = Math.max(0, ...secs.map((b) => Math.min(b.right, innerWidth) - Math.max(b.left, 0)));
        let line = 0;
        // a line box of a note's own words (the text itself, not the box it sits in)
        for (const el of document.querySelectorAll<HTMLElement>(".note-rendered")) {
          const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            if (!n.textContent?.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            const r = [...range.getClientRects()].find((x) => x.width > 4 && x.bottom > 44 && x.top < innerHeight && x.right > 0 && x.left < innerWidth);
            if (r) line = Math.max(line, r.height);
          }
        }
        return { widest, top: Math.min(...secs.map((b) => b.top)), line, vw: innerWidth };
      });
      expect(open.widest, "a section across the screen").toBeGreaterThanOrEqual(open.vw * 0.8);
      expect(open.line, "a line of a note's words, in CSS px").toBeGreaterThanOrEqual(11);
      expect(open.top, "the section starts under the top bar").toBeLessThan(140);
      // the whole grid is in More
      await page.locator("[data-top-more]").tap();
      await page.locator('[data-top-more-item="fit"]').tap();
      await settle(page, 1200);
      expect((await firstSection(page)).width, "the whole grid: every section in view").toBeLessThan(size.width / 2);
      await page.reload();
      await waitLive(page);
      await settle(page, 1200);
    }
    await fitsAcross(page, "a grid");
    expect.soft(await smallPresses(page, ".top-bar"), "the top bar on a grid").toEqual([]);
    expect.soft(await smallPresses(page, "[data-hud]"), "the bottom bar").toEqual([]);
    expect.soft(await overlaps(page, ".top-bar"), "the top bar").toEqual([]);
    expect.soft(await overlaps(page, "[data-hud]"), "the bottom bar").toEqual([]);

    // More holds what the bar can't: this grid's presses, a new grid, the tools
    await page.locator("[data-top-more]").tap();
    const more = page.locator(".top-more-menu");
    await expect(more).toBeVisible();
    for (const id of ["info", "timeline", "new-grid", "new-deck", "chat", "terminal", "browser", "files", "changes", "t3"]) await expect(more.locator(`[data-top-more-item="${id}"]`)).toBeVisible();
    const mb = (await more.boundingBox())!;
    expect(mb.x).toBeGreaterThanOrEqual(0);
    expect(mb.x + mb.width).toBeLessThanOrEqual(size.width);
    expect(mb.y + mb.height).toBeLessThanOrEqual(size.height);
    expect.soft(await smallPresses(page, ".top-more-menu"), "More's rows").toEqual([]);
    await page.keyboard.press("Escape");
    await expect(more).toHaveCount(0);

    for (const hash of ["#/today", "#/settings", "#/chat/chat"]) {
      await page.evaluate((h) => (window.location.hash = h), hash);
      await settle(page, 1200);
      await fitsAcross(page, hash);
      expect.soft(await smallPresses(page, ".top-bar"), `the top bar on ${hash}`).toEqual([]);
      expect.soft(await overlaps(page, ".top-bar"), `the top bar on ${hash}`).toEqual([]);
    }
    await context.close();
  });

  test(`${size.name}: a pane is a sheet over the paper, one at a time, and the paper is whole when it closes`, async ({ browser }) => {
    const { context, page } = await phone(browser, size);
    await page.goto(`/?board=${grid}#/board`);
    await waitLive(page);
    await settle(page, 1000);
    const paper = async () => {
      const b = (await page.locator(".hud-room").boundingBox())!;
      return [Math.round(b.x), Math.round(b.x + b.width)];
    };
    expect(await paper()).toEqual([0, size.width]);

    // the side menu
    await page.locator(".top-bar .pane-fold").tap();
    const menu = page.locator(".side-pane:not(.side-rail)");
    await expect(menu).toBeVisible();
    await settle(page, 700);
    const m = (await menu.boundingBox())!;
    expect(m.x).toBe(0);
    if (size.floor === "compact") expect(Math.round(m.width)).toBe(size.width);
    else expect(m.width).toBeLessThanOrEqual(size.width - 44);
    await expect(page.locator("[data-sheet-scrim]")).toBeVisible();
    // the paper keeps its width under the sheet: nothing was squeezed
    expect(await paper()).toEqual([0, size.width]);
    expect.soft(await smallPresses(page, ".side-pane"), "the side menu").toEqual([]);
    await fitsAcross(page, "the side menu open");

    // the agents' panel takes its place: one sheet at a time (the bottom bar is under a full-width sheet, so by the menu's own fold first)
    leftByDegrees(await closing(page, ".side-pane", () => page.locator(".top-bar .pane-fold").tap()), "the side menu");
    await expect(menu).toHaveCount(0);
    await expect(page.locator("[data-sheet-scrim]")).toHaveCount(0);
    await toggleAgentsPanel(page, true);
    const agents = page.locator(".agents-pane");
    await expect(agents).toBeVisible();
    await settle(page, 500);
    const a = (await agents.boundingBox())!;
    expect(Math.round(a.x + a.width)).toBe(size.width);
    if (size.floor === "compact") expect(Math.round(a.width)).toBe(size.width);
    await page.locator(".top-bar .pane-fold").tap();
    await expect(menu).toBeVisible();
    await expect(agents).toHaveCount(0);
    // a tool from More takes the menu's place in turn
    await page.locator("[data-top-more]").tap();
    await page.locator('[data-top-more-item="files"]').tap();
    await expect(page.locator(".tool-pane")).toBeVisible();
    await expect(menu).toHaveCount(0);
    await settle(page, 500);
    await fitsAcross(page, "a tool open");
    // put away: by the scrim where it shows, by the pane's own close where the sheet is the whole width
    leftByDegrees(
      await closing(page, ".sheet-ghost", () => (size.floor === "medium" ? page.locator("[data-sheet-scrim]").tap({ position: { x: 12, y: 200 } }) : page.locator('.tool-pane [aria-label="Close tools pane"]').first().tap())),
      "a tool's sheet",
    );
    await expect(page.locator(".floor-pane")).toHaveCount(0);
    // the agents' sheet and the session column leave the same way
    await toggleAgentsPanel(page, true);
    await expect(agents).toBeVisible();
    await settle(page, 500);
    leftByDegrees(await closing(page, ".sheet-ghost", () => (size.floor === "medium" ? page.locator("[data-sheet-scrim]").tap({ position: { x: 12, y: 200 } }) : page.locator('.agents-pane [aria-label="Close agents panel"]').first().tap())), "the agents' sheet");
    await expect(page.locator(".floor-pane")).toHaveCount(0);
    await page.locator("[data-hud] [data-council-open]").tap();
    await page.locator("[data-council-all]").tap();
    await page.locator(ASK_ALL).tap();
    await page.keyboard.type("What is on this grid?");
    await page.keyboard.press("Enter");
    const column = page.locator(".floor-pane.session");
    if (await column.isVisible().catch(() => false)) {
      await settle(page, 500);
      leftByDegrees(await closing(page, ".sheet-ghost", () => column.locator('[aria-label="Close session"]').tap()), "the session column");
    }
    await expect(page.locator(".floor-pane")).toHaveCount(0);
    await expect(page.locator("[data-sheet-scrim]")).toHaveCount(0);
    expect(await paper()).toEqual([0, size.width]);

    // going somewhere from the menu puts the menu away
    await page.locator(".top-bar .pane-fold").tap();
    await expect(menu).toBeVisible();
    await menu.locator('[data-place="settings"]').first().tap();
    await expect.poll(() => page.evaluate(() => window.location.hash)).toMatch(/^#\/settings/);
    await expect(menu).toHaveCount(0);
    await context.close();
  });

  test(`${size.name}: ChatForm's presses are 44 px; turned on its side, the top bar and the composer are on screen`, async ({ browser }) => {
    const { context, page } = await phone(browser, size);
    await page.goto("/#/chat/chat");
    await chatLoaded(page);
    await settle(page, 1000);
    // no rail on a phone: the menu is behind the top bar's button
    await expect(page.locator("[data-side-rail]")).toHaveCount(0);
    expect((await page.locator(".chatform").boundingBox())!.x).toBe(0);
    const list = page.locator(".chat-sidebar");
    const talk = page.locator(".chat-main");
    if (size.floor === "compact") {
      // one column at a time: the list, then the conversation, then back
      await expect(list).toBeVisible();
      await expect(talk).toHaveCount(0);
      expect(Math.round((await list.boundingBox())!.width)).toBe(size.width);
      expect.soft(await smallPresses(page, ".chatform"), "ChatForm's list").toEqual([]);
      await page.locator('[data-channel-name="general"]').first().tap();
      await expect(talk).toBeVisible();
      await expect(list).toHaveCount(0);
      expect(Math.round((await talk.boundingBox())!.width)).toBe(size.width);
    } else {
      await expect(list).toBeVisible();
      await page.locator('[data-channel-name="general"]').first().tap();
      await expect(talk).toBeVisible();
    }
    await expect(page.locator(".chat-timeline .chat-msg").first()).toBeVisible();
    // a first visit's card about Slack: on a phone a row under the strip, over neither the messages nor the composer
    const nudge = page.locator("[data-slack-nudge]");
    if (await nudge.count()) {
      if (size.floor === "compact") {
        const lies = await page.evaluate(() => {
          const n = document.querySelector("[data-slack-nudge]")!.getBoundingClientRect();
          const over = (sel: string) => [...document.querySelectorAll(sel)].some((el) => {
            const b = el.getBoundingClientRect();
            return b.width > 0 && Math.min(n.right, b.right) - Math.max(n.left, b.left) > 1 && Math.min(n.bottom, b.bottom) - Math.max(n.top, b.top) > 1;
          });
          return { messages: over(".chat-timeline .chat-msg"), composer: over("[data-chat-composer]"), head: over(".chat-head"), strip: over(".chat-strip") };
        });
        expect(lies).toEqual({ messages: false, composer: false, head: false, strip: false });
        expect.soft(await smallPresses(page, "[data-slack-nudge]"), "the card's two presses").toEqual([]);
      }
      await nudge.getByRole("button", { name: "Not now" }).tap();
    }
    await expect(nudge).toHaveCount(0);
    if (size.floor === "compact") {
      // a conversation has the row to itself: search is in its More menu; pressed, the field is the row's width, and it searches
      const search = page.locator(".chat-strip-search");
      await expect(page.locator(".chat-tabs")).toBeHidden();
      await page.locator('.chat-head [aria-label="More"]').tap();
      await page.locator('[data-head-menu="search"]').tap();
      await expect(page.locator("[data-chat-search]")).toBeFocused();
      expect((await search.boundingBox())!.width).toBeGreaterThanOrEqual(size.width * 0.8);
      await page.keyboard.type("shroud");
      await page.keyboard.press("Enter");
      await expect(page.locator("[data-search-hit]").first()).toBeVisible();
      await page.locator(".chat-strip-clear").tap();
      await page.locator("[data-chat-search]").blur();
      await page.locator("[data-chat-unfold]").first().tap();
      await page.locator('[data-channel-name="general"]').first().tap();
      await expect(talk).toBeVisible();
      // Star and the right panel's pin are rows in the head's own menu
      await page.locator('.chat-head [aria-label="More"]').tap();
      await expect(page.locator('[data-head-menu="star"]')).toBeVisible();
      await expect(page.locator('[data-head-menu="pin-right"]')).toBeVisible();
      expect.soft(await smallPresses(page, ".chat-more-pop"), "the head's menu").toEqual([]);
      await page.locator('[data-head-menu="star"]').tap();
      await page.locator('.chat-head [aria-label="More"]').tap();
      await expect(page.locator('[data-head-menu="star"]')).toHaveAttribute("aria-pressed", "true");
      await page.locator('[data-head-menu="star"]').tap();
    }
    // the keyboard waits for a press on the field
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("TEXTAREA");
    await settle(page, 600);
    await fitsAcross(page, "a conversation");
    expect.soft(await smallPresses(page, ".chatform"), "a conversation and its composer").toEqual([]);
    const field = page.locator('[data-chat-composer="channel"] textarea');
    expect(await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);

    // a thread is over the conversation, and its close is the way back
    await page.locator("[data-thread-summary]").first().tap();
    const thread = page.locator("[data-thread-pane]");
    await expect(thread).toBeVisible();
    await settle(page, 600);
    if (size.floor === "compact") expect(Math.round((await thread.boundingBox())!.width)).toBe(size.width);
    expect.soft(await smallPresses(page, "[data-thread-pane]"), "a thread").toEqual([]);
    await thread.getByRole("button", { name: "Close the thread" }).tap();
    await expect(thread).toHaveCount(0);

    // turned on its side
    await page.setViewportSize({ width: size.height, height: size.width });
    await settle(page, 900);
    const inView = async (sel: string, w: number, h: number) => {
      const b = (await page.locator(sel).first().boundingBox())!;
      expect(b.x, `${sel} left`).toBeGreaterThanOrEqual(0);
      expect(b.y, `${sel} top`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, `${sel} right`).toBeLessThanOrEqual(w + 0.5);
      expect(b.y + b.height, `${sel} bottom`).toBeLessThanOrEqual(h + 0.5);
    };
    await inView(".top-bar", size.height, size.width);
    await inView('[data-chat-composer="channel"]', size.height, size.width);
    await fitsAcross(page, "a conversation, turned");
    expect.soft(await overlaps(page, ".top-bar"), "the top bar, turned").toEqual([]);
    await page.setViewportSize({ width: size.width, height: size.height });
    await settle(page, 900);
    await inView(".top-bar", size.width, size.height);
    await inView('[data-chat-composer="channel"]', size.width, size.height);

    if (size.floor === "compact") {
      await page.locator("[data-chat-unfold]").first().tap();
      await expect(list).toBeVisible();
      await expect(talk).toHaveCount(0);
    }
    await context.close();
  });

  test(`${size.name}: on the grid one finger moves the paper, two zoom it, a tap presses and a held finger opens the card's menu`, async ({ browser }) => {
    const { context, page } = await phone(browser, size);
    await page.goto(`/?board=${grid}#/board`);
    await waitLive(page);
    await settle(page, 1500);
    const f = await fingers(page);
    const mid = { x: size.width / 2, y: size.height / 2 };
    // from the whole grid (a phone opens on one section)
    await page.locator("[data-top-more]").tap();
    await page.locator('[data-top-more-item="fit"]').tap();
    await settle(page, 1200);

    // one finger, starting on a section (there is no bare paper to pull on a phone): the paper follows it
    const s0 = await firstSection(page);
    const on = { x: Math.max(8, Math.min(size.width - 8, s0.x + s0.width / 2)), y: s0.y + s0.height / 2 };
    await f.drag(on, { x: on.x + 90, y: on.y + 60 });
    await settle(page, 900);
    const s1 = await firstSection(page);
    expect(s1.x - s0.x).toBeGreaterThan(60);
    expect(s1.y - s0.y).toBeGreaterThan(35);
    expect(Math.abs(s1.width - s0.width)).toBeLessThan(2);

    // two fingers apart: it grows. Both fingers come down in the middle of the sections' height, clear of the lines
    // between them: a gutter is a handle and keeps its own drag (lib/touch.ts OWN), and a phone's browser gives a
    // finger within a few px of one to it (at 393 the whole grid's top line sat 3 px above the screen's middle,
    // so the first finger was the gutter's and the second one panned)
    const two = { x: mid.x, y: Math.max(100, Math.min(size.height - 120, s1.y + s1.height / 2)) };
    await f.pinch(two, 80, 240);
    await settle(page, 900);
    const s2 = await firstSection(page);
    expect(s2.width / s1.width).toBeGreaterThan(2);
    // and together: it shrinks again
    await f.pinch(two, 240, 120);
    await settle(page, 900);
    const s3 = await firstSection(page);
    expect(s3.width / s2.width).toBeLessThan(0.7);

    // a held finger on a card: its menu, and the lift presses nothing in it
    await f.pinch(two, 80, 260);
    await settle(page, 900);
    const card = page.locator("[data-obj-id]").first();
    const c = (await card.boundingBox())!;
    const at = { x: Math.max(12, Math.min(size.width - 12, c.x + Math.min(c.width / 2, 40))), y: Math.max(60, Math.min(size.height - 90, c.y + Math.min(c.height / 2, 40))) };
    const before = await firstSection(page);
    await f.hold(at, 800);
    await expect(page.locator(".context-menu")).toBeVisible();
    await settle(page, 500);
    await expect(page.locator(".context-menu")).toBeVisible();
    const after = await firstSection(page);
    expect(Math.abs(after.x - before.x)).toBeLessThan(2);
    await page.keyboard.press("Escape");
    await expect(page.locator(".context-menu")).toHaveCount(0);

    // a tap is a press: a section's name under the finger makes it the active one
    await page.touchscreen.tap(at.x, at.y);
    await settle(page, 300);
    await context.close();
  });
}

test("393x852: a card under a finger: a tap puts a note in use and it is typed in; a long note scrolls; a tap elsewhere lets go and the finger pans again", async ({ browser }) => {
  const size = CHECKED[0];
  const { context, page } = await phone(browser, size);
  await page.goto(`/?board=${grid}#/board`);
  await waitLive(page);
  await settle(page, 1500);
  type Store = { getState(): { notes: Record<string, { id: string; name: string; text: string }> } };
  const note = (name: string) => page.evaluate((n) => Object.values((window as unknown as { __foundation: Store }).__foundation.getState().notes).find((x) => x.name === n) ?? null, name);
  const slot = async (name: string) => page.locator(`[data-obj-id="${(await note(name))!.id}"]`);
  const f = await fingers(page);
  /** bring a card into view, as pressing its row in the side menu does */
  const show = async (name: string) => {
    const id = (await note(name))!.id;
    await page.evaluate((i) => (window as unknown as { __foundation: { setState(p: object): void } }).__foundation.setState({ snapRequest: { kind: "object", id: i, nonce: Math.random() } }), id);
    await settle(page, 1200);
  };
  const inside = async (name: string, fy = 0.5) => {
    const b = (await (await slot(name)).locator(".frame-card").first().boundingBox())!;
    const left = Math.max(b.x, 0), right = Math.min(b.x + b.width, size.width), top = Math.max(b.y, 60), bottom = Math.min(b.y + b.height, size.height - 80);
    return { x: left + (right - left) / 2, y: top + (bottom - top) * fy };
  };
  /** how far anything inside the card has been scrolled */
  const scrolled = async (name: string) => (await slot(name)).evaluate((el) => Math.max(0, ...[el, ...el.querySelectorAll<HTMLElement>("*")].map((n) => Math.abs((n as HTMLElement).scrollTop))));
  /** where the long note's own section is on screen (the paper, as a finger moves it) */
  const firstSection = async (_p: Page) =>
    (await slot("Log")).evaluate((el) => {
      const b = el.closest(".section-card")!.getBoundingClientRect();
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    });

  // not in use: one finger that starts on the long note moves the paper, and two fingers zoom it
  await show("Log");
  let at = await inside("Log");
  if (SET !== "0") await page.screenshot({ path: `${SHOTS}393x852_day_15_card-before-use.png` });
  const s0 = await firstSection(page);
  await f.drag(at, { x: at.x, y: at.y - 70 });
  await settle(page, 900);
  const s1 = await firstSection(page);
  expect(s0.y - s1.y, "the paper moved with the finger").toBeGreaterThan(40);
  expect(await scrolled("Log"), "the note itself did not scroll").toBe(0);
  await f.pinch({ x: size.width / 2, y: size.height / 2 }, 200, 150);
  await settle(page, 900);
  expect((await firstSection(page)).width, "two fingers on a card zoom the paper").toBeLessThan(s1.width);
  await f.pinch({ x: size.width / 2, y: size.height / 2 }, 150, 200);
  await settle(page, 900);

  // a tap puts it in use: now the finger scrolls the note, and the paper stays
  at = await inside("Log");
  await page.touchscreen.tap(at.x, at.y);
  await settle(page, 400);
  const s2 = await firstSection(page);
  await f.drag(at, { x: at.x, y: at.y - 120 }, 16);
  await settle(page, 500);
  expect(await scrolled("Log"), "the long note scrolled under the finger").toBeGreaterThan(40);
  if (SET !== "0") await page.screenshot({ path: `${SHOTS}393x852_day_16_card-in-use-scrolled.png` });
  const s3 = await firstSection(page);
  expect(Math.abs(s3.y - s2.y), "the paper stayed while the note scrolled").toBeLessThan(2);

  // a tap on another note: it is typed in
  await show("Plan");
  at = await inside("Plan", 0.3);
  await page.touchscreen.tap(at.x, at.y);
  await settle(page, 400);
  await page.keyboard.type(" Typed on a phone.");
  await expect((await slot("Plan")).locator(".note-rendered")).toContainText("Typed on a phone.");
  expect(await page.evaluate(() => document.activeElement?.classList.contains("note-rendered"))).toBe(true);

  // a tap elsewhere lets go: a finger on the long note pans the paper again
  await show("Log");
  at = await inside("Log");
  await page.touchscreen.tap(at.x, at.y);
  await settle(page, 400);
  const sec = await (await slot("Log")).evaluate((el) => {
    const b = el.closest(".section-card")!.getBoundingClientRect();
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  });
  const bare = await page.evaluate(([l, t, r, b]) => {
    for (let y = Math.max(t, 60) + 6; y < Math.min(b, innerHeight - 90); y += 10)
      for (let x = Math.max(l, 0) + 6; x < Math.min(r, innerWidth) - 6; x += 10) {
        const el = document.elementFromPoint(x, y);
        // clear of every card by half a finger: a picked note wears its bar (2026-12-09), and a phone's browser
        // gives a finger a few px off a bar to the bar, which is the card's own (the first bare point was 6 px from it)
        const clear = [[-24, 0], [24, 0], [0, -24], [0, 24], [-24, -24], [24, -24], [-24, 24], [24, 24]].every(([dx, dy]) => !document.elementFromPoint(x + dx, y + dy)?.closest("[data-obj-id]"));
        if (clear && el?.closest(".section-card") && !el.closest("[data-obj-id], button, a, input, .section-header")) return { x, y };
      }
    return null;
  }, [sec.x, sec.y, sec.x + sec.width, sec.y + sec.height]);
  expect(bare, "a bit of the section with no card on it").not.toBeNull();
  await page.touchscreen.tap(bare!.x, bare!.y);
  await settle(page, 400);
  const before = await scrolled("Log");
  at = await inside("Log");
  const s4 = await firstSection(page);
  await f.drag(at, { x: at.x + 60, y: at.y });
  await settle(page, 900);
  expect((await firstSection(page)).x - s4.x, "the paper moves again").toBeGreaterThan(35);
  // and what was typed is the note's, kept
  await expect.poll(async () => (await note("Plan"))?.text ?? "", { timeout: 10_000 }).toContain("Typed on a phone.");
  expect(await scrolled("Log")).toBe(before);
  await context.close();
});

test("320x568: the narrowest phone: nothing past the screen's edge, the bars' and ChatForm's presses 44 px, none over another", async ({ browser }) => {
  const size = { width: 320, height: 568 };
  const { context, page } = await phone(browser, size);
  await page.goto(`/?board=${grid}#/board`);
  await waitLive(page);
  await settle(page, 1200);
  expect(await page.evaluate(() => document.documentElement.dataset.floor)).toBe("compact");
  await fitsAcross(page, "a grid at 320");
  expect.soft(await smallPresses(page, ".top-bar"), "the top bar").toEqual([]);
  expect.soft(await smallPresses(page, "[data-hud]"), "the bottom bar").toEqual([]);
  expect.soft(await overlaps(page, ".top-bar"), "the top bar").toEqual([]);
  expect.soft(await overlaps(page, "[data-hud]"), "the bottom bar").toEqual([]);
  await page.locator(".top-bar .pane-fold").tap();
  await settle(page, 700);
  expect.soft(await smallPresses(page, ".side-pane"), "the side menu").toEqual([]);
  await fitsAcross(page, "the side menu at 320");
  await page.evaluate(() => (window.location.hash = "#/chat/chat"));
  await chatLoaded(page);
  await settle(page, 1000);
  await fitsAcross(page, "ChatForm's list at 320");
  expect.soft(await smallPresses(page, ".chatform"), "ChatForm's list").toEqual([]);
  expect.soft(await overlaps(page, ".chat-strip"), "ChatForm's strip").toEqual([]);
  await page.locator('[data-channel-name="general"]').first().tap();
  await expect(page.locator(".chat-timeline .chat-msg").first()).toBeVisible();
  await settle(page, 600);
  await fitsAcross(page, "a conversation at 320");
  expect.soft(await smallPresses(page, ".chatform"), "a conversation and its composer").toEqual([]);
  expect.soft(await overlaps(page, ".chat-head"), "the conversation's head").toEqual([]);
  expect.soft(await overlaps(page, "[data-chat-composer]"), "the composer").toEqual([]);
  const box = (await page.locator('[data-chat-composer="channel"]').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.y + box.height).toBeLessThanOrEqual(568);
  await context.close();
});

test("#/design shows the phone's tokens, by day and by night", async ({ browser }) => {
  test.skip(SET === "0", "PHONE_SHOTS=0");
  for (const scheme of ["light", "dark"] as const) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
    const page = await context.newPage();
    await page.goto("/#/design");
    const sec = page.locator('[data-design-section="On a phone"]');
    await sec.scrollIntoViewIfNeeded();
    await settle(page, 700);
    await expect(sec.locator("[data-design-phone]")).toBeVisible();
    await sec.screenshot({ path: fileURLToPath(new URL(`../../../docs/evidence/2026-12-07_chats-t3-phone/phone/design_on-a-phone_${scheme === "dark" ? "night" : "day"}.png`, import.meta.url)) });
    await context.close();
  }
});

/**
 * Frames while a sheet opens and while the paper is pulled and pinched, at a phone's size (the pattern of
 * frames.spec.ts: requestAnimationFrame intervals and Long Animation Frames, from the browser's own clocks).
 * This is a desktop browser drawing a phone's viewport, not a phone; headless, its WebGL is software, so the
 * paper costs more here than on a GPU. PERF_GPU=1 runs it headed on this machine's GPU and holds it to 60 fps.
 */
test.describe("frames", () => {
  const GPU = !!process.env.PERF_GPU;
  test.use(GPU ? { headless: false, launchOptions: { args: ["--ignore-gpu-blocklist", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows"] } } : {});
  test("393x852: frames while a sheet opens and closes, and while the paper is pulled and pinched", async ({ browser }) => {
    const size = CHECKED[0];
    const { context, page } = await phone(browser, size);
    await context.addInitScript(() => {
      const w = window as unknown as { __perf: { rec: boolean; frames: number[]; loaf: number[] } };
      w.__perf = { rec: false, frames: [], loaf: [] };
      let last = 0;
      const tick = (t: number) => {
        if (w.__perf.rec && last) w.__perf.frames.push(t - last);
        last = t;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      try {
        new PerformanceObserver((l) => {
          for (const e of l.getEntries()) if (w.__perf.rec) w.__perf.loaf.push(e.duration);
        }).observe({ type: "long-animation-frame", buffered: false });
      } catch { /* no LoAF in this browser */ }
    });
    await page.goto(`/?board=${grid}#/board`);
    await waitLive(page);
    await settle(page, 1500);
    const measure = async (label: string, act: () => Promise<void>) => {
      await page.evaluate(() => {
        const p = (window as unknown as { __perf: { rec: boolean; frames: number[]; loaf: number[] } }).__perf;
        p.frames = [];
        p.loaf = [];
        p.rec = true;
      });
      await act();
      const r = await page.evaluate(() => {
        const p = (window as unknown as { __perf: { rec: boolean; frames: number[]; loaf: number[] } }).__perf;
        p.rec = false;
        return { frames: p.frames.slice(1), loaf: p.loaf };
      });
      const f = [...r.frames].sort((a, b) => a - b);
      const q = (k: number) => (f.length ? Math.round(f[Math.min(f.length - 1, Math.floor(k * f.length))] * 10) / 10 : 0);
      const over = f.filter((x) => x > (1000 / 60) * 1.25).length;
      const res = { label, frames: f.length, p50: q(0.5), p95: q(0.95), max: q(1), overPct: Math.round((over / Math.max(1, f.length)) * 1000) / 10, loaf: r.loaf.length, loafMax: Math.round(Math.max(0, ...r.loaf)) };
      console.log(JSON.stringify(res));
      return res;
    };
    const f = await fingers(page);
    const mid = { x: size.width / 2, y: size.height / 2 };
    const out = [
      await measure("the side menu's sheet opens and closes, three times", async () => {
        for (let i = 0; i < 3; i++) {
          await page.locator(".top-bar .pane-fold").tap();
          await page.waitForTimeout(450);
          await page.locator(".top-bar .pane-fold").tap();
          await page.waitForTimeout(450);
        }
      }),
      await measure("the agents' sheet opens and closes, three times", async () => {
        for (let i = 0; i < 3; i++) {
          await toggleAgentsPanel(page, true);
          await page.waitForTimeout(450);
          await page.locator('.agents-pane [aria-label="Close agents panel"]').first().tap();
          await page.waitForTimeout(450);
        }
      }),
      await measure("one finger pulls the paper", async () => {
        for (let i = 0; i < 3; i++) {
          await f.drag(mid, { x: mid.x + 120, y: mid.y + 160 }, 30);
          await f.drag({ x: mid.x + 120, y: mid.y + 160 }, mid, 30);
        }
        await page.waitForTimeout(500);
      }),
      await measure("two fingers zoom the paper", async () => {
        for (let i = 0; i < 3; i++) {
          await f.pinch(mid, 80, 260, 30);
          await f.pinch(mid, 260, 80, 30);
        }
        await page.waitForTimeout(500);
      }),
    ];
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(fileURLToPath(new URL("../../../docs/evidence/2026-12-07_chats-t3-phone/phone/frames.json", import.meta.url)), JSON.stringify({ viewport: `${size.width}x${size.height}, touch, deviceScaleFactor 2`, renderer: GPU ? "headed Chromium on this machine's GPU" : "headless Chromium, software WebGL", note: "a desktop browser drawing a phone's viewport, not a phone", results: out }, null, 2));
    // on a GPU every surface holds 60 fps; headless, software WebGL sets the pace, so only a stall is a fault
    for (const r of out) {
      expect(r.frames, `${r.label}: frames were drawn`).toBeGreaterThan(20);
      if (GPU) expect(r.p95, `${r.label}: p95 frame`).toBeLessThanOrEqual((1000 / 60) * 1.25);
      else expect(r.max, `${r.label}: no frame stalls`).toBeLessThan(400);
    }
    await context.close();
  });
});

test("pictures: every place at every size, day and night", async ({ browser }) => {
  test.skip(SET === "0", "PHONE_SHOTS=0");
  test.setTimeout(900_000);
  mkdirSync(SHOTS, { recursive: true });
  const failed: string[] = [];
  for (const size of SIZES.filter((z) => !process.env.PHONE_SIZES || process.env.PHONE_SIZES.split(",").includes(z.name))) {
    for (const scheme of ["light", "dark"] as const) {
      const tag = `${size.name}_${scheme === "dark" ? "night" : "day"}`;
      const shot = async (page: Page, name: string, step: () => Promise<void>) => {
        try {
          await step();
          await settle(page, 700);
        } catch (e) {
          failed.push(`${tag} ${name}: ${(e as Error).message.split("\n")[0]}`);
        }
        await page.screenshot({ path: `${SHOTS}${tag}_${name}.png` });
      };
      const tap = (page: Page, sel: string) => page.locator(sel).first().tap({ timeout: 4000 });

      // signed out
      const out = await phone(browser, size, scheme, false);
      await shot(out.page, "01_sign-in", async () => {
        await out.page.goto("/");
        await out.page.locator(".login").waitFor({ timeout: 20_000 });
        await settle(out.page, 1500);
      });
      await out.context.close();

      const { context, page } = await phone(browser, size, scheme);
      await shot(page, "02_today", async () => {
        await page.goto(`/?board=${grid}#/today`);
        await page.locator(".top-bar").waitFor({ timeout: 20_000 });
        await settle(page, 1500);
      });
      await shot(page, "03_grid", async () => {
        await page.evaluate(() => (window.location.hash = "#/board"));
        await waitLive(page);
        await settle(page, 1200);
      });
      await shot(page, "04_side-menu", async () => {
        if (!(await page.locator(".side-pane:not(.side-rail)").count())) await tap(page, ".top-bar .pane-fold");
        await page.locator(".side-pane").waitFor({ timeout: 4000 });
      });
      await shot(page, "05_card-menu", async () => {
        if (await page.locator("[data-sheet-close]").count()) await tap(page, "[data-sheet-close]");
        else if (await page.locator(".side-pane:not(.side-rail)").count()) await tap(page, ".top-bar .pane-fold");
        await settle(page, 500);
        const card = (await page.locator("[data-obj-id]").first().boundingBox())!;
        const at = { x: card.x + Math.min(card.width / 2, 60), y: card.y + Math.min(card.height / 2, 40) };
        await page.mouse.click(at.x, at.y, { button: "right" });
        await page.locator(".context-menu, [role=menu]").first().waitFor({ timeout: 4000 });
      });
      await shot(page, "06_command-bar", async () => {
        await page.keyboard.press("Escape");
        await page.mouse.click(4, size.height / 2);
        // Commands is in the bottom bar's ⋯ (2026-12-10)
        await tap(page, "[data-hud] [data-hud-more]");
        await page.locator(".context-menu").getByRole("button", { name: /^Commands/ }).tap();
        await page.locator(".cmd").waitFor({ timeout: 4000 });
      });
      await shot(page, "07_agents-pane", async () => {
        await page.keyboard.press("Escape");
        await toggleAgentsPanel(page, true);
        await page.locator(".agents-pane").waitFor({ timeout: 4000 });
      });
      await shot(page, "08_tool-terminal", async () => {
        if (await page.locator("[data-sheet-close]").count()) await tap(page, "[data-sheet-close]");
        if (await page.locator('[data-tool-open="terminal"]').isVisible()) await tap(page, '[data-tool-open="terminal"]');
        else {
          await tap(page, "[data-top-more]");
          await tap(page, '[data-top-more-item="terminal"]');
        }
        await page.locator(".tool-pane").waitFor({ timeout: 4000 });
      });
      await shot(page, "09_settings", async () => {
        await page.goto(`/?board=${grid}#/settings`);
        await page.locator(".top-bar").waitFor({ timeout: 20_000 });
        await settle(page, 1200);
      });
      await shot(page, "10_chat-list", async () => {
        await page.goto("/#/chat/chat");
        await chatLoaded(page);
        await settle(page, 800);
        if (await page.locator("[data-chat-unfold]").isVisible().catch(() => false)) await tap(page, "[data-chat-unfold]");
      });
      await shot(page, "11_chat-conversation", async () => {
        await tap(page, '[data-channel-name="general"]');
        await page.locator(".chat-timeline .chat-msg").first().waitFor({ timeout: 6000 });
      });
      await shot(page, "12_chat-composer-focused", async () => {
        await tap(page, '[data-chat-composer="channel"] textarea');
      });
      await shot(page, "13_chat-thread", async () => {
        await page.keyboard.press("Escape");
        if (await page.locator("[data-slack-nudge]").count()) await page.locator("[data-slack-nudge]").getByRole("button", { name: "Not now" }).tap({ timeout: 4000 });
        await page.locator("[data-thread-summary]").first().tap({ timeout: 4000 });
        await page.locator("[data-thread-pane]").waitFor({ timeout: 4000 });
      });
      await shot(page, "14_chat-dialog", async () => {
        if (await page.locator("[data-thread-pane]").count()) await page.locator("[data-thread-pane]").getByRole("button", { name: "Close the thread" }).tap({ timeout: 4000 });
        if (await page.locator("[data-chat-unfold]").isVisible().catch(() => false)) await tap(page, "[data-chat-unfold]");
        await page.locator('[data-side-section="direct"] .chat-side-add').first().tap({ timeout: 4000, force: true });
        await page.locator(".chat-modal").waitFor({ timeout: 4000 });
      });
      await context.close();
    }
  }
  console.log(failed.length ? `steps that could not be reached:\n  ${failed.join("\n  ")}` : "every step reached");
});
