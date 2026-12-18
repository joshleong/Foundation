import { expect, test, type Page } from "@playwright/test";
import { CLIENT, person, waitLive } from "./helpers";

async function create(page: Page, brief: object, link = false) {
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: /Search commands/ }).fill("Set up a meeting");
  await page.getByRole("option", { name: /Set up a meeting Start with/ }).click();
  await page.getByText("Import an invitation or checklist").click();
  await page.getByRole("textbox", { name: "Meeting brief" }).fill(JSON.stringify(brief));
  const saved = page.waitForResponse(r => r.url().endsWith("tools/schedule_meeting"));
  await page.getByRole("button", { name: link ? "Link meeting" : "Add meeting" }).click();
  const { result } = await (await saved).json();
  await expect(page.locator("dialog.meeting-setup")).toBeHidden();
  return page.locator('[data-obj-id="' + result.id + '"]');
}

test("link the Calendar invitation, then hear both voices from the timeline without opening a device", async ({ browser }) => {
  test.setTimeout(130_000);
  const { context, page } = await person(browser, "Studio", "studio@normal.dev");
  try {
    const id = (await (await context.request.post(CLIENT + "/api/boards", {
      headers: { origin: CLIENT }, data: { name: "Meeting reviews" },
    })).json()).id;
    const attempts: string[] = [];
    page.on("request", r => {
      if (r.url().endsWith("/send") || r.url().includes("googleapis.com/calendar")) attempts.push(r.url());
    });
    await page.addInitScript(() => {
      const plays = new Set<string>();
      Object.assign(window, { plays, captureCount: 0 });
      navigator.mediaDevices.getUserMedia = async () => {
        (window as unknown as {captureCount:number}).captureCount++;
        throw new Error("An agent review cannot capture a device.");
      };
      document.addEventListener("timeupdate", e => {
        const audio = e.target;
        if (audio instanceof HTMLAudioElement && audio.dataset.rpVoice && audio.currentTime > 0.1 && !audio.paused)
          plays.add(audio.dataset.rpVoice);
      }, true);
    });
    await page.goto(CLIENT + "/?rafshim&board=" + id + "#/board");
    await waitLive(page);
    const event = {
      title:"Design review", start:"2026-12-14T16:45:00-10:00", end:"2026-12-14T17:00:00-10:00",
      location:"https://foundation-chatserver.vercel.app/grid/company/meetings",
      url:"https://www.google.com/calendar/event?eid=ZXhhbXBsZQ", organizer:"studio@normal.dev", notified:true,
      guests:[{email:"designer@normal.dev", response:"needsAction"}],
    };
    const linked = await create(page, { event }, true);
    await expect(linked.getByText("Awaiting reply")).toBeVisible();
    await expect(linked.getByRole("button", { name:"Start the huddle" })).toHaveCount(0);
    await expect(linked.getByRole("textbox", { name:"Shared meeting link" })).toHaveValue(event.location);
    expect(attempts).toEqual([]);
    const room = await create(page, { section:"Parts", title:"Parts review", source:"Assembly", checks:["Ask for the drawing."] });
    await room.getByRole("button",{ name:"Meeting actions" }).click();
    await room.getByRole("button",{ name:"Agent review" }).click();
    await room.getByRole("textbox",{ name:"Review script" }).fill("Sage: Where is the drawing?\nPiper: I will check the assembly.");
    await room.getByRole("button",{ name:"Preview review" }).click();
    const start = room.getByRole("button",{ name:"Start recorded review" });
    await expect(start).toBeVisible();
    const available = await (await context.request.get(CLIENT + "/api/meeting-voice")).json();
    if (!available.kokoro) return;
    const session = page.waitForResponse(r => r.url().endsWith("/review") && r.request().method() === "POST");
    await start.click();
    const { sessionId } = await (await session).json();
    await room.getByRole("button",{ name:"Play review" }).click({ timeout:65000 });
    await expect(page.locator("[data-tl-band] [data-tl-meeting-player]")).toBeVisible();
    await expect(page.locator("dialog.meeting-replay")).toHaveCount(0);
    await page.waitForFunction(() => (window as unknown as {plays:Set<string>}).plays.size === 2, undefined, { timeout:30000 });
    expect(await page.evaluate(() => (window as unknown as {captureCount:number}).captureCount)).toBe(0);
    const archive = await (await context.request.get(CLIENT + "/api/huddles/sessions/" + sessionId)).json();
    expect(archive.session.people).toEqual([]);
    expect(archive.session.lines.filter((l: {audio?:boolean}) => l.audio).map((l: {speaker:string}) => l.speaker)).toEqual(["Sage","Piper"]);
  } finally { await context.close(); }
});

