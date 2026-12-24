import { expect, test } from "@playwright/test";
import { person } from "./helpers";

const shots = "../../docs/evidence/2026-12-18_voice-motion";
for (const colorScheme of ["light", "dark"] as const) {
  const theme = colorScheme === "light" ? "day" : "night";
  test("start a preview at the bottom mic and point without sending input by " + theme, async ({ browser }) => {
    const { page, context } = await person(browser, "Ada", "admin@normal.dev", "company", { colorScheme, deviceScaleFactor: 2 });
    const dialog = page.getByRole("dialog", { name: "Voice control" });
    const button = (name: string) => dialog.getByRole("button", { name, exact:true });
    const steps: string[] = [];
    try {
      await page.goto("/?rafshim#/design/agents");
      const demo = page.locator(".voice-specimens [data-voice-desk]").nth(theme === "day" ? 0 : 1);
      await expect(demo.locator(".voice-start")).toBeVisible();
      for (const w of [260,400,560]) {
        await demo.evaluate((el, n) => { el.parentElement!.style.width = n+"px"; }, w);
        expect(await demo.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await demo.screenshot({path:shots+"/example-"+w+"-"+theme+".png"});
      }
      await demo.getByRole("button", { name: "Draw on desktop" }).click();
      await expect(demo.locator(".voice-crop")).toBeVisible();
      await demo.getByRole("button", { name: "Cancel" }).click();
      await expect(demo.locator(".voice-start")).toBeVisible();
      await page.goto("/?rafshim&board=company");
      const image = await page.evaluate(() => {
        Object.assign(window, { recordings: 0, SpeechRecognition: class {
          onresult!: (event: unknown) => void;
          onend!: () => void;
          start() {
            (window as unknown as {recordings:number}).recordings++;
            this.onresult({results:[[{transcript:"Fit the grid"}]]});
          }
          abort() { this.onend(); }
          stop() { this.onend(); }
        }});
        const c = document.createElement("canvas");
        c.width = 600; c.height = 180;
        const g = c.getContext("2d")!;
        g.fillStyle = "whitesmoke"; g.fillRect(0,0,600,180);
        g.fillStyle = "white"; g.fillRect(22,47,556,86);
        g.strokeStyle = "silver"; g.strokeRect(22,47,556,86);
        g.fillStyle = "dimgray"; g.font = "25px sans-serif"; g.fillText("Search inventory",85,99);
        g.beginPath(); g.arc(53,84,11,0,2*Math.PI); g.lineWidth = 3; g.strokeStyle = "dimgray"; g.stroke();
        g.moveTo(61,93); g.lineTo(70,103); g.stroke();
        return c.toDataURL("image/jpeg");
      });
      const path = "**/api/boards/*/voice";
      await page.route(path, r => r.fulfill({ json:{ desktop:true, screen:true, openai:false, jev:false, claude:true, openaiOverride:false } }));
      await page.route("**/api/agent", r => { steps.push("agent"); return r.abort(); });
      await page.route(path+"/*", r => {
        const op = r.request().url().split("/").pop()!;
        steps.push(op);
        if (op === "pick") return steps.length === 1
          ? r.fulfill({json:{frameId:"crop",width:600,height:180,title:"Parts",image}})
          : r.fulfill({status:409,json:{error:"Selection cancelled."}});
        if (op === "preview" && r.request().postDataJSON().provider === "claude") {
          return r.fulfill({json:{choice:{kind:"fit"}}});
        }
        if (op === "preview") {
          expect(r.request().postDataJSON()).toMatchObject({frameId:"crop",provider:"local",text:"Click 75 50"});
          return r.fulfill({json:{choice:{kind:"click",x:.75,y:.5},approval:"review"}});
        }
        return r.abort();
      });

      const launch = page.getByRole("button", {name:"Open voice control"});
      await expect(launch).toBeVisible();
      await expect(page.locator("[data-hud-more]")).toHaveAccessibleName(/Voice control/);
      await page.locator("[data-hud-right]").screenshot({path:shots+"/launcher-"+theme+".png"});
      await launch.press("Space");
      await expect(button("Draw on desktop")).toBeVisible();
      await expect(dialog).toBeVisible();
      await expect(dialog.getByLabel("Voice request")).toBeFocused();
      expect(await page.evaluate(() => (window as unknown as {recordings:number}).recordings)).toBe(0);
      await dialog.screenshot({path:shots+"/start-"+theme+".png",animations:"disabled"});
      const art = dialog.locator(".voice-selection");
      const matrix = () => art.evaluate(el => getComputedStyle(el).transform);
      const resting = await matrix();
      await button("Draw on desktop").hover();
      await expect.poll(matrix).toBe("none");
      await page.emulateMedia({reducedMotion:"reduce"});
      await expect.poll(matrix).toBe(resting);
      await page.mouse.move(0,0);
      await page.emulateMedia({reducedMotion:"no-preference"});
      await button("Fit the grid").click();
      await expect(button("Show on grid")).toBeVisible();
      const words = dialog.getByLabel("Voice request");
      await words.fill("");
      await button("Ask about this grid").click();
      await expect(button("Ask the council")).toBeVisible();
      await dialog.screenshot({path:shots+"/council-"+theme+".png"});
      await words.fill("Keep my draft");
      await button("Speak").click();
      await expect(words).toHaveValue("Fit the grid");
      await expect(dialog.locator(".voice-wave path").first()).toHaveCSS("animation-name","voice-listen");
      const finish = button("Finish");
      await finish.hover();
      const activeFill = await finish.evaluate(el => getComputedStyle(el).backgroundColor);
      await page.mouse.move(0,0);
      await expect(finish).toHaveCSS("background-color",activeFill);
      await dialog.screenshot({path:shots+"/listening-"+theme+".png"});
      await page.emulateMedia({reducedMotion:"reduce"});
      await expect(dialog.locator(".voice-wave path").first()).toHaveCSS("animation-name","none");
      await page.emulateMedia({reducedMotion:"no-preference"});
      await button("Cancel").click();
      await expect(words).toHaveValue("Keep my draft");
      await expect(dialog.locator(".voice-wave path").first()).toHaveCSS("animation-name","none");
      await words.fill("");
      expect(steps).toEqual([]);
      await button("Draw on desktop").click();
      const point = button("Preview a click in this picture");
      await expect(point).toBeVisible();
      const bounds = (await point.boundingBox())!;
      await point.click({ position: { x:bounds.width*.75, y:bounds.height*.5 } });
      await expect(button("Apply once")).toBeVisible();
      await expect(dialog.locator(".voice-result")).toBeFocused();
      await dialog.screenshot({path:shots+"/point-"+theme+".png",animations:"disabled"});
      expect(steps).toEqual(["pick","preview"]);
      await button("Redraw area").click();
      await expect(dialog).toContainText("Selection cancelled");
      await expect(point).toBeVisible();
      await expect(button("Apply once")).toHaveCount(0);
      await expect(button("Capture again")).toHaveCount(0);
      await dialog.getByLabel("Decision model").selectOption("jev");
      await expect(dialog.getByLabel("TypeSafe API key")).toBeVisible();
      await button("Ask about picture").click();
      await expect(dialog.getByLabel("TypeSafe API key")).toHaveCount(0);
      await expect(button("Send question")).toBeDisabled();
      await expect(dialog).toContainText("Agents → Add");
      await words.press("Enter");
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(launch).toBeFocused();
      for (const width of [560, 400, 320, 280]) {
        await page.setViewportSize({ width, height: 800 });
        await expect(launch).toBeInViewport({ratio:1});
        await launch.click();
        await expect(button("Draw on desktop")).toBeVisible();
        expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        if (width === 280) {
          await dialog.screenshot({path:shots+"/narrow-"+theme+".png",animations:"disabled"});
          const actions = dialog.locator(".voice-composer button");
          expect(await actions.evaluateAll(els => new Set(els.map(el => Math.round(el.getBoundingClientRect().top))).size)).toBe(1);
        }
        await page.keyboard.press("Escape");
      }
      expect(steps).toEqual(["pick","preview","pick"]);

      // Once a suggestion is on screen Enter cannot silently spend another request.
      await launch.click();
      await dialog.getByLabel("Decision model").selectOption("claude");
      await words.fill("Fit the grid");
      await words.press("Enter");
      await expect(button("Show on grid")).toBeVisible();
      await words.press("Enter");
      await expect(button("Show on grid")).toBeVisible();
      await button("Discard").click();
      await expect(words).toBeFocused();
      await page.keyboard.press("Escape");
      expect(steps).toEqual(["pick","preview","pick","preview"]);
    } finally { await context.close(); }
  });
}
