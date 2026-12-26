// Who can see a grid, set in its ⓘ pane (apps/client/src/shell/GridPeople.tsx), on the real server with two people.
// One disposable Rust dev server and Vite, configured as for grid-history.mjs, with CHATFORM_ADMIN_EMAILS=boss@normal.dev.
// GRID_PEOPLE_SHOTS=<folder> keeps a picture of each state, day and night (made-up people only).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";

const client = "http://localhost:" + Number(process.env.FOUNDATION_CLIENT_PORT || 26741);
const url = new URL("http://127.0.0.1:" + Number(process.env.CHATFORM_PORT || 26555));
const server = url.origin;
const shots = process.env.GRID_PEOPLE_SHOTS;
const tag = randomUUID().slice(0, 6);
const errors = [];

async function call(path, session, body) {
  const r = await fetch(server + path, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(20_000),
    headers: { ...(session && { authorization: "Bearer " + session }), ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
const cfg = (await call("/auth/config")).data;
assert.ok(cfg.devLogin && !cfg.hosted && cfg.server === "chatform-rust", "Use local Rust with dev login");
const login = async (name, email) => (await call("/auth/dev", null, { name, email, bearer: true })).data;
const boss = await login("Boss Okafor", "boss@normal.dev");
assert.equal(boss.user.role, "admin", "Run the server with CHATFORM_ADMIN_EMAILS=boss@normal.dev");
const moeAt = `moe-${tag}@normal.dev`;
const moe = await login("Moe Lindqvist", moeAt);
const board = (await call("/api/boards", boss.session, { name: "Launch plan " + tag, request_id: randomUUID() })).data.id;
const held = async () => (await call(`/api/boards/${board}/members`, boss.session)).data;
const moeSees = async () => (await call(`/api/boards/${board}/epoch`, moe.session)).status === 200;

async function open(browser, { session, user }) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(({ client, server, session }) => {
    if (location.origin !== client) return;
    localStorage.setItem("foundation-server", server);
    localStorage.setItem("foundation-bearer:" + server, session);
    localStorage.setItem("chatform-server", "");
  }, { client, server, session });
  await page.goto(`${client}/?board=${board}&rafshim#/board`);
  await page.waitForFunction(({ board, id }) => {
    const sync = window.__foundationBoard?.();
    return sync?.boardId === board && sync.user.id === id && sync.status === "live" && !sync.pending;
  }, { board, id: user.id });
  return page;
}

const browser = await chromium.launch({ args: ["--disable-gpu"] });
try {
  const [a, b] = [await open(browser, boss), await open(browser, moe)];
  const info = async (page) => {
    if (!(await page.locator(".space-info").count())) await page.keyboard.press("Control+i");
    await expect(page.locator(".space-info")).toBeVisible();
  };
  await info(b);
  await expect(b.locator("[data-grid-people]"), "someone who isn't an admin has no list").toHaveCount(0);

  await info(a);
  const box = a.locator('[data-grid-people="read"]');
  const now = box.locator("[data-grid-open]");
  const restrict = box.getByRole("button", { name: "Restrict it…" });
  const reopen = box.getByRole("button", { name: "Open it…" });
  const row = (email) => box.locator(`[data-listed="${email}"]`);
  const shot = async (name) => {
    if (!shots) return;
    for (const look of ["day", "night"]) {
      // the app's own switch, on the page's own copy of it (Vite serves the module once)
      await a.evaluate(async (night) => { const at = performance.getEntriesByType("resource").map((r) => r.name).find((n) => /packages\/ui\/src\/index\.ts/.test(n)); (await import(at)).setNight(night, false); }, look === "night");
      await a.waitForTimeout(900);
      await box.screenshot({ path: `${shots}/${name}-${look}.png` });
    }
  };
  await expect(now).toHaveText("Everyone on this server");

  // choosing asks; nothing has changed until the press, and Cancel leaves it
  await restrict.click();
  await expect(box.getByRole("group", { name: "Restrict it" })).toContainText("It closes at once for everyone else, until you add them.");
  await shot("asked");
  assert.deepEqual(await held(), { restricted: false, members: [] });
  await box.getByRole("button", { name: "Cancel" }).click();
  await expect(now).toHaveText("Everyone on this server");

  await restrict.click();
  await box.getByRole("button", { name: "Restrict it", exact: true }).click();
  await expect(row("boss@normal.dev")).toContainText("You · admin");
  await expect(row("boss@normal.dev").getByRole("button")).toHaveCount(0);
  assert.equal(await moeSees(), false);
  await b.waitForFunction((board) => { const s = window.__foundationBoard?.(); return !s || s.boardId !== board || s.status !== "live"; }, board);
  await expect(a.locator(".space-info .person-role-pick"), "who can change it follows who can see it").toHaveCount(0);

  // what isn't an address adds nobody, the good ones beside it included
  const field = box.getByRole("combobox", { name: "Add people by address" }).or(box.getByRole("textbox", { name: "Add people by address" }));
  await field.fill(`${moeAt}, moe`);
  await field.press("Enter");
  await expect(box.locator("[data-error-card], .error-card").first()).toContainText("Not an address: moe");
  assert.deepEqual((await held()).members, []);
  const newcomer = `new-${tag}@normal.dev`;
  await field.fill(`${moeAt.toUpperCase()}, ${newcomer}`);
  await field.press("Enter");
  await expect(row(moeAt)).toContainText("Moe Lindqvist");
  await expect(row(newcomer)).toContainText("Not signed in yet");
  await expect(field).toHaveValue("");
  await expect(field).toBeFocused();
  assert.equal(await moeSees(), true);

  // taken off at once, with the way back under the finger
  await row(moeAt).getByRole("button", { name: "Take Moe Lindqvist off" }).click();
  await expect(row(moeAt)).toHaveCount(0);
  await expect(box.getByRole("button", { name: "Undo" })).toBeFocused();
  assert.equal(await moeSees(), false);
  await shot("taken-off");
  await box.getByRole("button", { name: "Undo" }).press("Enter");
  await expect(row(moeAt)).toBeVisible();
  assert.equal(await moeSees(), true);
  await shot("listed");

  // the server refuses: it says so, and what is shown is still what the server holds
  await a.route(`**/api/boards/${board}/members`, (r) => (r.request().method() === "POST" ? r.fulfill({ status: 403, json: { error: "Only an admin can change who a grid is restricted to" } }) : r.continue()));
  await row(moeAt).getByRole("button", { name: /Take/ }).click();
  await expect(box).toContainText("Only an admin can change who a grid is restricted to");
  await expect(row(moeAt)).toBeVisible();
  await a.unroute(`**/api/boards/${board}/members`);

  // opened to everyone only by the press that says so
  await reopen.click();
  await expect(box.getByRole("group", { name: "Open it to everyone" })).toContainText("Everyone who can sign in to this server");
  await shot("opening");
  assert.equal((await held()).restricted, true);
  await box.getByRole("button", { name: "Open to everyone" }).click();
  await expect(box.locator("[data-listed]")).toHaveCount(0);
  assert.equal((await held()).restricted, false);

  // a list that can't be read is never shown as an open grid
  await a.route(`**/api/boards/${board}/members`, (r) => r.abort());
  await a.keyboard.press("Escape");
  await a.reload();
  await a.waitForFunction((board) => window.__foundationBoard?.()?.boardId === board, board);
  await info(a);
  const failed = a.locator('[data-grid-people="failed"]');
  await expect(failed).toContainText("Couldn't read who this grid is for");
  await expect(failed.locator("[data-grid-open]")).toHaveCount(0);
  await a.unroute(`**/api/boards/${board}/members`);
  await failed.getByRole("button", { name: "Try again" }).click();
  await expect(now).toHaveText("Everyone on this server");
  assert.deepEqual(errors, []);
  console.log("ok: restricted, added, taken off, undone, refused, opened and unread, on the real server");
} finally {
  await browser.close();
}
