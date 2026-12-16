// Run against a disposable loopback ChatForm server with dev sign-in and the fixture admin.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const baseURL = "http://127.0.0.1:" + Number(process.env.CHATFORM_PORT || 26556);
const browser = await chromium.launch();
const errors = [];
try {
  const context = await browser.newContext({ baseURL, deviceScaleFactor: 2 });
  const login = await context.request.post("/auth/dev", { data: { email: "boss@formindustries.co" } });
  assert.equal(login.status(), 200);
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("link", { name: "Manage sign-in access" }).click();
  const address = page.getByLabel("Email address");
  const button = page.getByRole("button", { name: "Approve", exact: true });
  const revoke = page.getByRole("button", { name: "Revoke access for guest@example.org" });
  const confirm = page.getByRole("dialog").getByRole("button", { name: "Revoke access" });
  await page.getByText("No individual approvals yet.").waitFor();
  await address.fill("Guest@Example.ORG");
  await address.press("Enter");
  await revoke.waitFor();
  await page.reload();
  await revoke.waitFor();
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(dark => getComputedStyle(document.documentElement).getPropertyValue("--night").trim() === (dark ? "1" : "0"), colorScheme === "dark");
    for (const width of [260, 400, 560]) {
      await page.setViewportSize({ width, height: 640 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await address.focus();
      await capture("access");
      await revoke.click();
      assert.ok(await confirm.isVisible());
      assert.ok(await page.getByRole("dialog").evaluate(d => d.scrollWidth <= d.clientWidth));
      await capture("revoke");
      await page.keyboard.press("Escape");
      await revoke.waitFor();
      async function capture(state) {
        const dir = process.env.ACCESS_EVIDENCE;
        if (dir) await page.screenshot({ path: dir + "/" + state + "-" + width + "-" + colorScheme + ".png" });
      }
    }
  }
  await revoke.click();
  await confirm.click();
  await page.getByText("Access revoked.").waitFor();
  await page.getByText("No individual approvals yet.").waitFor();
  await address.fill("staff@formindustries.co");
  await button.click();
  await page.getByText("The server settings already manage this address.").waitFor();
  assert.deepEqual(errors, []);
  console.log("Admin approval, reload, cancellation, revocation and server-managed addresses passed in both themes.");
} finally {
  await browser.close();
}
