/**
 * A city of the coding sessions on one's own computer (2026-12-31, Josh: "when we click on an agent in the city, we are
 * able to load the chat session, and details on that, his chain of thought and what he or she is working on"). The
 * desktop app's shell is a stand-in that answers with made-up sessions: this never reads the ones on the computer it
 * runs on. The layout is test/session-town.test.ts, the reading apps/server/test/codetranscript.test.ts.
 */
import { expect, test } from "@playwright/test";
import { CLIENT, frame, person, settle } from "./helpers";
import { madeUpTalk, madeUpTownSessions } from "../src/design/sessionTownModel";

const SHOTS = process.env.CITY_SHOTS;

test("found from the command bar, a building a project, an agent opens its session, and the grid learns none of it", async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page } = await person(browser, "Ada Test", "ada@normal.dev", "company", { reducedMotion: "reduce" });
  const made = await context.request.post(`${CLIENT}/api/boards`, { data: { name: `Sessions ${Date.now().toString(36)}` } });
  const { id: board } = (await made.json()) as { id: string };
  const now = Date.now();
  const sessions = madeUpTownSessions(now);
  await page.addInitScript(
    ({ list, talk }) => {
      const w = window as unknown as { __asked: string[]; __TAURI_INTERNALS__: unknown };
      w.__asked = [];
      w.__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
        transformCallback: () => 0,
        convertFileSrc: (x: string) => x,
        invoke: async (cmd: string, args: { tool: string; id: string }) => {
          w.__asked.push(cmd);
          if (cmd === "code_sessions") return JSON.stringify(list);
          if (cmd === "code_session") return JSON.stringify({ ...talk, session: list.sessions.find((s) => s.id === args.id && s.tool === args.tool) });
          throw new Error(`no ${cmd} in this stand-in`);
        },
      };
    },
    { list: { at: now, sources: (["claude", "codex", "antigravity", "devin", "t3"] as const).map((tool) => ({ tool, found: tool !== "t3" })), sessions }, talk: madeUpTalk(sessions[0]) },
  );
  // the towns are not drawn: this is about who is named in them and what a press opens, and software drawing takes a minute
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof real;
  });
  await page.goto(`${CLIENT}/?board=${board}`);
  await page.waitForFunction(() => (window as unknown as { __foundationBoard?: () => { status: string } | null }).__foundationBoard?.()?.status === "live", undefined, { timeout: 40_000 });
  await page.keyboard.press("Control+k");
  await page.keyboard.type("city of my coding");
  await page.getByText("Found a city of my coding sessions").click();

  // both stand empty, and nothing is read, until a person says so
  const off = page.locator(".city-sessions-off");
  await expect(off).toHaveCount(2, { timeout: 20_000 });
  expect(await page.evaluate(() => (window as unknown as { __asked: string[] }).__asked.filter((c) => c.startsWith("code_")))).toEqual([]);
  await off.getByRole("button", { name: "Show my sessions" }).first().click();

  // a building a project, all of them between the two, each once
  const names = page.locator(".town-project > button:first-child b");
  const projects = [...new Set(sessions.map((s) => s.project))].sort();
  await expect.poll(async () => (await names.allTextContents()).sort(), { timeout: 30_000 }).toEqual(projects);
  await expect(off).toHaveCount(0);
  const plates = page.locator("[data-city-plate]");
  await expect(plates).toHaveCount(2);

  // near, whoever is at work is named, and a press opens what was asked, thought, said and done
  const city = (await plates.first().getAttribute("data-city-plate"))!;
  await frame(page, "object", city);
  await settle(page, 1200);
  const busy = page.locator(`[data-city-plate="${city}"] .town-project[data-on]`).first();
  const at = (await busy.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + 30);
  for (let i = 0; i < 9; i++) {
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -120);
    await page.keyboard.up("Control");
    await settle(page, 120);
  }
  const agent = busy.locator(".town-agent").first();
  await expect(agent).toBeVisible({ timeout: 20_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/near-the-grid.png` });
  const title = (await agent.getAttribute("data-tip"))!.replace(/, (running|waiting for you)$/, "");
  await agent.click();
  const read = page.locator(".session .csr");
  await expect(read.getByRole("heading", { level: 2 })).toHaveText(title);
  await expect(read.getByRole("region", { name: "Working on" })).toContainText("The vents open all at once");
  await expect(read.locator(".plan-step.is-active")).toHaveCount(1);
  await expect(read.locator(".csr-thought").first()).toContainText("They ask for two things");
  await expect(read.locator(".s-step.is-bad")).toHaveCount(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/beside-the-grid.png` });
  await read.getByRole("button", { name: "Its thoughts" }).click();
  await expect(read.locator(".s-text")).toHaveCount(0);
  await expect(read.locator(".csr-thought")).toHaveCount(madeUpTalk(sessions[0]).items.filter((i) => i.kind === "reasoning").length);

  // its second tab is where that one is: the building, the desk, and who else is on the floor
  await read.getByRole("button", { name: "In the city" }).click();
  const place = read.locator("[data-agent-place]");
  await expect(place).toHaveAttribute("data-agent-place", "grid", { timeout: 20_000 });
  await expect(place.getByRole("heading", { level: 3 })).toHaveText(sessions.find((s) => s.title === title && s.working)!.project);
  await expect(place).toContainText(/desk \d+, (ground floor|floor \d+)\. In Session city\./i);
  await expect(read.locator(".csr-list")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/in-the-city.png` });
  // a floor mate is found in the same way, and its session is the one the column is on
  const mate = place.locator("[data-ss-session]").first();
  const next = (await mate.locator(".ss-title").textContent())!;
  await mate.click();
  await expect(read.getByRole("heading", { level: 2 })).toHaveText(next);
  await expect(place).toBeVisible();

  // the grid was given the ground, and no project, title or word
  const kept = await page.evaluate(() => {
    const b = (window as unknown as { __foundationBoard: () => { doc: { toJSON(): unknown } } }).__foundationBoard();
    return JSON.stringify(b.doc.toJSON());
  });
  expect(kept).toContain('"of":"sessions"');
  for (const s of sessions) for (const word of [s.title, s.project, s.id]) expect(kept).not.toContain(word);
  await context.close();
});
