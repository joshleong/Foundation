// The phone page in a real browser, at two phones' sizes, by day and night: signing in and coming back, reading, writing,
// reacting, a thread, a photo, catching up, and being told by a push. Google, the push services and the mail service are
// one stand-in this script runs, so nothing leaves the computer.
//
// Run it against a disposable local server on an empty database, from this directory:
//   DATABASE_URL=<empty database> CHATFORM_PORT=16740 CHATFORM_PUBLIC_URL=http://localhost:16740 CHATFORM_DEV_LOGIN=1 \
//   CHATFORM_ALLOWLIST=@formindustries.co CHATFORM_ADMIN_EMAILS=boss@formindustries.co CHATFORM_PREVIEWS=0 \
//   GOOGLE_CLIENT_ID=test GOOGLE_CLIENT_SECRET=test CHATFORM_GOOGLE_STANDIN=http://127.0.0.1:16741 \
//   RESEND_API_KEY=test REACH_MAIL_FROM=chat@formindustries.co FOUNDATION_TEST_REACH_URL=http://127.0.0.1:16741 cargo run
//   node tests/phone-browser.mjs        (PHONE_EVIDENCE=<folder> keeps the pictures; PHONE_BROWSER=webkit: all but the push)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import * as playwright from "playwright";

const port = Number(process.env.CHATFORM_PORT || 16740), standinPort = Number(process.env.PHONE_STANDIN || 16741);
const base = `http://localhost:${port}`;
const kind = process.env.PHONE_BROWSER || "chromium";
const icon = (name) => readFileSync(new URL(`../src/phone/icons/${name}`, import.meta.url));

// ---------- Google, the push services and the mail service ----------
const pushed = [], mailed = [];
let asGoogle = { email: "ada@formindustries.co", name: "Ada Lovelace" };
const standin = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const json = (v) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(v));
  if (url.pathname === "/auth") return res.writeHead(302, { location: `${url.searchParams.get("redirect_uri")}?code=c&state=${encodeURIComponent(url.searchParams.get("state"))}` }).end();
  if (url.pathname === "/token") return json({ access_token: "t" });
  if (url.pathname === "/userinfo") return json({ ...asGoogle, email_verified: true, sub: asGoogle.email });
  if (url.pathname === "/push") return pushed.push(url.searchParams.get("to")), res.writeHead(201).end();
  if (url.pathname === "/emails") return mailed.push(1), json({ id: `mail-${mailed.length}` });
  json({});
}).listen(standinPort, "127.0.0.1");

// ---------- someone else, on their computer ----------
async function person(name) {
  const res = await fetch(`${base}/auth/dev`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: `${name.split(" ")[0].toLowerCase()}@formindustries.co`, name, bearer: true }) });
  const { user, session } = await res.json();
  const call = async (path, body, method = body === undefined ? "GET" : "POST", type = "application/json") => {
    const r = await fetch(base + path, { method, headers: { authorization: `Bearer ${session}`, "content-type": type }, body: body === undefined ? undefined : type === "application/json" ? JSON.stringify(body) : body });
    const got = await r.json();
    assert.equal(r.status, 200, `${method} ${path}: ${JSON.stringify(got)}`);
    return got;
  };
  const say = async (channel, text, more) => (await call(`/api/chat/channels/${channel}/messages`, { text, request_id: crypto.randomUUID(), ...more })).message;
  return { ...user, call, say };
}

const options = { channel: kind === "chromium" ? "chromium" : undefined, args: kind === "chromium" ? ["--disable-gpu"] : [] };
const browser = await playwright[kind].launch(options);
const errors = [];
const until = async (what, check, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) if (await check()) return;
  assert.fail(`never: ${what}`);
};

