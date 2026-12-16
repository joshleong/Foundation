import { test, expect } from "@playwright/test";
import { person } from "./helpers";

test("Jev setup preserves the draft and sends only the sample when asked", async ({browser}) => {
  const {page,context} = await person(browser, "Ada", "admin@normal.dev", "company");
  const box=page.locator("[data-voice-desk]");
  const words=box.getByLabel("Voice request");
  const key=box.getByLabel("TypeSafe API key");
  const steps:string[]=[];
  const example="synthetic-key-for-test";
  let ready=false, tries=0;
  const status=()=>({jev:ready,openai:false,desktop:false,screen:true});
  const route="**/api/boards/*/voice";
  await page.route(route,r=>r.fulfill({json:status()}));
  await page.route(route+"/*",async r=>{
    const req=r.request();
    const path=req.url().split("/").pop()!;
    const data=req.postDataJSON();
    expect(data.request_id).toBeTruthy();
    steps.push(req.method()+" "+path);
    if(path==="key"){
      if(req.method()==="PUT"){
        expect(data.key).toBe(example);
        ready=true;
      }else{
        expect(data.confirm).toBe(true);
        ready=false;
      }
      return r.fulfill({json:status()});
    }
    expect(path).toBe("preview");
    expect(data).toEqual({request_id:expect.any(String),provider:"jev",text:"Fit the grid",targets:[]});
    if(!tries++)return r.fulfill({status:502,json:{error:"The provider declined access (403). Use Manage key to replace the TypeSafe key."}});
    return r.fulfill({json:{choice:{kind:"fit"}}});
  });
  try{
    await page.locator(".hud-talk").click({button:"right"});
    await words.fill("My private draft");
    await box.getByRole("combobox",{name:"Decision model"}).selectOption("jev");
    await expect(box.getByRole("button",{name:/Open TypeSafe keys/})).toBeVisible();
    await key.fill("short");
    await box.getByText("Save key",{exact:true}).click();
    await expect(box.getByRole("alert")).toContainText("full key");
    expect(steps).toEqual([]);
    await key.fill(example);
    await key.press("Enter");
    await expect(words).toHaveValue("My private draft");
    await expect(key).toHaveCount(0);
    expect(steps).toEqual(["PUT key"]);
    const sample=box.getByRole("button",{name:"Test Jev with sample"});
    await sample.click();
    await expect(box.getByRole("status")).toContainText("declined access");
    await sample.click();
    await expect(box.getByRole("status")).toContainText("Test passed");
    await expect(box.getByText("Show on grid")).toHaveCount(0);
    await expect(words).toHaveValue("My private draft");
    expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain(example);
    await box.getByText("Manage key").click();
    await expect(key).toHaveValue("");
    page.once("dialog",d=>d.accept());
    await box.getByText("Forget key").click();
    await expect(box.getByRole("status")).toContainText("Key removed");
    expect(steps).toEqual(["PUT key","POST preview","POST preview","DELETE key"]);
    await box.getByRole("combobox",{name:"Decision model"}).selectOption("local");
    await expect(words).toHaveValue("My private draft");
  } finally {await context.close();}
});
