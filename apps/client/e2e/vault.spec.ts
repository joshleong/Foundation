/** The vault's page (packages/vault, docs/vault.md) over a pretend vault on #/design. Every card is made up. */
import { test, expect, type Locator, type Page } from "@playwright/test";

const pane = (page: Page, name: string) => page.locator(`[data-vault-demo="${name}"]`);
const press = (l: Locator, name: string, exact = false) => l.getByRole("button", { name, exact }).click();
const play = async (l: Locator, bars: number[]) => {
  for (const b of bars) await press(l, `Bar ${b},`);
};
/** a card in the pile shows only its top edge */
const pull = (l: Locator, card: string) => l.getByRole("button", { name: `Open ${card}` }).click({ position: { x: 150, y: 25 } });

test.beforeEach(async ({ page }) => {
  await page.goto("/?rafshim#/design/cards");
  await pane(page, "Locked").scrollIntoViewIfNeeded();
});

test("the tune opens it, a wrong one does not, and it locks again", async ({ page }) => {
  const v = pane(page, "Locked");
  await play(v, [1, 1, 1, 1, 1, 1]);
  await expect(v.getByText("That's not the tune.")).toBeVisible();
  await expect(v.getByRole("button", { name: "Add a card" })).toHaveCount(0);
  // begun again at once, while the wrong one is still shaking
  await play(v, [7, 8, 9, 4, 5, 6]);
  await expect(v.getByRole("button", { name: "Add a card" })).toBeVisible();
  await expect(v.locator("[data-card]").first()).toBeVisible();
  await press(v, "Lock the vault");
  await expect(v.getByText("Play your tune")).toBeVisible();
  await expect(v.locator("[data-card]")).toHaveCount(0);
});

test("a card comes out of the pile, shows and copies a line, and goes back", async ({ page }) => {
  const v = pane(page, "Open");
  await pull(v, "Shop iPhone");
  await expect(v.getByText("Passcode", { exact: true })).toBeVisible();
  // hidden until asked for, one line at a time
  await expect(v.getByText("shop@example.com").last()).toBeVisible();
  await v.getByRole("button", { name: "Copy Passcode" }).last().click();
  await expect(v.getByText("Copied for 45 s")).toBeVisible();
  await press(v, "Put the card back");
  await expect(v.getByText("Passcode", { exact: true })).toHaveCount(0);
  await expect(v.getByRole("button", { name: "Open Claude, lab agents" })).toBeVisible();
});

test("a key is copied straight from the pile, and its card stays where it is", async ({ page }) => {
  const v = pane(page, "Open");
  for (const [copy, title] of [["Copy Passcode", "Shop iPhone"], ["Copy Secret key", "Supabase, workshop"], ["Copy Password", "Bench computer"]]) {
    await v.getByRole("button", { name: copy }).click();
    await expect(v.locator("[data-card]", { hasText: title }).getByText("Copied for 45 s")).toBeVisible();
    await expect(v.getByRole("button", { name: `Open ${title}` })).toBeVisible();
  }
  await expect(v.getByRole("button", { name: "Put the card back" })).toHaveCount(0);
});

test("a card is added, changed and removed", async ({ page }) => {
  const v = pane(page, "Open");
  await press(v, "Add a card");
  await v.locator('[data-look="secret"]').click();
  await v.getByLabel("Name", { exact: true }).fill("Door code");
  await press(v, "Add the card");
  // the new card is out, or on the pile's front: either way it is there by name
  await expect(v.getByText("Door code").first()).toBeVisible();
  const back = v.getByRole("button", { name: "Put the card back" });
  if (!(await back.count())) await pull(v, "Door code");
  await press(v, "Edit");
  await v.getByLabel("Name", { exact: true }).fill("Shop door");
  await press(v, "Save", true);
  await expect(v.getByText("Shop door").first()).toBeVisible();
  if (!(await back.count())) await pull(v, "Shop door");
  await press(v, "Remove", true);
  // asked once more before it goes
  await press(v, "Remove it from every copy?");
  await expect(v.getByText("Shop door")).toHaveCount(0);
});

test("the first tune is played twice, then the recovery key is shown once", async ({ page }) => {
  const v = pane(page, "First time");
  await play(v, [1, 5, 3, 7, 2, 9]);
  await press(v, "Keep this tune");
  await play(v, [1, 5, 3, 7, 2, 9]);
  await expect(v.getByText("Write down your recovery key")).toBeVisible();
  await expect(v.getByRole("button", { name: "Done" })).toBeDisabled();
  await v.getByRole("checkbox").check();
  await press(v, "Done");
  await expect(v.getByRole("button", { name: "Add a card" })).toBeVisible();
  await expect(v.getByText("Write down your recovery key")).toHaveCount(0);
  await expect(v.getByText("no recovery key yet")).toHaveCount(0);
});

test("locked before the first recovery key is written down, it asks for one when it opens", async ({ page }) => {
  const v = pane(page, "First time");
  await play(v, [1, 5, 3, 7, 2, 9]);
  await press(v, "Keep this tune");
  await play(v, [1, 5, 3, 7, 2, 9]);
  await expect(v.getByText("Write down your recovery key")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("vault-demo-lock")));
  await expect(v.getByText("Play your tune")).toBeVisible();
  await play(v, [1, 5, 3, 7, 2, 9]);
  await expect(v.getByText("no recovery key yet")).toBeVisible();
  await press(v, "Make one");
  await v.getByRole("checkbox").check();
  await press(v, "Done");
  await expect(v.getByText("no recovery key yet")).toHaveCount(0);
});

test("a new recovery key ends the old one only once it is written down", async ({ page }) => {
  const v = pane(page, "Open");
  await press(v, "Ways in");
  await press(v, "Make a new one");
  await expect(v.getByText("Your old key works until you press Done")).toBeVisible();
  await press(v, "Keep the old one");
  await expect(v.getByText("Write down your recovery key")).toHaveCount(0);
});

test("ways in and drives open and close, and nothing runs past the narrow clipboard's edge", async ({ page }) => {
  const v = pane(page, "Narrow");
  const over = () => v.evaluate((el) => [...el.querySelectorAll<HTMLElement>("button, input, p, h2, h3")].filter((e) => e.offsetParent && !e.closest("[aria-hidden]") && e.getBoundingClientRect().right > el.getBoundingClientRect().right + 1).map((e) => e.textContent?.slice(0, 40)));
  expect(await over()).toEqual([]);
  await press(v, "Ways in");
  await expect(v.getByText("Passkeys")).toBeVisible();
  expect(await over()).toEqual([]);
  await press(v, "Back to the cards");
  await press(v, "Drives and copies");
  await expect(v.getByRole("button", { name: "Put it here" })).toBeVisible();
  expect(await over()).toEqual([]);
});

test("a damaged vault takes a copy from a drive, and opens with the same tune", async ({ page }) => {
  const v = pane(page, "Damaged");
  await expect(v.getByText("The vault's file is damaged.")).toBeVisible();
  await press(v, "Use the one on Field SSD");
  await play(v, [7, 8, 9, 4, 5, 6]);
  await expect(v.getByRole("button", { name: "Add a card" })).toBeVisible();
});
