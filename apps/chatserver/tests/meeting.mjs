// Run against disposable loopback servers. Neither a live sign-in nor a real device is used.
import { chromium, request } from "playwright";
import { strict as assert } from "node:assert";
const client = "http://localhost:1437";
const chat = "http://localhost:26555";
const browser = await chromium.launch({ args:["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--autoplay-policy=no-user-gesture-required"] });
const owner = {name:"Ada Test",email:"ada@normal.dev"};
const visitor = {name:"Kai Test",email:"kai@normal.dev"};
async function post(c, url, data) {
  const res = await c.post(url,{data,headers:{origin:new URL(url).origin}});
  assert.ok(res.ok(), url + " " + res.status());
  return res.json();
}
const save = async (page, name) => {
  if (process.env.MEETING_EVIDENCE) await page.screenshot({path:process.env.MEETING_EVIDENCE+"/"+name+".jpg", quality:85});
};
try {
  const host = await browser.newContext({viewport:{width:1440,height:900},permissions:["clipboard-read","clipboard-write"]});
  const guest = await browser.newContext({permissions:["camera","microphone"]});
  const remote = await request.newContext();
  const {session,user} = await post(remote,chat+"/auth/dev",{...owner,bearer:true});
  await remote.dispose();
  await host.addInitScript(({chat,session})=>{
    localStorage.setItem("chatform-server",chat);
    localStorage.setItem("chatform-bearer:"+chat,session);
  },{chat,session});
  await post(host.request,client+"/auth/dev",owner);
  const {id} = await post(host.request,client+"/api/boards",{name:"Link studio"});
  const base = client+"/api/boards/"+id;
  const {result} = await post(host.request,base+"/tools/schedule_meeting",{
    name:"Airform review",starts_at:"2090-01-15T09:00:00-10:00",request_id:"link-review",
  });
  const page = await host.newPage();
  const other = await guest.newPage();
  for (const p of [page, other]) p.on("pageerror",e=>console.error(e.message.slice(0,120)));
  await page.goto(client+"/?fakecam&rafshim&"+new URL(result.link).search.slice(1));
  const portal = page.locator('[data-obj-id="'+result.id+'"]');
  const copy = portal.getByRole("button",{name:"Copy link"});
  await portal.getByRole("button",{name:"Meeting actions"}).click();
  await copy.click();
  await page.keyboard.press("Escape");
  const path = base+"/meetings/"+result.id;
  await page.waitForFunction(async path=>(await (await fetch(path)).json()).link.includes("/meet/"),path,{timeout:7000});
  const {link} = await (await host.request.get(path)).json();
  assert.ok(link.startsWith(chat+"/meet/"+user.id+"/"));
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText())===link,true);
  assert.ok(!link.includes(id) && !link.includes(result.id));
  const bad = await host.request.post(path+"/link",{headers:{origin:client},data:{host:user.id,origin:"https://example.test",request_id:crypto.randomUUID()}});
  assert.equal(bad.status(),400);
  await other.goto(link);
  await other.locator("#signin").waitFor();
  await post(guest.request,chat+"/auth/dev",visitor);
  await other.reload();
  await other.locator("#join").waitFor();
  await save(other,"guest-lobby");
  await portal.getByRole("button",{name:"Start the huddle"}).click();
  await page.waitForFunction(()=>window.__huddle?.()?.status==="live");
  await other.locator("#join").click();
  const door = page.getByRole("complementary",{name:"Meeting guests"});
  await door.getByText(visitor.email).waitFor({timeout:18000});
  assert.equal(await other.locator("video").count(),0);
  await save(page,"admit");
  await door.getByRole("button",{name:"Decline"}).click();
  await other.getByText("The host didn’t admit you.").waitFor();
  await other.reload();
  await other.locator("#join").click();
  await door.getByRole("button",{name:"Admit"}).click();
  await other.locator("#live").waitFor({timeout:15000});
  await other.waitForFunction(()=>[...document.querySelectorAll("video")].some(v=>!v.muted && v.videoWidth>0 && v.currentTime>0),null,{timeout:17000});
  await page.waitForFunction(()=>window.__huddle().peers.some(p=>p.name.endsWith("(guest)") && p.state==="connected" && p.stream?.getAudioTracks()[0]?.readyState==="live"),null,{timeout:12000});
  await other.locator("#mute").click();
  await page.waitForFunction(()=>window.__huddle().peers.some(p=>p.muted));
  await other.locator("#compose input").fill("I can hear you.");
  await other.locator("#compose button").click();
  await page.waitForFunction(()=>window.__huddle().lines.some(l=>l.text==="I can hear you." && l.speaker.endsWith("(guest)")));
  await save(page,"guest-room");
  await save(other,"guest-connected");
  await portal.locator(".huddle-leave").click();
  await other.getByRole("button",{name:"Return to lobby"}).waitFor({timeout:12000});
  assert.equal(await other.locator("video").count(),0);
  console.log("Passed: authenticated ChatForm link, admission, decline, two-way WebRTC, mute, transcript and disconnect.");
} finally { await browser.close(); }