test("the shared room stays in one frame while it docks, pans and floats", async ({ browser }) => {
  const user = { id: "ada", name: "Ada Test", email: "ada@normal.dev" };
  const { context, page } = await person(browser, user.name, user.email);
  const origin = "https://foundation-chatserver.vercel.app";
  try {
    await context.addInitScript(server => {
      if (window === top) {
        localStorage.setItem("chatform-server", server);
        localStorage.setItem("chatform-bearer:" + server, "stand-in");
      }
    }, origin);
    let loads = 0;
    await context.route(origin + "/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/grid/company/meetings") {
        loads++;
        return route.fulfill({ contentType: "text/html", body: "<p>Room</p>" });
      }
      const json = path === "/api/me" ? { user } : path === "/api/chat" ? { channels: [], people: [], agents: [], online: [] }
        : path.startsWith("/api/sections/") ? { me: user, peers: [], lines: [] } : {};
      return route.fulfill({ json, headers: { "Access-Control-Allow-Origin": CLIENT, "Access-Control-Allow-Headers": "authorization, content-type" } });
    });
    await context.routeWebSocket("wss://foundation-chatserver.vercel.app/**", () => {});
    const { id } = await (await context.request.post(CLIENT + "/api/boards", { data: { name: "Dock test" } })).json();
    await page.goto("/?board=" + id);
    await waitLive(page);
    const card = await create(page, { event: {
      title: "Prototype review", start: "2027-01-15T09:00:00-10:00", end: "2027-01-15T09:30:00-10:00",
      location: origin + "/grid/company/meetings", url: "https://www.google.com/calendar/event?eid=ZXhhbXBsZQ",
      organizer: user.email, guests: [], notified: true,
    } }, true);
    await card.getByRole("button", { name: "Open room" }).click();
    const room = page.getByRole("dialog", { name: "Form Industries meetings" });
    await expect(page.frameLocator(".team-room iframe").getByText("Room")).toBeVisible();
    await room.getByRole("button", { name: "Show on Grid" }).click();
    const aligned = () => room.evaluate(el => {
      const card = document.querySelector("[data-team-anchor]")!.closest(".meeting-stack")!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return Math.max(Math.abs(box.x - card.x), Math.abs(box.y - card.y), Math.abs(box.width - card.width), Math.abs(box.height - card.height));
    });
    await expect.poll(aligned).toBeLessThan(1);
    const start = (await room.boundingBox())!;
    await page.mouse.move(120, 380);
    await page.mouse.wheel(-30, 0);
    await expect.poll(async () => (await room.boundingBox())!.x - start.x).toBeCloseTo(30, 0);
    await expect.poll(aligned).toBeLessThan(1);
    await page.mouse.wheel(2200, 0);
    await expect(room).toHaveClass(/floating/);
    await page.mouse.wheel(-2200, 0);
    await expect.poll(aligned).toBeLessThan(1);
    expect(loads).toBe(1);
    await room.getByRole("button", { name: "Close" }).click();
    await expect(room).toHaveCount(0);
  } finally { await context.close(); }
});

/** Optional two-server check with the Rust service and a disposable Postgres.
 * Keep the compiled app intact. All ChatForm traffic goes to loopback. */
