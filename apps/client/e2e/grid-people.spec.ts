import { expect, test } from "@playwright/test";
import { CLIENT, person } from "./helpers";

// Who can see a grid is a shared server's list. The whole of it, on that server with two people, is
// apps/chatserver/tests/grid-people.mjs; here: a Foundation server of its own has no route for it, so its admin
// is offered none, and still says who can change the grid.
test("a full Foundation server's admin is offered no list, and keeps who can change it", async ({ browser }) => {
  const { context, page } = await person(browser, "Admin Test", "admin@normal.dev", "company");
  try {
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Pump house" } })).json();
    const asked: string[] = [];
    page.on("request", (r) => r.url().includes("/members") && asked.push(r.url()));
    await page.goto(`/?board=${id}&rafshim`);
    await page.waitForFunction((id) => (window as unknown as { __foundationBoard?: () => { boardId: string } }).__foundationBoard?.()?.boardId === id, id);
    await page.keyboard.press("Control+i");
    const pane = page.locator(".space-info");
    await expect(pane.getByText("Who can change it")).toBeVisible();
    await expect(pane.locator(".person-role").filter({ hasText: "Admin" }).first()).toBeVisible();
    await expect(pane.locator("[data-grid-people]")).toHaveCount(0);
    expect(asked).toEqual([]);
  } finally {
    await context.close();
  }
});
