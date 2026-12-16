/**
 * The council's buttons, an agent's pane and adding an agent, in a real browser (2026-12-09, SPEC §0.54). The agents
 * run the server's script runtime (the real board tools, no model).
 *
 * - A section's council keeps its layer when its section's class list is rewritten, and its buttons (a vertical pill
 *   under the council's mark) take the press over the row line's grab strip.
 * - Three agents sit on one section; a press on one opens its pane: the portrait whole, tags with a mark each, the
 *   facts in the profile, the conversation as turns with the thinking in a card and each tool step opening to what it
 *   was given and what came back, and the composer at the foot taking words and a dropped picture.
 * - The agents panel has three tabs; Add is a two-column grid, then one kind's steps on an index.
 */

import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { person, settle } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-09_council-agent-pane";
let ada: Page;
let ctx: BrowserContext;
let section: { id: string; name: string };
const seated: string[] = [];

test.describe.configure({ mode: "serial" });

type Store = { getState(): { sections: Record<string, { id: string; name: string; parent?: string | null; r0?: number }> }; setState(s: object): void };

async function look(p: Page, night: boolean) {
  for (let i = 0; i < 2 && (await p.evaluate(() => document.documentElement.classList.contains("is-night"))) !== night; i++) {
    const orb = p.locator(".side-pane .night-orb").first();
    const folded = !(await orb.isVisible());
    if (folded) await p.locator(".pane-fold").click();
    await orb.click();
    if (folded) await p.locator(".pane-fold").click();
    await settle(p, 200);
  }
  await expect.poll(() => p.evaluate(() => document.documentElement.classList.contains("is-night")), { timeout: 5000 }).toBe(night);
  await settle(p, 500);
}

test.beforeAll(async ({ browser }) => {
  const a = await person(browser, "Ada Test", "ada@normal.dev");
  ada = a.page;
  ctx = a.context;
});
test.afterAll(async () => {
  // the seats go, so the specs after this one find the councils they expect
  for (const id of seated) await ctx?.request.post("/api/boards/company/agents/remove", { data: { place: section.id, agent: id } });
  await ctx?.close();
});

test("three agents on a section; the council's buttons are a vertical pill that takes the press, whatever the section's classes do", async () => {
  // a section with one above it, so its council stands over a row line's grab strip
  section = await ada.evaluate(() => {
    const all = Object.values((window as unknown as { __foundation: Store }).__foundation.getState().sections).filter((s) => !s.parent);
    const s = all.find((x) => (x.r0 ?? 0) > 0) ?? all[0];
    return { id: s.id, name: s.name };
  });
  for (const [agent, alias, role] of [
    ["claude", "Pane Zephyr", "lead"],
    ["api:gemini", "Pane Juno", "builder"],
    ["claude-api", "Pane Sol", "reviewer"],
  ]) {
    const r = await ctx.request.post("/api/boards/company/agents", { data: { place: section.id, agent, alias, role, request_id: `e2e-${alias.replace(/ /g, "-")}` } });
    expect(r.status(), `${alias}: ${await r.text()}`).toBe(200);
    seated.push(((await r.json()) as { seat: { id: string } }).seat.id);
  }
  await ada.evaluate((id) => (window as unknown as { __foundation: Store }).__foundation.setState({ snapRequest: { kind: "section", id, nonce: Math.random() } }), section.id);
  await settle(ada, 1200);
  await ada.mouse.move(700, 880);
  await ada.locator(`.section-card[data-section-id="${section.id}"] .sec-agents-chip:not(.sec-neuron-chip)`).dispatchEvent("click");
  const card = ada.locator(`.section-card[data-section-id="${section.id}"]`);
  const council = card.locator(".council-place.is-section .council");
  await expect(council).toHaveAttribute("data-council", "3");
  await settle(ada, 1200);

  // the section's own render rewrites its class list: the council's mark on the card outlives it
  await card.evaluate((el) => (el.className = `${el.className} `));
  await card.locator(".section-header").hover();
  await expect(card).toHaveAttribute("data-council", "");
  expect(await card.evaluate((el) => getComputedStyle(el).zIndex)).toBe("45");

  const tools = council.locator(".council-tools");
  expect(await tools.evaluate((el) => getComputedStyle(el).flexDirection)).toBe("column");
  // the council's mark heads the box (2026-12-15: it folds to the mark alone; these people keep it open, helpers.ts)
  await expect(tools.locator("button").first()).toHaveAttribute("data-council-box-toggle", "true");
  await expect(tools.locator("button").first()).toHaveAttribute("aria-expanded", "true");
  await expect(tools.locator("button").first().locator(".council-glyph")).toBeVisible();
  // every button is what is on top at its own middle (not the row line's grab strip), and big enough to press
  const hits = await tools.locator("button").evaluateAll((bs) =>
    bs.map((b) => {
      const r = b.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { label: b.getAttribute("aria-label"), hit: b.contains(top), w: r.width, h: r.height };
    }),
  );
  // the mark, what the council is, the conversation, all of them, close
  expect(hits.length).toBe(5);
  for (const h of hits) {
    expect(h.hit, `${h.label} takes the press`).toBe(true);
    expect(Math.min(h.w, h.h), `${h.label} is big enough`).toBeGreaterThanOrEqual(24);
  }
  // the pill stands clear of the strip along the section's top edge
  const strip = await ada.locator(".gutter-row").evaluateAll((gs, top) => gs.map((g) => g.getBoundingClientRect()).filter((r) => Math.abs(r.top + r.height / 2 - top) < 60).map((r) => ({ top: r.top, bottom: r.bottom })), (await card.boundingBox())!.y);
  const pill = (await tools.boundingBox())!;
  for (const s of strip) expect(pill.y + pill.height, "the pill ends over the grab strip").toBeLessThanOrEqual(s.top + 1);
  await ada.screenshot({ path: `${SHOTS}/01_council-vertical-pill-night.png` });

  // a real press: the head opens the agents panel on the council's conversation, and again closes it
  await tools.locator("[data-council-panel]").click();
  await expect(ada.locator('.agents-pane[data-agents-pane="council"]')).toBeVisible();
  // three tabs, the council's under its mark; Background is gone into Activity
  const tabs = ada.locator(".agents-tabs .agents-tab");
  await expect(tabs).toHaveText(["Council", "Activity", "＋ Add"]);
  await expect(tabs.first().locator(".council-glyph")).toBeVisible();
  await tabs.nth(1).click();
  await expect(ada.locator('.agents-pane[data-agents-pane="agents"]')).toBeVisible();
  await ada.screenshot({ path: `${SHOTS}/02_agents-panel-activity-night.png` });
  await tools.locator("[data-council-panel]").click();
  await tools.locator("[data-council-panel]").click();
  await expect(ada.locator(".agents-pane:not(.agent-info)")).toHaveCount(0);
});