test("a browser seat and notes appear on the Grid, then join there and keep the call while moving", async ({ playwright }) => {
  test.skip(!process.env.CHATFORM_TEST_PORT, "Needs the local Rust service");
  const local = "http://localhost:" + Number(process.env.CHATFORM_TEST_PORT);
  const origin = "https://foundation-chatserver.vercel.app";
  const browser = await playwright.chromium.launch({args:["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
  try {
    const user = {name:"Ari Test",email:"ari@normal.dev"};
    const web = await browser.newContext({extraHTTPHeaders:{origin:local}});
    const who = await web.request.post(local+"/auth/dev",{data:user,headers:{origin:local}});
    expect(who.ok()).toBeTruthy();
    const live = await web.newPage();
    await live.goto(local+"/grid/company/meetings");
    await expect(live.locator("#join")).toBeVisible({timeout:6000}).catch(async error=>{
      console.log("Shared room",await live.locator("#status").innerText());throw error;
    });
    await live.locator("#join").click();
    await live.locator("#controls").waitFor();
    const {context,page} = await person(browser,user.name,user.email,"company",{colorScheme:"light",extraHTTPHeaders:{}});
    const token = (await (await context.request.post(local+"/auth/dev",{data:{...user,bearer:true},headers:{origin:local}})).json()).session;
    expect(token).toBeTruthy();
    await context.addInitScript(({origin,token})=>{
      if(window!==top)return;
      localStorage.setItem("chatform-server",origin);
      localStorage.setItem("chatform-bearer:"+origin,token);
    },{origin,token});
    await context.route(origin+"/**",async r=>{
      const {pathname,search}=new URL(r.request().url());
      const response=await r.fetch({url:local+pathname+search,maxRedirects:0});
      await r.fulfill({response,headers:{...response.headers(),"access-control-allow-origin":CLIENT}});
    });
    await context.routeWebSocket("wss://foundation-chatserver.vercel.app/**", socket=>{
      const uri=new URL(socket.url());
      const wire=new WebSocket(local.replace(/^http/,"ws")+uri.pathname+uri.search);
      socket.onMessage(data=>{ if(wire.readyState===1)wire.send(data); });
      wire.onmessage=e=>socket.send(String(e.data));
      wire.onerror=()=>void socket.close();
      wire.onclose=()=>void socket.close();
      socket.onClose(()=>wire.close());
    });
    await page.reload();
    await waitLive(page);
    const card=await create(page,{event:{
      title:"Review the next prototype", start:"2026-12-14T16:45:00-10:00",end:"2026-12-14T17:00:00-10:00",
      location:origin+"/grid/company/meetings",url:"https://www.google.com/calendar/event?eid=ZXhhbXBsZQ",
      organizer:user.email,guests:[{email:"kai@normal.dev",response:"needsAction"}],notified:true,
    },agenda:"Compare two finishes and agree on the next test."},true);
    const evidence=async (name:string)=>{if(process.env.MEETING_EVIDENCE)await page.screenshot({path:process.env.MEETING_EVIDENCE+"/"+name+".jpg",quality:90});};
    await expect(card.getByText(/connected in another window/)).toBeVisible({timeout:18000});
    await live.locator("#text").fill("Can you see the gauge?");
    await live.locator("#text").press("Enter");
    await expect(page.locator(".team-log").getByText("Can you see the gauge?").last()).toBeVisible();
    await evidence("room-on-grid");
    await card.getByRole("button",{name:"Open room"}).click();
    const frame=page.frameLocator("iframe[title='Form Industries video meeting']");
    await expect(frame.locator("#elsewhere")).toBeVisible();
    await expect(frame.locator("#join")).toBeDisabled();
    await live.locator("#leave").click();
    await expect(frame.locator("#join")).toBeEnabled({timeout:14000});
    await frame.locator("#camera").click();
    await expect.poll(()=>frame.locator("#cameraPreview").evaluate((v:HTMLVideoElement)=>v.videoWidth)).toBeGreaterThan(0);
    await evidence("room-welcome");
    await frame.locator("#join").click();
    await expect(frame.locator("#controls")).toBeVisible();
    await page.getByRole("button",{name:"Show on Grid"}).click();
    await frame.locator("#text").fill("Yes. Please attach the measurements.");
    await frame.locator("#text").press("Enter");
    await expect(live.locator("#lines li").last()).toContainText("Please attach the measurements",{timeout:11000});
    await expect(frame.locator("#stage figure.self video")).toBeVisible();
    await evidence("room-call");
    await page.getByRole("button",{name:"Leave and close"}).click();
    await expect(live.locator("#join")).toBeEnabled({timeout:15000});
    const other = await context.newPage();
    await other.goto(new URL("/",page.url()).href);
    await other.evaluate(key => localStorage.removeItem(key), "chatform-bearer:" + origin);
    await expect(card.getByText("Reload to refresh your sign-in")).toBeVisible();
    await card.getByRole("button",{name:"Open room"}).click();
    await expect(page.getByRole("button",{name:"Reload Foundation"})).toBeVisible();
    await expect(page.locator("iframe[title='Form Industries video meeting']")).toHaveCount(0);
  } finally {await browser.close();}
});
