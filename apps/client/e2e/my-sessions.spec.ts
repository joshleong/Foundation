/**
 * An admin's own coding sessions and T3 in the desktop app, signed in to a server that has no T3 (2026-12-31, Josh:
 * "Sessions should be loaded by default for me", "the t3 panel on the right doesn't seem to be working, it should start
 * progressively by default for me, or at least when I open up the panels"). The app's shell is a stand-in with made-up
 * sessions and threads: nothing on the computer this runs on is read or started. T3 itself: apps/server/test/t3here.test.ts.
 */
import { expect, test, type Browser } from "@playwright/test";
import { CLIENT, person } from "./helpers";

const SHOTS = process.env.CITY_SHOTS;

/** the app's window on a server with no T3 */
async function opened(browser: Browser, email: string, scheme: "dark" | "light") {
  const { context, page } = await person(browser, email.split("@")[0], email, "company", { reducedMotion: "reduce", colorScheme: scheme });
  const now = Date.now();
  await page.route("**/api/capabilities", async (r) => {
    const had = await (await r.fetch()).json();
    await r.fulfill({ json: { ...had, hosted: true, local: { ...had.local, t3: false } } });
  });
  await page.route("http://localhost:47831/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>T3</title><p>T3's own page</p>" }));
  const t3Asked: string[] = [];
  page.on("request", (r) => /\/api\/t3host\/(start|open|threads)/.test(r.url()) && t3Asked.push(r.url()));
  await page.addInitScript(
    ({ now }) => {
      const w = window as unknown as { __t3: string[]; __TAURI_INTERNALS__: unknown };
      w.__t3 = [];
      let state = "off";
      const sessions = [{ tool: "claude", id: "a", title: "Watch the vents open as it warms", project: "greenhouse", root: "C:/Work/greenhouse", working: true, at: now }];
      const work = [
        { id: "t-rows", title: "Which rows need water", project: "Orchard", agent: "codex", model: "m", state: "working", updatedAt: new Date(now).toISOString(), folder: "C:/Work/orchard" },
        { id: "t-seeds", title: "Print the seed labels", project: "Greenhouse", agent: "claudeAgent", model: "m", state: "idle", updatedAt: new Date(now - 3_600_000).toISOString(), folder: "C:/Work/greenhouse" },
      ];
      w.__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
        transformCallback: () => 0,
        convertFileSrc: (x: string) => x,
        invoke: async (cmd: string, a: { does: string; thread: string | null }) => {
          if (cmd === "code_sessions") return JSON.stringify({ at: now, sources: [{ tool: "claude", found: true }], sessions });
          if (cmd !== "t3_here") throw new Error(`no ${cmd} in this stand-in`);
          w.__t3.push(a.thread ? `${a.does} ${a.thread}` : a.does);
          if (a.does === "open") return JSON.stringify({ url: `http://127.0.0.1:47831/pair#token=x&next=${a.thread ?? ""}` });
          if (a.does === "stop") state = "off";
          const said = state;
          if (a.does === "start") state = "starting";
          else if (state === "starting") state = "running";
          return JSON.stringify({ state: a.does === "start" ? "starting" : said, since: now, version: "0.1.14", agents: [{ id: "codex", driver: "codex", name: "Codex", state: "ready", models: 1, modelList: [], where: "cloud" }], work: said === "running" ? work : [] });
        },
      };
    },
    { now },
  );
  const t3 = () => page.evaluate(() => (window as unknown as { __t3: string[] }).__t3);
  const no3d = () => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : (real as (...x: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof real;
  };
  await page.addInitScript(no3d);
  await page.goto(`${CLIENT}/?board=company`);
  return { context, page, t3, t3Asked };
}

for (const scheme of ["dark", "light"] as const) {
  test(`there from the start, T3 begun by opening it, its agents in the city, ${scheme}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const { context, page, t3, t3Asked } = await opened(browser, "admin@normal.dev", scheme);

    // the window looks at both as it opens, and starts neither T3 nor a thread by that
    await expect.poll(t3, { timeout: 20_000 }).toContain("look");
    expect((await t3()).filter((d) => d !== "look")).toEqual([]);

    // opening T3 starts it, with no button to press, and its page comes up
    await page.locator('[data-tool-open="t3"]').click();
    const tool = page.locator("[data-tool-body=t3]");
    await expect(tool.locator("[data-t3-frame]")).toBeVisible({ timeout: 20_000 });
    expect((await t3()).filter((d) => d === "start")).toHaveLength(1);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/t3-open-${scheme}.png` });

    // the side menu has the sessions and T3's threads, asked for by nobody
    if (!(await page.locator(".side-pane .pane-views").count())) await page.getByRole("button", { name: "Open side menu" }).click();
    await page.locator('[data-pane-seg="sessions"]').click();
    const side = page.locator("[data-side-sessions]");
    await expect(side).toContainText("Watch the vents open as it warms");
    await expect(side).toContainText("Which rows need water");
    await expect(side.getByRole("button", { name: "Show sessions" })).toHaveCount(0);

    // T3's agents are in the city: this grid has none, so it is one of this screen's own
    await tool.getByRole("button", { name: "In the city" }).click();
    const place = tool.locator("[data-agent-place]");
    await expect(place).toHaveAttribute("data-agent-place", "own", { timeout: 20_000 });
    await expect(place.getByRole("heading", { level: 3 })).toHaveText("orchard");
    await expect(place).toContainText("At work at desk 1");
    await expect(tool.locator("[data-t3-frame]")).toBeHidden();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/t3-in-the-city-${scheme}.png` });
    // another of its agents, in the building its project shares with the Claude sessions
    await place.getByRole("button", { name: /Print the seed labels/ }).click();
    await expect(place.getByRole("heading", { level: 3 })).toHaveText("greenhouse");
    await tool.getByRole("button", { name: "Open the thread" }).click();
    await expect.poll(t3).toContain("open t-seeds");
    await expect(tool.locator("[data-t3-frame]")).toBeVisible();

    // Stop is kept: looking at the panel again does not start it
    await tool.locator("[data-t3-stop]").click();
    await expect(tool.locator("[data-t3-start]")).toBeVisible();
    await page.locator('[data-tool-open="t3"]').click();
    await page.locator('[data-tool-open="t3"]').click();
    await expect(tool.locator("[data-t3-start]")).toBeVisible();
    await page.waitForTimeout(800);
    expect((await t3()).filter((d) => d === "start")).toHaveLength(1);

    // the server was asked to run nothing
    expect(t3Asked).toEqual([]);
    await context.close();
  });
}

test("anyone else is asked first, for both", async ({ browser }) => {
  const { context, page, t3 } = await opened(browser, "ada@normal.dev", "dark");
  await page.locator('[data-tool-open="t3"]').click();
  const start = page.locator("[data-tool-body=t3] [data-t3-start]");
  await expect(start).toBeVisible({ timeout: 20_000 });
  if (!(await page.locator(".side-pane .pane-views").count())) await page.getByRole("button", { name: "Open side menu" }).click();
  await page.locator('[data-pane-seg="sessions"]').click();
  await expect(page.locator("[data-side-sessions]").getByRole("button", { name: "Show sessions" })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(await t3()).not.toContain("start");
  await start.click();
  await expect(page.locator("[data-t3-frame]")).toBeVisible({ timeout: 20_000 });
  await context.close();
});
