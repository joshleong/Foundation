/**
 * The neuron view's terminal is attached to the section's agent (2026-12-30, Josh: "the terminal access to the node or
 * section and make that work in a real way if there is an agent attached to it"). The agent is the server's own offline
 * one, through the real routes: nothing is spent.
 *
 *  1. a line typed there starts its run, its steps and words come into the terminal, and what it made is on the grid
 *  2. closed and opened again, and after a reload, the conversation is still there, and a line goes on in it
 *  3. a viewer sees the terminal and can't type into it
 */

import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { CLIENT, person, settle, waitLive } from "./helpers";

const SHOTS = "../../docs/evidence/2026-12-30_neuron-flow";

test("a section's agent, from its terminal: a run followed, a conversation kept, and nothing for a viewer to press", async ({ browser }) => {
  test.setTimeout(150_000);
  mkdirSync(SHOTS, { recursive: true });
  const ada = await person(browser, "Admin", "admin@normal.dev");
  const page = ada.page;
  const id = (await (await ada.context.request.post(`${CLIENT}/api/boards`, { data: { name: `Terminal ${Date.now().toString(36)}` } })).json()).id as string;
  const made = await ada.context.request.post(`${CLIENT}/api/boards/${id}/tools/add_section`, { data: { name: "Supply", request_id: `s-${Date.now()}` } });
  const sec = ((await made.json()) as { result: { id: string } }).result.id;
  expect((await ada.context.request.post(`${CLIENT}/api/boards/${id}/agents`, { data: { place: sec, agent: "claude", alias: "Wren" } })).ok()).toBeTruthy();
  const asked: Array<{ session?: string; focus?: string }> = [];
  page.on("request", (r) => r.url().endsWith("/api/agent") && r.method() === "POST" && asked.push(r.postDataJSON()));

  const open = async (p: Page) => {
    await p.goto(`/?board=${id}`);
    await waitLive(p);
    await p.locator(`.section-card[data-section-id="${sec}"] .section-header [data-sec-neuron]`).dispatchEvent("click");
    const view = p.locator(".neuron:not(.is-inline)");
    await expect(view).toBeVisible();
    await view.locator('[data-neuron-tab="terminal"]').click();
    await expect(view.locator('[data-neuron-term-seat="Wren"] .xterm')).toBeVisible();
    return view;
  };
  const view = await open(page);
  const rows = view.locator("[data-neuron-terminal] .xterm-rows");
  await view.locator("[data-neuron-terminal] .xterm").click();
  await page.keyboard.type('make a section called "Parts" with a table of parts');
  await page.keyboard.press("Enter");
  await expect(rows).toContainText("make a section called", { timeout: 20_000 });
  await expect(view.locator('[data-neuron-term-run="kept"]')).toBeVisible({ timeout: 60_000 });
  await expect(rows).toContainText("·");
  const tables = () => page.evaluate(() => Object.keys((window as unknown as { __foundation: { getState(): { tables: object } } }).__foundation.getState().tables).length);
  await expect.poll(tables, { message: "it made what it was asked for" }).toBeGreaterThan(0);
  expect(asked[0].focus).toBe(sec);
  await settle(page, 600);
  await page.screenshot({ path: `${SHOTS}/21_terminal-real-run-night.png` });

  const again = await open(page);
  await expect(again.locator('[data-neuron-term-run="kept"]')).toBeVisible({ timeout: 15_000 });
  await expect(again.locator("[data-neuron-terminal] .xterm-rows")).toContainText("brought you there");
  await again.locator("[data-neuron-terminal] .xterm").click();
  await page.keyboard.type("add a note");
  await page.keyboard.press("Enter");
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1].session).toBe(asked[0].session);

  const kai = await person(browser, "Kai Test", "kai-viewer@normal.dev");
  const me = (await (await kai.context.request.get(`${CLIENT}/api/me`)).json()) as { user: { id: string } };
  expect((await ada.context.request.post(`${CLIENT}/api/boards/${id}/people`, { data: { userId: me.user.id, role: "viewer" } })).ok()).toBeTruthy();
  const seen = await open(kai.page);
  await expect(seen.locator(".xterm-rows")).toContainText("not ask its agents");
  await expect(seen.locator('[data-neuron-term="shell"]')).toHaveCount(0);
  const before = asked.length;
  await seen.locator("[data-neuron-terminal] .xterm").click();
  await kai.page.keyboard.type("hello");
  await kai.page.keyboard.press("Enter");
  await expect(seen.locator(".xterm-rows")).not.toContainText("hello");
  expect(asked.length).toBe(before);
  await ada.context.close();
  await kai.context.close();
});
