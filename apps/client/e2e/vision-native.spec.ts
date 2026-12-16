import { expect, test, type Locator } from "@playwright/test";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { CLIENT, person, settle, waitLive } from "./helpers";

const shots = process.env.E2E_VISION_SHOTS;
const rust = process.env.E2E_VISION_TEST_BIN;

test("Vision desktop shows a local preview and shares only the chosen lists and revision", async ({ browser }) => {
  test.setTimeout(shots ? 360_000 : 120_000);
  const { context, page } = await person(browser, "Studio test", "ada@normal.dev", "company", {
    baseURL: CLIENT, deviceScaleFactor: shots ? 2 : 1, extraHTTPHeaders: { origin: CLIENT }, colorScheme: "light",
  });
  const token = randomBytes(32).toString("hex");
  const capture = async (loc: Locator, name: string) => {
    if (!shots) return;
    for (const look of ["day", "night"]) {
      await page.emulateMedia({ colorScheme: look === "day" ? "light" : "dark" });
      await page.evaluate((night) => document.documentElement.classList.toggle("is-night", night), look === "night");
      await settle(page, 900);
      await loc.screenshot({ path: join(shots, name + "-" + look + ".png"), timeout: 12000 });
    }
  };
  if (process.env.E2E_VISION_DESIGN) {
    await page.goto("/?rafshim#/design/machines", { waitUntil: "domcontentloaded" });
    const samples = page.locator("[data-design-vision-native]");
    await expect(samples.locator("[data-vision-native]")).toHaveCount(3, { timeout: 30000 });
    await capture(samples, "design");
  }
  const created = await context.request.post(CLIENT + "/api/boards", { data: { name: "Vision " + Date.now() } });
  const board = (await created.json()).id;
  const tool = async (name: string, data: object) => {
    const r = await context.request.post(CLIENT + "/api/boards/" + board + "/tools/" + name, { data });
    expect(r.ok()).toBeTruthy();
    return (await r.json()).result;
  };
  const { id } = await tool("add_section", { name: "Studio" });
  await page.goto("/?rafshim&board=" + board);
  await waitLive(page);
  await page.evaluate((id) => (window as any).__foundation.setState({ snapRequest: { kind: "section", id, nonce: 1 } }), id);
  await settle(page, 1300);
  const section = page.locator(`.section-card[data-section-id="${id}"]`);
  const rect = (await section.boundingBox())!;
  await page.mouse.click(rect.x + rect.width * 0.55, rect.y + rect.height * 0.5, { button: "right" });
  await page.getByRole("tab", { name: /^Vision tools/ }).first().click({ timeout: 6000 });
  await page.locator(".context-menu button.menu-item", { hasText: "Vision desktop" }).click({ timeout: 6000 });
  const face = section.locator("[data-vision-native]");
  const button = (name: string) => face.getByRole("button", { name, exact: true });
  await expect(button("Choose window")).toBeVisible();
  await capture(face, "window");
  // Supply a synthetic video track in place of the OS picker. Never touch the machine's real screen.
  await page.evaluate(() => {
    navigator.mediaDevices.getDisplayMedia = async (options) => {
      if (options?.audio !== false) throw new Error("unexpected audio");
      const c = document.createElement("canvas");
      const stream = c.captureStream();
      (window as any).testTrack = stream.getVideoTracks()[0];
      return stream;
    };
  });
  await button("Choose window").click();
  await expect(button("Stop preview")).toBeVisible();
  await button("Projects").click();
  expect(await page.evaluate(() => (window as any).testTrack.readyState)).toBe("ended");
  const card = await page.evaluate(() => Object.values((window as any).__foundation.getState().panels)
    .find((p: any) => p.connector === "vision-native") as { id: string });
  const listener = rust ? spawn(rust, ["--ignored", "--exact", "agui_server::tests::serve_foundation_fixture"], {
    env: { ...process.env, VISION_FOUNDATION_TEST_TOKEN: token }, windowsHide: true,
  }) : undefined;
  if (!rust) await page.route("**/vision/live", (route) => route.fulfill({ json: {
    format: "vision-foundation/1", projects: [{ id: "lab-1", title: "Workshop" }],
    systems: [{ id: "plant-1", title: "Cooling loop", components: 5, connections: 4 }],
  } }));
  try {
    if (listener) await settle(page, 1100);
    const input = face.getByLabel("Vision AG-UI token");
    await input.fill(token);
    await input.press("Enter");
    await expect(face).toContainText("Workshop", { timeout: 10000 });
    expect((await tool("card_outlets", { card: card.id })).outlets).toEqual([]);
    await button("Systems").click();
    await expect(face).toContainText("Cooling loop");
    await capture(face, "systems");
    await button("Publish systems").click();
    await expect(button("Published")).toBeDisabled();
    await button("Disconnect").click();
    await expect(face).toContainText("Published snapshot");
    await expect.poll(async () => (await tool("card_outlets", { card: card.id, outlet: "systems" })).rows?.[0]?.title).toBe("Cooling loop");
    const raw = JSON.stringify(await tool("read_card", { id: card.id }));
    expect(raw.includes(token) || raw.includes("Workshop")).toBe(false);
    const code = `const list = await foundation.card_outlets({card:${JSON.stringify(card.id)},outlet:"systems"}); return list.rows[0].components`;
    expect((await tool("run_code", { code })).result).toBe(5);
    if (!process.env.E2E_VISION_SAMPLE) {
      await page.route("**/api/vision/modelform", route => route.fulfill({ json: { designs: [
        { id: "bracket", title: "Test bracket", revisions: [{ id: "r2", n: 2, ext: ".stl", name: "bracket.stl", size: 80, sha256: "a".repeat(64) }] },
      ] } }));
      const requests: string[] = [];
      await page.route("**/vision/cad", route => {
        requests.push(route.request().postDataJSON().request_id);
        return requests.length === 1 ? route.abort() : route.fulfill({ json: { id: "saved", name: "bracket.stl" } });
      });
      await button("CAD").click();
      await button("Read Model Library").click();
      const model = face.getByRole("radio", { name: /Test bracket/ });
      await model.check();
      await button("Add CAD to grid").click();
      await expect(face).toContainText("Couldn’t add that revision");
      await button("Add CAD to grid").click();
      await expect(model).not.toBeChecked();
      expect(requests[0]).toBeTruthy();
      expect(requests).toEqual([requests[0], requests[0]]);
      await model.check();
      await button("Add CAD to grid").click();
      await expect(model).not.toBeChecked();
      expect(requests[2]).toBeTruthy();
      expect(requests[2]).not.toBe(requests[0]);
    } else {
      await button("CAD").click();
      await button("Read Model Library").click();
      await face.getByRole("radio", { name: /Test bracket/ }).check();
      await capture(face, "cad");
      await button("Add CAD to grid").click();
      await expect.poll(async () => page.evaluate(() => Object.values((window as any).__foundation.getState().panels)
        .some((p: any) => p.name === "Test bracket r2.stl" && !!p.fileId))).toBe(true);
    }
  } finally {
    listener?.kill();
    await context.close();
  }
});