test("an agent's pane: the portrait whole, tags and facts in the profile, the conversation with its thinking and steps, the composer", async () => {
  const council = ada.locator(".council-place.is-section .council");
  await council.locator('[data-council-seat="Pane Zephyr"] .council-bar-who').click();
  const info = ada.locator(".agent-info");
  await expect(info).toHaveAttribute("data-agent-info", "Pane Zephyr");
  // The council slides over as the pane opens. It must not preview a neighbour
  // until the person moves the pointer again.
  await settle(ada, 600);
  await expect(info).toHaveAttribute("data-agent-info", "Pane Zephyr");
  const who = info.locator("[data-agent-who]");
  await expect(who.locator(".agent-profile-name b")).toHaveText("Pane Zephyr");
  // the portrait is fitted inside its frame, never cut
  const fig = await who.locator(".agent-profile-figure").evaluate((el) => {
    const f = el.getBoundingClientRect();
    const inside = (r: DOMRect) => r.left >= f.left - 0.5 && r.right <= f.right + 0.5 && r.top >= f.top - 0.5 && r.bottom <= f.bottom + 0.5;
    const img = el.querySelector("img");
    // a server with no characters yet draws the agent's spark instead of a picture: it is held to the same frame
    const drawn = [...el.querySelectorAll(":scope > *, img")].map((n) => n.getBoundingClientRect()).filter((r) => r.width > 0);
    return { fit: img ? getComputedStyle(img).objectFit : "contain", inside: drawn.length > 0 && drawn.every(inside), w: f.width, h: f.height };
  });
  expect(fig.fit).toBe("contain");
  expect(fig.inside, "what is drawn is inside its frame").toBe(true);
  expect([fig.w, fig.h]).toEqual([88, 104]);
  // tags: a mark and words each, 28 px tall; the facts are in the profile, not behind a fold
  const tags = who.locator(".agent-tag");
  expect(await tags.count()).toBeGreaterThanOrEqual(3);
  for (const t of await tags.all()) {
    expect((await t.boundingBox())!.height).toBeGreaterThanOrEqual(28);
    await expect(t.locator("svg, .provider-mark").first()).toBeVisible();
  }
  await expect(who.locator('[data-agent-where="cloud"]')).toContainText("In the cloud");
  await expect(who.locator(".agent-info-facts")).toBeVisible();
  await expect(info.locator("details.agent-info-about")).toHaveCount(0);
  await expect(info.locator('[data-run-trace="none"]')).toBeVisible();

  // the composer: a picture dropped in is uploaded and shown; then an ask, by Enter
  const composer = info.locator("[data-agent-composer]");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await composer.locator('input[type="file"]').setInputFiles({ name: "dot.png", mimeType: "image/png", buffer: png });
  await expect(composer.locator('[data-attachment="done"]')).toHaveCount(1, { timeout: 15_000 });
  await composer.locator(".agent-attachment-x").click();
  await expect(composer.locator("[data-attachment]")).toHaveCount(0);
  await composer.locator("textarea").fill("make a section called “Pane check” with the parts");
  await composer.locator("textarea").press("Enter");
  await expect(composer.locator("textarea")).toHaveValue("");

  const turn = info.locator("[data-run-trace]:not([data-run-trace='none'])");
  await expect(turn).toBeVisible({ timeout: 20_000 });
  await expect(turn.locator(".agent-ask-text")).toContainText("Pane check");
  await expect.poll(() => turn.locator("[data-step]").count(), { timeout: 30_000 }).toBeGreaterThan(1);
  await expect(turn.locator("[data-run-outcome]")).not.toHaveText("Working", { timeout: 40_000 });
  // the last turn stays in view: the pane is scrolled to its foot
  expect(await info.locator(".agents-scroll").evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(120);
  // her thinking is a card, whole; a tool step says what it did and opens to what it was given and got back
  const thought = turn.locator(".agent-thought").first();
  await expect(thought).toBeVisible();
  expect(await thought.evaluate((el) => el.classList.contains("is-folded"))).toBe(false);
  const step = turn.locator("details.agent-tool").first();
  await expect(step.locator(".agent-tool-act")).toBeVisible();
  await step.locator("summary").click();
  await expect(step.locator(".agent-tool-body")).toBeVisible();

  for (const night of [true, false]) {
    await look(ada, night);
    await info.locator(".agents-scroll").evaluate((el) => (el.scrollTop = 0));
    await settle(ada, 300);
    await info.screenshot({ path: `${SHOTS}/03_agent-pane-profile-${night ? "night" : "day"}.png` });
    await info.locator(".agents-scroll").evaluate((el) => (el.scrollTop = el.scrollHeight));
    await settle(ada, 300);
    await info.screenshot({ path: `${SHOTS}/04_agent-pane-conversation-${night ? "night" : "day"}.png` });
    // the words of the conversation are legible in both
    for (const sel of [".agent-ask-text", ".agent-thought-text", ".agent-tag span"]) {
      const c = await info.locator(sel).first().evaluate((el) => {
        const lum = (rgb: string) => {
          const [r, g, b] = (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => {
            const x = Number(v) / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        let bg = "rgb(255,255,255)";
        for (let n: Element | null = el; n; n = n.parentElement) {
          const b = getComputedStyle(n).backgroundColor;
          if (b && !/rgba?\(0, 0, 0, 0\)|transparent/.test(b) && !/color\(/.test(b)) {
            bg = b;
            break;
          }
        }
        const a = lum(getComputedStyle(el).color);
        const b2 = lum(bg);
        return (Math.max(a, b2) + 0.05) / (Math.min(a, b2) + 0.05);
      });
      expect(c, `${night ? "night" : "day"} ${sel}`).toBeGreaterThanOrEqual(4.5);
    }
  }
  await ada.screenshot({ path: `${SHOTS}/05_grid-with-agent-pane-day.png` });
  await look(ada, true);
  await info.locator('button[aria-label="Close agent details"]').click();
});

test("adding an agent: a two-column grid of kinds, then one kind's steps on an index", async () => {
  await ada.locator(".council-place.is-section [data-council-add]").dispatchEvent("click");
  const add = ada.locator("[data-add-agent]");
  await expect(add).toBeVisible();
  const kinds = add.locator("[data-add-kind]");
  await expect(kinds).toHaveCount(6);
  const boxes = await kinds.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width) })));
  expect(new Set(boxes.map((b) => b.x)).size, "two columns").toBe(2);
  expect(boxes[0].y).toBe(boxes[1].y);
  expect(Math.abs(boxes[0].w - boxes[1].w)).toBeLessThanOrEqual(1);
  await ada.locator(".agents-pane").screenshot({ path: `${SHOTS}/06_add-kinds-grid-night.png` });
  await add.locator('[data-add-kind="gemini"]').click();
  const steps = add.locator("[data-add-step]");
  await expect(steps.first()).toHaveAttribute("data-add-step", "connect");
  expect(await steps.count()).toBeGreaterThanOrEqual(3);
  await expect(add.locator('[data-add-vendor="gemini"]')).toBeVisible();
  await ada.locator(".agents-pane").screenshot({ path: `${SHOTS}/07_add-gemini-steps-night.png` });
  await look(ada, false);
  await ada.locator(".agents-pane").screenshot({ path: `${SHOTS}/07_add-gemini-steps-day.png` });
  await look(ada, true);
});