try {
  const ada = await person("Ada Lovelace"), bob = await person("Bob Stone"), cy = await person("Cy Twombly");
  await person("Dorothea von Hohenzollern-Sigmaringen");
  const { channel: dm } = await bob.call("/api/chat/channels", { kind: "dm", members: [ada.id] });
  const { channel: room } = await bob.call("/api/chat/channels", { kind: "open", name: "kiln-2", topic: "The second kiln: firing, glazes and who has the key", members: [ada.id, cy.id] });
  await bob.call("/api/chat/channels", { kind: "open", name: "field-trips" });
  const { file } = await bob.call("/api/files?board=chat&name=kiln.png", icon("foundation-512.png"), "POST", "image/png");
  const first = await bob.say(room.id, "Kiln 2 is at **1,240 °C**. Notes:\n- cone 6 went down at 14:10\n- the west door leaks, see https://example.org/a/very/long/address/that/has/to/wrap/somewhere?q=kiln\n\n```\nramp 120 C/h to 600, hold 20 min\n```");
  await cy.say(room.id, "I can look at the door tomorrow. @ada do you have the gasket drawing?");
  await bob.say(room.id, "Here is what it looks like now", { files: [file.id] });
  const evil = `<img src=x onerror="document.title='owned'"> <script>document.title='owned'</script> [x](javascript:document.title='owned')`;
  await cy.say(room.id, evil);
  const reply = await cy.say(room.id, "Same leak as last spring.", { root: first.id });
  await bob.say(dm.id, "Are you around this afternoon?");

  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, ...(kind === "webkit" ? {} : { isMobile: true }), colorScheme: "light", locale: "en-GB" });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("console", (m) => m.type() === "error" && !/401|403|404|ERR_INTERNET|WebSocket|access control|network connection/i.test(m.text()) && errors.push(m.text()));

  let step = "";
  /** the page fits, what a finger presses is large enough, and a field doesn't make an iPhone zoom */
  async function fits(where) {
    const wrong = await page.evaluate(() => {
      const out = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push(`wider than the screen: ${document.documentElement.scrollWidth}`);
      const open = document.querySelector("dialog[open]");
      for (const e of (open ?? document).querySelectorAll("button, a[href], input, textarea")) {
        const r = e.getBoundingClientRect(), style = getComputedStyle(e);
        // a link in a sentence is as large as its words; what is there only for a keyboard can't be pressed
        if (!r.width || style.pointerEvents === "none" || (style.display === "inline" && e.closest(".words")) || style.visibility === "hidden") continue;
        const after = getComputedStyle(e, "::after");
        const grown = after.content !== "none" && after.position === "absolute" ? -2 * parseFloat(after.top || "0") : 0;
        if (r.width < 43.5 || r.height + grown < 43.5) out.push(`${e.getAttribute("aria-label") ?? e.textContent.slice(0, 30)}: ${Math.round(r.width)}x${Math.round(r.height + grown)}`);
        if (e.matches("input, textarea") && parseFloat(style.fontSize) < 16) out.push(`${e.getAttribute("aria-label")}: ${style.fontSize}`);
        if (r.right > innerWidth + 0.5 || r.left < -0.5) out.push(`off the side: ${e.getAttribute("aria-label") ?? e.textContent.slice(0, 30)}`);
      }
      return out;
    });
    assert.deepEqual(wrong, [], `${where} ${step}`);
  }
  async function look(name) {
    for (const [width, height] of [[375, 812], [320, 568]]) {
      await page.setViewportSize({ width, height });
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        step = `${width} ${colorScheme}`;
        await page.waitForTimeout(700);
        await fits(name);
        if (process.env.PHONE_EVIDENCE) await page.screenshot({ path: `${process.env.PHONE_EVIDENCE}/${name}-${width}-${colorScheme}.png` });
      }
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  }

  // ---------- a link in an email, on a phone that is signed out ----------
  await page.goto(`${base}/m/c/${room.id}/${first.seq}`);
  const signIn = page.getByRole("link", { name: "Sign in with Google" });
  await signIn.waitFor();
  await look("signed-out");
  await signIn.click();
  await page.locator(`[data-seq="${first.seq}"].is-found`).waitFor();
  assert.equal(new URL(page.url()).pathname, `/m/c/${room.id}/${first.seq}`, "back at the message it was for");
  assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), "#kiln-2");
  for (const to of ["//evil.example", "/m/../admin/access", "https://evil.example/m"]) {
    const r = await context.request.get(`${base}/auth/google/start?to=${encodeURIComponent(to)}`);
    assert.equal(new URL(r.url()).pathname, "/", `${to} leads home`);
  }

  // ---------- what others wrote is only ever words ----------
  assert.ok((await page.locator(".words").allTextContents()).some((t) => t.includes("<img src=x")));
  assert.equal(await page.title(), "#kiln-2 · ChatForm");
  assert.equal(await page.locator(".words img, .words script, a[href^='javascript']").count(), 0);
  assert.equal(await page.locator(".words a").first().getAttribute("rel"), "noopener noreferrer");
  await page.locator(".photo img").evaluate((i) => i.decode());
  await look("conversation");

  // ---------- looked at, it is read ----------
  await until("the channel is read", async () => (await ada.call(`/api/chat/channels/${room.id}`)).channel.unread === 0);
  await page.getByRole("button", { name: "Back" }).click();
  const list = page.getByRole("link", { name: /Bob Stone, 1 for you/ });
  await list.waitFor();
  assert.equal(await page.getByRole("link", { name: /^#kiln-2\b/ }).locator(".count").count(), 0);
  await look("list");

  // ---------- writing ----------
  await page.getByRole("link", { name: /^#kiln-2\b/ }).click();
  const field = page.getByRole("textbox", { name: "Message" });
  await field.fill("Yes, ");
  await field.pressSequentially("@cy");
  await page.getByRole("option", { name: /Cy Twombly/ }).waitFor();
  await look("mention");
  await page.getByRole("option", { name: /Cy Twombly/ }).click();
  assert.equal(await field.inputValue(), "Yes, @cy.twombly ");
  await field.pressSequentially("I'll bring it");
  await page.reload();
  assert.equal(await field.inputValue(), "Yes, @cy.twombly I'll bring it", "a draft is kept");
  const picking = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add pictures or files" }).click();
  await (await picking).setFiles([{ name: "gasket.png", mimeType: "image/png", buffer: icon("foundation-maskable-512.png") }, { name: "gasket drawing, revision 4, checked.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") }]);
  await page.getByRole("button", { name: "Leave out gasket.png" }).waitFor();
  await look("attaching");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await until("Bob has it", async () => (await bob.call(`/api/chat/channels/${room.id}/messages`)).messages.at(-1).files.length === 2);
  const sent = (await bob.call(`/api/chat/channels/${room.id}/messages`)).messages.at(-1);
  assert.deepEqual([sent.author.name, sent.text, sent.files.map((f) => f.name), sent.mentions], ["Ada Lovelace", "Yes, @cy.twombly I'll bring it", ["gasket.png", "gasket drawing, revision 4, checked.pdf"], [cy.id]]);
  await page.locator(`[data-seq="${sent.seq}"]`).waitFor();
  assert.equal(await page.locator(".is-pending").count(), 0);
  assert.equal(await field.inputValue(), "");

  // ---------- live, a reaction, an edit, a thread ----------
  const live = await cy.say(room.id, "Great, see you at the kiln.");
  await page.locator(`[data-seq="${live.seq}"]`).tap();
  await page.getByRole("button", { name: "React with 🎉" }).waitFor();
  await look("actions");
  await page.getByRole("button", { name: "React with 🎉" }).click();
  const pill = page.getByRole("button", { name: "🎉 from Ada Lovelace" });
  await pill.waitFor();
  assert.equal(await pill.getAttribute("aria-pressed"), "true");
  await page.locator(`[data-seq="${live.seq}"]`).tap();
  await page.getByRole("textbox", { name: "React with another emoji" }).fill("👩‍🔧");
  await page.getByRole("button", { name: "👩‍🔧 from Ada Lovelace" }).waitFor();
  await pill.click();
  await pill.waitFor({ state: "detached" });

  await page.locator(`[data-seq="${sent.seq}"] .words`).tap();
  await page.getByRole("button", { name: "Edit" }).click();
  await field.fill("Yes, @cy.twombly I'll bring it at nine");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.locator(`[data-seq="${sent.seq}"]`).getByText("at nine").waitFor();
  assert.equal(await page.locator(`[data-seq="${sent.seq}"]`).getByText("Edited").count(), 1);

  await page.locator(`[data-seq="${first.seq}"]`).getByRole("link", { name: /1 reply/ }).click();
  await page.getByRole("heading", { name: "Thread" }).waitFor();
  await page.getByText("Same leak as last spring.").waitFor();
  await field.fill("The gasket is worn on that side.");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await until("a reply in the thread", async () => (await bob.call(`/api/chat/channels/${room.id}/messages?root=${first.id}`)).messages.length === 3);
  await page.locator(".is-pending").waitFor({ state: "detached" });
  await look("thread");
  // a link to a reply opens it in its thread
  await page.goto(`${base}/m/c/${room.id}/${reply.seq}`);
  await page.getByRole("heading", { name: "Thread" }).waitFor();

  // ---------- opened from outside, the phone's own Back leads to the list ----------
  const home = page.getByRole("heading", { name: "ChatForm", level: 1 });
  const fresh = async (path) => (await page.goto("about:blank"), await page.goto(base + path));
  await fresh(`/m/c/${room.id}/${first.seq}`);
  await page.locator(`[data-seq="${first.seq}"].is-found`).waitFor();
  await page.goBack();
  await home.waitFor();
  assert.equal(new URL(page.url()).pathname, "/m");
  await fresh(`/m/c/${room.id}/t/${first.id}`);
  await page.getByRole("heading", { name: "Thread" }).waitFor();
  await page.goBack();
  await page.getByRole("heading", { name: "#kiln-2" }).waitFor();
  await page.goBack();
  await home.waitFor();
  if (kind === "chromium") {
    // a Back before any touch reaches the page as a close request (Escape on a computer), which Chrome's history would pass over
    await fresh(`/m/c/${room.id}/${first.seq}`);
    await page.locator(`[data-seq="${first.seq}"].is-found`).waitFor();
    await page.keyboard.press("Escape");
    await home.waitFor();
  }

  // ---------- away, and back ----------
  await page.goto(`${base}/m/c/${room.id}`);
  await page.locator(`[data-seq="${live.seq}"]`).waitFor();
  await context.setOffline(true);
  await field.fill("Written in a tunnel");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByText("Not sent").waitFor();
  const missed = await bob.say(room.id, "Said while you were away");
  await look("not-sent");
  await context.setOffline(false);
  await page.getByRole("button", { name: "Send again" }).click();
  await until("it went, once", async () => (await bob.call(`/api/chat/channels/${room.id}/messages`)).messages.filter((m) => m.text === "Written in a tunnel").length === 1);
  // the phone was asleep: its line was dropped, and it asks for what it missed
  await page.evaluate(() => dispatchEvent(new Event("pagehide")));
  const slept = await bob.say(room.id, "And while you slept");
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await page.locator(`[data-seq="${slept.seq}"]`).waitFor();
  assert.equal(await page.locator(`[data-seq="${missed.seq}"]`).count(), 1);

  // ---------- a new direct message ----------
  await page.goto(`${base}/m/new`);
  await page.getByRole("searchbox", { name: "Find a person" }).waitFor();
  await look("new-message");
  await page.getByRole("searchbox").fill("cy");
  await page.getByRole("button", { name: /Cy Twombly/ }).click();
  await page.getByRole("heading", { name: "Cy Twombly" }).waitFor();
  await page.getByText("Nothing has been said here yet.").waitFor();

  // ---------- somewhere that isn't theirs ----------
  const { channel: secret } = await bob.call("/api/chat/channels", { kind: "private", name: "surprise" });
  await page.goto(`${base}/m/c/${secret.id}`);
  await page.getByText("This conversation isn't open to you.").waitFor();
  assert.equal((await page.content()).includes("surprise"), false);

  // ---------- being told ----------
  await page.goto(`${base}/m/settings`);
  await page.getByRole("switch", { name: "Email me" }).waitFor();
  if (kind === "chromium") {
    await context.grantPermissions(["notifications"], { origin: base });
    // a real subscription asks the browser's own push service for an address: here the page is given a made-up one
    await page.addInitScript(() => {
      let sub = null;
      PushManager.prototype.getSubscription = async () => sub;
      PushManager.prototype.subscribe = async (o) => (sub = { endpoint: "https://fcm.googleapis.com/fcm/send/phone-check", options: { applicationServerKey: o.applicationServerKey }, unsubscribe: async () => ((sub = null), true) });
    });
    await page.reload();
    const tell = page.getByRole("switch", { name: /^Tell me on this/ });
    await tell.click();
    await until("the switch is on", async () => (await tell.getAttribute("aria-checked")) === "true");
    await page.getByRole("switch", { name: "Quiet hours" }).click();
    await page.getByLabel("Quiet from").waitFor();
    await look("settings");
    await page.getByRole("switch", { name: "Quiet hours" }).click();
    await page.getByRole("button", { name: "Try it" }).click();
    await until("the push service is asked", () => pushed.includes("https://fcm.googleapis.com/fcm/send/phone-check"));

    // hidden, the page hangs up, so a message tells the phone at once
    await page.evaluate(() => dispatchEvent(new Event("pagehide")));
    await until("she counts as away", async () => !(await bob.call("/api/chat")).online.includes(ada.id));
    pushed.length = 0;
    const call = await bob.say(dm.id, "Can you come to the kiln?");
    await until("told", () => pushed.length === 1);
    const cdp = await context.newCDPSession(page);
    const seen = new Promise((done) => cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => registrations[0] && done(registrations[0].registrationId)));
    await cdp.send("ServiceWorker.enable");
    await cdp.send("ServiceWorker.deliverPushMessage", { origin: base, registrationId: await seen, data: "" });
    const notes = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, url: n.data.url })));
    await until("a notification", async () => (await notes()).length > 0);
    // both of Bob's are still unread; the newer one is this
    const got = (await notes()).find((n) => n.tag === `chatform:${call.id}`);
    assert.deepEqual(got, { title: "Bob Stone wrote to you", body: "Can you come to the kiln?", tag: `chatform:${call.id}`, url: `${base}/m/c/${dm.id}/${call.seq}` });
    // its press reaches the open page as this message
    await page.evaluate((url) => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { t: "foundation:open", url } })), got.url);
    await page.locator(`[data-seq="${call.seq}"].is-found`).waitFor();
    await page.goBack();
    await home.waitFor();
    await page.goto(`${base}/m/settings`);
  }

  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn.waitFor();
  assert.equal(await page.evaluate(() => Object.keys(localStorage).length), 0, "nothing of hers is left on it");
  assert.deepEqual((await ada.call("/api/chat/reach")).devices, [], "and the phone is off her list");

  // ---------- on a computer ----------
  if (kind === "chromium") {
    const desk = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    const wide = await desk.newPage();
    await wide.goto(`${base}/m/c/${room.id}/${first.seq}`);
    await wide.getByRole("link", { name: "Sign in with Google" }).click();
    const open = wide.getByRole("link", { name: "Open in Foundation" });
    await open.waitFor();
    assert.equal(await open.getAttribute("href"), `foundation://chat/${room.id}/${first.seq}`);
    if (process.env.PHONE_EVIDENCE) await wide.screenshot({ path: `${process.env.PHONE_EVIDENCE}/computer.png` });
  }
  assert.deepEqual(errors, []);
  console.log(`The phone page passed in ${kind} at 375x812 and 320x568, day and night.`);
} finally {
  await browser.close();
  standin.close();
}
