import { test, expect } from "@playwright/test";
import { CLIENT } from "./helpers";

test("direct Google sign-in restores the selected chat once and keeps a meeting link first", async ({ page }) => {
  await page.route(CLIENT + "/auth/config", route => route.fulfill({ json: { google: true, devLogin: false } }));
  await page.route(CLIENT + "/auth/google/start", route => route.fulfill({ status: 302, headers: { location: CLIENT + "/?arrive" } }));
  await page.goto("/?rafshim");
  const team = page.getByRole("checkbox", { name: /Team chat and video/i });
  await team.check({ timeout: 30000 });
  await page.getByRole("link", { name: "Connect with Google" }).click();
  await expect(page).toHaveURL(CLIENT + "/#/chat", { timeout: 30000 });
  await page.goto("/?arrive");
  await expect(page).toHaveURL(CLIENT + "/", { timeout: 30000 });
  await page.goto("/?board=company&focus=meeting");
  await expect(team).toBeChecked({ timeout: 30000 });
  await page.getByRole("link", { name: "Connect with Google" }).click();
  await expect(page).toHaveURL(CLIENT + "/?board=company&focus=meeting", { timeout: 30000 });
});

test("localhost opts into team chat and opens Meetings with the same ChatForm account", async ({ page, context }) => {
  const origin = "https://foundation-chatserver.vercel.app";
  const room = "/grid/company/meetings";
  const user = { id: "team-ada", name: "Ada Team", email: "ada@example.test", role: "member", color: "blue" };
  const codes = ["HM7Q-4KXT", "TG3K-M8YN"];
  const session = "standin-chat-session";
  const leaks: string[] = [];
  let attempts = 0;
  let approved = false;
  let releaseFirst!: () => void;
  const cancelled = new Promise<void>(resolve => { releaseFirst = resolve; });
  context.on("request", (req) => {
    if (/standin-(chat-session|poll)/.test(req.url())) leaks.push(req.url());
  });

  // Only the hosted service is a stand-in. The local app signs in through its own server.
  await context.route(origin + "/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const headers = { "access-control-allow-origin": CLIENT };
    if (req.method() === "OPTIONS") return route.fulfill({
      headers: { ...headers, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "authorization, content-type" },
    });
    const json = (body: unknown) => route.fulfill({ headers, json: body });
    if (path === "/auth/config") return json({ google: true, app: true, devLogin: false, features: ["channels"] });
    if (path === "/auth/app/begin") {
      const code = codes[attempts++];
      return json({ code, url: origin + "/confirm", poll: "standin-poll-" + attempts, expiresIn: 300 });
    }
    if (path === "/confirm") return route.fulfill({
      contentType: "text/html",
      body: '<p>' + codes[attempts - 1] + '</p><form method="post" action="/auth/app/confirm/yes"><button>This is me</button></form>',
    });
    if (path === "/auth/app/confirm/yes") {
      approved = true;
      return route.fulfill({ body: "Done" });
    }
    if (path === room) return route.fulfill({
      contentType: "text/html",
      body: `<body><script>addEventListener("message", ({data, ports}) => {
        if (data.type !== "foundation:section") return;
        ports[0].onmessage = e => document.body.textContent = e.data.body.me.name;
        ports[0].postMessage({id: 1, path: ""});
      });</script></body>`,
    });
    const auth = req.headers().authorization;
    if (path === "/auth/app/poll") {
      if (auth === "Bearer standin-poll-1") {
        await cancelled;
        return json({ status: "ok", session: "standin-cancelled", user: { ...user, name: "Cancelled" } });
      }
      return json(approved && auth === "Bearer standin-poll-2" ? { status: "ok", session, user } : { status: "pending" });
    }
    if (auth !== "Bearer " + session) return route.abort();
    if (path === "/api/chat") return json({ channels: [], people: [], agents: [], online: [] });
    if (path === "/api/ws-ticket") return json({ ticket: "standin-ticket" });
    if (path.startsWith("/api/sections/")) return json({ me: user, peers: [], lines: [] });
    return route.abort();
  });
  await context.routeWebSocket(origin.replace("https:", "wss:") + "/**", (ws) => {
    if (ws.url().includes(session)) leaks.push(ws.url());
    ws.send(JSON.stringify({ t: "hello", you: user.id, rev: 1 }));
  });

  await page.goto("/?rafshim");
  const team = page.getByRole("checkbox", { name: /Team chat and video/i });
  await expect(team).toBeVisible({ timeout: 30_000 });
  await expect(team).not.toBeChecked();
  await team.check();
  await expect(page.getByRole("link", { name: "Connect with Google" })).toHaveAttribute("href", "/auth/flowform/start?return=%2F%3Farrive%23%2Fchat");
  await page.getByRole("button", { name: "Use your email" }).click();
  await page.getByLabel("Your name").fill("Ada Local");
  await page.getByLabel("Work email").fill("test@normal.dev");
  await page.getByRole("button", { name: "Enter Foundation" }).click();
  const google = page.locator("[data-chat-signin-google]");
  await expect(google).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/#\/chat\b/);
  expect(await page.evaluate(() => localStorage.getItem("chatform-server"))).toBe(origin);

  for (const [index, code] of codes.entries()) {
    const firstPoll = index === 0 ? page.waitForRequest(req => req.url() === origin + "/auth/app/poll" && req.method() === "POST") : null;
    const [tab] = await Promise.all([context.waitForEvent("page"), google.click()]);
    await expect(tab.getByText(code)).toBeVisible();
    await expect(page.getByText(code)).toBeVisible();
    if (index === 0) {
      await firstPoll;
      await page.locator("[data-chat-signin]").getByRole("button", { name: "Cancel" }).click();
      releaseFirst();
      await expect(page.getByText(code)).toHaveCount(0);
      if (!tab.isClosed()) await tab.close();
    } else {
      expect(await page.evaluate(key => localStorage.getItem(key), "chatform-bearer:" + origin)).toBeNull();
      await tab.getByRole("button", { name: "This is me" }).click();
    }
  }

  // who this is, and on which server, is in the brand's menu
  await page.getByRole("button", { name: "ChatForm team and account" }).click();
  await expect(page.locator("[data-chat-server-note]")).toContainText(user.name);
  await page.keyboard.press("Escape");
  await expect(page.getByText("Nothing to read yet")).toBeVisible();
  const meetings = page.getByRole("navigation", { name: "ChatForm" }).getByRole("link", { name: /Meetings/ });
  await expect(meetings).toHaveAttribute("href", origin + room);
  await meetings.click();
  const frame = page.locator('iframe[title="Form Industries video meeting"]');
  await expect(frame).toHaveAttribute("src", origin + room + "?embed=1");
  await expect(frame.contentFrame().getByText(user.name)).toBeVisible();
  expect(attempts).toBe(2);
  expect(leaks).toEqual([]);
});
