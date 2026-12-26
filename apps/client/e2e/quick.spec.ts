/**
 * Spoken to the grid and done at once (src/quick): the words come from a stand-in for the browser's recogniser, no
 * agent and no request takes part, and what a person sees is timed from the last word: the cards leaving, and all of
 * them down in their section, each where its picture landed.
 * Then a hand's pinch, from made-up hands, carries a card by the same events a mouse makes (src/hands).
 *
 *   npm run e2e -w @foundation/client -- quick
 */
import { test, expect, type Page } from "@playwright/test";
import { openKept, person, settle } from "./helpers";

async function grid(browser: Parameters<typeof person>[0]) {
  const { context, page } = await person(browser, "Ada Quick", "ada-quick@normal.dev", "company", {});
  await context.addInitScript(() => {
    class Said {
      onresult?: (e: object) => void;
      onend?: () => void;
      start() { (window as unknown as { __said: Said }).__said = this; }
      stop() { setTimeout(() => this.onend?.(), 0); }
      abort() {}
      hear(text: string) { this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal: false })] }); }
    }
    Object.assign(window, { SpeechRecognition: Said, webkitSpeechRecognition: Said });
  });
  await openKept(context, page, "product-bom", "Quick");
  return { context, page };
}
type Card = { id: string; sectionId: string; name: string };
const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __foundation: { getState(): Record<string, Record<string, object>> } }).__foundation.getState();
    return { sections: Object.values(s.sections) as Array<{ id: string; name: string }>, notes: Object.values(s.notes) as Card[], tables: Object.values(s.tables) as Card[] };
  });
/**
 * hold V's listening open, hear these words, let go; how long until `done` holds, until the first frame with cards in
 * the air (`left`) and until the last is down (`landed`), and where each picture was sent, in the world's px
 */
async function say(page: Page, words: string, done: string) {
  await page.keyboard.press("v");
  await page.waitForFunction(() => (window as unknown as { __said?: object }).__said);
  return page.evaluate(async ({ words, done }) => {
    const w = window as unknown as { __said: { hear(t: string): void; stop(): void } | undefined };
    w.__said!.hear(words);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const plan = document.querySelector("[data-talk-plan]")?.textContent ?? "";
    const check = new Function(`return (${done})`) as () => boolean;
    // the first frame that shows cards in the air: asked for ahead of the page's own, and timed once it is painted
    let left = 0;
    const watch = () => requestAnimationFrame(() => {
      if (document.querySelector(".flying > *")) setTimeout(() => (left = performance.now() - t), 0);
      else if (performance.now() - t < 5000) watch();
    });
    const t = performance.now();
    watch();
    w.__said!.stop();
    while (!check() && performance.now() - t < 5000) await new Promise((r) => setTimeout(r, 1));
    const ms = performance.now() - t;
    const up = [...document.querySelectorAll(".flying > *")];
    const to = up.map((g) => {
      const last = (g.getAnimations()[0].effect as KeyframeEffect).getKeyframes().at(-1)!;
      return String(last.transform).match(/-?[\d.]+(?=px)/g)!.slice(0, 2).map(Number);
    });
    let landed = 0;
    if (up.length) {
      while (document.querySelector(".flying") && performance.now() - t < 5000) await new Promise((r) => setTimeout(r, 4));
      landed = performance.now() - t;
    }
    w.__said = undefined;
    return { ms, left, landed, plan, ok: check(), flying: up.length, to };
  }, { words, done });
}
const S = "window.__foundation.getState()";

