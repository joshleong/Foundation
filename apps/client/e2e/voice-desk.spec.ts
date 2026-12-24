import { test, expect } from "@playwright/test";
import { person } from "./helpers";

const shots = "../../docs/evidence/2026-12-18_voice-motion";
for (const colorScheme of ["light", "dark"] as const) {
  test("voice control by " + (colorScheme === "dark" ? "night" : "day") + " previews a spoken grid action and a single scoped click", async ({ browser }) => {
    const { page, context } = await person(browser, "Ada", "admin@normal.dev", "company", { colorScheme, deviceScaleFactor: 2 });
    const theme = colorScheme === "dark" ? "night" : "day";
    const box = page.locator("[data-voice-desk]");
    const words = box.getByLabel("Voice request");
    const press = (name: string) => box.getByRole("button", { name, exact: true }).click();
    const open = async () => {
      await page.locator("[data-hud-more]").click();
      await page.locator("button.menu-item").filter({hasText: "Voice control"}).click();
      await expect(box).toBeVisible();
    };
    try {
      await page.evaluate(() => {
        Object.assign(window, { SpeechRecognition: class {
          onresult!: (e: unknown) => void;
          onend!: () => void;
          start() { this.onresult({ results: [[{transcript:"fit the grid"}]] }); }
          stop() { this.onend(); }
          abort() { this.onend(); }
        }});
      });
      let asks = 0;
      await page.route("**/api/agent", async route => { asks++; await route.abort(); });
      await open();
      await expect(box).toContainText("dev login");
      await press("Speak");
      await expect(words).toHaveValue("fit the grid");
      await press("Cancel");
      await expect(words).toHaveValue("");
      await press("Speak");
      await press("Finish");
      await expect(box.getByRole("status")).toContainText("Fit the grid");
      await press("Show on grid");
      await expect(box).toHaveCount(0);
      await page.locator(".hud-talk").click({button:"right"});
      await words.fill("Prepare the supplier list");
      await words.press("Enter");
      await expect(box.getByText("Ask the council", {exact:true})).toBeVisible();
      await words.fill("show a missing section");
      await expect(box.getByText("Ask the council", {exact:true})).toHaveCount(0);
      await press("Preview");
      await expect(box.getByRole("status")).toContainText("No clear match");
      await page.keyboard.press("Escape");
      await expect(box).toHaveCount(0);
      await page.locator(".hud-talk").click();
      await page.getByRole("button", { name: "Preview in voice control" }).click();
      await expect(words).toHaveValue("fit the grid");
      await page.keyboard.press("Escape");
      await expect(box).toHaveCount(0);
      await page.locator("[data-council-open]").click();
      const council = page.locator(".council-place.is-board");
      await council.locator("[data-council-all]").click();
      await council.locator(".council-say-text").fill("show suppliers");
      await council.locator("[data-council-mic]").click({button:"right"});
      await expect(words).toHaveValue("show suppliers");
      await page.keyboard.press("Escape");
      await expect(box).toHaveCount(0);
      await council.locator("[data-council-close]").click();
      expect(asks).toBe(0);

      const image = await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 640;
        c.height = 260;
        const g = c.getContext("2d")!;
        g.fillStyle = "whitesmoke";
        g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = "black";
        g.font = "26px sans-serif";
        g.fillText("Directory · Test window", 30, 56);
        g.fillStyle = "white";
        g.fillRect(30, 96, 580, 68);
        g.fillStyle = "dimgray";
        g.fillText("Search contacts", 54, 139);
        return c.toDataURL("image/jpeg");
      });
      let release!: () => void;
      const pending = new Promise<void>(resolve => { release = resolve; });
      const requests: string[] = [];
      const voice = "**/api/boards/*/voice";
      await page.route(voice, route => route.fulfill({json:{desktop:true, screen:true, jev:true, openai:true}}));
      await page.route(voice+"/*", async route => {
        const name = route.request().url().split("/").pop()!;
        const data = route.request().postDataJSON();
        requests.push(name);
        expect(data.request_id).toBeTruthy();
        if (name === "windows") return route.fulfill({json:{windows:[{id:"3-7",title:"Directory · Test window"}]}});
        if (name === "capture") return route.fulfill({json:{frameId:"fixture",image,title:"Directory · Test window",width:640,height:260}});
        if (name === "preview") {
          expect(data).toMatchObject({provider:"jev",text:"Click Search",frameId:"fixture"});
          expect(data.image).toBeUndefined();
          return route.fulfill({json:{approval:"one",choice:{kind:"click",x:0.55,y:0.5}}});
        }
        expect(name).toBe("apply");
        expect(Object.keys(data).sort()).toEqual(["approval","confirm","request_id"]);
        expect(data).toMatchObject({approval:"one",confirm:true});
        if (requests.filter(name => name === "apply").length === 2) {
          await pending;
          return route.fulfill({ status: 409, json: { error: "The window changed." } });
        }
        return route.fulfill({json:{ok:true}});
      });
      await open();
      const target = box.getByRole("combobox", {name:"Target"});
      await expect(target).toBeEnabled();
      await box.getByRole("combobox", {name:"Decision model"}).selectOption("jev");
      await target.selectOption("window");
      await box.getByLabel("Capture a window").selectOption("3-7");
      await expect(box.getByRole("img")).toBeVisible();
      await words.fill("Click Search");
      await press("Preview");
      await expect(box.getByRole("status")).toContainText("55% across");
      expect(requests).toEqual(["windows","capture","preview"]);
      await expect(page.locator("html")).toHaveClass(theme === "night" ? /is-night/ : /^(?!.*is-night)/);
      await box.screenshot({path:shots+"/window-"+theme+".png"});
      await press("Discard");
      await expect(words).toBeFocused();
      await expect(box.getByText("Apply once")).toHaveCount(0);
      await press("Preview");
      await press("Apply once");
      await expect(box).toContainText("Step sent");
      expect(requests).toEqual(["windows","capture","preview","preview","apply"]);
      await expect(box.getByRole("img")).toHaveCount(0);
      await press("Capture again");
      await press("Preview");
      await press("Apply once");
      await expect(box.getByRole("button", { name: /Close/ })).toBeDisabled();
      await page.keyboard.press("Escape");
      await expect(box).toContainText("Applying");
      release();
      await expect(box).toContainText("Check the app before trying again");
      await expect(box.getByRole("img")).toHaveCount(0);
      await expect(box.getByRole("button", { name: "Preview", exact: true })).toBeDisabled();
      await expect(box.getByRole("button", { name: "Capture again" })).toBeEnabled();
      await page.keyboard.press("Escape");
      await expect(box).toHaveCount(0);
    } finally { await context.close(); }
  });
}
