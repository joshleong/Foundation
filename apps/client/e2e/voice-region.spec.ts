import { test, expect } from "@playwright/test";
import { person, waitLive } from "./helpers";

const shots = "../../docs/evidence/2026-12-18_voice-motion";
for (const colorScheme of ["light", "dark"] as const) {
  const theme = colorScheme === "light" ? "day" : "night";
  test("isolate one area, ask a council seat and apply one reviewed pointer step by " + theme, async ({ browser }) => {
    const { page, context } = await person(browser, "Ada", "admin@normal.dev", "company", { colorScheme, deviceScaleFactor: 2 });
    try {
      await page.goto("/?rafshim#/design/agents");
      const specimen = page.locator("[data-region-demo]").nth(theme === "day" ? 0 : 1);
      await specimen.scrollIntoViewIfNeeded();
      for (const w of [260,400,560]) {
        await specimen.evaluate((el, n) => { el.parentElement!.style.width = n+"px"; }, w);
        expect(await specimen.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await specimen.screenshot({ path: shots + "/box-" + w + "-" + theme + ".png" });
      }
      const board = (await (await context.request.post("/api/boards", { data: { name: "Stock check" } })).json()).id;
      const posted = await context.request.post("/api/boards/"+board+"/agents", { data: {
        place:"*", agent:"claude-api", alias:"Wren", request_id:"place-"+theme,
      } });
      expect(posted.ok(), await posted.text()).toBe(true);
      const { seat } = await posted.json();
      await page.goto("/?rafshim&board="+board);
      await waitLive(page);
      const [image, crop, changed] = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 640; canvas.height = 300;
        const g = canvas.getContext("2d")!;
        g.fillStyle = "white"; g.fillRect(0,0,640,300);
        g.fillStyle = "whitesmoke"; g.fillRect(20,120,600,96);
        g.fillStyle = "black"; g.font = "bold 28px sans-serif"; g.fillText("Current stock",40,62);
        g.font = "24px sans-serif"; g.fillText("Aluminium",48,175); g.fillText("16 kg",478,175);
        g.fillText("Steel",48,266); g.fillText("21 kg",478,266);
        const part = document.createElement("canvas");
        part.width=600; part.height=96; part.getContext("2d")!.drawImage(canvas,-20,-120);
        const still = part.toDataURL("image/jpeg");
        const g2 = part.getContext("2d")!;
        g2.fillStyle = "black"; g2.font = "bold 24px sans-serif"; g2.fillText("Selected",280,55);
        return [canvas.toDataURL("image/jpeg"), still, part.toDataURL("image/jpeg")];
      });
      const steps: string[] = [];
      const box = page.locator("[data-voice-desk]");
      const press = (name: string) => box.getByRole("button", { name, exact:true }).click();
      const words = box.getByLabel("Voice request");
      const path = "**/api/boards/*/voice";
      const access = { desktop:true, screen:true, openai:true, jev:true, claude:true, openaiOverride:false };
      await page.route(path, r => r.fulfill({json:access}));
      await page.route(path+"/*", r => {
        const op = r.request().url().split("/").pop()!;
        const body = r.request().postDataJSON();
        expect(body.request_id).toBeTruthy();
        expect(body.image).toBeUndefined();
        steps.push(op);
        if (op==="windows") return r.fulfill({json:{windows:[{id:"3-7",title:"Inventory"}]}});
        if (op==="capture") return r.fulfill({json:{frameId:"wide",image,width:640,height:300,title:"Inventory"}});
        if (op==="region" || op==="pick") {
          if(op==="region") {
            expect(body.frameId).toBe("wide");
            expect(Math.abs(body.region.x - 20)).toBeLessThan(4);
            expect(Math.abs(body.region.width - 600)).toBeLessThan(4);
            expect(Math.abs(body.region.y - 120)).toBeLessThan(4);
          }
          return r.fulfill({json:{frameId:"box",image:crop,width:600,height:96,title:"Inventory"}});
        }
        if (op==="key") {
          expect(body.provider).toBe("openai");
          expect(body.key).toBe("mock-key-just-for-decisions");
          return r.fulfill({json:{...access,openaiOverride:true}});
        }
        if (op==="inspect") {
          expect(body).toMatchObject({provider:"claude",seat:seat.id,frameId:"box",confirm:true,text:"How much stock?"});
          return r.fulfill({json:{answer:"Aluminium weighs 16 kg."}});
        }
        if (op==="preview") {
          expect(body).toMatchObject({provider:"claude",frameId:"box",text:"Click Aluminium"});
          return r.fulfill({json:{choice:{kind:"click",x:0.17,y:0.5},approval:"once"}});
        }
        if (op==="refresh") {
          expect(body).toEqual({request_id:expect.any(String),refreshId:"after-click"});
          return r.fulfill({json:{frameId:"updated",image:changed,width:600,height:96,title:"Inventory"}});
        }
        expect(op).toBe("apply");
        expect(body).toEqual({request_id:expect.any(String),approval:"once",confirm:true});
        return r.fulfill({json:{ok:true,refreshId:"after-click"}});
      });
      await page.locator("[data-council-open]").click();
      const council = page.locator(".council-place.is-board");
      await council.locator("[data-council-all]").click();
      await council.locator(".council-say-text").fill("How much stock?");
      await council.locator("[data-council-sight]").click();
      await expect(words).toHaveValue("How much stock?");
      await expect(box.locator(".voice-pick")).toBeVisible();
      await box.screenshot({path:shots+"/draft-"+theme+".png"});
      await box.getByRole("combobox", {name:"Target"}).selectOption("window");
      await box.getByLabel("Capture a window").selectOption("3-7");
      await press("Draw a box");
      const frame = box.locator(".voice-crop");
      await frame.locator("img").evaluate((img: HTMLImageElement) => img.decode());
      await expect(frame).toBeFocused();
      await frame.hover();
      const bounds = (await frame.boundingBox())!;
      const position = (x:number, y:number) => [bounds.x+x*bounds.width/640, bounds.y+y*bounds.height/300] as const;
      await page.mouse.move(...position(620,216)); await page.mouse.down();
      await page.mouse.move(...position(20,120), {steps:8}); await page.mouse.up();
      await expect(box.locator(".voice-box")).toBeVisible();
      expect((await frame.boundingBox())!.y).toBeCloseTo(bounds.y, 0);
      const grip = box.locator('[data-corner="se"]');
      // Move the corner and the whole box independently, then restore the original crop.
      const firstBox = (await box.locator(".voice-box").boundingBox())!;
      await grip.hover(); await page.mouse.down();
      await page.mouse.move(...position(532,195), { steps:4 }); await page.mouse.up();
      expect((await box.locator(".voice-box").boundingBox())!.width).toBeLessThan(firstBox.width);
      await box.locator(".voice-box").hover(); await page.mouse.down();
      await page.mouse.move(...position(298,174), {steps:3}); await page.mouse.up();
      expect((await box.locator(".voice-box").boundingBox())!.x).toBeGreaterThan(firstBox.x);
      await page.mouse.move(...position(620,216)); await page.mouse.down();
      await page.mouse.move(...position(20,120), {steps:8}); await page.mouse.up();
      await frame.press("ArrowRight");
      await frame.press("ArrowLeft");
      await box.screenshot({path:shots+"/choose-"+theme+".png"});
      await press("Use area");
      await expect(box).toContainText("Selected area");
      await expect(box.getByRole("button", { name:"Capture again" })).toHaveCount(0);
      await expect(box.getByRole("button", { name:"Redraw area" })).toBeVisible();
      await box.getByRole("combobox", {name:"Decision model"}).selectOption("claude");
      await press("Ask about picture");
      await expect(box.getByRole("combobox", {name:"Council reader"})).toBeVisible();
      await expect(box.getByRole("combobox", {name:"Decision model"})).toHaveCount(0);
      await words.press("Enter");
      await expect(box.getByRole("button", { name:"Preview",exact:true })).toHaveCount(0);
      expect(steps).toEqual(["windows","capture","region"]);
      await words.fill("How much stock?");
      await box.screenshot({path:shots+"/ask-"+theme+".png"});
      await press("Send question");
      await expect(box).toContainText("Aluminium weighs 16 kg.");
      expect(steps).toEqual(["windows","capture","region","inspect"]);
      await box.screenshot({path:shots+"/private-"+theme+".png"});
      await press("Draft a grid request");
      await expect(words).toHaveValue(/16 kg/);
      await expect(words).toBeFocused();
      await expect(box.locator("img")).toHaveCount(0);
      await press("Draw on desktop");
      await expect(box).toContainText("Selected area");
      const model = box.getByRole("combobox", {name:"Decision model"});
      await model.selectOption("claude");
      await words.fill("Click Aluminium");
      await press("Preview");
      await expect(box).toContainText("17% across");
      await box.screenshot({path:shots+"/approve-"+theme+".png"});
      await press("Apply once");
      await expect(box).toContainText("Step sent");
      await expect(box.locator(".voice-result")).toBeFocused();
      await expect(box.getByRole("button", { name:"Redraw area" })).toBeVisible();
      await expect(box.locator("img")).toHaveCount(0);
      await expect(box.getByRole("button", { name:"Apply once" })).toHaveCount(0);
      await box.screenshot({path:shots+"/sent-"+theme+".png",animations:"disabled"});
      expect(steps.at(-1)).toBe("apply");
      await press("Check area");
      await expect(box.locator("img")).toHaveAttribute("src", changed);
      await expect(words).toHaveValue("");
      await expect(box.getByRole("button", { name:"Check area" })).toHaveCount(0);
      await expect(box.getByRole("button", { name:"Apply once" })).toHaveCount(0);
      await expect(box.getByRole("button", { name:"Capture again" })).toHaveCount(0);
      await box.screenshot({path:shots+"/checked-"+theme+".png"});
      await press("Remove");
      await model.selectOption("openai");
      await press("Use a separate key");
      await box.getByLabel("OpenAI Decisions API key").fill("mock-key-just-for-decisions");
      await press("Save key");
      await expect(box).toContainText("Dedicated key");
      // The browser chooser yields a still only. Crop on-device and release the stream immediately.
      await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 640; canvas.height = 320;
        const g = canvas.getContext("2d")!;
        g.fillStyle = "white"; g.fillRect(0,0,640,320);
        const stream = canvas.captureStream(12);
        Object.assign(window, { testStill: stream });
        Object.assign(navigator.mediaDevices, {getDisplayMedia: async () => {
          requestAnimationFrame(() => g.fillRect(0,0,640,320)); return stream;
        }});
      });
      await box.getByRole("combobox", { name: "Target" }).selectOption("grid");
      await model.selectOption("local");
      await press("Add screen image");
      await expect(box).toContainText("Screen image · Read only");
      expect(await page.evaluate(() => (window as unknown as {testStill:MediaStream}).testStill.active)).toBe(false);
      await press("Draw a box");
      await frame.press("Shift+ArrowLeft");
      await frame.press("Shift+ArrowUp");
      await press("Use area");
      await expect(box).toContainText("Selected area · Screen image");
      expect(await box.locator("img").evaluate(async (el:HTMLImageElement)=> { await el.decode(); return [el.naturalWidth, el.naturalHeight]; })).toEqual([632,312]);
      await expect(box.getByRole("button", { name:"Apply once" })).toHaveCount(0);
      expect(steps).toEqual(["windows","capture","region","inspect","pick","preview","apply","refresh","key"]);
      expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain("mock-key-just-for-decisions");
    } finally { await context.close(); }
  });
}
