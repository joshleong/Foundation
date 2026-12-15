// Run with the same disposable local server as section.mjs. No real account or device is used.
import {chromium} from "playwright";
import assert from "node:assert/strict";
const url = "http://localhost:" + Number(process.env.CHATFORM_PORT || 26555);
const location = url + "/grid/company/meetings";
const evidence = process.env.MEETING_EVIDENCE;
const browser = await chromium.launch({args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
const errors = [];
const snapshot = async (page,id) => { if (evidence) await page.screenshot({path:evidence+"/"+id+".jpg",quality:88}); };
async function settings(page) {
  await page.getByRole("button",{name:"Device settings",exact:true}).click();
  await page.getByRole("dialog",{name:"Device settings"}).waitFor();
  assert.equal(await page.locator("#actions").isVisible(),false);
  assert.ok(await page.locator("#devicePanel").evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return rect.left>=0 && rect.right<=innerWidth && el.scrollWidth<=el.clientWidth;
  }),"The device panel must fit its meeting");
}
async function changeInput(page, id, video) {
  await page.waitForFunction(id=>document.getElementById(id+"Input").options.length>1,id);
  const key=id==="mic"?"audio":"video";
  const previous=await page.locator(video).evaluate((v,kind)=>v.srcObject.getTracks().find(t=>t.kind===kind).id,key);
  await page.locator("#"+id+"Input").selectOption({index:1});
  await page.waitForFunction(({key,video,previous})=>{
    const tracks=document.querySelector(video).srcObject?.getTracks().filter(t=>t.kind===key);
    return tracks?.length===1 && tracks[0].id!==previous && tracks[0].readyState==="live";
  },{key,video,previous});
}
try {
  const pages=[];
  for (const [index,name] of ["Ada","Eli","Kai"].entries()) {
    const context=await browser.newContext({
      viewport:index===2 ? {width:390,height:840} : {width:1280,height:840},
      colorScheme:index===1?"dark":"light", permissions:["clipboard-read","clipboard-write"],
    });
    const page=await context.newPage();
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error" && !m.text().includes("401"))console.log(m.text().slice(0,140))});
    page.setDefaultTimeout(12000);
    await page.goto(location);
    await page.locator("#signin").waitFor();
    assert.equal(await page.locator("#signin").getAttribute("href"), "/auth/google/start?section=meetings");
    if(!index) await snapshot(page,"team-signin");
    const login=await context.request.post(url+"/auth/dev",{data:{email:name.toLowerCase()+"@normal.dev",name:name+" Test"},headers:{origin:url}});
    assert.equal(login.status(),200);
    await page.reload();
    await page.locator("#join").waitFor();
    await settings(page);
    assert.equal(await page.locator("#micState").textContent(),"Off");
    assert.equal(await page.locator("#cameraState").textContent(),"Off");
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(()=>document.activeElement.id),"deviceSettings");
    assert.equal(await page.locator("video").evaluateAll(els=>els.some(v=>!!v.srcObject)),false);
    if(index!==2){
      await page.locator("#mic").click();
      await page.locator("#camera").click();
      await page.waitForFunction(()=>{
        const v=document.querySelector("#cameraPreview");
        return v.muted && v.videoWidth>0 && v.currentTime>0;
      });
      const before=await context.request.get(url+"/api/sections/50c55b41-fe24-4c38-a771-98170018857d");
      const {me,peers}=await before.json();
      assert.ok(!peers.some(p=>p.id===me.id),"private preview should not publish presence");
      await snapshot(page,"camera-preview-"+index);
      await settings(page);
      assert.equal(await page.locator("#cameraState").textContent(),"Preview");
      assert.equal(await page.locator("#micState").textContent(),"On when you join");
      if (!index) await changeInput(page,"camera","#cameraPreview");
      assert.equal(await page.locator("#cameraPreview").evaluate(v=>v.srcObject.getAudioTracks().length),0);
      await snapshot(page,"team-devices-"+index);
      await page.locator("#closeDevices").click();
    }
    await page.locator("#join").click();
    await page.locator("#controls").waitFor();
    await page.locator("#stage figure.self").waitFor();
    pages.push(page);
  }
  const [host,guest,late]=pages;
  await late.locator("#mic").click();
  await late.locator("#camera").click();
  const connected=()=>Promise.all(pages.map(page=>page.waitForFunction(()=>{
    const tracks=[...document.querySelectorAll("#stage figure:not(.self) video")];
    return tracks.length===2 && tracks.every(v=>v.srcObject && v.videoWidth>0 && v.currentTime>0 &&
      v.srcObject.getAudioTracks().some(t=>t.readyState==="live" && !t.muted));
  },null,{timeout:30000})));
  try { await connected(); } catch (error) {
    for (const p of pages) console.log(await p.evaluate(()=>[document.querySelector("#status").textContent,[...document.querySelectorAll("#stage video")].map(v=>[v.videoWidth,v.currentTime,v.srcObject?.getTracks().map(t=>t.kind+":"+t.muted)])]));
    throw error;
  }
  console.log("Three real WebRTC sessions connected, including a late microphone and camera.");
  await settings(late);
  await snapshot(late,"team-devices-mobile");
  await late.locator("#closeDevices").click();
  await settings(host);
  await changeInput(host,"mic","#stage figure.self video");
  // A second camera might be busy. Keep the first one transmitting and
  // restore its selected device, even when it was not the system default.
  const first=await host.locator("#cameraInput").inputValue();
  assert.ok(first);
  const track=await host.locator("#stage figure.self video").evaluate(v=>v.srcObject.getVideoTracks()[0].id);
  await host.evaluate(()=>{
    const media=navigator.mediaDevices;
    const capture=media.getUserMedia.bind(media);
    media.getUserMedia=options=>{
      media.getUserMedia=capture;
      return Promise.reject(new DOMException("Busy","NotReadableError"));
    };
  });
  await host.locator("#cameraInput").selectOption("");
  await host.locator("#cameraError").filter({hasText:"unchanged"}).waitFor();
  assert.equal(await host.locator("#cameraInput").inputValue(),first);
  assert.equal(await host.locator("#stage figure.self video").evaluate(v=>v.srcObject.getVideoTracks()[0].id),track);
  await host.locator("#cameraInput").selectOption("");
  await host.waitForFunction(()=>!document.querySelector("#cameraError").textContent);
  await host.locator("#more").click();
  assert.equal(await host.locator("#devicePanel").isVisible(),false);
  assert.equal(await host.locator("#actions select").count(),0);
  await host.keyboard.press("Escape");
  await connected();
  console.log("Device settings, silent pre-join preview, live switching and failed switch recovery passed.");
  await host.locator("#text").fill("Let’s try moving a camera beside the notes.");
  await host.locator("#text").press("Enter");
  await guest.locator("#lines li").last().filter({hasText:"moving a camera"}).waitFor();
  const handle=host.locator("[data-move]");
  const box=await handle.boundingBox();
  await host.mouse.move(box.x+7,box.y+7);
  await host.mouse.down();
  await host.mouse.move(1090,308,{steps:18});
  await host.mouse.up();
  await host.locator("#portal").waitFor();
  await guest.locator(".portal:not(#portal)").filter({hasText:"Ada Test"}).waitFor();
  await snapshot(guest,"team-portals");
  await snapshot(late,"team-mobile");
  await host.locator("#more").click();
  await snapshot(host,"team-controls");
  await host.locator("#follow").click();
  await host.locator("#more").click();
  await host.locator("#follow").click();
  await host.mouse.move(630,275);
  await host.locator("#portal").waitFor();
  await host.locator("#mic").click();
  await guest.locator("#stage figcaption").filter({hasText:/Ada Test.*Muted/}).waitFor();
  for(const p of pages)await p.locator("#leave").click();
  await host.reload();
  await host.locator("#lines li").last().filter({hasText:"moving a camera"}).waitFor();
  assert.deepEqual(errors,[]);
  console.log("Shared notes, portal placement, follow, mute, leave and history passed.");
} finally { await browser.close(); }
