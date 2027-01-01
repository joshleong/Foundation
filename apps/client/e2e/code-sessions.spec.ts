/**
 * Coding sessions in the side menu, as the desktop app shows them (2026-12-24, Josh: "I do so much coding still in Claude
 * Code, I'd like to move some of those sessions over to this panel … Codex, Claude, Antigravity and Devin in there as
 * well, with the appropriate icons"). The app's shell is a stand-in that answers with made-up sessions: this check never
 * reads the ones on the computer it runs on. The reading itself is apps/server/test/codesessions.test.ts.
 */

import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle } from "./helpers";
import type { CodeSession, CodeSessions, CodeTool } from "@foundation/protocol";

const SHOTS = "../../docs/evidence/2026-12-24_code-sessions";
const uuid = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;

function madeUp(now: number): CodeSessions {
  const s = (n: number, tool: CodeTool, project: string, title: string, min: number, more: Partial<CodeSession> = {}): CodeSession => ({ tool, id: uuid(n), title, project, root: `C:\\Work\\${project}`, working: false, at: now - min * 60_000, ...more });
  return {
    at: now,
    sources: (["claude", "codex", "antigravity", "devin", "t3"] as const).map((tool) => ({ tool, found: tool !== "t3" })),
    sessions: [
      s(1, "claude", "greenhouse", "Watch the vents open as it warms", 0, { working: true, desktop: "local_vents-1" }),
      s(2, "codex", "greenhouse", "Tidy the sensor readings", 20),
      s(3, "claude", "greenhouse", "Humidity chart, day and night", 48),
      s(4, "antigravity", "orchard", "A page for the seed list", 190),
      s(5, "devin", "orchard", "Move the harvest log to SQLite", 240),
      ...Array.from({ length: 5 }, (_, i) => s(6, "claude", "greenhouse", `Earlier look ${i + 1}`, 300 + i, { id: `${uuid(6).slice(0, -1)}${i}` })),
    ],
  };
}

for (const scheme of ["dark", "light"] as const) {
  test(`sessions from every tool, kept in step, each opening here or in its own app, ${scheme}`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const p = await person(browser, "Ada Test", `ada-sessions-${scheme}@normal.dev`, "company", { colorScheme: scheme, deviceScaleFactor: 2 });
    const page = p.page;
    const asked: string[] = [];
    page.on("request", (r) => r.url().includes("/api/local/") && asked.push(r.url()));
    await page.addInitScript((first) => {
      const w = window as unknown as { __made: string; __looks: number; __opened: string[]; __TAURI_INTERNALS__: unknown };
      w.__made = first;
      w.__looks = 0;
      w.__opened = [];
      w.__TAURI_INTERNALS__ = {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
        transformCallback: () => 0,
        convertFileSrc: (x: string) => x,
        invoke: async (cmd: string, args: { link?: string }) => {
          if (cmd === "code_sessions") return w.__looks++, w.__made;
          if (cmd === "code_session") return JSON.stringify({ session: JSON.parse(w.__made).sessions[0], items: [], before: null, sealed: 0 });
          if (cmd === "open_code_session") return void w.__opened.push(args.link!);
          throw new Error(`no ${cmd} in this stand-in`);
        },
      };
    }, JSON.stringify(madeUp(Date.now())));
    await page.goto(`${CLIENT}/?board=company`);
    if (!(await page.locator(".side-pane .pane-views").count())) await page.getByRole("button", { name: "Open side menu" }).click();
    await page.locator('[data-pane-seg="sessions"]').click();
    const looks = () => page.evaluate(() => (window as unknown as { __looks: number }).__looks);
    const opened = () => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
    const shot = (name: string) => page.screenshot({ path: `${SHOTS}/${name}-${scheme}.png`, clip: { x: 0, y: 0, width: 420, height: 760 } });

    // a person who runs nothing here is asked first (an admin's are read from the start: my-sessions.spec.ts)
    const ask = page.getByRole("button", { name: "Show sessions" });
    await expect(ask).toBeVisible();
    await settle(page, 600);
    expect(await looks()).toBe(0);
    await shot("01_before-a-press");
    await ask.click();

    const list = page.locator("[data-side-sessions]");
    const work = list.getByRole("region", { name: "At work" });
    await expect(work.locator(".ss-row")).toHaveCount(1);
    await expect(work).toContainText("Watch the vents open as it warms");
    await expect(work).toContainText("greenhouse");
    for (const tool of ["claude", "codex"]) await expect(list.locator(`[data-ss-project="c:/work/greenhouse"] [data-tool-mark="${tool}"]`).first()).toBeVisible();
    for (const tool of ["antigravity", "devin"]) await expect(list.locator(`[data-ss-project="c:/work/orchard"] [data-tool-mark="${tool}"]`)).toBeVisible();
    // a tool with no records on this computer isn't offered
    await expect(list.locator("[data-ss-tool]")).toHaveCount(4);
    await settle(page, 400);
    await shot("02_every-tool");

    // a project's older ones wait behind a press
    const house = list.locator('[data-ss-project="c:/work/greenhouse"]');
    await expect(house.locator("[data-ss-session]")).toHaveCount(5);
    await house.getByRole("button", { name: "3 more" }).click();
    await expect(house.locator("[data-ss-session]")).toHaveCount(8);

    // a press reads it here, beside the grid, and its row says which one is open
    const first = work.locator("[data-ss-session]");
    await first.click();
    const read = page.locator(".session .csr");
    await expect(read.getByRole("heading", { level: 2 })).toHaveText("Watch the vents open as it warms");
    await expect(first).toHaveAttribute("aria-current", "true");
    expect(await opened()).toEqual([]);
    await first.hover();
    await shot("03_open-here");
    // the arrow on a row opens its own app: the session where the tool has a link to one, its folder where it doesn't
    await work.getByRole("button", { name: /^Opens in Claude Code/ }).click();
    for (const title of ["Tidy the sensor readings", "Humidity chart, day and night", "Move the harvest log to SQLite"]) {
      const row = list.locator(".ss-item").filter({ hasText: title });
      await row.hover();
      await row.locator(".ss-out").click();
    }
    await expect.poll(opened).toEqual(["claude://code/continue?session=local_vents-1", `codex://threads/${uuid(2)}`, `claude://resume?session=${uuid(3)}`, "devin://file/C:/Work/orchard"]);

    await read.getByRole("button", { name: "Hide" }).click();

    // narrowed to one tool, and back
    await list.locator('[data-ss-tool="codex"]').click();
    await expect(list.locator("[data-ss-session]")).toHaveCount(1);
    await list.locator('[data-ss-tool="codex"]').click();

    // it keeps in step by itself: the working one ends, and another starts
    await page.evaluate(() => {
      const w = window as unknown as { __made: string };
      const m = JSON.parse(w.__made);
      m.sessions[0].working = false;
      m.sessions[4].working = true;
      w.__made = JSON.stringify(m);
    });
    await expect(work).toContainText("Move the harvest log to SQLite", { timeout: 15_000 });
    await expect(work.locator(".ss-row")).toHaveCount(1);

    // the arrow keys walk these rows as they do the grids
    await work.locator(".ss-row").focus();
    await page.keyboard.press("ArrowDown");
    await expect(house.locator(".ss-project-name")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(house.locator("[data-ss-session]")).toHaveCount(0);

    // the server was never asked, and Hide stops the reading
    expect(asked.filter((u) => u.includes("code-sessions"))).toEqual([]);
    await page.getByRole("button", { name: "Hide sessions" }).click();
    await expect(ask).toBeVisible();
    await p.context.close();
  });
}