test("notes are gathered, a section is shown and the step is taken back by voice, with no agent asked", async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page } = await grid(browser);
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /agent|session|voice|council|ask/.test(r.url())) asked.push(r.url());
  });
  const was = await state(page);
  const cards = [...was.notes, ...was.tables].filter((c) => was.sections.some((s) => s.id === c.sectionId));
  const to = was.sections.find((s) => cards.some((c) => c.sectionId !== s.id))!;
  const tables = was.tables.filter((c) => was.sections.some((s) => s.id === c.sectionId));
  expect(tables.length).toBeGreaterThan(0);
  const inside = `Object.values(${S}.tables).filter((c) => ${JSON.stringify(tables.map((c) => c.id))}.includes(c.id)).every((c) => c.sectionId === ${JSON.stringify(to.id)})`;
  const moved = await say(page, `put all the tables in ${to.name}`, inside);
  console.log("gather", moved);
  expect(moved.ok).toBe(true);
  expect(moved.plan).toContain(to.name);
  const went = tables.filter((c) => c.sectionId !== to.id);
  expect(moved.flying).toBe(went.length);
  // they leave before the page is drawn again, whatever that takes
  expect(moved.left).toBeGreaterThan(0);
  // (the production build in software drawing takes 180 to 250 ms, and 1.2 s to have all of them down; a development
  // server's times say more about the server)
  if (process.env.E2E_BUILD) {
    expect(moved.left).toBeLessThan(400);
    expect(moved.landed).toBeLessThan(1500);
  }
  await expect(page.locator(".flying")).toHaveCount(0, { timeout: 15_000 });
  // each card is where its picture came down, and shows: read once the section has stopped shrinking to hold them
  const places = () => page.evaluate((ids) => {
    const f = (window as unknown as { __foundation: { getState(): { tables: Record<string, object> }; objectWorldRect(o: object): { x: number; y: number } } }).__foundation;
    return ids.map((id) => {
      const r = f.objectWorldRect(f.getState().tables[id]);
      const card = document.querySelector(`.world [data-obj-id="${id}"] .table-card`);
      return { x: r.x, y: r.y, shows: !!card && getComputedStyle(card).opacity === "1" };
    });
  }, went.map((c) => c.id));
  let down = await places();
  await expect.poll(async () => {
    const before = JSON.stringify(down);
    await settle(page, 400);
    return JSON.stringify((down = await places())) === before;
  }, { timeout: 20_000 }).toBe(true);
  for (const d of down) {
    expect(d.shows).toBe(true);
    expect(moved.to.some(([x, y]) => Math.abs(x - d.x) < 1.5 && Math.abs(y - d.y) < 1.5), `${JSON.stringify(d)} in ${JSON.stringify(moved.to)}`).toBe(true);
  }

  const back = await say(page, "undo that", `!(${inside})`);
  console.log("undo", back);
  if (tables.some((c) => c.sectionId !== to.id)) expect(back.ok).toBe(true);
  const now = await state(page);
  for (const c of tables) expect(now.tables.find((x) => x.id === c.id)!.sectionId).toBe(c.sectionId);

  const shown = await say(page, `go to ${to.name}`, `${S}.snapRequest?.id === ${JSON.stringify(to.id)}`);
  expect(shown.ok).toBe(true);
  expect(asked).toEqual([]);
  await context.close();
});

test("a request the page can't read is worked out by the grid's Claude API agent and sorted into sections in one step", async ({ browser }) => {
  test.skip(!!process.env.E2E_BUILD, "drives the page by its source files, which a build has not");
  test.setTimeout(120_000);
  const { context, page } = await grid(browser);
  const was = await state(page);
  const live = was.sections.map((s) => s.id);
  const notes = [...was.notes, ...was.tables].filter((c) => live.includes(c.sectionId)).slice(0, 4);
  const [a, b] = was.sections;
  const moves = [{ ids: notes.slice(0, 2).map((c) => c.id), to: a.id, how: "row" }, { ids: notes.slice(2).map((c) => c.id), to: b.id, how: "column" }];
  // the model's stand-in: nothing leaves this computer
  let body: { text: string; seat: string; cards: object[] } | undefined;
  await page.route("**/api/boards/*/quick", async (route) => {
    body = route.request().postDataJSON();
    await new Promise((r) => setTimeout(r, 500));
    await route.fulfill({ json: { plan: { do: "gather", moves } } });
  });
  await page.evaluate(async () => {
    const { syncGridSeats } = await import(/* @vite-ignore */ "/src/shell/Talk.tsx" as string);
    syncGridSeats([{ id: "x", name: "Claude", agentKey: "claude-api", seatId: "seat-1", provider: "claude" }]);
  });
  await page.keyboard.press("v");
  await page.waitForFunction(() => (window as unknown as { __said?: object }).__said);
  await page.evaluate(() => {
    const w = window as unknown as { __said: { hear(t: string): void; stop(): void } };
    w.__said.hear("sort these by who they're for");
    w.__said.stop();
  });
  await expect(page.locator("[data-talk-plan]")).toHaveText("Working out what goes where…");
  if (process.env.HANDS_SHOTS) await page.screenshot({ path: `${process.env.HANDS_SHOTS}/voice-reading.png` });
  await expect.poll(async () => {
    const now = await state(page);
    const at = new Map([...now.notes, ...now.tables].map((c) => [c.id, c.sectionId]));
    return moves.every((m) => m.ids.every((id) => at.get(id) === m.to));
  }).toBe(true);
  expect(body?.seat).toBe("seat-1");
  expect(body?.cards.length).toBeGreaterThan(3);
  await expect(page.locator(".talk-sheet.is-open")).toHaveCount(0);
  await settle(page, 900);
  await say(page, "undo that", "true");
  await settle(page, 400);
  const now = await state(page);
  for (const c of notes) expect([...now.notes, ...now.tables].find((x) => x.id === c.id)!.sectionId).toBe(c.sectionId);
  await context.close();
});

