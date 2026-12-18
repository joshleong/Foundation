/** Two saved apps in one section. An upstream frame can publish while nobody touches the Grid. */
import { expect, test } from "@playwright/test";
import { CLIENT, waitLive } from "./helpers";

test("a live frame receives each change without another click, hover or card selection", async ({ page, context }) => {
  const post = async (path: string, data: object) => {
    const r = await context.request.post(CLIENT + path, { headers: { origin: CLIENT }, data });
    expect(r.ok(), path).toBe(true);
    return r.json();
  };
  await post("/auth/dev", { name: "Ada Bridge", email: "ada-input@normal.dev" });
  const board = (await post("/api/boards", { name: "App inputs " + Date.now().toString(36) })).id;
  const tool = async (name: string, args: object) =>
    (await post(`/api/boards/${board}/tools/${name}`, { request_id: `${name}-${Math.random()}`, ...args })).result;

  // Serve only the two small app documents here. Their frames, trust decisions and wires are Foundation's.
  const add = async (name: string, dir: "in" | "out", html: string) => {
    const url = `https://${name}.foundation.test/`;
    await context.route(url + "**", (route) => route.fulfill({ contentType: "text/html", body: html }));
    const app = { name, url, ports: [{ name: "width", dir, type: "number" }] };
    await post("/api/apps", app);
    return tool("add_panel", { panel: "app", ...app });
  };
  const source = await add("model", "out", `<button disabled>Change</button><script>
    const button = document.querySelector("button");
    const values = [200, 238, 0];
    onmessage = ({ data, origin, source }) => {
      if (source !== parent || data.type !== "foundation:hello") return;
      button.disabled = false;
      button.onclick = () => parent.postMessage({ type: "foundation:output", port: "width", value: values.shift() }, origin);
    };
  </script>`);
  const destination = await add("parts", "in", `<output></output><script>
    onmessage = ({ data, source }) => {
      if (source !== parent) return;
      if (data.type === "foundation:hello") document.querySelector("output").textContent ||= "Ready";
      if (data.type === "foundation:input" && data.port === "width") document.querySelector("output").textContent = data.value;
    };
  </script>`);
  await tool("connect", { from_panel: source.id, from_port: "width", to_panel: destination.id, to_port: "width" });
  await page.goto(`/?board=${board}`);
  await waitLive(page);
  const frame = (id: string) => page.frameLocator(`[data-obj-id="${id}"] .live-frame iframe`);
  const change = frame(source.id).locator("button");
  const output = frame(destination.id).locator("output");
  await expect(change).toBeEnabled({ timeout: 15_000 });
  await expect(output).toHaveText("Ready", { timeout: 15_000 });
  // Trigger only the app's own action. A pointer or focus change on the host could mask a stale input.
  for (const value of [200, 238, 0]) {
    await change.evaluate((button: HTMLButtonElement) => button.click());
    await expect(output).toHaveText(String(value));
  }
});