test("a pinch over a card's bar carries it, over the paper it pulls the paper, and a button takes no press from a hand", async ({ browser }) => {
  test.skip(!!process.env.E2E_BUILD, "drives the page by its source files, which a build has not");
  test.setTimeout(120_000);
  const { context, page } = await grid(browser);
  const out = await page.evaluate(async () => {
    const { HandControl } = await import(/* @vite-ignore */ "/src/hands/control.ts" as string);
    const { camera } = await import(/* @vite-ignore */ "/src/state/camera.ts" as string);
    const { VIEW } = await import(/* @vite-ignore */ "/src/hands/gesture.ts" as string);
    const hand = (x: number, y: number, open: number) => {
      const cx = 1 - (VIEW.left + x * (VIEW.right - VIEW.left)), cy = VIEW.top + y * (VIEW.bottom - VIEW.top), size = 0.2;
      const points = Array.from({ length: 21 }, () => ({ x: cx, y: cy }));
      points[0] = { x: cx, y: cy + size };
      points[4] = { x: cx - (open * size) / 2, y: cy - size * 0.5 };
      points[8] = { x: cx + (open * size) / 2, y: cy - size * 0.5 };
      return [{ points, side: "right", tall: 1 }];
    };
    const c = new HandControl();
    let t = performance.now();
    const play = async (path: Array<[number, number, number]>) => {
      for (const [x, y, o] of path) {
        c.frame(hand((x - camera.left) / camera.width, (y - camera.top) / camera.height, o), (t += 33));
        await new Promise((r) => requestAnimationFrame(r));
      }
    };
    const line = (a: [number, number], b: [number, number], n: number, o: number) => Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / (n - 1), a[1] + ((b[1] - a[1]) * i) / (n - 1), o] as [number, number, number]);
    // a card whose bar can be seen, away from the bars over the grid
    const bar = [...document.querySelectorAll<HTMLElement>(".grid-viewport [data-obj-id] :is(.frame-header, .table-header)")].map((el) => ({ el, r: el.getBoundingClientRect() })).find(({ el, r }) => {
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      return x > camera.left + 200 && x < camera.left + camera.width - 300 && y > camera.top + 120 && y < camera.top + camera.height - 200 && el.contains(document.elementFromPoint(x, y));
    });
    if (!bar) return { bar: false };
    const from: [number, number] = [bar.r.left + bar.r.width / 2, bar.r.top + bar.r.height / 2];
    let presses = 0;
    const count = () => void presses++;
    document.addEventListener("click", count, true);
    await play([...line(from, from, 4, 0.9), ...line(from, from, 3, 0.15), ...line(from, [from[0] + 90, from[1] + 60], 20, 0.15)]);
    const dragging = !!document.querySelector(".frame-anchor.dragging, .is-carried, .carry-ghost, .dragging");
    await play(line([from[0] + 90, from[1] + 60], [from[0] + 90, from[1] + 60], 5, 0.9));
    // the paper: a point with no card under it
    let paper: [number, number] | null = null;
    for (let y = camera.top + 120; !paper && y < camera.top + camera.height - 160; y += 23)
      for (let x = camera.left + 160; !paper && x < camera.left + camera.width - 260; x += 31) {
        const el = document.elementFromPoint(x, y);
        if (el?.closest(".grid-viewport") && !el.closest("[data-obj-id], button, .section-header")) paper = [x, y];
      }
    const was = { x: camera.x, y: camera.y };
    if (paper) await play([...line(paper, paper, 4, 0.9), ...line(paper, paper, 3, 0.15), ...line(paper, [paper[0] - 120, paper[1]], 20, 0.15), ...line([paper[0] - 120, paper[1]], [paper[0] - 120, paper[1]], 5, 0.9)]);
    c.stop();
    document.removeEventListener("click", count, true);
    return { bar: true, dragging, paper: !!paper, pulled: camera.x - was.x, presses };
  });
  console.log("hands", out);
  expect(out.bar).toBe(true);
  expect(out.dragging).toBe(true);
  expect(out.paper).toBe(true);
  expect(out.pulled).toBeLessThan(-60);
  expect(out.presses).toBe(0);
  await context.close();
});
